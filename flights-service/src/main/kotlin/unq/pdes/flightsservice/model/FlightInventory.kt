package unq.pdes.flightsservice.model

/** Seats of the flights that have not left yet, added up by the database. Sums are null with no flights. */
interface FlightInventory {
    val flights: Long

    val soldOut: Long?

    val capacity: Long?

    val available: Long?
}
