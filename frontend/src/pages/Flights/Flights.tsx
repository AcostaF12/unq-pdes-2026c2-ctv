import { useMemo, useState, type CSSProperties, type FormEvent } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { listCities, type City } from '../../api/cities'
import { getApiErrorMessage } from '../../api/errors'
import { listFlights, type FlightSearchParams } from '../../api/flights'
import type { Flight } from '../../api/packages'
import { useAuth } from '../../auth/AuthContext'
import { Button } from '../../components/Button/Button'
import { DateCalendarPopover } from '../../components/DateCalendarPopover/DateCalendarPopover'
import { EmptyState } from '../../components/EmptyState/EmptyState'
import { FlightDetailDialog } from '../../components/FlightDetailDialog/FlightDetailDialog'
import { HeroScene } from '../../components/HeroScene/HeroScene'
import { CloseIcon, InfoIcon, PlaneIcon, SearchIcon, SwapIcon } from '../../components/Icons/Icons'
import { Input } from '../../components/Input/Input'
import { ListSkeleton } from '../../components/ListSkeleton/ListSkeleton'
import { Select } from '../../components/Select/Select'
import { ServiceTabs } from '../../components/ServiceTabs/ServiceTabs'
import { flightNumber, formatShortDate, seatsLabel } from '../../lib/format'
import { resetCardSpotlight, updateCardSpotlight } from '../../lib/spotlight'
import { queryKeys } from '../../query/keys'
import { ADMIN_FLIGHTS_PATH } from '../../router/paths'
import '../Packages/packages.css'
import './Flights.css'

type AvailabilityFilter = 'all' | 'available' | 'low'
type TimeBandFilter = 'all' | 'morning' | 'afternoon' | 'night'
type FlightSort = 'date-asc' | 'seats-desc' | 'airline-asc'

interface FlightFiltersState {
  origin: string
  destination: string
  date: string
  airline: string
}

const EMPTY_FILTERS: FlightFiltersState = {
  origin: '',
  destination: '',
  date: '',
  airline: '',
}

const SORT_OPTIONS: { value: FlightSort; label: string }[] = [
  { value: 'date-asc', label: 'Más próximos primero' },
  { value: 'seats-desc', label: 'Mayor disponibilidad' },
  { value: 'airline-asc', label: 'Aerolínea (A-Z)' },
]

const AVAILABILITY_PILLS: { value: AvailabilityFilter; label: string }[] = [
  { value: 'all', label: 'Todos los vuelos' },
  { value: 'available', label: 'Con asientos disponibles' },
  { value: 'low', label: 'Últimos lugares' },
]

const TIME_BAND_PILLS: { value: TimeBandFilter; label: string }[] = [
  { value: 'all', label: 'Cualquier horario' },
  { value: 'morning', label: 'Mañana (06–12h)' },
  { value: 'afternoon', label: 'Tarde (12–19h)' },
  { value: 'night', label: 'Noche (19–06h)' },
]

function cityName(cities: City[], code: string): string {
  return cities.find((city) => city.code === code)?.name ?? code
}

function formatTime(time: string): string {
  return time.slice(0, 5)
}

function matchesTimeBand(time: string, band: TimeBandFilter): boolean {
  if (band === 'all') return true
  const hour = Number.parseInt(time.slice(0, 2), 10)
  if (Number.isNaN(hour)) return true
  if (band === 'morning') return hour >= 6 && hour < 12
  if (band === 'afternoon') return hour >= 12 && hour < 19
  return hour >= 19 || hour < 6
}

function sortFlights(flights: Flight[], sort: FlightSort): Flight[] {
  const copy = [...flights]
  switch (sort) {
    case 'seats-desc':
      return copy.sort((a, b) => b.availability - a.availability || a.flightDate.localeCompare(b.flightDate))
    case 'airline-asc':
      return copy.sort((a, b) => a.airline.localeCompare(b.airline, 'es') || a.flightDate.localeCompare(b.flightDate))
    default:
      return copy.sort((a, b) => `${a.flightDate} ${a.departureTime}`.localeCompare(`${b.flightDate} ${b.departureTime}`))
  }
}

function FlightOfferCard({
  flight,
  cities,
  index,
  highlightTag,
  onInspect,
}: {
  flight: Flight
  cities: City[]
  index: number
  highlightTag: string | null
  onInspect: (flight: Flight) => void
}) {
  const seats = seatsLabel(flight.availability)
  const ratio = flight.capacity > 0 ? Math.min(1, Math.max(0, flight.availability / flight.capacity)) : 0
  const originName = cityName(cities, flight.origin)
  const destinationName = cityName(cities, flight.destination)
  const packagesHref =
    flight.availability > 0
      ? `/trips?origin=${encodeURIComponent(flight.origin)}&destination=${encodeURIComponent(flight.destination)}`
      : `/trips?destination=${encodeURIComponent(flight.destination)}`

  return (
    <article
      className="flight-offer reveal"
      style={{ ['--i' as string]: index } as CSSProperties}
      data-testid="public-flight-card"
      onPointerMove={updateCardSpotlight}
      onPointerLeave={resetCardSpotlight}
    >
      <div className="flight-offer__main">
        <header className="flight-offer__carrier">
          <span className="flight-offer__crest" aria-hidden="true">
            {flight.airline.trim().charAt(0).toUpperCase() || '✈'}
          </span>
          <div className="flight-offer__carrier-meta">
            <div className="flight-offer__carrier-line">
              <h2 className="flight-offer__airline">{flight.airline}</h2>
              <span className="flight-offer__code">{flightNumber(flight)}</span>
              {highlightTag ? <span className="flight-offer__highlight">{highlightTag}</span> : null}
            </div>
            <p className="flight-offer__sub">
              <span>{formatShortDate(flight.flightDate)}</span>
              <span aria-hidden="true">·</span>
              <span>Vuelo directo · Incluible en paquetes</span>
            </p>
          </div>
        </header>

        <div className="flight-offer__itinerary" aria-label={`Ruta de ${originName} a ${destinationName}`}>
          <div className="flight-offer__endpoint">
            <strong className="flight-offer__time">{formatTime(flight.departureTime)}</strong>
            <span className="flight-offer__iata">{flight.origin}</span>
            <span className="flight-offer__city">{originName}</span>
          </div>

          <div className="flight-offer__track" aria-hidden="true">
            <span className="flight-offer__track-tag">Directo</span>
            <div className="flight-offer__track-line">
              <span className="flight-offer__dot" />
              <span className="flight-offer__dash" />
              <span className="flight-offer__plane">
                <PlaneIcon size={15} />
              </span>
              <span className="flight-offer__dash" />
              <span className="flight-offer__dot" />
            </div>
            <span className="flight-offer__track-date">{formatShortDate(flight.flightDate)}</span>
          </div>

          <div className="flight-offer__endpoint flight-offer__endpoint--dest">
            <strong className="flight-offer__time flight-offer__time--dest">Arribo</strong>
            <span className="flight-offer__iata">{flight.destination}</span>
            <span className="flight-offer__city">{destinationName}</span>
          </div>
        </div>
      </div>

      <div className="flight-offer__stub">
        <div className="flight-offer__seats-head">
          <span className={`flight-offer__badge flight-offer__badge--${seats.tone}`}>{seats.text}</span>
          <span className="flight-offer__capacity">
            {flight.availability} / {flight.capacity} lugares
          </span>
        </div>
        <div className="flight-offer__meter" aria-hidden="true">
          <span
            className={`flight-offer__meter-fill flight-offer__meter-fill--${seats.tone}`}
            style={{ width: `${Math.round(ratio * 100)}%` }}
          />
        </div>
        <div className="flight-offer__actions">
          <Link className="flight-offer__cta" to={packagesHref} viewTransition>
            {flight.availability > 0 ? 'Ver paquetes con este vuelo →' : 'Explorar destino →'}
          </Link>
          <button
            type="button"
            className="flight-offer__detail-btn"
            onClick={() => onInspect(flight)}
          >
            <InfoIcon size={14} aria-hidden="true" />
            <span>Detalle e itinerario</span>
          </button>
        </div>
      </div>
    </article>
  )
}

function FlightsEmptyScene() {
  return (
    <div className="catalog-empty" aria-hidden="true">
      <span className="catalog-empty__cloud catalog-empty__cloud--a" />
      <span className="catalog-empty__cloud catalog-empty__cloud--b" />
      <svg className="catalog-empty__route" viewBox="0 0 220 72" fill="none">
        <path className="catalog-empty__route-line" d="M18 48 C 58 12, 102 60, 148 28 S 202 18, 206 36" />
      </svg>
    </div>
  )
}

export function Flights() {
  const { isAdmin } = useAuth()
  const [draft, setDraft] = useState<FlightFiltersState>(EMPTY_FILTERS)
  const [applied, setApplied] = useState<FlightFiltersState>(EMPTY_FILTERS)
  const [availabilityFilter, setAvailabilityFilter] = useState<AvailabilityFilter>('all')
  const [timeBandFilter, setTimeBandFilter] = useState<TimeBandFilter>('all')
  const [sort, setSort] = useState<FlightSort>('date-asc')
  const [swapped, setSwapped] = useState(false)
  const [selectedFlight, setSelectedFlight] = useState<Flight | null>(null)

  const citiesQuery = useQuery({
    queryKey: queryKeys.cities,
    queryFn: listCities,
  })

  const apiParams = useMemo<FlightSearchParams>(
    () => ({
      ...(applied.origin ? { origin: applied.origin } : {}),
      ...(applied.destination ? { destination: applied.destination } : {}),
      ...(applied.date ? { date: applied.date } : {}),
    }),
    [applied.origin, applied.destination, applied.date],
  )

  const flightsQuery = useQuery({
    queryKey: queryKeys.flights.search(apiParams),
    queryFn: () => listFlights(apiParams),
    placeholderData: keepPreviousData,
  })

  const cities = citiesQuery.data ?? []
  const rawFlights = useMemo(() => flightsQuery.data ?? [], [flightsQuery.data])

  const scheduledDates = useMemo(
    () => new Set(rawFlights.map((flight) => flight.flightDate).filter(Boolean)),
    [rawFlights],
  )

  const visibleFlights = useMemo(() => {
    const airlineNeedle = applied.airline.trim().toLowerCase()
    const filtered = rawFlights.filter((flight) => {
      if (airlineNeedle && !flight.airline.toLowerCase().includes(airlineNeedle)) {
        return false
      }
      if (availabilityFilter === 'available' && flight.availability <= 0) {
        return false
      }
      if (availabilityFilter === 'low' && (flight.availability <= 0 || flight.availability > 12)) {
        return false
      }
      if (!matchesTimeBand(flight.departureTime, timeBandFilter)) {
        return false
      }
      return true
    })
    return sortFlights(filtered, sort)
  }, [rawFlights, applied.airline, availabilityFilter, timeBandFilter, sort])

  const highlightIds = useMemo(() => {
    const available = visibleFlights.filter((flight) => flight.availability > 0)
    if (available.length < 2) return { earliestId: null as number | null, mostSeatsId: null as number | null }

    const earliest = [...available].sort((a, b) =>
      `${a.flightDate} ${a.departureTime}`.localeCompare(`${b.flightDate} ${b.departureTime}`),
    )[0]
    const bySeats = [...available].sort((a, b) => b.availability - a.availability)
    const topSeats = bySeats[0]
    const mostSeatsId =
      topSeats && topSeats.id !== earliest.id && topSeats.availability > (bySeats[1]?.availability ?? 0)
        ? topSeats.id
        : null

    return { earliestId: earliest.id, mostSeatsId }
  }, [visibleFlights])

  const destinationCities = cities.filter((city) => city.code !== draft.origin)

  const hasFilters = Boolean(
    applied.origin ||
      applied.destination ||
      applied.date ||
      applied.airline.trim() ||
      availabilityFilter !== 'all' ||
      timeBandFilter !== 'all',
  )

  const submitSearch = (event: FormEvent) => {
    event.preventDefault()
    setApplied(draft)
  }

  const swapRoute = () => {
    setDraft((current) => ({
      ...current,
      origin: current.destination,
      destination: current.origin,
    }))
    setSwapped((prev) => !prev)
  }

  const applyQuickDestination = (code: string) => {
    setDraft((current) => ({ ...current, destination: code }))
    setApplied((current) => ({ ...current, destination: code }))
  }

  const clearAll = () => {
    setDraft(EMPTY_FILTERS)
    setApplied(EMPTY_FILTERS)
    setAvailabilityFilter('all')
    setTimeBandFilter('all')
  }

  const activeChips = [
    applied.origin
      ? {
          key: 'origin',
          label: `Desde ${cityName(cities, applied.origin)}`,
          clear: () => {
            setDraft((c) => ({ ...c, origin: '' }))
            setApplied((c) => ({ ...c, origin: '' }))
          },
        }
      : null,
    applied.destination
      ? {
          key: 'destination',
          label: `Hacia ${cityName(cities, applied.destination)}`,
          clear: () => {
            setDraft((c) => ({ ...c, destination: '' }))
            setApplied((c) => ({ ...c, destination: '' }))
          },
        }
      : null,
    applied.date
      ? {
          key: 'date',
          label: `Salida ${formatShortDate(applied.date)}`,
          clear: () => {
            setDraft((c) => ({ ...c, date: '' }))
            setApplied((c) => ({ ...c, date: '' }))
          },
        }
      : null,
    applied.airline.trim()
      ? {
          key: 'airline',
          label: `Aerolínea: ${applied.airline.trim()}`,
          clear: () => {
            setDraft((c) => ({ ...c, airline: '' }))
            setApplied((c) => ({ ...c, airline: '' }))
          },
        }
      : null,
    availabilityFilter !== 'all'
      ? {
          key: 'availability',
          label: availabilityFilter === 'available' ? 'Con asientos' : 'Últimos lugares',
          clear: () => setAvailabilityFilter('all'),
        }
      : null,
    timeBandFilter !== 'all'
      ? {
          key: 'timeBand',
          label: TIME_BAND_PILLS.find((p) => p.value === timeBandFilter)?.label ?? 'Horario',
          clear: () => setTimeBandFilter('all'),
        }
      : null,
  ].filter((chip): chip is { key: string; label: string; clear: () => void } => chip !== null)

  return (
    <section className="page flights-page">
      <HeroScene
        eyebrow="Itinerarios y disponibilidad"
        title="Vuelos"
        subtitle="Explorá rutas, aerolíneas y horarios en tiempo real, con acceso directo a paquetes."
        focusCity={applied.destination}
      >
        {isAdmin ? (
          <Link className="hero__cta" to={ADMIN_FLIGHTS_PATH} viewTransition>
            Gestionar vuelos
          </Link>
        ) : null}
      </HeroScene>

      <form
        className={flightsQuery.isFetching ? 'catalog__search flights-search catalog__search--loading' : 'catalog__search flights-search'}
        onSubmit={submitSearch}
        aria-label="Buscador de vuelos"
      >
        <ServiceTabs active="flights" />

        <div className="catalog__search-head">
          <div className="catalog__search-copy">
            <span className="catalog__search-kicker">Disponibilidad aérea en tiempo real</span>
            <h2>Buscá tu vuelo</h2>
            <p>Elegí origen, destino, fecha de salida o aerolínea sin necesidad de iniciar sesión.</p>
          </div>
          {hasFilters ? (
            <button type="button" className="catalog__search-reset" onClick={clearAll}>
              <CloseIcon size={12} />
              <span>Limpiar filtros</span>
            </button>
          ) : null}
        </div>

        {destinationCities.length > 0 ? (
          <div className="catalog__quick" role="group" aria-label="Destinos de vuelo">
            <button
              type="button"
              className={applied.destination === '' ? 'chip chip--toggle chip--active' : 'chip chip--toggle'}
              aria-pressed={applied.destination === ''}
              onClick={() => applyQuickDestination('')}
            >
              Todas las rutas
            </button>
            {destinationCities.map((city) => (
              <button
                key={city.code}
                type="button"
                className={applied.destination === city.code ? 'chip chip--toggle chip--active' : 'chip chip--toggle'}
                aria-pressed={applied.destination === city.code}
                onClick={() => applyQuickDestination(city.code)}
              >
                <span>{city.name}</span>
                <span className="chip__code" aria-hidden="true">
                  {city.code}
                </span>
              </button>
            ))}
          </div>
        ) : null}

        <div className="flights-search__bar">
          <Select
            label="Origen"
            value={draft.origin}
            onChange={(event) => setDraft((c) => ({ ...c, origin: event.target.value }))}
          >
            <option value="">Todos los orígenes</option>
            {cities.map((city) => (
              <option key={`flight-origin-${city.code}`} value={city.code}>
                {city.name} ({city.code})
              </option>
            ))}
          </Select>

          <button
            type="button"
            className={swapped ? 'catalog__swap catalog__swap--flipped' : 'catalog__swap'}
            aria-label="Intercambiar origen y destino"
            title="Intercambiar origen y destino"
            disabled={!draft.origin && !draft.destination}
            onClick={swapRoute}
          >
            <SwapIcon size={15} />
          </button>

          <Select
            label="Destino"
            value={draft.destination}
            onChange={(event) => setDraft((c) => ({ ...c, destination: event.target.value }))}
          >
            <option value="">Todos los destinos</option>
            {cities.map((city) => (
              <option key={`flight-dest-${city.code}`} value={city.code}>
                {city.name} ({city.code})
              </option>
            ))}
          </Select>

          <DateCalendarPopover
            label="Fecha"
            value={draft.date}
            availableDates={scheduledDates}
            onChange={(date) => setDraft((c) => ({ ...c, date }))}
          />

          <Input
            label="Aerolínea"
            placeholder="Ej. Aerolíneas, Iberia..."
            value={draft.airline}
            onChange={(event) => setDraft((c) => ({ ...c, airline: event.target.value }))}
          />

          <Button type="submit" className="catalog__filters-submit">
            <SearchIcon
              size={15}
              className={
                flightsQuery.isFetching
                  ? 'catalog__filters-icon catalog__filters-icon--searching'
                  : 'catalog__filters-icon'
              }
            />
            Buscar vuelos
          </Button>
        </div>

        <div className="flights-search__subfilters">
          <div className="flights-search__pills" role="group" aria-label="Filtrar por disponibilidad">
            {AVAILABILITY_PILLS.map((pill) => {
              const active = availabilityFilter === pill.value
              return (
                <button
                  key={pill.value}
                  type="button"
                  className={active ? 'chip chip--toggle chip--active' : 'chip chip--toggle'}
                  aria-pressed={active}
                  onClick={() => setAvailabilityFilter(pill.value)}
                >
                  {pill.label}
                </button>
              )
            })}
          </div>

          <div className="flights-search__pills" role="group" aria-label="Filtrar por franja horaria">
            {TIME_BAND_PILLS.map((pill) => {
              const active = timeBandFilter === pill.value
              return (
                <button
                  key={pill.value}
                  type="button"
                  className={active ? 'chip chip--toggle chip--active' : 'chip chip--toggle'}
                  aria-pressed={active}
                  onClick={() => setTimeBandFilter(pill.value)}
                >
                  {pill.label}
                </button>
              )
            })}
          </div>
        </div>
      </form>

      <div className="catalog__toolbar">
        <div className="catalog__summary">
          <p className="catalog__count" aria-live="polite">
            {flightsQuery.data ? (
              <>
                <strong key={visibleFlights.length} className="catalog__count-value">
                  {visibleFlights.length}
                </strong>{' '}
                {visibleFlights.length === 1 ? 'vuelo disponible' : 'vuelos encontrados'}
              </>
            ) : (
              'Consultando vuelos…'
            )}
          </p>
          {activeChips.length > 0 ? (
            <div className="catalog__chips" aria-label="Filtros aplicados">
              {activeChips.map((chip, index) => (
                <span key={chip.key} className="chip chip--removable" style={{ ['--i' as string]: index }}>
                  {chip.label}
                  <button
                    type="button"
                    className="chip__remove"
                    aria-label={`Quitar filtro: ${chip.label}`}
                    onClick={chip.clear}
                  >
                    <CloseIcon size={11} />
                  </button>
                </span>
              ))}
              <button type="button" className="catalog__clear" onClick={clearAll}>
                Limpiar todo
              </button>
            </div>
          ) : null}
        </div>
        <div className="catalog__sort">
          <Select
            label="Ordenar vuelos"
            value={sort}
            onChange={(event) => setSort(event.target.value as FlightSort)}
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </div>
      </div>

      {flightsQuery.isPending ? (
        <ListSkeleton variant="rows" count={4} label="Cargando vuelos" />
      ) : flightsQuery.error ? (
        <EmptyState
          tone="error"
          title="No pudimos consultar los vuelos"
          message={
            getApiErrorMessage(flightsQuery.error) ??
            'El servicio de vuelos no respondió en este momento. Intentá de nuevo.'
          }
          action={
            <Button type="button" onClick={() => void flightsQuery.refetch()}>
              Reintentar
            </Button>
          }
        />
      ) : visibleFlights.length === 0 ? (
        <EmptyState
          title="Sin vuelos para esa ruta"
          message={
            hasFilters
              ? 'Probá ampliando la fecha, cambiando el aeropuerto o limpiando los filtros.'
              : 'Todavía no hay vuelos programados.'
          }
          illustration={<FlightsEmptyScene />}
          action={
            hasFilters ? (
              <Button type="button" variant="ghost" onClick={clearAll}>
                Ver todos los vuelos
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul
          className={
            flightsQuery.isPlaceholderData
              ? 'flights-board flights-board--stale'
              : 'flights-board'
          }
          aria-label="Resultados de vuelos"
        >
          {visibleFlights.map((flight, index) => {
            const highlightTag =
              highlightIds.earliestId === flight.id
                ? 'Salida más próxima'
                : highlightIds.mostSeatsId === flight.id
                  ? 'Mayor disponibilidad'
                  : null
            return (
              <li key={flight.id}>
                <FlightOfferCard
                  flight={flight}
                  cities={cities}
                  index={index}
                  highlightTag={highlightTag}
                  onInspect={setSelectedFlight}
                />
              </li>
            )
          })}
        </ul>
      )}

      <FlightDetailDialog
        flight={selectedFlight}
        cities={cities}
        onClose={() => setSelectedFlight(null)}
      />
    </section>
  )
}
