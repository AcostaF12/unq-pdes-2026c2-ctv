package unq.pdes.backend.metrics

import io.github.resilience4j.circuitbreaker.CallNotPermittedException
import jakarta.persistence.EntityNotFoundException
import org.springframework.security.access.AccessDeniedException
import unq.pdes.backend.exception.DuplicatePurchaseException
import unq.pdes.backend.external.flights.FlightsServiceUnavailableException

/** A domain operation that is measured step by step. */
enum class Flow(
    val label: String,
    val counter: String,
    val timer: String,
) {
    PURCHASE("purchase", "ctv.purchases", "ctv.purchase.step"),
    CANCELLATION("cancellation", "ctv.cancellations", "ctv.cancellation.step"),
}

enum class FlowOutcome(
    val tag: String,
) {
    COMPLETED("completed"),
    REJECTED("rejected"),
    NO_SEATS("no_seats"),
    PACKAGE_CHANGED("package_changed"),
    ALREADY_CANCELLED("already_cancelled"),
    DEPARTED("departed"),
    FORBIDDEN("forbidden"),
    NOT_FOUND("not_found"),
    FLIGHTS_UNAVAILABLE("flights_unavailable"),
    ERROR("error"),
}

/**
 * The steps of each flow. [rejection] is what a business rule broken in that step means:
 * the same IllegalArgumentException is "no seats" while selling and "package changed" while saving.
 */
enum class FlowStep(
    val flow: Flow,
    val tag: String,
    val rejection: FlowOutcome,
) {
    PURCHASE_READ(Flow.PURCHASE, "read", FlowOutcome.REJECTED),
    PURCHASE_SEATS(Flow.PURCHASE, "seats", FlowOutcome.NO_SEATS),
    PURCHASE_TICKET(Flow.PURCHASE, "ticket", FlowOutcome.PACKAGE_CHANGED),
    CANCEL_CHECK(Flow.CANCELLATION, "check", FlowOutcome.ALREADY_CANCELLED),
    CANCEL_FLIGHT(Flow.CANCELLATION, "flight", FlowOutcome.DEPARTED),
    CANCEL_RELEASE(Flow.CANCELLATION, "release", FlowOutcome.ERROR),
    CANCEL_MARK(Flow.CANCELLATION, "mark", FlowOutcome.ALREADY_CANCELLED),
    ;

    fun outcomeOf(error: Throwable): FlowOutcome =
        when (error) {
            is AccessDeniedException -> FlowOutcome.FORBIDDEN
            is EntityNotFoundException -> FlowOutcome.NOT_FOUND
            is DuplicatePurchaseException -> FlowOutcome.REJECTED
            is FlightsServiceUnavailableException, is CallNotPermittedException -> FlowOutcome.FLIGHTS_UNAVAILABLE
            is IllegalArgumentException -> rejection
            else -> FlowOutcome.ERROR
        }
}

/** Outcomes each flow can end with, so every series exists from the first scrape. */
internal val Flow.outcomes: List<FlowOutcome>
    get() =
        when (this) {
            Flow.PURCHASE ->
                listOf(
                    FlowOutcome.COMPLETED,
                    FlowOutcome.REJECTED,
                    FlowOutcome.NO_SEATS,
                    FlowOutcome.PACKAGE_CHANGED,
                    FlowOutcome.FLIGHTS_UNAVAILABLE,
                    FlowOutcome.ERROR,
                )
            Flow.CANCELLATION ->
                listOf(
                    FlowOutcome.COMPLETED,
                    FlowOutcome.ALREADY_CANCELLED,
                    FlowOutcome.DEPARTED,
                    FlowOutcome.FLIGHTS_UNAVAILABLE,
                    FlowOutcome.ERROR,
                )
        }
