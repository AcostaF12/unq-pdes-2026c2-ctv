package unq.pdes.backend.controller

import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import unq.pdes.backend.audit.AuditFilters
import unq.pdes.backend.controller.dtos.models.AuditEventDto
import unq.pdes.backend.controller.dtos.models.AuditPageDto
import unq.pdes.backend.service.AuditService
import java.time.Instant

/** Read-only journal. /admin is protected by the security chain; no mutation or purge endpoint exists. */
@RestController
class AdminAuditController(
    private val service: AuditService,
) {
    @GetMapping("/admin/audit")
    fun search(
        @RequestParam(required = false) resource: String?,
        @RequestParam(required = false) actor: String?,
        @RequestParam(required = false) outcome: String?,
        @RequestParam(required = false) entityId: Long?,
        @RequestParam(required = false) correlation: String?,
        @RequestParam(required = false) from: Instant?,
        @RequestParam(required = false) to: Instant?,
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
    ): AuditPageDto {
        val result = service.search(AuditFilters(resource, actor, outcome, entityId, correlation, from, to), page, size)
        return AuditPageDto(
            result.events.content.map(AuditEventDto::from),
            result.events.number,
            result.events.size,
            result.events.totalElements,
            result.events.totalPages,
            result.summary,
            result.insights,
            Instant.now(),
            service.failuresSinceStart(),
        )
    }
}
