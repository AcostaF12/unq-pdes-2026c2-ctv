package unq.pdes.flightsservice.model

data class BatchSeatSale(
    val flightId: Long,
    val passengerName: String,
    val reservationKey: String? = null,
)
