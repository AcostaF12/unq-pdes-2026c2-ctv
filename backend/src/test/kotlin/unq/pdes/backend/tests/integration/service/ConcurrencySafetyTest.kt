package unq.pdes.backend.tests.integration.service

import io.micrometer.core.instrument.MeterRegistry
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.mockito.Mockito
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.test.context.bean.override.mockito.MockitoBean
import unq.pdes.backend.external.flights.ExternalBatchSaleItemDto
import unq.pdes.backend.external.flights.ExternalFlightSaleDto
import unq.pdes.backend.external.flights.FlightsClient
import unq.pdes.backend.helpers.factory.PersistentObjectsFactory
import unq.pdes.backend.helpers.service.DataServiceH2
import unq.pdes.backend.metrics.DomainMetrics
import unq.pdes.backend.model.user.Role
import unq.pdes.backend.persistence.jpa.AgencyRepository
import unq.pdes.backend.persistence.jpa.FavoriteRepository
import unq.pdes.backend.persistence.jpa.ReviewRepository
import unq.pdes.backend.service.AgencyService
import unq.pdes.backend.service.FavoriteService
import unq.pdes.backend.service.PurchaseService
import unq.pdes.backend.service.ReviewService
import unq.pdes.backend.service.UserAdministrationService
import unq.pdes.backend.service.UserService
import java.util.concurrent.Callable
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

@SpringBootTest
class ConcurrencySafetyTest {
    @Autowired private lateinit var factory: PersistentObjectsFactory

    @Autowired private lateinit var dataServiceH2: DataServiceH2

    @Autowired private lateinit var agencyService: AgencyService

    @Autowired private lateinit var agencyRepository: AgencyRepository

    @Autowired private lateinit var userService: UserService

    @Autowired private lateinit var userAdministrationService: UserAdministrationService

    @Autowired private lateinit var purchaseService: PurchaseService

    @Autowired private lateinit var reviewService: ReviewService

    @Autowired private lateinit var reviewRepository: ReviewRepository

    @Autowired private lateinit var favoriteService: FavoriteService

    @Autowired private lateinit var favoriteRepository: FavoriteRepository

    @Autowired private lateinit var meterRegistry: MeterRegistry

    @MockitoBean private lateinit var flightsClient: FlightsClient

    @BeforeEach
    fun setUp() {
        Mockito
            .`when`(flightsClient.sellBatch(Mockito.anyList()))
            .thenAnswer { invocation ->
                val items = invocation.getArgument<List<ExternalBatchSaleItemDto>>(0)
                items.mapIndexed { index, item ->
                    ExternalFlightSaleDto(10L + index, item.flightId, item.passengerName)
                }
            }
    }

    @AfterEach
    fun tearDown() = dataServiceH2.deleteAll()

    @Test
    fun `01 - concurrent agency creations with same normalized name allow only one`() {
        val results =
            runConcurrently(
                { runCatching { agencyService.create("Despegar", "u1", "pass1234", "A", "One") }.isSuccess },
                { runCatching { agencyService.create(" despegar ", "u2", "pass1234", "B", "Two") }.isSuccess },
            )

        assertEquals(1, results.count { it })
        assertEquals(1, agencyRepository.count())
    }

    @Test
    fun `02 - concurrent admin disable and user profile update never lose the admin change`() {
        factory.adminNamed("admin")
        val buyer = factory.buyerNamed("buyer")

        val results =
            runConcurrently(
                {
                    userAdministrationService.update("admin", buyer.id!!, "Bruno", "Buyer", Role.BUYER, false, null)
                    true
                },
                {
                    userService.updateProfile("buyer", "Nuevo", "Nombre")
                    true
                },
            )

        assertTrue(results.all { it })
        val finalUser = userService.findByUsername("buyer")
        assertFalse(finalUser.enabled)
    }

    @Test
    fun `03 - concurrent duplicate reviews persist one row and count one metric`() {
        val buyer = factory.buyerNamed("buyer")
        val travelPackage = factory.packageNamed("París Romántico")
        purchaseService.purchase(buyer.username, travelPackage.id!!)
        val reviewsBefore = meterRegistry.get(DomainMetrics.REVIEW_SCORE).summary().count()

        val results =
            runConcurrently(
                { runCatching { reviewService.create(buyer.username, travelPackage.id!!, 9, "Excelente") }.isSuccess },
                { runCatching { reviewService.create(buyer.username, travelPackage.id!!, 9, "Excelente") }.isSuccess },
            )

        assertEquals(1, results.count { it })
        assertEquals(1, reviewRepository.count())
        assertEquals(reviewsBefore + 1, meterRegistry.get(DomainMetrics.REVIEW_SCORE).summary().count())
    }

    @Test
    fun `04 - concurrent duplicate favorites persist one row and count one metric`() {
        val buyer = factory.buyerNamed("buyer")
        val travelPackage = factory.packageNamed("París Romántico")
        val addedBefore =
            meterRegistry
                .get(DomainMetrics.FAVORITES)
                .tag(DomainMetrics.ACTION, "added")
                .counter()
                .count()

        val results =
            runConcurrently(
                { runCatching { favoriteService.add(buyer.username, travelPackage.id!!) }.isSuccess },
                { runCatching { favoriteService.add(buyer.username, travelPackage.id!!) }.isSuccess },
            )

        assertEquals(1, results.count { it })
        assertEquals(1, favoriteRepository.count())
        assertEquals(
            addedBefore + 1,
            meterRegistry
                .get(DomainMetrics.FAVORITES)
                .tag(DomainMetrics.ACTION, "added")
                .counter()
                .count(),
        )
    }

    private fun <T> runConcurrently(vararg tasks: () -> T): List<T> {
        val pool = Executors.newFixedThreadPool(tasks.size)
        val ready = CountDownLatch(tasks.size)
        val start = CountDownLatch(1)
        try {
            val futures =
                tasks.map { task ->
                    pool.submit(
                        Callable {
                            ready.countDown()
                            check(start.await(5, TimeUnit.SECONDS))
                            task()
                        },
                    )
                }
            assertTrue(ready.await(5, TimeUnit.SECONDS))
            start.countDown()
            return futures.map { it.get(10, TimeUnit.SECONDS) }
        } finally {
            pool.shutdownNow()
        }
    }
}
