package unq.pdes.backend.tests.unit.config

import io.micrometer.core.instrument.simple.SimpleMeterRegistry
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Test
import org.mockito.Mockito
import org.springframework.mock.web.MockHttpServletRequest
import org.springframework.mock.web.MockHttpServletResponse
import unq.pdes.backend.config.logging.AuditRequestFilter
import unq.pdes.backend.metrics.AuditMetrics
import unq.pdes.backend.service.AuditService

class AuditRequestFilterTest {
    @Test
    fun `committed and denied mutations have bounded domain labels while reads do not count`() {
        val registry = SimpleMeterRegistry()
        val filter = AuditRequestFilter(Mockito.mock(AuditService::class.java), AuditMetrics(registry))
        listOf(201, 403).forEach { status ->
            val response = MockHttpServletResponse()
            filter.doFilter(MockHttpServletRequest("POST", "/packages"), response) { _, _ -> response.status = status }
        }
        filter.doFilter(MockHttpServletRequest("GET", "/packages"), MockHttpServletResponse()) { _, _ -> }
        assertEquals(
            1.0,
            registry
                .get("ctv.audit.events")
                .tags("resource", "packages", "outcome", "SUCCESS")
                .counter()
                .count(),
        )
        assertEquals(
            1.0,
            registry
                .get("ctv.audit.events")
                .tags("resource", "packages", "outcome", "DENIED")
                .counter()
                .count(),
        )
        assertEquals(0.0, registry.get("ctv.audit.persistence.failures").counter().count())
        assertEquals(
            1L,
            registry
                .get("ctv.audit.operation.duration")
                .tag("outcome", "SUCCESS")
                .timer()
                .count(),
        )
    }

    @Test
    fun `audit persistence failure cannot replace an already successful business response`() {
        val service =
            Mockito.mock(
                AuditService::class.java,
                org.mockito.stubbing.Answer<Any> {
                    throw IllegalStateException("database unavailable")
                },
            )
        val response = MockHttpServletResponse()
        val registry = SimpleMeterRegistry()
        AuditRequestFilter(service, AuditMetrics(registry)).doFilter(MockHttpServletRequest("POST", "/packages"), response) { _, _ ->
            response.status =
                201
        }
        assertEquals(1.0, registry.get("ctv.audit.persistence.failures").counter().count())
        assertEquals(
            0.0,
            registry
                .get("ctv.audit.events")
                .tags("resource", "packages", "outcome", "SUCCESS")
                .counter()
                .count(),
        )
        assertEquals(201, response.status)
        assertNotNull(response.getHeader("X-Request-Id"))
    }
}
