package unq.pdes.backend.search

import io.micrometer.core.instrument.Counter
import io.micrometer.core.instrument.DistributionSummary
import io.micrometer.core.instrument.MeterRegistry
import io.micrometer.core.instrument.Timer
import org.springframework.stereotype.Component
import java.time.Duration

@Component
class TravelPackageSearchMetrics(
    private val meterRegistry: MeterRegistry,
) {
    init {
        // Both series exist from the first scrape, so the first empty search is seen as an increase.
        listOf(true, false).forEach { searches(empty = it) }
    }

    fun record(
        criteria: TravelPackageSearchCriteria,
        resultCount: Long,
        duration: Duration,
    ) {
        Timer
            .builder(DURATION)
            .description("Latency of travel package search queries")
            .tag("filter_name", criteria.name.isUsed())
            .tag("filter_origin", criteria.origin.isUsed())
            .tag("filter_destination", criteria.destination.isUsed())
            .tag("filter_price", (criteria.minPrice != null || criteria.maxPrice != null).toTag())
            .tag("filter_agency", criteria.agencyId.isUsed())
            .tag("filter_hotel", criteria.hotel.isUsed())
            .tag("filter_rating", criteria.minRating.isUsed())
            .register(meterRegistry)
            .record(duration)

        DistributionSummary
            .builder("package_search_results")
            .description("Number of results returned by travel package search queries")
            .register(meterRegistry)
            .record(resultCount.toDouble())

        searches(empty = resultCount == 0L).increment()
    }

    private fun searches(empty: Boolean): Counter =
        Counter
            .builder(SEARCHES)
            .description("Travel package searches, split by whether they found anything")
            .tag("result", if (empty) "empty" else "found")
            .register(meterRegistry)

    companion object {
        const val SEARCHES = "ctv.package.searches"
        const val DURATION = "package_search_duration"
    }

    private fun Any?.isUsed(): String = (this != null).toTag()

    private fun Boolean.toTag(): String = if (this) "true" else "false"
}
