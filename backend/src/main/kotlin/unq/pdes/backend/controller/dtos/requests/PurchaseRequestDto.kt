package unq.pdes.backend.controller.dtos.requests

import io.swagger.v3.oas.annotations.media.Schema
import jakarta.validation.constraints.Positive
import java.math.BigDecimal

@Schema(description = "Paquete que el comprador quiere comprar. No se mandan los vuelos: salen del paquete.")
data class PurchaseRequestDto(
    @field:Schema(description = "Id del paquete publicado.", example = "1")
    @field:Positive(message = "The purchase must have a package.")
    val packageId: Long,
    @field:Schema(description = "Precio confirmado por el comprador. Si cambió, se rechaza la compra sin vender asientos.")
    @field:Positive(message = "El precio confirmado debe ser mayor a cero.")
    val expectedPrice: BigDecimal? = null,
)
