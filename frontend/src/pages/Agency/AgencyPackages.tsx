import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { getApiErrorMessage } from '../../api/errors'
import {
  createPackage,
  deletePackage,
  getAgencyPackages,
  updatePackage,
  setPackageActive,
  type TravelPackage,
  type TravelPackagePayload,
} from '../../api/packages'
import { Button } from '../../components/Button/Button'
import { EmptyState } from '../../components/EmptyState/EmptyState'
import { ListSkeleton } from '../../components/ListSkeleton/ListSkeleton'
import { PackageForm } from '../../components/PackageForm/PackageForm'
import { queryKeys } from '../../query/keys'
import { AdminStatusBadge } from '../Admin/AdminStatusBadge'
import '../Admin/admin.css'
import '../Packages/packages.css'
import './AgencyPackages.css'

interface PackageRowProps {
  item: TravelPackage
  archived?: boolean
  statusPending: boolean
  savePending: boolean
  editing: boolean
  deleting: boolean
  onStatus: () => void
  onEdit: () => void
  onDelete: () => void
  onDuplicate: () => void
}

function PackageRow({
  item,
  archived = false,
  statusPending,
  savePending,
  editing,
  deleting,
  onStatus,
  onEdit,
  onDelete,
  onDuplicate,
}: PackageRowProps) {
  const archivedItem = item.active === false

  return (
    <li className={archived ? 'agency-package agency-package--archived' : 'agency-package'}>
      <div className="agency-package__main">
        <div className="agency-package__top">
          <h3 className="agency-package__title">
            <Link to={`/trips/${item.id}`}>{item.name}</Link>
          </h3>
          <AdminStatusBadge
            active={!archivedItem}
            activeLabel="Publicado"
            inactiveLabel="Archivado"
          />
        </div>
        <p className="agency-package__route">
          {item.origin.name} → {item.destination.name}
        </p>
      </div>
      <p className="agency-package__price">USD {item.price}</p>
      <div className="agency-package__actions">
        <Button
          type="button"
          variant="ghost"
          aria-label={archivedItem ? 'Publicar' : 'Archivar'}
          disabled={statusPending}
          onClick={onStatus}
        >
          {archivedItem ? 'Publicar' : 'Archivar'}
        </Button>
        <Button
          type="button"
          variant="ghost"
          aria-label={`Editar ${item.name}`}
          disabled={savePending}
          onClick={onEdit}
        >
          Editar
        </Button>
        <Button type="button" variant="ghost" disabled={savePending} aria-label={`Duplicar ${item.name}`} onClick={onDuplicate}>Duplicar</Button>
        <Button
          type="button"
          variant="ghost"
          className="agency-package__delete"
          aria-label="Eliminar"
          disabled={savePending || editing}
          onClick={onDelete}
          loading={deleting}
        >
          Eliminar
        </Button>
      </div>
    </li>
  )
}

function AgencyPackageLists({
  packages,
  archiveOpen,
  onArchiveToggle,
  statusPending,
  savePending,
  editingId,
  deletingId,
  onStatus,
  onEdit,
  onDelete,
  onDuplicate,
}: {
  packages: TravelPackage[]
  archiveOpen: boolean
  onArchiveToggle: (open: boolean) => void
  statusPending: boolean
  savePending: boolean
  editingId: number | undefined
  deletingId: number | undefined
  onStatus: (item: TravelPackage) => void
  onEdit: (item: TravelPackage) => void
  onDelete: (id: number) => void
  onDuplicate: (item: TravelPackage) => void
}) {
  const published = packages.filter((item) => item.active !== false)
  const archived = packages.filter((item) => item.active === false)

  return (
    <>
      <section className="agency-catalog" aria-labelledby="published-packages">
        <div className="agency-packages__list-head">
          <h2 id="published-packages" className="agency-packages__list-title">
            Publicados
          </h2>
          <p className="agency-packages__count">
            {published.length === 0 ? 'Ninguno a la venta' : `${published.length} a la venta`}
          </p>
        </div>
        {published.length === 0 ? (
          <p className="agency-catalog__empty">No hay paquetes publicados.</p>
        ) : (
          <ul className="agency-packages__grid">
            {published.map((item) => (
              <PackageRow
                key={item.id}
                item={item}
                statusPending={statusPending}
                savePending={savePending}
                editing={editingId === item.id}
                deleting={deletingId === item.id}
                onStatus={() => onStatus(item)}
                onEdit={() => onEdit(item)}
                onDelete={() => onDelete(item.id)}
                onDuplicate={() => onDuplicate(item)}
              />
            ))}
          </ul>
        )}
      </section>

      {archived.length > 0 ? (
        <section className="agency-archive" aria-labelledby="archived-packages">
          <details className="agency-archive__panel" open={archiveOpen}>
            <summary
              className="agency-archive__summary"
              onClick={(event) => {
                event.preventDefault()
                onArchiveToggle(!archiveOpen)
              }}
            >
              <span className="agency-archive__chevron" aria-hidden="true" />
              <h2 id="archived-packages" className="agency-packages__list-title">
                Archivados
              </h2>
              <span className="agency-packages__count">
                {archived.length === 1 ? '1 paquete' : `${archived.length} paquetes`}
              </span>
            </summary>
            <p className="agency-archive__hint">
              No aparecen en el catálogo. Podés volver a publicarlos cuando quieras.
            </p>
            <ul className="agency-packages__grid">
              {archived.map((item) => (
                <PackageRow
                  key={item.id}
                  item={item}
                  archived
                  statusPending={statusPending}
                  savePending={savePending}
                  editing={editingId === item.id}
                  deleting={deletingId === item.id}
                  onStatus={() => onStatus(item)}
                  onEdit={() => onEdit(item)}
                  onDelete={() => onDelete(item.id)}
                  onDuplicate={() => onDuplicate(item)}
                />
              ))}
            </ul>
          </details>
        </section>
      ) : null}
    </>
  )
}

export function AgencyPackages() {
  const queryClient = useQueryClient()
  const [formKey, setFormKey] = useState(0)
  const [editingPackage, setEditingPackage] = useState<TravelPackage | null>(null)
  const [presetPackage, setPresetPackage] = useState<TravelPackage | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [archiveOpen, setArchiveOpen] = useState(true)
  const formAnchor = useRef<HTMLDivElement>(null)

  const packagesQuery = useQuery({
    queryKey: queryKeys.packages.agency,
    queryFn: getAgencyPackages,
  })

  const packages = packagesQuery.data ?? []

  const invalidatePackages = async () => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.packages.all })
  }

  const saveMutation = useMutation({
    mutationFn: (payload: TravelPackagePayload) =>
      editingPackage ? updatePackage(editingPackage.id, payload) : createPackage(payload),
    onSuccess: async () => {
      setFormKey((key) => key + 1)
      setMessage(editingPackage ? 'Paquete actualizado.' : 'Paquete creado.')
      setEditingPackage(null)
      setPresetPackage(null)
      await invalidatePackages()
    },
  })

  const deleteMutation = useMutation({
    mutationFn: deletePackage,
    onSuccess: async () => {
      setMessage('Paquete eliminado. Deja de ofrecerse y sale de esta lista.')
      await invalidatePackages()
    },
  })

  const statusMutation = useMutation({
    mutationFn: ({ id, active }: { id: number; active: boolean }) => setPackageActive(id, active),
    onSuccess: async (saved) => {
      if (!saved.active) {
        setArchiveOpen(true)
      }
      setMessage(saved.active ? 'Paquete publicado.' : 'Paquete archivado. El historial se conserva.')
      await invalidatePackages()
    },
  })

  useEffect(() => {
    if (formKey === 0) {
      return
    }
    if (typeof formAnchor.current?.scrollIntoView === 'function') {
      formAnchor.current.scrollIntoView({ block: 'start' })
    }
  }, [editingPackage, formKey])

  const busy = saveMutation.isPending || statusMutation.isPending || deleteMutation.isPending
  const openForm = (travelPackage: TravelPackage | null) => {
    if (busy) return
    saveMutation.reset()
    setMessage(null)
    setEditingPackage(travelPackage)
    setPresetPackage(null)
    setFormKey((key) => key + 1)
  }

  const onSave = (payload: TravelPackagePayload) => {
    setMessage(null)
    return saveMutation.mutateAsync(payload)
  }

  const loadError = packagesQuery.error
  const deleteError = deleteMutation.error
  const loading = packagesQuery.isPending

  return (
    <section className="page agency-packages">
      <header className="agency-packages__intro">
        <p className="catalog__eyebrow">Tu catálogo</p>
        <h1 className="page__title">Paquetes de la agencia</h1>
        <p className="catalog__muted">
          Elegí hotel y vuelos. Al guardarlo queda publicado. Archivarlo lo saca del catálogo y conserva el historial.
        </p>
      </header>
      <ol className="agency-steps" aria-label="Cómo se arma un paquete">
        <li>
          <span>1</span>
          Hotel
        </li>
        <li>
          <span>2</span>
          Vuelos de ida y vuelta
        </li>
        <li>
          <span>3</span>
          Publicar o archivar
        </li>
      </ol>
      <p className="agency-packages__note">
        Los vuelos los carga un administrador. Acá se eligen, no se crean.{' '}
        <Link to="/agency/sales">Ver ventas</Link>
      </p>
      {statusMutation.error ? (
        <p role="alert" className="catalog__error">
          {getApiErrorMessage(statusMutation.error) ?? 'No se pudo cambiar el estado.'}
        </p>
      ) : null}
      {deleteError && !loadError ? (
        <p className="catalog__error" role="alert">
          {getApiErrorMessage(deleteError) ?? 'No se pudo eliminar el paquete.'}
        </p>
      ) : null}
      {message ? (
        <p className="admin-notice" role="status">
          {message}
        </p>
      ) : null}

      <div ref={formAnchor}>
      <PackageForm
        key={formKey}
        title={editingPackage ? 'Editar paquete' : presetPackage ? 'Duplicar paquete' : 'Nuevo paquete'}
        submitLabel={editingPackage ? 'Guardar cambios' : 'Crear paquete'}
        initialPackage={editingPackage ?? undefined}
        presetPackage={presetPackage ?? undefined}
        submitting={saveMutation.isPending}
        serverError={
          saveMutation.isError
            ? (getApiErrorMessage(saveMutation.error) ?? 'No se pudo guardar el paquete.')
            : null
        }
        onSubmit={onSave}
        onCancel={editingPackage || presetPackage ? () => openForm(null) : undefined}
      />
      </div>

      {loadError ? (
        <EmptyState
          tone="error"
          title="Algo salió mal"
          message={getApiErrorMessage(loadError) ?? 'No pudimos cargar la agencia. Intentá de nuevo.'}
          action={
            <Button
              type="button"
              onClick={() => {
                void packagesQuery.refetch()
              }}
            >
              Reintentar
            </Button>
          }
        />
      ) : loading ? (
        <ListSkeleton variant="cards" withMedia={false} label="Cargando paquetes de la agencia" />
      ) : packages.length === 0 ? (
        <EmptyState title="Sin paquetes" message="Creá el primero con el formulario de arriba." />
      ) : (
        <AgencyPackageLists
          packages={packages}
          archiveOpen={archiveOpen}
          onArchiveToggle={setArchiveOpen}
          statusPending={busy}
          savePending={busy}
          editingId={editingPackage?.id}
          deletingId={deleteMutation.isPending ? deleteMutation.variables : undefined}
          onStatus={(item) => statusMutation.mutate({ id: item.id, active: item.active === false })}
          onEdit={openForm}
          onDuplicate={(item) => { openForm(null); setPresetPackage(item) }}
          onDelete={(id) => deleteMutation.mutate(id)}
        />
      )}
    </section>
  )
}
