package unq.pdes.backend.tests.integration.service

import io.micrometer.core.instrument.MeterRegistry
import jakarta.persistence.EntityNotFoundException
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.mockito.Mockito
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.test.context.bean.override.mockito.MockitoBean
import unq.pdes.backend.controller.dtos.models.PurchaseDto
import unq.pdes.backend.exception.DuplicatePurchaseException
import unq.pdes.backend.external.flights.ExternalBatchSaleItemDto
import unq.pdes.backend.external.flights.ExternalFlightSaleDto
import unq.pdes.backend.external.flights.FlightsClient
import unq.pdes.backend.external.flights.FlightsServiceUnavailableException
import unq.pdes.backend.helpers.factory.PersistentObjectsFactory
import unq.pdes.backend.helpers.service.DataServiceH2
import unq.pdes.backend.metrics.DomainMetrics
import unq.pdes.backend.metrics.OperationTrail
import unq.pdes.backend.model.PurchaseOutbox
import unq.pdes.backend.model.PurchaseOutboxStatus
import unq.pdes.backend.persistence.jpa.AgencyRepository
import unq.pdes.backend.persistence.jpa.PurchaseOutboxRepository
import unq.pdes.backend.persistence.jpa.PurchaseRepository
import unq.pdes.backend.persistence.jpa.TravelPackageRepository
import unq.pdes.backend.persistence.jpa.UserRepository
import unq.pdes.backend.service.PurchaseReconciliationService
import unq.pdes.backend.service.PurchaseService
import unq.pdes.backend.service.TravelPackageService
import java.time.LocalDate
import java.time.LocalDateTime
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicLong

@SpringBootTest
class PurchaseServiceTest {
    @Autowired
    private lateinit var purchaseService: PurchaseService

    @Autowired
    private lateinit var factory: PersistentObjectsFactory

    @Autowired
    private lateinit var dataServiceH2: DataServiceH2

    @Autowired
    private lateinit var travelPackageRepository: TravelPackageRepository

    @Autowired
    private lateinit var purchaseRepository: PurchaseRepository

    @Autowired
    private lateinit var outboxRepository: PurchaseOutboxRepository

    @Autowired
    private lateinit var travelPackageService: TravelPackageService

    @Autowired
    private lateinit var agencyRepository: AgencyRepository

    @Autowired
    private lateinit var userRepository: UserRepository

    @Autowired
    private lateinit var reconciliationService: PurchaseReconciliationService

    @MockitoBean
    private lateinit var flightsClient: FlightsClient

    @Autowired
    private lateinit var meterRegistry: MeterRegistry

    @Autowired
    private lateinit var trail: OperationTrail

    @BeforeEach
    fun setUp() {
        Mockito
            .`when`(flightsClient.sellBatch(Mockito.anyList()))
            .thenAnswer { invocation ->
                val items = invocation.getArgument<List<ExternalBatchSaleItemDto>>(0)
                items.mapIndexed { index, item ->
                    ExternalFlightSaleDto(10L + index, item.flightId, item.passengerName)
                }
            }
    }

    @AfterEach
    fun tearDown() {
        dataServiceH2.deleteAll()
    }

    @Test
    fun `a changed quoted price is rejected before selling any seat`() {
        val buyer = factory.buyerNamed("buyer")
        val offer = factory.packageNamed("Precio actualizado")
        assertThrows(IllegalArgumentException::class.java) {
            purchaseService.purchase(buyer.username, offer.id!!, java.math.BigDecimal("1400.00"))
        }
        Mockito.verify(flightsClient, Mockito.never()).sellBatch(Mockito.anyList())
        assertEquals(0, purchaseRepository.count())
    }

    @Test
    fun `price changes during seat reservation release both seats and do not charge the new price`() {
        val buyer = factory.buyerNamed("buyer")
        val offer = factory.packageNamed("Oferta")
        Mockito.`when`(flightsClient.sellBatch(Mockito.anyList())).thenAnswer { invocation ->
            offer.price = java.math.BigDecimal("2000.00")
            travelPackageRepository.saveAndFlush(offer)
            val items = invocation.getArgument<List<ExternalBatchSaleItemDto>>(0)
            items.mapIndexed { index, item -> ExternalFlightSaleDto(10L + index, item.flightId, item.passengerName) }
        }
        val error =
            assertThrows(IllegalArgumentException::class.java) {
                purchaseService.purchase(buyer.username, offer.id!!, java.math.BigDecimal("1500.00"))
            }
        assertEquals("El precio del paquete cambió. Revisá el precio actualizado antes de confirmar.", error.message)
        Mockito.verify(flightsClient).cancelSale(10L)
        Mockito.verify(flightsClient).cancelSale(11L)
        assertEquals(0, purchaseRepository.count())
    }

    @Test
    fun `hotel changes during seat reservation release both seats and do not issue a different trip`() {
        val buyer = factory.buyerNamed("buyer")
        val offer = factory.packageNamed("Oferta")
        val replacement = factory.packageNamed("Otra oferta", hotelName = "Hotel distinto").hotel
        Mockito.`when`(flightsClient.sellBatch(Mockito.anyList())).thenAnswer { invocation ->
            offer.hotel = replacement
            travelPackageRepository.saveAndFlush(offer)
            val items = invocation.getArgument<List<ExternalBatchSaleItemDto>>(0)
            items.mapIndexed { index, item -> ExternalFlightSaleDto(10L + index, item.flightId, item.passengerName) }
        }
        assertThrows(IllegalArgumentException::class.java) {
            purchaseService.purchase(buyer.username, offer.id!!)
        }
        Mockito.verify(flightsClient).cancelSale(10L)
        Mockito.verify(flightsClient).cancelSale(11L)
        assertEquals(0, purchaseRepository.count())
    }

    @Test
    fun `01 - purchase should freeze price and agency and sell both flights`() {
        val buyer = factory.buyerNamed("buyer")
        val travelPackage = factory.packageNamed("París Romántico")
        var capturedItems: List<ExternalBatchSaleItemDto> = emptyList()
        Mockito
            .`when`(flightsClient.sellBatch(Mockito.anyList()))
            .thenAnswer { invocation ->
                val items = invocation.getArgument<List<ExternalBatchSaleItemDto>>(0)
                capturedItems = items
                items.mapIndexed { index, item ->
                    ExternalFlightSaleDto(10L + index, item.flightId, item.passengerName)
                }
            }

        val purchase = purchaseService.purchase(buyer.username, travelPackage.id!!)

        assertNotNull(purchase.id)
        assertEquals(travelPackage.price, purchase.purchasePrice)
        assertEquals(travelPackage.agency.id, purchase.agency.id)
        assertEquals(listOf(1L, 2L), capturedItems.map { it.flightId })
        assertEquals(listOf("Bruno Buyer", "Bruno Buyer"), capturedItems.map { it.passengerName })
        assertEquals(
            2,
            capturedItems
                .mapNotNull { it.reservationKey }
                .distinct()
                .size,
        )
    }

    @Test
    fun `01a - history should keep the original trip after the package is updated`() {
        val buyer = factory.buyerNamed("buyer")
        val travelPackage = factory.packageNamed("París Romántico")
        purchaseService.purchase(buyer.username, travelPackage.id!!)
        travelPackage.name = "París actualizado"
        travelPackage.price = java.math.BigDecimal("1800.00")
        travelPackageRepository.save(travelPackage)

        val history = purchaseService.findMine(buyer.username).content.single()
        val historyDto = PurchaseDto.fromModel(history)

        assertEquals("París Romántico", historyDto.travelPackage.name)
        assertEquals(java.math.BigDecimal("1500.00"), historyDto.travelPackage.price)
        assertEquals(java.math.BigDecimal("1500.00"), historyDto.purchasePrice)
    }

    @Test
    fun `02 - purchase should abort atomically without needing compensation when flights reject batch sale`() {
        val buyer = factory.buyerNamed("buyer")
        val travelPackage = factory.packageNamed("París Romántico")
        Mockito
            .`when`(flightsClient.sellBatch(Mockito.anyList()))
            .thenThrow(IllegalArgumentException("The flight has no availability."))

        val exception =
            assertThrows(IllegalArgumentException::class.java) {
                purchaseService.purchase(buyer.username, travelPackage.id!!)
            }

        assertEquals("The flight has no availability.", exception.message)
        Mockito.verify(flightsClient, Mockito.never()).cancelSale(Mockito.anyLong())
        assertEquals(PurchaseOutboxStatus.ABORTED, outboxRepository.findAll().single().status)
    }

    @Test
    fun `02b - purchase should release both seats when the package is archived while they are sold`() {
        val buyer = factory.buyerNamed("buyer")
        val travelPackage = factory.packageNamed("París Romántico")
        Mockito.`when`(flightsClient.sellBatch(Mockito.anyList())).thenAnswer { invocation ->
            travelPackage.active = false
            travelPackageRepository.saveAndFlush(travelPackage)
            val items = invocation.getArgument<List<ExternalBatchSaleItemDto>>(0)
            items.mapIndexed { index, item -> ExternalFlightSaleDto(10L + index, item.flightId, item.passengerName) }
        }

        val exception =
            assertThrows(IllegalArgumentException::class.java) {
                purchaseService.purchase(buyer.username, travelPackage.id!!)
            }

        assertEquals("Este paquete está archivado y no admite nuevas compras.", exception.message)
        Mockito.verify(flightsClient).cancelSale(10L)
        Mockito.verify(flightsClient).cancelSale(11L)
        assertEquals(0, purchaseRepository.count())
        assertEquals(PurchaseOutboxStatus.COMPENSATED, outboxRepository.findAll().single().status)
    }

    @Test
    fun `02c - a completed purchase is counted, timed by step and left in the trail`() {
        val buyer = factory.buyerNamed("buyer")
        val travelPackage = factory.packageNamed("París Romántico")
        val completedBefore = purchases("completed")
        val ticketsBefore = steps("ticket")

        val purchase = purchaseService.purchase(buyer.username, travelPackage.id!!)

        assertEquals(completedBefore + 1, purchases("completed"))
        assertEquals(ticketsBefore + 1, steps("ticket"))
        assertEquals(0.0, meterRegistry.get(DomainMetrics.PURCHASES_IN_FLIGHT).gauge().value())
        val record = trail.recent().first()
        assertEquals("purchase", record.flow)
        assertEquals("completed", record.outcome)
        assertEquals(purchase.id, record.purchaseId)
        assertEquals("París Romántico", record.packageName)
        assertEquals(listOf("read", "seats", "ticket"), record.steps.keys.toList())
    }

    @Test
    fun `02d - a sold out flight is counted as no seats without leaving a partial compensation`() {
        val buyer = factory.buyerNamed("buyer")
        val travelPackage = factory.packageNamed("París Romántico")
        Mockito
            .`when`(flightsClient.sellBatch(Mockito.anyList()))
            .thenThrow(IllegalArgumentException("The flight has no availability."))
        val soldOutBefore = purchases("no_seats")
        val givenBackBefore = compensations("ok")

        assertThrows(IllegalArgumentException::class.java) {
            purchaseService.purchase(buyer.username, travelPackage.id!!)
        }

        assertEquals(soldOutBefore + 1, purchases("no_seats"))
        assertEquals(givenBackBefore, compensations("ok"))
        assertEquals("no_seats", trail.recent().first().outcome)
        assertEquals(
            listOf("read", "seats"),
            trail
                .recent()
                .first()
                .steps.keys
                .toList(),
        )
    }

    @Test
    fun `02e - archived package while seats are sold persists failed compensation in outbox`() {
        val buyer = factory.buyerNamed("buyer")
        val travelPackage = factory.packageNamed("París Romántico")
        Mockito.`when`(flightsClient.sellBatch(Mockito.anyList())).thenAnswer { invocation ->
            travelPackage.active = false
            travelPackageRepository.saveAndFlush(travelPackage)
            val items = invocation.getArgument<List<ExternalBatchSaleItemDto>>(0)
            items.mapIndexed { index, item -> ExternalFlightSaleDto(10L + index, item.flightId, item.passengerName) }
        }
        Mockito.doThrow(IllegalStateException("flights is down")).`when`(flightsClient).cancelSale(11L)
        val changedBefore = purchases("package_changed")
        val givenBackBefore = compensations("ok")
        val lostBefore = compensations("failed")

        assertThrows(IllegalArgumentException::class.java) {
            purchaseService.purchase(buyer.username, travelPackage.id!!)
        }

        assertEquals(changedBefore + 1, purchases("package_changed"))
        assertEquals(givenBackBefore + 1, compensations("ok"))
        assertEquals(lostBefore + 1, compensations("failed"))
        val pending = outboxRepository.findAll().single()
        assertEquals(PurchaseOutboxStatus.COMPENSATION_PENDING, pending.status)
        assertEquals(null, pending.outboundSaleId)
        assertEquals(11L, pending.returnSaleId)

        // Once flights-service recovers, the outbox reconciles only the pending return sale.
        Mockito.doNothing().`when`(flightsClient).cancelSale(11L)
        pending.nextAttemptAt = LocalDateTime.now().minusSeconds(1)
        outboxRepository.saveAndFlush(pending)

        val reconciled = reconciliationService.reconcilePending()

        assertEquals(1, reconciled)
        Mockito.verify(flightsClient, Mockito.times(1)).cancelSale(10L)
        Mockito.verify(flightsClient, Mockito.times(2)).cancelSale(11L)
        assertEquals(PurchaseOutboxStatus.COMPENSATED, outboxRepository.findAll().single().status)
    }

    private fun purchases(outcome: String): Double =
        meterRegistry
            .get("ctv.purchases")
            .tag("outcome", outcome)
            .counter()
            .count()

    private fun compensations(result: String): Double =
        meterRegistry
            .get(DomainMetrics.COMPENSATIONS)
            .tag("result", result)
            .counter()
            .count()

    private fun steps(step: String): Long =
        meterRegistry
            .get("ctv.purchase.step")
            .tag("step", step)
            .timer()
            .count()

    @Test
    fun `03 - agency users cannot purchase packages`() {
        factory.agencyUserNamed("agency")
        val travelPackage = factory.packageNamed("París Romántico")

        val exception =
            assertThrows(org.springframework.security.access.AccessDeniedException::class.java) {
                purchaseService.purchase("agency", travelPackage.id!!)
            }

        assertEquals("Only buyers can purchase packages.", exception.message)
    }

    @Test
    fun `04 - findMine should return purchases of the buyer`() {
        val buyer = factory.buyerNamed("buyer")
        val travelPackage = factory.packageNamed("París Romántico")
        purchaseService.purchase(buyer.username, travelPackage.id!!)

        val purchases = purchaseService.findMine(buyer.username)

        assertEquals(1, purchases.totalElements)
        assertEquals(
            "París Romántico",
            purchases.content
                .first()
                .travelPackage.name,
        )
    }

    @Test
    fun `04a - findMine should not include purchases from other buyers`() {
        val buyer = factory.buyerNamed("buyer")
        val otherBuyer = factory.buyerNamed("other-buyer")
        val firstPackage = factory.packageNamed("París Romántico")
        val secondPackage = factory.packageNamed("Londres Clásico", destinationCode = "LON", destinationCity = "London")
        purchaseService.purchase(buyer.username, firstPackage.id!!)
        purchaseService.purchase(otherBuyer.username, secondPackage.id!!)

        val purchases = purchaseService.findMine(buyer.username)

        assertEquals(listOf("París Romántico"), purchases.content.map { it.travelPackage.name })
    }

    @Test
    fun `04b - findMine should reject users that are not buyers`() {
        factory.agencyUserNamed("agency")

        val exception =
            assertThrows(org.springframework.security.access.AccessDeniedException::class.java) {
                purchaseService.findMine("agency")
            }

        assertEquals("Only buyers can list their purchase history.", exception.message)
    }

    @Test
    fun `04c - purchase history should paginate and report total pages`() {
        val buyer = factory.buyerNamed("buyer")
        val firstPackage = factory.packageNamed("París Romántico")
        val secondPackage = factory.packageNamed("Londres Clásico", destinationCode = "LON", destinationCity = "London")
        purchaseService.purchase(buyer.username, firstPackage.id!!)
        purchaseService.purchase(buyer.username, secondPackage.id!!)

        val firstPage = purchaseService.findMine(buyer.username, page = 0, size = 1)
        val secondPage = purchaseService.findMine(buyer.username, page = 1, size = 1)

        assertEquals(2, firstPage.totalElements)
        assertEquals(2, firstPage.totalPages)
        assertEquals(1, firstPage.content.size)
        assertEquals(0, firstPage.number)
        assertEquals(1, secondPage.number)
        assertEquals(1, secondPage.content.size)
        assertNotNull(firstPage.content.single().id)
        assertNotNull(secondPage.content.single().id)
        org.junit.jupiter.api.Assertions
            .assertNotEquals(firstPage.content.single().id, secondPage.content.single().id)
    }

    @Test
    fun `05 - findForAgency should return sales of the agency`() {
        factory.agencyUserNamed("agency")
        val buyer = factory.buyerNamed("buyer")
        val travelPackage = factory.packageNamed("París Romántico")
        purchaseService.purchase(buyer.username, travelPackage.id!!)

        val sales = purchaseService.findForAgency("agency")

        assertEquals(1, sales.totalElements)
        assertEquals(
            buyer.username,
            sales.content
                .first()
                .buyer.username,
        )
    }

    @Test
    fun `05b - agency history should filter by buyer package and purchase date`() {
        factory.agencyUserNamed("agency")
        val buyer = factory.buyerNamed("buyer")
        val otherBuyer = factory.buyerNamed("other-buyer")
        val matchingPackage = factory.packageNamed("París Romántico")
        val otherPackage = factory.packageNamed("Londres Clásico", destinationCode = "LON", destinationCity = "London")
        purchaseService.purchase(buyer.username, matchingPackage.id!!)
        purchaseService.purchase(otherBuyer.username, otherPackage.id!!)
        val today = LocalDate.now()

        val results =
            purchaseService.findForAgency(
                username = "agency",
                page = 0,
                size = 5,
                buyerUsername = buyer.username,
                packageName = "románt",
                from = today,
                to = today,
            )

        assertEquals(1, results.totalElements)
        assertEquals(
            buyer.username,
            results.content
                .single()
                .buyer.username,
        )
        assertEquals(
            "París Romántico",
            results.content
                .single()
                .travelPackage.name,
        )
    }

    @Test
    fun `05c - history rejects invalid pagination and inverted date range`() {
        val buyer = factory.buyerNamed("buyer")
        factory.agencyUserNamed("agency")

        assertThrows(IllegalArgumentException::class.java) { purchaseService.findMine(buyer.username, page = -1) }
        assertThrows(IllegalArgumentException::class.java) { purchaseService.findMine(buyer.username, size = 101) }
        assertThrows(IllegalArgumentException::class.java) {
            purchaseService.findForAgency("agency", from = LocalDate.now(), to = LocalDate.now().minusDays(1))
        }
    }

    @Test
    fun `05a - findForAgency should not include sales from other agencies`() {
        factory.agencyUserNamed("agency")
        factory.agencyUserNamed("other-agency", agencyName = "Otra agencia")
        val buyer = factory.buyerNamed("buyer")
        val otherBuyer = factory.buyerNamed("other-buyer")
        val agencyPackage = factory.packageNamed("París Romántico")
        val otherAgencyPackage =
            factory.packageNamed(
                "Londres Clásico",
                destinationCode = "LON",
                destinationCity = "London",
                agencyName = "Otra agencia",
            )
        purchaseService.purchase(buyer.username, agencyPackage.id!!)
        purchaseService.purchase(otherBuyer.username, otherAgencyPackage.id!!)

        val sales = purchaseService.findForAgency("agency")

        assertEquals(listOf("París Romántico"), sales.content.map { it.travelPackage.name })
    }

    @Test
    fun `06 - buyers cannot list agency purchases`() {
        val buyer = factory.buyerNamed("buyer")

        val exception =
            assertThrows(org.springframework.security.access.AccessDeniedException::class.java) {
                purchaseService.findForAgency(buyer.username)
            }

        assertEquals("Only agency users can list agency purchases.", exception.message)
    }

    @Test
    fun `07 - concurrent buyers on last seats sell every seat without splitting flights`() {
        val seats = 5
        val buyersCount = 12
        val buyers = (0 until buyersCount).map { factory.buyerNamed("buyer-$it") }
        val travelPackage = factory.packageNamed("París Romántico")
        val outboundSeats = AtomicInteger(seats)
        val returnSeats = AtomicInteger(seats)
        val saleIds = AtomicLong(100L)
        val soldFlightBySaleId = java.util.concurrent.ConcurrentHashMap<Long, Long>()

        Mockito.reset(flightsClient)
        Mockito
            .`when`(flightsClient.sellBatch(Mockito.anyList()))
            .thenAnswer { invocation ->
                val items = invocation.getArgument<List<ExternalBatchSaleItemDto>>(0)
                val sold = mutableListOf<ExternalFlightSaleDto>()
                try {
                    for (item in items) {
                        val flightId = item.flightId
                        val passenger = item.passengerName
                        val counter = if (flightId == 1L) outboundSeats else returnSeats
                        synchronized(counter) {
                            if (counter.get() <= 0) {
                                throw IllegalArgumentException("The flight has no availability.")
                            }
                            counter.decrementAndGet()
                        }
                        val saleId = saleIds.incrementAndGet()
                        soldFlightBySaleId[saleId] = flightId
                        sold += ExternalFlightSaleDto(saleId, flightId, passenger)
                    }
                    sold
                } catch (ex: Exception) {
                    sold.forEach { sale ->
                        when (soldFlightBySaleId.remove(sale.id)) {
                            1L -> outboundSeats.incrementAndGet()
                            2L -> returnSeats.incrementAndGet()
                        }
                    }
                    throw ex
                }
            }
        Mockito
            .doAnswer { invocation ->
                val saleId = invocation.getArgument<Long>(0)
                when (soldFlightBySaleId.remove(saleId)) {
                    1L -> outboundSeats.incrementAndGet()
                    2L -> returnSeats.incrementAndGet()
                }
                null
            }.`when`(flightsClient)
            .cancelSale(Mockito.anyLong())

        val pool = Executors.newFixedThreadPool(buyersCount)
        val startGate = CountDownLatch(1)
        val readyGate = CountDownLatch(buyersCount)
        val succeeded = AtomicInteger(0)
        val rejected = AtomicInteger(0)
        try {
            val futures =
                buyers.map { buyer ->
                    pool.submit {
                        readyGate.countDown()
                        startGate.await()
                        try {
                            purchaseService.purchase(buyer.username, travelPackage.id!!)
                            succeeded.incrementAndGet()
                        } catch (_: IllegalArgumentException) {
                            rejected.incrementAndGet()
                        }
                    }
                }
            readyGate.await(5, TimeUnit.SECONDS)
            startGate.countDown()
            futures.forEach { it.get(10, TimeUnit.SECONDS) }
        } finally {
            pool.shutdownNow()
        }

        assertEquals(seats, succeeded.get())
        assertEquals(buyersCount - seats, rejected.get())
        assertEquals(0, outboundSeats.get())
        assertEquals(0, returnSeats.get())
        assertEquals(seats.toLong(), purchaseRepository.count())
    }

    @Test
    fun `08 - sells lower flight id first and preserves outbound and return sale ids`() {
        val buyer = factory.buyerNamed("buyer")
        val travelPackage = factory.packageNamed("París Invertido")
        travelPackage.outboundFlightId = 20L
        travelPackage.returnFlightId = 10L
        travelPackageRepository.saveAndFlush(travelPackage)

        var capturedItems: List<ExternalBatchSaleItemDto> = emptyList()
        Mockito
            .`when`(flightsClient.sellBatch(Mockito.anyList()))
            .thenAnswer { invocation ->
                val items = invocation.getArgument<List<ExternalBatchSaleItemDto>>(0)
                capturedItems = items
                items.map { item ->
                    val saleId = if (item.flightId == 10L) 110L else 120L
                    ExternalFlightSaleDto(saleId, item.flightId, item.passengerName)
                }
            }

        val purchase = purchaseService.purchase(buyer.username, travelPackage.id!!)

        assertEquals(listOf(10L, 20L), capturedItems.map { it.flightId })
        assertEquals(120L, purchase.outboundSaleId)
        assertEquals(110L, purchase.returnSaleId)
    }

    @Test
    fun `09 - same buyer cannot buy the same active package twice and rejection does not count as technical error`() {
        val buyer = factory.buyerNamed("buyer")
        val travelPackage = factory.packageNamed("París Romántico")
        purchaseService.purchase(buyer.username, travelPackage.id!!)
        val rejectedBefore = purchases("rejected")
        val errorBefore = purchases("error")

        assertThrows(DuplicatePurchaseException::class.java) {
            purchaseService.purchase(buyer.username, travelPackage.id!!)
        }

        Mockito.verify(flightsClient, Mockito.times(1)).sellBatch(Mockito.anyList())
        assertEquals(1, purchaseRepository.count())
        assertEquals(rejectedBefore + 1, purchases("rejected"))
        assertEquals(errorBefore, purchases("error"))
    }

    @Test
    fun `10 - concurrent double click by same buyer on same package creates only one purchase`() {
        val buyer = factory.buyerNamed("buyer")
        val travelPackage = factory.packageNamed("París Romántico")
        val pool = Executors.newFixedThreadPool(2)
        val ready = CountDownLatch(2)
        val start = CountDownLatch(1)
        val succeeded = AtomicInteger(0)
        val duplicates = AtomicInteger(0)

        try {
            val futures =
                (1..2).map {
                    pool.submit {
                        ready.countDown()
                        start.await()
                        try {
                            purchaseService.purchase(buyer.username, travelPackage.id!!)
                            succeeded.incrementAndGet()
                        } catch (_: DuplicatePurchaseException) {
                            duplicates.incrementAndGet()
                        }
                    }
                }
            ready.await(5, TimeUnit.SECONDS)
            start.countDown()
            futures.forEach { it.get(10, TimeUnit.SECONDS) }
        } finally {
            pool.shutdownNow()
        }

        assertEquals(1, succeeded.get())
        assertEquals(1, duplicates.get())
        assertEquals(1, purchaseRepository.count())
        Mockito.verify(flightsClient, Mockito.times(1)).sellBatch(Mockito.anyList())
    }

    @Test
    fun `11 - stale RESERVING outbox left by a backend crash reconciles seats by reservation keys`() {
        val buyer = factory.buyerNamed("buyer")
        val travelPackage = factory.packageNamed("París Romántico")
        val stale =
            PurchaseOutbox.start(
                buyerId = buyer.id!!,
                packageId = travelPackage.id!!,
                outboundFlightId = travelPackage.outboundFlightId,
                returnFlightId = travelPackage.returnFlightId,
                at = LocalDateTime.now().minusMinutes(5),
            )
        outboxRepository.saveAndFlush(stale)

        val reconciled = reconciliationService.reconcilePending()

        assertEquals(1, reconciled)
        Mockito.verify(flightsClient).releaseByKeys(
            listOf(stale.outboundReservationKey, stale.returnReservationKey),
        )
        assertEquals(PurchaseOutboxStatus.COMPENSATED, outboxRepository.findById(stale.id!!).orElseThrow().status)
        // Buyer can purchase once the crashed attempt is reconciled.
        val purchase = purchaseService.purchase(buyer.username, travelPackage.id!!)
        assertNotNull(purchase.id)
    }

    @Test
    fun `12 - ambiguous sellBatch outage schedules outbox reconciliation by reservation keys`() {
        val buyer = factory.buyerNamed("buyer")
        val travelPackage = factory.packageNamed("París Romántico")
        Mockito
            .`when`(flightsClient.sellBatch(Mockito.anyList()))
            .thenThrow(FlightsServiceUnavailableException("Connection reset"))

        assertThrows(FlightsServiceUnavailableException::class.java) {
            purchaseService.purchase(buyer.username, travelPackage.id!!)
        }

        val pending = outboxRepository.findAll().single()
        assertEquals(PurchaseOutboxStatus.COMPENSATION_PENDING, pending.status)
        pending.nextAttemptAt = LocalDateTime.now().minusSeconds(1)
        outboxRepository.saveAndFlush(pending)

        val reconciled = reconciliationService.reconcilePending()

        assertEquals(1, reconciled)
        Mockito.verify(flightsClient).releaseByKeys(
            listOf(pending.outboundReservationKey, pending.returnReservationKey),
        )
        assertEquals(PurchaseOutboxStatus.COMPENSATED, outboxRepository.findById(pending.id!!).orElseThrow().status)
    }

    @Test
    fun `13 - deleting an unpurchased package succeeds even after an aborted purchase attempt`() {
        val agencyUser = factory.agencyUserNamed("agency")
        val buyer = factory.buyerNamed("buyer")
        val travelPackage = factory.packageNamed("Paquete efímero")
        Mockito
            .`when`(flightsClient.sellBatch(Mockito.anyList()))
            .thenThrow(IllegalArgumentException("The flight has no availability."))

        assertThrows(IllegalArgumentException::class.java) {
            purchaseService.purchase(buyer.username, travelPackage.id!!)
        }
        assertEquals(1, outboxRepository.count())

        travelPackageService.deleteById(agencyUser.username, travelPackage.id!!)
        assertEquals(0, travelPackageRepository.count())
    }

    @Test
    fun `14 - buyer disabled or agency deactivated mid-purchase aborts commit and compensates seats`() {
        val buyer = factory.buyerNamed("buyer")
        val travelPackage = factory.packageNamed("París Romántico")
        Mockito.`when`(flightsClient.sellBatch(Mockito.anyList())).thenAnswer { invocation ->
            buyer.enabled = false
            userRepository.saveAndFlush(buyer)
            val items = invocation.getArgument<List<ExternalBatchSaleItemDto>>(0)
            items.mapIndexed { index, item -> ExternalFlightSaleDto(10L + index, item.flightId, item.passengerName) }
        }

        assertThrows(org.springframework.security.access.AccessDeniedException::class.java) {
            purchaseService.purchase(buyer.username, travelPackage.id!!)
        }
        Mockito.verify(flightsClient).cancelSale(10L)
        Mockito.verify(flightsClient).cancelSale(11L)
        assertEquals(0, purchaseRepository.count())

        Mockito.reset(flightsClient)
        buyer.enabled = true
        userRepository.saveAndFlush(buyer)
        Mockito.`when`(flightsClient.sellBatch(Mockito.anyList())).thenAnswer { invocation ->
            val agency = travelPackage.agency
            agency.active = false
            agencyRepository.saveAndFlush(agency)
            val items = invocation.getArgument<List<ExternalBatchSaleItemDto>>(0)
            items.mapIndexed { index, item -> ExternalFlightSaleDto(20L + index, item.flightId, item.passengerName) }
        }

        assertThrows(IllegalArgumentException::class.java) {
            purchaseService.purchase(buyer.username, travelPackage.id!!)
        }
        Mockito.verify(flightsClient).cancelSale(20L)
        Mockito.verify(flightsClient).cancelSale(21L)
        assertEquals(0, purchaseRepository.count())
    }

    @Test
    fun `15 - scheduled reconciliation retries failed key release with backoff and skips non-due entries`() {
        val buyer = factory.buyerNamed("buyer")
        val otherBuyer = factory.buyerNamed("other-buyer")
        val travelPackage = factory.packageNamed("París Romántico")
        val stale =
            PurchaseOutbox.start(
                buyerId = buyer.id!!,
                packageId = travelPackage.id!!,
                outboundFlightId = travelPackage.outboundFlightId,
                returnFlightId = travelPackage.returnFlightId,
                at = LocalDateTime.now().minusMinutes(5),
            )
        val fresh =
            PurchaseOutbox.start(
                buyerId = otherBuyer.id!!,
                packageId = travelPackage.id!!,
                outboundFlightId = travelPackage.outboundFlightId,
                returnFlightId = travelPackage.returnFlightId,
                at = LocalDateTime.now(),
            )
        outboxRepository.saveAndFlush(stale)
        outboxRepository.saveAndFlush(fresh)

        Mockito
            .doThrow(FlightsServiceUnavailableException("Connection timeout"))
            .`when`(flightsClient)
            .releaseByKeys(Mockito.anyList())

        reconciliationService.scheduledReconciliation()

        val afterFirstFailure = outboxRepository.findById(stale.id!!).orElseThrow()
        assertEquals(PurchaseOutboxStatus.COMPENSATION_PENDING, afterFirstFailure.status)
        assertEquals(1, afterFirstFailure.attempts)
        assertEquals("Connection timeout", afterFirstFailure.lastError)
        assertNotNull(afterFirstFailure.nextAttemptAt)
        assertEquals(0, reconciliationService.reconcilePending())

        Mockito.reset(flightsClient)
        afterFirstFailure.nextAttemptAt = LocalDateTime.now().minusSeconds(1)
        outboxRepository.saveAndFlush(afterFirstFailure)

        reconciliationService.scheduledReconciliation()

        assertEquals(PurchaseOutboxStatus.COMPENSATED, outboxRepository.findById(stale.id!!).orElseThrow().status)
        assertEquals(PurchaseOutboxStatus.RESERVING, outboxRepository.findById(fresh.id!!).orElseThrow().status)
    }

    @Test
    fun `16 - outbox reconciliation handles partial sale-id compensation failures and missing sales`() {
        val buyerOne = factory.buyerNamed("buyer-one")
        val buyerTwo = factory.buyerNamed("buyer-two")
        val travelPackage = factory.packageNamed("París Romántico")
        val partial =
            PurchaseOutbox.start(
                buyerId = buyerOne.id!!,
                packageId = travelPackage.id!!,
                outboundFlightId = travelPackage.outboundFlightId,
                returnFlightId = travelPackage.returnFlightId,
                at = LocalDateTime.now().minusMinutes(3),
            )
        partial.markCompensationPending(
            outboundSaleId = 50L,
            returnSaleId = 51L,
            nextAttemptAt = LocalDateTime.now().minusSeconds(5),
            error = "initial commit failure",
            at = LocalDateTime.now().minusMinutes(1),
        )
        val singleLeg =
            PurchaseOutbox.start(
                buyerId = buyerTwo.id!!,
                packageId = travelPackage.id!!,
                outboundFlightId = travelPackage.outboundFlightId,
                returnFlightId = travelPackage.returnFlightId,
                at = LocalDateTime.now().minusMinutes(3),
            )
        singleLeg.markCompensationPending(
            outboundSaleId = 52L,
            returnSaleId = null,
            nextAttemptAt = LocalDateTime.now().minusSeconds(5),
            at = LocalDateTime.now().minusMinutes(1),
        )
        outboxRepository.saveAndFlush(partial)
        outboxRepository.saveAndFlush(singleLeg)

        Mockito.doThrow(EntityNotFoundException("Sale 50 not found")).`when`(flightsClient).cancelSale(50L)
        Mockito.doThrow(FlightsServiceUnavailableException("Slow flights")).`when`(flightsClient).cancelSale(51L)

        val firstPass = reconciliationService.reconcilePending()

        assertEquals(1, firstPass)
        val updatedPartial = outboxRepository.findById(partial.id!!).orElseThrow()
        assertEquals(PurchaseOutboxStatus.COMPENSATION_PENDING, updatedPartial.status)
        assertNull(updatedPartial.outboundSaleId)
        assertEquals(51L, updatedPartial.returnSaleId)
        assertEquals(1, updatedPartial.attempts)
        assertEquals(PurchaseOutboxStatus.COMPENSATED, outboxRepository.findById(singleLeg.id!!).orElseThrow().status)

        Mockito.reset(flightsClient)
        updatedPartial.nextAttemptAt = LocalDateTime.now().minusSeconds(1)
        outboxRepository.saveAndFlush(updatedPartial)

        assertEquals(1, reconciliationService.reconcilePending())
        assertEquals(PurchaseOutboxStatus.COMPENSATED, outboxRepository.findById(partial.id!!).orElseThrow().status)
    }

    @Test
    fun `17 - failed seat compensation during commit leaves outbox pending and non-admin findForAdmin rejects`() {
        val buyer = factory.buyerNamed("buyer")
        assertThrows(org.springframework.security.access.AccessDeniedException::class.java) {
            purchaseService.findForAdmin(buyer.username, 0, 10, null, null, null, null)
        }

        val travelPackage = factory.packageNamed("París Romántico")
        Mockito.`when`(flightsClient.sellBatch(Mockito.anyList())).thenAnswer { invocation ->
            buyer.enabled = false
            userRepository.saveAndFlush(buyer)
            val items = invocation.getArgument<List<ExternalBatchSaleItemDto>>(0)
            items.mapIndexed { index, item -> ExternalFlightSaleDto(30L + index, item.flightId, item.passengerName) }
        }
        Mockito.doThrow(EntityNotFoundException("Gone")).`when`(flightsClient).cancelSale(30L)
        Mockito.doThrow(RuntimeException("Timeout")).`when`(flightsClient).cancelSale(31L)

        assertThrows(org.springframework.security.access.AccessDeniedException::class.java) {
            purchaseService.purchase(buyer.username, travelPackage.id!!)
        }

        val pending = outboxRepository.findAll().single()
        assertEquals(PurchaseOutboxStatus.COMPENSATION_PENDING, pending.status)
        assertNull(pending.outboundSaleId)
        assertEquals(31L, pending.returnSaleId)
    }

    @Test
    fun `18 - flight change mid-purchase rejects commit and compensates reserved seats`() {
        val buyer = factory.buyerNamed("buyer")
        val travelPackage = factory.packageNamed("París Romántico")
        Mockito.`when`(flightsClient.sellBatch(Mockito.anyList())).thenAnswer { invocation ->
            travelPackage.outboundFlightId = 999L
            travelPackageRepository.saveAndFlush(travelPackage)
            val items = invocation.getArgument<List<ExternalBatchSaleItemDto>>(0)
            items.mapIndexed { index, item -> ExternalFlightSaleDto(40L + index, item.flightId, item.passengerName) }
        }

        assertThrows(IllegalArgumentException::class.java) {
            purchaseService.purchase(buyer.username, travelPackage.id!!)
        }
        Mockito.verify(flightsClient).cancelSale(40L)
        Mockito.verify(flightsClient).cancelSale(41L)
        assertEquals(0, purchaseRepository.count())
    }
}
