package unq.pdes.flightsservice.controller.dtos.requests

import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotEmpty
import jakarta.validation.constraints.Size

data class ReleaseByKeysRequestDto(
    @field:NotEmpty(message = "At least one reservation key is required.")
    @field:Size(max = 20, message = "Too many reservation keys in one batch.")
    val reservationKeys: List<
        @NotBlank(message = "Reservation key must not be blank.")
        String,
    >,
)
