import { Link } from 'react-router-dom'
import type { AdminSystemSnapshot } from '../../api/admin'
import { systemName } from './systemLabels'

export function AdminAttention({ snapshot }: { snapshot: AdminSystemSnapshot | undefined }) {
  if (!snapshot) return null
  const alerts: { id: string; title: string; detail: string; to: string; action: string; tone: string }[] = []
  const unavailable = snapshot.systems.filter((system) => system.status !== 'UP')
  for (const system of unavailable) alerts.push({ id: system.name, title: `${systemName(system.name)} requiere revisión`, detail: `Estado informado: ${system.status}. Revisá la lectura operativa antes de nuevas operaciones.`, to: '/admin/system', action: 'Ver diagnóstico', tone: 'bad' })
  if (snapshot.circuitBreaker.state === 'OPEN' && !unavailable.some((system) => system.name === 'flights')) alerts.push({ id: 'breaker', title: 'Las llamadas a vuelos están suspendidas', detail: 'El circuito está abierto después de fallos del servicio.', to: '/admin/system', action: 'Revisar vuelos', tone: 'bad' })
  if (snapshot.domain.compensations.failed > 0) alerts.push({ id: 'compensations', title: 'Compensaciones a revisar', detail: `${snapshot.domain.compensations.failed} intentos fallidos desde el inicio de este proceso. Revisá las trazas para confirmar si quedan asientos por liberar.`, to: '/admin/system', action: 'Revisar seguimiento', tone: 'bad' })
  if ((snapshot.concurrency.poolPending ?? 0) > 0 || (snapshot.domain.flightCalls.queued ?? 0) > 0) alerts.push({ id: 'waiting', title: 'Hay operaciones esperando recursos', detail: `Base de datos: ${snapshot.concurrency.poolPending ?? 'sin lectura'} en espera. Llamadas a vuelos: ${snapshot.domain.flightCalls.queued ?? 'sin lectura'} en cola.`, to: '/admin/system', action: 'Revisar capacidad', tone: 'wait' })
  if ((snapshot.domain.business?.hiddenPackages ?? 0) > 0) alerts.push({ id: 'hidden', title: 'Ofertas ocultas por agencias inactivas', detail: `${snapshot.domain.business!.hiddenPackages} ofertas publicadas no están disponibles para los compradores.`, to: '/admin/agencies', action: 'Revisar agencias', tone: 'wait' })
  return <section className="admin-attention" aria-label="Necesita atención">
    <header><div><p className="catalog__eyebrow">Prioridades</p><h2>Necesita atención</h2></div><Link to="/admin/audit?outcome=ERROR">Investigar fallos registrados →</Link></header>
    {alerts.length ? <ul>{alerts.map((alert) => <li key={alert.id} data-tone={alert.tone}><div><h3>{alert.title}</h3><p>{alert.detail}</p></div><Link to={alert.to}>{alert.action} →</Link></li>)}</ul> : <p>Sin alertas en las métricas disponibles de la última lectura.</p>}
    <p className="admin-attention__scope">El estado operativo y los contadores del proceso se actualizan con cada lectura. El historial de auditoría conserva las operaciones registradas en la base.</p>
  </section>
}
