package unq.pdes.backend.model

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.EnumType
import jakarta.persistence.Enumerated
import jakarta.persistence.GeneratedValue
import jakarta.persistence.GenerationType
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.time.LocalDateTime
import java.util.UUID

enum class PurchaseOutboxStatus {
    RESERVING,
    COMPLETED,
    COMPENSATION_PENDING,
    COMPENSATED,
    ABORTED,
}

@Entity
@Table(name = "purchase_outbox")
class PurchaseOutbox(
    @Column(name = "buyer_id", nullable = false)
    val buyerId: Long,
    @Column(name = "package_id", nullable = false)
    val packageId: Long,
    @Column(name = "outbound_flight_id", nullable = false)
    val outboundFlightId: Long,
    @Column(name = "return_flight_id", nullable = false)
    val returnFlightId: Long,
    @Column(name = "outbound_reservation_key", nullable = false, unique = true, length = 120)
    val outboundReservationKey: String,
    @Column(name = "return_reservation_key", nullable = false, unique = true, length = 120)
    val returnReservationKey: String,
    @Column(name = "created_at", nullable = false)
    val createdAt: LocalDateTime,
) {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    var id: Long? = null

    @Column(name = "outbound_sale_id")
    var outboundSaleId: Long? = null

    @Column(name = "return_sale_id")
    var returnSaleId: Long? = null

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 30)
    var status: PurchaseOutboxStatus = PurchaseOutboxStatus.RESERVING

    @Column(name = "active_lock")
    var activeLock: Boolean? = true

    @Column(name = "purchase_id")
    var purchaseId: Long? = null

    @Column(name = "attempts", nullable = false)
    var attempts: Int = 0

    @Column(name = "last_error", length = 500)
    var lastError: String? = null

    @Column(name = "updated_at", nullable = false)
    var updatedAt: LocalDateTime = createdAt

    @Column(name = "next_attempt_at")
    var nextAttemptAt: LocalDateTime? = null

    fun markCompleted(
        purchaseId: Long,
        outboundSaleId: Long?,
        returnSaleId: Long?,
        at: LocalDateTime,
    ) {
        this.purchaseId = purchaseId
        this.outboundSaleId = outboundSaleId
        this.returnSaleId = returnSaleId
        this.status = PurchaseOutboxStatus.COMPLETED
        this.activeLock = null
        this.nextAttemptAt = null
        this.lastError = null
        this.updatedAt = at
    }

    fun markAborted(
        at: LocalDateTime,
        reason: String? = null,
    ) {
        this.status = PurchaseOutboxStatus.ABORTED
        this.activeLock = null
        this.nextAttemptAt = null
        this.lastError = reason?.take(MAX_ERROR_LENGTH)
        this.updatedAt = at
    }

    fun markCompensationPending(
        outboundSaleId: Long?,
        returnSaleId: Long?,
        nextAttemptAt: LocalDateTime,
        error: String? = null,
        at: LocalDateTime,
    ) {
        this.outboundSaleId = outboundSaleId
        this.returnSaleId = returnSaleId
        this.status = PurchaseOutboxStatus.COMPENSATION_PENDING
        this.activeLock = null
        this.nextAttemptAt = nextAttemptAt
        this.lastError = error?.take(MAX_ERROR_LENGTH)
        this.updatedAt = at
    }

    fun recordCompensationFailure(
        outboundReleased: Boolean,
        returnReleased: Boolean,
        nextAttemptAt: LocalDateTime,
        error: String?,
        at: LocalDateTime,
    ) {
        if (outboundReleased) {
            this.outboundSaleId = null
        }
        if (returnReleased) {
            this.returnSaleId = null
        }
        this.status = PurchaseOutboxStatus.COMPENSATION_PENDING
        this.activeLock = null
        this.attempts += 1
        this.nextAttemptAt = nextAttemptAt
        this.lastError = error?.take(MAX_ERROR_LENGTH)
        this.updatedAt = at
    }

    fun markCompensated(at: LocalDateTime) {
        this.outboundSaleId = null
        this.returnSaleId = null
        this.status = PurchaseOutboxStatus.COMPENSATED
        this.activeLock = null
        this.nextAttemptAt = null
        this.lastError = null
        this.updatedAt = at
    }

    fun claim(
        leaseUntil: LocalDateTime,
        at: LocalDateTime,
    ) {
        this.nextAttemptAt = leaseUntil
        this.updatedAt = at
    }

    companion object {
        private const val MAX_ERROR_LENGTH = 500

        fun start(
            buyerId: Long,
            packageId: Long,
            outboundFlightId: Long,
            returnFlightId: Long,
            at: LocalDateTime = LocalDateTime.now(),
        ): PurchaseOutbox {
            val sagaId = UUID.randomUUID().toString()
            return PurchaseOutbox(
                buyerId = buyerId,
                packageId = packageId,
                outboundFlightId = outboundFlightId,
                returnFlightId = returnFlightId,
                outboundReservationKey = "ctv:$sagaId:outbound",
                returnReservationKey = "ctv:$sagaId:return",
                createdAt = at,
            )
        }
    }
}
