package unq.pdes.backend.controller.advice

import org.springframework.core.MethodParameter
import org.springframework.http.MediaType
import org.springframework.http.converter.HttpMessageConverter
import org.springframework.http.server.ServerHttpRequest
import org.springframework.http.server.ServerHttpResponse
import org.springframework.http.server.ServletServerHttpRequest
import org.springframework.web.bind.annotation.ControllerAdvice
import org.springframework.web.servlet.mvc.method.annotation.ResponseBodyAdvice
import unq.pdes.backend.config.logging.AuditRequestFilter
import unq.pdes.backend.config.logging.AuditTarget
import unq.pdes.backend.controller.dtos.models.AgencyDto
import unq.pdes.backend.controller.dtos.models.FavoriteDto
import unq.pdes.backend.controller.dtos.models.FlightDto
import unq.pdes.backend.controller.dtos.models.HotelDto
import unq.pdes.backend.controller.dtos.models.ManagedUserDto
import unq.pdes.backend.controller.dtos.models.PurchaseDto
import unq.pdes.backend.controller.dtos.models.ReviewDto
import unq.pdes.backend.controller.dtos.models.TravelPackageDto
import unq.pdes.backend.controller.dtos.models.UserDto
import unq.pdes.backend.controller.dtos.responses.ErrorDto

/** Explicit allowlist of response fields. Never serializes or inspects request bodies, passwords or tokens. */
@ControllerAdvice
class AuditResponseAdvice : ResponseBodyAdvice<Any> {
    override fun supports(
        returnType: MethodParameter,
        converterType: Class<out HttpMessageConverter<*>>,
    ) = true

    override fun beforeBodyWrite(
        body: Any?,
        returnType: MethodParameter,
        selectedContentType: MediaType,
        selectedConverterType: Class<out HttpMessageConverter<*>>,
        request: ServerHttpRequest,
        response: ServerHttpResponse,
    ): Any? {
        val servlet = (request as? ServletServerHttpRequest)?.servletRequest ?: return body
        val target =
            when (body) {
                is TravelPackageDto ->
                    AuditTarget(
                        body.id,
                        body.name,
                        "Precio USD ${body.price}; agencia ${body.agency.id}; hotel ${body.hotel.id}; ida ${body.outboundFlightId}; vuelta ${body.returnFlightId}; publicado ${body.active}",
                        if (servlet.requestURI.endsWith("/status")) {
                            if (body.active) {
                                "publish"
                            } else {
                                "archive"
                            }
                        } else {
                            null
                        },
                    )
                is AgencyDto -> AuditTarget(body.id, body.name, "Activa: ${body.active}")
                is HotelDto -> AuditTarget(body.id, body.name, "Ciudad: ${body.city.code}")
                is ManagedUserDto ->
                    AuditTarget(
                        body.id,
                        body.username,
                        "Rol: ${body.role}; habilitado: ${body.enabled}; agencia: ${body.agency?.id ?: "—"}",
                    )
                is UserDto -> AuditTarget(body.id, body.username, null)
                is FlightDto ->
                    AuditTarget(
                        body.id,
                        body.airline,
                        "${body.origin} → ${body.destination}; ${body.flightDate} ${body.departureTime}; lugares ${body.availability}/${body.capacity}",
                    )
                is FavoriteDto -> AuditTarget(body.packageId, body.travelPackage.name, "Favorito ${body.id}; paquete ${body.packageId}")
                is ReviewDto -> AuditTarget(body.id, "Paquete ${body.packageId}", "Puntaje: ${body.score}")
                is PurchaseDto ->
                    AuditTarget(
                        body.id,
                        body.travelPackage.name,
                        "Paquete ${body.travelPackage.id}; precio USD ${body.purchasePrice}; estado ${body.status}",
                    )
                else -> null
            }
        if (target != null) servlet.setAttribute(AuditRequestFilter.TARGET, target)
        if (body is ErrorDto) servlet.setAttribute(AuditRequestFilter.REASON, body.errorData.description)
        return body
    }
}
