package unq.pdes.flightsservice.controller.dtos.requests

import jakarta.validation.Valid
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotEmpty
import jakarta.validation.constraints.Positive
import jakarta.validation.constraints.Size

data class BatchFlightSaleItemDto(
    @field:Positive(message = "The flight id must be greater than zero.")
    val flightId: Long,
    @field:NotBlank(message = "The sale must have a passenger name.")
    @field:Size(max = 160, message = "The passenger name must be at most 160 characters.")
    val passengerName: String,
    @field:Size(max = 120, message = "The reservation key must be at most 120 characters.")
    val reservationKey: String? = null,
)

data class BatchFlightSaleRequestDto(
    @field:NotEmpty(message = "At least one seat sale is required.")
    @field:Size(max = 10, message = "Too many seat sales in one batch.")
    @field:Valid
    val items: List<BatchFlightSaleItemDto>,
)
