import { useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import type { Review } from '../../api/packages'
import { formatScore } from '../../lib/format'
import { LOGIN_PATH } from '../../router/paths'
import { CheckIcon } from '../Icons/Icons'
import { Rating } from '../Rating/Rating'
import { Select } from '../Select/Select'
import { ReviewComposer } from './ReviewComposer'
import './Reviews.css'

const SCORE_BUCKETS = [
  { id: 'excellent', label: 'Excelente (9-10)', min: 9, max: 10 },
  { id: 'very-good', label: 'Muy bueno (7-8)', min: 7, max: 8 },
  { id: 'regular', label: 'Regular (5-6)', min: 5, max: 6 },
  { id: 'poor', label: 'Malo (0-4)', min: 0, max: 4 },
] as const

type BucketId = (typeof SCORE_BUCKETS)[number]['id'] | 'all'
type ReviewSort = 'recent' | 'highest' | 'lowest'

interface ReviewSectionProps {
  reviews: Review[]
  averageScore: number | null
  currentUsername?: string
  isGuest: boolean
  isBuyer: boolean
  purchased: boolean
  alreadyReviewed: boolean
  onPublishReview: (score: number, comment: string | undefined) => Promise<unknown>
  isPublishing: boolean
  publishError?: unknown
}

function scoreTone(score: number): 'great' | 'ok' | 'wait' | 'bad' {
  if (score >= 9) return 'great'
  if (score >= 7) return 'ok'
  if (score >= 5) return 'wait'
  return 'bad'
}

function summaryAdjective(score: number): string {
  if (score >= 9) return 'Sobresaliente'
  if (score >= 7.5) return 'Muy bueno'
  if (score >= 6) return 'Recomendado'
  return 'Aceptable'
}

export function ReviewSection({
  reviews,
  averageScore,
  currentUsername,
  isGuest,
  isBuyer,
  purchased,
  alreadyReviewed,
  onPublishReview,
  isPublishing,
  publishError,
}: ReviewSectionProps) {
  const location = useLocation()
  const [bucketFilter, setBucketFilter] = useState<BucketId>('all')
  const [sort, setSort] = useState<ReviewSort>('recent')

  const activeBucket = SCORE_BUCKETS.find((b) => b.id === bucketFilter) ?? null

  const visibleReviews = useMemo(() => {
    const filtered = activeBucket
      ? reviews.filter((review) => review.score >= activeBucket.min && review.score <= activeBucket.max)
      : reviews

    return [...filtered].sort((a, b) => {
      if (currentUsername) {
        const aOwn = a.buyerUsername === currentUsername
        const bOwn = b.buyerUsername === currentUsername
        if (aOwn !== bOwn) return aOwn ? -1 : 1
      }
      if (sort === 'highest') return b.score - a.score || b.id - a.id
      if (sort === 'lowest') return a.score - b.score || b.id - a.id
      return b.id - a.id
    })
  }, [reviews, activeBucket, sort, currentUsername])

  const ownReview = currentUsername
    ? reviews.find((review) => review.buyerUsername === currentUsername)
    : undefined

  return (
    <section id="reviews" className="package-reviews" aria-labelledby="package-reviews-title">
      <header className="package-reviews__head">
        <div>
          <h2 id="package-reviews-title">Reseñas</h2>
          <p className="package-reviews__meta">
            {reviews.length === 0
              ? 'Sin opiniones todavía'
              : `${reviews.length} ${reviews.length === 1 ? 'opinión verificada' : 'opiniones verificadas'}`}
          </p>
        </div>
        {bucketFilter !== 'all' ? (
          <button
            type="button"
            className="package-reviews__reset-filter"
            onClick={() => setBucketFilter('all')}
          >
            Ver las {reviews.length} reseñas
          </button>
        ) : null}
      </header>

      {reviews.length > 0 && averageScore != null ? (
        <div className="review-summary review-summary--card">
          <div className="review-summary__score">
            <span className="review-summary__badge">{summaryAdjective(averageScore)}</span>
            <div className="review-summary__number-row">
              <strong>{formatScore(averageScore)}</strong>
              <span>/ 10</span>
            </div>
            <Rating score={averageScore} count={reviews.length} size="md" />
          </div>
          <ul className="review-summary__bars" aria-label="Distribución de puntajes">
            {SCORE_BUCKETS.map((bucket) => {
              const count = reviews.filter(
                (review) => review.score >= bucket.min && review.score <= bucket.max,
              ).length
              const selected = bucketFilter === bucket.id
              return (
                <li key={bucket.id}>
                  <button
                    type="button"
                    className={
                      selected
                        ? 'review-summary__bucket review-summary__bucket--active'
                        : 'review-summary__bucket'
                    }
                    aria-pressed={selected}
                    disabled={count === 0 && !selected}
                    onClick={() => setBucketFilter(selected ? 'all' : bucket.id)}
                  >
                    <span>{bucket.label}</span>
                    <span className="review-summary__track" aria-hidden="true">
                      <span
                        className="review-summary__fill"
                        style={{ width: `${(count / reviews.length) * 100}%` }}
                      />
                    </span>
                    <span className="review-summary__bucket-count">{count}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      ) : null}

      {isBuyer && purchased && alreadyReviewed ? (
        <div className="review-status-banner review-status-banner--done">
          <span className="review-status-banner__icon" aria-hidden="true">
            <CheckIcon size={14} />
          </span>
          <div>
            <p className="package-reviews__note">
              <strong>Ya dejaste tu reseña para este viaje.</strong>
              {ownReview ? ` Calificaste con ${ownReview.score}/10.` : ''}
            </p>
          </div>
        </div>
      ) : null}

      {isBuyer && purchased && !alreadyReviewed ? (
        <ReviewComposer
          onSubmit={onPublishReview}
          isPending={isPublishing}
          error={publishError}
        />
      ) : null}

      {isBuyer && !purchased ? (
        <p className="review-status-banner review-status-banner--hint">
          Las reseñas están reservadas para viajeros que compraron este paquete.
        </p>
      ) : null}

      {isGuest ? (
        <div className="review-status-banner review-status-banner--guest">
          <p>
            <strong>¿Ya hiciste este viaje?</strong> Ingresá con tu cuenta para compartir tu puntuación y
            comentario.
          </p>
          <Link className="btn btn--ghost" to={LOGIN_PATH} state={{ from: location }} viewTransition>
            Ingresar para opinar
          </Link>
        </div>
      ) : null}

      {reviews.length > 0 ? (
        <div className="review-list__toolbar">
          <p className="catalog__muted">
            {activeBucket
              ? `Mostrando ${visibleReviews.length} de ${reviews.length} reseñas · ${activeBucket.label}`
              : `${reviews.length} ${reviews.length === 1 ? 'reseña' : 'reseñas'}`}
          </p>
          {reviews.length > 1 ? (
            <div className="review-list__sort">
              <Select
                label="Ordenar reseñas"
                value={sort}
                onChange={(event) => setSort(event.target.value as ReviewSort)}
              >
                <option value="recent">Más recientes</option>
                <option value="highest">Mayor puntaje</option>
                <option value="lowest">Menor puntaje</option>
              </Select>
            </div>
          ) : null}
        </div>
      ) : null}

      {reviews.length === 0 ? (
        <p className="package-reviews__empty">
          Todavía no hay reseñas. Sé el primero en contar cómo fue la experiencia.
        </p>
      ) : visibleReviews.length === 0 ? (
        <div className="review-list__filtered-empty">
          <p className="package-reviews__empty">No hay reseñas en este rango de puntaje.</p>
          <button
            type="button"
            className="package-reviews__reset-filter"
            onClick={() => setBucketFilter('all')}
          >
            Mostrar todas
          </button>
        </div>
      ) : (
        <ul className="package-reviews__list">
          {visibleReviews.map((review, index) => {
            const isOwn = Boolean(currentUsername && review.buyerUsername === currentUsername)
            return (
              <li
                className={isOwn ? 'review-item review-item--own reveal' : 'review-item reveal'}
                key={review.id}
                style={{ ['--i' as string]: index }}
              >
                <span className="review-item__avatar" aria-hidden="true">
                  {review.buyerUsername.slice(0, 1).toUpperCase()}
                </span>
                <div className="review-item__content">
                  <p className="review-item__head">
                    <strong>{review.buyerUsername}</strong>
                    {isOwn ? <span className="review-item__own-tag">Tu reseña</span> : null}
                    <span className={`review-item__score review-item__score--${scoreTone(review.score)}`}>
                      {review.score}/10
                    </span>
                  </p>
                  {review.comment ? (
                    <p className="review-item__comment">{review.comment}</p>
                  ) : (
                    <p className="review-item__no-comment">Calificación sin comentario escrito.</p>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
