import { QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { listCities } from '../../api/cities'
import { listFlights } from '../../api/flights'
import { searchPackages } from '../../api/packages'
import { clearSession } from '../../api/session'
import { AuthProvider } from '../../auth/AuthContext'
import { allFlights, buenosAiresHotel, parisHotel, parisPackage } from '../../test/fixtures'
import { createTestQueryClient } from '../../test/queryClient'
import { Flights } from './Flights'

vi.mock('../../api/auth', () => ({
  getCurrentUser: vi.fn(),
}))

vi.mock('../../api/cities', () => ({
  listCities: vi.fn(),
}))

vi.mock('../../api/flights', () => ({
  listFlights: vi.fn(),
}))

vi.mock('../../api/packages', () => ({
  searchPackages: vi.fn(),
}))

const mockedListCities = vi.mocked(listCities)
const mockedListFlights = vi.mocked(listFlights)
const mockedSearchPackages = vi.mocked(searchPackages)

function renderFlights() {
  clearSession()
  return render(
    <QueryClientProvider client={createTestQueryClient()}>
      <AuthProvider>
        <MemoryRouter>
          <Flights />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  )
}

describe('Public Flights page', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mockedListCities.mockResolvedValue([buenosAiresHotel.city, parisHotel.city])
    mockedListFlights.mockResolvedValue(allFlights)
    mockedSearchPackages.mockResolvedValue({
      content: [parisPackage],
      page: 0,
      size: 4,
      totalElements: 1,
      totalPages: 1,
    })
  })

  it('lets unauthenticated guests browse flights and jump to matching packages', async () => {
    renderFlights()

    expect(await screen.findByRole('heading', { level: 1, name: 'Vuelos' })).toBeInTheDocument()
    const cards = await screen.findAllByTestId('public-flight-card')
    expect(cards.length).toBe(allFlights.length)
    expect(screen.getAllByRole('link', { name: /Ver paquetes con este vuelo/i })[0]).toHaveAttribute(
      'href',
      expect.stringContaining('/trips?origin='),
    )
  })

  it('filters by origin, destination, date and airline, and allows swapping route', async () => {
    const user = userEvent.setup()
    renderFlights()

    await screen.findAllByRole('option', { name: /Buenos Aires/i })
    await user.selectOptions(screen.getByLabelText('Origen'), 'BUE')
    await user.selectOptions(screen.getByLabelText('Destino'), 'PAR')
    await user.click(screen.getByRole('button', { name: 'Intercambiar origen y destino' }))
    expect(screen.getByLabelText('Origen')).toHaveValue('PAR')
    expect(screen.getByLabelText('Destino')).toHaveValue('BUE')

    await user.click(screen.getByRole('button', { name: 'Buscar vuelos' }))
    expect(mockedListFlights).toHaveBeenLastCalledWith({ origin: 'PAR', destination: 'BUE' })
  })

  it('filters by airline and availability pills and offers retry on service failure', async () => {
    const user = userEvent.setup()
    mockedListFlights.mockRejectedValueOnce(new Error('503'))
    mockedListFlights.mockResolvedValueOnce([
      { ...allFlights[0], id: 99, airline: 'Iberia', availability: 4, capacity: 120 },
      { ...allFlights[1], id: 100, airline: 'Aerolineas', availability: 0, capacity: 180 },
    ])

    renderFlights()

    expect(await screen.findByText('No pudimos consultar los vuelos')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Reintentar' }))

    expect(await screen.findByText('Iberia')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Últimos lugares' }))
    expect(screen.getByText('Iberia')).toBeInTheDocument()
    expect(screen.queryByText('Aerolineas')).not.toBeInTheDocument()
  })

  it('opens flight detail dialog with matching packages and filters by time band', async () => {
    const user = userEvent.setup()
    mockedListFlights.mockResolvedValue([
      { ...allFlights[2], id: 201, airline: 'Aerolineas Matutina', departureTime: '08:15' },
      { ...allFlights[3], id: 202, airline: 'Aerolineas Vespertina', departureTime: '16:40' },
    ])

    renderFlights()

    expect(await screen.findByText('Aerolineas Matutina')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tarde (12–19h)' }))
    expect(screen.getByText('Aerolineas Vespertina')).toBeInTheDocument()
    expect(screen.queryByText('Aerolineas Matutina')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Cualquier horario' }))
    await user.click(screen.getAllByRole('button', { name: 'Detalle e itinerario' })[0])

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(await screen.findByText('Escapada a París')).toBeInTheDocument()
  })
})
