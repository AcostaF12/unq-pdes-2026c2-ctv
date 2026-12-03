package unq.pdes.backend.metrics

import io.micrometer.context.ContextExecutorService
import io.micrometer.context.ContextSnapshotFactory
import io.micrometer.core.instrument.Counter
import io.micrometer.core.instrument.DistributionSummary
import io.micrometer.core.instrument.Gauge
import io.micrometer.core.instrument.MeterRegistry
import io.micrometer.core.instrument.Timer
import io.micrometer.core.instrument.binder.jvm.ExecutorServiceMetrics
import net.logstash.logback.argument.StructuredArguments.kv
import org.slf4j.LoggerFactory
import org.slf4j.MDC
import org.springframework.stereotype.Component
import java.time.Duration
import java.time.Instant
import java.util.concurrent.ExecutorService
import java.util.concurrent.atomic.AtomicInteger

/**
 * Business meters of the backend: what was bought, cancelled, compensated, reviewed and searched.
 * Tags are closed sets (outcome, step, action), never ids or usernames, so the series stay bounded.
 */
@Component
class DomainMetrics(
    private val registry: MeterRegistry,
    private val trail: OperationTrail,
) {
    private val logger = LoggerFactory.getLogger(javaClass)
    private val snapshots = ContextSnapshotFactory.builder().build()
    private val purchasesInFlight = AtomicInteger()

    private val stepTimers: Map<FlowStep, Timer> =
        FlowStep.entries.associateWith { step ->
            Timer
                .builder(step.flow.timer)
                .description("Time spent in each step of a ${step.flow.label}")
                .tag(STEP, step.tag)
                .serviceLevelObjectives(*STEP_BUCKETS)
                .register(registry)
        }

    init {
        Gauge
            .builder(PURCHASES_IN_FLIGHT, purchasesInFlight) { it.get().toDouble() }
            .description("Purchases being processed right now")
            .register(registry)
        Flow.entries.forEach { flow ->
            flow.outcomes.forEach { outcomeCounter(flow, it) }
            listOf("completed", "rejected", "failed").forEach { flowTimer(flow, it) }
        }
        // Every series exists from the first scrape: a counter that shows up with its first
        // event already counted reads as no increase at all.
        listOf(true, false).forEach {
            compensationCounter(it)
            reconciliationCounter(it)
            favoriteCounter(it)
            loginCounter(it)
        }
        Flow.entries.forEach { moneyCounter(it) }
        registrationCounter()
        reviewScores()
    }

    fun begin(flow: Flow): FlowAttempt {
        if (flow == Flow.PURCHASE) {
            purchasesInFlight.incrementAndGet()
        }
        return FlowAttempt(flow, this)
    }

    /** A seat sold for a purchase that did not finish had to be given back. */
    fun compensation(succeeded: Boolean) {
        compensationCounter(succeeded).increment()
        if (!succeeded) {
            logger.error("Seat compensation failed: a seat may stay sold without a purchase")
        }
    }

    /** Background outbox reconciliation of a failed or interrupted purchase attempt. */
    fun outboxReconciliation(succeeded: Boolean) {
        reconciliationCounter(succeeded).increment()
    }

    fun review(score: Int) {
        reviewScores().record(score.toDouble())
    }

    fun favorite(added: Boolean) {
        favoriteCounter(added).increment()
    }

    fun login(succeeded: Boolean) {
        loginCounter(succeeded).increment()
    }

    fun registration() {
        registrationCounter().increment()
    }

    /**
     * Pool metrics (active, queued, time waiting in the queue) plus the caller's trace context.
     * Without the context a call made from the pool starts a new trace and the purchase splits in three.
     */
    fun instrument(
        executor: ExecutorService,
        name: String,
    ): ExecutorService =
        ContextExecutorService.wrap(ExecutorServiceMetrics.monitor(registry, executor, name)) {
            snapshots.captureAll()
        }

    internal fun step(
        step: FlowStep,
        nanos: Long,
    ) {
        stepTimers.getValue(step).record(Duration.ofNanos(nanos))
    }

    internal fun finish(
        attempt: FlowAttempt,
        outcome: FlowOutcome,
    ) {
        val flow = attempt.flow
        outcomeCounter(flow, outcome).increment()
        if (flow == Flow.PURCHASE) {
            purchasesInFlight.decrementAndGet()
        }
        val amount = attempt.amount
        if (outcome == FlowOutcome.COMPLETED && amount != null) {
            moneyCounter(flow).increment(amount.toDouble())
        }
        val totalMillis = attempt.elapsedMillis()
        val result =
            when (outcome) {
                FlowOutcome.COMPLETED -> "completed"
                FlowOutcome.ERROR, FlowOutcome.FLIGHTS_UNAVAILABLE -> "failed"
                else -> "rejected"
            }
        flowTimer(flow, result).record(Duration.ofNanos(attempt.elapsedNanos()))
        trail.add(
            OperationRecord(
                at = Instant.now(),
                flow = flow.label,
                outcome = outcome.tag,
                packageId = attempt.packageId,
                packageName = attempt.packageName,
                purchaseId = attempt.purchaseId,
                totalMillis = totalMillis,
                steps = attempt.stepMillis(),
                traceId = MDC.get(TRACE_ID),
            ),
        )
        val line = "{} {} {} {} {} {}"
        val fields =
            arrayOf(
                kv("flow", flow.label),
                kv("outcome", outcome.tag),
                kv("packageId", attempt.packageId),
                kv("purchaseId", attempt.purchaseId),
                kv("totalMs", totalMillis),
                kv("steps", attempt.stepMillis()),
            )
        if (outcome == FlowOutcome.ERROR) {
            logger.warn(line, *fields)
        } else {
            logger.info(line, *fields)
        }
    }

    private fun flowTimer(
        flow: Flow,
        result: String,
    ): Timer =
        Timer
            .builder("ctv.flow.duration")
            .description("Whole domain flow duration, including compensation and waits")
            .tags("flow", flow.label, "result", result)
            .serviceLevelObjectives(
                *longArrayOf(100, 250, 500, 1_000, 2_000, 3_000, 5_000, 10_000, 30_000)
                    .map(Duration::ofMillis)
                    .toTypedArray(),
            ).register(registry)

    private fun reviewScores(): DistributionSummary =
        DistributionSummary
            .builder(REVIEW_SCORE)
            .description("Score of each new review, from 0 to 10")
            .register(registry)

    private fun favoriteCounter(added: Boolean): Counter =
        counter(FAVORITES, "Favorites added and removed", ACTION, if (added) "added" else "removed")

    private fun loginCounter(succeeded: Boolean): Counter =
        counter(LOGINS, "Login attempts", OUTCOME, if (succeeded) "success" else "failure")

    private fun registrationCounter(): Counter = counter(REGISTRATIONS, "Buyers registered")

    private fun moneyCounter(flow: Flow): Counter =
        when (flow) {
            Flow.PURCHASE -> counter(REVENUE, "Money sold by completed purchases")
            Flow.CANCELLATION -> counter(REFUNDS, "Money given back by completed cancellations")
        }

    private fun outcomeCounter(
        flow: Flow,
        outcome: FlowOutcome,
    ): Counter = counter(flow.counter, "How each ${flow.label} ended", OUTCOME, outcome.tag)

    private fun compensationCounter(succeeded: Boolean): Counter =
        counter(COMPENSATIONS, "Seats given back after a purchase failed halfway", RESULT, if (succeeded) "ok" else "failed")

    private fun reconciliationCounter(succeeded: Boolean): Counter =
        counter(
            OUTBOX_RECONCILIATIONS,
            "Purchase outbox reconciliation attempts",
            RESULT,
            if (succeeded) "ok" else "failed",
        )

    private fun counter(
        name: String,
        description: String,
        vararg tags: String,
    ): Counter =
        Counter
            .builder(name)
            .description(description)
            .tags(*tags)
            .register(registry)

    companion object {
        const val PURCHASES_IN_FLIGHT = "ctv.purchases.in.flight"
        const val COMPENSATIONS = "ctv.seat.compensations"
        const val OUTBOX_RECONCILIATIONS = "ctv.purchase.outbox.reconciliations"
        const val REVENUE = "ctv.revenue"
        const val REFUNDS = "ctv.refunds"
        const val REVIEW_SCORE = "ctv.review.score"
        const val FAVORITES = "ctv.favorites"
        const val LOGINS = "ctv.logins"
        const val REGISTRATIONS = "ctv.registrations"
        const val FLIGHT_CALLS = "flight-calls"
        const val OUTCOME = "outcome"
        const val STEP = "step"
        const val ACTION = "action"
        const val RESULT = "result"
        private const val TRACE_ID = "traceId"

        // Few buckets on purpose: every bucket is one more series in a 64 MB Prometheus.
        private val STEP_BUCKETS =
            longArrayOf(10, 25, 50, 100, 200, 350, 500, 750, 1_000, 2_000, 5_000)
                .map(Duration::ofMillis)
                .toTypedArray()
    }
}
