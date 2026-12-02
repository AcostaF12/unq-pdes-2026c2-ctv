package unq.pdes.backend.metrics

import io.micrometer.core.instrument.Counter
import io.micrometer.core.instrument.MeterRegistry
import io.micrometer.core.instrument.Timer
import org.springframework.stereotype.Component
import unq.pdes.backend.model.AuditEvent
import java.time.Duration

/** Counts durable audit writes only after commit. Identifiers and user input never become tags. */
@Component
class AuditMetrics(
    private val registry: MeterRegistry,
) {
    private val failures = Counter.builder("ctv.audit.persistence.failures").register(registry)

    init {
        RESOURCES.forEach { resource -> OUTCOMES.forEach { outcome -> counter(resource, outcome) } }
    }

    fun persisted(event: AuditEvent) {
        if (event.resource !in RESOURCES || event.outcome !in OUTCOMES) return
        counter(event.resource, event.outcome).increment()
        Timer
            .builder("ctv.audit.operation.duration")
            .description("HTTP mutation duration of durably audited operations, excluding audit persistence")
            .tag("outcome", event.outcome)
            .register(registry)
            .record(Duration.ofMillis(event.durationMillis))
    }

    fun persistenceFailed() = failures.increment()

    private fun counter(
        resource: String,
        outcome: String,
    ): Counter =
        Counter
            .builder("ctv.audit.events")
            .description("Durably audited mutations by business resource and HTTP outcome")
            .tags("resource", resource, "outcome", outcome)
            .register(registry)

    private companion object {
        val RESOURCES = setOf("packages", "purchases", "hotels", "flights", "agencies", "users", "favorites", "reviews")
        val OUTCOMES = setOf("SUCCESS", "REJECTED", "DENIED", "ERROR")
    }
}
