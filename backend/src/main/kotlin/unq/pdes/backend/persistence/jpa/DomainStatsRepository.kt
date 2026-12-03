package unq.pdes.backend.persistence.jpa

import org.springframework.data.domain.Pageable
import org.springframework.data.jpa.repository.Query
import org.springframework.data.repository.Repository
import org.springframework.data.repository.query.Param
import unq.pdes.backend.model.Purchase
import unq.pdes.backend.model.report.ActiveTotal
import unq.pdes.backend.model.report.PackageStateTotal
import unq.pdes.backend.model.report.PurchaseStatusTotal
import unq.pdes.backend.model.report.ReviewTotal
import unq.pdes.backend.model.report.RoleTotal
import unq.pdes.backend.model.report.SalesRanking
import unq.pdes.backend.model.report.SalesTotal
import java.time.LocalDateTime

/** Grouped counts for the business totals. The database aggregates: no entity is loaded. */
interface DomainStatsRepository : Repository<Purchase, Long> {
    @Query(
        """SELECT new unq.pdes.backend.model.report.PurchaseStatusTotal(p.status, COUNT(p), SUM(p.purchasePrice))
        FROM Purchase p GROUP BY p.status""",
    )
    fun purchaseTotals(): List<PurchaseStatusTotal>

    @Query(
        """SELECT new unq.pdes.backend.model.report.SalesTotal(COUNT(p), SUM(p.purchasePrice))
        FROM Purchase p
        WHERE p.status = unq.pdes.backend.model.PurchaseStatus.ACTIVE AND p.purchasedAt >= :since""",
    )
    fun salesSince(
        @Param("since") since: LocalDateTime,
    ): SalesTotal

    @Query(
        """SELECT new unq.pdes.backend.model.report.PackageStateTotal(p.active, a.active, COUNT(p))
        FROM TravelPackage p JOIN p.agency a GROUP BY p.active, a.active""",
    )
    fun packageTotals(): List<PackageStateTotal>

    @Query("SELECT new unq.pdes.backend.model.report.RoleTotal(u.role, COUNT(u)) FROM User u GROUP BY u.role")
    fun userTotals(): List<RoleTotal>

    @Query("SELECT new unq.pdes.backend.model.report.ActiveTotal(a.active, COUNT(a)) FROM Agency a GROUP BY a.active")
    fun agencyTotals(): List<ActiveTotal>

    @Query("SELECT new unq.pdes.backend.model.report.ReviewTotal(COUNT(r), AVG(r.score)) FROM Review r")
    fun reviewTotals(): ReviewTotal

    @Query("SELECT COUNT(f) FROM Favorite f")
    fun favoriteCount(): Long

    @Query("SELECT COUNT(h) FROM Hotel h")
    fun hotelCount(): Long

    @Query(
        """SELECT new unq.pdes.backend.model.report.SalesRanking(p.agency.name, COUNT(p), SUM(p.purchasePrice))
        FROM Purchase p WHERE p.status = unq.pdes.backend.model.PurchaseStatus.ACTIVE
        GROUP BY p.agency.id, p.agency.name
        ORDER BY COUNT(p) DESC, p.agency.name ASC, p.agency.id ASC""",
    )
    fun salesByAgency(pageable: Pageable): List<SalesRanking>

    @Query(
        """SELECT new unq.pdes.backend.model.report.SalesRanking(
        MAX(p.travelSnapshot.destinationName), COUNT(p), SUM(p.purchasePrice))
        FROM Purchase p WHERE p.status = unq.pdes.backend.model.PurchaseStatus.ACTIVE
        GROUP BY p.travelSnapshot.destinationCode
        ORDER BY COUNT(p) DESC, p.travelSnapshot.destinationCode ASC""",
    )
    fun salesByDestination(pageable: Pageable): List<SalesRanking>
}
