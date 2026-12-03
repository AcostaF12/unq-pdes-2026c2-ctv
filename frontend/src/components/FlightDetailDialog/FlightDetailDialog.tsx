import { useEffect, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import type { City } from '../../api/cities'
import { searchPackages, type Flight } from '../../api/packages'
import { flightNumber, formatShortDate, seatsLabel } from '../../lib/format'
import { queryKeys } from '../../query/keys'
import { Button } from '../Button/Button'
import { BuildingIcon, ClockIcon, CloseIcon, PlaneIcon, ShieldCheckIcon } from '../Icons/Icons'
import './FlightDetailDialog.css'

interface Props {
  flight: Flight | null
  cities: City[]
  onClose: () => void
}

function cityLabel(cities: City[], code: string): string {
  return cities.find((city) => city.code === code)?.name ?? code
}

export function FlightDetailDialog({ flight, cities, onClose }: Props) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)

  const matchingPackagesQuery = useQuery({
    queryKey: flight
      ? queryKeys.packages.search({ origin: flight.origin, destination: flight.destination, size: 4 })
      : ['packages', 'flight-dialog', 'idle'],
    queryFn: () =>
      searchPackages({
        origin: flight!.origin,
        destination: flight!.destination,
        size: 4,
      }),
    enabled: flight !== null,
  })

  useEffect(() => {
    if (!flight) return
    previousFocusRef.current = document.activeElement as HTMLElement | null
    dialogRef.current?.focus()
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKeyDown)
      previousFocusRef.current?.focus?.()
    }
  }, [flight, onClose])

  if (!flight) return null

  const originName = cityLabel(cities, flight.origin)
  const destinationName = cityLabel(cities, flight.destination)
  const seats = seatsLabel(flight.availability)
  const occupied = Math.max(0, flight.capacity - flight.availability)
  const ratio = flight.capacity > 0 ? Math.min(1, Math.max(0, flight.availability / flight.capacity)) : 0
  const packagesHref =
    flight.availability > 0
      ? `/trips?origin=${encodeURIComponent(flight.origin)}&destination=${encodeURIComponent(flight.destination)}`
      : `/trips?destination=${encodeURIComponent(flight.destination)}`

  const matchingPackages = matchingPackagesQuery.data?.content ?? []

  return (
    <div
      className="flight-modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        ref={dialogRef}
        className="flight-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="flight-modal-title"
        tabIndex={-1}
      >
        <header className="flight-modal__head">
          <div className="flight-modal__title-wrap">
            <span className="flight-modal__eyebrow">
              {flight.airline} · Vuelo {flightNumber(flight)}
            </span>
            <h2 id="flight-modal-title" className="flight-modal__title">
              {originName} ({flight.origin}) → {destinationName} ({flight.destination})
            </h2>
          </div>
          <button
            type="button"
            className="flight-modal__close"
            aria-label="Cerrar detalle del vuelo"
            onClick={onClose}
          >
            <CloseIcon size={18} />
          </button>
        </header>

        <div className="flight-modal__body">
          <section className="flight-modal__itinerary" aria-label="Itinerario del tramo">
            <div className="flight-modal__leg-point">
              <span className="flight-modal__leg-tag">Salida programada</span>
              <strong className="flight-modal__leg-time">{flight.departureTime.slice(0, 5)} hs</strong>
              <span className="flight-modal__leg-city">
                {originName} ({flight.origin})
              </span>
              <span className="flight-modal__leg-date">{formatShortDate(flight.flightDate)}</span>
            </div>

            <div className="flight-modal__leg-connector" aria-hidden="true">
              <span className="flight-modal__leg-mode">
                <PlaneIcon size={14} /> Directo
              </span>
              <div className="flight-modal__leg-line" />
              <span className="flight-modal__leg-note">Sin escalas</span>
            </div>

            <div className="flight-modal__leg-point flight-modal__leg-point--end">
              <span className="flight-modal__leg-tag">Destino</span>
              <strong className="flight-modal__leg-iata">{flight.destination}</strong>
              <span className="flight-modal__leg-city">{destinationName}</span>
              <span className="flight-modal__leg-date">Confirmación inmediata</span>
            </div>
          </section>

          <section className="flight-modal__specs" aria-label="Condiciones y ocupación">
            <div className="flight-modal__spec">
              <span className="flight-modal__spec-icon" aria-hidden="true">
                <ClockIcon size={16} />
              </span>
              <div>
                <strong>Disponibilidad en cabina</strong>
                <p>
                  {seats.text} · {flight.availability} disponibles de {flight.capacity} plazas ({occupied} reservadas)
                </p>
                <div className="flight-modal__meter" aria-hidden="true">
                  <span
                    className={`flight-modal__meter-fill flight-modal__meter-fill--${seats.tone}`}
                    style={{ width: `${Math.round(ratio * 100)}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="flight-modal__spec">
              <span className="flight-modal__spec-icon" aria-hidden="true">
                <ShieldCheckIcon size={16} />
              </span>
              <div>
                <strong>Modalidad de reserva</strong>
                <p>
                  Los vuelos de Compra Tu Viaje se emiten integrados en paquetes combinados con hotel y precios finales
                  cerrados en USD.
                </p>
              </div>
            </div>
          </section>

          <section className="flight-modal__packages" aria-label="Paquetes compatibles con esta ruta">
            <div className="flight-modal__packages-head">
              <h3>Paquetes disponibles en esta ruta</h3>
              <Link to={packagesHref} viewTransition onClick={onClose}>
                Ver todos →
              </Link>
            </div>

            {matchingPackagesQuery.isPending ? (
              <p className="flight-modal__packages-note">Buscando paquetes disponibles para {originName} → {destinationName}…</p>
            ) : matchingPackages.length > 0 ? (
              <ul className="flight-modal__package-list">
                {matchingPackages.map((pkg) => (
                  <li key={pkg.id}>
                    <Link
                      to={`/trips/${pkg.id}`}
                      viewTransition
                      className="flight-modal__package-item"
                      onClick={onClose}
                    >
                      <div className="flight-modal__package-info">
                        <strong>{pkg.name}</strong>
                        <span>
                          <BuildingIcon size={13} aria-hidden="true" />
                          {pkg.hotel.name} · {pkg.agency.name}
                        </span>
                      </div>
                      <div className="flight-modal__package-price">
                        <strong>USD {pkg.price}</strong>
                        <span>Ver paquete →</span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="flight-modal__packages-note">
                No encontramos paquetes exactos desde {originName} hacia {destinationName}, pero podés explorar otras
                combinaciones hacia {destinationName}.
              </p>
            )}
          </section>
        </div>

        <footer className="flight-modal__foot">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cerrar
          </Button>
          <Link className="flight-modal__cta" to={packagesHref} viewTransition onClick={onClose}>
            {flight.availability > 0 ? 'Buscar paquetes con este vuelo →' : 'Explorar destino →'}
          </Link>
        </footer>
      </div>
    </div>
  )
}
