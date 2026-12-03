package unq.pdes.backend.tests.integration.service

import io.micrometer.core.instrument.MeterRegistry
import io.micrometer.core.instrument.simple.SimpleMeterRegistry
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.mockito.Mockito
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.test.context.bean.override.mockito.MockitoBean
import org.springframework.transaction.PlatformTransactionManager
import unq.pdes.backend.external.flights.ExternalBatchSaleItemDto
import unq.pdes.backend.external.flights.ExternalFlightDto
import unq.pdes.backend.external.flights.ExternalFlightSaleDto
import unq.pdes.backend.external.flights.FlightsClient
import unq.pdes.backend.helpers.factory.PersistentObjectsFactory
import unq.pdes.backend.helpers.service.DataServiceH2
import unq.pdes.backend.model.PurchaseStatus
import unq.pdes.backend.model.report.PurchaseStatusTotal
import unq.pdes.backend.model.report.ReviewTotal
import unq.pdes.backend.model.report.SalesTotal
import unq.pdes.backend.persistence.jpa.DomainStatsRepository
import unq.pdes.backend.persistence.jpa.TravelPackageRepository
import unq.pdes.backend.service.DomainStatsService
import unq.pdes.backend.service.FavoriteService
import unq.pdes.backend.service.PurchaseService
import unq.pdes.backend.service.ReviewService
import unq.pdes.backend.system.BusinessTotals
import java.math.BigDecimal
import java.time.Duration
import java.time.LocalDate
import java.time.LocalTime

@SpringBootTest
class DomainStatsServiceTest {
    @Autowired private lateinit var stats: DomainStatsService

    @Autowired private lateinit var repository: DomainStatsRepository

    @Autowired private lateinit var transactionManager: PlatformTransactionManager

    @Autowired private lateinit var meterRegistry: MeterRegistry

    @Autowired private lateinit var factory: PersistentObjectsFactory

    @Autowired private lateinit var purchaseService: PurchaseService

    @Autowired private lateinit var reviewService: ReviewService

    @Autowired private lateinit var favoriteService: FavoriteService

    @Autowired private lateinit var packages: TravelPackageRepository

    @Autowired private lateinit var cleanup: DataServiceH2

    @MockitoBean private lateinit var flightsClient: FlightsClient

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
        Mockito
            .`when`(flightsClient.findById(1L))
            .thenReturn(ExternalFlightDto(1L, "Demo", LocalDate.now().plusDays(15), LocalTime.of(8, 0), "BUE", "PAR", 180, 100))
    }

    @AfterEach
    fun tearDown() = cleanup.deleteAll()

    @Test
    fun `01 - an empty database gives zeros, no average and no rankings`() {
        val totals = stats.refresh()!!

        assertEquals(0, totals.activePurchases)
        assertEquals(0, totals.cancelledPurchases)
        assertMoney("0", totals.revenue)
        assertEquals(0, totals.purchasesLastDay)
        assertMoney("0", totals.revenueLastDay)
        assertEquals(0, totals.publishedPackages)
        assertEquals(0, totals.buyers)
        assertEquals(0, totals.reviews)
        assertNull(totals.averageScore)
        assertTrue(totals.topAgencies.isEmpty())
        assertTrue(totals.topDestinations.isEmpty())
    }

    @Test
    fun `02 - the totals follow purchases, cancellations, packages, users, reviews and favorites`() {
        seedBusiness()

        val totals = stats.refresh()!!

        assertEquals(2, totals.activePurchases)
        assertEquals(1, totals.cancelledPurchases)
        assertMoney("2400.00", totals.revenue)
        assertEquals(2, totals.purchasesLastDay)
        assertMoney("2400.00", totals.revenueLastDay)
        assertEquals(2, totals.publishedPackages)
        assertEquals(1, totals.archivedPackages)
        assertEquals(0, totals.hiddenPackages)
        assertEquals(2, totals.buyers)
        assertEquals(1, totals.agencyUsers)
        assertEquals(1, totals.admins)
        assertEquals(2, totals.activeAgencies)
        assertEquals(0, totals.inactiveAgencies)
        assertEquals(3, totals.hotels)
        assertEquals(1, totals.favorites)
        assertEquals(2, totals.reviews)
        assertEquals(6.0, totals.averageScore)
        assertEquals(listOf("Almundo", "Despegar"), totals.topAgencies.map { it.name })
        assertEquals(listOf(1L, 1L), totals.topAgencies.map { it.sales })
        assertMoney("900.00", totals.topAgencies.first().revenue)
        assertEquals(listOf("London", "Paris"), totals.topDestinations.map { it.name })
        assertMoney("1500.00", totals.topDestinations.last().revenue)
    }

    @Test
    fun `03 - the gauges Prometheus scrapes read the same totals`() {
        seedBusiness()
        stats.refresh()

        assertEquals(2.0, gauge("ctv.business.purchases", "status", "active"))
        assertEquals(1.0, gauge("ctv.business.purchases", "status", "cancelled"))
        assertEquals(2400.0, gauge("ctv.business.revenue"))
        assertEquals(2.0, gauge("ctv.business.purchases.last.day"))
        assertEquals(2.0, gauge("ctv.business.packages", "state", "published"))
        assertEquals(1.0, gauge("ctv.business.packages", "state", "archived"))
        assertEquals(2.0, gauge("ctv.business.users", "role", "buyer"))
        assertEquals(2.0, gauge("ctv.business.agencies", "state", "active"))
        assertEquals(6.0, gauge("ctv.business.review.score"))
        assertEquals(1.0, gauge("ctv.business.agency.sales", "agency", "Despegar"))
        assertEquals(900.0, gauge("ctv.business.agency.revenue", "agency", "Almundo"))
        assertEquals(1.0, gauge("ctv.business.destination.sales", "destination", "Paris"))
    }

    @Test
    fun `04 - a read inside the TTL is served from memory`() {
        stats.refresh()
        seedBusiness()

        assertEquals(0, stats.current()!!.activePurchases)
        assertEquals(2, stats.refresh()!!.activePurchases)
    }

    @Test
    fun `05 - expired totals are served while they are renewed in the background`() {
        val impatient = DomainStatsService(repository, transactionManager, SimpleMeterRegistry(), Duration.ofMillis(1))
        try {
            assertEquals(0, impatient.current()!!.activePurchases)
            seedBusiness()

            val renewed = waitFor { impatient.current()?.takeIf { it.activePurchases == 2L } }

            assertNotNull(renewed)
        } finally {
            impatient.close()
        }
    }

    @Test
    fun `06 - a database that does not answer keeps the last totals and is not asked again by every read`() {
        val failing = emptyRepository()
        Mockito
            .`when`(failing.purchaseTotals())
            .thenReturn(listOf(PurchaseStatusTotal(PurchaseStatus.ACTIVE, 3, BigDecimal("300.00"))))
            .thenThrow(IllegalStateException("database is down"))
        val registry = SimpleMeterRegistry()
        val service = DomainStatsService(failing, transactionManager, registry, Duration.ofHours(1))
        try {
            assertEquals(3, service.current()!!.activePurchases)

            val beforeFailure = registry.get("ctv.business.snapshot.timestamp").gauge().value()
            val afterFailure = service.refresh()
            assertEquals(beforeFailure, registry.get("ctv.business.snapshot.timestamp").gauge().value())
            assertEquals(1.0, registry.get("ctv.business.snapshot.available").gauge().value())
            assertEquals(
                1.0,
                registry
                    .get("ctv.business.snapshot.refresh")
                    .tag("outcome", "failure")
                    .counter()
                    .count(),
            )

            assertEquals(3, afterFailure!!.activePurchases)
            assertEquals(3, service.current()!!.activePurchases)
            Mockito.verify(failing, Mockito.times(2)).purchaseTotals()
        } finally {
            service.close()
        }
    }

    @Test
    fun `07 - with no totals yet a failed first read is remembered until the TTL passes`() {
        val failing = emptyRepository()
        Mockito.`when`(failing.purchaseTotals()).thenThrow(IllegalStateException("database is down"))
        val registry = SimpleMeterRegistry()
        val service = DomainStatsService(failing, transactionManager, registry, Duration.ofHours(1))
        try {
            assertNull(service.current())
            assertNull(service.current())
            assertEquals(0.0, registry.get("ctv.business.snapshot.available").gauge().value())
            assertTrue(
                registry
                    .get("ctv.business.snapshot.timestamp")
                    .gauge()
                    .value()
                    .isNaN(),
            )
            assertTrue(
                registry
                    .get("ctv.business.revenue")
                    .gauge()
                    .value()
                    .isNaN(),
            )
            Mockito.verify(failing, Mockito.times(1)).purchaseTotals()
        } finally {
            service.close()
        }
    }

    /** Two active purchases (París 1500, Londres 900), one cancelled, one archived package. */
    private fun seedBusiness() {
        val buyer = factory.buyerNamed("buyer")
        val other = factory.buyerNamed("other-buyer")
        factory.adminNamed("admin")
        factory.agencyUserNamed("agency")
        val paris = factory.packageNamed("París Romántico")
        val london =
            factory.packageNamed(
                "Londres Clásico",
                destinationCode = "LON",
                destinationCity = "London",
                agencyName = "Almundo",
                price = BigDecimal("900.00"),
            )
        val archived = factory.packageNamed("Roma Eterna", destinationCode = "ROM", destinationCity = "Rome")
        archived.active = false
        packages.save(archived)
        purchaseService.purchase(buyer.username, paris.id!!)
        purchaseService.purchase(buyer.username, london.id!!)
        val regretted = purchaseService.purchase(other.username, paris.id!!)
        purchaseService.cancel(other.username, regretted.id!!)
        reviewService.create(buyer.username, paris.id!!, 8, "Muy bueno")
        reviewService.create(buyer.username, london.id!!, 4, null)
        favoriteService.add(other.username, london.id!!)
    }

    /** A repository over an empty database: the single-row queries answer zero instead of null. */
    private fun emptyRepository(): DomainStatsRepository =
        Mockito.mock(DomainStatsRepository::class.java) { invocation ->
            when (invocation.method.name) {
                "salesSince" -> SalesTotal(0, null)
                "reviewTotals" -> ReviewTotal(0, null)
                else -> Mockito.RETURNS_DEFAULTS.answer(invocation)
            }
        }

    private fun assertMoney(
        expected: String,
        actual: BigDecimal,
    ) {
        assertEquals(0, BigDecimal(expected).compareTo(actual)) { "expected $expected but was $actual" }
    }

    private fun gauge(
        name: String,
        vararg tags: String,
    ): Double =
        meterRegistry
            .get(name)
            .tags(*tags)
            .gauge()
            .value()

    private fun waitFor(read: () -> BusinessTotals?): BusinessTotals? {
        val deadline = System.nanoTime() + Duration.ofSeconds(10).toNanos()
        while (System.nanoTime() < deadline) {
            read()?.let { return it }
            Thread.sleep(20)
        }
        return null
    }
}
