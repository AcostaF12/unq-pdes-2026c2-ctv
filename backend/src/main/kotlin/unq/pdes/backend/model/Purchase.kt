package unq.pdes.backend.model

import jakarta.persistence.Column
import jakarta.persistence.Embedded
import jakarta.persistence.Entity
import jakarta.persistence.EnumType
import jakarta.persistence.Enumerated
import jakarta.persistence.GeneratedValue
import jakarta.persistence.GenerationType
import jakarta.persistence.Id
import jakarta.persistence.JoinColumn
import jakarta.persistence.ManyToOne
import jakarta.persistence.Table
import unq.pdes.backend.model.history.PurchaseBuyerSnapshot
import unq.pdes.backend.model.history.PurchaseTravelSnapshot
import unq.pdes.backend.model.user.User
import java.math.BigDecimal
import java.time.LocalDateTime

@Entity
@Table(name = "purchases")
class Purchase private constructor(
    builder: Builder,
) {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    var id: Long? = builder.id

    @ManyToOne(optional = false)
    @JoinColumn(name = "buyer_id", nullable = false)
    var buyer: User = builder.buyer!!

    @Embedded
    var buyerSnapshot: PurchaseBuyerSnapshot = PurchaseBuyerSnapshot.from(builder.buyer!!)

    @ManyToOne(optional = false)
    @JoinColumn(name = "package_id", nullable = false)
    var travelPackage: TravelPackage = builder.travelPackage!!

    @Embedded
    var travelSnapshot: PurchaseTravelSnapshot = PurchaseTravelSnapshot.from(builder.travelPackage!!)

    @ManyToOne(optional = false)
    @JoinColumn(name = "agency_id", nullable = false)
    var agency: Agency = builder.agency!!

    @Column(name = "purchase_price", nullable = false, precision = 12, scale = 2)
    var purchasePrice: BigDecimal = builder.purchasePrice!!

    @Column(name = "purchased_at", nullable = false)
    var purchasedAt: LocalDateTime = builder.purchasedAt!!

    /** Seat sale ids in flights-service. Null for legacy purchases created before they were stored. */
    @Column(name = "outbound_sale_id")
    var outboundSaleId: Long? = builder.outboundSaleId

    @Column(name = "return_sale_id")
    var returnSaleId: Long? = builder.returnSaleId

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    var status: PurchaseStatus = PurchaseStatus.ACTIVE
        protected set

    @Column(name = "cancelled_at")
    var cancelledAt: LocalDateTime? = null
        protected set

    @Column(name = "active_lock")
    var activeLock: Boolean? = true
        protected set

    val isActive: Boolean
        get() = status == PurchaseStatus.ACTIVE

    /** Logical delete: the purchase stays in every history, flagged as cancelled. */
    fun cancel(at: LocalDateTime) {
        require(isActive) { "La compra ya fue cancelada." }
        status = PurchaseStatus.CANCELLED
        cancelledAt = at
        activeLock = null
    }

    override fun equals(other: Any?): Boolean = (other is Purchase) && id == other.id

    override fun hashCode(): Int = id.hashCode()

    override fun toString(): String =
        "Purchase(id=$id, buyer=${buyer.id}, package=${travelPackage.id}, " +
            "price=$purchasePrice, at=$purchasedAt, status=$status)"

    class Builder {
        var id: Long? = null
        var buyer: User? = null
        var travelPackage: TravelPackage? = null
        var agency: Agency? = null
        var purchasePrice: BigDecimal? = null
        var purchasedAt: LocalDateTime? = null
        var outboundSaleId: Long? = null
        var returnSaleId: Long? = null

        fun id(id: Long?) =
            apply {
                this.id = id
            }

        fun buyer(buyer: User) =
            apply {
                this.buyer = buyer
            }

        fun travelPackage(travelPackage: TravelPackage) =
            apply {
                this.travelPackage = travelPackage
            }

        fun agency(agency: Agency) =
            apply {
                this.agency = agency
            }

        fun purchasePrice(purchasePrice: BigDecimal) =
            apply {
                require(purchasePrice.signum() > 0) { "The purchase price must be greater than zero." }
                this.purchasePrice = purchasePrice
            }

        fun purchasedAt(purchasedAt: LocalDateTime) =
            apply {
                this.purchasedAt = purchasedAt
            }

        fun flightSales(
            outboundSaleId: Long?,
            returnSaleId: Long?,
        ) = apply {
            this.outboundSaleId = outboundSaleId
            this.returnSaleId = returnSaleId
        }

        fun build(): Purchase {
            requireNotNull(buyer) { "The purchase must have a buyer." }
            requireNotNull(travelPackage) { "The purchase must reference a package." }
            requireNotNull(agency) { "The purchase must belong to an agency." }
            requireNotNull(purchasePrice) { "The purchase must have a price." }
            requireNotNull(purchasedAt) { "The purchase must have a timestamp." }
            return Purchase(this)
        }
    }
}
