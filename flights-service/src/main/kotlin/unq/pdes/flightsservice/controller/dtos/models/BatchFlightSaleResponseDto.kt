package unq.pdes.flightsservice.controller.dtos.models

import unq.pdes.flightsservice.model.FlightSale

data class BatchFlightSaleResponseDto(
    val sales: List<FlightSaleDto>,
) {
    companion object {
        fun from(sales: List<FlightSale>): BatchFlightSaleResponseDto = BatchFlightSaleResponseDto(sales.map(FlightSaleDto::fromModel))
    }
}
