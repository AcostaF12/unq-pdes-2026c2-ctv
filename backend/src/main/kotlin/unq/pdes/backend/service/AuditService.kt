package unq.pdes.backend.service

import jakarta.persistence.EntityManager
import org.springframework.data.domain.PageRequest
import org.springframework.data.domain.Sort
import org.springframework.data.jpa.domain.Specification
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Isolation
import org.springframework.transaction.annotation.Propagation
import org.springframework.transaction.annotation.Transactional
import unq.pdes.backend.audit.AuditBreakdown
import unq.pdes.backend.audit.AuditFilters
import unq.pdes.backend.audit.AuditInsights
import unq.pdes.backend.audit.AuditResult
import unq.pdes.backend.audit.AuditSummary
import unq.pdes.backend.model.AuditEvent
import unq.pdes.backend.persistence.jpa.AuditRepository
import java.util.concurrent.atomic.AtomicLong

@Service
class AuditService(
    private val repository: AuditRepository,
    private val entityManager: EntityManager,
) {
    private val failedWrites = AtomicLong()

    fun noteWriteFailure() {
        failedWrites.incrementAndGet()
    }

    fun failuresSinceStart(): Long = failedWrites.get()

    /** Isolated from the business transaction: rejected or rolled-back mutations still leave evidence. */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    fun record(event: AuditEvent) {
        repository.saveAndFlush(event)
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    fun search(
        filters: AuditFilters,
        page: Int,
        size: Int,
    ): AuditResult {
        require(page >= 0 && size in 1..100) { "La página debe ser positiva y el tamaño debe estar entre 1 y 100." }
        require(filters.resource == null || filters.resource in RESOURCES) { "Recurso de auditoría inválido." }
        require(filters.outcome == null || filters.outcome in OUTCOMES) { "Resultado de auditoría inválido." }
        require(filters.actor == null || filters.actor.length <= 60) { "El usuario no puede superar los 60 caracteres." }
        require(filters.correlation == null || filters.correlation.length <= 64) { "El identificador es demasiado largo." }
        require(filters.entityId == null || filters.entityId > 0) { "El recurso debe tener un id positivo." }
        require(
            filters.from == null || filters.to == null || filters.from < filters.to,
        ) { "El inicio debe ser anterior al fin del período." }
        val matching = matching(filters)
        val events = repository.findAll(matching, PageRequest.of(page, size, Sort.by(Sort.Direction.DESC, "occurredAt", "id")))
        return AuditResult(events, summarize(matching), AuditInsights(rankings(matching, "resource"), rankings(matching, "actor")))
    }

    private fun matching(filters: AuditFilters): Specification<AuditEvent> =
        Specification { root, _, cb ->
            val predicates = mutableListOf<jakarta.persistence.criteria.Predicate>()
            filters.resource?.let { predicates += cb.equal(root.get<String>("resource"), it) }
            filters.actor?.takeIf { it.isNotBlank() }?.let { predicates += cb.equal(root.get<String>("actor"), it.trim()) }
            filters.outcome?.let { predicates += cb.equal(root.get<String>("outcome"), it) }
            filters.entityId?.let { predicates += cb.equal(root.get<Long>("entityId"), it) }
            filters.correlation?.takeIf { it.isNotBlank() }?.let {
                predicates += cb.or(cb.equal(root.get<String>("traceId"), it.trim()), cb.equal(root.get<String>("requestId"), it.trim()))
            }
            filters.from?.let { predicates += cb.greaterThanOrEqualTo(root.get("occurredAt"), it) }
            filters.to?.let { predicates += cb.lessThan(root.get("occurredAt"), it) }
            cb.and(*predicates.toTypedArray())
        }

    /** One aggregate query over the complete filtered set, not just the visible page. */
    private fun summarize(matching: Specification<AuditEvent>): AuditSummary {
        val cb = entityManager.criteriaBuilder
        val query = cb.createTupleQuery()
        val root = query.from(AuditEvent::class.java)
        val columns = mutableListOf<jakarta.persistence.criteria.Selection<*>>(cb.count(root).alias("total"))
        for (outcome in OUTCOMES) {
            columns += cb.sum(cb.selectCase<Long>().`when`(cb.equal(root.get<String>("outcome"), outcome), 1L).otherwise(0L)).alias(outcome)
        }
        columns += cb.avg(root.get("durationMillis")).alias("averageMillis")
        query.select(cb.tuple(*columns.toTypedArray())).where(matching.toPredicate(root, query, cb))
        val row = entityManager.createQuery(query).singleResult

        fun count(name: String) = (row.get(name) as? Number)?.toLong() ?: 0L
        return AuditSummary(
            count("total"),
            count("SUCCESS"),
            count("REJECTED"),
            count("DENIED"),
            count("ERROR"),
            (row.get("averageMillis") as? Number)?.toDouble(),
        )
    }

    private fun rankings(
        matching: Specification<AuditEvent>,
        field: String,
    ): List<AuditBreakdown> {
        val cb = entityManager.criteriaBuilder
        val query = cb.createTupleQuery()
        val root = query.from(AuditEvent::class.java)
        val group = root.get<String>(field)
        val total = cb.count(root)
        val errors = cb.sum(cb.selectCase<Long>().`when`(cb.equal(root.get<String>("outcome"), "ERROR"), 1L).otherwise(0L))
        query
            .select(cb.tuple(group.alias("key"), total.alias("total"), errors.alias("errors")))
            .where(matching.toPredicate(root, query, cb))
            .groupBy(group)
            .orderBy(cb.desc(total), cb.asc(group))
        return entityManager.createQuery(query).setMaxResults(5).resultList.map {
            AuditBreakdown(it.get("key") as String, (it.get("total") as Number).toLong(), (it.get("errors") as Number).toLong())
        }
    }

    companion object {
        val RESOURCES = setOf("packages", "purchases", "hotels", "flights", "agencies", "users", "favorites", "reviews")
        val OUTCOMES = listOf("SUCCESS", "REJECTED", "DENIED", "ERROR")
    }
}
