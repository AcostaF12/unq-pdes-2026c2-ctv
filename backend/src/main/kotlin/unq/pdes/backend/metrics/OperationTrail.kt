package unq.pdes.backend.metrics

import org.springframework.stereotype.Component
import java.time.Instant

/** One finished purchase or cancellation, with the trace that followed it across both services. */
data class OperationRecord(
    val at: Instant,
    val flow: String,
    val outcome: String,
    val packageId: Long?,
    val packageName: String?,
    val purchaseId: Long?,
    val totalMillis: Long,
    val steps: Map<String, Long>,
    val traceId: String?,
)

/**
 * The last operations of this process, newest first. It lives in memory: it is a quick way from
 * the admin screen to a trace or to its logs, not an audit log. The history is the purchases table.
 */
@Component
class OperationTrail {
    private val records = ArrayDeque<OperationRecord>()

    @Synchronized
    fun add(record: OperationRecord) {
        records.addFirst(record)
        while (records.size > CAPACITY) {
            records.removeLast()
        }
    }

    @Synchronized
    fun recent(): List<OperationRecord> = records.toList()

    companion object {
        const val CAPACITY = 20
    }
}
