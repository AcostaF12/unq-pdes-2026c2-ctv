const moneyFormat = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
})
const percentFormat = new Intl.NumberFormat('es-AR', { style: 'percent', maximumFractionDigits: 1 })
const millisFormat = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 })

export type Tone = 'ok' | 'wait' | 'bad'

export function flowLabel(flow: string): string {
  switch (flow) {
    case 'purchase':
      return 'Compra'
    case 'cancellation':
      return 'Cancelación'
    default:
      return flow
  }
}

export function outcomeLabel(outcome: string): string {
  switch (outcome) {
    case 'completed':
      return 'Completada'
    case 'rejected':
      return 'Rechazada'
    case 'no_seats':
      return 'Sin lugar'
    case 'package_changed':
      return 'El paquete cambió'
    case 'already_cancelled':
      return 'Ya estaba cancelada'
    case 'departed':
      return 'El vuelo ya salió'
    case 'forbidden':
      return 'Sin permiso'
    case 'not_found':
      return 'No existe'
    case 'flights_unavailable':
      return 'Vuelos no responde'
    case 'error':
      return 'Error'
    default:
      return outcome
  }
}

/** A sold out flight or a repeated cancellation is the system saying no, not the system failing. */
export function outcomeTone(outcome: string): Tone {
  switch (outcome) {
    case 'completed':
      return 'ok'
    case 'flights_unavailable':
    case 'error':
      return 'bad'
    default:
      return 'wait'
  }
}

export function stepLabel(step: string): string {
  switch (step) {
    case 'read':
      return 'Leer el paquete'
    case 'seats':
      return 'Vender los asientos'
    case 'ticket':
      return 'Guardar la compra'
    case 'check':
      return 'Permisos y estado'
    case 'flight':
      return 'Fecha de la ida'
    case 'release':
      return 'Devolver asientos'
    case 'mark':
      return 'Marcar cancelada'
    default:
      return step
  }
}

export function formatMoney(value: number): string {
  return moneyFormat.format(value)
}

export function formatMillis(value: number | null): string {
  if (value === null || Number.isNaN(value)) {
    return '—'
  }
  return value > 0 && value < 1 ? '<1 ms' : `${millisFormat.format(value)} ms`
}

/** Null when there is nothing to divide by: 0 of 0 is not 0 %. */
export function formatShare(part: number, total: number): string {
  if (total <= 0) {
    return '—'
  }
  return percentFormat.format(part / total)
}
