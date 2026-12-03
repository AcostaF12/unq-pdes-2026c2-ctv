package unq.pdes.backend.service

import jakarta.persistence.EntityNotFoundException
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.data.domain.PageRequest
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Service
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import unq.pdes.backend.external.flights.FlightsClient
import unq.pdes.backend.metrics.DomainMetrics
import unq.pdes.backend.model.PurchaseOutbox
import unq.pdes.backend.model.PurchaseOutboxStatus
import unq.pdes.backend.persistence.jpa.PurchaseOutboxRepository
import java.time.Duration
import java.time.LocalDateTime

/**
 * Reconciles interrupted purchase sagas (RESERVING rows left behind by a crash between
 * reserving seats and committing the purchase) and retries failed seat compensations
 * persisted in [PurchaseOutbox].
 */
@Service
class PurchaseReconciliationService(
    private val outboxRepository: PurchaseOutboxRepository,
    private val flightsClient: FlightsClient,
    transactionManager: PlatformTransactionManager,
    private val metrics: DomainMetrics,
    @Value("\${app.purchase.outbox.stale-after:30s}") private val staleAfter: Duration = Duration.ofSeconds(30),
    @Value("\${app.purchase.outbox.claim-lease:30s}") private val claimLease: Duration = Duration.ofSeconds(30),
    @Value("\${app.purchase.outbox.initial-retry-delay:5s}") private val initialRetryDelay: Duration = Duration.ofSeconds(5),
    @Value("\${app.purchase.outbox.max-retry-delay:300s}") private val maxRetryDelay: Duration = Duration.ofSeconds(300),
    @Value("\${app.purchase.outbox.batch-size:20}") private val batchSize: Int = 20,
) {
    private val logger = LoggerFactory.getLogger(javaClass)
    private val readTransactions = TransactionTemplate(transactionManager).apply { isReadOnly = true }
    private val writeTransactions = TransactionTemplate(transactionManager)

    @Scheduled(fixedDelayString = "\${app.purchase.outbox.poll-interval:5000}")
    fun scheduledReconciliation() {
        reconcilePending()
    }

    fun reconcilePending(): Int {
        val now = LocalDateTime.now()
        val dueIds =
            readTransactions
                .execute {
                    outboxRepository.findDueIds(now, now.minus(staleAfter), PageRequest.of(0, batchSize))
                }.orEmpty()
        var reconciled = 0
        for (id in dueIds) {
            if (reconcileOne(id)) {
                reconciled += 1
            }
        }
        return reconciled
    }

    private fun reconcileOne(id: Long): Boolean {
        val claimed = claimEntry(id) ?: return false
        val result = attemptRelease(claimed)
        val now = LocalDateTime.now()
        writeTransactions.executeWithoutResult {
            val entry = outboxRepository.findForUpdate(id) ?: return@executeWithoutResult
            if (entry.status != PurchaseOutboxStatus.RESERVING && entry.status != PurchaseOutboxStatus.COMPENSATION_PENDING) {
                return@executeWithoutResult
            }
            if (result.succeeded) {
                entry.markCompensated(now)
            } else {
                val delay = retryDelay(entry.attempts + 1)
                entry.recordCompensationFailure(
                    outboundReleased = result.outboundReleased,
                    returnReleased = result.returnReleased,
                    nextAttemptAt = now.plus(delay),
                    error = result.errorMessage,
                    at = now,
                )
            }
            outboxRepository.save(entry)
        }
        metrics.outboxReconciliation(result.succeeded)
        if (result.succeeded) {
            logger.info("Reconciled purchase outbox {} (packageId={}, buyerId={})", id, claimed.packageId, claimed.buyerId)
        } else {
            logger.warn(
                "Could not reconcile purchase outbox {} (packageId={}, buyerId={}): {}",
                id,
                claimed.packageId,
                claimed.buyerId,
                result.errorMessage,
            )
        }
        return result.succeeded
    }

    private fun claimEntry(id: Long): PurchaseOutbox? =
        writeTransactions.execute {
            val entry = outboxRepository.findForUpdate(id) ?: return@execute null
            val now = LocalDateTime.now()
            val due =
                when (entry.status) {
                    PurchaseOutboxStatus.COMPENSATION_PENDING ->
                        entry.nextAttemptAt == null || !entry.nextAttemptAt!!.isAfter(now)
                    PurchaseOutboxStatus.RESERVING ->
                        !entry.updatedAt.isAfter(now.minus(staleAfter)) &&
                            (entry.nextAttemptAt == null || !entry.nextAttemptAt!!.isAfter(now))
                    else -> false
                }
            if (!due) {
                return@execute null
            }
            entry.claim(now.plus(claimLease), now)
            outboxRepository.save(entry)
        }

    private fun attemptRelease(entry: PurchaseOutbox): ReleaseResult {
        val outboundId = entry.outboundSaleId
        val returnId = entry.returnSaleId
        if (outboundId == null && returnId == null) {
            return try {
                flightsClient.releaseByKeys(listOf(entry.outboundReservationKey, entry.returnReservationKey))
                ReleaseResult(succeeded = true, outboundReleased = true, returnReleased = true)
            } catch (ex: Exception) {
                ReleaseResult(
                    succeeded = false,
                    outboundReleased = false,
                    returnReleased = false,
                    errorMessage = ex.message,
                )
            }
        }
        val outboundError = outboundId?.let(::tryCancelSale)
        val returnError = returnId?.let(::tryCancelSale)
        val outboundOk = outboundId == null || outboundError == null
        val returnOk = returnId == null || returnError == null
        val error = outboundError ?: returnError
        return ReleaseResult(
            succeeded = outboundOk && returnOk,
            outboundReleased = outboundId != null && outboundError == null,
            returnReleased = returnId != null && returnError == null,
            errorMessage = error?.message,
        )
    }

    private fun tryCancelSale(saleId: Long): Throwable? =
        try {
            flightsClient.cancelSale(saleId)
            null
        } catch (_: EntityNotFoundException) {
            null
        } catch (ex: Exception) {
            ex
        }

    private fun retryDelay(attempt: Int): Duration {
        val shift = (attempt - 1).coerceIn(0, MAX_BACKOFF_SHIFT)
        val seconds = initialRetryDelay.seconds * (1L shl shift)
        return Duration.ofSeconds(seconds.coerceAtMost(maxRetryDelay.seconds))
    }

    private class ReleaseResult(
        val succeeded: Boolean,
        val outboundReleased: Boolean,
        val returnReleased: Boolean,
        val errorMessage: String? = null,
    )

    private companion object {
        const val MAX_BACKOFF_SHIFT = 10
    }
}
