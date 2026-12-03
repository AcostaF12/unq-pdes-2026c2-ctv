import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { listCities } from '../../api/cities'
import { getApiErrorMessage } from '../../api/errors'
import { createFlight, type FlightPayload, type FlightSearchParams } from '../../api/flights'
import type { Flight } from '../../api/packages'
import { flightSchema, toFlightPayload, type FlightFormValues } from '../../pages/Admin/flight.schema'
import { queryKeys } from '../../query/keys'
import { Button } from '../Button/Button'
import { Input } from '../Input/Input'
import { Select } from '../Select/Select'
import { EMPTY_FLIGHT } from './flightPresets'
import '../PackageForm/PackageForm.css'

interface Props {
  initialValues?: Partial<FlightFormValues>
  route?: { origin?: string; destination?: string }
  afterDeparture?: Flight
  onSaved: (flight: Flight) => void
  onCancel?: () => void
  onPendingChange?: (pending: boolean) => void
}

export function FlightForm({ initialValues, route, afterDeparture, onSaved, onCancel, onPendingChange }: Props) {
  const client = useQueryClient()
  const cities = useQuery({ queryKey: queryKeys.cities, queryFn: listCities })
  const { register, handleSubmit, reset, getValues, setValue, setError, formState: { errors } } = useForm<FlightFormValues>({
    resolver: zodResolver(flightSchema),
    defaultValues: { ...EMPTY_FLIGHT, ...initialValues, ...route },
  })
  const save = useMutation({
    mutationFn: (payload: FlightPayload) => createFlight(payload),
    onSuccess: async (flight) => {
      reset(EMPTY_FLIGHT)
      for (const [key] of client.getQueriesData<Flight[]>({ queryKey: [...queryKeys.flights.all, 'search'] })) {
        const params = key[2] as FlightSearchParams
        if ((!params.origin || params.origin === flight.origin)
          && (!params.destination || params.destination === flight.destination)
          && (!params.date || params.date === flight.flightDate)) {
          client.setQueryData<Flight[]>(key, (current) => [...(current ?? []).filter((item) => item.id !== flight.id), flight])
        }
      }
      for (const params of [{ destination: flight.destination }, { origin: flight.origin, destination: flight.destination }]) {
        client.setQueryData<Flight[]>(queryKeys.flights.search(params), (current) => [...(current ?? []).filter((item) => item.id !== flight.id), flight])
      }
      await client.invalidateQueries({ queryKey: queryKeys.flights.all })
      onSaved(flight)
    },
    onSettled: () => onPendingChange?.(false),
  })

  return (
    <form className="catalog__form package-form" aria-label="Nuevo vuelo" data-testid="flight-form" noValidate
      onSubmit={handleSubmit((values) => {
        if (save.isPending) return
        if (afterDeparture && `${values.flightDate}T${values.departureTime}:00` <= `${afterDeparture.flightDate}T${`${afterDeparture.departureTime}:00`.slice(0, 8)}`) {
          setError('flightDate', { message: 'El regreso debe salir después de la ida.' })
          return
        }
        onPendingChange?.(true)
        save.mutate(toFlightPayload(values))
      })}>
      <h2>Nuevo vuelo</h2>
      <p className="package-form__hint">Definí la ruta, la salida y los lugares que vas a ofrecer.</p>
      {cities.isError ? <p role="alert" className="package-form__error">
        {getApiErrorMessage(cities.error) ?? 'No pudimos cargar las ciudades.'}{' '}
        <Button type="button" variant="ghost" onClick={() => void cities.refetch()}>Reintentar ciudades</Button>
      </p> : null}
      <fieldset className="package-form__fieldset" disabled={save.isPending}>
        <div className="package-form__grid">
          <Input label="Aerolínea" autoComplete="off" error={errors.airline?.message} {...register('airline')} />
          <Select label="Origen" disabled={cities.isPending || cities.isError} error={errors.origin?.message} {...register('origin')}>
            <option value="">Elegí una ciudad</option>
            {(cities.data ?? []).filter((city) => !route?.origin || city.code === route.origin).map((city) => <option key={city.code} value={city.code}>{city.name} ({city.code})</option>)}
          </Select>
          <Select label="Destino" disabled={cities.isPending || cities.isError} error={errors.destination?.message} {...register('destination')}>
            <option value="">Elegí una ciudad</option>
            {(cities.data ?? []).filter((city) => !route?.destination || city.code === route.destination).map((city) => <option key={city.code} value={city.code}>{city.name} ({city.code})</option>)}
          </Select>
          <Input label="Fecha" type="date" min={afterDeparture?.flightDate} error={errors.flightDate?.message} {...register('flightDate')} />
          <Input label="Hora de salida" type="time" error={errors.departureTime?.message} {...register('departureTime')} />
          <Input label="Capacidad" type="number" min={1} step={1} error={errors.capacity?.message} {...register('capacity')} />
          <Input label="Lugares disponibles" type="number" min={0} step={1} error={errors.availability?.message} {...register('availability')} />
          <Button type="button" variant="ghost" onClick={() => setValue('availability', getValues('capacity'), { shouldValidate: true })}>
            Usar toda la capacidad
          </Button>
        </div>
        {save.isError ? <p className="package-form__error" role="alert">{getApiErrorMessage(save.error) ?? 'No pudimos crear el vuelo. Intentá de nuevo.'}</p> : null}
        <div className="page__actions package-form__actions">
          <Button type="submit" loading={save.isPending} disabled={cities.isPending || cities.isError}>Crear vuelo</Button>
          {onCancel ? <Button type="button" variant="ghost" onClick={onCancel}>Cancelar</Button> : null}
        </div>
      </fieldset>
    </form>
  )
}
