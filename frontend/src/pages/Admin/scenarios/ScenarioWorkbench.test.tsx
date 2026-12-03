import { QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { listAgencies } from '../../../api/agencies'
import { listCities } from '../../../api/cities'
import { listFlights } from '../../../api/flights'
import { listHotels } from '../../../api/hotels'
import { createPackage, getPackage, searchAdminPackages, searchPackages } from '../../../api/packages'
import { allFlights, buenosAiresHotel, parisHotel, parisPackage } from '../../../test/fixtures'
import { fillParisPackage } from '../../../test/packageFormHelpers'
import { createTestQueryClient } from '../../../test/queryClient'
import { ScenarioWorkbench } from './ScenarioWorkbench'

vi.mock('../../../api/agencies', () => ({ listAgencies: vi.fn(), createAgency: vi.fn() }))
vi.mock('../../../api/cities', () => ({ listCities: vi.fn() }))
vi.mock('../../../api/flights', () => ({ listFlights: vi.fn(), createFlight: vi.fn() }))
vi.mock('../../../api/hotels', () => ({ listHotels: vi.fn(), createHotel: vi.fn() }))
vi.mock('../../../api/packages', () => ({
  searchAdminPackages: vi.fn(),
  searchPackages: vi.fn(),
  getPackage: vi.fn(),
  createPackage: vi.fn(),
}))

function renderWorkbench(onRefreshSnapshot = vi.fn()) {
  return render(
    <QueryClientProvider client={createTestQueryClient()}>
      <MemoryRouter>
        <ScenarioWorkbench onRefreshSnapshot={onRefreshSnapshot} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('ScenarioWorkbench', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        this.setAttribute('open', '')
      },
    })
    Object.defineProperty(HTMLDialogElement.prototype, 'close', {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        this.removeAttribute('open')
      },
    })
    vi.mocked(searchAdminPackages).mockResolvedValue({
      content: [parisPackage],
      page: 0,
      size: 50,
      totalElements: 1,
      totalPages: 1,
    })
    vi.mocked(searchPackages).mockResolvedValue({
      content: [parisPackage],
      page: 0,
      size: 10,
      totalElements: 1,
      totalPages: 1,
    })
    vi.mocked(listAgencies).mockResolvedValue([parisPackage.agency])
    vi.mocked(listHotels).mockResolvedValue([parisHotel, buenosAiresHotel])
    vi.mocked(listCities).mockResolvedValue([parisHotel.city, buenosAiresHotel.city])
    vi.mocked(listFlights).mockResolvedValue(allFlights)
    vi.mocked(getPackage).mockResolvedValue({
      ...parisPackage,
      outboundFlight: allFlights[0],
      returnFlight: allFlights[1],
      reviews: [],
      averageScore: null,
    })
  })

  it('allows pasting k6 output and plotting it on the scenario graph', async () => {
    const user = userEvent.setup()
    renderWorkbench()

    await user.click(screen.getByRole('button', { name: 'Pegar escenario / prueba' }))
    await user.click(screen.getByRole('button', { name: 'Cargar ejemplo k6' }))
    await user.click(screen.getByRole('button', { name: 'Aplicar en la gráfica' }))

    expect(await screen.findByRole('status')).toHaveTextContent('284.5 ms')
    expect(screen.getByLabelText('Resumen de la corrida seleccionada')).toHaveTextContent('284,5 ms')
    expect(screen.getByRole('img', { name: 'Gráfica de escenario last-seat-stress' })).toBeInTheDocument()
  })

  it('assembles steps by adding, copying, pasting and duplicating blocks', async () => {
    const user = userEvent.setup()
    renderWorkbench()

    const stepsList = screen.getByRole('list', { name: 'Pasos del escenario' })
    expect(within(stepsList).getAllByRole('listitem')).toHaveLength(3)

    await user.click(screen.getByRole('button', { name: 'Agregar paso' }))
    expect(within(stepsList).getAllByRole('listitem')).toHaveLength(4)

    await user.click(within(stepsList).getAllByRole('button', { name: 'Copiar' })[0])
    await user.click(screen.getByRole('button', { name: 'Pegar paso copiado' }))
    expect(within(stepsList).getAllByRole('listitem')).toHaveLength(5)
  })

  it('creates a real package directly from the workbench and binds it to the scenario', async () => {
    const user = userEvent.setup()
    const created = { ...parisPackage, id: 99, name: 'Paquete Stress Nuevo' }
    vi.mocked(createPackage).mockResolvedValue(created)
    const onRefreshSnapshot = vi.fn()
    renderWorkbench(onRefreshSnapshot)

    await user.click(screen.getByRole('button', { name: 'Crear paquete aquí' }))
    const dialog = await screen.findByRole('dialog', { name: 'Crear paquete para el escenario' })
    await user.selectOptions(await within(dialog).findByLabelText('Agencia'), String(parisPackage.agency.id))
    await fillParisPackage(user, 'Paquete Stress Nuevo', '1990')
    await user.click(within(dialog).getByRole('button', { name: 'Crear paquete' }))

    await waitFor(() => expect(createPackage).toHaveBeenCalledTimes(1))
    expect(await screen.findByRole('status')).toHaveTextContent('Paquete "Paquete Stress Nuevo" creado y vinculado')
    expect(onRefreshSnapshot).toHaveBeenCalled()
  })

  it('pastes a package JSON and lets the admin publish it or run a live test', async () => {
    const user = userEvent.setup()
    const onRefreshSnapshot = vi.fn()
    renderWorkbench(onRefreshSnapshot)

    await user.click(screen.getByRole('button', { name: 'Pegar escenario / prueba' }))
    fireEvent.change(screen.getByLabelText(/Pegar JSON/), {
      target: { value: JSON.stringify(parisPackage) },
    })
    await user.click(screen.getByRole('button', { name: 'Aplicar en la gráfica' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Paquete "Escapada a París" pegado')

    await user.click(screen.getByRole('button', { name: /catalog-load/ }))
    await user.click(screen.getByRole('button', { name: 'Ejecutar prueba en vivo' }))

    await waitFor(() => expect(searchPackages).toHaveBeenCalled())
    expect(await screen.findByRole('status')).toHaveTextContent('Prueba en vivo finalizada')
    expect(onRefreshSnapshot).toHaveBeenCalled()
  })
})
