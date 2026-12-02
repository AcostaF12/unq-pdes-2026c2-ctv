import { Suspense } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { listFlights } from '../api/flights'
import { listHotels } from '../api/hotels'
import { searchPackages, searchAdminPackages } from '../api/packages'
import { listAgencies } from '../api/agencies'
import { listManagedUsers } from '../api/adminUsers'
import { getAdminAudit } from '../api/audit'
import { getAdminSystem } from '../api/admin'
import { getAdminSales } from '../api/purchases'
import { getCurrentUser } from '../api/auth'
import { persistSession } from '../api/session'
import { AuthProvider } from '../auth/AuthContext'
import { adminDomain } from '../test/adminDomain'
import { createTestQueryClient } from '../test/queryClient'
import { adminRoute } from './adminRoutes'

vi.mock('../api/audit', () => ({ getAdminAudit: vi.fn() }))
vi.mock('../api/auth', () => ({ getCurrentUser: vi.fn() }))
vi.mock('../api/flights', () => ({ listFlights: vi.fn(), createFlight: vi.fn() }))
vi.mock('../api/hotels', () => ({ listHotels: vi.fn(), deleteHotel: vi.fn(), getHotel: vi.fn(), createHotel: vi.fn(), updateHotel: vi.fn() }))
vi.mock('../api/agencies', () => ({ listAgencies: vi.fn() }))
vi.mock('../api/cities', () => ({ listCities: vi.fn() }))
vi.mock('../api/adminUsers', () => ({
  listManagedUsers: vi.fn(),
  createManagedUser: vi.fn(),
  updateManagedUser: vi.fn(),
}))
vi.mock('../api/purchases', () => ({ getAdminSales: vi.fn() }))
vi.mock('../api/admin', () => ({
  getAdminUsers: vi.fn(),
  getAdminFavorites: vi.fn(),
  getAdminReviews: vi.fn(),
  getAdminPurchases: vi.fn(),
  getAdminReports: vi.fn(),
  getAdminSystem: vi.fn(),
}))
vi.mock('../api/packages', () => ({
  searchPackages: vi.fn(),
  searchAdminPackages: vi.fn(),
  setPackageActive: vi.fn(),
  createPackage: vi.fn(),
  updatePackage: vi.fn(),
  deletePackage: vi.fn(),
}))

function renderAt(path: string, role: string) {
  const user = { id: 1, username: 'u', firstName: 'Un', lastName: 'Usuario', role }
  persistSession('token', user)
  vi.mocked(getCurrentUser).mockResolvedValue(user)
  const router = createMemoryRouter([adminRoute], { initialEntries: [path] })

  return render(
    <QueryClientProvider client={createTestQueryClient()}>
      <AuthProvider>
        <Suspense fallback={<p>Cargando</p>}>
          <RouterProvider router={router} />
        </Suspense>
      </AuthProvider>
    </QueryClientProvider>,
  )
}

describe('admin routes', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(getAdminAudit).mockResolvedValue({ content: [], page: 0, size: 20, totalElements: 0, totalPages: 0, capturedAt: '2026-12-02T12:00:00Z', failedWritesSinceStart: 0, insights: { resources: [], actors: [] }, summary: { total: 0, succeeded: 0, denied: 0, rejected: 0, errors: 0, averageMillis: null } })
    vi.mocked(searchPackages).mockResolvedValue({
      content: [],
      page: 0,
      size: 1,
      totalElements: 0,
      totalPages: 0,
    })
    vi.mocked(searchAdminPackages).mockResolvedValue({
      content: [],
      page: 0,
      size: 20,
      totalElements: 0,
      totalPages: 0,
    })
    vi.mocked(listFlights).mockResolvedValue([])
    vi.mocked(listHotels).mockResolvedValue([])
    vi.mocked(listAgencies).mockResolvedValue([])
    vi.mocked(listManagedUsers).mockResolvedValue({
      content: [],
      page: 0,
      size: 20,
      totalElements: 0,
      totalPages: 0,
    })
    vi.mocked(getAdminSystem).mockResolvedValue({
      capturedAt: '2026-11-26T12:00:00Z',
      systems: [{ name: 'backend', status: 'UP' }],
      http: { requestCount: 0, clientErrors: 0, serverErrors: 0, meanMillis: null, endpoints: [] },
      concurrency: {
        poolActive: null,
        poolIdle: null,
        poolPending: null,
        poolMax: null,
        threadsBusy: null,
        threadsCurrent: null,
        threadsMax: null,
      },
      circuitBreaker: { name: 'flightsService', state: 'UNKNOWN', failureRate: null },
      domain: adminDomain,
    })
    vi.mocked(getAdminSales).mockResolvedValue({
      content: [],
      page: 0,
      size: 20,
      totalElements: 0,
      totalPages: 0,
      first: true,
      last: true,
    })
  })

  it.each([
    '/admin',
    '/admin/packages',
    '/admin/flights',
    '/admin/users',
    '/admin/agencies',
    '/admin/sales',
    '/admin/system',
    '/admin/audit',
    '/admin/hotels',
  ])(
    'lets an admin open %s',
    async (path) => {
      renderAt(path, 'ADMIN')

      await screen.findByRole('heading', { level: 1 }, { timeout: 5000 })
      expect(screen.queryByText('Sin permiso')).not.toBeInTheDocument()
    },
  )

  it.each([
    ['/admin', 'BUYER'],
    ['/admin/audit', 'BUYER'],
    ['/admin/audit', 'AGENCY'],
    ['/admin/packages', 'AGENCY'],
    ['/admin/flights', 'BUYER'],
    ['/admin/users', 'BUYER'],
    ['/admin/users', 'AGENCY'],
    ['/admin/agencies', 'BUYER'],
    ['/admin/agencies', 'AGENCY'],
    ['/admin/sales', 'BUYER'],
    ['/admin/sales', 'AGENCY'],
    ['/admin/sales/1', 'AGENCY'],
  ])('blocks %s for the %s role', async (path, role) => {
    renderAt(path, role)

    expect(await screen.findByText('Sin permiso')).toBeInTheDocument()
    expect(screen.queryByTestId('admin-hub')).not.toBeInTheDocument()
    expect(searchPackages).not.toHaveBeenCalled()
    expect(listFlights).not.toHaveBeenCalled()
    expect(listManagedUsers).not.toHaveBeenCalled()
    expect(getAdminSales).not.toHaveBeenCalled()
    expect(getAdminAudit).not.toHaveBeenCalled()
  })
})
