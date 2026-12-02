package unq.pdes.backend.tests.integration.controller

import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.http.MediaType
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user
import org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status
import org.springframework.test.web.servlet.setup.DefaultMockMvcBuilder
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import org.springframework.web.context.WebApplicationContext
import unq.pdes.backend.helpers.factory.PersistentObjectsFactory
import unq.pdes.backend.helpers.service.DataServiceH2
import unq.pdes.backend.model.AuditEvent
import unq.pdes.backend.persistence.jpa.AgencyRepository
import unq.pdes.backend.persistence.jpa.AuditRepository
import unq.pdes.backend.service.AuditService
import java.time.Instant
import java.util.UUID

@SpringBootTest
class AdminAuditControllerTest {
    @Autowired private lateinit var context: WebApplicationContext

    @Autowired private lateinit var factory: PersistentObjectsFactory

    @Autowired private lateinit var cleanup: DataServiceH2

    @Autowired private lateinit var agencies: AgencyRepository

    @Autowired private lateinit var audit: AuditRepository

    @Autowired private lateinit var service: AuditService
    private lateinit var mvc: MockMvc

    @BeforeEach fun setup() {
        mvc = MockMvcBuilders.webAppContextSetup(context).apply<DefaultMockMvcBuilder>(springSecurity()).build()
        factory.adminNamed("admin")
    }

    @AfterEach fun teardown() = cleanup.deleteAll()

    @Test
    fun `resource history remains after archive and physical deletion`() {
        val offer = factory.packageNamed("Audited offer")
        mvc
            .perform(
                put("/packages/${offer.id}/status")
                    .with(user("admin").roles("ADMIN"))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("""{"active":false}"""),
            ).andExpect(status().isOk)
        assertEquals("archive", audit.findAll().single().action)
        mvc
            .perform(delete("/packages/${offer.id}").with(user("admin").roles("ADMIN")))
            .andExpect(status().isNoContent)
        mvc
            .perform(
                get("/admin/audit")
                    .with(user("admin").roles("ADMIN"))
                    .param("resource", "packages")
                    .param("entityId", offer.id.toString()),
            ).andExpect(status().isOk)
            .andExpect(jsonPath("$.totalElements").value(2))
            .andExpect(jsonPath("$.content[0].action").value("delete"))
    }

    @Test
    fun `a rolled back agency creation leaves rejected evidence but no agency`() {
        mvc
            .perform(
                post("/agencies")
                    .with(user("admin").roles("ADMIN"))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        """{"name":"Rolled back","username":"admin","password":"secret-value",
                            "firstName":"Ana","lastName":"Perez"}""",
                    ),
            ).andExpect(status().is4xxClientError)
        assertTrue(agencies.findAll().none { it.name == "Rolled back" })
        assertEquals("REJECTED", audit.findAll().single().outcome)
        assertFalse(
            audit
                .findAll()
                .single()
                .details
                .orEmpty()
                .contains("secret-value"),
        )
    }

    @Test
    fun `a confirmed mutation persists actor target and request correlation without credentials`() {
        val response =
            mvc
                .perform(
                    post("/agencies")
                        .with(user("admin").roles("ADMIN"))
                        .header("X-Request-Id", "untrusted")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(
                            """{"name":"Audit Agency","username":"seller","password":"secret-not-in-audit",
                            "firstName":"Ana","lastName":"Perez"}""",
                        ),
                ).andExpect(status().isCreated)
                .andReturn()
                .response
        val event = audit.findAll().single()
        assertEquals("admin", event.actor)
        assertEquals("ADMIN", event.role)
        assertEquals("agencies", event.resource)
        assertEquals("SUCCESS", event.outcome)
        assertEquals("Audit Agency", event.targetName)
        assertNotNull(event.entityId)
        assertEquals(response.getHeader("X-Request-Id"), event.requestId)
        assertNotEquals("untrusted", event.requestId)
        assertFalse(event.details.orEmpty().contains("secret-not-in-audit"))
        mvc
            .perform(get("/admin/audit").with(user("admin").roles("ADMIN")))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.totalElements").value(1))
            .andExpect(jsonPath("$.summary.succeeded").value(1))
            .andExpect(jsonPath("$.content[0].actor").value("admin"))
        assertEquals(1, audit.count())
    }

    @Test
    fun `denied writes and rejected requests are recorded and readers need admin access`() {
        mvc
            .perform(post("/flights").with(user("buyer").roles("BUYER")))
            .andExpect(status().isForbidden)
        mvc
            .perform(
                post("/packages")
                    .with(user("admin").roles("ADMIN"))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{}"),
            ).andExpect(status().isBadRequest)
        val records = audit.findAll()
        assertEquals(setOf("DENIED", "REJECTED"), records.map { it.outcome }.toSet())
        assertEquals("buyer", records.single { it.outcome == "DENIED" }.actor)
        assertTrue(records.single { it.outcome == "REJECTED" }.details!!.isNotBlank())
        mvc.perform(get("/admin/audit").with(user("buyer").roles("BUYER"))).andExpect(status().isForbidden)
        mvc
            .perform(get("/admin/audit").with(user("admin").roles("ADMIN")))
            .andExpect(status().isOk)
            .andExpect(jsonPath("$.summary.denied").value(1))
            .andExpect(jsonPath("$.summary.rejected").value(1))
        assertEquals(2, audit.count())
    }

    @Test
    fun `summary covers all matching rows and pagination is stable for equal timestamps`() {
        repeat(25) { index -> record(if (index % 2 == 0) "SUCCESS" else "ERROR") }
        record("DENIED", actor = "other")
        mvc
            .perform(
                get("/admin/audit")
                    .with(user("admin").roles("ADMIN"))
                    .param("actor", "admin")
                    .param("resource", "packages")
                    .param("size", "2")
                    .param("from", "2026-12-01T00:00:00Z")
                    .param("to", "2026-12-03T00:00:00Z"),
            ).andExpect(status().isOk)
            .andExpect(jsonPath("$.content.length()").value(2))
            .andExpect(jsonPath("$.totalElements").value(25))
            .andExpect(jsonPath("$.summary.total").value(25))
            .andExpect(jsonPath("$.summary.succeeded").value(13))
            .andExpect(jsonPath("$.summary.errors").value(12))
            .andExpect(jsonPath("$.summary.averageMillis").value(10.0))
            .andExpect(jsonPath("$.insights.resources[0].key").value("packages"))
            .andExpect(jsonPath("$.insights.resources[0].total").value(25))
            .andExpect(jsonPath("$.insights.actors[0].errors").value(12))
        val matching = audit.findAll().filter { it.actor == "admin" }.maxOf { it.id!! }
        mvc
            .perform(get("/admin/audit").with(user("admin").roles("ADMIN")).param("actor", "admin").param("size", "1"))
            .andExpect(jsonPath("$.content[0].id").value(matching))
    }

    @Test
    fun `filters match exact correlation and reject invalid periods or oversized pages`() {
        record("SUCCESS")
        val event = audit.findAll().single()
        mvc
            .perform(
                get("/admin/audit")
                    .with(user("admin").roles("ADMIN"))
                    .param("correlation", event.requestId)
                    .param("entityId", "7"),
            ).andExpect(status().isOk)
            .andExpect(jsonPath("$.totalElements").value(1))
        mvc
            .perform(
                get("/admin/audit")
                    .with(user("admin").roles("ADMIN"))
                    .param("from", "2026-12-03T00:00:00Z")
                    .param("to", "2026-12-01T00:00:00Z"),
            ).andExpect(status().isBadRequest)
        mvc
            .perform(get("/admin/audit").with(user("admin").roles("ADMIN")).param("size", "101"))
            .andExpect(status().isBadRequest)
        mvc
            .perform(get("/admin/audit").with(user("admin").roles("ADMIN")).param("outcome", "unknown"))
            .andExpect(status().isBadRequest)
    }

    private fun record(
        outcome: String,
        actor: String = "admin",
    ) = service.record(
        AuditEvent(
            occurredAt = Instant.parse("2026-12-02T12:00:00Z"),
            actor = actor,
            role = "ADMIN",
            resource = "packages",
            action = "update",
            entityId = 7L,
            method = "PUT",
            route = "/packages/{id}",
            status = if (outcome == "SUCCESS") 200 else 500,
            outcome = outcome,
            durationMillis = 10L,
            requestId = UUID.randomUUID().toString(),
        ),
    )
}
