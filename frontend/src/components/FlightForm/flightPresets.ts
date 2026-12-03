import type { Flight } from '../../api/packages'
import type { FlightFormValues } from '../../pages/Admin/flight.schema'

export const EMPTY_FLIGHT: FlightFormValues = {
  airline: '', origin: '', destination: '', flightDate: '', departureTime: '', capacity: '', availability: '',
}

export function returnFlightValues(flight: Flight): FlightFormValues {
  return {
    airline: flight.airline,
    origin: flight.destination,
    destination: flight.origin,
    flightDate: '',
    departureTime: flight.departureTime.slice(0, 5),
    capacity: String(flight.capacity),
    availability: String(flight.capacity),
  }
}

