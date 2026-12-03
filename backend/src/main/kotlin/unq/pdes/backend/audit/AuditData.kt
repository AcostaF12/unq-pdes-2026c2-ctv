package unq.pdes.backend.audit

import org.springframework.data.domain.Page
import unq.pdes.backend.model.AuditEvent
import java.time.Instant

data class AuditFilters(
    val resource: String? = null,
    val actor: String? = null,
    val outcome: String? = null,
    val entityId: Long? = null,
    val correlation: String? = null,
    val from: Instant? = null,
    val to: Instant? = null,
)

data class AuditSummary(
    val total: Long,
    val succeeded: Long,
    val rejected: Long,
    val denied: Long,
    val errors: Long,
    val averageMillis: Double?,
)

data class AuditBreakdown(
    val key: String,
    val total: Long,
    val errors: Long,
)

data class AuditInsights(
    val resources: List<AuditBreakdown>,
    val actors: List<AuditBreakdown>,
)

data class AuditResult(
    val events: Page<AuditEvent>,
    val summary: AuditSummary,
    val insights: AuditInsights,
)
