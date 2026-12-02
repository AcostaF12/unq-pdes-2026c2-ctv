import type { AuditEvent } from '../../api/audit'

function cell(value: string | number | null): string {
  let text = String(value ?? '')
  // Prevent spreadsheet formula execution when an actor-controlled name is exported.
  if (/^(?:\s*[=+\-@]|[\t\r])/.test(text)) text = `'${text}`
  return `"${text.replace(/"/g, '""')}"`
}

export function auditCsv(events: AuditEvent[]): string {
  const headers = ['Fecha UTC', 'Usuario', 'Rol', 'Recurso', 'Acción', 'ID recurso', 'Nombre', 'Resultado', 'HTTP', 'Duración ms', 'Solicitud', 'Traza', 'Detalle']
  return '\uFEFF' + [headers, ...events.map((event) => [event.at, event.actor, event.role, event.resource, event.action, event.entityId, event.targetName, event.outcome, event.status, event.durationMillis, event.requestId, event.traceId, event.details])]
    .map((row) => row.map(cell).join(',')).join('\r\n')
}
