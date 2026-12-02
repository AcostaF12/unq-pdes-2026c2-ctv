package unq.pdes.backend.config.logging

import jakarta.servlet.FilterChain
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.slf4j.LoggerFactory
import org.slf4j.MDC
import org.springframework.security.authentication.AnonymousAuthenticationToken
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.web.filter.OncePerRequestFilter
import unq.pdes.backend.metrics.AuditMetrics
import unq.pdes.backend.model.AuditEvent
import unq.pdes.backend.service.AuditService
import java.util.UUID

data class AuditTarget(
    val id: Long?,
    val name: String?,
    val details: String?,
    val action: String? = null,
)

/** Runs inside SecurityContextHolderFilter and before JWT/authorization, so denied writes are included. */
class AuditRequestFilter(
    private val service: AuditService,
    private val metrics: AuditMetrics,
) : OncePerRequestFilter() {
    private val log = LoggerFactory.getLogger(javaClass)
    private val resources =
        Regex(
            "^/(?:admin/users(?:/[0-9]+)?|packages(?:/[0-9]+(?:/status)?)?|hotels(?:/[0-9]+)?|agencies(?:/[0-9]+)?|flights|purchases(?:/[0-9]+)?|favorites(?:/[0-9]+)?|reviews|users/me(?:/password)?)$",
        )

    override fun shouldNotFilter(request: HttpServletRequest) =
        request.method !in setOf("POST", "PUT", "PATCH", "DELETE") || !resources.matches(request.requestURI)

    override fun doFilterInternal(
        request: HttpServletRequest,
        response: HttpServletResponse,
        filterChain: FilterChain,
    ) {
        val start = System.nanoTime()
        val requestId = request.getAttribute(REQUEST_ID) as? String ?: UUID.randomUUID().toString()
        response.setHeader("X-Request-Id", requestId)
        var status = 500
        try {
            filterChain.doFilter(request, response)
            status = response.status
        } finally {
            val auth = SecurityContextHolder.getContext().authentication
            val target = request.getAttribute(TARGET) as? AuditTarget
            val route = request.requestURI.replace(Regex("/[0-9]+"), "/{id}")
            val resource = request.requestURI.removePrefix("/admin").split('/')[1]
            val action =
                target?.action ?: when {
                    route.endsWith("/password") -> "password_change"
                    route.endsWith("/status") -> "change_status"
                    resource == "purchases" && request.method == "DELETE" -> "cancel"
                    request.method == "POST" -> "create"
                    request.method == "DELETE" -> "delete"
                    else -> "update"
                }
            val outcome =
                when {
                    status >= 500 -> "ERROR"
                    status == 401 || status == 403 -> "DENIED"
                    status in 200..299 -> "SUCCESS"
                    else -> "REJECTED"
                }
            val event =
                AuditEvent(
                    actor = (if (auth == null || auth is AnonymousAuthenticationToken) "anonymous" else auth.name).take(60),
                    role =
                        (
                            auth
                                ?.authorities
                                ?.firstOrNull { it.authority?.startsWith("ROLE_") == true }
                                ?.authority
                                ?.removePrefix("ROLE_")
                                ?: "ANONYMOUS"
                        ).take(20),
                    resource = resource,
                    action = action,
                    entityId =
                        target?.id ?: Regex("/[0-9]+")
                            .find(request.requestURI)
                            ?.value
                            ?.removePrefix("/")
                            ?.toLongOrNull(),
                    targetName = (target?.name ?: if (route.startsWith("/users/me")) auth?.name else null)?.take(160),
                    method = request.method,
                    route = route.take(120),
                    status = status,
                    outcome = outcome,
                    durationMillis = (System.nanoTime() - start) / 1_000_000,
                    requestId = requestId,
                    traceId = MDC.get("traceId")?.takeIf { it.matches(Regex("[a-fA-F0-9]{16,32}")) },
                    details = ((request.getAttribute(REASON) as? String) ?: target?.details)?.take(600),
                )
            try {
                service.record(event)
                metrics.persisted(event)
            } catch (ex: Exception) {
                // An audit storage outage must never turn an already committed purchase into an apparent failure.
                runCatching { service.noteWriteFailure() }
                metrics.persistenceFailed()
                log.error("Could not persist audit requestId={} resource={} status={}", requestId, resource, status, ex)
            }
        }
    }

    companion object {
        const val REQUEST_ID = "ctv.requestId"
        const val TARGET = "ctv.auditTarget"
        const val REASON = "ctv.auditReason"
    }
}
