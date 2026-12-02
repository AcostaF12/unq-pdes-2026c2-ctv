package unq.pdes.backend.tests.unit.metrics

import io.github.resilience4j.circuitbreaker.CallNotPermittedException
import io.github.resilience4j.circuitbreaker.CircuitBreaker
import io.micrometer.core.instrument.simple.SimpleMeterRegistry
import io.micrometer.observation.Observation
import io.micrometer.observation.ObservationRegistry
import jakarta.persistence.EntityNotFoundException
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.slf4j.MDC
import org.springframework.security.access.AccessDeniedException
import unq.pdes.backend.external.flights.FlightsServiceUnavailableException
import unq.pdes.backend.metrics.DomainMetrics
import unq.pdes.backend.metrics.Flow
import unq.pdes.backend.metrics.FlowStep
import unq.pdes.backend.metrics.OperationTrail
import java.math.BigDecimal
import java.util.concurrent.CompletableFuture
import java.util.concurrent.Executors

class DomainMetricsTest {
    private val registry = SimpleMeterRegistry()
    private val trail = OperationTrail()
    private val metrics = DomainMetrics(registry, trail)

    @Test
    fun `whole flow latency counts completion rejection and technical failure exactly once`() {
        val completed = metrics.begin(Flow.PURCHASE)
        completed.completed()
        completed.completed()
        failAt(FlowStep.PURCHASE_SEATS, IllegalArgumentException("no seats"))
        failAt(FlowStep.PURCHASE_SEATS, FlightsServiceUnavailableException("offline"))
        for (result in listOf("completed", "rejected", "failed")) {
            val timer = registry.get("ctv.flow.duration").tags("flow", "purchase", "result", result).timer()
            assertEquals(1L, timer.count())
            assertTrue(timer.totalTime(java.util.concurrent.TimeUnit.NANOSECONDS) > 0)
        }
        assertEquals(
            0L,
            registry
                .get("ctv.flow.duration")
                .tags("flow", "cancellation", "result", "completed")
                .timer()
                .count(),
        )
    }

    @Test
    fun `01 - every outcome and step exists before the first purchase`() {
        assertEquals(0.0, purchases("completed"))
        assertEquals(0.0, purchases("no_seats"))
        assertEquals(0.0, cancellations("already_cancelled"))
        assertEquals(0.0, compensations("failed"))
        assertEquals(0, stepCount("ctv.purchase.step", "seats"))
        assertEquals(0, stepCount("ctv.cancellation.step", "mark"))
        assertEquals(0.0, inFlight())
    }

    @Test
    fun `02 - a completed purchase counts the outcome, the money, every step and leaves a trail`() {
        MDC.put("traceId", "abc123")
        try {
            val attempt = metrics.begin(Flow.PURCHASE)
            assertEquals(1.0, inFlight())
            attempt.about(7, packageName = "París Romántico")
            attempt.step(FlowStep.PURCHASE_READ) { }
            attempt.step(FlowStep.PURCHASE_SEATS) { }
            val id = attempt.step(FlowStep.PURCHASE_TICKET) { 42L }
            attempt.about(7, purchaseId = id, amount = BigDecimal("1500.00"))
            attempt.completed()
        } finally {
            MDC.remove("traceId")
        }

        assertEquals(1.0, purchases("completed"))
        assertEquals(1500.0, registry.get(DomainMetrics.REVENUE).counter().count())
        assertEquals(0.0, inFlight())
        assertEquals(1, stepCount("ctv.purchase.step", "read"))
        assertEquals(1, stepCount("ctv.purchase.step", "seats"))
        assertEquals(1, stepCount("ctv.purchase.step", "ticket"))
        val record = trail.recent().single()
        assertEquals("purchase", record.flow)
        assertEquals("completed", record.outcome)
        assertEquals(7L, record.packageId)
        assertEquals("París Romántico", record.packageName)
        assertEquals(42L, record.purchaseId)
        assertEquals("abc123", record.traceId)
        assertEquals(listOf("read", "seats", "ticket"), record.steps.keys.toList())
    }

    @Test
    fun `03 - a broken rule means something different in each step of the purchase`() {
        assertEquals("rejected", failAt(FlowStep.PURCHASE_READ, IllegalArgumentException("archivado")))
        assertEquals("no_seats", failAt(FlowStep.PURCHASE_SEATS, IllegalArgumentException("The flight has no availability.")))
        assertEquals("package_changed", failAt(FlowStep.PURCHASE_TICKET, IllegalArgumentException("cambió")))

        assertEquals(1.0, purchases("rejected"))
        assertEquals(1.0, purchases("no_seats"))
        assertEquals(1.0, purchases("package_changed"))
        assertEquals(0.0, purchases("completed"))
        assertEquals(0.0, inFlight())
    }

    @Test
    fun `04 - flights being down, the open breaker, permissions and missing rows have their own outcome`() {
        val breaker = CircuitBreaker.ofDefaults("flightsService")

        assertEquals("flights_unavailable", failAt(FlowStep.PURCHASE_SEATS, FlightsServiceUnavailableException("down")))
        assertEquals(
            "flights_unavailable",
            failAt(FlowStep.PURCHASE_SEATS, CallNotPermittedException.createCallNotPermittedException(breaker)),
        )
        assertEquals("forbidden", failAt(FlowStep.PURCHASE_READ, AccessDeniedException("no")))
        assertEquals("not_found", failAt(FlowStep.PURCHASE_READ, EntityNotFoundException("missing")))
        assertEquals("error", failAt(FlowStep.PURCHASE_TICKET, IllegalStateException("boom")))
    }

    @Test
    fun `05 - a failed step is still timed and the money of a failed purchase is not counted`() {
        failAt(FlowStep.PURCHASE_SEATS, IllegalArgumentException("The flight has no availability."))

        assertEquals(1, stepCount("ctv.purchase.step", "seats"))
        assertEquals(0, stepCount("ctv.purchase.step", "ticket"))
        assertEquals(0.0, registry.get(DomainMetrics.REVENUE).counter().count())
        assertEquals(
            listOf("seats"),
            trail
                .recent()
                .single()
                .steps.keys
                .toList(),
        )
    }

    @Test
    fun `06 - a cancellation tells a lost race from a flight that already left`() {
        assertEquals("already_cancelled", failAt(FlowStep.CANCEL_CHECK, IllegalArgumentException("ya cancelada")))
        assertEquals("departed", failAt(FlowStep.CANCEL_FLIGHT, IllegalArgumentException("ya partió")))
        assertEquals("already_cancelled", failAt(FlowStep.CANCEL_MARK, IllegalArgumentException("ya cancelada")))

        val attempt = metrics.begin(Flow.CANCELLATION)
        attempt.step(FlowStep.CANCEL_MARK) { }
        attempt.about(7, purchaseId = 42, amount = BigDecimal("900.50"))
        attempt.completed()

        assertEquals(2.0, cancellations("already_cancelled"))
        assertEquals(1.0, cancellations("departed"))
        assertEquals(1.0, cancellations("completed"))
        assertEquals(900.5, registry.get(DomainMetrics.REFUNDS).counter().count())
        assertEquals(0.0, inFlight())
    }

    @Test
    fun `07 - an attempt ends once`() {
        val attempt = metrics.begin(Flow.PURCHASE)
        attempt.completed()
        attempt.failed(IllegalStateException("late"))

        assertEquals(1.0, purchases("completed"))
        assertEquals(0.0, purchases("error"))
        assertEquals(0.0, inFlight())
        assertEquals(1, trail.recent().size)
    }

    @Test
    fun `08 - compensations, reviews, favorites, logins and registrations are counted`() {
        metrics.compensation(succeeded = true)
        metrics.compensation(succeeded = true)
        metrics.compensation(succeeded = false)
        metrics.review(8)
        metrics.review(4)
        metrics.favorite(added = true)
        metrics.favorite(added = false)
        metrics.login(succeeded = true)
        metrics.login(succeeded = false)
        metrics.registration()

        assertEquals(2.0, compensations("ok"))
        assertEquals(1.0, compensations("failed"))
        val scores = registry.get(DomainMetrics.REVIEW_SCORE).summary()
        assertEquals(2, scores.count())
        assertEquals(6.0, scores.mean())
        assertEquals(1.0, counter(DomainMetrics.FAVORITES, "action", "added"))
        assertEquals(1.0, counter(DomainMetrics.FAVORITES, "action", "removed"))
        assertEquals(1.0, counter(DomainMetrics.LOGINS, "outcome", "success"))
        assertEquals(1.0, counter(DomainMetrics.LOGINS, "outcome", "failure"))
        assertEquals(1.0, registry.get(DomainMetrics.REGISTRATIONS).counter().count())
    }

    @Test
    fun `09 - the instrumented pool is measured and runs each task inside the caller's observation`() {
        val observations = ObservationRegistry.create()
        val pool = metrics.instrument(Executors.newFixedThreadPool(2), DomainMetrics.FLIGHT_CALLS)
        try {
            val observation = Observation.start("incoming-request", observations)
            val seenInPool =
                observation.openScope().use {
                    CompletableFuture.supplyAsync({ observations.currentObservation }, pool).join()
                }
            observation.stop()

            assertSame(observation, seenInPool)
            assertNull(CompletableFuture.supplyAsync({ observations.currentObservation }, pool).join())
            val max =
                registry
                    .get("executor.pool.max")
                    .tag("name", DomainMetrics.FLIGHT_CALLS)
                    .gauge()
                    .value()
            assertEquals(2.0, max)
            assertTrue(registry.find("executor.active").tag("name", DomainMetrics.FLIGHT_CALLS).gauge() != null)
        } finally {
            pool.shutdownNow()
        }
    }

    private fun failAt(
        step: FlowStep,
        error: Exception,
    ): String {
        val attempt = metrics.begin(step.flow)
        val thrown =
            assertThrows(error.javaClass) {
                attempt.step(step) { throw error }
            }
        attempt.failed(thrown)
        return trail.recent().first().outcome
    }

    private fun purchases(outcome: String): Double = counter("ctv.purchases", "outcome", outcome)

    private fun cancellations(outcome: String): Double = counter("ctv.cancellations", "outcome", outcome)

    private fun compensations(result: String): Double = counter(DomainMetrics.COMPENSATIONS, "result", result)

    private fun counter(
        name: String,
        tag: String,
        value: String,
    ): Double =
        registry
            .get(name)
            .tag(tag, value)
            .counter()
            .count()

    private fun stepCount(
        timer: String,
        step: String,
    ): Long =
        registry
            .get(timer)
            .tag("step", step)
            .timer()
            .count()

    private fun inFlight(): Double = registry.get(DomainMetrics.PURCHASES_IN_FLIGHT).gauge().value()
}
