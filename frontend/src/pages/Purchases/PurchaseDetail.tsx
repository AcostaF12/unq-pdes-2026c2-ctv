import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import { getApiErrorMessage, isNotFoundError } from '../../api/errors'
import type { Flight } from '../../api/packages'
import { getPurchase } from '../../api/purchases'
import { createReview } from '../../api/reviews'
import { useAuth } from '../../auth/AuthContext'
import { Button } from '../../components/Button/Button'
import { CancelPurchase } from '../../components/CancelPurchase/CancelPurchase'
import { EmptyState } from '../../components/EmptyState/EmptyState'
import { HotelPhoto } from '../../components/HotelPhoto/HotelPhoto'
import { ListSkeleton } from '../../components/ListSkeleton/ListSkeleton'
import { PurchaseStatusBadge } from '../../components/PurchaseStatusBadge/PurchaseStatusBadge'
import { Rating } from '../../components/Rating/Rating'
import { ReviewComposer } from '../../components/Reviews/ReviewComposer'
import { useToast } from '../../components/Toast/ToastProvider'
import {
  confirmationCode,
  flightNumber,
  formatFlightWhen,
  formatPurchaseDateTime,
  tripNights,
} from '../../lib/format'
import { isCancelled } from '../../lib/purchaseStatus'
import { queryKeys } from '../../query/keys'
import './Purchases.css'
import './PurchaseDetail.css'

function ItineraryLeg({
  label,
  flight,
  fallbackId,
  from,
  to,
}: {
  label: string
  flight: Flight | null
  fallbackId: number
  from: string
  to: string
}) {
  return (
    <li className="itinerary__leg">
      <span className="itinerary__label">{label}</span>
      <p className="itinerary__route">
        {flight?.origin ?? from} → {flight?.destination ?? to}
      </p>
      {flight ? (
        <>
          <p className="itinerary__when">{formatFlightWhen(flight.flightDate, flight.departureTime)}</p>
          <p className="itinerary__meta">
            {flight.airline} · Vuelo {flightNumber(flight)}
          </p>
        </>
      ) : (
        <p className="itinerary__meta">Vuelo #{fallbackId} · datos no disponibles por ahora</p>
      )}
    </li>
  )
}

export function PurchaseDetail() {
  const { id } = useParams()
  const purchaseId = Number(id)
  const invalidId = !Number.isInteger(purchaseId)
  const { isBuyer, isAdmin, user } = useAuth()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [composerOpen, setComposerOpen] = useState(false)
  const backPath = isAdmin ? '/admin/sales' : isBuyer ? '/purchases' : '/agency/sales'
  const backLabel = isBuyer ? '← Mis compras' : '← Ventas'

  const purchaseQuery = useQuery({
    queryKey: queryKeys.purchases.detail(purchaseId),
    queryFn: () => getPurchase(purchaseId),
    enabled: !invalidId,
  })

  const reviewMutation = useMutation({
    mutationFn: ({ packageId, score, comment }: { packageId: number; score: number; comment?: string }) =>
      createReview(packageId, score, comment),
    onSuccess: async (_created, variables) => {
      setComposerOpen(false)
      toast.show('Reseña publicada. ¡Gracias por contar tu experiencia!')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.purchases.detail(purchaseId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.packages.detail(variables.packageId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.packages.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.favorites }),
      ])
    },
  })

  if (!invalidId && purchaseQuery.isPending) {
    return (
      <section className="page">
        <ListSkeleton variant="detail" label="Cargando compra" />
      </section>
    )
  }

  const purchase = purchaseQuery.data
  if (!purchase) {
    const missing = invalidId || isNotFoundError(purchaseQuery.error)
    return (
      <section className="page">
        <EmptyState
          tone={missing ? 'empty' : 'error'}
          title={missing ? 'No encontramos esta compra' : 'Algo salió mal'}
          message={
            missing
              ? 'Puede que el enlace esté mal o que no tengas acceso a ella.'
              : (getApiErrorMessage(purchaseQuery.error) ??
                'No pudimos cargar esta compra. Intentá de nuevo.')
          }
          action={
            <Link className="empty-state__cta" to={backPath}>
              Volver
            </Link>
          }
        />
      </section>
    )
  }

  const { travelPackage, buyer, outboundFlight, returnFlight, review } = purchase
  const nights =
    outboundFlight && returnFlight ? tripNights(outboundFlight.flightDate, returnFlight.flightDate) : null
  const cancelled = isCancelled(purchase)
  const canCancel = isBuyer && !cancelled && user?.username === buyer.username

  return (
    <section className="page purchase-detail">
      <Link className="catalog__back purchase-detail__back" to={backPath}>
        {backLabel}
      </Link>

      <header className="purchase-detail__intro">
        <p className="purchase-detail__kicker">{cancelled ? 'Compra cancelada' : 'Compra confirmada'}</p>
        <h1 className="page__title">{travelPackage.name}</h1>
        <p className="purchase-detail__sub">
          <span className="purchase-ticket__code">{confirmationCode(purchase.id)}</span>
          <time dateTime={purchase.purchasedAt}>{formatPurchaseDateTime(purchase.purchasedAt)}</time>
          <PurchaseStatusBadge purchase={purchase} />
        </p>
      </header>

      <article className="pass reveal" style={{ ['--i' as string]: 1 }}>
        <div className="pass__main">
          <div className="pass__cities" aria-label={`${travelPackage.origin.name} a ${travelPackage.destination.name}`}>
            <div>
              <strong>{travelPackage.origin.code}</strong>
              <span>{travelPackage.origin.name}</span>
            </div>
            <span className="pass__plane" aria-hidden="true">
              ✈
            </span>
            <div>
              <strong>{travelPackage.destination.code}</strong>
              <span>{travelPackage.destination.name}</span>
            </div>
          </div>
          <ol className="itinerary">
            <ItineraryLeg
              label="Ida"
              flight={outboundFlight}
              fallbackId={travelPackage.outboundFlightId}
              from={travelPackage.origin.code}
              to={travelPackage.destination.code}
            />
            <ItineraryLeg
              label="Vuelta"
              flight={returnFlight}
              fallbackId={travelPackage.returnFlightId}
              from={travelPackage.destination.code}
              to={travelPackage.origin.code}
            />
          </ol>
          {nights != null ? (
            <p className="pass__nights">
              {nights} {nights === 1 ? 'noche' : 'noches'} en {travelPackage.hotel.city.name}
            </p>
          ) : null}
        </div>
        <div className="pass__stub">
          <p className="purchase-ticket__price">
            <span className="purchase-ticket__price-label">Precio abonado</span>
            <span className="purchase-ticket__amount">USD {purchase.purchasePrice}</span>
          </p>
          <span className="pass__barcode" aria-hidden="true" />
          <span className="pass__stamp" aria-hidden="true">
            {cancelled ? 'Cancelada' : 'Confirmada'}
          </span>
        </div>
      </article>

      <div className="purchase-detail__grid">
        <section className="detail-card reveal" style={{ ['--i' as string]: 2 }}>
          <h2>Pasajero</h2>
          <p className="detail-card__strong">
            {buyer.firstName} {buyer.lastName}
          </p>
          <p className="catalog__muted">@{buyer.username}</p>
        </section>
        <section className="detail-card reveal" style={{ ['--i' as string]: 3 }}>
          <h2>Agencia</h2>
          <p className="detail-card__strong">{travelPackage.agency.name}</p>
          <p className="catalog__muted">Paquete #{travelPackage.id}</p>
        </section>
        <section className="detail-card detail-card--hotel reveal" style={{ ['--i' as string]: 4 }}>
          <HotelPhoto
            src={travelPackage.hotel.photoUrl}
            alt={travelPackage.hotel.name}
            cityCode={travelPackage.hotel.city.code}
          />
          <div className="detail-card__hotel-body">
            <h2>Hotel</h2>
            <p className="detail-card__strong">{travelPackage.hotel.name}</p>
            <p className="catalog__muted">{travelPackage.hotel.city.name}</p>
          </div>
        </section>
      </div>

      {isBuyer ? (
        <section className="detail-card detail-card--review reveal" style={{ ['--i' as string]: 5 }}>
          <h2>Tu reseña</h2>
          {review ? (
            <div className="detail-card__review-published">
              <div className="detail-card__review-head">
                <p className="detail-card__strong">{review.score}/10</p>
                <Rating score={review.score} size="md" />
              </div>
              {review.comment ? (
                <p className="detail-card__comment">{review.comment}</p>
              ) : (
                <p className="catalog__muted">Sin comentario escrito.</p>
              )}
            </div>
          ) : cancelled ? (
            <p className="catalog__muted">Las compras canceladas no admiten reseña.</p>
          ) : (
            <>
              <p className="catalog__muted">
                Todavía no calificaste este viaje. Podés dejar tu reseña acá mismo o en la ficha del paquete.
              </p>
              {composerOpen ? (
                <ReviewComposer
                  compact
                  isPending={reviewMutation.isPending}
                  error={reviewMutation.isError ? reviewMutation.error : undefined}
                  onCancel={() => {
                    setComposerOpen(false)
                    reviewMutation.reset()
                  }}
                  onSubmit={(score, comment) =>
                    reviewMutation
                      .mutateAsync({ packageId: travelPackage.id, score, comment })
                      .catch(() => undefined)
                  }
                />
              ) : (
                <div className="detail-card__review-actions">
                  <Button type="button" onClick={() => setComposerOpen(true)}>
                    Calificar ahora
                  </Button>
                  <Link
                    className="purchase-ticket__link purchase-ticket__link--ghost"
                    to={`/trips/${travelPackage.id}`}
                    viewTransition
                  >
                    Dejar reseña →
                  </Link>
                </div>
              )}
            </>
          )}
        </section>
      ) : null}

      <div className="purchase-detail__actions">
        <Button type="button" onClick={() => window.print()}>
          Imprimir comprobante
        </Button>
        <Link
          className="purchase-ticket__link purchase-ticket__link--ghost purchase-detail__package-link"
          to={`/trips/${travelPackage.id}`}
        >
          Ver el paquete
        </Link>
        {canCancel ? <CancelPurchase purchaseId={purchase.id} packageName={travelPackage.name} /> : null}
      </div>
    </section>
  )
}
