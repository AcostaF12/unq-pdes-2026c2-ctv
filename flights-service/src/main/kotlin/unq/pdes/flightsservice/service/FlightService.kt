package unq.pdes.flightsservice.service

import jakarta.persistence.EntityManager
import jakarta.persistence.EntityNotFoundException
import jakarta.persistence.LockModeType
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import unq.pdes.flightsservice.metrics.FlightMetrics
import unq.pdes.flightsservice.metrics.LockedOperation
import unq.pdes.flightsservice.metrics.SeatRelease
import unq.pdes.flightsservice.metrics.SeatSale
import unq.pdes.flightsservice.model.BatchSeatSale
import unq.pdes.flightsservice.model.Flight
import unq.pdes.flightsservice.model.FlightSale
import unq.pdes.flightsservice.persistence.jpa.FlightRepository
import unq.pdes.flightsservice.persistence.jpa.FlightSaleRepository
import java.time.LocalDate
import java.time.LocalTime

@Service
class FlightService(
    private val flightRepository: FlightRepository,
    private val flightSaleRepository: FlightSaleRepository,
    private val entityManager: EntityManager,
    private val metrics: FlightMetrics,
) {
    private val logger = LoggerFactory.getLogger(javaClass)

    @Transactional(readOnly = true)
    fun findAll(): List<Flight> = flightRepository.findAll()

    @Transactional(readOnly = true)
    fun seeded(): List<Flight> = flightRepository.findAllBySeedKeyIsNotNull()

    @Transactional(readOnly = true)
    fun search(
        origin: String?,
        destination: String?,
        date: LocalDate?,
    ): List<Flight> = flightRepository.search(origin, destination, date)

    @Transactional(readOnly = true)
    fun findById(id: Long): Flight =
        flightRepository
            .findById(id)
            .orElseThrow { EntityNotFoundException("There is no Flight with id: $id.") }

    @Transactional
    fun create(
        airline: String,
        flightDate: LocalDate,
        departureTime: LocalTime,
        origin: String,
        destination: String,
        capacity: Int,
        availability: Int,
    ): Flight {
        val flight =
            Flight
                .Builder()
                .airline(airline)
                .flightDate(flightDate)
                .departureTime(departureTime)
                .origin(origin)
                .destination(destination)
                .capacity(capacity)
                .availability(availability)
                .build()
        return flightRepository.save(flight)
    }

    @Transactional
    fun save(flight: Flight): Flight = flightRepository.save(flight)

    @Transactional
    fun sell(
        flightId: Long,
        passengerName: String,
    ): FlightSale {
        val flight = metrics.lockWait(LockedOperation.SELL) { flightRepository.findForUpdate(flightId) }
        if (flight == null) {
            metrics.sale(SeatSale.NOT_FOUND)
            throw EntityNotFoundException("There is no Flight with id: $flightId.")
        }
        if (flight.availability <= 0) {
            metrics.sale(SeatSale.SOLD_OUT)
            logger.warn("Sale rejected for flight {}: no availability left", flightId)
            throw IllegalArgumentException("The flight has no availability.")
        }
        flight.availability = flight.availability - 1
        flightRepository.save(flight)
        val sale =
            flightSaleRepository.save(
                FlightSale
                    .Builder()
                    .flight(flight)
                    .passengerName(passengerName)
                    .build(),
            )
        metrics.sale(SeatSale.SOLD)
        logger.info("Sale {} registered for flight {}; remaining availability {}", sale.id, flightId, flight.availability)
        return sale
    }

    /**
     * Atomically reserves all requested seats in ascending flight-id order within one transaction.
     * Availability for every flight is checked before decrementing any seat, so a sold-out second
     * flight never leaves the first flight temporarily sold out while waiting for compensation.
     */
    @Transactional
    fun sellBatch(items: List<BatchSeatSale>): List<FlightSale> {
        require(items.isNotEmpty()) { "At least one seat sale is required." }
        val keys = items.mapNotNull { it.reservationKey }
        require(keys.all(String::isNotBlank)) { "The reservation key must not be blank." }
        require(keys.distinct().size == keys.size) { "Duplicate reservation keys in batch." }

        val lockedFlights =
            metrics.lockWait(LockedOperation.SELL) {
                items.map { it.flightId }.distinct().sorted().associateWith { flightId ->
                    flightRepository.findForUpdate(flightId) ?: run {
                        metrics.sale(SeatSale.NOT_FOUND)
                        throw EntityNotFoundException("There is no Flight with id: $flightId.")
                    }
                }
            }

        val existingByIndex =
            items
                .mapIndexedNotNull { index, item ->
                    val key = item.reservationKey ?: return@mapIndexedNotNull null
                    val existing = flightSaleRepository.findByReservationKey(key) ?: return@mapIndexedNotNull null
                    require(existing.flight.id == item.flightId && existing.passengerName == item.passengerName) {
                        "The reservation key already refers to a different sale."
                    }
                    index to existing
                }.toMap()

        val pendingItems = items.withIndex().filter { it.index !in existingByIndex }
        val neededByFlight = pendingItems.groupingBy { it.value.flightId }.eachCount()
        for ((flightId, needed) in neededByFlight) {
            val flight = lockedFlights.getValue(flightId)
            if (flight.availability < needed) {
                metrics.sale(SeatSale.SOLD_OUT)
                logger.warn("Batch sale rejected for flight {}: availability {} < needed {}", flightId, flight.availability, needed)
                throw IllegalArgumentException("The flight has no availability.")
            }
        }

        val createdByIndex =
            pendingItems.associate { (index, item) ->
                val flight = lockedFlights.getValue(item.flightId)
                flight.availability = flight.availability - 1
                flightRepository.save(flight)
                val sale =
                    flightSaleRepository.save(
                        FlightSale
                            .Builder()
                            .flight(flight)
                            .passengerName(item.passengerName)
                            .reservationKey(item.reservationKey)
                            .build(),
                    )
                metrics.sale(SeatSale.SOLD)
                logger.info("Sale {} registered for flight {}; remaining availability {}", sale.id, item.flightId, flight.availability)
                index to sale
            }

        return items.indices.map { index -> existingByIndex[index] ?: createdByIndex.getValue(index) }
    }

    /** Idempotently releases any sales created with the given reservation keys. */
    @Transactional
    fun releaseByKeys(reservationKeys: List<String>) {
        val keys = reservationKeys.distinct()
        require(keys.isNotEmpty()) { "At least one reservation key is required." }
        require(keys.all(String::isNotBlank)) { "Reservation key must not be blank." }
        val sales =
            metrics.lockWait(LockedOperation.RELEASE) {
                flightSaleRepository.findAllForUpdateByReservationKeyIn(keys)
            }
        if (sales.isEmpty()) {
            return
        }
        val lockedFlights =
            sales
                .mapNotNull { it.flight.id }
                .distinct()
                .sorted()
                .associateWith { flightId ->
                    lockFlight(sales.first { it.flight.id == flightId }.flight)
                }
        sales.forEach { sale ->
            val flight = lockedFlights.getValue(sale.flight.id!!)
            flight.availability = flight.availability + 1
            flightRepository.save(flight)
            flightSaleRepository.delete(sale)
            metrics.release(SeatRelease.RELEASED)
            logger.info("Sale {} released by key for flight {}; remaining availability {}", sale.id, flight.id, flight.availability)
        }
    }

    @Transactional
    fun cancelSale(saleId: Long) {
        val sale = metrics.lockWait(LockedOperation.RELEASE) { lockedSale(saleId) }
        val flight = sale.flight
        flight.availability = flight.availability + 1
        flightRepository.save(flight)
        flightSaleRepository.delete(sale)
        metrics.release(SeatRelease.RELEASED)
        logger.info("Sale {} cancelled for flight {}; remaining availability {}", saleId, flight.id, flight.availability)
    }

    /** The sale and its flight, both locked. A sale already released counts as not found. */
    private fun lockedSale(saleId: Long): FlightSale {
        val sale = flightSaleRepository.findForUpdate(saleId)
        if (sale == null) {
            metrics.release(SeatRelease.NOT_FOUND)
            throw EntityNotFoundException("There is no FlightSale with id: $saleId.")
        }
        val flight = sale.flight
        if (flight.id == null) {
            throw EntityNotFoundException("There is no Flight for sale: $saleId.")
        }
        // The sale already loaded the flight. Refresh is the locked re-read: a second
        // SELECT FOR UPDATE would only hold the row while repeating the same query.
        lockFlight(flight)
        return sale
    }

    private fun lockFlight(flight: Flight): Flight {
        val flightId = flight.id
        try {
            entityManager.refresh(flight, LockModeType.PESSIMISTIC_WRITE)
        } catch (_: EntityNotFoundException) {
            throw EntityNotFoundException("There is no Flight with id: $flightId.")
        }
        return flight
    }
}
