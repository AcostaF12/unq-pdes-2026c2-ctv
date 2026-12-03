package unq.pdes.backend.model

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.GeneratedValue
import jakarta.persistence.GenerationType
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.time.Instant

/** Append-only HTTP mutation journal. No bodies, credentials or foreign keys to mutable business data. */
@Entity
@Table(name = "audit_events")
class AuditEvent(
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    var id: Long? = null,
    @Column(name = "occurred_at", nullable = false)
    val occurredAt: Instant = Instant.now(),
    @Column(nullable = false, length = 60)
    val actor: String,
    @Column(nullable = false, length = 20)
    val role: String,
    @Column(nullable = false, length = 20)
    val resource: String,
    @Column(nullable = false, length = 24)
    val action: String,
    @Column(name = "entity_id")
    val entityId: Long? = null,
    @Column(name = "target_name", length = 160)
    val targetName: String? = null,
    @Column(nullable = false, length = 8)
    val method: String,
    @Column(nullable = false, length = 120)
    val route: String,
    @Column(nullable = false)
    val status: Int,
    @Column(nullable = false, length = 12)
    val outcome: String,
    @Column(name = "duration_millis", nullable = false)
    val durationMillis: Long,
    @Column(name = "request_id", nullable = false, length = 36, unique = true)
    val requestId: String,
    @Column(name = "trace_id", length = 32)
    val traceId: String? = null,
    @Column(length = 600)
    val details: String? = null,
)
