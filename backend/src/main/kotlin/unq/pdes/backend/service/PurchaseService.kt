package unq.pdes.backend.service

import io.github.resilience4j.circuitbreaker.CallNotPermittedException
import jakarta.annotation.PreDestroy
import jakarta.persistence.EntityManager
import jakarta.persistence.EntityNotFoundException
import jakarta.persistence.LockModeType
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.data.domain.Page
import org.springframework.data.domain.PageRequest
import org.springframework.data.domain.Sort
import org.springframework.security.access.AccessDeniedException
import org.springframework.stereotype.Service
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.annotation.Transactional
import org.springframework.transaction.support.TransactionTemplate
import unq.pdes.backend.exception.DuplicatePurchaseException
import unq.pdes.backend.external.flights.ExternalBatchSaleItemDto
import unq.pdes.backend.external.flights.ExternalFlightSaleDto
import unq.pdes.backend.external.flights.FlightsClient
import unq.pdes.backend.metrics.DomainMetrics
import unq.pdes.backend.metrics.Flow
import unq.pdes.backend.metrics.FlowAttempt
import unq.pdes.backend.metrics.FlowStep
import unq.pdes.backend.model.Purchase
import unq.pdes.backend.model.PurchaseOutbox
import unq.pdes.backend.model.PurchaseOutboxStatus
import unq.pdes.backend.model.PurchaseStatus
import unq.pdes.backend.model.TravelPackage
import unq.pdes.backend.model.user.AgencyUser
import unq.pdes.backend.model.user.Role
import unq.pdes.backend.persistence.jpa.PurchaseOutboxRepository
import unq.pdes.backend.persistence.jpa.PurchaseRepository
import unq.pdes.backend.search.PurchaseHistorySearchCriteria
import unq.pdes.backend.search.PurchaseHistorySearchSpecification
import unq.pdes.backend.search.PurchaseHistorySort
import java.math.BigDecimal
import java.time.LocalDate
import java.time.LocalDateTime
import java.util.concurrent.CompletableFuture
import java.util.concurrent.CompletionException
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

@Service
class PurchaseService(
    private val purchaseRepository: PurchaseRepository,
    private val outboxRepository: PurchaseOutboxRepository,
    private val travelPackageService: TravelPackageService,
    private val userService: UserService,
    private val flightsClient: FlightsClient,
    private val entityManager: EntityManager,
    transactionManager: PlatformTransactionManager,
    private val metrics: DomainMetrics,
) {
    private val transactions = TransactionTemplate(transactionManager)

    private companion object {
        const val FLIGHT_CALL_THREADS = 16
        const val RECONCILIATION_INITIAL_DELAY_SECONDS = 5L
    }

    // Ida y vuelta pegan a vuelos distintos: se pueden hacer a la vez. El pool acota los hilos,
    // se mide (activos, en cola) y lleva la traza del pedido a cada llamada.
    private val flightCalls: ExecutorService =
        metrics.instrument(
            Executors.newFixedThreadPool(FLIGHT_CALL_THREADS) { runnable ->
                Thread(runnable, "flight-call").apply { isDaemon = true }
            },
            DomainMetrics.FLIGHT_CALLS,
        )

    @PreDestroy
    fun shutdownFlightCalls() {
        flightCalls.shutdown()
    }

    @Transactional(readOnly = true)
    @Suppress("LongParameterList")
    fun findMine( // NOSONAR kotlin:S107, flat history filters
        username: String,
        page: Int = 0,
        size: Int = 20,
        packageName: String? = null,
        destination: String? = null,
        from: LocalDate? = null,
        to: LocalDate? = null,
        minPrice: BigDecimal? = null,
        maxPrice: BigDecimal? = null,
        sort: String? = null,
    ): Page<Purchase> {
        val buyer = userService.findByUsername(username)
        if (buyer.role != Role.BUYER) {
            throw AccessDeniedException("Only buyers can list their purchase history.")
        }
        validatePaging(page, size)
        val criteria = PurchaseHistorySearchCriteria.from(packageName, destination, from, to, minPrice, maxPrice)
        val pageable = PageRequest.of(page, size, PurchaseHistorySort.parse(sort))
        return purchaseRepository.findAll(PurchaseHistorySearchSpecification.forBuyer(buyer.id!!, criteria), pageable)
    }

    /** Returns the purchase when the viewer is its buyer or a user of the selling agency. */
    @Transactional(readOnly = true)
    fun findForViewer(
        username: String,
        id: Long,
    ): Purchase {
        val purchase =
            purchaseRepository
                .findById(id)
                .orElseThrow { EntityNotFoundException("There is no Purchase with id: $id.") }
        val viewer = userService.findByUsername(username)
        val isBuyer = purchase.buyer.id == viewer.id
        val isSellingAgency = (viewer as? AgencyUser)?.agency?.id == purchase.agency.id
        if (!isBuyer && !isSellingAgency && viewer.role != Role.ADMIN) {
            throw AccessDeniedException("You cannot access this purchase.")
        }
        return purchase
    }

    @Transactional(readOnly = true)
    fun findForAgency(
        username: String,
        page: Int = 0,
        size: Int = 20,
        buyerUsername: String? = null,
        packageName: String? = null,
        from: LocalDate? = null,
        to: LocalDate? = null,
    ): Page<Purchase> {
        val agencyUser =
            userService.findByUsername(username) as? AgencyUser
                ?: throw AccessDeniedException("Only agency users can list agency purchases.")
        require(from == null || to == null || !from.isAfter(to)) { "The start date must not be after the end date." }
        return purchaseRepository.searchAgencyHistory(
            agencyId = agencyUser.agency.id!!,
            buyerUsername = buyerUsername?.trim()?.takeIf(String::isNotEmpty),
            packageName = packageName?.trim()?.takeIf(String::isNotEmpty),
            fromInclusive = from?.atStartOfDay(),
            toExclusive = to?.plusDays(1)?.atStartOfDay(),
            pageable = pageRequest(page, size),
        )
    }

    @Transactional(readOnly = true)
    fun findForAdmin(
        username: String,
        page: Int,
        size: Int,
        buyerUsername: String?,
        packageName: String?,
        from: LocalDate?,
        to: LocalDate?,
    ): Page<Purchase> {
        if (userService.findByUsername(username).role != Role.ADMIN) {
            throw AccessDeniedException("Only admins can list all sales.")
        }
        require(from == null || to == null || !from.isAfter(to)) { "The start date must not be after the end date." }
        return purchaseRepository.searchAgencyHistory(
            agencyId = null,
            buyerUsername = buyerUsername?.trim()?.takeIf(String::isNotEmpty),
            packageName = packageName?.trim()?.takeIf(String::isNotEmpty),
            fromInclusive = from?.atStartOfDay(),
            toExclusive = to?.plusDays(1)?.atStartOfDay(),
            pageable = pageRequest(page, size),
        )
    }

    @Transactional(readOnly = true)
    fun hasPurchased(
        username: String,
        packageId: Long,
    ): Boolean {
        val buyer = userService.findByUsername(username)
        if (buyer.role != Role.BUYER) throw AccessDeniedException("Only buyers can check their purchases.")
        return purchaseRepository.existsByBuyerIdAndTravelPackageIdAndStatus(buyer.id!!, packageId, PurchaseStatus.ACTIVE)
    }

    private fun pageRequest(
        page: Int,
        size: Int,
    ): PageRequest {
        validatePaging(page, size)
        return PageRequest.of(page, size, Sort.by(Sort.Order.desc("purchasedAt"), Sort.Order.desc("id")))
    }

    private fun validatePaging(
        page: Int,
        size: Int,
    ) {
        require(page >= 0) { "Page must be zero or greater." }
        require(size in 1..100) { "Page size must be between 1 and 100." }
    }

    /**
     * Reserves both seats atomically in flights-service using deterministic reservation keys recorded
     * beforehand in [PurchaseOutbox]. A buyer can hold at most one active (or in-flight) purchase per
     * package, enforced in the database so double clicks never create duplicate purchases. If the
     * process crashes between seat reservation and purchase commit, or if immediate compensation fails,
     * [PurchaseReconciliationService] releases the orphaned seats via the outbox.
     */
    fun purchase(
        username: String,
        packageId: Long,
        expectedPrice: BigDecimal? = null,
    ): Purchase {
        val attempt = metrics.begin(Flow.PURCHASE)
        attempt.about(packageId)
        try {
            val purchase = purchase(attempt, username, packageId, expectedPrice)
            attempt.about(packageId, purchaseId = purchase.id, amount = purchase.purchasePrice)
            attempt.completed()
            return purchase
        } catch (ex: Exception) {
            attempt.failed(ex)
            throw ex
        }
    }

    private fun purchase(
        attempt: FlowAttempt,
        username: String,
        packageId: Long,
        expectedPrice: BigDecimal?,
    ): Purchase {
        val (buyer, preview, outbox) =
            attempt.step(FlowStep.PURCHASE_READ) {
                val buyer = userService.findByUsername(username)
                if (buyer.role != Role.BUYER || !buyer.enabled) {
                    throw AccessDeniedException("Only buyers can purchase packages.")
                }
                val preview = travelPackageService.findById(packageId)
                attempt.about(packageId, packageName = preview.name)
                require(preview.agency.active) { "This agency is inactive. The package is not available for purchase." }
                require(preview.active) { "Este paquete está archivado y no admite nuevas compras." }
                require(expectedPrice == null || expectedPrice.compareTo(preview.price) == 0) {
                    "El precio del paquete cambió. Revisá el precio actualizado antes de confirmar."
                }
                val outbox =
                    startOutboxAttempt(
                        buyerId = buyer.id!!,
                        packageId = packageId,
                        outboundFlightId = preview.outboundFlightId,
                        returnFlightId = preview.returnFlightId,
                    )
                Triple(buyer, preview, outbox)
            }
        val offerPrice = preview.price
        val offerHotelId = preview.hotel.id
        val offerAgencyId = preview.agency.id
        val outboundFlightId = preview.outboundFlightId
        val returnFlightId = preview.returnFlightId
        val passengerName = "${buyer.firstName} ${buyer.lastName}"

        val (outboundSale, returnSale) =
            attempt.step(FlowStep.PURCHASE_SEATS) {
                sellSeats(outbox, outboundFlightId, returnFlightId, passengerName)
            }

        return attempt.step(FlowStep.PURCHASE_TICKET) {
            try {
                transactions.execute<Purchase> {
                    val travelPackage = lockedPackage(preview)
                    val currentBuyer = if (entityManager.contains(buyer)) buyer else userService.findByUsername(username)
                    refreshOrMissing(currentBuyer, "There is no user with username: $username.", LockModeType.PESSIMISTIC_READ)
                    if (currentBuyer.role != Role.BUYER || !currentBuyer.enabled) {
                        throw AccessDeniedException("Only buyers can purchase packages.")
                    }
                    refreshOrMissing(
                        travelPackage.agency,
                        "There is no Agency with id: ${travelPackage.agency.id}.",
                        LockModeType.PESSIMISTIC_READ,
                    )
                    require(travelPackage.agency.active) { "This agency is inactive. The package is not available for purchase." }
                    require(travelPackage.active) { "Este paquete está archivado y no admite nuevas compras." }
                    require(travelPackage.outboundFlightId == outboundFlightId && travelPackage.returnFlightId == returnFlightId) {
                        "El paquete cambió de vuelos durante la compra."
                    }
                    require(travelPackage.price.compareTo(offerPrice) == 0) {
                        "El precio del paquete cambió. Revisá el precio actualizado antes de confirmar."
                    }
                    require(travelPackage.hotel.id == offerHotelId && travelPackage.agency.id == offerAgencyId) {
                        "La oferta cambió durante la compra. Revisá el hotel y la agencia antes de confirmar."
                    }
                    if (purchaseRepository.existsByBuyerIdAndTravelPackageIdAndStatus(buyer.id!!, packageId, PurchaseStatus.ACTIVE)) {
                        throw DuplicatePurchaseException("Ya compraste este paquete.")
                    }
                    val saved =
                        purchaseRepository.saveAndFlush(
                            Purchase
                                .Builder()
                                .buyer(currentBuyer)
                                .travelPackage(travelPackage)
                                .agency(travelPackage.agency)
                                .purchasePrice(travelPackage.price)
                                .purchasedAt(LocalDateTime.now())
                                .flightSales(outboundSale.id, returnSale.id)
                                .build(),
                        )
                    val lockedOutbox = outboxRepository.findForUpdate(outbox.id!!)
                    lockedOutbox?.markCompleted(saved.id!!, outboundSale.id, returnSale.id, LocalDateTime.now())
                    saved
                }
            } catch (ex: Exception) {
                compensateOutbox(outbox.id!!, outboundSale.id, returnSale.id)
                if (ex is DataIntegrityViolationException) {
                    throw DuplicatePurchaseException("Ya compraste este paquete.")
                }
                throw ex
            }
        }
    }

    /**
     * Logical delete. The flight calls happen before the purchase row is locked: releasing a sale is
     * idempotent (an already released sale answers 404), and only one transaction can mark the row
     * CANCELLED. A retry is safe when the seats were released but the local update did not commit.
     */
    fun cancel(
        username: String,
        id: Long,
    ): Purchase {
        val attempt = metrics.begin(Flow.CANCELLATION)
        attempt.about(packageId = null, purchaseId = id)
        try {
            val cancelled = cancel(attempt, username, id)
            attempt.about(cancelled.travelSnapshot.id, amount = cancelled.purchasePrice)
            attempt.completed()
            return cancelled
        } catch (ex: Exception) {
            attempt.failed(ex)
            throw ex
        }
    }

    private fun cancel(
        attempt: FlowAttempt,
        username: String,
        id: Long,
    ): Purchase {
        val purchase =
            attempt.step(FlowStep.CANCEL_CHECK) {
                val purchase =
                    purchaseRepository.findById(id).orElseThrow {
                        EntityNotFoundException("There is no Purchase with id: $id.")
                    }
                attempt.about(purchase.travelSnapshot.id, packageName = purchase.travelSnapshot.name)
                val requester = userService.findByUsername(username)
                if (purchase.buyer.id != requester.id && requester.role != Role.ADMIN) {
                    throw AccessDeniedException("Only the buyer or an admin can cancel this purchase.")
                }
                require(purchase.isActive) { "La compra ya fue cancelada." }
                purchase
            }
        val now = LocalDateTime.now()
        attempt.step(FlowStep.CANCEL_FLIGHT) {
            val outbound = flightsClient.findById(purchase.travelSnapshot.outboundFlightId)
            require(LocalDateTime.of(outbound.flightDate, outbound.departureTime).isAfter(now)) {
                "El vuelo de ida ya partió. La compra no puede cancelarse."
            }
        }
        attempt.step(FlowStep.CANCEL_RELEASE) {
            releaseSeats(listOfNotNull(purchase.outboundSaleId, purchase.returnSaleId))
        }
        return attempt.step(FlowStep.CANCEL_MARK) {
            transactions.execute<Purchase> {
                val locked = lockedPurchase(purchase, id)
                require(locked.isActive) { "La compra ya fue cancelada." }
                locked.cancel(now)
                purchaseRepository.save(locked)
            }
        }
    }

    private fun startOutboxAttempt(
        buyerId: Long,
        packageId: Long,
        outboundFlightId: Long,
        returnFlightId: Long,
    ): PurchaseOutbox {
        try {
            return transactions.execute<PurchaseOutbox> {
                if (purchaseRepository.existsByBuyerIdAndTravelPackageIdAndStatus(buyerId, packageId, PurchaseStatus.ACTIVE)) {
                    throw DuplicatePurchaseException("Ya compraste este paquete.")
                }
                outboxRepository.saveAndFlush(
                    PurchaseOutbox.start(
                        buyerId = buyerId,
                        packageId = packageId,
                        outboundFlightId = outboundFlightId,
                        returnFlightId = returnFlightId,
                    ),
                )
            }
        } catch (_: DataIntegrityViolationException) {
            throw DuplicatePurchaseException("Ya tenés una compra confirmada o en proceso para este paquete.")
        }
    }

    private fun sellSeats(
        outbox: PurchaseOutbox,
        outboundFlightId: Long,
        returnFlightId: Long,
        passengerName: String,
    ): Pair<ExternalFlightSaleDto, ExternalFlightSaleDto> {
        val outboundFirst = outboundFlightId <= returnFlightId
        val items =
            if (outboundFirst) {
                listOf(
                    ExternalBatchSaleItemDto(outboundFlightId, passengerName, outbox.outboundReservationKey),
                    ExternalBatchSaleItemDto(returnFlightId, passengerName, outbox.returnReservationKey),
                )
            } else {
                listOf(
                    ExternalBatchSaleItemDto(returnFlightId, passengerName, outbox.returnReservationKey),
                    ExternalBatchSaleItemDto(outboundFlightId, passengerName, outbox.outboundReservationKey),
                )
            }
        val sales =
            try {
                flightsClient.sellBatch(items).also { result ->
                    check(result.size == 2) { "Unexpected seat sale response size: ${result.size}." }
                }
            } catch (ex: Exception) {
                handleSellFailure(outbox.id!!, ex)
                throw ex
            }
        return if (outboundFirst) sales[0] to sales[1] else sales[1] to sales[0]
    }

    private fun handleSellFailure(
        outboxId: Long,
        ex: Exception,
    ) {
        val now = LocalDateTime.now()
        transactions.executeWithoutResult {
            val entry = outboxRepository.findForUpdate(outboxId) ?: return@executeWithoutResult
            if (entry.status != PurchaseOutboxStatus.RESERVING) {
                return@executeWithoutResult
            }
            if (ex is IllegalArgumentException || ex is EntityNotFoundException || ex is CallNotPermittedException) {
                entry.markAborted(now, ex.message)
            } else {
                entry.markCompensationPending(
                    outboundSaleId = null,
                    returnSaleId = null,
                    nextAttemptAt = now.plusSeconds(RECONCILIATION_INITIAL_DELAY_SECONDS),
                    error = ex.message,
                    at = now,
                )
            }
            outboxRepository.save(entry)
        }
    }

    private fun compensateOutbox(
        outboxId: Long,
        outboundSaleId: Long?,
        returnSaleId: Long?,
    ) {
        val now = LocalDateTime.now()
        transactions.executeWithoutResult {
            val entry = outboxRepository.findForUpdate(outboxId) ?: return@executeWithoutResult
            if (entry.status == PurchaseOutboxStatus.RESERVING) {
                entry.markCompensationPending(
                    outboundSaleId = outboundSaleId,
                    returnSaleId = returnSaleId,
                    nextAttemptAt = now.plusSeconds(RECONCILIATION_INITIAL_DELAY_SECONDS),
                    at = now,
                )
                outboxRepository.save(entry)
            }
        }
        val (outboundReleased, returnReleased) = compensate(outboundSaleId, returnSaleId)
        val finishedAt = LocalDateTime.now()
        transactions.executeWithoutResult {
            val entry = outboxRepository.findForUpdate(outboxId) ?: return@executeWithoutResult
            if (entry.status != PurchaseOutboxStatus.COMPENSATION_PENDING) {
                return@executeWithoutResult
            }
            val allDone = (outboundSaleId == null || outboundReleased) && (returnSaleId == null || returnReleased)
            if (allDone) {
                entry.markCompensated(finishedAt)
            } else {
                entry.recordCompensationFailure(
                    outboundReleased = outboundReleased,
                    returnReleased = returnReleased,
                    nextAttemptAt = finishedAt.plusSeconds(RECONCILIATION_INITIAL_DELAY_SECONDS),
                    error = "Immediate seat compensation failed.",
                    at = finishedAt,
                )
            }
            outboxRepository.save(entry)
        }
    }

    /**
     * One locked read. If OSIV already holds the row, refresh re-reads it under the lock.
     * A second SELECT FOR UPDATE would only keep the row locked for longer.
     */
    private fun lockedPackage(preview: TravelPackage): TravelPackage {
        if (entityManager.contains(preview)) {
            refreshOrMissing(preview, "There is no TravelPackage with id: ${preview.id}.")
            return preview
        }
        return travelPackageService.findForUpdate(preview.id!!)
    }

    private fun lockedPurchase(
        purchase: Purchase,
        id: Long,
    ): Purchase {
        if (entityManager.contains(purchase)) {
            refreshOrMissing(purchase, "There is no Purchase with id: $id.")
            return purchase
        }
        return purchaseRepository.findForUpdate(id)
            ?: throw EntityNotFoundException("There is no Purchase with id: $id.")
    }

    private fun refreshOrMissing(
        entity: Any,
        missingMessage: String,
        lockMode: LockModeType = LockModeType.PESSIMISTIC_WRITE,
    ) {
        try {
            entityManager.refresh(entity, lockMode)
        } catch (_: EntityNotFoundException) {
            throw EntityNotFoundException(missingMessage)
        }
    }

    /** Both compensations run together. A failure here must not replace the original error. */
    private fun compensate(
        outboundSaleId: Long?,
        returnSaleId: Long?,
    ): Pair<Boolean, Boolean> {
        if (outboundSaleId != null && returnSaleId != null) {
            val outboundFuture = CompletableFuture.supplyAsync({ giveBack(outboundSaleId) }, flightCalls)
            val returnFuture = CompletableFuture.supplyAsync({ giveBack(returnSaleId) }, flightCalls)
            return outboundFuture.join() to returnFuture.join()
        }
        val outboundReleased = outboundSaleId?.let(::giveBack) ?: false
        val returnReleased = returnSaleId?.let(::giveBack) ?: false
        return outboundReleased to returnReleased
    }

    /** A compensation that fails leaves a seat sold without a purchase: it is counted and retried by outbox. */
    private fun giveBack(saleId: Long): Boolean {
        val succeeded =
            try {
                flightsClient.cancelSale(saleId)
                true
            } catch (_: EntityNotFoundException) {
                true
            } catch (_: Exception) {
                false
            }
        metrics.compensation(succeeded)
        return succeeded
    }

    private fun releaseSeats(saleIds: List<Long>) {
        if (saleIds.size < 2) {
            saleIds.forEach(::releaseSeat)
            return
        }
        val first = CompletableFuture.runAsync({ releaseSeat(saleIds[0]) }, flightCalls)
        val second = CompletableFuture.runAsync({ releaseSeat(saleIds[1]) }, flightCalls)
        val firstError = runCatching { first.join() }.exceptionOrNull()
        val secondError = runCatching { second.join() }.exceptionOrNull()
        val error = firstError ?: secondError ?: return
        throw (error as? CompletionException)?.cause ?: error
    }

    private fun releaseSeat(saleId: Long) {
        try {
            flightsClient.cancelSale(saleId)
        } catch (_: EntityNotFoundException) {
            // Already released by a previous, partially failed attempt: nothing left to give back.
        }
    }
}
