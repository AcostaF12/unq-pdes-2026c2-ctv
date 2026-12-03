package unq.pdes.flightsservice.tests.integration.service

import io.micrometer.core.instrument.MeterRegistry
import jakarta.persistence.EntityNotFoundException
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import unq.pdes.flightsservice.helpers.factory.PersistentObjectsFactory
import unq.pdes.flightsservice.helpers.service.DataServiceH2
import unq.pdes.flightsservice.metrics.FlightMetrics
import unq.pdes.flightsservice.model.BatchSeatSale
import unq.pdes.flightsservice.service.FlightInventoryService
import unq.pdes.flightsservice.service.FlightService
import java.time.LocalDate
import java.time.LocalTime

@SpringBootTest
class FlightServiceTest {
    @Autowired
    private lateinit var flightService: FlightService

    @Autowired
    private lateinit var factory: PersistentObjectsFactory

    @Autowired
    private lateinit var dataServiceH2: DataServiceH2

    @Autowired
    private lateinit var inventoryService: FlightInventoryService

    @Autowired
    private lateinit var meterRegistry: MeterRegistry

    @AfterEach
    fun tearDown() {
        dataServiceH2.deleteAll()
    }

    @Test
    fun `01 - create should return the flight with an id`() {
        val flight =
            flightService.create(
                "Aerolineas Argentinas",
                LocalDate.of(2026, 12, 1),
                LocalTime.of(8, 0),
                "BUE",
                "PAR",
                180,
                180,
            )

        assertNotNull(flight.id)
        assertEquals("BUE", flight.origin)
        assertEquals("PAR", flight.destination)
        assertEquals(180, flight.availability)
    }

    @Test
    fun `02 - create with invalid data should throw IllegalArgumentException`() {
        val exception =
            assertThrows(IllegalArgumentException::class.java) {
                flightService.create(
                    "Aerolineas Argentinas",
                    LocalDate.of(2026, 12, 1),
                    LocalTime.of(8, 0),
                    "BUE",
                    "BUE",
                    180,
                    180,
                )
            }

        assertEquals("Origin and destination must be different.", exception.message)
    }

    @Test
    fun `03 - findById should return the persisted flight`() {
        val persisted = factory.anyFlight()

        val found = flightService.findById(persisted.id!!)

        assertEquals(persisted.id, found.id)
    }

    @Test
    fun `04 - findById should throw EntityNotFoundException when not found`() {
        val exception =
            assertThrows(EntityNotFoundException::class.java) {
                flightService.findById(999L)
            }

        assertEquals("There is no Flight with id: 999.", exception.message)
    }

    @Test
    fun `05 - findAll should return all persisted flights`() {
        factory.flightFrom("BUE", "PAR")
        factory.flightFrom("BUE", "LON")

        assertEquals(2, flightService.findAll().size)
    }

    @Test
    fun `06 - search should only return flights with availability greater than zero`() {
        factory.flightWithAvailability(0)
        factory.flightWithAvailability(50)

        val result = flightService.search(null, null, null)

        assertEquals(1, result.size)
        assertEquals(50, result.first().availability)
    }

    @Test
    fun `07 - search should filter by destination`() {
        factory.flightFrom("BUE", "PAR")
        factory.flightFrom("BUE", "LON")

        val result = flightService.search(null, "LON", null)

        assertEquals(1, result.size)
        assertEquals("LON", result.first().destination)
    }

    @Test
    fun `08 - search should filter by origin`() {
        factory.flightFrom("BUE", "PAR")
        factory.flightFrom("ROM", "PAR")

        val result = flightService.search("ROM", null, null)

        assertEquals(1, result.size)
        assertEquals("ROM", result.first().origin)
    }

    @Test
    fun `09 - search should filter by date`() {
        val targetDate = LocalDate.of(2026, 12, 25)
        factory.flightOn(targetDate)
        factory.flightOn(LocalDate.of(2026, 12, 1))

        val result = flightService.search(null, null, targetDate)

        assertEquals(1, result.size)
        assertEquals(targetDate, result.first().flightDate)
    }

    @Test
    fun `10 - search without filters should return all available flights`() {
        factory.flightFrom("BUE", "PAR")
        factory.flightFrom("BUE", "LON")

        assertTrue(flightService.search(null, null, null).size == 2)
    }

    @Test
    fun `11 - sell should decrement availability and persist the sale`() {
        val flight = factory.flightWithAvailability(2)

        val sale = flightService.sell(flight.id!!, "Bruno Buyer")

        assertNotNull(sale.id)
        assertEquals("Bruno Buyer", sale.passengerName)
        assertEquals(1, flightService.findById(flight.id!!).availability)
    }

    @Test
    fun `12 - sell without availability should throw IllegalArgumentException`() {
        val flight = factory.flightWithAvailability(0)

        val exception =
            assertThrows(IllegalArgumentException::class.java) {
                flightService.sell(flight.id!!, "Bruno Buyer")
            }

        assertEquals("The flight has no availability.", exception.message)
    }

    @Test
    fun `13 - cancelSale should restore availability`() {
        val flight = factory.flightWithAvailability(1)
        val sale = flightService.sell(flight.id!!, "Bruno Buyer")

        flightService.cancelSale(sale.id!!)

        assertEquals(1, flightService.findById(flight.id!!).availability)
    }

    @Test
    fun `14 - seat sales and releases are counted by outcome and the wait for the lock is timed`() {
        val flight = factory.flightWithAvailability(1)
        val soldBefore = sales("sold")
        val soldOutBefore = sales("sold_out")
        val missingBefore = sales("not_found")
        val releasedBefore = releases("released")
        val waitsBefore = lockWaits("sell")

        val sale = flightService.sell(flight.id!!, "Bruno Buyer")
        assertThrows(IllegalArgumentException::class.java) { flightService.sell(flight.id!!, "Otro Buyer") }
        assertThrows(EntityNotFoundException::class.java) { flightService.sell(-1, "Bruno Buyer") }
        flightService.cancelSale(sale.id!!)

        assertEquals(soldBefore + 1, sales("sold"))
        assertEquals(soldOutBefore + 1, sales("sold_out"))
        assertEquals(missingBefore + 1, sales("not_found"))
        assertEquals(releasedBefore + 1, releases("released"))
        assertEquals(waitsBefore + 3, lockWaits("sell"))
    }

    @Test
    fun `15 - the inventory adds up the seats of the flights that have not left`() {
        val tomorrow = LocalDate.now().plusDays(1)
        flightService.create("Aerolineas Argentinas", tomorrow, LocalTime.of(8, 0), "BUE", "PAR", 100, 40)
        flightService.create("Aerolineas Argentinas", tomorrow, LocalTime.of(9, 0), "BUE", "MAD", 50, 0)
        flightService.create("Aerolineas Argentinas", LocalDate.now().minusDays(1), LocalTime.of(9, 0), "BUE", "ROM", 80, 80)

        val inventory = inventoryService.refresh()!!

        assertEquals(2, inventory.flights)
        assertEquals(1, inventory.soldOut)
        assertEquals(150, inventory.capacity)
        assertEquals(40, inventory.available)
        assertEquals(150.0, seats("capacity"))
        assertEquals(40.0, seats("available"))
        assertEquals(1.0, flights("open"))
        assertEquals(1.0, flights("sold_out"))
    }

    @Test
    fun `16 - with no flights the inventory is zero and a read inside the TTL does not ask the database`() {
        inventoryService.refresh()
        assertEquals(0.0, seats("capacity"))
        assertEquals(0.0, flights("sold_out"))

        factory.flightWithAvailability(5)

        assertEquals(0, inventoryService.current()!!.flights)
        assertEquals(0.0, seats("available"))
    }

    @Test
    fun `17 - sellBatch atomically sells all seats and does not leave first flight sold out when second lacks availability`() {
        val outbound = factory.flightWithAvailability(1)
        val inbound = factory.flightWithAvailability(0)

        assertThrows(IllegalArgumentException::class.java) {
            flightService.sellBatch(
                listOf(
                    BatchSeatSale(outbound.id!!, "Bruno Buyer", "k1"),
                    BatchSeatSale(inbound.id!!, "Bruno Buyer", "k2"),
                ),
            )
        }

        // First flight must never have been decremented to 0.
        assertEquals(1, flightService.findById(outbound.id!!).availability)
        assertEquals(0, flightService.findById(inbound.id!!).availability)
    }

    @Test
    fun `18 - sellBatch is idempotent by reservationKey and releaseByKeys restores seats idempotently`() {
        val outbound = factory.flightWithAvailability(2)
        val inbound = factory.flightWithAvailability(2)
        val batch =
            listOf(
                BatchSeatSale(outbound.id!!, "Bruno Buyer", "saga-1:out"),
                BatchSeatSale(inbound.id!!, "Bruno Buyer", "saga-1:in"),
            )

        val first = flightService.sellBatch(batch)
        val second = flightService.sellBatch(batch)

        assertEquals(first.map { it.id }, second.map { it.id })
        assertEquals(1, flightService.findById(outbound.id!!).availability)
        assertEquals(1, flightService.findById(inbound.id!!).availability)

        flightService.releaseByKeys(listOf("saga-1:out", "saga-1:in", "unknown-key"))
        flightService.releaseByKeys(listOf("saga-1:out", "saga-1:in"))

        assertEquals(2, flightService.findById(outbound.id!!).availability)
        assertEquals(2, flightService.findById(inbound.id!!).availability)
    }

    @Test
    fun `19 - sellBatch validates batch input, missing flights and conflicting key reuse`() {
        val flight = factory.flightWithAvailability(2)
        val otherFlight = factory.flightWithAvailability(2)

        assertThrows(IllegalArgumentException::class.java) {
            flightService.sellBatch(emptyList())
        }
        assertThrows(IllegalArgumentException::class.java) {
            flightService.sellBatch(listOf(BatchSeatSale(flight.id!!, "Bruno Buyer", "   ")))
        }
        assertThrows(IllegalArgumentException::class.java) {
            flightService.sellBatch(
                listOf(
                    BatchSeatSale(flight.id!!, "Bruno Buyer", "dup-key"),
                    BatchSeatSale(otherFlight.id!!, "Bruno Buyer", "dup-key"),
                ),
            )
        }
        assertThrows(EntityNotFoundException::class.java) {
            flightService.sellBatch(listOf(BatchSeatSale(99999L, "Bruno Buyer", "missing-flight")))
        }

        flightService.sellBatch(listOf(BatchSeatSale(flight.id!!, "Bruno Buyer", "locked-key")))
        assertThrows(IllegalArgumentException::class.java) {
            flightService.sellBatch(listOf(BatchSeatSale(otherFlight.id!!, "Bruno Buyer", "locked-key")))
        }
        assertThrows(IllegalArgumentException::class.java) {
            flightService.sellBatch(listOf(BatchSeatSale(flight.id!!, "Other Person", "locked-key")))
        }

        assertThrows(IllegalArgumentException::class.java) {
            flightService.releaseByKeys(emptyList())
        }
        assertThrows(IllegalArgumentException::class.java) {
            flightService.releaseByKeys(listOf("   "))
        }
        assertEquals(1, flightService.findById(flight.id!!).availability)
    }

    private fun sales(outcome: String): Double = counter(FlightMetrics.SEAT_SALES, outcome)

    private fun releases(outcome: String): Double = counter(FlightMetrics.SEAT_RELEASES, outcome)

    private fun counter(
        name: String,
        outcome: String,
    ): Double =
        meterRegistry
            .get(name)
            .tag(FlightMetrics.OUTCOME, outcome)
            .counter()
            .count()

    private fun lockWaits(operation: String): Long =
        meterRegistry
            .get(FlightMetrics.LOCK_WAIT)
            .tag(FlightMetrics.OPERATION, operation)
            .timer()
            .count()

    private fun seats(kind: String): Double =
        meterRegistry
            .get(FlightMetrics.SEATS)
            .tag(FlightMetrics.KIND, kind)
            .gauge()
            .value()

    private fun flights(state: String): Double =
        meterRegistry
            .get(FlightMetrics.FLIGHTS)
            .tag(FlightMetrics.STATE, state)
            .gauge()
            .value()
}
