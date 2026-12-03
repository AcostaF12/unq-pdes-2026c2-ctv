package unq.pdes.backend.persistence.jpa

import jakarta.persistence.LockModeType
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Lock
import org.springframework.data.jpa.repository.Query
import unq.pdes.backend.model.Agency

interface AgencyRepository : JpaRepository<Agency, Long> {
    fun findByName(name: String): Agency?

    fun existsByName(name: String): Boolean

    fun findAllByNameIgnoreCase(name: String): List<Agency>

    fun findAllByOrderByNameAsc(): List<Agency>

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select a from Agency a where a.id = :id")
    fun findForUpdate(id: Long): Agency?
}
