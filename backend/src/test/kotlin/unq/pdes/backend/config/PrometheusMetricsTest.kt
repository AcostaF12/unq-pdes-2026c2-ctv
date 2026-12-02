package unq.pdes.backend.config

import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.test.context.ActiveProfiles
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import kotlin.test.assertContains
import kotlin.test.assertEquals

@SpringBootTest(
    webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties = [
        "resilience4j.circuitbreaker.instances.flightsService.sliding-window-size=10",
        // Tests disable metrics export. This turns the Prometheus scrape back on for this case only.
        "management.prometheus.metrics.export.enabled=true",
    ],
)
@ActiveProfiles("test")
class PrometheusMetricsTest {
    @Value("\${local.server.port}")
    private var port: Int = 0

    private val client = HttpClient.newHttpClient()

    private fun get(path: String): HttpResponse<String> =
        client.send(
            HttpRequest.newBuilder(URI.create("http://localhost:$port$path")).GET().build(),
            HttpResponse.BodyHandlers.ofString(),
        )

    @Test
    fun `prometheus should expose latency buckets after a request`() {
        val health = get("/actuator/health")
        assertEquals(200, health.statusCode())

        val response = get("/actuator/prometheus")

        assertEquals(200, response.statusCode())
        assertContains(response.body(), "http_server_requests_seconds_bucket")
        assertContains(response.body(), "hikaricp_connections_active")
        assertContains(response.body(), "hikaricp_connections_pending")
        assertContains(response.body(), "resilience4j_circuitbreaker_state")
    }

    @Test
    fun `prometheus should expose the domain series the business dashboard reads`() {
        val body = get("/actuator/prometheus").body()

        // Flows of this process: outcome, time per step and the pool that calls flights.
        assertContains(body, "ctv_purchases_total{outcome=\"completed\"}")
        assertContains(body, "ctv_purchases_total{outcome=\"no_seats\"}")
        assertContains(body, "ctv_cancellations_total{outcome=\"already_cancelled\"}")
        assertContains(body, "ctv_purchase_step_seconds_bucket{step=\"seats\",le=\"0.5\"}")
        assertContains(body, "ctv_cancellation_step_seconds_count{step=\"mark\"}")
        assertContains(body, "ctv_purchases_in_flight")
        assertContains(body, "ctv_seat_compensations_total{result=\"failed\"}")
        assertContains(body, "executor_active_threads{name=\"flight-calls\"}")
        assertContains(body, "executor_queued_tasks{name=\"flight-calls\"}")
        assertContains(body, "ctv_flow_duration_seconds_bucket{flow=\"purchase\",result=\"completed\",le=\"3.0\"}")
        assertContains(body, "ctv_audit_events_total{outcome=\"ERROR\",resource=\"packages\"}")
        assertContains(body, "ctv_audit_persistence_failures_total")
        assertContains(body, "ctv_business_snapshot_timestamp")
        assertContains(body, "ctv_business_snapshot_available")
        // Totals read from the database.
        assertContains(body, "ctv_business_purchases{status=\"active\"}")
        assertContains(body, "ctv_business_revenue ")
        assertContains(body, "ctv_business_packages{state=\"published\"}")
        assertContains(body, "ctv_business_users{role=\"buyer\"}")
        assertContains(body, "ctv_business_review_score")
        assertContains(body, "ctv_business_purchases_last_day")
        assertContains(body, "ctv_business_revenue_last_day")
        // Series that only move with an event are published from the start, at zero.
        assertContains(body, "ctv_revenue_total")
        assertContains(body, "ctv_refunds_total")
        assertContains(body, "ctv_registrations_total")
        assertContains(body, "ctv_logins_total{outcome=\"failure\"}")
        assertContains(body, "ctv_favorites_total{action=\"added\"}")
        assertContains(body, "ctv_review_score_count")
        assertContains(body, "ctv_package_searches_total{result=\"empty\"}")
        assertContains(body, "executor_pool_max_threads{name=\"flight-calls\"}")
    }
}
