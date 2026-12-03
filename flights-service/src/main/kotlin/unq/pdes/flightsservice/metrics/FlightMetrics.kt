package unq.pdes.flightsservice.metrics

import io.micrometer.core.instrument.Counter
import io.micrometer.core.instrument.MeterRegistry
import io.micrometer.core.instrument.Timer
import org.springframework.stereotype.Component
import java.time.Duration

/**
 * Seat meters. The row lock of a flight is where concurrent buyers of the last seat queue, so the
 * time to get it is measured on its own: it is the wait that the HTTP latency of a purchase hides.
 */
@Component
class FlightMetrics(
    private val registry: MeterRegistry,
) {
    private val lockWaits: Map<LockedOperation, Timer> =
        LockedOperation.entries.associateWith { operation ->
            Timer
                .builder(LOCK_WAIT)
                .description("Time waiting for the row lock of a flight")
                .tag(OPERATION, operation.tag)
                .serviceLevelObjectives(*LOCK_BUCKETS)
                .register(registry)
        }

    init {
        SeatSale.entries.forEach { counter(SEAT_SALES, "Seat sales by outcome", it.tag) }
        SeatRelease.entries.forEach { counter(SEAT_RELEASES, "Seat releases by outcome", it.tag) }
    }

    fun <T> lockWait(
        operation: LockedOperation,
        acquire: () -> T,
    ): T {
        val from = System.nanoTime()
        try {
            return acquire()
        } finally {
            lockWaits.getValue(operation).record(Duration.ofNanos(System.nanoTime() - from))
        }
    }

    fun sale(outcome: SeatSale) {
        counter(SEAT_SALES, "Seat sales by outcome", outcome.tag).increment()
    }

    fun release(outcome: SeatRelease) {
        counter(SEAT_RELEASES, "Seat releases by outcome", outcome.tag).increment()
    }

    private fun counter(
        name: String,
        description: String,
        outcome: String,
    ): Counter =
        Counter
            .builder(name)
            .description(description)
            .tag(OUTCOME, outcome)
            .register(registry)

    companion object {
        const val SEAT_SALES = "ctv.seat.sales"
        const val SEAT_RELEASES = "ctv.seat.releases"
        const val LOCK_WAIT = "ctv.flight.lock.wait"
        const val SEATS = "ctv.flight.seats"
        const val FLIGHTS = "ctv.flights"
        const val KIND = "kind"
        const val STATE = "state"
        const val OUTCOME = "outcome"
        const val OPERATION = "operation"

        // Few buckets on purpose: every bucket is one more series in a 64 MB Prometheus.
        private val LOCK_BUCKETS =
            longArrayOf(5, 10, 25, 50, 100, 200, 350, 500, 750, 1_000, 2_000, 5_000)
                .map(Duration::ofMillis)
                .toTypedArray()
    }
}

enum class LockedOperation(
    val tag: String,
) {
    SELL("sell"),
    RELEASE("release"),
}

enum class SeatSale(
    val tag: String,
) {
    SOLD("sold"),
    SOLD_OUT("sold_out"),
    NOT_FOUND("not_found"),
}

enum class SeatRelease(
    val tag: String,
) {
    RELEASED("released"),
    NOT_FOUND("not_found"),
}
