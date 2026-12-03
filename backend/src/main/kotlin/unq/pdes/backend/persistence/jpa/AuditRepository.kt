package unq.pdes.backend.persistence.jpa

import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.JpaSpecificationExecutor
import unq.pdes.backend.model.AuditEvent

interface AuditRepository :
    JpaRepository<AuditEvent, Long>,
    JpaSpecificationExecutor<AuditEvent>
