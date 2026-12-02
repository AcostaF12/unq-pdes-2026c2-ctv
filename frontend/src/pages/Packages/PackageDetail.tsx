import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useLocation, useParams } from 'react-router-dom'
import { getApiErrorMessage } from '../../api/errors'
import { getPackage, type Flight, type PagedResult, type Review, type TravelPackage, type TravelPackageDetail } from '../../api/packages'
import { buyPackage, hasPurchasedPackage } from '../../api/purchases'
import { createReview } from '../../api/reviews'
import { useAuth } from '../../auth/AuthContext'
import { LOGIN_PATH } from '../../router/paths'
import { Button } from '../../components/Button/Button'
import { CheckoutDialog } from '../../components/CheckoutDialog/CheckoutDialog'
import { EmptyState } from '../../components/EmptyState/EmptyState'
import { FavoriteButton } from '../../components/FavoriteButton/FavoriteButton'
import { ArrowLeftIcon, PlaneIcon } from '../../components/Icons/Icons'
import { Input } from '../../components/Input/Input'
import { ListSkeleton } from '../../components/ListSkeleton/ListSkeleton'
import { PhotoCarousel } from '../../components/PhotoCarousel/PhotoCarousel'
import { RelatedPackages } from '../../components/RelatedPackages/RelatedPackages'
import { Rating } from '../../components/Rating/Rating'
import { useToast } from '../../components/Toast/ToastProvider'
import { useFavorites } from '../../hooks/useFavorites'
import { flightNumber, formatFlightWhen, formatScore, seatsLabel, tripNights } from '../../lib/format'
import { queryKeys } from '../../query/keys'
import './packages.css'

const SCORE_BUCKETS = [
  { label: 'Excelente (9-10)', min: 9, max: 10 },
  { label: 'Muy bueno (7-8)', min: 7, max: 8 },
  { label: 'Regular (5-6)', min: 5, max: 6 },
  { label: 'Malo (0-4)', min: 0, max: 4 },
]

function FlightCard({ label, flight, index }: { label: string; flight: Flight; index: number }) {
  const seats = seatsLabel(flight.availability)
  return (
    <div className="flight-card reveal" style={{ ['--i' as string]: index }}>
      <p className="flight-card__label">
        <PlaneIcon size={13} className="flight-card__icon" />
        <span>{label}</span>
      </p>
      <p className="flight-card__route">
        {flight.origin} → {flight.destination}
      </p>
      <p className="flight-card__when">
        {flight.airline} · {formatFlightWhen(flight.flightDate, flight.departureTime)}
      </p>
      <p className="flight-card__meta">
        <span>Vuelo {flightNumber(flight)}</span>
        <span className={`flight-card__seats flight-card__seats--${seats.tone}`}>{seats.text}</span>
      </p>
    </div>
  )
}

function ReviewSummary({ reviews, average }: { reviews: Review[]; average: number | null }) {
  if (reviews.length === 0 || average == null) {
    return null
  }
  return (
    <div className="review-summary">
      <div className="review-summary__score">
        <strong>{formatScore(average)}</strong>
        <span>de 10</span>
        <Rating score={average} count={reviews.length} size="md" />
      </div>
      <ul className="review-summary__bars">
        {SCORE_BUCKETS.map((bucket) => {
          const count = reviews.filter(
            (review) => review.score >= bucket.min && review.score <= bucket.max,
          ).length
          return (
            <li key={bucket.label}>
              <span>{bucket.label}</span>
              <span className="review-summary__track" aria-hidden="true">
                <span
                  className="review-summary__fill"
                  style={{ width: `${(count / reviews.length) * 100}%` }}
                />
              </span>
              <span>{count}</span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export function PackageDetail() {
  const { id } = useParams()
  const location = useLocation()
  const packageId = Number(id)
  const invalidId = !Number.isFinite(packageId)
  const { user, isBuyer } = useAuth()
  const queryClient = useQueryClient()
  const toast = useToast()
  const favorites = useFavorites({ enabled: !invalidId && isBuyer })
  const [score, setScore] = useState(8)
  const [comment, setComment] = useState('')
  const [error, setError] = useState<string | null>(invalidId ? 'Paquete inválido.' : null)
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [stickyVisible, setStickyVisible] = useState(false)
  const actionsRef = useRef<HTMLDivElement>(null)

  const previewFromState = (location.state as { previewPackage?: TravelPackage } | null)?.previewPackage
  const placeholderDetail = (): TravelPackageDetail | undefined => {
    if (invalidId) return undefined
    let candidate = previewFromState?.id === packageId ? previewFromState : undefined
    if (!candidate) {
      for (const [, page] of queryClient.getQueriesData<PagedResult<TravelPackage>>({ queryKey: queryKeys.packages.all })) {
        const hit = page?.content?.find((item) => item.id === packageId)
        if (hit) {
          candidate = hit
          break
        }
      }
    }
    if (!candidate) return undefined
    return {
      ...candidate,
      outboundFlight: null,
      returnFlight: null,
      reviews: [],
      averageScore: candidate.averageScore ?? null,
    }
  }

  const detailQuery = useQuery({
    queryKey: queryKeys.packages.detail(packageId),
    queryFn: () => getPackage(packageId),
    enabled: !invalidId,
    placeholderData: placeholderDetail,
  })

  const purchasesQuery = useQuery({
    queryKey: queryKeys.purchases.ownsPackage(packageId),
    queryFn: () => hasPurchasedPackage(packageId),
    enabled: !invalidId && isBuyer,
  })

  const purchased = purchasesQuery.data ?? false
  const detail = detailQuery.data
  const favorited = favorites.isFavorite(packageId)
  const alreadyReviewed = Boolean(
    user && detail?.reviews.some((review) => review.buyerUsername === user.username),
  )

  useEffect(() => {
    const target = actionsRef.current
    if (!target || typeof IntersectionObserver === 'undefined') {
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        if (!entry) {
          return
        }
        setStickyVisible(!entry.isIntersecting && entry.boundingClientRect.top < 0)
      },
      { threshold: 0 },
    )
    observer.observe(target)
    return () => observer.disconnect()
  }, [detail?.id, isBuyer, user])

  const buyMutation = useMutation({
    mutationFn: (expectedPrice: number) => buyPackage(packageId, expectedPrice),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.purchases.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.packages.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.flights.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.favorites }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'sales'] }),
      ])
    },
    onError: async () => {
      // Seats may have just run out: refresh the flights so the dialog shows the real numbers.
      await queryClient.invalidateQueries({ queryKey: queryKeys.packages.detail(packageId) })
    },
  })

  const reviewMutation = useMutation({
    mutationFn: () => createReview(packageId, score, comment || undefined),
    onSuccess: async () => {
      setComment('')
      toast.show('Reseña publicada. ¡Gracias por contar tu experiencia!')
      await queryClient.invalidateQueries({ queryKey: queryKeys.packages.detail(packageId) })
      await queryClient.invalidateQueries({ queryKey: queryKeys.packages.all })
      await queryClient.invalidateQueries({ queryKey: queryKeys.purchases.all })
      await queryClient.invalidateQueries({ queryKey: queryKeys.favorites })
    },
  })

  const openCheckout = () => {
    setError(null)
    buyMutation.reset()
    setCheckoutOpen(true)
    void detailQuery.refetch()
  }

  const closeCheckout = () => {
    setCheckoutOpen(false)
    buyMutation.reset()
  }

  const onReview = (event: FormEvent) => {
    event.preventDefault()
    reviewMutation.mutate()
  }

  const loading = !detail && (detailQuery.isPending || (isBuyer && purchasesQuery.isPending))

  if (!invalidId && loading) {
    return (
      <section className="page">
        <ListSkeleton variant="detail" label="Cargando paquete" />
      </section>
    )
  }

  if (!detail) {
    const missingPackage = !invalidId && !detailQuery.error
    return (
      <section className="page">
        <EmptyState
          tone={missingPackage ? 'empty' : 'error'}
          title={missingPackage ? 'No encontramos este paquete' : 'Algo salió mal'}
          message={
            missingPackage
              ? 'Puede que lo hayan eliminado o que el enlace esté mal.'
              : (error ??
                getApiErrorMessage(detailQuery.error) ??
                'No pudimos cargar este paquete. Intentá de nuevo.')
          }
          action={
            <Link className="empty-state__cta" to="/trips" viewTransition>
              Volver al catálogo
            </Link>
          }
        />
      </section>
    )
  }

  const nights =
    detail.outboundFlight && detail.returnFlight
      ? tripNights(detail.outboundFlight.flightDate, detail.returnFlight.flightDate)
      : null
  const passengerName = user ? `${user.firstName} ${user.lastName}` : ''
  const checkoutStatus = buyMutation.isPending ? 'processing' : buyMutation.isSuccess ? 'success' : 'review'
  const favoriteError = favorites.error

  return (
    <section className="page">
      <Link className="catalog__back" to="/trips" viewTransition>
        <ArrowLeftIcon size={15} />
        <span>Volver</span>
      </Link>
      <article className="package-detail">
        <div className="package-detail__hero">
          <PhotoCarousel
            key={detail.destination.code}
            cityCode={detail.destination.code}
            alt={detail.hotel.name}
            viewTransitionName={`package-photo-${detail.id}`}
          />
          <p className="package-detail__route">
            {detail.origin.name} → {detail.destination.name}
          </p>
        </div>
        <div className="package-detail__body">
          <header className="package-detail__heading">
            <div className="package-detail__titles">
              <h1 className="page__title">{detail.name}</h1>
              <p className="package-detail__meta">
                {detail.agency.name} · {detail.hotel.name}
              </p>
              <Rating score={detail.averageScore} count={detail.reviews.length} size="md" />
              <ul className="package-detail__facts">
                {nights != null ? (
                  <li className="chip reveal" style={{ ['--i' as string]: 0 }}>
                    {nights} {nights === 1 ? 'noche' : 'noches'}
                  </li>
                ) : null}
                <li className="chip reveal" style={{ ['--i' as string]: nights != null ? 1 : 0 }}>
                  Vuelos incluidos
                </li>
                <li className="chip reveal" style={{ ['--i' as string]: nights != null ? 2 : 1 }}>
                  Hotel en {detail.hotel.city.name}
                </li>
              </ul>
            </div>
            <p className="package-detail__price">USD {detail.price}</p>
          </header>

          <div className="package-detail__arc-banner" aria-hidden="true">
            <span className="package-detail__iata">{detail.origin.code}</span>
            <div className="package-detail__arc-track-wrap">
              <svg className="package-detail__arc-svg" viewBox="0 0 320 44" fill="none">
                <path className="package-detail__arc-track" d="M 10 34 Q 160 2 310 34" />
                <path className="package-detail__arc-flow" d="M 10 34 Q 160 2 310 34" />
                <circle className="package-detail__arc-dot" cx="10" cy="34" r="3.5" />
                <circle className="package-detail__arc-dot" cx="310" cy="34" r="3.5" />
              </svg>
              <span className="package-detail__arc-plane">
                <PlaneIcon size={15} />
              </span>
            </div>
            <span className="package-detail__iata">{detail.destination.code}</span>
          </div>

          <div className="package-detail__flights">
            {detail.outboundFlight ? (
              <FlightCard label="Ida" flight={detail.outboundFlight} index={0} />
            ) : null}
            {detail.returnFlight ? (
              <FlightCard
                label="Vuelta"
                flight={detail.returnFlight}
                index={detail.outboundFlight ? 1 : 0}
              />
            ) : null}
          </div>

          {error || favoriteError ? (
            <p className="catalog__error" role="alert">
              {error ?? favoriteError}
            </p>
          ) : null}
          {isBuyer ? (
            <div className="catalog__actions" ref={actionsRef}>
              <Button
                type="button"
                onClick={openCheckout}
                disabled={purchased || detail.active === false || detail.agency.active === false}
              >
                {detail.active === false
                  ? 'Paquete archivado'
                  : detail.agency.active === false
                    ? 'Agencia inactiva'
                    : purchased
                      ? 'Ya comprado'
                      : 'Comprar'}
              </Button>
              <FavoriteButton
                variant="labeled"
                active={favorited}
                activeLabel="Quitar favorito"
                inactiveLabel="Favorito"
                disabled={!favorites.ready || favorites.isToggling(packageId)}
                onClick={() => favorites.toggle(detail)}
              />
              {purchased ? (
                <Link className="package-detail__link" to="/purchases" viewTransition>
                  Ver mis compras →
                </Link>
              ) : null}
            </div>
          ) : !user && detail.active !== false && detail.agency.active !== false ? (
            <div className="catalog__actions catalog__actions--guest" ref={actionsRef}>
              <Link
                className="btn package-detail__guest-cta"
                to={LOGIN_PATH}
                state={{ from: location }}
                viewTransition
              >
                Ingresar para comprar
              </Link>
              <Link
                className="btn btn--ghost package-detail__guest-register"
                to="/register"
                state={{ from: location }}
                viewTransition
              >
                Crear cuenta
              </Link>
              <span className="catalog__muted">Guardá favoritos y reservá en un paso.</span>
            </div>
          ) : null}
        </div>
      </article>

      <section className="package-reviews" aria-labelledby="package-reviews-title">
        <header className="package-reviews__head">
          <h2 id="package-reviews-title">Reseñas</h2>
          <p className="package-reviews__meta">
            {detail.reviews.length === 0
              ? 'Sin opiniones'
              : `${detail.reviews.length} ${detail.reviews.length === 1 ? 'opinión' : 'opiniones'}`}
          </p>
        </header>
        <ReviewSummary reviews={detail.reviews} average={detail.averageScore} />
        {detail.reviews.length === 0 ? (
          <p className="package-reviews__empty">Todavía no hay reseñas.</p>
        ) : (
          <ul className="package-reviews__list">
            {detail.reviews.map((review, index) => (
              <li
                className="review-item reveal"
                key={review.id}
                style={{ ['--i' as string]: index }}
              >
                <span className="review-item__avatar" aria-hidden="true">
                  {review.buyerUsername.slice(0, 1).toUpperCase()}
                </span>
                <div className="review-item__content">
                  <p className="review-item__head">
                    <strong>{review.buyerUsername}</strong>
                    <span className="review-item__score">{review.score}/10</span>
                  </p>
                  {review.comment ? <p className="review-item__comment">{review.comment}</p> : null}
                </div>
              </li>
            ))}
          </ul>
        )}
        {isBuyer && purchased && alreadyReviewed ? (
          <p className="package-reviews__note">Ya dejaste tu reseña para este viaje.</p>
        ) : null}
        {isBuyer && purchased && !alreadyReviewed ? (
          <form className="catalog__form package-reviews__form" onSubmit={onReview}>
            <fieldset className="score-picker">
              <legend>Puntaje (0-10)</legend>
              <div className="score-picker__options">
                {Array.from({ length: 11 }, (_, value) => (
                  <label key={value} className="score-picker__option">
                    <input
                      type="radio"
                      name="review-score"
                      value={value}
                      checked={score === value}
                      onChange={() => setScore(value)}
                    />
                    <span>{value}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <Input label="Comentario" value={comment} onChange={(event) => setComment(event.target.value)} />
            {reviewMutation.isError ? (
              <p className="catalog__error" role="alert">
                {getApiErrorMessage(reviewMutation.error) ?? 'No se pudo publicar la reseña.'}
              </p>
            ) : null}
            <Button type="submit" loading={reviewMutation.isPending}>
              Publicar reseña
            </Button>
          </form>
        ) : null}
      </section>

      <RelatedPackages
        title={`Más viajes a ${detail.destination.name}`}
        filters={{ destination: detail.destination.code }}
        excludeId={detail.id}
        seeAllTo={`/trips?destination=${encodeURIComponent(detail.destination.code)}`}
      />

      {(isBuyer || (!user && detail.active !== false && detail.agency.active !== false)) &&
      stickyVisible &&
      !checkoutOpen ? (
        <aside className="package-sticky-bar" aria-label="Resumen rápido de compra">
          <div className="package-sticky-bar__info">
            <span className="package-sticky-bar__name">{detail.name}</span>
            <strong className="package-sticky-bar__price">USD {detail.price}</strong>
          </div>
          {isBuyer ? (
            <Button
              type="button"
              onClick={openCheckout}
              disabled={purchased || detail.active === false || detail.agency.active === false}
            >
              {detail.active === false
                ? 'Paquete archivado'
                : detail.agency.active === false
                  ? 'Agencia inactiva'
                  : purchased
                    ? 'Ya comprado'
                    : 'Comprar'}
            </Button>
          ) : (
            <Link className="btn" to={LOGIN_PATH} state={{ from: location }} viewTransition>
              Ingresar para comprar
            </Link>
          )}
        </aside>
      ) : null}

      {checkoutOpen ? (
        <CheckoutDialog
          detail={detail}
          passengerName={passengerName}
          status={checkoutStatus}
          purchase={buyMutation.data}
          error={
            buyMutation.isError
              ? (getApiErrorMessage(buyMutation.error) ?? 'No se pudo completar la compra.')
              : null
          }
          checking={detailQuery.isFetching}
          availabilityError={detail.active === false
            ? 'Este paquete fue archivado y ya no admite nuevas compras.'
            : detail.agency.active === false
              ? 'La agencia está inactiva y ya no admite nuevas compras.'
              : detailQuery.isError ? 'No pudimos verificar la disponibilidad. Actualizá antes de confirmar.'
                : !detail.outboundFlight || !detail.returnFlight
                  ? 'No pudimos consultar ambos vuelos. Actualizá la disponibilidad antes de confirmar.'
                  : null}
          onRetry={() => void detailQuery.refetch()}
          onConfirm={() => {
            if (!buyMutation.isPending && !detailQuery.isFetching && !detailQuery.isError && detail.active !== false && detail.agency.active !== false && detail.outboundFlight && detail.returnFlight) buyMutation.mutate(detail.price)
          }}
          onClose={closeCheckout}
        />
      ) : null}
    </section>
  )
}
