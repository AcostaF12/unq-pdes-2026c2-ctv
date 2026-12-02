package unq.pdes.backend.model.report

import unq.pdes.backend.model.PurchaseStatus
import unq.pdes.backend.model.user.Role
import java.math.BigDecimal

/** Rows of the grouped queries behind the business totals. One row per group, never per entity. */
data class PurchaseStatusTotal(
    val status: PurchaseStatus,
    val total: Long,
    val revenue: BigDecimal,
)

data class SalesTotal(
    val total: Long,
    val revenue: BigDecimal?,
)

data class PackageStateTotal(
    val active: Boolean,
    val agencyActive: Boolean,
    val total: Long,
)

data class RoleTotal(
    val role: Role,
    val total: Long,
)

data class ActiveTotal(
    val active: Boolean,
    val total: Long,
)

data class ReviewTotal(
    val total: Long,
    val average: Double?,
)

data class SalesRanking(
    val name: String,
    val sales: Long,
    val revenue: BigDecimal,
)
