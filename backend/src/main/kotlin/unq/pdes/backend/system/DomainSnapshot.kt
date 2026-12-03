package unq.pdes.backend.system

import unq.pdes.backend.metrics.OperationRecord
import unq.pdes.backend.model.report.SalesRanking
import java.math.BigDecimal
import java.time.Instant

/** The business side of the admin snapshot: totals from the database and flows of this process. */
data class DomainSnapshot(
    val business: BusinessTotals?,
    val purchases: FlowSnapshot,
    val cancellations: FlowSnapshot,
    val purchasesInFlight: Int,
    val compensations: CompensationSnapshot,
    val flightCalls: FlightCallsSnapshot,
    val searches: SearchSnapshot,
    val recent: List<OperationRecord>,
)

/** Read from the database, so it survives restarts and is the same in every replica. */
data class BusinessTotals(
    val capturedAt: Instant,
    val activePurchases: Long,
    val cancelledPurchases: Long,
    val revenue: BigDecimal,
    val purchasesLastDay: Long,
    val revenueLastDay: BigDecimal,
    val publishedPackages: Long,
    val archivedPackages: Long,
    val hiddenPackages: Long,
    val buyers: Long,
    val agencyUsers: Long,
    val admins: Long,
    val activeAgencies: Long,
    val inactiveAgencies: Long,
    val hotels: Long,
    val favorites: Long,
    val reviews: Long,
    val averageScore: Double?,
    val topAgencies: List<SalesRanking>,
    val topDestinations: List<SalesRanking>,
)

/** Counted since the process started. */
data class FlowSnapshot(
    val total: Long,
    val outcomes: List<OutcomeCount>,
    val steps: List<StepTiming>,
)

data class OutcomeCount(
    val outcome: String,
    val count: Long,
)

data class StepTiming(
    val step: String,
    val count: Long,
    val meanMillis: Double?,
    val p95Millis: Double?,
)

data class CompensationSnapshot(
    val succeeded: Long,
    val failed: Long,
)

data class FlightCallsSnapshot(
    val active: Double?,
    val queued: Double?,
    val max: Double?,
)

data class SearchSnapshot(
    val total: Long,
    val empty: Long,
    val p95Millis: Double?,
)
