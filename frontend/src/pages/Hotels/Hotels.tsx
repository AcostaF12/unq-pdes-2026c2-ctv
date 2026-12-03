import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { listCities } from '../../api/cities'
import { listHotels } from '../../api/hotels'
import { getApiErrorMessage } from '../../api/errors'
import { useAuth } from '../../auth/AuthContext'
import { Button } from '../../components/Button/Button'
import { EmptyState } from '../../components/EmptyState/EmptyState'
import { HeroScene } from '../../components/HeroScene/HeroScene'
import { HotelCard } from '../../components/HotelCard/HotelCard'
import { ListSkeleton } from '../../components/ListSkeleton/ListSkeleton'
import { Input } from '../../components/Input/Input'
import { Select } from '../../components/Select/Select'
import { ServiceTabs } from '../../components/ServiceTabs/ServiceTabs'
import { queryKeys } from '../../query/keys'
import '../Packages/packages.css'
import './Hotels.css'

export function Hotels() {
  const { isAdmin } = useAuth()
  const [cityCode, setCityCode] = useState('')
  const [nameQuery, setNameQuery] = useState('')
  const [fadeTick, setFadeTick] = useState(0)
  // ajuste de estado durante el render (patrón de React para reaccionar a un cambio de valor)
  const [seenCityCode, setSeenCityCode] = useState(cityCode)
  if (seenCityCode !== cityCode) {
    setSeenCityCode(cityCode)
    setFadeTick((tick) => tick + 1)
  }

  const hotelsQuery = useQuery({
    queryKey: queryKeys.hotels.all,
    queryFn: listHotels,
  })
  const citiesQuery = useQuery({
    queryKey: queryKeys.cities,
    queryFn: listCities,
  })

  const hotels = hotelsQuery.data
  const cities = citiesQuery.data ?? []
  const error = hotelsQuery.error ?? citiesQuery.error
  const loading = hotelsQuery.isPending || citiesQuery.isPending

  const visibleHotels = useMemo(() => {
    if (!hotels) {
      return []
    }
    const needle = nameQuery.trim().toLowerCase()
    return hotels.filter(
      (hotel) =>
        (!cityCode || hotel.city.code === cityCode) &&
        (!needle || hotel.name.toLowerCase().includes(needle)),
    )
  }, [hotels, cityCode, nameQuery])

  const retry = () => {
    void hotelsQuery.refetch()
    void citiesQuery.refetch()
  }

  if (loading) {
    return (
      <section className="page">
        <h1 className="page__title">Hoteles</h1>
        <ListSkeleton variant="cards" label="Cargando hoteles" />
      </section>
    )
  }

  if (error) {
    return (
      <section className="page">
        <h1 className="page__title">Hoteles</h1>
        <EmptyState
          tone="error"
          title="Algo salió mal"
          message={getApiErrorMessage(error) ?? 'No pudimos cargar los hoteles. Intentá de nuevo.'}
          action={
            <Button type="button" onClick={retry}>
              Reintentar
            </Button>
          }
        />
      </section>
    )
  }

  return (
    <section className="page">
      <HeroScene
        compact
        eyebrow="Dónde alojarte"
        title="Hoteles"
        subtitle="Alojamientos seleccionados en cada destino."
      >
        {isAdmin ? (
          <Link className="hero__cta" to="/admin/hotels/new">
            Nuevo hotel
          </Link>
        ) : null}
      </HeroScene>

      <div className="catalog__search hotels__search">
        <ServiceTabs active="hotels" />
        <div className="catalog__search-head">
          <div className="catalog__search-copy">
            <span className="catalog__search-kicker">Alojamientos seleccionados · Sin comisión</span>
            <h2>Explorá hoteles por ciudad</h2>
            <p>Buscá por nombre o filtrá por destino para ver los paquetes disponibles en cada propiedad.</p>
          </div>
        </div>
        <div className="hotels__filters">
          <Input
            label="Buscar por nombre"
            placeholder="Ej. Lumière, Palacio..."
            value={nameQuery}
            onChange={(event) => setNameQuery(event.target.value)}
          />
          <Select
            label="Filtrar por ciudad"
            value={cityCode}
            onChange={(event) => {
              setCityCode(event.target.value)
            }}
          >
            <option value="">Todos</option>
            {cities.map((city) => (
              <option key={city.code} value={city.code}>
                {city.name} ({city.code})
              </option>
            ))}
          </Select>
          <p className="catalog__count" aria-live="polite">
            <strong>{visibleHotels.length}</strong> {visibleHotels.length === 1 ? 'hotel' : 'hoteles'}
          </p>
        </div>
      </div>

      {visibleHotels.length === 0 ? (
        <EmptyState
          title="Nada por acá"
          message={
            nameQuery.trim()
              ? 'Ningún hotel coincide con esa búsqueda.'
              : cityCode
                ? 'No hay hoteles para esa ciudad.'
                : 'Todavía no hay hoteles cargados.'
          }
        />
      ) : (
        <ul
          className={
            fadeTick === 0
              ? 'hotels__grid'
              : `hotels__grid ${fadeTick % 2 === 0 ? 'hotels__grid--fade-a' : 'hotels__grid--fade-b'}`
          }
        >
          {visibleHotels.map((hotel, index) => (
            <li key={hotel.id} className="reveal" style={{ ['--i' as string]: index }}>
              <HotelCard hotel={hotel} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
