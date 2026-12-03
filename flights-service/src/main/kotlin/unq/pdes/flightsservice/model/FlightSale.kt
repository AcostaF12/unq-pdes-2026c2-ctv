package unq.pdes.flightsservice.model

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.GeneratedValue
import jakarta.persistence.GenerationType
import jakarta.persistence.Id
import jakarta.persistence.JoinColumn
import jakarta.persistence.ManyToOne
import jakarta.persistence.Table

@Entity
@Table(name = "flight_sales")
class FlightSale private constructor(
    builder: Builder,
) {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    var id: Long? = builder.id

    @ManyToOne(optional = false)
    @JoinColumn(name = "flight_id", nullable = false)
    var flight: Flight = builder.flight!!

    @Column(name = "passenger_name", nullable = false, length = 160)
    var passengerName: String = builder.passengerName!!

    @Column(name = "seed_key", unique = true, length = 300)
    var seedKey: String? = null

    @Column(name = "reservation_key", unique = true, length = 120)
    var reservationKey: String? = builder.reservationKey

    override fun equals(other: Any?): Boolean = (other is FlightSale) && id == other.id

    override fun hashCode(): Int = id.hashCode()

    override fun toString(): String = "FlightSale(id=$id, flight=${flight.id}, passengerName='$passengerName')"

    class Builder {
        var id: Long? = null
        var flight: Flight? = null
        var passengerName: String? = null
        var reservationKey: String? = null

        fun id(id: Long?) =
            apply {
                this.id = id
            }

        fun flight(flight: Flight) =
            apply {
                this.flight = flight
            }

        fun passengerName(passengerName: String) =
            apply {
                require(passengerName.isNotBlank()) { "The sale must have a passenger name." }
                this.passengerName = passengerName
            }

        fun reservationKey(reservationKey: String?) =
            apply {
                if (reservationKey != null) {
                    require(reservationKey.isNotBlank()) { "The reservation key must not be blank." }
                }
                this.reservationKey = reservationKey
            }

        fun build(): FlightSale {
            requireNotNull(flight) { "The sale must reference a flight." }
            requireNotNull(passengerName) { "The sale must have a passenger name." }
            return FlightSale(this)
        }
    }
}
