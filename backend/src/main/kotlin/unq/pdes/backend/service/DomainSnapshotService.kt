package unq.pdes.backend.service

import io.micrometer.core.instrument.MeterRegistry
import org.springframework.stereotype.Service
import unq.pdes.backend.metrics.DomainMetrics
import unq.pdes.backend.metrics.Flow
import unq.pdes.backend.metrics.FlowOutcome
import unq.pdes.backend.metrics.FlowStep
import unq.pdes.backend.metrics.OperationTrail
import unq.pdes.backend.search.TravelPackageSearchMetrics
import unq.pdes.backend.system.CompensationSnapshot
import unq.pdes.backend.system.DomainSnapshot
import unq.pdes.backend.system.FlightCallsSnapshot
import unq.pdes.backend.system.FlowSnapshot
import unq.pdes.backend.system.HistogramPercentiles
import unq.pdes.backend.system.OutcomeCount
import unq.pdes.backend.system.SearchSnapshot
import unq.pdes.backend.system.StepTiming
import java.util.concurrent.TimeUnit

/**
 * The business block of the admin snapshot. Flows, compensations and searches are read from the
 * meters this process already keeps for Prometheus, so the screen and Grafana show the same numbers.
 */
@Service
class DomainSnapshotService(
    private val meterRegistry: MeterRegistry,
    private val stats: DomainStatsService,
    private val trail: OperationTrail,
) {
    fun snapshot(): DomainSnapshot =
        DomainSnapshot(
            business = stats.current(),
            purchases = flow(Flow.PURCHASE),
            cancellations = flow(Flow.CANCELLATION),
            purchasesInFlight = gauge(DomainMetrics.PURCHASES_IN_FLIGHT)?.toInt() ?: 0,
            compensations =
                CompensationSnapshot(
                    succeeded = count(DomainMetrics.COMPENSATIONS, DomainMetrics.RESULT, "ok"),
                    failed = count(DomainMetrics.COMPENSATIONS, DomainMetrics.RESULT, "failed"),
                ),
            flightCalls =
                FlightCallsSnapshot(
                    active = gauge("executor.active", NAME, DomainMetrics.FLIGHT_CALLS),
                    queued = gauge("executor.queued", NAME, DomainMetrics.FLIGHT_CALLS),
                    max = gauge("executor.pool.max", NAME, DomainMetrics.FLIGHT_CALLS),
                ),
            searches = searches(),
            recent = trail.recent(),
        )

    private fun flow(flow: Flow): FlowSnapshot {
        val counts =
            meterRegistry
                .find(flow.counter)
                .counters()
                .associate { it.id.getTag(DomainMetrics.OUTCOME) to it.count().toLong() }
        val outcomes =
            FlowOutcome.entries.mapNotNull { outcome ->
                counts[outcome.tag]?.let { OutcomeCount(outcome.tag, it) }
            }
        return FlowSnapshot(
            total = outcomes.sumOf { it.count },
            outcomes = outcomes,
            steps = FlowStep.entries.filter { it.flow == flow }.map(::timing),
        )
    }

    private fun timing(step: FlowStep): StepTiming {
        val timer =
            meterRegistry
                .find(step.flow.timer)
                .tag(DomainMetrics.STEP, step.tag)
                .timer()
        val count = timer?.count() ?: 0
        return StepTiming(
            step = step.tag,
            count = count,
            meanMillis = timer?.takeIf { count > 0 }?.mean(TimeUnit.MILLISECONDS),
            p95Millis = timer?.let { HistogramPercentiles.p95Millis(listOf(it)) },
        )
    }

    private fun searches(): SearchSnapshot =
        SearchSnapshot(
            total = count(TravelPackageSearchMetrics.SEARCHES),
            empty = count(TravelPackageSearchMetrics.SEARCHES, "result", "empty"),
            p95Millis = HistogramPercentiles.p95Millis(meterRegistry.find(TravelPackageSearchMetrics.DURATION).timers()),
        )

    private fun count(
        name: String,
        vararg tags: String,
    ): Long =
        meterRegistry
            .find(name)
            .tags(*tags)
            .counters()
            .sumOf { it.count() }
            .toLong()

    private fun gauge(
        name: String,
        vararg tags: String,
    ): Double? =
        meterRegistry
            .find(name)
            .tags(*tags)
            .gauge()
            ?.value()
            ?.takeIf { it.isFinite() }

    private companion object {
        const val NAME = "name"
    }
}
