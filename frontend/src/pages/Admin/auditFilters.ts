import type { AuditFilters } from '../../api/audit'

export const AUDIT_RESOURCES = {
  packages: 'Paquetes', purchases: 'Compras', hotels: 'Hoteles', flights: 'Vuelos',
  agencies: 'Agencias', users: 'Usuarios y perfiles', favorites: 'Favoritos', reviews: 'Reseñas',
} as const
export const AUDIT_OUTCOMES = { SUCCESS: 'Completadas', REJECTED: 'Rechazadas', DENIED: 'Acceso denegado', ERROR: 'Fallos técnicos' } as const
export const AUDIT_ACTIONS: Record<string, string> = {
  create: 'Alta', update: 'Modificación', delete: 'Eliminación', publish: 'Publicación', archive: 'Archivo',
  cancel: 'Cancelación', change_status: 'Cambio de estado', password_change: 'Cambio de contraseña',
}
export interface AuditDraft { resource: string; actor: string; outcome: string; entityId: string; correlation: string; from: string; to: string }
export const EMPTY_AUDIT: AuditDraft = { resource: '', actor: '', outcome: '', entityId: '', correlation: '', from: '', to: '' }

export function auditDraft(params: URLSearchParams): AuditDraft {
  return Object.fromEntries(Object.keys(EMPTY_AUDIT).map((name) => [name, params.get(name) ?? ''])) as unknown as AuditDraft
}

function day(value: string, offset = 0): string | undefined {
  if (!value) return undefined
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Ingresá fechas válidas para el período.')
  const [year, month, date] = value.split('-').map(Number)
  const local = new Date(year, month - 1, date)
  if (local.getFullYear() !== year || local.getMonth() !== month - 1 || local.getDate() !== date) throw new Error('Ingresá fechas válidas para el período.')
  local.setDate(local.getDate() + offset)
  return local.toISOString()
}

export function auditQuery(params: URLSearchParams): { filters?: AuditFilters; error?: string } {
  const draft = auditDraft(params)
  try {
    if (draft.actor.trim().length > 60 || draft.correlation.trim().length > 64) throw new Error('El usuario o identificador supera el largo permitido.')
    if (draft.resource && !Object.hasOwn(AUDIT_RESOURCES, draft.resource)) throw new Error('Recurso de auditoría inválido.')
    if (draft.outcome && !Object.hasOwn(AUDIT_OUTCOMES, draft.outcome)) throw new Error('Resultado de auditoría inválido.')
    if (draft.from && draft.to && draft.from > draft.to) throw new Error('La fecha desde debe ser anterior o igual a la fecha hasta.')
    if (draft.entityId && (!/^\d+$/.test(draft.entityId) || !Number.isSafeInteger(Number(draft.entityId)) || Number(draft.entityId) <= 0)) throw new Error('Ingresá un id de recurso positivo.')
    const page = Number(params.get('page') ?? '0')
    if (!Number.isSafeInteger(page) || page < 0 || page > 1000000) throw new Error('Página de auditoría inválida.')
    return { filters: {
      page, size: 20,
      ...(draft.resource ? { resource: draft.resource } : {}),
      ...(draft.actor.trim() ? { actor: draft.actor.trim() } : {}),
      ...(draft.outcome ? { outcome: draft.outcome } : {}),
      ...(draft.entityId ? { entityId: Number(draft.entityId) } : {}),
      ...(draft.correlation.trim() ? { correlation: draft.correlation.trim() } : {}),
      ...(draft.from ? { from: day(draft.from) } : {}),
      ...(draft.to ? { to: day(draft.to, 1) } : {}),
    } }
  } catch (error) { return { error: (error as Error).message } }
}

export function auditParams(draft: AuditDraft): URLSearchParams {
  return new URLSearchParams(Object.entries(draft).map(([key, value]) => [key, value.trim()]).filter(([, value]) => value))
}
