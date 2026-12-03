package unq.pdes.backend.metrics

import java.math.BigDecimal

/**
 * One run of a flow in the request thread. Each step is timed even when it fails: the wait for the
 * lock of the last seat is spent before the "no seats" answer. It ends once, completed or failed.
 */
class FlowAttempt internal constructor(
    val flow: Flow,
    private val metrics: DomainMetrics,
) {
    private val startedAt = System.nanoTime()
    private val steps = LinkedHashMap<String, Long>()
    private var failingStep: FlowStep? = null
    private var finished = false

    var packageId: Long? = null
        private set
    var packageName: String? = null
        private set
    var purchaseId: Long? = null
        private set
    var amount: BigDecimal? = null
        private set

    fun <T> step(
        step: FlowStep,
        block: () -> T,
    ): T {
        val from = System.nanoTime()
        failingStep = step
        val result =
            try {
                block()
            } finally {
                val nanos = System.nanoTime() - from
                metrics.step(step, nanos)
                steps[step.tag] = nanos / NANOS_PER_MILLI
            }
        failingStep = null
        return result
    }

    fun about(
        packageId: Long?,
        packageName: String? = null,
        purchaseId: Long? = null,
        amount: BigDecimal? = null,
    ) {
        this.packageId = packageId ?: this.packageId
        this.packageName = packageName ?: this.packageName
        this.purchaseId = purchaseId ?: this.purchaseId
        this.amount = amount ?: this.amount
    }

    fun completed() = finish(FlowOutcome.COMPLETED)

    fun failed(error: Throwable) = finish(failingStep?.outcomeOf(error) ?: FlowOutcome.ERROR)

    internal fun elapsedNanos(): Long = System.nanoTime() - startedAt

    internal fun elapsedMillis(): Long = elapsedNanos() / NANOS_PER_MILLI

    internal fun stepMillis(): Map<String, Long> = steps.toMap()

    private fun finish(outcome: FlowOutcome) {
        if (finished) {
            return
        }
        finished = true
        metrics.finish(this, outcome)
    }

    private companion object {
        const val NANOS_PER_MILLI = 1_000_000L
    }
}
