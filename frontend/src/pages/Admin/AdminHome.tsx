import { useQuery } from '@tanstack/react-query'
import { type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { listAgencies } from '../../api/agencies'
import {
  getAdminFavorites,
  getAdminPurchases,
  getAdminReports,
  getAdminReviews,
  getAdminSystem,
  getAdminUsers,
  type AdminReportsData,
  type AdminSystemSnapshot,
} from '../../api/admin'
import { listFlights } from '../../api/flights'
import { listHotels } from '../../api/hotels'
import { searchPackages } from '../../api/packages'
import { queryKeys } from '../../query/keys'
import {
  ADMIN_AGENCIES_PATH,
  ADMIN_FLIGHTS_PATH,
  ADMIN_HOTEL_NEW_PATH,
  ADMIN_HOTELS_PATH,
  ADMIN_PACKAGES_PATH,
  ADMIN_SALES_PATH,
  ADMIN_SYSTEM_PATH,
  ADMIN_USERS_PATH,
} from '../../router/paths'
import { AdminAttention } from './AdminAttention'
import { Button } from '../../components/Button/Button'
import { formatMoney } from './domainLabels'
import { formatMetric, statusLabel, systemName } from './systemLabels'
import '../Packages/packages.css'
import './admin.css'
import './AdminSystem.css'

interface AdminCardProps {
  id: string
  index?: number
  kicker: string
  title: string
  description: string
  count: number | undefined
  countLabel: string
  showCount?: boolean
  note?: string
  preview?: string[]
  links: { to: string; label: string }[]
}

function AdminCard({
  id,
  index = 0,
  kicker,
  title,
  description,
  count,
  countLabel,
  links,
  showCount = true,
  note,
  preview,
}: AdminCardProps) {
  return (
    <article
      className="admin-card reveal"
      style={{ '--i': index } as CSSProperties}
      data-testid={`admin-card-${id}`}
      aria-labelledby={`admin-card-${id}-title`}
    >
      <p className="admin-card__kicker">{kicker}</p>
      <h2 id={`admin-card-${id}-title`}>{title}</h2>
      {showCount ? (
        <p className="admin-card__count" data-testid={`admin-count-${id}`}>
          {count ?? '—'}
          <span className="admin-card__count-label"> {countLabel}</span>
        </p>
      ) : (
        <p className="admin-card__count admin-card__count--label-only" data-testid={`admin-count-${id}`}>
          <span className="admin-card__count-label">{countLabel}</span>
        </p>
      )}
      <p className="admin-card__desc">{description}</p>
      {note ? <p className="admin-card__note">{note}</p> : null}
      {preview && preview.length > 0 ? (
        <ul className="admin-card__preview">
          {preview.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : null}
      <div className="page__actions">
        {links.map((link) => (
          <Link key={link.to} className="admin-card__link" to={link.to} viewTransition>
            {link.label}
          </Link>
        ))}
      </div>
    </article>
  )
}

interface AdminHubSectionProps {
  title: string
  columns?: 2 | 3
  children: ReactNode
}

const ratingFormat = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 })

function countQuery(resource: string) {
  return ['admin', 'count', resource] as const
}

function reportPreview(data: AdminReportsData | undefined, failed: boolean): { note?: string; preview?: string[] } {
  if (failed) {
    return { note: 'No se pudieron cargar los rankings' }
  }
  if (!data) {
    return { note: '—' }
  }
  const preview = [
    data.topBuyers[0] ? `Compradores: ${data.topBuyers[0].name} (${data.topBuyers[0].total})` : null,
    data.topAgencies[0] ? `Agencias: ${data.topAgencies[0].name} (${data.topAgencies[0].total})` : null,
    data.topDestinations[0] ? `Vendidos: ${data.topDestinations[0].name} (${data.topDestinations[0].total})` : null,
    data.topRatedDestinations[0]
      ? `Puntaje: ${data.topRatedDestinations[0].name} (${ratingFormat.format(data.topRatedDestinations[0].average)})`
      : null,
  ].filter((line): line is string => line !== null)
  if (preview.length === 0) {
    return { note: 'Sin datos en los rankings' }
  }
  return { preview }
}

function listPreview(label: string, total: number | undefined, failed: boolean): string {
  if (failed || total === undefined) {
    return `${label}: —`
  }
  return `${label}: ${total}`
}

function KpiStrip({ snapshot }: { snapshot: AdminSystemSnapshot | undefined }) {
  const business = snapshot?.domain.business
  if (!business) {
    return null
  }
  const totalPurchases = business.activePurchases + business.cancelledPurchases
  const cancelRate = totalPurchases > 0 ? Math.round((business.cancelledPurchases / totalPurchases) * 100) : 0
  const items = [
    {
      label: 'Ingresos acumulados',
      value: formatMoney(business.revenue),
      sub: `${formatMoney(business.revenueLastDay)} en las últimas 24 h`,
      tone: 'gold',
    },
    {
      label: 'Compras activas',
      value: formatMetric(business.activePurchases),
      sub: `${formatMetric(business.purchasesLastDay)} hoy · ${cancelRate}% cancelación`,
      tone: 'ok',
    },
    {
      label: 'Catálogo publicado',
      value: formatMetric(business.publishedPackages),
      sub: `${formatMetric(business.activeAgencies)} agencias · ${formatMetric(business.hotels)} hoteles`,
      tone: 'ink',
    },
    {
      label: 'Calificación media',
      value: business.averageScore === null ? '—' : `${ratingFormat.format(business.averageScore)} / 10`,
      sub: `${formatMetric(business.reviews)} reseñas · ${formatMetric(business.favorites)} favoritos`,
      tone: 'brand',
    },
  ]
  return (
    <dl className="admin-kpi-strip" aria-label="Indicadores ejecutivos">
      {items.map((item, index) => (
        <div
          key={item.label}
          className={`admin-kpi-tile admin-kpi-tile--${item.tone} reveal`}
          style={{ ['--i' as string]: index } as CSSProperties}
        >
          <dt>{item.label}</dt>
          <dd>{item.value}</dd>
          <span>{item.sub}</span>
        </div>
      ))}
    </dl>
  )
}

function OpsRibbon({
  snapshot,
  failed,
  pending,
}: {
  snapshot: AdminSystemSnapshot | undefined
  failed: boolean
  pending: boolean
}) {
  const business = snapshot?.domain.business
  const chips = [
    ...(business
      ? [
          `Compras vigentes: ${formatMetric(business.activePurchases)}`,
          `Ingresos: ${formatMoney(business.revenue)}`,
          `Compras en 24 h: ${formatMetric(business.purchasesLastDay)}`,
        ]
      : []),
    ...(snapshot
      ? [
          `Compras en curso: ${formatMetric(snapshot.domain.purchasesInFlight)}`,
          `Tráfico HTTP: ${formatMetric(snapshot.http.requestCount)} req`,
          ...(snapshot.http.meanMillis !== null
            ? [`Latencia media: ${formatMetric(snapshot.http.meanMillis)} ms`]
            : []),
        ]
      : []),
    ...(snapshot?.systems.map((system) => `${systemName(system.name)}: ${statusLabel(system.status)}`) ?? []),
  ]
  const breaker = snapshot
    ? `${systemName(snapshot.circuitBreaker.name)}: ${statusLabel(snapshot.circuitBreaker.state)}`
    : null
  let note = 'Leyendo el proceso…'
  if (failed) {
    note = 'No se pudo leer el estado del proceso'
  } else if (snapshot) {
    note = 'Ventas, compras en curso, salud y corte hacia vuelos.'
  } else if (!pending) {
    note = 'Sin lectura del proceso'
  }

  return (
    <section className="admin-hub__section" aria-label="Operación">
      <h2 className="admin-hub__section-title">Operación</h2>
      <article className="ops-ribbon ops-ribbon--command" data-testid="admin-card-system">
        <div className="ops-ribbon__top">
          <div>
            <p className="ops-ribbon__eyebrow">
              <span className="ops-ribbon__pulse" aria-hidden="true" />
              Centro de operaciones · En vivo
            </p>
            <h3>Concurrencia y monitoreo</h3>
            <p>{note}</p>
          </div>
          <Link className="ops-ribbon__link" to={ADMIN_SYSTEM_PATH} viewTransition>
            Ver operación
          </Link>
        </div>
        {chips.length > 0 || breaker ? (
          <ul className="ops-ribbon__chips">
            {chips.map((chip) => (
              <li key={chip}>{chip}</li>
            ))}
            {breaker ? <li>{breaker}</li> : null}
          </ul>
        ) : null}
      </article>
    </section>
  )
}

function AdminHubSection({ title, columns = 3, children }: AdminHubSectionProps) {
  return (
    <section className="admin-hub__section" aria-label={title}>
      <h2 className="admin-hub__section-title">{title}</h2>
      <div className={`admin-hub__grid admin-hub__grid--cols-${columns}`}>{children}</div>
    </section>
  )
}

export function AdminHome() {
  const packagesQuery = useQuery({
    queryKey: queryKeys.packages.search({ page: 0, size: 1 }),
    queryFn: () => searchPackages({ page: 0, size: 1 }),
  })
  const flightsQuery = useQuery({
    queryKey: queryKeys.flights.search({}),
    queryFn: () => listFlights(),
  })
  const hotelsQuery = useQuery({
    queryKey: queryKeys.hotels.all,
    queryFn: listHotels,
  })
  const agenciesQuery = useQuery({
    queryKey: queryKeys.agencies,
    queryFn: listAgencies,
  })
  const usersQuery = useQuery({
    queryKey: countQuery('users'),
    queryFn: () => getAdminUsers(0, 1),
  })
  const favoritesQuery = useQuery({
    queryKey: countQuery('favorites'),
    queryFn: () => getAdminFavorites(0, 1),
  })
  const reviewsQuery = useQuery({
    queryKey: countQuery('reviews'),
    queryFn: () => getAdminReviews(0, 1),
  })
  const purchasesQuery = useQuery({
    queryKey: countQuery('purchases'),
    queryFn: () => getAdminPurchases(0, 1),
  })
  const reportsQuery = useQuery({
    queryKey: ['admin', 'reports'],
    queryFn: getAdminReports,
  })
  const systemQuery = useQuery({
    queryKey: ['admin', 'system'],
    queryFn: getAdminSystem,
    staleTime: 5_000,
    refetchInterval: 15_000,
    refetchOnWindowFocus: false,
  })

  const readings = [packagesQuery, flightsQuery, hotelsQuery, agenciesQuery, usersQuery, favoritesQuery, reviewsQuery, purchasesQuery, reportsQuery, systemQuery]
  const activeAgencies = agenciesQuery.data?.filter((agency) => agency.active !== false).length
  const agencyNote =
    activeAgencies === undefined
      ? undefined
      : `${activeAgencies} ${activeAgencies === 1 ? 'activa' : 'activas'}`
  const reports = reportPreview(reportsQuery.data, reportsQuery.isError)

  return (
    <section className="page" data-testid="admin-hub">
      <header className="admin-hero-intro">
        <div className="catalog__intro">
          <p className="catalog__eyebrow">Panel de control</p>
          <h1 className="page__title">Administración</h1>
          <p className="catalog__muted">Cargá el catálogo, mirá la operación y consultá la actividad desde acá.</p>
        </div>
        <div className="admin-hub__refresh">
          <p>
            <span className="admin-ops__live-dot" aria-hidden="true" />{' '}
            {systemQuery.data
              ? `Última lectura operativa: ${new Date(systemQuery.data.capturedAt).toLocaleString('es-AR')}`
              : 'Leyendo la actividad del sistema…'}
          </p>
          <Button type="button" variant="ghost" disabled={readings.some((query) => query.isFetching)} onClick={() => { void Promise.all(readings.map((query) => query.refetch())) }}>Actualizar panel</Button>
        </div>
      </header>
      {readings.some((query) => query.isError) ? <p className="catalog__error" role="alert">Algunas lecturas no pudieron actualizarse. Los datos disponibles conservan su última lectura; podés reintentar con Actualizar panel.</p> : null}
      <div className="admin-hub">
        <AdminAttention snapshot={systemQuery.data} />
        <OpsRibbon
          snapshot={systemQuery.data}
          failed={systemQuery.isError}
          pending={systemQuery.isPending}
        />
        <KpiStrip snapshot={systemQuery.data} />
        <AdminHubSection title="Catálogo">
          <AdminCard
            id="packages"
            index={0}
            kicker="Producto"
            title="Paquetes"
            description="Cargá, editá y eliminá paquetes de cualquier agencia."
            count={packagesQuery.data?.totalElements}
            countLabel="paquetes"
            links={[
              { to: ADMIN_PACKAGES_PATH, label: 'Gestionar paquetes' },
              { to: `${ADMIN_PACKAGES_PATH}?new=1`, label: 'Nuevo paquete' },
            ]}
          />
          <AdminCard
            id="flights"
            index={1}
            kicker="Itinerarios"
            title="Vuelos"
            description="Cargá los viajes que después se asocian a los paquetes."
            count={flightsQuery.data?.length}
            countLabel="vuelos"
            links={[{ to: ADMIN_FLIGHTS_PATH, label: 'Gestionar vuelos' }]}
          />
          <AdminCard
            id="hotels"
            index={2}
            kicker="Hospedaje"
            title="Hoteles"
            description="Administrá el catálogo de hoteles por ciudad."
            count={hotelsQuery.data?.length}
            countLabel="hoteles"
            links={[
              { to: ADMIN_HOTELS_PATH, label: 'Gestionar hoteles' },
              { to: ADMIN_HOTEL_NEW_PATH, label: 'Nuevo hotel' },
            ]}
          />
        </AdminHubSection>

        <AdminHubSection title="Acceso y organización">
          <AdminCard
            id="users"
            index={3}
            kicker="Cuentas"
            title="Usuarios y vendedores"
            description="Creá cuentas, asigná roles y agencias, y habilitá o deshabilitá usuarios."
            count={usersQuery.data?.totalElements}
            countLabel="usuarios"
            links={[{ to: ADMIN_USERS_PATH, label: 'Gestionar usuarios' }]}
          />
          <AdminCard
            id="agencies"
            index={4}
            kicker="Red comercial"
            title="Agencias"
            description="Creá agencias y actualizá sus datos para organizar vendedores y paquetes."
            count={agenciesQuery.isError ? undefined : agenciesQuery.data?.length}
            countLabel="agencias"
            note={agencyNote}
            links={[{ to: ADMIN_AGENCIES_PATH, label: 'Gestionar agencias' }]}
          />
          <AdminCard
            id="sales"
            index={5}
            kicker="Operaciones"
            title="Ventas"
            description="Consultá las ventas de todas las agencias y el detalle de cada compra."
            count={purchasesQuery.data?.totalElements}
            countLabel="compras"
            links={[{ to: ADMIN_SALES_PATH, label: 'Consultar ventas' }]}
          />
        </AdminHubSection>

        <AdminHubSection title="Inteligencia" columns={3}>
          <AdminCard index={6} id="audit" showCount={false} kicker="Trazabilidad" title="Auditoría de actividad" description="Seguí altas, cambios, bajas y operaciones rechazadas con usuario, fecha, recurso e identificadores de seguimiento." count={undefined} countLabel="Historial persistente" links={[{ to: '/admin/audit', label: 'Consultar auditoría' }]} />
          <AdminCard
            id="reports"
            index={7}
            showCount={false}
            kicker="Rankings"
            title="Reportes Top 5"
            description="Compradores, agencias y destinos con más actividad y destinos mejor puntuados."
            count={undefined}
            countLabel="Actividad del sistema"
            note={reports.note}
            preview={reports.preview}
            links={[{ to: '/admin/reports', label: 'Ver reportes' }]}
          />
          <AdminCard
            id="queries"
            index={8}
            showCount={false}
            kicker="Sólo lectura"
            title="Consultas del sistema"
            description="Consultá usuarios, favoritos, reseñas y compras sin modificar sus datos."
            count={undefined}
            countLabel="Exploración de datos"
            preview={[
              listPreview('Usuarios', usersQuery.data?.totalElements, usersQuery.isError),
              listPreview('Favoritos', favoritesQuery.data?.totalElements, favoritesQuery.isError),
              listPreview('Reseñas', reviewsQuery.data?.totalElements, reviewsQuery.isError),
              listPreview('Compras', purchasesQuery.data?.totalElements, purchasesQuery.isError),
            ]}
            links={[
              { to: '/admin/queries/users', label: 'Usuarios' },
              { to: '/admin/favorites', label: 'Favoritos' },
              { to: '/admin/reviews', label: 'Reseñas' },
              { to: '/admin/purchases', label: 'Compras' },
            ]}
          />
        </AdminHubSection>
      </div>
    </section>
  )
}
