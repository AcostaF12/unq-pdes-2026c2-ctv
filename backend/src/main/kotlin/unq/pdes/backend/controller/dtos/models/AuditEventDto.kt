package unq.pdes.backend.controller.dtos.models

import unq.pdes.backend.audit.AuditInsights
import unq.pdes.backend.audit.AuditSummary
import unq.pdes.backend.model.AuditEvent
import java.time.Instant

data class AuditEventDto(
    val id: Long,
    val at: Instant,
    val actor: String,
    val role: String,
    val resource: String,
    val action: String,
    val entityId: Long?,
    val targetName: String?,
    val method: String,
    val route: String,
    val status: Int,
    val outcome: String,
    val durationMillis: Long,
    val requestId: String,
    val traceId: String?,
    val details: String?,
) {
    companion object {
        fun from(event: AuditEvent) =
            AuditEventDto(
                event.id!!,
                event.occurredAt,
                event.actor,
                event.role,
                event.resource,
                event.action,
                event.entityId,
                event.targetName,
                event.method,
                event.route,
                event.status,
                event.outcome,
                event.durationMillis,
                event.requestId,
                event.traceId,
                event.details,
            )
    }
}

data class AuditPageDto(
    val content: List<AuditEventDto>,
    val page: Int,
    val size: Int,
    val totalElements: Long,
    val totalPages: Int,
    val summary: AuditSummary,
    val insights: AuditInsights,
    val capturedAt: Instant,
    val failedWritesSinceStart: Long,
)
