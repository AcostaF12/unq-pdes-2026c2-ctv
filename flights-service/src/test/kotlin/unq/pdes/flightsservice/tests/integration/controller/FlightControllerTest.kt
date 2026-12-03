package unq.pdes.flightsservice.tests.integration.controller

import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import org.springframework.web.context.WebApplicationContext
import tools.jackson.databind.ObjectMapper
import unq.pdes.flightsservice.controller.dtos.requests.FlightRequestDto
import unq.pdes.flightsservice.helpers.factory.PersistentObjectsFactory
import unq.pdes.flightsservice.helpers.service.DataServiceH2
import java.time.LocalDate
import java.time.LocalTime

@SpringBootTest
class FlightControllerTest {
    @Autowired
    private lateinit var webApplicationContext: WebApplicationContext

    @Autowired
    private lateinit var objectMapper: ObjectMapper

    @Autowired
    private lateinit var factory: PersistentObjectsFactory

    @Autowired
    private lateinit var dataServiceH2: DataServiceH2

    private lateinit var mvc: MockMvc

    @BeforeEach
    fun setUp() {
        mvc = MockMvcBuilders.webAppContextSetup(webApplicationContext).build()
    }

    @AfterEach
    fun tearDown() {
        dataServiceH2.deleteAll()
    }

    private fun anyRequest(): FlightRequestDto =
        FlightRequestDto(
            airline = "Aerolineas Argentinas",
            flightDate = LocalDate.of(2026, 12, 1),
            departureTime = LocalTime.of(8, 0),
            origin = "BUE",
            destination = "PAR",
            capacity = 180,
            availability = 180,
        )

    @Test
    fun `01 - POST vuelos should create the flight and return 201`() {
        mvc
            .perform(
                post("/flights")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(objectMapper.writeValueAsString(anyRequest())),
            ).andExpect(status().isCreated)
            .andExpect(jsonPath("$.id").isNotEmpty)
            .andExpect(jsonPath("$.origin").value("BUE"))
            .andExpect(jsonPath("$.destination").value("PAR"))
            .andExpect(jsonPath("$.availability").value(180))
    }

    @Test
    fun `02 - POST vuelos with blank airline should return 400`() {
        val request = anyRequest().copy(airline = "  ")

        mvc
            .perform(
                post("/flights")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(objectMapper.writeValueAsString(request)),
            ).andExpect(status().isBadRequest)
            .andExpect(jsonPath("$.httpCode").value(400))
            .andExpect(jsonPath("$.errorData.description").value("The flight must have an airline."))
    }

    @Test
    fun `03 - POST vuelos with same origin and destination should return 400`() {
        val request = anyRequest().copy(origin = "BUE", destination = "BUE")

        mvc
            .perform(
                post("/flights")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(objectMapper.writeValueAsString(request)),
            ).andExpect(status().isBadRequest)
            .andExpect(jsonPath("$.errorData.description").value("Origin and destination must be different."))
    }

    @Test
    fun `04 - GET vuelos should return only flights with availability`() {
        factory.flightWithAvailability(0)
        factory.flightWithAvailability(30)

        mvc
            .perform(get("/flights"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].availability").value(30))
    }

    @Test
    fun `05 - GET vuelos should filter by destination`() {
        factory.flightFrom("BUE", "PAR")
        factory.flightFrom("BUE", "LON")

        mvc
            .perform(get("/flights").param("destination", "LON"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].destination").value("LON"))
    }

    @Test
    fun `06 - GET vuelos should filter by date`() {
        factory.flightOn(LocalDate.of(2026, 12, 25))
        factory.flightOn(LocalDate.of(2026, 12, 1))

        mvc
            .perform(get("/flights").param("date", "2026-12-25"))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].flightDate").value("2026-12-25"))
    }

    @Test
    fun `07 - GET vuelo by id should return the flight`() {
        val flight = factory.anyFlight()

        mvc
            .perform(get("/flights/{id}", flight.id))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.id").value(flight.id))
            .andExpect(jsonPath("$.origin").value("BUE"))
    }

    @Test
    fun `08 - GET vuelo by id should return 404 when not found`() {
        mvc
            .perform(get("/flights/{id}", 999))
            .andExpect(status().isNotFound)
            .andExpect(jsonPath("$.errorData.description").value("There is no Flight with id: 999."))
    }

    @Test
    fun `09 - POST sales should create a sale and decrement availability`() {
        val flight = factory.flightWithAvailability(5)
        val body = """{"passengerName":"Bruno Buyer"}"""

        mvc
            .perform(
                post("/flights/{id}/sales", flight.id)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(body),
            ).andExpect(status().isCreated)
            .andExpect(jsonPath("$.id").isNotEmpty)
            .andExpect(jsonPath("$.passengerName").value("Bruno Buyer"))
            .andExpect(jsonPath("$.flightId").value(flight.id))

        mvc
            .perform(get("/flights/{id}", flight.id))
            .andExpect(jsonPath("$.availability").value(4))
    }

    @Test
    fun `10 - POST sales without availability should return 400`() {
        val flight = factory.flightWithAvailability(0)
        val body = """{"passengerName":"Bruno Buyer"}"""

        mvc
            .perform(
                post("/flights/{id}/sales", flight.id)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(body),
            ).andExpect(status().isBadRequest)
            .andExpect(jsonPath("$.errorData.description").value("The flight has no availability."))
    }

    @Test
    fun `GET vuelos filters available flights by route and date`() {
        val flight = factory.anyFlight()
        factory.flightWithAvailability(0)
        factory.flightFrom("BUE", "LON")
        mvc
            .perform(
                get("/vuelos")
                    .param("origin", flight.origin)
                    .param("destination", flight.destination)
                    .param("date", flight.flightDate.toString()),
            ).andExpect(status().isOk)
            .andExpect(jsonPath("$.length()").value(1))
            .andExpect(jsonPath("$[0].id").value(flight.id))
    }

    @Test
    fun `POST venta records passenger and decrements availability`() {
        val flight = factory.flightWithAvailability(1)
        mvc
            .perform(
                post("/venta")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""{"flightId":${flight.id},"passengerName":"Bruno Buyer"}"""),
            ).andExpect(status().isCreated)
            .andExpect(jsonPath("$.flightId").value(flight.id))
            .andExpect(jsonPath("$.passengerName").value("Bruno Buyer"))
        mvc
            .perform(get("/flights/{id}", flight.id))
            .andExpect(jsonPath("$.availability").value(0))
        mvc
            .perform(get("/vuelos"))
            .andExpect(jsonPath("$.length()").value(0))
        mvc
            .perform(
                post("/venta")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""{"flightId":${flight.id},"passengerName":"Another Buyer"}"""),
            ).andExpect(status().isBadRequest)
    }

    @Test
    fun `POST venta rejects invalid data and missing flights`() {
        for (body in listOf(
            """{"flightId":0,"passengerName":"Buyer"}""",
            """{"flightId":1,"passengerName":" "}""",
            """{"passengerName":"Buyer"}""",
            """{"flightId":1}""",
        )) {
            mvc
                .perform(post("/venta").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest)
        }
        mvc
            .perform(
                post("/venta")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""{"flightId":999999,"passengerName":"Buyer"}"""),
            ).andExpect(status().isNotFound)
    }

    @Test
    fun `GET vuelos with a malformed date should return 400`() {
        mvc
            .perform(get("/vuelos").param("date", "hoy"))
            .andExpect(status().isBadRequest)
            .andExpect(jsonPath("$.httpCode").value(400))
            .andExpect(jsonPath("$.httpStatus").value("BAD_REQUEST"))
            .andExpect(jsonPath("$.errorData.description").value("Invalid value for parameter 'date'."))
    }

    @Test
    fun `GET vuelo by a non numeric id should return 400`() {
        mvc
            .perform(get("/flights/abc"))
            .andExpect(status().isBadRequest)
            .andExpect(jsonPath("$.httpCode").value(400))
            .andExpect(jsonPath("$.httpStatus").value("BAD_REQUEST"))
            .andExpect(jsonPath("$.errorData.description").value("Invalid value for parameter 'id'."))
    }

    @Test
    fun `POST vuelos with missing fields should return 400`() {
        mvc
            .perform(
                post("/flights")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""{"airline":"Aerolineas Argentinas"}"""),
            ).andExpect(status().isBadRequest)
            .andExpect(jsonPath("$.httpCode").value(400))
            .andExpect(jsonPath("$.httpStatus").value("BAD_REQUEST"))
            .andExpect(jsonPath("$.errorData.description").value("The request body is malformed or incomplete."))
    }

    @Test
    fun `POST vuelos with malformed JSON should return 400`() {
        mvc
            .perform(
                post("/flights")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""{"airline":"""),
            ).andExpect(status().isBadRequest)
            .andExpect(jsonPath("$.httpCode").value(400))
            .andExpect(jsonPath("$.httpStatus").value("BAD_REQUEST"))
            .andExpect(jsonPath("$.errorData.description").value("The request body is malformed or incomplete."))
    }

    @Test
    fun `POST venta with malformed JSON should return 400`() {
        mvc
            .perform(
                post("/venta")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""{"flightId":1,"""),
            ).andExpect(status().isBadRequest)
            .andExpect(jsonPath("$.httpCode").value(400))
            .andExpect(jsonPath("$.httpStatus").value("BAD_REQUEST"))
            .andExpect(jsonPath("$.errorData.description").value("The request body is malformed or incomplete."))
    }

    @Test
    fun `unsupported method should still return 405`() {
        mvc
            .perform(delete("/vuelos"))
            .andExpect(status().isMethodNotAllowed)
    }

    @Test
    fun `POST batch sales creates both sales atomically and release-by-keys restores them`() {
        val outbound = factory.flightWithAvailability(1)
        val inbound = factory.flightWithAvailability(1)
        val soldOut = factory.flightWithAvailability(0)

        mvc
            .perform(
                post("/flights/sales/batch")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        """{"items":[
                            {"flightId":${outbound.id},"passengerName":"Bruno Buyer","reservationKey":"k-fail-1"},
                            {"flightId":${soldOut.id},"passengerName":"Bruno Buyer","reservationKey":"k-fail-2"}
                        ]}""",
                    ),
            ).andExpect(status().isBadRequest)
        mvc.perform(get("/flights/{id}", outbound.id)).andExpect(jsonPath("$.availability").value(1))

        mvc
            .perform(
                post("/flights/sales/batch")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        """{"items":[
                            {"flightId":${outbound.id},"passengerName":"Bruno Buyer","reservationKey":"k-ok-1"},
                            {"flightId":${inbound.id},"passengerName":"Bruno Buyer","reservationKey":"k-ok-2"}
                        ]}""",
                    ),
            ).andExpect(status().isCreated)
            .andExpect(jsonPath("$.sales.length()").value(2))
        mvc.perform(get("/flights/{id}", outbound.id)).andExpect(jsonPath("$.availability").value(0))
        mvc.perform(get("/flights/{id}", inbound.id)).andExpect(jsonPath("$.availability").value(0))

        mvc
            .perform(
                post("/flights/sales/release-by-keys")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""{"reservationKeys":["k-ok-1","k-ok-2"]}"""),
            ).andExpect(status().isNoContent)
        mvc.perform(get("/flights/{id}", outbound.id)).andExpect(jsonPath("$.availability").value(1))
        mvc.perform(get("/flights/{id}", inbound.id)).andExpect(jsonPath("$.availability").value(1))
    }

    @Test
    fun `DELETE sale restores seat availability`() {
        val flight = factory.flightWithAvailability(1)
        val created =
            mvc
                .perform(
                    post("/flights/{id}/sales", flight.id)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""{"passengerName":"Bruno Buyer"}"""),
                ).andExpect(status().isCreated)
                .andReturn()
                .response
                .contentAsString
        val saleId = Regex(""""id":(\d+)""").find(created)!!.groupValues[1].toLong()

        mvc.perform(delete("/flights/sales/{id}", saleId)).andExpect(status().isNoContent)
        mvc.perform(get("/flights/{id}", flight.id)).andExpect(jsonPath("$.availability").value(1))
    }
}
