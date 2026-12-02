import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createAgency, type CreateAgencyPayload } from '../../api/agencies'
import { listCities } from '../../api/cities'
import { getApiErrorMessage } from '../../api/errors'
import { createHotel, type Hotel, type HotelRequest } from '../../api/hotels'
import type { Agency } from '../../api/packages'
import { queryKeys } from '../../query/keys'
import { Button } from '../Button/Button'
import { Input } from '../Input/Input'
import { Select } from '../Select/Select'

interface BaseProps { onCancel: () => void; onPendingChange: (pending: boolean) => void }

export function QuickHotelForm({ onSaved, onCancel, onPendingChange }: BaseProps & { onSaved: (hotel: Hotel) => void }) {
  const client = useQueryClient()
  const cities = useQuery({ queryKey: queryKeys.cities, queryFn: listCities })
  const [name, setName] = useState('')
  const [cityCode, setCityCode] = useState('')
  const [photoUrl, setPhotoUrl] = useState('')
  const save = useMutation({ mutationFn: (payload: HotelRequest) => createHotel(payload), onSuccess: async (hotel) => {
    client.setQueryData<Hotel[]>(queryKeys.hotels.all, (current) => [...(current ?? []).filter((item) => item.id !== hotel.id), hotel])
    await client.invalidateQueries({ queryKey: queryKeys.hotels.all })
    onSaved(hotel)
  }, onSettled: () => onPendingChange(false) })
  return <form aria-label="Nuevo hotel" onSubmit={(event) => {
    event.preventDefault()
    if (save.isPending) return
    onPendingChange(true)
    save.mutate({ name: name.trim(), cityCode, photoUrl: photoUrl.trim() })
  }}>
    <p className="package-form__hint">El hotel se agrega al catálogo y queda seleccionado en el paquete.</p>
    <fieldset className="package-form__fieldset" disabled={save.isPending}>
      <div className="package-form__grid">
        <Input label="Nombre del hotel" value={name} onChange={(event) => setName(event.target.value)} required pattern=".*\S.*" />
        <Select label="Ciudad del hotel" value={cityCode} onChange={(event) => setCityCode(event.target.value)} required disabled={cities.isPending || cities.isError}>
          <option value="">Elegí una ciudad</option>
          {(cities.data ?? []).map((city) => <option key={city.code} value={city.code}>{city.name} ({city.code})</option>)}
        </Select>
        <Input label="URL de la foto" type="url" value={photoUrl} onChange={(event) => setPhotoUrl(event.target.value)} required />
      </div>
      {cities.isError ? <p role="alert">No pudimos cargar las ciudades. <Button type="button" onClick={() => void cities.refetch()}>Reintentar ciudades</Button></p> : null}
      {save.isError ? <p className="package-form__error" role="alert">{getApiErrorMessage(save.error) ?? 'No pudimos crear el hotel.'}</p> : null}
      <div className="page__actions"><Button loading={save.isPending} disabled={cities.isPending || cities.isError}>Crear hotel</Button><Button type="button" variant="ghost" onClick={onCancel}>Cancelar</Button></div>
    </fieldset>
  </form>
}

export function QuickAgencyForm({ onSaved, onCancel, onPendingChange }: BaseProps & { onSaved: (agency: Agency) => void }) {
  const client = useQueryClient()
  const [values, setValues] = useState({ name: '', username: '', password: '', firstName: '', lastName: '' })
  const [validation, setValidation] = useState<string | null>(null)
  const save = useMutation({ mutationFn: (payload: CreateAgencyPayload) => createAgency(payload), onSuccess: async (agency) => {
    setValues({ name: '', username: '', password: '', firstName: '', lastName: '' })
    client.setQueryData<Agency[]>(queryKeys.agencies, (current) => [...(current ?? []).filter((item) => item.id !== agency.id), agency])
    await Promise.all([client.invalidateQueries({ queryKey: queryKeys.agencies }), client.invalidateQueries({ queryKey: queryKeys.adminUsers })])
    onSaved(agency)
  }, onSettled: () => onPendingChange(false) })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (save.isPending) return
    if (new TextEncoder().encode(values.password).length > 72) { setValidation('La contraseña supera los 72 bytes. Usá una más corta.'); return }
    setValidation(null)
    onPendingChange(true)
    save.mutate({ ...values, name: values.name.trim(), username: values.username.trim(), firstName: values.firstName.trim(), lastName: values.lastName.trim() })
  }
  return <form aria-label="Nueva agencia" onSubmit={submit}>
    <p className="package-form__hint">Creá la agencia junto con la cuenta de su responsable para empezar a operar.</p>
    <fieldset className="package-form__fieldset" disabled={save.isPending}>
      <div className="package-form__grid">
        <Input label="Nombre de agencia" required maxLength={120} pattern=".*\S.*" value={values.name} onChange={(e) => setValues({ ...values, name: e.target.value })} />
        <Input label="Usuario" required minLength={3} maxLength={60} pattern="[A-Za-z0-9_.\-]{3,60}" autoComplete="off" value={values.username} onChange={(e) => setValues({ ...values, username: e.target.value })} />
        <Input label="Contraseña inicial" type="password" required minLength={6} maxLength={72} autoComplete="new-password" value={values.password} onChange={(e) => setValues({ ...values, password: e.target.value })} />
        <Input label="Nombre del responsable" required maxLength={80} pattern=".*\S.*" value={values.firstName} onChange={(e) => setValues({ ...values, firstName: e.target.value })} />
        <Input label="Apellido del responsable" required maxLength={80} pattern=".*\S.*" value={values.lastName} onChange={(e) => setValues({ ...values, lastName: e.target.value })} />
      </div>
      {validation || save.isError ? <p className="package-form__error" role="alert">{validation ?? getApiErrorMessage(save.error) ?? 'No pudimos crear la agencia.'}</p> : null}
      <div className="page__actions"><Button loading={save.isPending}>Crear agencia</Button><Button type="button" variant="ghost" onClick={onCancel}>Cancelar</Button></div>
    </fieldset>
  </form>
}
