package unq.pdes.backend.config.logging

import jakarta.servlet.FilterChain
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.slf4j.LoggerFactory
import org.slf4j.MDC
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.stereotype.Component
import org.springframework.web.filter.OncePerRequestFilter
import java.util.UUID

/**
 * Logs one INFO line per HTTP request (method, path, status and duration).
 *
 * Ordered right after Spring Boot's ServerHttpObservationFilter (HIGHEST_PRECEDENCE + 1), so the
 * observation scope is already open and the MDC carries the request's traceId/spanId, and before
 * Spring Security's filter chain (order -100), so requests rejected there (401/403) are logged too.
 * Only the method, path and status are logged: never headers, tokens or bodies.
 * Every response carries the trace id in X-Trace-Id, so an answer seen in the browser, in k6 or in
 * curl can be looked up in Zipkin and Kibana without guessing by time.
 * Actuator endpoints are skipped to keep health checks and Prometheus scrapes out of the index.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 2)
class RequestLoggingFilter : OncePerRequestFilter() {
    private val requestLogger = LoggerFactory.getLogger(javaClass)

    override fun shouldNotFilter(request: HttpServletRequest): Boolean = request.requestURI.startsWith("/actuator")

    override fun doFilterInternal(
        request: HttpServletRequest,
        response: HttpServletResponse,
        filterChain: FilterChain,
    ) {
        val requestId = UUID.randomUUID().toString()
        request.setAttribute(AuditRequestFilter.REQUEST_ID, requestId)
        response.setHeader("X-Request-Id", requestId)
        val previousRequestId = MDC.get("requestId")
        MDC.put("requestId", requestId)
        val start = System.nanoTime()
        var status = HttpServletResponse.SC_INTERNAL_SERVER_ERROR
        MDC.get(TRACE_ID)?.let { response.setHeader(TRACE_HEADER, it) }
        try {
            filterChain.doFilter(request, response)
            status = response.status
        } finally {
            val durationMs = (System.nanoTime() - start) / 1_000_000
            try {
                requestLogger.info("{} {} -> {} ({} ms) requestId={}", request.method, request.requestURI, status, durationMs, requestId)
            } finally {
                if (previousRequestId == null) MDC.remove("requestId") else MDC.put("requestId", previousRequestId)
            }
        }
    }

    companion object {
        const val TRACE_HEADER = "X-Trace-Id"
        private const val TRACE_ID = "traceId"
    }
}
