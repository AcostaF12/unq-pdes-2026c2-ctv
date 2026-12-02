import { apiClient } from './client'
import type { PagedResult } from './packages'

export interface AuditEvent {
  id: number
  at: string
  actor: string
  role: string
  resource: string
  action: string
  entityId: number | null
  targetName: string | null
  method: string
  route: string
  status: number
  outcome: string
  durationMillis: number
  requestId: string
  traceId: string | null
  details: string | null
}

export interface AuditFilters {
  resource?: string
  actor?: string
  outcome?: string
  entityId?: number
  correlation?: string
  from?: string
  to?: string
  page: number
  size: number
}

export interface AuditBreakdown { key: string; total: number; errors: number }

export interface AuditPage extends PagedResult<AuditEvent> {
  capturedAt: string
  failedWritesSinceStart: number
  insights: { resources: AuditBreakdown[]; actors: AuditBreakdown[] }
  summary: { total: number; succeeded: number; rejected: number; denied: number; errors: number; averageMillis: number | null }
}

export async function getAdminAudit(filters: AuditFilters): Promise<AuditPage> {
  const { data } = await apiClient.get<AuditPage>('/admin/audit', { params: filters })
  return data
}
