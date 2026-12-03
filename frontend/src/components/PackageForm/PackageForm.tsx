import { useCallback, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { getApiErrorMessage } from '../../api/errors'
import { listHotels, type Hotel } from '../../api/hotels'
import type { Agency, Flight, TravelPackage, TravelPackagePayload } from '../../api/packages'
import { queryKeys } from '../../query/keys'
import { ADMIN_AGENCIES_PATH } from '../../router/paths'
import { FlightForm } from '../FlightForm/FlightForm'
import { returnFlightValues } from '../FlightForm/flightPresets'
import { FormDialog } from '../FormDialog/FormDialog'
import { HotelPhoto } from '../HotelPhoto/HotelPhoto'
import { QuickAgencyForm, QuickHotelForm } from './QuickResourceForms'
import { Button } from '../Button/Button'
import { describeFlight } from '../FlightPicker/flightOptions'
import { FlightPicker, type FlightSelection } from '../FlightPicker/FlightPicker'
import { Input } from '../Input/Input'
import { ListSkeleton } from '../ListSkeleton/ListSkeleton'
import { Select } from '../Select/Select'
import { buildPackageSchema, toPackagePayload, type PackageFormValues } from './package.schema'
import './PackageForm.css'

interface PackageFormProps {
  title: string
  submitLabel: string
  submitting: boolean
  serverError: string | null
  onSubmit: (payload: TravelPackagePayload) => void | Promise<unknown>
  agencies?: Agency[]
  initialPackage?: TravelPackage
  presetPackage?: TravelPackage
  defaultAgencyId?: string
  onCancel?: () => void
}

function hotelsByCity(hotels: Hotel[]): { label: string; hotels: Hotel[] }[] {
  const groups = new Map<string, { label: string; hotels: Hotel[] }>()
  const sorted = [...hotels].sort(
    (left, right) =>
      left.city.name.localeCompare(right.city.name, 'es') || left.name.localeCompare(right.name, 'es'),
  )
  for (const hotel of sorted) {
    const current = groups.get(hotel.city.code)
    if (current) {
      current.hotels.push(hotel)
      continue
    }
    groups.set(hotel.city.code, {
      label: `${hotel.city.name} (${hotel.city.code})`,
      hotels: [hotel],
    })
  }
  return [...groups.values()]
}

function hotelLabel(hotel: Hotel): string {
  return `${hotel.name} (${hotel.city.code})`
}

function initialValues(initialPackage: TravelPackage | undefined): PackageFormValues {
  return {
    name: initialPackage?.name ?? '',
    agencyId: initialPackage ? String(initialPackage.agency.id) : '',
    hotelId: initialPackage ? String(initialPackage.hotel.id) : '',
    outboundFlightId: initialPackage ? String(initialPackage.outboundFlightId) : '',
    returnFlightId: initialPackage ? String(initialPackage.returnFlightId) : '',
    price: initialPackage ? String(initialPackage.price) : '',
  }
}

function flightLine(flight: Flight | undefined, id: string): string {
  if (flight) {
    return describeFlight(flight)
  }
  return id ? `Vuelo ${id}` : 'Sin elegir'
}

export function PackageForm({
  title,
  submitLabel,
  submitting,
  serverError,
  onSubmit,
  agencies,
  initialPackage,
  presetPackage,
  defaultAgencyId,
  onCancel,
}: PackageFormProps) {
  const withAgency = agencies !== undefined
  const schema = useMemo(() => buildPackageSchema(withAgency), [withAgency])

  const {
    register,
    handleSubmit,
    setValue,
    setError,
    control,
    formState: { errors, isSubmitted, isSubmitting },
  } = useForm<PackageFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { ...initialValues(initialPackage ?? presetPackage), ...(presetPackage ? { name: `${presetPackage.name.slice(0, 152)} (copia)` } : {}), ...(!initialPackage && defaultAgencyId ? { agencyId: defaultAgencyId } : {}) },
  })

  const hotelsQuery = useQuery({
    queryKey: queryKeys.hotels.all,
    queryFn: listHotels,
  })
  const [name, price, agencyId, hotelId, outboundFlightId, returnFlightId] = useWatch({
    control,
    name: ['name', 'price', 'agencyId', 'hotelId', 'outboundFlightId', 'returnFlightId'],
  })
  const [resolved, setResolved] = useState<{ outbound?: Flight; inbound?: Flight }>({})
  const resolveFlights = useCallback((outbound: Flight | undefined, inbound: Flight | undefined) => {
    setResolved((current) => current.outbound === outbound && current.inbound === inbound ? current : { outbound, inbound })
  }, [])
  const [hotelSearch, setHotelSearch] = useState('')
  const [quickCreate, setQuickCreate] = useState<'outbound' | 'return' | 'hotel' | 'agency' | null>(null)
  const [quickBusy, setQuickBusy] = useState(false)
  const [flightRevision, setFlightRevision] = useState(0)
  const [resourceNotice, setResourceNotice] = useState<string | null>(null)
  const submitLock = useRef(false)
  const [saveInProgress, setSaveInProgress] = useState(false)
  const saving = submitting || isSubmitting || saveInProgress

  if (hotelsQuery.isPending) {
    return <ListSkeleton variant="rows" count={3} withMedia={false} label="Cargando formulario del paquete" />
  }

  if (hotelsQuery.error && !hotelsQuery.data) {
    return (
      <div className="package-form__error" role="alert">
        {getApiErrorMessage(hotelsQuery.error) ?? 'No pudimos cargar los hoteles. Intentá de nuevo.'}
        <Button type="button" variant="ghost" onClick={() => void hotelsQuery.refetch()}>Reintentar hoteles</Button>
      </div>
    )
  }

  const hotels = hotelsQuery.data ?? []
  const selectedHotel = hotels.find((hotel) => String(hotel.id) === hotelId)
  const needle = hotelSearch.trim().toLocaleLowerCase('es')
  const hotelGroups = hotelsByCity(hotels.filter((hotel) => String(hotel.id) === hotelId || `${hotel.name} ${hotel.city.name} ${hotel.city.code}`.toLocaleLowerCase('es').includes(needle)))
  const agencyName = agencies?.find((agency) => String(agency.id) === agencyId)?.name
  const outboundFlight = resolved.outbound
  const returnFlight = resolved.inbound

  const selectFlights = (selection: FlightSelection) => {
    setValue('outboundFlightId', selection.outboundFlightId, { shouldValidate: isSubmitted, shouldDirty: true })
    setValue('returnFlightId', selection.returnFlightId, { shouldValidate: isSubmitted, shouldDirty: true })
  }

  const chooseHotel = (nextId: string) => {
    if (nextId === hotelId) {
      return
    }
    setValue('hotelId', nextId, { shouldValidate: isSubmitted })
    const nextHotel = hotels.find((hotel) => String(hotel.id) === nextId)
    if (nextHotel?.city.code !== selectedHotel?.city.code) {
      selectFlights({ outboundFlightId: '', returnFlightId: '' })
    }
  }

  const save = async (values: PackageFormValues) => {
    if (saving || quickCreate || submitLock.current) return
    if (!selectedHotel) {
      setError('hotelId', { message: 'El hotel ya no está disponible. Elegí otro hotel.' })
      return
    }
    if (withAgency && !agencies.some((agency) => String(agency.id) === values.agencyId && (agency.active !== false || initialPackage?.agency.id === agency.id))) {
      setError('agencyId', { message: 'Elegí una agencia activa para esta oferta.' })
      return
    }
    const sameItinerary = initialPackage
      && values.outboundFlightId === String(initialPackage.outboundFlightId)
      && values.returnFlightId === String(initialPackage.returnFlightId)
      && selectedHotel.city.code === initialPackage.destination.code
    if (!sameItinerary) {
      if (!outboundFlight || String(outboundFlight.id) !== values.outboundFlightId) {
        setError('outboundFlightId', { message: 'Revisá el vuelo de ida. No está disponible para esta selección.' })
        return
      }
      if (!returnFlight || String(returnFlight.id) !== values.returnFlightId) {
        setError('returnFlightId', { message: 'Elegí un regreso posterior a la ida para la misma ruta.' })
        return
      }
      if (outboundFlight.availability <= 0) {
        setError('outboundFlightId', { message: 'El vuelo de ida no tiene lugares.' })
        return
      }
      if (returnFlight.availability <= 0) {
        setError('returnFlightId', { message: 'El vuelo de vuelta no tiene lugares.' })
        return
      }
    }
    submitLock.current = true
    setSaveInProgress(true)
    try {
      await onSubmit(toPackagePayload(values, withAgency))
    } catch (error) {
      setError('root.save', { message: getApiErrorMessage(error) ?? 'No pudimos guardar la oferta. Tus datos se conservan; intentá de nuevo.' })
    } finally {
      submitLock.current = false
      setSaveInProgress(false)
    }
  }
  const closeQuick = () => { if (!quickBusy) setQuickCreate(null) }
  const complete = [Boolean(name.trim() && Number(price) > 0 && (!withAgency || agencyId)), Boolean(selectedHotel), Boolean(outboundFlight && returnFlight)]
  const availableSeats = outboundFlight && returnFlight ? Math.min(outboundFlight.availability, returnFlight.availability) : null

  return (
    <>
    <form className="catalog__form package-form package-builder" aria-label={title} data-testid="package-form" noValidate
      onSubmit={(event) => { event.preventDefault(); void handleSubmit(save)(event) }}>
      <header className="package-form__header">
        <div><p className="package-form__eyebrow">Armá tu próxima venta</p><h2>{title}</h2></div>
        <p className="package-form__hint">Completá el viaje y revisá cómo se va a ofrecer.</p>
      </header>
      {hotelsQuery.error ? <div className="package-form__error" role="alert">
        No pudimos actualizar los hoteles. Conservamos tus datos y la última lista disponible.
        <Button type="button" variant="ghost" onClick={() => void hotelsQuery.refetch()}>Reintentar hoteles</Button>
      </div> : null}
      <ol className="package-progress" aria-label="Progreso del paquete">
        {['Oferta', 'Hotel', 'Ida y vuelta'].map((label, index) => <li key={label} data-complete={complete[index]}>
          <span aria-hidden="true">{complete[index] ? '✓' : index + 1}</span>{label}<span className="sr-only">{complete[index] ? ' completo' : ' pendiente'}</span>
        </li>)}
      </ol>
      <fieldset className="package-form__fieldset package-builder__fields" disabled={saving}>
        <section className="package-builder__section" aria-label="Datos de la oferta">
          <h3>1. Tu oferta</h3>
          <div className="package-form__grid">
            <Input label="Nombre" placeholder="Ej. Una semana en París" error={errors.name?.message} {...register('name')} />
            <Input label="Precio" type="number" min="0.01" step="0.01" error={errors.price?.message} {...register('price')} />
            {withAgency ? <Select label="Agencia" value={agencyId} error={errors.agencyId?.message} {...register('agencyId')}>
              <option value="">Elegí una agencia</option>
              {agencies.map((agency) => <option key={agency.id} value={agency.id} disabled={agency.active === false}>{agency.name}{agency.active === false ? ' · Inactiva' : ''}</option>)}
            </Select> : null}
          </div>
          <p className="package-form__hint">Precio total en USD por pasajero. Incluye el hotel y ambos vuelos.</p>
          {withAgency ? <Button type="button" variant="ghost" onClick={() => setQuickCreate('agency')}>Crear agencia sin salir</Button> : null}
          {withAgency && !agencies.some((agency) => agency.active !== false) ? <p className="package-form__hint">Necesitás una agencia activa. <Link to={ADMIN_AGENCIES_PATH}>Ver agencias</Link></p> : null}
        </section>
        <section className="package-builder__section" aria-label="Alojamiento">
          <div className="package-builder__section-head"><h3>2. Elegí el hotel</h3>
            {withAgency ? <Button type="button" variant="ghost" onClick={() => setQuickCreate('hotel')}>Crear hotel sin salir</Button> : null}
          </div>
          <Input label="Buscar hotel o ciudad" type="search" value={hotelSearch} onChange={(event) => setHotelSearch(event.target.value)} placeholder="Nombre, ciudad o código de destino" />
          <Select label="Hotel" error={errors.hotelId?.message} value={hotelId} data-testid="package-hotel" onChange={(event) => chooseHotel(event.target.value)}>
            <option value="">Elegí un hotel</option>
            {hotelGroups.map((group) => <optgroup key={group.label} label={group.label}>{group.hotels.map((hotel) => <option key={hotel.id} value={hotel.id}>{hotelLabel(hotel)}</option>)}</optgroup>)}
          </Select>
          {!hotels.length ? <p className="package-form__hint">Todavía no hay hoteles cargados.</p> : null}
          {hotelGroups.length === 0 && hotels.length > 0 ? <p className="package-form__hint">No hay hoteles que coincidan. Probá otra búsqueda.</p> : null}
        </section>
        <section className="package-builder__section" aria-label="Itinerario">
          <div className="package-builder__section-head"><h3>3. Armá la ida y la vuelta</h3></div>
          <p className="package-form__hint">El hotel define el destino. Los regresos se muestran después de la ida.</p>
          {withAgency ? <div className="page__actions">
            <Button type="button" variant="ghost" disabled={!selectedHotel} onClick={() => setQuickCreate('outbound')}>Crear vuelo de ida</Button>
            <Button type="button" variant="ghost" disabled={!outboundFlight} onClick={() => setQuickCreate('return')}>Crear vuelo de vuelta</Button>
          </div> : null}
          <FlightPicker key={`${selectedHotel?.city.code ?? 'none'}-${flightRevision}`} destinationCode={selectedHotel?.city.code ?? null}
            outboundFlightId={outboundFlightId} returnFlightId={returnFlightId} onChange={selectFlights} onFlightsResolved={resolveFlights}
            outboundError={errors.outboundFlightId?.message} returnError={errors.returnFlightId?.message} />
        </section>
      </fieldset>
      <aside className="package-builder__preview" aria-label="Vista previa del paquete">
        {selectedHotel ? <HotelPhoto src={selectedHotel.photoUrl} cityCode={selectedHotel.city.code} alt={selectedHotel.name} /> : <div className="package-builder__placeholder" aria-hidden="true">Tu próximo viaje</div>}
        <div className="package-builder__preview-body">
          <p className="package-form__eyebrow">Resumen de la oferta</p>
          <h3>{name.trim() || 'Tu nuevo paquete'}</h3>
          <p className="package-builder__price">{Number(price) > 0 ? `USD ${price}` : 'Definí el precio'}</p>
          <dl className="package-summary" data-testid="package-summary">
            <div><dt>Nombre</dt><dd>{name || 'Sin nombre'}</dd></div>
            <div><dt>Precio</dt><dd>{price ? `USD ${price}` : 'Sin precio'}</dd></div>
            {withAgency ? <div><dt>Agencia</dt><dd>{agencyName ?? 'Sin agencia'}</dd></div> : null}
            <div><dt>Hotel</dt><dd>{selectedHotel ? `${selectedHotel.name} · ${selectedHotel.city.name}` : 'Sin elegir'}</dd></div>
            <div><dt>Ida</dt><dd>{flightLine(outboundFlight, outboundFlightId)}</dd></div>
            <div><dt>Vuelta</dt><dd>{flightLine(returnFlight, returnFlightId)}</dd></div>
            {availableSeats !== null ? <div><dt>Lugares para el viaje completo</dt><dd>{availableSeats}</dd></div> : null}
          </dl>
          <p className="package-form__hint">{initialPackage?.active === false ? 'Guardás los cambios y el paquete sigue archivado.' : 'Al guardar, el paquete queda publicado en el catálogo.'}</p>
          {resourceNotice ? <p className="package-form__hint" role="status">{resourceNotice}</p> : null}
          {serverError || errors.root?.save?.message ? <p className="package-form__error" role="alert">{serverError ?? errors.root?.save?.message}</p> : null}
          <div className="page__actions package-form__actions">
            <Button type="submit" loading={saving}>{submitLabel}</Button>
            {onCancel ? <Button type="button" variant="ghost" disabled={saving} onClick={onCancel}>Cancelar</Button> : null}
          </div>
        </div>
      </aside>
    </form>
    {quickCreate ? <FormDialog title={quickCreate === 'hotel' ? 'Nuevo hotel' : quickCreate === 'agency' ? 'Nueva agencia' : quickCreate === 'return' ? 'Nuevo vuelo de vuelta' : 'Nuevo vuelo de ida'} busy={quickBusy} onClose={closeQuick}>
      {quickCreate === 'hotel' ? <QuickHotelForm onCancel={closeQuick} onPendingChange={setQuickBusy} onSaved={(hotel) => {
        setHotelSearch('')
        setValue('hotelId', String(hotel.id), { shouldValidate: isSubmitted, shouldDirty: true })
        if (hotel.city.code !== selectedHotel?.city.code) selectFlights({ outboundFlightId: '', returnFlightId: '' })
        setResourceNotice('Hotel creado y seleccionado.'); setQuickCreate(null)
      }} /> : quickCreate === 'agency' ? <QuickAgencyForm onCancel={closeQuick} onPendingChange={setQuickBusy} onSaved={(agency) => {
        setValue('agencyId', String(agency.id), { shouldValidate: isSubmitted, shouldDirty: true })
        setResourceNotice('Agencia creada y seleccionada.'); setQuickCreate(null)
      }} /> : <FlightForm onCancel={closeQuick} onPendingChange={setQuickBusy}
        route={quickCreate === 'return' && outboundFlight ? { origin: outboundFlight.destination, destination: outboundFlight.origin } : { destination: selectedHotel?.city.code }}
        afterDeparture={quickCreate === 'return' ? outboundFlight : undefined}
        initialValues={quickCreate === 'return' && outboundFlight ? returnFlightValues(outboundFlight) : { destination: selectedHotel?.city.code }}
        onSaved={(flight) => {
          selectFlights(quickCreate === 'return' ? { outboundFlightId, returnFlightId: String(flight.id) } : { outboundFlightId: String(flight.id), returnFlightId: '' })
          setFlightRevision((current) => current + 1)
          setResourceNotice('Vuelo creado y seleccionado.'); setQuickCreate(null)
        }} />}
    </FormDialog> : null}
    </>
  )
}
