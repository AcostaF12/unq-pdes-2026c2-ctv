package unq.pdes.backend.controller.dtos.models

import unq.pdes.backend.metrics.OperationRecord
import unq.pdes.backend.model.report.SalesRanking
import unq.pdes.backend.system.BusinessTotals
import unq.pdes.backend.system.DomainSnapshot
import unq.pdes.backend.system.FlowSnapshot
import java.math.BigDecimal
import java.time.Instant

data class AdminDomainSnapshotDto(
    val business: AdminBusinessTotalsDto?,
    val purchases: AdminFlowDto,
    val cancellations: AdminFlowDto,
    val purchasesInFlight: Int,
    val compensations: AdminCompensationsDto,
    val flightCalls: AdminFlightCallsDto,
    val searches: AdminSearchesDto,
    val recent: List<AdminOperationDto>,
) {
    companion object {
        fun from(domain: DomainSnapshot): AdminDomainSnapshotDto =
            AdminDomainSnapshotDto(
                business = domain.business?.let(AdminBusinessTotalsDto::from),
                purchases = AdminFlowDto.from(domain.purchases),
                cancellations = AdminFlowDto.from(domain.cancellations),
                purchasesInFlight = domain.purchasesInFlight,
                compensations = AdminCompensationsDto(domain.compensations.succeeded, domain.compensations.failed),
                flightCalls =
                    AdminFlightCallsDto(domain.flightCalls.active, domain.flightCalls.queued, domain.flightCalls.max),
                searches = AdminSearchesDto(domain.searches.total, domain.searches.empty, domain.searches.p95Millis),
                recent = domain.recent.map(AdminOperationDto::from),
            )
    }
}

data class AdminBusinessTotalsDto(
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
    val topAgencies: List<AdminSalesRankingDto>,
    val topDestinations: List<AdminSalesRankingDto>,
) {
    companion object {
        fun from(totals: BusinessTotals): AdminBusinessTotalsDto =
            AdminBusinessTotalsDto(
                capturedAt = totals.capturedAt,
                activePurchases = totals.activePurchases,
                cancelledPurchases = totals.cancelledPurchases,
                revenue = totals.revenue,
                purchasesLastDay = totals.purchasesLastDay,
                revenueLastDay = totals.revenueLastDay,
                publishedPackages = totals.publishedPackages,
                archivedPackages = totals.archivedPackages,
                hiddenPackages = totals.hiddenPackages,
                buyers = totals.buyers,
                agencyUsers = totals.agencyUsers,
                admins = totals.admins,
                activeAgencies = totals.activeAgencies,
                inactiveAgencies = totals.inactiveAgencies,
                hotels = totals.hotels,
                favorites = totals.favorites,
                reviews = totals.reviews,
                averageScore = totals.averageScore,
                topAgencies = totals.topAgencies.map(AdminSalesRankingDto::from),
                topDestinations = totals.topDestinations.map(AdminSalesRankingDto::from),
            )
    }
}

data class AdminSalesRankingDto(
    val name: String,
    val sales: Long,
    val revenue: BigDecimal,
) {
    companion object {
        fun from(ranking: SalesRanking): AdminSalesRankingDto = AdminSalesRankingDto(ranking.name, ranking.sales, ranking.revenue)
    }
}

data class AdminFlowDto(
    val total: Long,
    val outcomes: List<AdminOutcomeCountDto>,
    val steps: List<AdminStepTimingDto>,
) {
    companion object {
        fun from(flow: FlowSnapshot): AdminFlowDto =
            AdminFlowDto(
                total = flow.total,
                outcomes = flow.outcomes.map { AdminOutcomeCountDto(it.outcome, it.count) },
                steps = flow.steps.map { AdminStepTimingDto(it.step, it.count, it.meanMillis, it.p95Millis) },
            )
    }
}

data class AdminOutcomeCountDto(
    val outcome: String,
    val count: Long,
)

data class AdminStepTimingDto(
    val step: String,
    val count: Long,
    val meanMillis: Double?,
    val p95Millis: Double?,
)

data class AdminCompensationsDto(
    val succeeded: Long,
    val failed: Long,
)

data class AdminFlightCallsDto(
    val active: Double?,
    val queued: Double?,
    val max: Double?,
)

data class AdminSearchesDto(
    val total: Long,
    val empty: Long,
    val p95Millis: Double?,
)

data class AdminOperationDto(
    val at: Instant,
    val flow: String,
    val outcome: String,
    val packageId: Long?,
    val packageName: String?,
    val purchaseId: Long?,
    val totalMillis: Long,
    val steps: Map<String, Long>,
    val traceId: String?,
) {
    companion object {
        fun from(record: OperationRecord): AdminOperationDto =
            AdminOperationDto(
                at = record.at,
                flow = record.flow,
                outcome = record.outcome,
                packageId = record.packageId,
                packageName = record.packageName,
                purchaseId = record.purchaseId,
                totalMillis = record.totalMillis,
                steps = record.steps,
                traceId = record.traceId,
            )
    }
}
