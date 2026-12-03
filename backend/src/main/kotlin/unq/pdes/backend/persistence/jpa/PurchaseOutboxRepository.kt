package unq.pdes.backend.persistence.jpa

import jakarta.persistence.LockModeType
import org.springframework.data.domain.Pageable
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Lock
import org.springframework.data.jpa.repository.Query
import org.springframework.data.repository.query.Param
import unq.pdes.backend.model.PurchaseOutbox
import unq.pdes.backend.model.PurchaseOutboxStatus
import java.time.LocalDateTime

interface PurchaseOutboxRepository : JpaRepository<PurchaseOutbox, Long> {
    @Query(
        """SELECT o.id FROM PurchaseOutbox o
            WHERE (o.status = unq.pdes.backend.model.PurchaseOutboxStatus.COMPENSATION_PENDING
                   AND (o.nextAttemptAt IS NULL OR o.nextAttemptAt <= :now))
               OR (o.status = unq.pdes.backend.model.PurchaseOutboxStatus.RESERVING
                   AND o.updatedAt <= :staleBefore
                   AND (o.nextAttemptAt IS NULL OR o.nextAttemptAt <= :now))
            ORDER BY o.id""",
    )
    fun findDueIds(
        @Param("now") now: LocalDateTime,
        @Param("staleBefore") staleBefore: LocalDateTime,
        pageable: Pageable,
    ): List<Long>

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select o from PurchaseOutbox o where o.id = :id")
    fun findForUpdate(
        @Param("id") id: Long,
    ): PurchaseOutbox?

    fun countByStatusIn(statuses: Collection<PurchaseOutboxStatus>): Long
}
