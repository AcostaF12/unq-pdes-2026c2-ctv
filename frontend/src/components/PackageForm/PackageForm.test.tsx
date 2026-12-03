import { QueryClientProvider, useQuery, type QueryClient } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createAgency, listAgencies } from '../../api/agencies'
import { listCities } from '../../api/cities'
import { createFlight, listFlights } from '../../api/flights'
import { createHotel, listHotels } from '../../api/hotels'
import { queryKeys } from '../../query/keys'
import { allFlights, apiError, buenosAiresHotel, outboundToParis, parisHotel, parisPackage, returnFromParis } from '../../test/fixtures'
import { createTestQueryClient } from '../../test/queryClient'
import { describeFlight } from '../FlightPicker/flightOptions'
import type { TravelPackage, TravelPackagePayload } from '../../api/packages'
import { PackageForm } from './PackageForm'

vi.mock('../../api/agencies', () => ({ listAgencies: vi.fn(), createAgency: vi.fn() }))
vi.mock('../../api/cities', () => ({ listCities: vi.fn() }))
vi.mock('../../api/flights', () => ({ listFlights: vi.fn(), createFlight: vi.fn() }))
vi.mock('../../api/hotels', () => ({ listHotels: vi.fn(), createHotel: vi.fn() }))

function renderEditor(options: { initialPackage?: TravelPackage; client?: QueryClient; onSubmit?: (payload: TravelPackagePayload) => Promise<unknown> } = {}) {
  const onSubmit = options.onSubmit ?? vi.fn()
  function Editor() {
    const agencies = useQuery({ queryKey: queryKeys.agencies, queryFn: listAgencies })
    return <PackageForm title="Nuevo paquete" submitLabel="Crear paquete" submitting={false} serverError={null} initialPackage={options.initialPackage} agencies={agencies.data ?? []} onSubmit={onSubmit} />
  }
  render(<QueryClientProvider client={options.client ?? createTestQueryClient()}><MemoryRouter><Editor /></MemoryRouter></QueryClientProvider>)
  return onSubmit
}

async function selectItinerary(user: ReturnType<typeof userEvent.setup>) {
  await user.selectOptions(await screen.findByLabelText('Hotel'), String(parisHotel.id))
  await user.click(await screen.findByRole('radio', { name: describeFlight(outboundToParis) }))
  await waitFor(() => expect(screen.getByRole('radio', { name: describeFlight(returnFromParis) })).toBeChecked())
}

beforeEach(() => {
  vi.resetAllMocks()
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value: function (this: HTMLDialogElement) { this.setAttribute('open', '') } })
  Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value: function (this: HTMLDialogElement) { this.removeAttribute('open') } })
  vi.mocked(listAgencies).mockResolvedValue([parisPackage.agency])
  vi.mocked(listCities).mockResolvedValue([parisHotel.city, buenosAiresHotel.city])
  vi.mocked(listHotels).mockResolvedValue([parisHotel, buenosAiresHotel])
  vi.mocked(listFlights).mockImplementation(async (params) => allFlights.filter((flight) =>
    (!params?.origin || flight.origin === params.origin) && (!params?.destination || flight.destination === params.destination)))
})

describe('armado integrado de paquetes', () => {
  it('offers retry after an initial hotel loading failure', async () => {
    const user = userEvent.setup()
    vi.mocked(listHotels).mockRejectedValueOnce(apiError('Sin conexión')).mockResolvedValue([parisHotel])
    renderEditor()
    expect(await screen.findByRole('alert')).toHaveTextContent('Sin conexión')
    await user.click(screen.getByRole('button', { name: 'Reintentar hoteles' }))
    expect(await screen.findByLabelText('Nombre')).toBeInTheDocument()
  })

  it('preserves input and the itinerary when a background hotel refresh fails', async () => {
    const user = userEvent.setup()
    const client = createTestQueryClient()
    renderEditor({ client })
    await user.type(await screen.findByLabelText('Nombre'), 'Oferta conservada')
    await selectItinerary(user)
    vi.mocked(listHotels).mockRejectedValueOnce(apiError('Offline'))
    await act(async () => { await client.invalidateQueries({ queryKey: queryKeys.hotels.all }) })
    expect(await screen.findByText(/No pudimos actualizar los hoteles/)).toBeInTheDocument()
    expect(screen.getByLabelText('Nombre')).toHaveValue('Oferta conservada')
    expect(screen.getByRole('radio', { name: describeFlight(outboundToParis) })).toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Reintentar hoteles' }))
    await waitFor(() => expect(screen.queryByText(/No pudimos actualizar los hoteles/)).not.toBeInTheDocument())
    expect(screen.getByLabelText('Nombre')).toHaveValue('Oferta conservada')
  })

  it('permits metadata edits to the original itinerary when flights are unavailable', async () => {
    const user = userEvent.setup()
    vi.mocked(listFlights).mockRejectedValue(apiError('Vuelos sin conexión', 503))
    const submit = renderEditor({ initialPackage: parisPackage })
    await screen.findByText(/Vuelos sin conexión/)
    await user.clear(screen.getByLabelText('Precio'))
    await user.type(screen.getByLabelText('Precio'), '1900.50')
    await user.click(screen.getByRole('button', { name: 'Crear paquete' }))
    await waitFor(() => expect(submit).toHaveBeenCalledWith(expect.objectContaining({ price: 1900.5, outboundFlightId: 1, returnFlightId: 2 })))
  })

  it('submits only once and locks the form while saving, then allows a retry without losing values', async () => {
    const user = userEvent.setup()
    let failSave!: (error: Error) => void
    const onSubmit = vi.fn().mockImplementationOnce(() => new Promise((_, reject) => { failSave = reject })).mockResolvedValueOnce(parisPackage)
    renderEditor({ initialPackage: parisPackage, onSubmit })
    await screen.findByLabelText('Nombre')
    const form = screen.getByRole('form', { name: 'Nuevo paquete' })
    await act(async () => { fireEvent.submit(form); fireEvent.submit(form) })
    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(screen.getByLabelText('Nombre')).toBeDisabled()
    await act(async () => { failSave(new Error('offline')) })
    expect(await screen.findByText(/Tus datos se conservan/)).toBeInTheDocument()
    expect(screen.getByLabelText('Nombre')).toHaveValue(parisPackage.name)
    await user.click(screen.getByRole('button', { name: 'Crear paquete' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2))
  })

  it('preserves the itinerary when switching hotels in the same city and clears it for another city', async () => {
    const user = userEvent.setup()
    vi.mocked(listHotels).mockResolvedValue([parisHotel, { ...parisHotel, id: 8, name: 'Otro hotel en París' }, buenosAiresHotel])
    renderEditor()
    await selectItinerary(user)
    await user.selectOptions(screen.getByLabelText('Hotel'), '8')
    expect(screen.getByRole('radio', { name: describeFlight(outboundToParis) })).toBeChecked()
    expect(screen.getByRole('radio', { name: describeFlight(returnFromParis) })).toBeChecked()
    await user.selectOptions(screen.getByLabelText('Hotel'), String(buenosAiresHotel.id))
    expect(screen.getByRole('radiogroup', { name: 'Vuelo de vuelta' })).toHaveAttribute('aria-disabled', 'true')
  })

  it('reuses the chosen flights for the preview without downloading the full flight catalog', async () => {
    const user = userEvent.setup()
    renderEditor()
    await selectItinerary(user)
    await waitFor(() => expect(screen.getByTestId('package-summary')).toHaveTextContent('Lugares para el viaje completo1'))
    expect(vi.mocked(listFlights).mock.calls.every(([params]) => Boolean(params?.origin || params?.destination))).toBe(true)
  })

  it.each([true, false])('selects the confirmed outbound flight even when catalog refresh succeeds=%s', async (refreshSucceeds) => {
    const user = userEvent.setup()
    const created = { ...outboundToParis, id: 30, airline: 'Nueva aerolínea', flightDate: '2026-12-03', capacity: 120, availability: 120 }
    vi.mocked(createFlight).mockImplementation(async () => {
      if (refreshSucceeds) vi.mocked(listFlights).mockResolvedValue([...allFlights, created])
      else vi.mocked(listFlights).mockRejectedValue(apiError('Offline'))
      return created
    })
    const submit = renderEditor()
    await user.type(await screen.findByLabelText('Nombre'), 'Oferta especial')
    await user.type(screen.getByLabelText('Precio'), '2100')
    await user.selectOptions(screen.getByLabelText('Hotel'), '1')
    await user.click(screen.getByRole('button', { name: 'Crear vuelo de ida' }))
    const dialog = screen.getByRole('dialog', { name: 'Nuevo vuelo de ida' })
    expect(within(dialog).getByLabelText('Destino')).toHaveValue('PAR')
    await user.type(within(dialog).getByLabelText('Aerolínea'), 'Nueva aerolínea')
    await user.selectOptions(within(dialog).getByLabelText('Origen'), 'BUE')
    fireEvent.change(within(dialog).getByLabelText('Fecha'), { target: { value: created.flightDate } })
    fireEvent.change(within(dialog).getByLabelText('Hora de salida'), { target: { value: '08:30' } })
    await user.type(within(dialog).getByLabelText('Capacidad'), '120')
    await user.click(within(dialog).getByRole('button', { name: 'Usar toda la capacidad' }))
    await user.click(within(dialog).getByRole('button', { name: 'Crear vuelo' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByLabelText('Nombre')).toHaveValue('Oferta especial')
    expect(screen.getByLabelText('Precio')).toHaveValue(2100)
    expect(await screen.findByRole('radio', { name: describeFlight(created) })).toBeChecked()
    expect(submit).not.toHaveBeenCalled()
    expect(createFlight).toHaveBeenCalledWith(expect.objectContaining({ availability: 120, capacity: 120, origin: 'BUE', destination: 'PAR' }))
  })

  it('prepares the return route and rejects a departure before the outbound flight', async () => {
    const user = userEvent.setup()
    const created = { ...returnFromParis, id: 31, flightDate: '2026-12-12' }
    vi.mocked(createFlight).mockImplementation(async () => {
      vi.mocked(listFlights).mockResolvedValue([...allFlights, created])
      return created
    })
    renderEditor()
    await selectItinerary(user)
    await user.click(screen.getByRole('button', { name: 'Crear vuelo de vuelta' }))
    const dialog = screen.getByRole('dialog', { name: 'Nuevo vuelo de vuelta' })
    expect(within(dialog).getByLabelText('Origen')).toHaveValue('PAR')
    expect(within(dialog).getByLabelText('Destino')).toHaveValue('BUE')
    expect(within(dialog).getByLabelText('Fecha')).toHaveAttribute('min', outboundToParis.flightDate)
    fireEvent.change(within(dialog).getByLabelText('Fecha'), { target: { value: '2026-11-30' } })
    await user.click(within(dialog).getByRole('button', { name: 'Crear vuelo' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('El regreso debe salir después de la ida.')
    expect(createFlight).not.toHaveBeenCalled()
    fireEvent.change(within(dialog).getByLabelText('Fecha'), { target: { value: created.flightDate } })
    await user.click(within(dialog).getByRole('button', { name: 'Crear vuelo' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(await screen.findByRole('radio', { name: describeFlight(created) })).toBeChecked()
    expect(screen.getByRole('radio', { name: describeFlight(outboundToParis) })).toBeChecked()
  })

  it('creates a hotel and selects it while retaining the offer', async () => {
    const user = userEvent.setup()
    const created = { ...parisHotel, id: 11, name: 'Hotel Nuevo' }
    vi.mocked(createHotel).mockImplementation(async () => {
      vi.mocked(listHotels).mockResolvedValue([parisHotel, created])
      return created
    })
    const submit = renderEditor()
    await user.type(await screen.findByLabelText('Nombre'), 'Mi oferta')
    await user.click(screen.getByRole('button', { name: 'Crear hotel sin salir' }))
    const dialog = screen.getByRole('dialog', { name: 'Nuevo hotel' })
    await user.type(within(dialog).getByLabelText('Nombre del hotel'), created.name)
    await user.selectOptions(within(dialog).getByLabelText('Ciudad del hotel'), 'PAR')
    await user.type(within(dialog).getByLabelText('URL de la foto'), 'https://example.com/hotel.jpg')
    await user.click(within(dialog).getByRole('button', { name: 'Crear hotel' }))
    await waitFor(() => expect(screen.getByLabelText('Hotel')).toHaveValue('11'))
    expect(screen.getByLabelText('Nombre')).toHaveValue('Mi oferta')
    expect(submit).not.toHaveBeenCalled()
  })

  it('keeps a successfully created hotel selected even if refreshing the catalog fails', async () => {
    const user = userEvent.setup()
    const created = { ...parisHotel, id: 12, name: 'Hotel confirmado' }
    vi.mocked(createHotel).mockImplementation(async () => {
      vi.mocked(listHotels).mockRejectedValue(apiError('Offline'))
      return created
    })
    renderEditor()
    await user.type(await screen.findByLabelText('Nombre'), 'Oferta conservada')
    await user.click(screen.getByRole('button', { name: 'Crear hotel sin salir' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Nombre del hotel'), created.name)
    await user.selectOptions(within(dialog).getByLabelText('Ciudad del hotel'), 'PAR')
    await user.type(within(dialog).getByLabelText('URL de la foto'), 'https://example.com/hotel.jpg')
    await user.click(within(dialog).getByRole('button', { name: 'Crear hotel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByLabelText('Nombre')).toHaveValue('Oferta conservada')
    expect(screen.getByLabelText('Hotel')).toHaveValue('12')
    expect(screen.getByTestId('package-summary')).toHaveTextContent(created.name)
    expect(createHotel).toHaveBeenCalledTimes(1)
  })

  it('creates an agency with its responsible account and assigns it to the offer', async () => {
    const user = userEvent.setup()
    const created = { id: 20, name: 'Nueva agencia' }
    vi.mocked(createAgency).mockImplementation(async () => {
      vi.mocked(listAgencies).mockResolvedValue([parisPackage.agency, created])
      return created
    })
    renderEditor()
    await user.click(await screen.findByRole('button', { name: 'Crear agencia sin salir' }))
    const dialog = screen.getByRole('dialog', { name: 'Nueva agencia' })
    for (const [label, value] of [['Nombre de agencia', 'Nueva agencia'], ['Usuario', 'nuevacuenta'], ['Contraseña inicial', 'secret123'], ['Nombre del responsable', 'Ana'], ['Apellido del responsable', 'Pérez']]) {
      await user.type(within(dialog).getByLabelText(label), value)
    }
    await user.click(within(dialog).getByRole('button', { name: 'Crear agencia' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByLabelText('Agencia')).toHaveValue('20')
    expect(screen.queryByLabelText('Contraseña inicial')).not.toBeInTheDocument()
    expect(createAgency).toHaveBeenCalledWith({ name: 'Nueva agencia', username: 'nuevacuenta', password: 'secret123', firstName: 'Ana', lastName: 'Pérez' })
  })

  it('retains both forms on an API failure and returns focus when cancelling', async () => {
    const user = userEvent.setup()
    vi.mocked(createHotel).mockRejectedValue(apiError('Ya existe ese hotel'))
    renderEditor()
    const opener = await screen.findByRole('button', { name: 'Crear hotel sin salir' })
    await user.type(screen.getByLabelText('Nombre'), 'Oferta conservada')
    await user.click(opener)
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Nombre del hotel'), 'Hotel repetido')
    await user.selectOptions(within(dialog).getByLabelText('Ciudad del hotel'), 'PAR')
    await user.type(within(dialog).getByLabelText('URL de la foto'), 'https://example.com/hotel.jpg')
    await user.click(within(dialog).getByRole('button', { name: 'Crear hotel' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Ya existe ese hotel')
    expect(within(dialog).getByLabelText('Nombre del hotel')).toHaveValue('Hotel repetido')
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    expect(screen.getByLabelText('Nombre')).toHaveValue('Oferta conservada')
    expect(opener).toHaveFocus()
  })
})
