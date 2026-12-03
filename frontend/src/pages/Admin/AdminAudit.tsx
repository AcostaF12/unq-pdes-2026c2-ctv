import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import { getAdminAudit, type AuditBreakdown, type AuditEvent } from '../../api/audit'
import { getApiErrorMessage } from '../../api/errors'
import { Button } from '../../components/Button/Button'
import { EmptyState } from '../../components/EmptyState/EmptyState'
import { Input } from '../../components/Input/Input'
import { Select } from '../../components/Select/Select'
import { Pagination } from '../../components/Pagination/Pagination'
import { ListSkeleton } from '../../components/ListSkeleton/ListSkeleton'
import { roleLabel } from '../../auth/roles'
import { AUDIT_ACTIONS, AUDIT_OUTCOMES, AUDIT_RESOURCES, auditDraft, auditParams, auditQuery, type AuditDraft } from './auditFilters'
import { auditCsv } from './auditExport'
import { formatMillis } from './domainLabels'
import { requestLogLink, traceLinks } from './observability'
import './admin.css'
import './AdminAudit.css'

const dateFormat = new Intl.DateTimeFormat('es-AR', { dateStyle: 'short', timeStyle: 'medium' })
function when(value: string): string { const date = new Date(value); return Number.isNaN(date.getTime()) ? value : dateFormat.format(date) }
function label(values: Record<string, string>, value: string): string { return values[value] ?? value }

function AuditFilterForm({ initial, onApply }: { initial: AuditDraft; onApply: (params: URLSearchParams) => void }) {
  const [draft, setDraft] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  const update = (key: keyof AuditDraft, value: string) => setDraft((current) => ({ ...current, [key]: value }))
  const submit = (event: FormEvent) => {
    event.preventDefault()
    const params = auditParams(draft)
    const result = auditQuery(params)
    if (result.error) { setError(result.error); return }
    setError(null)
    onApply(params)
  }
  return <form className="audit-filters" aria-label="Filtros de auditoría" onSubmit={submit} noValidate>
    <div className="audit-filters__grid">
      <Select label="Recurso" value={draft.resource} onChange={(e) => update('resource', e.target.value)}>
        <option value="">Todos los recursos</option>{Object.entries(AUDIT_RESOURCES).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
      </Select>
      <Input label="Usuario exacto" maxLength={60} value={draft.actor} onChange={(e) => update('actor', e.target.value)} placeholder="Ej. admin" />
      <Select label="Resultado" value={draft.outcome} onChange={(e) => update('outcome', e.target.value)}>
        <option value="">Todos los resultados</option>{Object.entries(AUDIT_OUTCOMES).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
      </Select>
      <Input label="ID del recurso" type="number" min={1} step={1} value={draft.entityId} onChange={(e) => update('entityId', e.target.value)} />
      <Input label="Desde" type="date" max={draft.to || undefined} value={draft.from} onChange={(e) => update('from', e.target.value)} />
      <Input label="Hasta" type="date" min={draft.from || undefined} value={draft.to} onChange={(e) => update('to', e.target.value)} />
      <Input label="ID de solicitud o traza" maxLength={64} value={draft.correlation} onChange={(e) => update('correlation', e.target.value)} />
    </div>
    {error ? <p role="alert" className="catalog__error">{error}</p> : null}
    <div className="page__actions"><Button type="submit">Buscar actividad</Button><Button type="button" variant="ghost" onClick={() => onApply(new URLSearchParams())}>Limpiar filtros</Button></div>
  </form>
}

function resourceLink(event: AuditEvent): string | null {
  if (!event.entityId || event.outcome !== 'SUCCESS' || event.action === 'delete') return null
  switch (event.resource) {
    case 'packages': return `/trips/${event.entityId}`
    case 'purchases': return `/admin/sales/${event.entityId}`
    case 'hotels': return `/hotels/${event.entityId}`
    case 'users': return '/admin/users'
    case 'agencies': return '/admin/agencies'
    case 'flights': return '/admin/flights'
    default: return null
  }
}

function EventTracking({ event }: { event: AuditEvent }) {
  const [notice, setNotice] = useState<string | null>(null)
  const target = resourceLink(event)
  const traces = event.traceId ? traceLinks(event.traceId, event.at) : null
  return <details className="audit-tracking">
    <summary>Ver seguimiento</summary>
    <div className="audit-tracking__body">
      <p><strong>{event.method}</strong> <code>{event.route}</code> · HTTP {event.status}</p>
      {event.details ? <p>{event.details}</p> : null}
      <dl><dt>Solicitud</dt><dd><code>{event.requestId}</code></dd><dt>Traza</dt><dd><code>{event.traceId ?? 'Sin identificador de traza'}</code></dd></dl>
      <div className="page__actions">
        <Button type="button" variant="ghost" onClick={async () => {
          try {
            if (!navigator.clipboard) throw new Error('clipboard unavailable')
            await navigator.clipboard.writeText(event.requestId)
            setNotice('Identificador copiado.')
          } catch { setNotice('No pudimos copiarlo. Podés seleccionar el identificador de solicitud.') }
        }}>Copiar solicitud</Button>
        <a href={requestLogLink(event.requestId, event.at)} target="_blank" rel="noreferrer">Logs de la solicitud</a>
        {traces ? <a href={traces.spans} target="_blank" rel="noreferrer">Abrir traza</a> : null}
        {target ? <Link to={target}>Ver recurso</Link> : null}
        {event.entityId ? <Link to={`/admin/audit?resource=${encodeURIComponent(event.resource)}&entityId=${event.entityId}`}>Historial del recurso</Link> : null}
      </div>
      {notice ? <p role="status">{notice}</p> : null}
    </div>
  </details>
}

function Distribution({ title, rows, labels, onChoose }: { title: string; rows: AuditBreakdown[]; labels?: Record<string, string>; onChoose: (key: string) => void }) {
  const max = Math.max(1, ...rows.map((row) => row.total))
  return <article><h2>{title}</h2>{rows.length ? <ul>{rows.map((row) => <li key={row.key}>
    <button type="button" onClick={() => onChoose(row.key)}><span>{labels ? label(labels, row.key) : row.key === 'anonymous' ? 'Sin sesión' : `@${row.key}`}</span><strong>{row.total} operaciones · {row.errors} fallos</strong></button>
    <span className="audit-distribution__track" aria-hidden="true"><span style={{ width: `${Math.max(0, row.total) / max * 100}%` }} /></span>
  </li>)}</ul> : <p>Sin actividad para este período.</p>}</article>
}

export function AdminAudit() {
  const [params, setParams] = useSearchParams()
  const [live, setLive] = useState(false)
  const parsed = auditQuery(params)
  const query = useQuery({
    queryKey: ['admin', 'audit', parsed.filters],
    queryFn: () => getAdminAudit(parsed.filters!),
    enabled: Boolean(parsed.filters),
    staleTime: 5_000,
    refetchInterval: live ? 15_000 : false,
    refetchOnWindowFocus: false,
  })
  const data = parsed.filters ? query.data : undefined
  const stats = data?.summary
  const exportPage = () => {
    if (!data) return
    const url = URL.createObjectURL(new Blob([auditCsv(data.content)], { type: 'text/csv;charset=utf-8' }))
    const anchor = document.createElement('a')
    anchor.href = url; anchor.download = `auditoria-pagina-${data.page + 1}.csv`
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(url), 1_000)
  }
  return <section className="page admin-audit">
    <header className="audit-heading"><div><p className="catalog__eyebrow">Control y seguimiento</p><h1 className="page__title">Auditoría de actividad</h1>
      <p className="catalog__muted">Quién operó, qué recurso afectó y cómo terminó. Historial persistente desde la activación de la auditoría.</p></div>
      <div className="page__actions"><Button type="button" variant="ghost" aria-pressed={live} onClick={() => setLive((current) => !current)}>{live ? 'Pausar seguimiento' : 'Seguir en vivo'}</Button>
        <Button type="button" disabled={query.isFetching || !parsed.filters} onClick={() => void query.refetch()}>Actualizar auditoría</Button></div>
    </header>
    <AuditFilterForm key={params.toString()} initial={auditDraft(params)} onApply={(next) => setParams(next)} />
    {parsed.error ? <p role="alert" className="catalog__error">{parsed.error}</p> : null}
    {query.isError && parsed.filters ? <div role="alert" className="audit-warning">{getApiErrorMessage(query.error) ?? 'No pudimos actualizar la auditoría.'}{data ? ' Se conserva la última lectura disponible.' : ''}<Button type="button" variant="ghost" onClick={() => void query.refetch()}>Reintentar auditoría</Button></div> : null}
    {(data?.failedWritesSinceStart ?? 0) > 0 ? <p role="alert" className="audit-warning">No se pudieron guardar {data!.failedWritesSinceStart} registros de auditoría desde el inicio de este proceso. Consultá los logs; el historial de ese período puede estar incompleto.</p> : null}
    {stats ? <dl className="audit-metrics" aria-label="Resumen de toda la búsqueda">
      {[['Operaciones', stats.total], ['Completadas', stats.succeeded], ['Rechazadas', stats.rejected], ['Acceso denegado', stats.denied], ['Fallos técnicos', stats.errors], ['Duración media', formatMillis(stats.averageMillis)]].map(([title, value]) => <div key={title}><dt>{title}</dt><dd>{value}</dd></div>)}
    </dl> : null}
    {data?.insights ? <section className="audit-distribution" aria-label="Distribución de toda la búsqueda">
      <Distribution title="Recursos con más actividad" rows={data.insights.resources} labels={AUDIT_RESOURCES} onChoose={(resource) => { const next = new URLSearchParams(params); next.set('resource', resource); next.delete('page'); setParams(next) }} />
      <Distribution title="Usuarios con más actividad" rows={data.insights.actors} onChoose={(actor) => { const next = new URLSearchParams(params); next.set('actor', actor); next.delete('page'); setParams(next) }} />
    </section> : null}
    <div className="audit-reading"><p role="status">{data ? `Lectura: ${when(data.capturedAt)} · ${data.totalElements} operaciones coincidentes · ${live ? 'Actualización cada 15 segundos' : 'Actualización manual'}` : 'Fechas mostradas en tu zona horaria.'}</p>
      <Button type="button" variant="ghost" disabled={!data?.content.length || query.isFetching} onClick={exportPage}>Exportar esta página</Button></div>
    {query.isPending && parsed.filters ? <ListSkeleton variant="rows" count={4} label="Cargando auditoría" /> : null}
    {data?.content.length === 0 ? <EmptyState title="Sin actividad para estos filtros" message="Las altas, modificaciones, bajas y operaciones rechazadas se registran a medida que ocurren." /> : null}
    {data && data.content.length > 0 ? <div className="admin-table-wrap" aria-busy={query.isFetching} role="region" aria-label="Historial de auditoría" tabIndex={0}>
      <table className="admin-table audit-table"><caption>Operaciones de la más reciente a la más antigua. Totales sobre toda la búsqueda.</caption>
        <thead><tr><th scope="col">Fecha y usuario</th><th scope="col">Operación y recurso</th><th scope="col">Resultado</th><th scope="col">Duración</th><th scope="col">Seguimiento</th></tr></thead>
        <tbody>{data.content.map((event) => <tr key={event.id}>
          <td><time dateTime={event.at}>{when(event.at)}</time><strong className="audit-table__actor">{event.actor === 'anonymous' ? 'Sin sesión' : `@${event.actor}`}</strong><span className="catalog__muted">{event.role === 'ANONYMOUS' ? 'Sin autenticar' : roleLabel(event.role)}</span></td>
          <td><strong>{label(AUDIT_ACTIONS, event.action)} · {label(AUDIT_RESOURCES, event.resource)}</strong><p>{event.targetName ?? (event.entityId ? `Recurso #${event.entityId}` : 'Operación sin recurso confirmado')}{event.targetName && event.entityId ? ` · #${event.entityId}` : ''}</p></td>
          <td><span className={`audit-result audit-result--${event.outcome.toLowerCase()}`}>{label(AUDIT_OUTCOMES, event.outcome)}</span><span className="audit-table__http">HTTP {event.status}</span></td>
          <td>{formatMillis(event.durationMillis)}</td><td><EventTracking event={event} /></td>
        </tr>)}</tbody>
      </table></div> : null}
    {data ? <Pagination page={data.page} totalPages={data.totalPages} onPageChange={(page) => { const next = new URLSearchParams(params); if (page) next.set('page', String(page)); else next.delete('page'); setParams(next) }} /> : null}
    <p className="catalog__muted audit-scope">Se registran operaciones de escritura y sus resultados. El detalle muestra campos de seguimiento permitidos. El CSV incluye solo la página visible; las fechas exportadas están en UTC.</p>
  </section>
}
