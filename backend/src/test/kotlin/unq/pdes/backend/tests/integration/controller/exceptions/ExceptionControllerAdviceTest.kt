package unq.pdes.backend.tests.integration.controller.exceptions

import io.github.resilience4j.circuitbreaker.CallNotPermittedException
import io.github.resilience4j.circuitbreaker.CircuitBreaker
import jakarta.persistence.EntityNotFoundException
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.junit.jupiter.api.TestInstance.Lifecycle.PER_CLASS
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.http.MediaType
import org.springframework.security.access.AccessDeniedException
import org.springframework.security.authentication.BadCredentialsException
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RestController
import unq.pdes.backend.controller.exceptions.ExceptionControllerAdvice
import unq.pdes.backend.exception.DuplicatePurchaseException
import unq.pdes.backend.external.flights.FlightsServiceUnavailableException

@TestInstance(PER_CLASS)
class ExceptionControllerAdviceTest {
    private lateinit var mvc: MockMvc

    @BeforeAll
    fun setUp() {
        mvc =
            MockMvcBuilders
                .standaloneSetup(TestExceptionController())
                .setControllerAdvice(ExceptionControllerAdvice())
                .build()
    }

    @Test
    fun `01 - should handle IllegalArgumentException with 400 status code`() {
        mvc
            .perform(get("/test/illegal-argument").contentType(MediaType.APPLICATION_JSON))
            .andExpect(status().isBadRequest)
            .andExpect(jsonPath("$.httpCode").value(400))
            .andExpect(jsonPath("$.httpStatus").value("BAD_REQUEST"))
            .andExpect(jsonPath("$.errorData.description").value("Invalid argument message"))
    }

    @Test
    fun `02 - should handle EntityNotFoundException with 404 status code`() {
        mvc
            .perform(get("/test/entity-not-found").contentType(MediaType.APPLICATION_JSON))
            .andExpect(status().isNotFound)
            .andExpect(jsonPath("$.httpCode").value(404))
            .andExpect(jsonPath("$.httpStatus").value("NOT_FOUND"))
            .andExpect(jsonPath("$.errorData.description").value("Entity not found message"))
    }

    @Test
    fun `03 - should handle RuntimeException with 500 status code`() {
        mvc
            .perform(get("/test/runtime-exception").contentType(MediaType.APPLICATION_JSON))
            .andExpect(status().isInternalServerError)
            .andExpect(jsonPath("$.httpCode").value(500))
            .andExpect(jsonPath("$.httpStatus").value("INTERNAL_SERVER_ERROR"))
            .andExpect(jsonPath("$.errorData.description").value("An unexpected error has occurred."))
    }

    @Test
    fun `04 - should handle AuthenticationException with 401 status code`() {
        mvc
            .perform(get("/test/authentication").contentType(MediaType.APPLICATION_JSON))
            .andExpect(status().isUnauthorized)
            .andExpect(jsonPath("$.httpCode").value(401))
            .andExpect(jsonPath("$.httpStatus").value("UNAUTHORIZED"))
            .andExpect(jsonPath("$.errorData.description").value("Invalid username or password."))
    }

    @Test
    fun `05 - should handle AccessDeniedException with 403 status code`() {
        mvc
            .perform(get("/test/access-denied").contentType(MediaType.APPLICATION_JSON))
            .andExpect(status().isForbidden)
            .andExpect(jsonPath("$.httpCode").value(403))
            .andExpect(jsonPath("$.errorData.description").value("Only the owning agency can modify this package."))
    }

    @Test
    fun `06 - should handle FlightsServiceUnavailableException with 503 status code`() {
        mvc
            .perform(get("/test/flights-unavailable").contentType(MediaType.APPLICATION_JSON))
            .andExpect(status().isServiceUnavailable)
            .andExpect(jsonPath("$.httpCode").value(503))
            .andExpect(jsonPath("$.errorData.description").value("Flights service is unavailable."))
    }

    @Test
    fun `06b - an open circuit breaker answers 503, like flights being down`() {
        mvc
            .perform(get("/test/breaker-open").contentType(MediaType.APPLICATION_JSON))
            .andExpect(status().isServiceUnavailable)
            .andExpect(jsonPath("$.httpCode").value(503))
            .andExpect(jsonPath("$.httpStatus").value("SERVICE_UNAVAILABLE"))
            .andExpect(jsonPath("$.errorData.description").value("Flights service is unavailable."))
    }

    @Test
    fun `07 - should use fallback messages when the exception has no message`() {
        mvc
            .perform(get("/test/illegal-argument-null").contentType(MediaType.APPLICATION_JSON))
            .andExpect(status().isBadRequest)
            .andExpect(jsonPath("$.errorData.description").value("Invalid request."))

        mvc
            .perform(get("/test/entity-not-found-null").contentType(MediaType.APPLICATION_JSON))
            .andExpect(status().isNotFound)
            .andExpect(jsonPath("$.errorData.description").value("Entity not found."))
    }

    @Test
    fun `08 - should handle DuplicatePurchaseException with 409 status code`() {
        mvc
            .perform(get("/test/duplicate-purchase").contentType(MediaType.APPLICATION_JSON))
            .andExpect(status().isConflict)
            .andExpect(jsonPath("$.httpCode").value(409))
            .andExpect(jsonPath("$.httpStatus").value("CONFLICT"))
            .andExpect(jsonPath("$.errorData.description").value("Ya compraste este paquete."))
    }

    @Test
    fun `09 - should handle DataIntegrityViolationException with 409 status code`() {
        mvc
            .perform(get("/test/data-integrity").contentType(MediaType.APPLICATION_JSON))
            .andExpect(status().isConflict)
            .andExpect(jsonPath("$.httpCode").value(409))
            .andExpect(jsonPath("$.httpStatus").value("CONFLICT"))
            .andExpect(jsonPath("$.errorData.description").value("La operación entra en conflicto con los datos existentes."))
    }
}

@RestController
private class TestExceptionController {
    @GetMapping("/test/illegal-argument")
    fun throwIllegalArgumentException(): Unit = throw IllegalArgumentException("Invalid argument message")

    @GetMapping("/test/entity-not-found")
    fun throwEntityNotFoundException(): Unit = throw EntityNotFoundException("Entity not found message")

    @GetMapping("/test/runtime-exception")
    fun throwRuntimeException(): Unit = throw RuntimeException("This message will be replaced by the generic message")

    @GetMapping("/test/authentication")
    fun throwAuthenticationException(): Unit = throw BadCredentialsException("Bad credentials")

    @GetMapping("/test/access-denied")
    fun throwAccessDeniedException(): Unit = throw AccessDeniedException("Only the owning agency can modify this package.")

    @GetMapping("/test/flights-unavailable")
    fun throwFlightsUnavailable(): Unit = throw FlightsServiceUnavailableException("Flights service is unavailable.")

    @GetMapping("/test/breaker-open")
    fun throwCallNotPermitted(): Unit =
        throw CallNotPermittedException.createCallNotPermittedException(CircuitBreaker.ofDefaults("flightsService"))

    @GetMapping("/test/illegal-argument-null")
    fun throwIllegalArgumentWithoutMessage(): Unit = throw IllegalArgumentException(null as String?)

    @GetMapping("/test/entity-not-found-null")
    fun throwEntityNotFoundWithoutMessage(): Unit = throw EntityNotFoundException()

    @GetMapping("/test/duplicate-purchase")
    fun throwDuplicatePurchase(): Unit = throw DuplicatePurchaseException("Ya compraste este paquete.")

    @GetMapping("/test/data-integrity")
    fun throwDataIntegrity(): Unit = throw DataIntegrityViolationException("unique_violation")
}
