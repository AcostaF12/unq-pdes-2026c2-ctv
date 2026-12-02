package unq.pdes.backend.system

import io.micrometer.core.instrument.Timer
import java.util.TreeMap
import java.util.concurrent.TimeUnit

/**
 * p95 read from the buckets the timers already keep for Prometheus. Several timers of the same meter
 * share their boundaries, so their cumulative counts can be added bucket by bucket.
 * The answer is the upper bound of the bucket, the same resolution Grafana gets.
 */
internal object HistogramPercentiles {
    fun p95Millis(timers: Collection<Timer>): Double? {
        val cumulative = TreeMap<Double, Double>()
        var total = 0.0
        timers.forEach { timer ->
            val snapshot = timer.takeSnapshot()
            val buckets = snapshot.histogramCounts()
            if (buckets.isNotEmpty()) {
                total += snapshot.count()
            }
            buckets.forEach { bucket ->
                cumulative.merge(bucket.bucket(TimeUnit.MILLISECONDS), bucket.count(), Double::plus)
            }
        }
        if (cumulative.isEmpty() || total <= 0.0) {
            return null
        }
        val target = SystemMeters.P95 * total
        val bound = cumulative.entries.firstOrNull { it.value >= target }?.key ?: cumulative.lastKey()
        return bound.takeIf { it.isFinite() && it > 0.0 }
    }
}
