package unq.pdes.backend.persistence.jpa

import jakarta.persistence.LockModeType
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Lock
import org.springframework.data.jpa.repository.Query
import unq.pdes.backend.model.Hotel

interface HotelRepository : JpaRepository<Hotel, Long> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select h from Hotel h where h.id = :id")
    fun findForUpdate(id: Long): Hotel?
}
