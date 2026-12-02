import { useState, type CSSProperties } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import { listAgencies } from '../../api/agencies'
import { getApiErrorMessage } from '../../api/errors'
import {
  createPackage,
  deletePackage,
  searchAdminPackages,
  setPackageActive,
  updatePackage,
  type TravelPackage,
  type TravelPackagePayload,
} from '../../api/packages'
import { Button } from '../../components/Button/Button'
import { Input } from '../../components/Input/Input'
import { EmptyState } from '../../components/EmptyState/EmptyState'
import { ListSkeleton } from '../../components/ListSkeleton/ListSkeleton'
import { PackageForm } from '../../components/PackageForm/PackageForm'
import { Pagination } from '../../components/Pagination/Pagination'
import { Select } from '../../components/Select/Select'
import { queryKeys } from '../../query/keys'
import { ADMIN_PATH } from '../../router/paths'
import { AdminFlow } from './AdminFlow'
import '../Packages/packages.css'
import './admin.css'

const PAGE_SIZE = 10

type FormState = { mode: 'closed' } | { mode: 'create'; source?: TravelPackage } | { mode: 'edit'; travelPackage: TravelPackage }

interface ConfirmDeleteProps {
  travelPackage: TravelPackage
  pending: boolean
  error: string | null
  onConfirm: () => void
  onCancel: () => void
}

function ConfirmDelete({ travelPackage, pending, error, onConfirm, onCancel }: ConfirmDeleteProps) {
  return (
    <div
      className="admin-confirm"
      role="group"
      aria-label={`Confirmar eliminación de ${travelPackage.name}`}
      data-testid="confirm-delete"
    >
      <p>
        ¿Eliminar el paquete <strong>{travelPackage.name}</strong>? Esta acción no se puede deshacer.
      </p>
      {error ? (
        <p className="package-form__error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="page__actions">
        <Button type="button" loading={pending} onClick={onConfirm}>
          Confirmar eliminación
        </Button>
        <Button type="button" variant="ghost" autoFocus disabled={pending} onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    </div>
  )
}

export function AdminPackages() {
  const queryClient = useQueryClient()
  const [routeParams, setSearchParams] = useSearchParams()
  const [page, setPage] = useState(0)
  const [status, setStatus] = useState('all')
  const [nameDraft, setNameDraft] = useState('')
  const [name, setName] = useState('')
  const [form, setForm] = useState<FormState>(() => ({ mode: routeParams.get('new') === '1' ? 'create' : 'closed' }))
  const wantsNew = routeParams.get('new') === '1'
  const [prevWantsNew, setPrevWantsNew] = useState(wantsNew)
  if (wantsNew !== prevWantsNew) {
    setPrevWantsNew(wantsNew)
    if (wantsNew && form.mode === 'closed') {
      setForm({ mode: 'create' })
    }
  }
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const searchParams = {
    page,
    size: PAGE_SIZE,
    sort: 'name,asc',
    ...(status === 'all' ? {} : { active: status === 'active' }),
    ...(name ? { name } : {}),
  }
  const packagesQuery = useQuery({
    queryKey: [...queryKeys.packages.all, 'admin', searchParams],
    queryFn: () => searchAdminPackages(searchParams),
  })
  const agenciesQuery = useQuery({
    queryKey: queryKeys.agencies,
    queryFn: listAgencies,
  })

  const invalidatePackages = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.packages.all }),
      queryClient.invalidateQueries({ queryKey: ['admin', 'system'] }),
    ])
  }

  const statusMutation = useMutation({
    mutationFn: (item: TravelPackage) => setPackageActive(item.id, item.active === false),
    onSuccess: async (saved) => {
      setNotice(saved.active ? 'Paquete publicado.' : 'Paquete archivado. El historial se conserva.')
      await invalidatePackages()
    },
  })

  const saveMutation = useMutation({
    mutationFn: (payload: TravelPackagePayload) =>
      form.mode === 'edit' ? updatePackage(form.travelPackage.id, payload) : createPackage(payload),
    onSuccess: async () => {
      setNotice(form.mode === 'edit' ? 'Paquete actualizado.' : 'Paquete creado.')
      setForm({ mode: 'closed' })
      setSearchParams({}, { replace: true })
      await invalidatePackages()
    },
  })

  const deleteMutation = useMutation({
    mutationFn: deletePackage,
    onSuccess: async () => {
      setPendingDeleteId(null)
      setNotice('Paquete eliminado.')
      if (packagesQuery.data?.content.length === 1) {
        setPage((current) => Math.max(0, current - 1))
      }
      await invalidatePackages()
    },
  })

  const busy = saveMutation.isPending || statusMutation.isPending || deleteMutation.isPending
  const openForm = (next: FormState) => {
    if (busy) return
    saveMutation.reset()
    setNotice(null)
    setForm(next)
    if (next.mode === 'closed') setSearchParams({}, { replace: true })
  }

  const askDelete = (id: number) => {
    deleteMutation.reset()
    setNotice(null)
    setPendingDeleteId(id)
  }

  const result = packagesQuery.data
  const packages = result?.content ?? []
  const loadError = packagesQuery.error ?? agenciesQuery.error
  const saveError = saveMutation.isError
    ? (getApiErrorMessage(saveMutation.error) ?? 'No pudimos guardar el paquete. Intentá de nuevo.')
    : null
  const deleteError = deleteMutation.isError
    ? (getApiErrorMessage(deleteMutation.error) ?? 'No pudimos eliminar el paquete. Intentá de nuevo.')
    : null

  let list
  if (loadError) {
    list = (
      <EmptyState
        tone="error"
        title="Algo salió mal"
        message={getApiErrorMessage(loadError) ?? 'No pudimos cargar los paquetes. Intentá de nuevo.'}
        action={
          <Button
            type="button"
            onClick={() => {
              void packagesQuery.refetch()
              void agenciesQuery.refetch()
            }}
          >
            Reintentar
          </Button>
        }
      />
    )
  } else if (packagesQuery.isPending) {
    list = <ListSkeleton variant="rows" count={4} label="Cargando paquetes" />
  } else if (packages.length === 0) {
    list = <EmptyState title="Sin paquetes" message="Todavía no hay paquetes cargados." />
  } else {
    list = (
      <ul className="admin-list" aria-label="Paquetes cargados">
        {packages.map((item, index) => (
          <li
            key={item.id}
            className="admin-row reveal"
            style={{ '--i': index } as CSSProperties}
            data-testid="package-item"
          >
            <div className="admin-row__main">
              <h3 className="admin-row__title">
                <Link to={`/trips/${item.id}`}>{item.name}</Link>
              </h3>
              <p className="catalog__muted">Agencia: {item.agency.name}</p>
              <p className="catalog__muted">Estado: {item.active === false ? 'Archivado' : 'Publicado'}</p>
              <p className="catalog__route">
                {item.origin.name} → {item.destination.name}
              </p>
              <p className="catalog__muted">Hotel: {item.hotel.name}</p>
            </div>
            <p className="admin-row__meta">USD {item.price}</p>
            <div className="admin-row__actions">
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                aria-label={`${item.active === false ? 'Publicar' : 'Archivar'} ${item.name}`}
                onClick={() => {
                  statusMutation.reset()
                  setNotice(null)
                  statusMutation.mutate(item)
                }}
              >
                {item.active === false ? 'Publicar' : 'Archivar'}
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                aria-label={`Editar ${item.name}`}
                onClick={() => openForm({ mode: 'edit', travelPackage: item })}
              >
                Editar
              </Button>
              <Button type="button" variant="ghost" disabled={busy} aria-label={`Duplicar ${item.name}`} onClick={() => openForm({ mode: 'create', source: item })}>Duplicar</Button>
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                aria-label={`Eliminar ${item.name}`}
                onClick={() => askDelete(item.id)}
              >
                Eliminar
              </Button>
            </div>
            {pendingDeleteId === item.id ? (
              <ConfirmDelete
                travelPackage={item}
                pending={deleteMutation.isPending}
                error={deleteError}
                onConfirm={() => deleteMutation.mutate(item.id)}
                onCancel={() => setPendingDeleteId(null)}
              />
            ) : null}
          </li>
        ))}
      </ul>
    )
  }

  return (
    <section className="page">
      <Link className="catalog__back" to={ADMIN_PATH}>
        ← Administración
      </Link>
      <AdminFlow current="packages" />
      <div className="page__header">
        <h1 className="page__title">Paquetes</h1>
        {form.mode === 'closed' ? (
          <Button type="button" disabled={busy} onClick={() => openForm({ mode: 'create' })}>
            Nuevo paquete
          </Button>
        ) : null}
      </div>

      {notice ? (
        <p className="admin-notice" role="status">
          {notice}
        </p>
      ) : null}

      <form
        className="admin-filters"
        onSubmit={(event) => {
          event.preventDefault()
          setName(nameDraft.trim())
          setPage(0)
        }}
      >
        <Input label="Buscar paquete" value={nameDraft} onChange={(event) => setNameDraft(event.target.value)} />
        <Button type="submit">Buscar</Button>
      </form>
      <Select
        label="Estado del paquete"
        value={status}
        onChange={(event) => {
          setStatus(event.target.value)
          setPage(0)
        }}
      >
        <option value="all">Todos</option>
        <option value="active">Publicados</option>
        <option value="archived">Archivados</option>
      </Select>
      {statusMutation.error ? (
        <p role="alert" className="package-form__error">
          {getApiErrorMessage(statusMutation.error) ?? 'No se pudo cambiar el estado.'}
        </p>
      ) : null}

      {form.mode !== 'closed' ? (
        agenciesQuery.data ? (
          <PackageForm
            key={form.mode === 'edit' ? form.travelPackage.id : `new-${form.source?.id ?? ''}`}
            title={form.mode === 'edit' ? 'Editar paquete' : form.source ? 'Duplicar paquete' : 'Nuevo paquete'}
            submitLabel={form.mode === 'edit' ? 'Guardar cambios' : 'Crear paquete'}
            submitting={saveMutation.isPending}
            serverError={saveError}
            agencies={agenciesQuery.data}
            initialPackage={form.mode === 'edit' ? form.travelPackage : undefined}
            presetPackage={form.mode === 'create' ? form.source : undefined}
            defaultAgencyId={routeParams.get('agency') ?? undefined}
            onSubmit={(payload) => saveMutation.mutateAsync(payload)}
            onCancel={() => openForm({ mode: 'closed' })}
          />
        ) : agenciesQuery.isError ? (
          <EmptyState
            tone="error"
            title="No pudimos cargar las agencias"
            message={getApiErrorMessage(agenciesQuery.error) ?? 'Intentá de nuevo para poder armar el paquete.'}
            action={
              <div className="page__actions">
                <Button type="button" onClick={() => void agenciesQuery.refetch()}>
                  Reintentar agencias
                </Button>
                <Button type="button" variant="ghost" onClick={() => openForm({ mode: 'closed' })}>
                  Cancelar
                </Button>
              </div>
            }
          />
        ) : (
          <ListSkeleton variant="rows" count={3} label="Cargando formulario del paquete" />
        )
      ) : null}

      {list}

      {result ? <Pagination page={page} totalPages={result.totalPages} onPageChange={setPage} /> : null}
    </section>
  )
}
