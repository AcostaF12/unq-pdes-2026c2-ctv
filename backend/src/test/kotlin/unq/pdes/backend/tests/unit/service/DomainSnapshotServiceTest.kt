package unq.pdes.backend.tests.unit.service

import io.micrometer.core.instrument.Timer
import io.micrometer.core.instrument.simple.SimpleMeterRegistry
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.Mockito
import unq.pdes.backend.metrics.DomainMetrics
import unq.pdes.backend.metrics.Flow
import unq.pdes.backend.metrics.FlowStep
import unq.pdes.backend.metrics.OperationTrail
import unq.pdes.backend.model.report.SalesRanking
import unq.pdes.backend.search.TravelPackageSearchCriteria
import unq.pdes.backend.search.TravelPackageSearchMetrics
import unq.pdes.backend.service.DomainSnapshotService
import unq.pdes.backend.service.DomainStatsService
import unq.pdes.backend.system.BusinessTotals
import java.math.BigDecimal
import java.time.Duration
import java.time.Instant
import java.util.concurrent.Executors

class DomainSnapshotServiceTest {
    private val registry = SimpleMeterRegistry()
    private val trail = OperationTrail()
    private val metrics = DomainMetrics(registry, trail)
    private val stats = Mockito.mock(DomainStatsService::class.java)
    private val service = DomainSnapshotService(registry, stats, trail)

    @Test
    fun `01 - before any activity the flows are at zero and nothing is unknown`() {
        val snapshot = service.snapshot()

        assertNull(snapshot.business)
        assertEquals(0, snapshot.purchases.total)
        assertEquals(
            listOf("completed", "rejected", "no_seats", "package_changed", "flights_unavailable", "error"),
            snapshot.purchases.outcomes.map { it.outcome },
        )
        assertEquals(listOf("read", "seats", "ticket"), snapshot.purchases.steps.map { it.step })
        assertTrue(snapshot.purchases.steps.all { it.count == 0L && it.meanMillis == null && it.p95Millis == null })
        assertEquals(listOf("check", "flight", "release", "mark"), snapshot.cancellations.steps.map { it.step })
        assertEquals(0, snapshot.purchasesInFlight)
        assertEquals(0, snapshot.compensations.succeeded)
        assertEquals(0, snapshot.compensations.failed)
        assertNull(snapshot.flightCalls.max)
        assertEquals(0, snapshot.searches.total)
        assertNull(snapshot.searches.p95Millis)
        assertTrue(snapshot.recent.isEmpty())
    }

    @Test
    fun `02 - purchases are split by outcome and timed by step`() {
        repeat(3) { completedPurchase() }
        val soldOut = metrics.begin(Flow.PURCHASE)
        runCatching { soldOut.step(FlowStep.PURCHASE_SEATS) { throw IllegalArgumentException("The flight has no availability.") } }
            .onFailure(soldOut::failed)
        val waiting = metrics.begin(Flow.PURCHASE)

        val snapshot = service.snapshot()

        assertEquals(4, snapshot.purchases.total)
        assertEquals(
            3,
            snapshot.purchases.outcomes
                .first { it.outcome == "completed" }
                .count,
        )
        assertEquals(
            1,
            snapshot.purchases.outcomes
                .first { it.outcome == "no_seats" }
                .count,
        )
        assertEquals(
            4,
            snapshot.purchases.steps
                .first { it.step == "seats" }
                .count,
        )
        assertEquals(
            3,
            snapshot.purchases.steps
                .first { it.step == "ticket" }
                .count,
        )
        assertEquals(1, snapshot.purchasesInFlight)
        assertEquals(4, snapshot.recent.size)
        assertEquals("no_seats", snapshot.recent.first().outcome)
        waiting.completed()
    }

    @Test
    fun `03 - the p95 of a step is the bound of the bucket that holds it`() {
        val seats = registry.get("ctv.purchase.step").tag("step", "seats").timer()
        repeat(19) { seats.record(Duration.ofMillis(40)) }
        seats.record(Duration.ofMillis(900))

        val timing =
            service
                .snapshot()
                .purchases.steps
                .first { it.step == "seats" }

        assertEquals(20, timing.count)
        assertEquals(50.0, timing.p95Millis)
        assertEquals(83.0, timing.meanMillis!!, 0.5)
    }

    @Test
    fun `04 - compensations, the flight call pool and the searches are reported`() {
        metrics.compensation(succeeded = true)
        metrics.compensation(succeeded = false)
        val pool = metrics.instrument(Executors.newFixedThreadPool(16), DomainMetrics.FLIGHT_CALLS)
        val searches = TravelPackageSearchMetrics(registry)
        val anything = TravelPackageSearchCriteria.from(null, null, null, null, null)
        val paris = TravelPackageSearchCriteria.from("Paris", null, null, null, null)
        searches.record(anything, resultCount = 12, duration = Duration.ofMillis(30))
        searches.record(paris, resultCount = 0, duration = Duration.ofMillis(10))
        histogram("name", Duration.ofMillis(80))
        histogram("price", Duration.ofMillis(20))

        val snapshot = service.snapshot()
        pool.shutdownNow()

        assertEquals(1, snapshot.compensations.succeeded)
        assertEquals(1, snapshot.compensations.failed)
        assertEquals(16.0, snapshot.flightCalls.max)
        assertEquals(0.0, snapshot.flightCalls.active)
        assertEquals(0.0, snapshot.flightCalls.queued)
        assertEquals(2, snapshot.searches.total)
        assertEquals(1, snapshot.searches.empty)
        assertEquals(100.0, snapshot.searches.p95Millis)
    }

    @Test
    fun `05 - the business totals come from the cached read of the database`() {
        val totals = totals()
        Mockito.`when`(stats.current()).thenReturn(totals)

        assertSame(totals, service.snapshot().business)
    }

    private fun completedPurchase() {
        val attempt = metrics.begin(Flow.PURCHASE)
        attempt.step(FlowStep.PURCHASE_READ) { }
        attempt.step(FlowStep.PURCHASE_SEATS) { }
        attempt.step(FlowStep.PURCHASE_TICKET) { }
        attempt.completed()
    }

    /** Timers of the search meter with buckets, as Prometheus keeps one per combination of filters. */
    private fun histogram(
        filter: String,
        duration: Duration,
    ) {
        Timer
            .builder(TravelPackageSearchMetrics.DURATION)
            .tag("probe", filter)
            .serviceLevelObjectives(Duration.ofMillis(25), Duration.ofMillis(100), Duration.ofMillis(500))
            .register(registry)
            .record(duration)
    }

    private fun totals(): BusinessTotals =
        BusinessTotals(
            capturedAt = Instant.parse("2026-12-02T12:00:00Z"),
            activePurchases = 8,
            cancelledPurchases = 1,
            revenue = BigDecimal("12000.00"),
            purchasesLastDay = 2,
            revenueLastDay = BigDecimal("3000.00"),
            publishedPackages = 6,
            archivedPackages = 1,
            hiddenPackages = 0,
            buyers = 4,
            agencyUsers = 2,
            admins = 3,
            activeAgencies = 2,
            inactiveAgencies = 0,
            hotels = 5,
            favorites = 3,
            reviews = 4,
            averageScore = 7.5,
            topAgencies = listOf(SalesRanking("Despegar", 5, BigDecimal("7500.00"))),
            topDestinations = listOf(SalesRanking("Paris", 5, BigDecimal("7500.00"))),
        )
}
