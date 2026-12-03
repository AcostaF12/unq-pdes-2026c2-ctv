import type { CSSProperties } from 'react'
import type {
  AdminBusinessTotals,
  AdminDomainSnapshot,
  AdminFlow,
  AdminOperation,
  AdminSalesRanking,
} from '../../api/admin'
import { Link } from 'react-router-dom'
import {
  flowLabel,
  formatMillis,
  formatMoney,
  formatShare,
  outcomeLabel,
  outcomeTone,
  stepLabel,
} from './domainLabels'
import { domainDashboardHref, traceLinks } from './observability'
import { formatMetric } from './systemLabels'
import './AdminDomain.css'

const timeFormat = new Intl.DateTimeFormat('es-AR', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
})

function timeLabel(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : timeFormat.format(date)
}

function barWidth(value: number, max: number): string {
  return max <= 0 ? '0%' : `${Math.min(value / max, 1) * 100}%`
}

function Ranking({ title, rows }: { title: string; rows: AdminSalesRanking[] }) {
  const max = Math.max(...rows.map((row) => row.sales), 1)
  return (
    <div className="admin-domain__ranking">
      <h3>{title}</h3>
      {rows.length === 0 ? (
        <p className="admin-ops__empty">Todavía no hay compras vigentes.</p>
      ) : (
        <ol className="admin-ops__bars" aria-label={title}>
          {rows.map((row) => (
            <li key={row.name}>
              <span>{row.name}</span>
              <span className="admin-ops__bars-track" aria-hidden="true">
                <span style={{ width: barWidth(row.sales, max) }} />
              </span>
              <strong>
                {formatMetric(row.sales)} · {formatMoney(row.revenue)}
              </strong>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

function BusinessPanel({ business }: { business: AdminBusinessTotals | null }) {
  if (business === null) {
    return (
      <section className="admin-ops__panel admin-ops__span" aria-labelledby="admin-domain-business">
        <h2 id="admin-domain-business">Negocio</h2>
        <p className="admin-ops__empty">La base todavía no respondió los totales. Se vuelve a leer sola.</p>
      </section>
    )
  }
  const purchases = business.activePurchases + business.cancelledPurchases
  return (
    <section className="admin-ops__panel admin-ops__span" aria-labelledby="admin-domain-business">
      <header className="admin-ops__panel-head">
        <h2 id="admin-domain-business">Negocio</h2>
        <p>
          Totales de la base a las {timeLabel(business.capturedAt)}. No dependen de cuándo arrancó el proceso y se
          releen cada 15 segundos.
        </p>
      </header>
      <dl className="admin-ops__stats" aria-label="Totales del negocio">
        <div>
          <dt>Compras vigentes</dt>
          <dd>{formatMetric(business.activePurchases)}</dd>
        </div>
        <div>
          <dt>Ingresos</dt>
          <dd>{formatMoney(business.revenue)}</dd>
        </div>
        <div>
          <dt>Compras en 24 h</dt>
          <dd>{formatMetric(business.purchasesLastDay)}</dd>
        </div>
        <div>
          <dt>Ingresos en 24 h</dt>
          <dd>{formatMoney(business.revenueLastDay)}</dd>
        </div>
        <div>
          <dt>Canceladas</dt>
          <dd>
            {formatMetric(business.cancelledPurchases)}
            <small>{formatShare(business.cancelledPurchases, purchases)} de las compras</small>
          </dd>
        </div>
        <div>
          <dt>Paquetes publicados</dt>
          <dd>
            {formatMetric(business.publishedPackages)}
            <small>
              {formatMetric(business.archivedPackages)} archivados · {formatMetric(business.hiddenPackages)} ocultos
            </small>
          </dd>
        </div>
        <div>
          <dt>Compradores</dt>
          <dd>
            {formatMetric(business.buyers)}
            <small>
              {formatMetric(business.activeAgencies)} agencias activas · {formatMetric(business.hotels)} hoteles
            </small>
          </dd>
        </div>
        <div>
          <dt>Puntaje promedio</dt>
          <dd>
            {business.averageScore === null ? '—' : formatMetric(business.averageScore)}
            <small>
              {formatMetric(business.reviews)} reseñas · {formatMetric(business.favorites)} favoritos
            </small>
          </dd>
        </div>
      </dl>
      <div className="admin-domain__pair">
        <Ranking title="Agencias que más venden" rows={business.topAgencies} />
        <Ranking title="Destinos más vendidos" rows={business.topDestinations} />
      </div>
      <a className="admin-domain__link" href={domainDashboardHref()} target="_blank" rel="noreferrer">
        Ver la evolución en el dashboard de negocio
      </a>
    </section>
  )
}

function FlowPanel({ id, title, flow }: { id: string; title: string; flow: AdminFlow }) {
  const completed = flow.outcomes.find((item) => item.outcome === 'completed')?.count ?? 0
  const seen = flow.outcomes.filter((item) => item.count > 0)
  const slowest = Math.max(...flow.steps.map((step) => step.p95Millis ?? step.meanMillis ?? 0), 1)
  return (
    <div className="admin-domain__flow">
      <h3 id={id}>{title}</h3>
      <dl className="admin-ops__live" aria-labelledby={id}>
        <div>
          <dt>Intentos</dt>
          <dd>{formatMetric(flow.total)}</dd>
        </div>
        <div>
          <dt>Completadas</dt>
          <dd>{formatMetric(completed)}</dd>
        </div>
        <div>
          <dt>Terminan bien</dt>
          <dd>{formatShare(completed, flow.total)}</dd>
        </div>
      </dl>
      {seen.length === 0 ? (
        <p className="admin-ops__empty">Sin intentos desde que arrancó el proceso.</p>
      ) : (
        <>
          <div className="admin-domain__stacked" aria-hidden="true">
            {seen.map((item) => (
              <span
                key={item.outcome}
                className={`admin-domain__stacked-seg admin-domain__stacked-seg--${outcomeTone(item.outcome)}`}
                style={{ width: barWidth(item.count, flow.total) }}
                title={`${outcomeLabel(item.outcome)}: ${formatShare(item.count, flow.total)}`}
              />
            ))}
          </div>
          <ul className="admin-ops__bars admin-domain__outcomes" aria-label={`${title}: cómo terminaron`}>
            {seen.map((item) => (
              <li key={item.outcome} data-tone={outcomeTone(item.outcome)}>
                <span>{outcomeLabel(item.outcome)}</span>
                <span className="admin-ops__bars-track" aria-hidden="true">
                  <span style={{ width: barWidth(item.count, flow.total) }} />
                </span>
                <strong>
                  {formatMetric(item.count)} · {formatShare(item.count, flow.total)}
                </strong>
              </li>
            ))}
          </ul>
        </>
      )}
      <h4>Tiempo por paso (p95)</h4>
      <ol className="admin-ops__bars" aria-label={`${title}: tiempo por paso`}>
        {flow.steps.map((step) => (
          <li key={step.step}>
            <span>{stepLabel(step.step)}</span>
            <span className="admin-ops__bars-track" aria-hidden="true">
              <span style={{ width: barWidth(step.p95Millis ?? step.meanMillis ?? 0, slowest) }} />
            </span>
            <strong title={`Promedio ${formatMillis(step.meanMillis)} en ${formatMetric(step.count)} veces`}>
              {formatMillis(step.p95Millis ?? step.meanMillis)}
            </strong>
          </li>
        ))}
      </ol>
    </div>
  )
}

function ConcurrencyPanel({ domain }: { domain: AdminDomainSnapshot }) {
  const { flightCalls, compensations, searches } = domain
  const queued = flightCalls.queued ?? 0
  return (
    <section className="admin-ops__panel admin-ops__span" aria-labelledby="admin-domain-concurrency">
      <header className="admin-ops__panel-head">
        <h2 id="admin-domain-concurrency">Concurrencia de la compra</h2>
        <p>
          Lo que está pasando ahora. Cada compra reserva primero el vuelo de menor id; las compensaciones y
          cancelaciones usan el pool hacia vuelos.
        </p>
      </header>
      <dl className="admin-ops__stats" aria-label="Concurrencia de la compra">
        <div>
          <dt>Compras en curso</dt>
          <dd>{formatMetric(domain.purchasesInFlight)}</dd>
        </div>
        <div>
          <dt>Llamadas a vuelos</dt>
          <dd>
            {formatMetric(flightCalls.active)}
            {flightCalls.max === null ? '' : ` / ${formatMetric(flightCalls.max)}`}
            <small>
              {flightCalls.active != null && flightCalls.max
                ? `${Math.round((flightCalls.active / flightCalls.max) * 100)}% de capacidad ocupada`
                : 'hilos ocupados'}
            </small>
          </dd>
        </div>
        <div className={queued > 0 ? 'admin-ops__stat--hot' : undefined}>
          <dt>En cola</dt>
          <dd>
            {formatMetric(flightCalls.queued)}
            <small>llamadas esperando un hilo</small>
          </dd>
        </div>
        <div className={compensations.failed > 0 ? 'admin-ops__stat--hot' : undefined}>
          <dt>Asientos devueltos</dt>
          <dd>
            {formatMetric(compensations.succeeded)}
            <small>
              {compensations.failed > 0
                ? `${formatMetric(compensations.failed)} no se pudieron devolver`
                : 'por compras que no terminaron'}
            </small>
          </dd>
        </div>
        <div>
          <dt>Búsquedas</dt>
          <dd>{formatMetric(searches.total)}</dd>
        </div>
        <div>
          <dt>Sin resultados</dt>
          <dd>
            {formatMetric(searches.empty)}
            <small>{formatShare(searches.empty, searches.total)} de las búsquedas</small>
          </dd>
        </div>
        <div>
          <dt>p95 de la búsqueda</dt>
          <dd>{formatMillis(searches.p95Millis)}</dd>
        </div>
      </dl>
    </section>
  )
}

function stepsLine(steps: Record<string, number>): string {
  const parts = Object.entries(steps).map(([step, millis]) => `${stepLabel(step)} ${formatMillis(millis)}`)
  return parts.length === 0 ? '—' : parts.join(' · ')
}

function subject(operation: AdminOperation): string {
  const name = operation.packageName ?? (operation.packageId === null ? null : `Paquete ${operation.packageId}`)
  const purchase = operation.purchaseId === null ? null : `compra ${operation.purchaseId}`
  return [name, purchase].filter((part) => part !== null).join(' · ') || '—'
}

function TraceLinks({ operation }: { operation: AdminOperation }) {
  if (operation.traceId === null) {
    return <>—</>
  }
  const links = traceLinks(operation.traceId, operation.at)
  const what = `${flowLabel(operation.flow).toLowerCase()} de las ${timeLabel(operation.at)}`
  return (
    <span className="admin-domain__trace">
      <code className="admin-domain__trace-id" title={`X-Trace-Id: ${operation.traceId}`}>
        {operation.traceId.slice(0, 8)}
      </code>
      <a href={links.spans} target="_blank" rel="noreferrer" aria-label={`Traza de la ${what}`}>
        Traza
      </a>
      <a href={links.logs} target="_blank" rel="noreferrer" aria-label={`Logs de la ${what}`}>
        Logs
      </a>
    </span>
  )
}

function TrailPanel({ recent }: { recent: AdminOperation[] }) {
  return (
    <section className="admin-ops__panel" aria-labelledby="admin-domain-trail">
      <header className="admin-ops__panel-head">
        <h2 id="admin-domain-trail">Últimas operaciones</h2>
        <p>
          Cada compra y cada cancelación es una sola traza: el mismo id está en los spans de Zipkin, en los logs de
          Kibana y en el encabezado X-Trace-Id de la respuesta. En la VM Zipkin guarda una de cada veinte.
        </p>
        <Link to="/admin/audit">Abrir historial persistente de auditoría →</Link>
      </header>
      {recent.length === 0 ? (
        <p className="admin-ops__empty">Todavía no hubo compras ni cancelaciones en este proceso.</p>
      ) : (
        <div className="admin-table-scroll">
          <table className="admin-domain__table">
            <caption>Últimas compras y cancelaciones, de la más nueva a la más vieja</caption>
            <thead>
              <tr>
                <th scope="col">Hora</th>
                <th scope="col">Operación</th>
                <th scope="col">Resultado</th>
                <th scope="col">Sobre</th>
                <th scope="col">Total</th>
                <th scope="col">Pasos</th>
                <th scope="col">Seguir</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((operation, index) => (
                <tr key={`${operation.at} ${operation.traceId ?? index}`} className="reveal" style={{ '--i': index } as CSSProperties}>
                  <td>{timeLabel(operation.at)}</td>
                  <td>
                    <span className={`admin-domain__flow-tag admin-domain__flow-tag--${operation.flow}`}>
                      {flowLabel(operation.flow)}
                    </span>
                  </td>
                  <td>
                    <span className={`admin-badge admin-badge--${outcomeTone(operation.outcome)}`}>
                      {outcomeLabel(operation.outcome)}
                    </span>
                  </td>
                  <td>{subject(operation)}</td>
                  <td>{formatMillis(operation.totalMillis)}</td>
                  <td>{stepsLine(operation.steps)}</td>
                  <td>
                    <TraceLinks operation={operation} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

export function DomainBoard({ domain }: { domain: AdminDomainSnapshot }) {
  return (
    <div className="admin-domain">
      <BusinessPanel business={domain.business} />
      <section className="admin-ops__panel" aria-labelledby="admin-domain-flows">
        <header className="admin-ops__panel-head">
          <h2 id="admin-domain-flows">Compras y cancelaciones</h2>
          <p>
            Contadas por este proceso desde que arrancó. Un sin lugar no es un error: es el lock del vuelo haciendo su
            trabajo.
          </p>
        </header>
        <div className="admin-domain__pair">
          <FlowPanel id="admin-domain-purchases" title="Compras" flow={domain.purchases} />
          <FlowPanel id="admin-domain-cancellations" title="Cancelaciones" flow={domain.cancellations} />
        </div>
      </section>
      <ConcurrencyPanel domain={domain} />
      <TrailPanel recent={domain.recent} />
    </div>
  )
}
