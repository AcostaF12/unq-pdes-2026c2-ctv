package unq.pdes.flightsservice.service

import io.micrometer.core.instrument.Gauge
import io.micrometer.core.instrument.MeterRegistry
import jakarta.annotation.PreDestroy
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.stereotype.Service
import unq.pdes.flightsservice.metrics.FlightMetrics
import unq.pdes.flightsservice.model.FlightInventory
import unq.pdes.flightsservice.persistence.jpa.FlightRepository
import java.time.Duration
import java.time.LocalDate
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Seat gauges for Grafana: capacity, seats left and flights sold out, for flights that have not left.
 *
 * Prometheus scrapes every 5 seconds. The inventory is one grouped query kept for [ttl] and renewed
 * in the background while the last one is served, so a scrape never waits for a connection that the
 * buyers of the last seat are holding. Only the first read waits for the database.
 */
@Service
class FlightInventoryService(
    private val flightRepository: FlightRepository,
    meterRegistry: MeterRegistry,
    @Value("\${app.metrics.inventory-ttl:15s}") private val ttl: Duration,
) {
    private val logger = LoggerFactory.getLogger(javaClass)
    private val refreshing = AtomicBoolean(false)
    private val refresher: ExecutorService =
        Executors.newSingleThreadExecutor { runnable ->
            Thread(runnable, "flight-inventory").apply { isDaemon = true }
        }

    @Volatile
    private var inventory: FlightInventory? = null

    @Volatile
    private var readAtNanos: Long? = null

    init {
        val seats = "Seats of the flights that have not left"
        val flights = "Flights that have not left"
        gauge(meterRegistry, FlightMetrics.SEATS, seats, FlightMetrics.KIND, "capacity") { it.capacity ?: 0 }
        gauge(meterRegistry, FlightMetrics.SEATS, seats, FlightMetrics.KIND, "available") { it.available ?: 0 }
        gauge(meterRegistry, FlightMetrics.FLIGHTS, flights, FlightMetrics.STATE, "open") { it.flights - (it.soldOut ?: 0) }
        gauge(meterRegistry, FlightMetrics.FLIGHTS, flights, FlightMetrics.STATE, "sold_out") { it.soldOut ?: 0 }
    }

    /** The last inventory. Null until the database answered for the first time. */
    fun current(): FlightInventory? {
        val readAt = readAtNanos ?: return firstLoad()
        if (System.nanoTime() - readAt >= ttl.toNanos()) {
            scheduleRefresh()
        }
        return inventory
    }

    /** Reads the database now, in the calling thread. A failed read keeps the last inventory. */
    fun refresh(): FlightInventory? {
        try {
            inventory = flightRepository.inventoryFrom(LocalDate.now())
        } catch (ex: Exception) {
            logger.warn("Could not read the flight inventory: {}", ex.message)
        }
        readAtNanos = System.nanoTime()
        return inventory
    }

    @PreDestroy
    fun close() {
        refresher.shutdownNow()
    }

    @Synchronized
    private fun firstLoad(): FlightInventory? = if (readAtNanos == null) refresh() else inventory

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

    private fun gauge(
        registry: MeterRegistry,
        name: String,
        description: String,
        tag: String,
        value: String,
        read: (FlightInventory) -> Long,
    ) {
        Gauge
            .builder(name, this) { service -> service.current()?.let(read)?.toDouble() ?: Double.NaN }
            .description(description)
            .tag(tag, value)
            .register(registry)
    }
}
