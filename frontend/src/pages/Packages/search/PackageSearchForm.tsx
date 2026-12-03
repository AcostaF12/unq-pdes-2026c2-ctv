import { useEffect, useRef, useState } from 'react'
import type { City } from '../../../api/cities'
import type { Agency } from '../../../api/packages'
import { Button } from '../../../components/Button/Button'
import {
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  SearchIcon,
  SlidersIcon,
  SwapIcon,
} from '../../../components/Icons/Icons'
import { Input } from '../../../components/Input/Input'
import { Select } from '../../../components/Select/Select'
import { ServiceTabs } from '../../../components/ServiceTabs/ServiceTabs'
import {
  hasAdvancedValues,
  type PackageSearchField,
  type PackageSearchFormValues,
} from './packageSearchFilters'

interface PackageSearchFormProps {
  cities: City[]
  agencies: Agency[]
  values: PackageSearchFormValues
  appliedValues: PackageSearchFormValues
  error: string
  searching?: boolean
  hasActiveFilters?: boolean
  onChange: (field: PackageSearchField, value: string) => void
  onQuickDestination: (code: string) => void
  onClearAll?: () => void
  onSubmit: () => void
}

const RATING_OPTIONS = [
  { value: '', label: 'Cualquiera' },
  { value: '6', label: '6 o más' },
  { value: '7', label: '7 o más' },
  { value: '8', label: '8 o más' },
  { value: '9', label: '9 o más' },
]

const BUDGET_PRESETS = [
  { id: 'eco', label: 'Hasta USD 1.200', min: '', max: '1200' },
  { id: 'mid', label: 'USD 1.200 – 2.000', min: '1200', max: '2000' },
  { id: 'lux', label: 'Más de USD 2.000', min: '2000', max: '' },
] as const

export function PackageSearchForm({
  cities,
  agencies,
  values,
  appliedValues,
  error,
  searching = false,
  hasActiveFilters = false,
  onChange,
  onQuickDestination,
  onClearAll,
  onSubmit,
}: PackageSearchFormProps) {
  const [advancedRequested, setAdvancedRequested] = useState(false)
  const [swapped, setSwapped] = useState(false)
  const quickRef = useRef<HTMLDivElement>(null)
  const [scrollEdges, setScrollEdges] = useState({ left: false, right: false })

  const advancedActive = hasAdvancedValues(values)
  const advancedOpen = advancedRequested || advancedActive
  const advancedCount = [values.agencyId, values.hotel, values.minRating].filter(
    (value) => value.trim() !== '',
  ).length
  const destinationCities = cities.filter((city) => city.code !== appliedValues.origin)

  useEffect(() => {
    const el = quickRef.current
    if (!el) {
      return
    }
    const sync = () => {
      setScrollEdges({
        left: el.scrollLeft > 6,
        right: el.scrollLeft + el.clientWidth < el.scrollWidth - 6,
      })
    }
    const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(sync) : 0
    let observer: ResizeObserver | undefined
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(sync)
      observer.observe(el)
    }
    window.addEventListener('resize', sync)
    return () => {
      if (raf && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(raf)
      }
      observer?.disconnect()
      window.removeEventListener('resize', sync)
    }
  }, [destinationCities.length])

  useEffect(() => {
    const container = quickRef.current
    if (!container) {
      return
    }
    const activeChip = container.querySelector<HTMLElement>('.chip--active')
    if (!activeChip || typeof activeChip.scrollIntoView !== 'function') {
      return
    }
    const reduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    activeChip.scrollIntoView({
      behavior: reduced ? 'auto' : 'smooth',
      block: 'nearest',
      inline: 'center',
    })
  }, [appliedValues.destination])

  const scrollQuickBy = (delta: number) => {
    const el = quickRef.current
    if (!el) return
    if (typeof el.scrollBy === 'function') {
      el.scrollBy({ left: delta, behavior: 'smooth' })
    } else {
      el.scrollLeft += delta
    }
  }

  const swapRoute = () => {
    const nextOrigin = values.destination
    const nextDestination = values.origin
    onChange('origin', nextOrigin)
    onChange('destination', nextDestination)
    setSwapped((prev) => !prev)
  }

  const activeBudgetId =
    BUDGET_PRESETS.find((preset) => preset.min === values.minPrice && preset.max === values.maxPrice)?.id ?? null

  return (
    <form
      className={searching ? 'catalog__search catalog__search--loading' : 'catalog__search'}
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit()
      }}
    >
      <ServiceTabs active="packages" />

      <div className="catalog__search-head">
        <div className="catalog__search-copy">
          <span className="catalog__search-kicker">Vuelo + Hotel · Reserva en un paso</span>
          <h2>Buscá tu viaje</h2>
          <p>Combiná origen, destino, presupuesto, agencia, hotel y puntaje en segundos.</p>
        </div>
        {hasActiveFilters && onClearAll ? (
          <button type="button" className="catalog__search-reset" onClick={onClearAll}>
            <CloseIcon size={12} />
            <span>Limpiar filtros</span>
          </button>
        ) : null}
      </div>

      {destinationCities.length > 0 ? (
        <div className="catalog__quick-rail">
          {scrollEdges.left ? (
            <button
              type="button"
              className="catalog__quick-arrow catalog__quick-arrow--prev"
              aria-label="Desplazar destinos a la izquierda"
              onClick={() => scrollQuickBy(-240)}
            >
              <ChevronLeftIcon size={16} />
            </button>
          ) : null}
          <div
            ref={quickRef}
            className="catalog__quick"
            role="group"
            aria-label="Destinos rápidos"
            data-fade-left={scrollEdges.left || undefined}
            data-fade-right={scrollEdges.right || undefined}
            onScroll={() => {
              const el = quickRef.current
              if (!el) return
              setScrollEdges({
                left: el.scrollLeft > 6,
                right: el.scrollLeft + el.clientWidth < el.scrollWidth - 6,
              })
            }}
          >
            <button
              type="button"
              className={
                appliedValues.destination === ''
                  ? 'chip chip--toggle chip--active'
                  : 'chip chip--toggle'
              }
              aria-pressed={appliedValues.destination === ''}
              onClick={() => onQuickDestination('')}
            >
              Todos los destinos
            </button>
            {destinationCities.map((city) => (
              <button
                key={city.code}
                type="button"
                aria-label={city.name}
                className={
                  appliedValues.destination === city.code
                    ? 'chip chip--toggle chip--active'
                    : 'chip chip--toggle'
                }
                aria-pressed={appliedValues.destination === city.code}
                onClick={() => onQuickDestination(city.code)}
              >
                <span>{city.name}</span>
                <span className="chip__code" aria-hidden="true">
                  {city.code}
                </span>
              </button>
            ))}
          </div>
          {scrollEdges.right ? (
            <button
              type="button"
              className="catalog__quick-arrow catalog__quick-arrow--next"
              aria-label="Desplazar destinos a la derecha"
              onClick={() => scrollQuickBy(240)}
            >
              <ChevronRightIcon size={16} />
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="catalog__filters">
        <Input
          data-cy="search-name"
          label="Nombre"
          placeholder="Ej. París, playa, escapada..."
          value={values.name}
          onChange={(event) => onChange('name', event.target.value)}
        />
        <Select
          data-cy="search-origin"
          label="Origen"
          value={values.origin}
          onChange={(event) => onChange('origin', event.target.value)}
        >
          <option value="">Todos</option>
          {cities.map((city) => (
            <option key={`origin-${city.code}`} value={city.code}>
              {city.name}
            </option>
          ))}
        </Select>
        <button
          type="button"
          className={swapped ? 'catalog__swap catalog__swap--flipped' : 'catalog__swap'}
          aria-label="Intercambiar origen y destino"
          title="Intercambiar origen y destino"
          disabled={!values.origin && !values.destination}
          onClick={swapRoute}
        >
          <SwapIcon size={15} />
        </button>
        <Select
          data-cy="search-destination"
          label="Destino"
          value={values.destination}
          onChange={(event) => onChange('destination', event.target.value)}
        >
          <option value="">Todos</option>
          {cities.map((city) => (
            <option key={`destination-${city.code}`} value={city.code}>
              {city.name}
            </option>
          ))}
        </Select>
        <Input
          label="Precio mínimo"
          type="number"
          min="0"
          step="0.01"
          placeholder="Desde USD"
          inputMode="decimal"
          value={values.minPrice}
          onChange={(event) => onChange('minPrice', event.target.value)}
        />
        <Input
          label="Precio máximo"
          type="number"
          min="0"
          step="0.01"
          placeholder="Hasta USD"
          inputMode="decimal"
          value={values.maxPrice}
          onChange={(event) => onChange('maxPrice', event.target.value)}
          error={error}
        />
        <Button type="submit" className="catalog__filters-submit">
          <SearchIcon
            size={15}
            className={
              searching
                ? 'catalog__filters-icon catalog__filters-icon--searching'
                : 'catalog__filters-icon'
            }
          />
          Buscar
        </Button>
      </div>

      <div className="catalog__advanced">
        <div className="catalog__advanced-bar">
          <button
            type="button"
            className="catalog__advanced-toggle"
            aria-expanded={advancedOpen}
            aria-controls="catalog-advanced-filters"
            onClick={() => setAdvancedRequested((open) => !open)}
          >
            <SlidersIcon size={14} />
            <span>Más filtros</span>
            <ChevronDownIcon size={14} className="catalog__advanced-chevron" />
            {advancedCount > 0 ? <span className="catalog__advanced-count">{advancedCount}</span> : null}
          </button>
          <div className="catalog__budget-pills" role="group" aria-label="Presupuesto rápido">
            {BUDGET_PRESETS.map((preset) => {
              const active = activeBudgetId === preset.id
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={active ? 'chip chip--toggle chip--active' : 'chip chip--toggle'}
                  aria-pressed={active}
                  onClick={() => {
                    onChange('minPrice', active ? '' : preset.min)
                    onChange('maxPrice', active ? '' : preset.max)
                  }}
                >
                  {preset.label}
                </button>
              )
            })}
          </div>
        </div>
        <div
          id="catalog-advanced-filters"
          className={advancedOpen ? 'catalog__advanced-panel catalog__advanced-panel--open' : 'catalog__advanced-panel'}
        >
          <div className="catalog__advanced-inner" inert={!advancedOpen}>
            <div className="catalog__advanced-grid">
              <Select label="Agencia" value={values.agencyId} onChange={(event) => onChange('agencyId', event.target.value)}>
                <option value="">Todas</option>
                {agencies.map((agency) => (
                  <option key={agency.id} value={String(agency.id)}>
                    {agency.name}
                  </option>
                ))}
              </Select>
              <Input
                label="Hotel"
                placeholder="Nombre del hotel"
                value={values.hotel}
                onChange={(event) => onChange('hotel', event.target.value)}
              />
              <Select label="Puntaje mínimo" value={values.minRating} onChange={(event) => onChange('minRating', event.target.value)}>
                {RATING_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>
        </div>
      </div>
    </form>
  )
}
