package unq.pdes.backend.tests.unit.metrics

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import unq.pdes.backend.metrics.OperationRecord
import unq.pdes.backend.metrics.OperationTrail
import java.time.Instant

class OperationTrailTest {
    private val trail = OperationTrail()

    @Test
    fun `01 - a new trail is empty`() {
        assertTrue(trail.recent().isEmpty())
    }

    @Test
    fun `02 - the newest operation comes first`() {
        trail.add(record(1))
        trail.add(record(2))

        assertEquals(listOf(2L, 1L), trail.recent().map { it.purchaseId })
    }

    @Test
    fun `03 - only the last operations are kept`() {
        repeat(OperationTrail.CAPACITY + 5) { trail.add(record(it.toLong())) }

        val recent = trail.recent()

        assertEquals(OperationTrail.CAPACITY, recent.size)
        assertEquals(OperationTrail.CAPACITY + 4L, recent.first().purchaseId)
        assertEquals(5L, recent.last().purchaseId)
    }

    private fun record(purchaseId: Long): OperationRecord =
        OperationRecord(
            at = Instant.parse("2026-12-02T12:00:00Z"),
            flow = "purchase",
            outcome = "completed",
            packageId = 1,
            packageName = "París Romántico",
            purchaseId = purchaseId,
            totalMillis = 120,
            steps = mapOf("read" to 2L, "seats" to 100L, "ticket" to 18L),
            traceId = "abc",
        )
}
