package unq.pdes.backend.config.logging

import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.slf4j.MDC
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.mock.web.MockHttpServletRequest
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.test.context.ActiveProfiles
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertTrue

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
@ExtendWith(OutputCaptureExtension::class)
class RequestLoggingFilterTest {
    @Value("\${local.server.port}")
    private var port: Int = 0

    private val client = HttpClient.newHttpClient()

    private companion object {
        val LOG_WAIT: Duration = Duration.ofSeconds(2)
    }

    private fun get(path: String): HttpResponse<String> =
        client.send(
            HttpRequest.newBuilder(URI.create("http://localhost:$port$path")).GET().build(),
            HttpResponse.BodyHandlers.ofString(),
        )

    /** The line is written after the response is sent, so the client can get here first. */
    private fun assertLogged(
        output: CapturedOutput,
        line: Regex,
    ) {
        val deadline = System.nanoTime() + LOG_WAIT.toNanos()
        while (!line.containsMatchIn(output.out) && System.nanoTime() < deadline) {
            Thread.sleep(10)
        }
        assertContains(output.out, line)
    }

    @Test
    fun `request ids are available to structured logs and cannot leak between request threads`() {
        val previous = MDC.get("requestId")
        MDC.put("requestId", "outer-context")
        try {
            val response = MockHttpServletResponse()
            RequestLoggingFilter().doFilter(MockHttpServletRequest("GET", "/packages"), response) { _, _ ->
                assertEquals(response.getHeader("X-Request-Id"), MDC.get("requestId"))
                assertNotEquals("outer-context", MDC.get("requestId"))
            }
            assertEquals("outer-context", MDC.get("requestId"))
            assertFailsWith<IllegalStateException> {
                RequestLoggingFilter().doFilter(MockHttpServletRequest("GET", "/packages"), MockHttpServletResponse()) { _, _ ->
                    throw IllegalStateException("failure")
                }
            }
            assertEquals("outer-context", MDC.get("requestId"))
        } finally {
            if (previous == null) MDC.remove("requestId") else MDC.put("requestId", previous)
        }
    }

    @Test
    fun `logs method, path, status and duration of each request`(output: CapturedOutput) {
        val response = get("/v3/api-docs")

        assertEquals(200, response.statusCode())
        assertLogged(output, Regex("""GET /v3/api-docs -> 200 \(\d+ ms\)"""))
    }

    @Test
    fun `logs requests rejected by security with their status`(output: CapturedOutput) {
        val response = get("/packages/agency")

        assertEquals(403, response.statusCode())
        assertLogged(output, Regex("""GET /packages/agency -> 403 \(\d+ ms\)"""))
    }

    @Test
    fun `every answer carries its own trace id, also the ones security rejects`() {
        val first = traceIdOf(get("/packages/agency"))
        val second = traceIdOf(get("/v3/api-docs"))

        assertTrue(Regex("[0-9a-f]{32}").matches(first), "X-Trace-Id=$first")
        assertTrue(Regex("[0-9a-f]{32}").matches(second), "X-Trace-Id=$second")
        assertNotEquals(first, second)
    }

    private fun traceIdOf(response: HttpResponse<String>): String = response.headers().firstValue("X-Trace-Id").orElse("")

    @Test
    fun `does not log actuator requests`(output: CapturedOutput) {
        val response = get("/actuator/health")

        assertEquals(200, response.statusCode())
        assertFalse(output.out.contains("/actuator/health"))
    }
}
