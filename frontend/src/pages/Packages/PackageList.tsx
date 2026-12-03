import { useMemo, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { listAgencies } from '../../api/agencies'
import { listCities } from '../../api/cities'
import { getApiErrorMessage } from '../../api/errors'
import { searchPackages } from '../../api/packages'
import { Button } from '../../components/Button/Button'
import { EmptyState } from '../../components/EmptyState/EmptyState'
import { HeroScene } from '../../components/HeroScene/HeroScene'
import { CloseIcon, PlaneIcon, ShieldCheckIcon, SparklesIcon } from '../../components/Icons/Icons'
import { ListSkeleton } from '../../components/ListSkeleton/ListSkeleton'
import { PackageCard } from '../../components/PackageCard/PackageCard'
import { Pagination } from '../../components/Pagination/Pagination'
import { Select } from '../../components/Select/Select'
import { useAuth } from '../../auth/AuthContext'
import { photosForCity } from '../../data/cityPhotos'
import { useFavorites } from '../../hooks/useFavorites'
import { readPreferences } from '../../preferences/preferences'
import { queryKeys } from '../../query/keys'
import { PackageSearchForm } from './search/PackageSearchForm'
import { buildPackageFilterChips } from './search/packageSearchChips'
import { hasPackageSearchFilters } from './search/packageSearchFilters'
import {
  PACKAGE_SORT_OPTIONS,
  parseSortOptionValue,
  sortToOptionValue,
} from './search/packageSearchSort'
import { usePackageSearch } from './search/usePackageSearch'
import './packages.css'

function CatalogEmptyScene() {
  return (
    <div className="catalog-empty" aria-hidden="true">
      <span className="catalog-empty__cloud catalog-empty__cloud--a" />
      <span className="catalog-empty__cloud catalog-empty__cloud--b" />
      <svg className="catalog-empty__route" viewBox="0 0 220 72" fill="none">
        <path
          className="catalog-empty__route-line"
          d="M18 48 C 58 12, 102 60, 148 28 S 202 18, 206 36"
        />
      </svg>
      <svg className="catalog-empty__plane" viewBox="0 0 152 64" fill="none">
        <path
          d="M72 36 L116 30 L98 62 L54 62 Z"
          fill="var(--color-primary)"
          stroke="var(--color-ink)"
          strokeWidth="2.4"
          strokeLinejoin="miter"
        />
        <path d="M10 30 H42 L38 38 H10 Z" fill="var(--color-ink)" />
        <path
          d="M28 22 L28 4 L54 22 Z"
          fill="var(--color-primary)"
          stroke="var(--color-ink)"
          strokeWidth="2.4"
          strokeLinejoin="miter"
        />
        <path d="M26 24 C26 17 38 14 54 14 H112 C128 14 140 20 146 28 C140 36 128 42 112 42 H54 C38 42 26 38 26 32 Z" fill="var(--color-ink)" />
        <path d="M118 16 C130 18 138 22 144 28 C136 26 126 18 118 17 Z" fill="var(--color-secondary)" />
        <rect
          x="74"
          y="40"
          width="30"
          height="12"
          rx="6"
          fill="var(--color-secondary)"
          stroke="var(--color-ink)"
          strokeWidth="2.4"
        />
        <g fill="var(--color-surface)">
          <circle cx="62" cy="25" r="2.2" />
          <circle cx="73" cy="25" r="2.2" />
          <circle cx="84" cy="25" r="2.2" />
          <circle cx="95" cy="25" r="2.2" />
          <circle cx="106" cy="25" r="2.2" />
        </g>
      </svg>
    </div>
  )
}

function originFromPreferences(userId: number | undefined): string {
  if (userId == null) {
    return ''
  }
  const preferences = readPreferences(userId)
  return preferences.applyOriginOnSearch ? preferences.originCityCode : ''
}

export function PackageList() {
  const { user, isBuyer } = useAuth()
  const favorites = useFavorites({ enabled: isBuyer })
  const savedOrigin = originFromPreferences(user?.id)
  const search = usePackageSearch(savedOrigin)

  const citiesQuery = useQuery({
    queryKey: queryKeys.cities,
    queryFn: listCities,
  })

  const agenciesQuery = useQuery({
    queryKey: queryKeys.agencies,
    queryFn: listAgencies,
  })

  const packagesQuery = useQuery({
    queryKey: queryKeys.packages.search(search.query),
    queryFn: () => searchPackages(search.query),
    placeholderData: keepPreviousData,
  })

  const cities = citiesQuery.data ?? []
  const agencies = agenciesQuery.data ?? []
  const packages = useMemo(() => packagesQuery.data?.content ?? [], [packagesQuery.data?.content])
  const totalPages = packagesQuery.data?.totalPages ?? 0
  const totalElements = packagesQuery.data?.totalElements ?? 0
  const hasFilters = hasPackageSearchFilters(search.filters)
  const chips = buildPackageFilterChips(search.appliedValues, cities, agencies)
  const displayedKey = `${search.page}:${packages.map((item) => item.id).join(',')}`

  const destinationStats = useMemo(() => {
    const grouped = new Map<string, { code: string; name: string; count: number; minPrice: number }>()
    for (const item of packages) {
      const code = item.destination.code
      const existing = grouped.get(code)
      if (existing) {
        existing.count += 1
        existing.minPrice = Math.min(existing.minPrice, item.price)
      } else {
        grouped.set(code, {
          code,
          name: item.destination.name,
          count: 1,
          minPrice: item.price,
        })
      }
    }
    return Array.from(grouped.values()).sort((a, b) => b.count - a.count || a.minPrice - b.minPrice)
  }, [packages])
  // la key del listado solo cambia con resultados reales, no con los datos previos de placeholder
  const [resultsKey, setResultsKey] = useState(displayedKey)
  if (!packagesQuery.isPlaceholderData && resultsKey !== displayedKey) {
    setResultsKey(displayedKey)
  }

  return (
    <section className="page">
      <HeroScene
        eyebrow="Vuelo + hotel"
        title="Paquetes"
        subtitle="Elegí tu próximo escape y comprá en un solo paso."
        focusCity={search.appliedValues.destination}
      />
      <PackageSearchForm
        cities={cities}
        agencies={agencies}
        values={search.formValues}
        appliedValues={search.appliedValues}
        error={search.error}
        searching={packagesQuery.isFetching}
        hasActiveFilters={hasFilters}
        onChange={search.updateField}
        onQuickDestination={(code) => search.applyPatch({ destination: code })}
        onClearAll={search.clear}
        onSubmit={search.submit}
      />

      <ul className="trust-strip" aria-label="Garantías de compra">
        <li>
          <PlaneIcon size={14} aria-hidden="true" />
          <span>Vuelo + hotel coordinados en una reserva</span>
        </li>
        <li>
          <ShieldCheckIcon size={14} aria-hidden="true" />
          <span>Precios finales en USD sin cargos ocultos</span>
        </li>
        <li>
          <SparklesIcon size={14} aria-hidden="true" />
          <span>Reseñas verificadas de viajeros reales</span>
        </li>
      </ul>

      <div className="catalog__toolbar">
        <div className="catalog__summary">
          <p className="catalog__count" aria-live="polite">
            {packagesQuery.data ? (
              <>
                <strong key={totalElements} className="catalog__count-value">
                  {totalElements}
                </strong>{' '}
                {totalElements === 1 ? 'paquete encontrado' : 'paquetes encontrados'}
                {packagesQuery.isFetching && !packagesQuery.isPending ? (
                  <span className="catalog__updating"> · Actualizando…</span>
                ) : null}
              </>
            ) : (
              'Buscando paquetes…'
            )}
          </p>
          {chips.length > 0 ? (
            <div className="catalog__chips" aria-label="Filtros aplicados">
              {chips.map((chip, index) => (
                <span
                  key={chip.key}
                  className="chip chip--removable"
                  style={{ ['--i' as string]: index }}
                >
                  {chip.label}
                  <button
                    type="button"
                    className="chip__remove"
                    aria-label={`Quitar filtro: ${chip.label}`}
                    onClick={() => search.applyPatch(chip.clear)}
                  >
                    <CloseIcon size={11} />
                  </button>
                </span>
              ))}
              <button type="button" className="catalog__clear" onClick={search.clear}>
                Limpiar todo
              </button>
            </div>
          ) : null}
        </div>
        <div className="catalog__sort">
          <Select
            label="Ordenar por"
            value={sortToOptionValue(search.sort)}
            onChange={(event) => search.setSort(parseSortOptionValue(event.target.value))}
          >
            {PACKAGE_SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </div>
      </div>
      {packagesQuery.isPending ? (
        <ListSkeleton variant="cards" label="Cargando paquetes" />
      ) : packagesQuery.error ? (
        <EmptyState
          tone="error"
          title="Algo salió mal"
          message={getApiErrorMessage(packagesQuery.error) ?? 'No pudimos cargar los paquetes. Intentá de nuevo.'}
          action={
            <Button type="button" onClick={() => void packagesQuery.refetch()}>
              Reintentar
            </Button>
          }
        />
      ) : packages.length === 0 ? (
        <EmptyState
          title="Ningún viaje por acá"
          message={
            hasFilters
              ? 'No hay paquetes para esos filtros. Probá con otro nombre, origen, destino o rango de precio.'
              : 'Todavía no hay paquetes publicados.'
          }
          illustration={<CatalogEmptyScene />}
          action={
            hasFilters ? (
              <Button type="button" variant="ghost" onClick={search.clear}>
                Limpiar filtros
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul
          key={resultsKey}
          className={
            packagesQuery.isPlaceholderData ? 'catalog__grid catalog__grid--stale' : 'catalog__grid'
          }
        >
          {packages.map((item, index) => (
            <li key={item.id}>
              <PackageCard
                travelPackage={item}
                index={index}
                favorite={
                  isBuyer
                    ? {
                        active: favorites.isFavorite(item.id),
                        pending: !favorites.ready || favorites.isToggling(item.id),
                        onToggle: () => favorites.toggle(item),
                      }
                    : undefined
                }
              />
            </li>
          ))}
        </ul>
      )}
      <Pagination page={search.page} totalPages={totalPages} onPageChange={search.setPage} />

      {!hasFilters && destinationStats.length >= 2 && !packagesQuery.isPending ? (
        <section className="destinations-discovery" aria-label="Explorá por destino">
          <header className="destinations-discovery__head">
            <div>
              <span className="destinations-discovery__eyebrow">Destinos activos</span>
              <h2>Explorá según tu próximo destino</h2>
            </div>
            <p>Tarifas mínimas calculadas en tiempo real sobre los paquetes disponibles.</p>
          </header>
          <div className="destinations-discovery__grid">
            {destinationStats.map((dest) => {
              const photo = photosForCity(dest.code)[0]
              return (
                <button
                  key={dest.code}
                  type="button"
                  className="destination-tile"
                  onClick={() => {
                    search.applyPatch({ destination: dest.code })
                    if (typeof window.scrollTo === 'function') {
                      window.scrollTo({ top: 0, behavior: 'smooth' })
                    }
                  }}
                >
                  <img
                    className="destination-tile__img"
                    src={photo}
                    alt={`${dest.name} (${dest.code})`}
                    loading="lazy"
                    decoding="async"
                  />
                  <div className="destination-tile__scrim" aria-hidden="true" />
                  <div className="destination-tile__body">
                    <span className="destination-tile__code">{dest.code}</span>
                    <strong className="destination-tile__name">{dest.name}</strong>
                    <span className="destination-tile__meta">
                      {dest.count} {dest.count === 1 ? 'paquete' : 'paquetes'} · Desde USD {dest.minPrice}
                    </span>
                  </div>
                </button>
              )
            })}
          </div>
        </section>
      ) : null}
    </section>
  )
}
