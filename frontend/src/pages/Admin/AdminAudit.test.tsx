import { QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getAdminAudit, type AuditEvent, type AuditPage } from '../../api/audit'
import { createTestQueryClient } from '../../test/queryClient'
import { AdminAudit } from './AdminAudit'
import { auditCsv } from './auditExport'
import { auditQuery } from './auditFilters'

vi.mock('../../api/audit', () => ({ getAdminAudit: vi.fn() }))
const event: AuditEvent = { id: 1, at: '2026-11-26T12:00:00Z', actor: 'admin', role: 'ADMIN', resource: 'packages', action: 'update', entityId: 7, targetName: 'París especial', method: 'PUT', route: '/packages/{id}', status: 200, outcome: 'SUCCESS', durationMillis: 25, requestId: 'e91d5728-769d-40c5-97c8-280c334a3230', traceId: '6b10336b430040541e99f6c02ab51b9c', details: 'Precio USD 1900; publicado true' }
const page: AuditPage = { content: [event], page: 0, size: 20, totalElements: 31, totalPages: 2, capturedAt: '2026-12-02T12:00:00Z', failedWritesSinceStart: 0, insights: { resources: [], actors: [] }, summary: { total: 31, succeeded: 20, rejected: 5, denied: 4, errors: 2, averageMillis: 45 } }

function renderAudit(path = '/admin/audit') {
  const client = createTestQueryClient()
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[path]}><AdminAudit /></MemoryRouter></QueryClientProvider>)
  return client
}

beforeEach(() => { vi.resetAllMocks(); vi.mocked(getAdminAudit).mockResolvedValue(page) })

describe('auditoría del administrador', () => {
  it('shows server-side totals for the entire search and links one operation to logs and the resource', async () => {
    const user = userEvent.setup()
    renderAudit()
    expect(await screen.findByText('@admin')).toBeInTheDocument()
    const totals = screen.getByLabelText('Resumen de toda la búsqueda')
    expect(within(totals).getByText('Operaciones').closest('div')).toHaveTextContent('31')
    expect(within(totals).getByText('Fallos técnicos').closest('div')).toHaveTextContent('2')
    await user.click(screen.getByText('Ver seguimiento'))
    expect(screen.getByText(event.requestId)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ver recurso' })).toHaveAttribute('href', '/trips/7')
    expect(screen.getByRole('link', { name: 'Logs de la solicitud' })).toHaveAttribute('href', expect.stringContaining('2026-11-26T11%3A45%3A00.000Z'))
    expect(screen.getByRole('link', { name: 'Abrir traza' })).toHaveAttribute('href', expect.stringContaining(event.traceId!))
    await user.click(screen.getByRole('link', { name: 'Historial del recurso' }))
    await waitFor(() => expect(getAdminAudit).toHaveBeenLastCalledWith({ page: 0, size: 20, resource: 'packages', entityId: 7 }))
  })

  it('drills into whole-search distributions without confusing them with the current page', async () => {
    const user = userEvent.setup()
    vi.mocked(getAdminAudit).mockResolvedValue({ ...page, insights: { resources: [{ key: 'packages', total: 31, errors: 2 }], actors: [{ key: 'admin', total: 20, errors: 1 }] } })
    renderAudit()
    const distribution = await screen.findByRole('region', { name: 'Distribución de toda la búsqueda' })
    await user.click(within(distribution).getByRole('button', { name: /Paquetes.*31 operaciones/ }))
    await waitFor(() => expect(getAdminAudit).toHaveBeenLastCalledWith({ page: 0, size: 20, resource: 'packages' }))
    await user.click(within(await screen.findByRole('region', { name: 'Distribución de toda la búsqueda' })).getByRole('button', { name: /@admin.*20 operaciones/ }))
    await waitFor(() => expect(getAdminAudit).toHaveBeenLastCalledWith({ page: 0, size: 20, resource: 'packages', actor: 'admin' }))
  })

  it('restores shareable URL filters and resets the page when applying a new search', async () => {
    const user = userEvent.setup()
    renderAudit('/admin/audit?resource=packages&actor=admin&page=1')
    await screen.findByText('@admin')
    expect(getAdminAudit).toHaveBeenCalledWith({ page: 1, size: 20, resource: 'packages', actor: 'admin' })
    await user.selectOptions(screen.getByLabelText('Resultado'), 'ERROR')
    await user.click(screen.getByRole('button', { name: 'Buscar actividad' }))
    await waitFor(() => expect(getAdminAudit).toHaveBeenLastCalledWith({ page: 0, size: 20, resource: 'packages', actor: 'admin', outcome: 'ERROR' }))
    await user.click(screen.getByRole('button', { name: 'Limpiar filtros' }))
    await waitFor(() => expect(getAdminAudit).toHaveBeenLastCalledWith({ page: 0, size: 20 }))
  })

  it('retains the last reading when refreshing fails and permits retrying', async () => {
    const user = userEvent.setup()
    const client = renderAudit()
    await screen.findByText('@admin')
    vi.mocked(getAdminAudit).mockRejectedValueOnce(new Error('offline'))
    await act(async () => { await client.invalidateQueries({ queryKey: ['admin', 'audit'] }) })
    expect(await screen.findByRole('alert')).toHaveTextContent('Se conserva la última lectura disponible')
    expect(screen.getByText('@admin')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Reintentar auditoría' }))
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
  })

  it('makes gaps in audit persistence visible instead of presenting a complete history', async () => {
    vi.mocked(getAdminAudit).mockResolvedValue({ ...page, failedWritesSinceStart: 2 })
    renderAudit()
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudieron guardar 2 registros de auditoría')
    expect(screen.getByRole('alert')).toHaveTextContent('puede estar incompleto')
  })

  it('validates invalid URL filters without making a request', () => {
    renderAudit('/admin/audit?from=2026-12-03&to=2026-12-01')
    expect(screen.getByRole('alert')).toHaveTextContent('La fecha desde')
    expect(getAdminAudit).not.toHaveBeenCalled()
  })

  it('allows following live updates and pausing to investigate a reading', async () => {
    const user = userEvent.setup()
    renderAudit()
    await screen.findByText('@admin')
    await user.click(screen.getByRole('button', { name: 'Seguir en vivo' }))
    expect(screen.getByRole('button', { name: 'Pausar seguimiento' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: 'Pausar seguimiento' }))
    expect(screen.getByRole('button', { name: 'Seguir en vivo' })).toHaveAttribute('aria-pressed', 'false')
  })
})

describe('límites de consulta y exportación', () => {
  it('includes the whole last local day using an exclusive next-day bound', () => {
    const filters = auditQuery(new URLSearchParams({ from: '2026-12-01', to: '2026-12-02' })).filters!
    expect(filters.from).toBe(new Date(2026, 11, 1).toISOString())
    expect(filters.to).toBe(new Date(2026, 11, 3).toISOString())
    expect(auditQuery(new URLSearchParams({ from: '2026-02-30' })).error).toBeTruthy()
    expect(auditQuery(new URLSearchParams({ entityId: '-1' })).error).toBeTruthy()
    expect(auditQuery(new URLSearchParams({ resource: '__proto__' })).error).toBeTruthy()
  })
  it('escapes CSV quotes and prevents spreadsheet formulas in user-controlled names', () => {
    const csv = auditCsv([{ ...event, targetName: '=HYPERLINK("evil")', details: 'Primera línea\nSegunda línea' }])
    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv).toContain(`"'=HYPERLINK(""evil"")"`)
    expect(csv).toContain('"Primera línea\nSegunda línea"')
    expect(csv).toContain(event.requestId)
  })
})
