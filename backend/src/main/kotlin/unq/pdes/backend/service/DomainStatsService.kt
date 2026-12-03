package unq.pdes.backend.service

import io.micrometer.core.instrument.Counter
import io.micrometer.core.instrument.Gauge
import io.micrometer.core.instrument.MeterRegistry
import io.micrometer.core.instrument.MultiGauge
import io.micrometer.core.instrument.Tags
import jakarta.annotation.PreDestroy
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.data.domain.PageRequest
import org.springframework.stereotype.Service
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import unq.pdes.backend.model.PurchaseStatus
import unq.pdes.backend.model.report.SalesRanking
import unq.pdes.backend.model.user.Role
import unq.pdes.backend.persistence.jpa.DomainStatsRepository
import unq.pdes.backend.system.BusinessTotals
import java.math.BigDecimal
import java.time.Duration
import java.time.Instant
import java.time.LocalDateTime
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Business totals for the admin screen and for Grafana, read from the database with grouped queries.
 *
 * Prometheus scrapes every 5 seconds and the admin screen polls just as often, so nothing here runs
 * per read: the totals are kept for [ttl] and renewed in the background while the last ones are served.
 * Only the first read waits for the database. With nobody reading, no query runs at all.
 */
@Service
class DomainStatsService(
    private val repository: DomainStatsRepository,
    transactionManager: PlatformTransactionManager,
    meterRegistry: MeterRegistry,
    @Value("\${app.metrics.business-ttl:15s}") private val ttl: Duration,
) {
    private val logger = LoggerFactory.getLogger(javaClass)
    private val transactions = TransactionTemplate(transactionManager).apply { isReadOnly = true }
    private val refreshOk = Counter.builder("ctv.business.snapshot.refresh").tag("outcome", "success").register(meterRegistry)
    private val refreshFailed = Counter.builder("ctv.business.snapshot.refresh").tag("outcome", "failure").register(meterRegistry)
    private val refreshing = AtomicBoolean(false)
    private val refresher: ExecutorService =
        Executors.newSingleThreadExecutor { runnable ->
            Thread(runnable, "business-totals").apply { isDaemon = true }
        }

    @Volatile
    private var cached: Cached? = null

    private val agencySales = ranking(meterRegistry, "ctv.business.agency.sales", "Active purchases of the agencies that sell the most")
    private val agencyRevenue = ranking(meterRegistry, "ctv.business.agency.revenue", "Money sold by the agencies that sell the most")
    private val destinationSales =
        ranking(meterRegistry, "ctv.business.destination.sales", "Active purchases of the best selling destinations")
    private val destinationRevenue =
        ranking(meterRegistry, "ctv.business.destination.revenue", "Money sold by the best selling destinations")

    init {
        registerGauges(meterRegistry)
    }

    /** The last totals. Null until the database answered for the first time. */
    fun current(): BusinessTotals? {
        val now = cached ?: return firstLoad()
        if (now.isExpired(ttl)) {
            scheduleRefresh()
        }
        return now.totals
    }

    /** Reads the database now, in the calling thread. */
    fun refresh(): BusinessTotals? {
        val totals =
            try {
                transactions.execute { load() }
            } catch (ex: Exception) {
                logger.warn("Could not read the business totals: {}", ex.message)
                null
            }
        // A failed read keeps the last totals and waits a full TTL: a database that is down
        // must not be queried again by every gauge of the same scrape.
        cached = Cached(totals ?: cached?.totals, System.nanoTime())
        if (totals != null) {
            publish(totals)
            refreshOk.increment()
        } else {
            refreshFailed.increment()
        }
        return cached?.totals
    }

    @PreDestroy
    fun close() {
        refresher.shutdownNow()
    }

    @Synchronized
    private fun firstLoad(): BusinessTotals? {
        val loaded = cached
        return if (loaded != null) loaded.totals else refresh()
    }

    private fun scheduleRefresh() {
        if (!refreshing.compareAndSet(false, true)) {
            return
        }
        refresher.execute {
            try {
                refresh()
            } finally {
                refreshing.set(false)
            }
        }
    }

    private fun load(): BusinessTotals {
        val purchases = repository.purchaseTotals().associateBy { it.status }
        val lastDay = repository.salesSince(LocalDateTime.now().minusDays(1))
        val packages = repository.packageTotals()
        val users = repository.userTotals().associate { it.role to it.total }
        val agencies = repository.agencyTotals().associate { it.active to it.total }
        val reviews = repository.reviewTotals()
        return BusinessTotals(
            capturedAt = Instant.now(),
            activePurchases = purchases[PurchaseStatus.ACTIVE]?.total ?: 0,
            cancelledPurchases = purchases[PurchaseStatus.CANCELLED]?.total ?: 0,
            revenue = purchases[PurchaseStatus.ACTIVE]?.revenue ?: BigDecimal.ZERO,
            purchasesLastDay = lastDay.total,
            revenueLastDay = lastDay.revenue ?: BigDecimal.ZERO,
            publishedPackages = packages.filter { it.active && it.agencyActive }.sumOf { it.total },
            archivedPackages = packages.filter { !it.active }.sumOf { it.total },
            hiddenPackages = packages.filter { it.active && !it.agencyActive }.sumOf { it.total },
            buyers = users[Role.BUYER] ?: 0,
            agencyUsers = users[Role.AGENCY] ?: 0,
            admins = users[Role.ADMIN] ?: 0,
            activeAgencies = agencies[true] ?: 0,
            inactiveAgencies = agencies[false] ?: 0,
            hotels = repository.hotelCount(),
            favorites = repository.favoriteCount(),
            reviews = reviews.total,
            averageScore = reviews.average,
            topAgencies = repository.salesByAgency(TOP),
            topDestinations = repository.salesByDestination(TOP),
        )
    }

    private fun publish(totals: BusinessTotals) {
        agencySales.register(totals.topAgencies.rows(AGENCY) { it.sales }, true)
        agencyRevenue.register(totals.topAgencies.rows(AGENCY) { it.revenue }, true)
        destinationSales.register(totals.topDestinations.rows(DESTINATION) { it.sales }, true)
        destinationRevenue.register(totals.topDestinations.rows(DESTINATION) { it.revenue }, true)
    }

    private fun List<SalesRanking>.rows(
        tag: String,
        value: (SalesRanking) -> Number,
    ): List<MultiGauge.Row<Number>> = map { MultiGauge.Row.of(Tags.of(tag, it.name), value(it)) }

    private fun registerGauges(registry: MeterRegistry) {
        Gauge.builder("ctv.business.snapshot.available", this) { if (it.current() == null) 0.0 else 1.0 }.register(registry)
        Gauge
            .builder("ctv.business.snapshot.timestamp", this) {
                it
                    .current()
                    ?.capturedAt
                    ?.toEpochMilli()
                    ?.div(1000.0) ?: Double.NaN
            }.description("Unix timestamp of the last successful business snapshot; failures never advance it")
            .register(registry)
        val purchases = "ctv.business.purchases"
        val packages = "ctv.business.packages"
        val users = "ctv.business.users"
        val agencies = "ctv.business.agencies"
        gauge(registry, purchases, "Purchases by status", STATUS, "active") { it.activePurchases }
        gauge(registry, purchases, "Purchases by status", STATUS, "cancelled") { it.cancelledPurchases }
        gauge(registry, "ctv.business.revenue", "Money of the active purchases") { it.revenue }
        gauge(registry, "ctv.business.purchases.last.day", "Active purchases of the last 24 hours") { it.purchasesLastDay }
        gauge(registry, "ctv.business.revenue.last.day", "Money sold in the last 24 hours") { it.revenueLastDay }
        gauge(registry, packages, "Packages by state", STATE, "published") { it.publishedPackages }
        gauge(registry, packages, "Packages by state", STATE, "archived") { it.archivedPackages }
        gauge(registry, packages, "Packages by state", STATE, "hidden") { it.hiddenPackages }
        gauge(registry, users, "Users by role", ROLE, "buyer") { it.buyers }
        gauge(registry, users, "Users by role", ROLE, "agency") { it.agencyUsers }
        gauge(registry, users, "Users by role", ROLE, "admin") { it.admins }
        gauge(registry, agencies, "Agencies by state", STATE, "active") { it.activeAgencies }
        gauge(registry, agencies, "Agencies by state", STATE, "inactive") { it.inactiveAgencies }
        gauge(registry, "ctv.business.hotels", "Hotels in the catalog") { it.hotels }
        gauge(registry, "ctv.business.favorites", "Packages saved as favorite") { it.favorites }
        gauge(registry, "ctv.business.reviews", "Reviews written") { it.reviews }
        gauge(registry, "ctv.business.review.score", "Average score of every review, from 0 to 10") { it.averageScore }
    }

    private fun gauge(
        registry: MeterRegistry,
        name: String,
        description: String,
        vararg tags: String,
        read: (BusinessTotals) -> Number?,
    ) {
        Gauge
            .builder(name, this) { service -> service.current()?.let(read)?.toDouble() ?: Double.NaN }
            .description(description)
            .tags(*tags)
            .register(registry)
    }

    private fun ranking(
        registry: MeterRegistry,
        name: String,
        description: String,
    ): MultiGauge = MultiGauge.builder(name).description(description).register(registry)

    private class Cached(
        val totals: BusinessTotals?,
        val atNanos: Long,
    ) {
        fun isExpired(ttl: Duration): Boolean = System.nanoTime() - atNanos >= ttl.toNanos()
    }

    private companion object {
        const val STATUS = "status"
        const val STATE = "state"
        const val ROLE = "role"
        const val AGENCY = "agency"
        const val DESTINATION = "destination"
        val TOP: PageRequest = PageRequest.of(0, 8)
    }
}
