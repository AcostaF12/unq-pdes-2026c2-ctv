import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useLocation, useParams } from 'react-router-dom'
import { getApiErrorMessage } from '../../api/errors'
import { getPackage, type Flight, type PagedResult, type TravelPackage, type TravelPackageDetail } from '../../api/packages'
import { buyPackage, hasPurchasedPackage } from '../../api/purchases'
import { createReview } from '../../api/reviews'
import { useAuth } from '../../auth/AuthContext'
import { LOGIN_PATH } from '../../router/paths'
import { Button } from '../../components/Button/Button'
import { CheckoutDialog } from '../../components/CheckoutDialog/CheckoutDialog'
import { EmptyState } from '../../components/EmptyState/EmptyState'
import { FavoriteButton } from '../../components/FavoriteButton/FavoriteButton'
import { ArrowLeftIcon, BuildingIcon, PlaneIcon, ShieldCheckIcon } from '../../components/Icons/Icons'
import { ListSkeleton } from '../../components/ListSkeleton/ListSkeleton'
import { PhotoCarousel } from '../../components/PhotoCarousel/PhotoCarousel'
import { RelatedPackages } from '../../components/RelatedPackages/RelatedPackages'
import { Rating } from '../../components/Rating/Rating'
import { ReviewSection } from '../../components/Reviews/ReviewSection'
import { useToast } from '../../components/Toast/ToastProvider'
import { useFavorites } from '../../hooks/useFavorites'
import { flightNumber, formatFlightWhen, seatsLabel, tripNights } from '../../lib/format'
import { queryKeys } from '../../query/keys'
import './packages.css'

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

export function PackageDetail() {
  const { id } = useParams()
  const location = useLocation()
  const packageId = Number(id)
  const invalidId = !Number.isFinite(packageId)
  const { user, isBuyer } = useAuth()
  const queryClient = useQueryClient()
  const toast = useToast()
  const favorites = useFavorites({ enabled: !invalidId && isBuyer })
  const [error, setError] = useState<string | null>(invalidId ? 'Paquete inválido.' : null)
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [stickyVisible, setStickyVisible] = useState(false)
  const actionsRef = useRef<HTMLDivElement>(null)
  const confirmLockRef = useRef(false)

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
      confirmLockRef.current = false
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.purchases.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.packages.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.flights.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.favorites }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'sales'] }),
      ])
    },
    onError: async () => {
      confirmLockRef.current = false
      // Seats may have just run out or another tab already bought it: refresh detail and ownership.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.packages.detail(packageId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.purchases.ownsPackage(packageId) }),
      ])
    },
  })

  const reviewMutation = useMutation({
    mutationFn: ({ score, comment }: { score: number; comment?: string }) =>
      createReview(packageId, score, comment),
    onSuccess: async () => {
      toast.show('Reseña publicada. ¡Gracias por contar tu experiencia!')
      await queryClient.invalidateQueries({ queryKey: queryKeys.packages.detail(packageId) })
      await queryClient.invalidateQueries({ queryKey: queryKeys.packages.all })
      await queryClient.invalidateQueries({ queryKey: queryKeys.purchases.all })
      await queryClient.invalidateQueries({ queryKey: queryKeys.favorites })
    },
  })

  const openCheckout = () => {
    setError(null)
    confirmLockRef.current = false
    buyMutation.reset()
    setCheckoutOpen(true)
    void detailQuery.refetch()
  }

  const closeCheckout = () => {
    confirmLockRef.current = false
    setCheckoutOpen(false)
    buyMutation.reset()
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
              <a className="package-detail__rating-link" href="#reviews">
                <Rating score={detail.averageScore} count={detail.reviews.length} size="md" />
              </a>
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
          </header>

          <div className="package-detail__workspace">
            <div className="package-detail__main">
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

              <section className="package-detail__hotel-box" aria-label="Alojamiento incluido">
                <span className="package-detail__hotel-icon" aria-hidden="true">
                  <BuildingIcon size={18} />
                </span>
                <div>
                  <span className="package-detail__hotel-kicker">Alojamiento incluido</span>
                  <strong>{detail.hotel.name}</strong>
                  <p>
                    {detail.hotel.city.name} · Operado por {detail.agency.name}
                    {nights != null ? ` · ${nights} ${nights === 1 ? 'noche' : 'noches'}` : ''}
                  </p>
                </div>
              </section>
            </div>

            <aside className="package-booking-panel" aria-label="Resumen de reserva" ref={actionsRef}>
              <div className="package-booking-panel__top">
                <div>
                  <span className="package-booking-panel__label">Precio final del paquete</span>
                  <p className="package-detail__price">USD {detail.price}</p>
                </div>
                {nights != null ? (
                  <span className="package-booking-panel__badge">
                    {nights} {nights === 1 ? 'noche' : 'noches'}
                  </span>
                ) : null}
              </div>

              <ul className="package-booking-panel__inclusions">
                <li>Vuelos ida y vuelta incluidos</li>
                <li>Estadía en {detail.hotel.name}</li>
                <li>Operado por {detail.agency.name}</li>
              </ul>

              {error || favoriteError ? (
                <p className="catalog__error" role="alert">
                  {error ?? favoriteError}
                </p>
              ) : null}

              {isBuyer ? (
                <div className="catalog__actions catalog__actions--panel">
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
                <div className="catalog__actions catalog__actions--panel catalog__actions--guest">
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

              <p className="package-booking-panel__guarantee">
                <ShieldCheckIcon size={14} aria-hidden="true" />
                <span>Confirmación inmediata de asientos sin cargos adicionales</span>
              </p>
            </aside>
          </div>
        </div>
      </article>

      <ReviewSection
        reviews={detail.reviews}
        averageScore={detail.averageScore}
        currentUsername={user?.username}
        isGuest={!user}
        isBuyer={isBuyer}
        purchased={purchased}
        alreadyReviewed={alreadyReviewed}
        onPublishReview={(score, comment) => reviewMutation.mutateAsync({ score, comment }).catch(() => undefined)}
        isPublishing={reviewMutation.isPending}
        publishError={reviewMutation.isError ? reviewMutation.error : undefined}
      />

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
            if (!confirmLockRef.current && !buyMutation.isPending && !detailQuery.isFetching && !detailQuery.isError && detail.active !== false && detail.agency.active !== false && detail.outboundFlight && detail.returnFlight) {
              confirmLockRef.current = true
              buyMutation.mutate(detail.price)
            }
          }}
          onClose={closeCheckout}
        />
      ) : null}
    </section>
  )
}
