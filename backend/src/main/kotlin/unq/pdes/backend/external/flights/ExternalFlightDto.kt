package unq.pdes.backend.external.flights

import java.time.LocalDate
import java.time.LocalTime

data class ExternalFlightDto(
    val id: Long?,
    val airline: String,
    val flightDate: LocalDate,
    val departureTime: LocalTime,
    val origin: String,
    val destination: String,
    val capacity: Int,
    val availability: Int,
    val seedKey: String? = null,
)

data class ExternalFlightRequestDto(
    val airline: String,
    val flightDate: LocalDate,
    val departureTime: LocalTime,
    val origin: String,
    val destination: String,
    val capacity: Int,
    val availability: Int,
)

data class ExternalFlightSaleDto(
    val id: Long?,
    val flightId: Long?,
    val passengerName: String,
)

data class ExternalBatchSaleItemDto(
    val flightId: Long,
    val passengerName: String,
    val reservationKey: String? = null,
)

data class ExternalBatchSaleResultDto(
    val sales: List<ExternalFlightSaleDto> = emptyList(),
)

data class ExternalErrorDto(
    val httpCode: Int? = null,
    val httpStatus: String? = null,
    val errorData: ExternalErrorDataDto? = null,
)

data class ExternalErrorDataDto(
    val description: String? = null,
)

data class ExternalDemoReservationDto(
    val key: String,
    val flightId: Long,
    val passengerName: String,
)

data class ExternalDemoReservationResultDto(
    val key: String,
    val saleId: Long,
)

data class ExternalDemoReservationsResultDto(
    val reservations: List<ExternalDemoReservationResultDto> = emptyList(),
)
