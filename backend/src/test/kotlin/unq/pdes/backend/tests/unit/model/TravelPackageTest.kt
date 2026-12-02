package unq.pdes.backend.tests.unit.model

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.junit.jupiter.api.TestInstance.Lifecycle.PER_CLASS
import unq.pdes.backend.model.Agency
import unq.pdes.backend.model.City
import unq.pdes.backend.model.Hotel
import unq.pdes.backend.model.TravelPackage
import java.math.BigDecimal

@TestInstance(PER_CLASS)
class TravelPackageTest {
    private val agency =
        Agency
            .Builder()
            .id(1L)
            .name("Despegar")
            .build()
    private val origin = City("BUE", "Buenos Aires")
    private val destination = City("PAR", "Paris")
    private val hotel =
        Hotel
            .Builder()
            .id(1L)
            .name("Gran Hotel")
            .city(destination)
            .photoUrl("https://x.demo/h.jpg")
            .build()

    private fun validBuilder(): TravelPackage.Builder =
        TravelPackage
            .Builder()
            .agency(agency)
            .hotel(hotel)
            .origin(origin)
            .destination(destination)
            .name("Escapada a Buenos Aires")
            .outboundFlightId(10L)
            .returnFlightId(20L)
            .price(BigDecimal("1500.00"))

    @Test
    fun `offer values fit the storage limits without rounding or truncating`() {
        assertThrows(IllegalArgumentException::class.java) { validBuilder().name("x".repeat(161)) }
        assertThrows(IllegalArgumentException::class.java) { validBuilder().price(BigDecimal("10000000000")) }
        assertThrows(IllegalArgumentException::class.java) { validBuilder().price(BigDecimal("123.456")) }
        assertEquals(BigDecimal("9999999999.99"), validBuilder().price(BigDecimal("9999999999.99")).build().price)
        assertEquals(BigDecimal("19.990"), validBuilder().price(BigDecimal("19.990")).build().price)
        assertEquals("Oferta", validBuilder().name("  Oferta  ").build().name)
    }

    @Test
    fun `01 - builder should create a valid package`() {
        val travelPackage = validBuilder().id(1L).build()

        assertEquals(1L, travelPackage.id)
        assertEquals("Escapada a Buenos Aires", travelPackage.name)
        assertEquals(agency, travelPackage.agency)
        assertEquals(hotel, travelPackage.hotel)
        assertEquals(origin, travelPackage.origin)
        assertEquals(destination, travelPackage.destination)
        assertEquals(10L, travelPackage.outboundFlightId)
        assertEquals(20L, travelPackage.returnFlightId)
        assertEquals(BigDecimal("1500.00"), travelPackage.price)
    }

    @Test
    fun `02 - blank name should throw IllegalArgumentException`() {
        val exception =
            assertThrows(IllegalArgumentException::class.java) {
                TravelPackage.Builder().name("  ")
            }

        assertEquals("The package must have a name.", exception.message)
    }

    @Test
    fun `03 - non positive price should throw IllegalArgumentException`() {
        val exception =
            assertThrows(IllegalArgumentException::class.java) {
                TravelPackage.Builder().price(BigDecimal.ZERO)
            }

        assertEquals("The package price must be greater than zero.", exception.message)
    }

    @Test
    fun `04 - same outbound and return flight should throw IllegalArgumentException`() {
        val exception =
            assertThrows(IllegalArgumentException::class.java) {
                validBuilder().outboundFlightId(5L).returnFlightId(5L).build()
            }

        assertEquals("Outbound and return flights must be different.", exception.message)
    }

    @Test
    fun `05 - building without agency should throw IllegalArgumentException`() {
        val exception =
            assertThrows(IllegalArgumentException::class.java) {
                TravelPackage
                    .Builder()
                    .hotel(hotel)
                    .origin(origin)
                    .destination(destination)
                    .name("X")
                    .outboundFlightId(1L)
                    .returnFlightId(2L)
                    .price(BigDecimal.TEN)
                    .build()
            }

        assertEquals("The package must belong to an agency.", exception.message)
    }

    @Test
    fun `06 - packages with same id should be equal`() {
        val package1 = validBuilder().id(1L).build()
        val package2 = validBuilder().id(1L).name("Otro nombre").build()

        assertEquals(package1, package2)
        assertEquals(package1.hashCode(), package2.hashCode())
    }

    @Test
    fun `07 - packages with different id should not be equal`() {
        assertNotEquals(validBuilder().id(1L).build(), validBuilder().id(2L).build())
    }

    @Test
    fun `08 - package should not be equal to other object type`() {
        assertNotEquals(validBuilder().id(1L).build(), "Not a package")
    }

    @Test
    fun `09 - package hashcode without id should be zero`() {
        assertEquals(0, validBuilder().build().hashCode())
    }

    @Test
    fun `10 - toString should contain the name and price`() {
        val text = validBuilder().id(1L).build().toString()

        assertTrue(text.contains("name='Escapada a Buenos Aires'"))
        assertTrue(text.contains("price=1500.00"))
    }

    @Test
    fun `11 - same origin and destination should throw IllegalArgumentException`() {
        val exception =
            assertThrows(IllegalArgumentException::class.java) {
                validBuilder().destination(origin).build()
            }

        assertEquals("Origin and destination cities must be different.", exception.message)
    }

    @Test
    fun `12 - building without origin should throw IllegalArgumentException`() {
        val exception =
            assertThrows(IllegalArgumentException::class.java) {
                TravelPackage
                    .Builder()
                    .agency(agency)
                    .hotel(hotel)
                    .destination(destination)
                    .name("X")
                    .outboundFlightId(1L)
                    .returnFlightId(2L)
                    .price(BigDecimal.TEN)
                    .build()
            }

        assertEquals("The package must have an origin city.", exception.message)
    }
}
