import { useContext } from 'react'
import { QueryClientContext } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { getPackage, type TravelPackage } from '../../api/packages'
import { resetCardSpotlight, updateCardSpotlight } from '../../lib/spotlight'
import { queryKeys } from '../../query/keys'
import { preloadPackageDetail } from '../../router/preload'
import { FavoriteButton } from '../FavoriteButton/FavoriteButton'
import { HotelPhoto } from '../HotelPhoto/HotelPhoto'
import { StarIcon } from '../Icons/Icons'
import { Rating } from '../Rating/Rating'
import './PackageCard.css'

interface PackageCardProps {
  travelPackage: TravelPackage
  /** Stagger position inside a list, drives the entrance delay. */
  index?: number
  /** Omit for roles that cannot save favorites: the heart is not rendered. */
  favorite?: {
    active: boolean
    pending: boolean
    onToggle: () => void
  }
  leaving?: boolean
}

const FEATURED_MIN_SCORE = 9
const FEATURED_MIN_REVIEWS = 2

export function PackageCard({ travelPackage, index = 0, favorite, leaving = false }: PackageCardProps) {
  const queryClient = useContext(QueryClientContext)
  const featured =
    (travelPackage.averageScore ?? 0) >= FEATURED_MIN_SCORE &&
    (travelPackage.reviewCount ?? 0) >= FEATURED_MIN_REVIEWS
  const classes = ['package-card', 'reveal', leaving ? 'package-card--leaving' : '']
    .filter(Boolean)
    .join(' ')

  const warmDetail = () => {
    preloadPackageDetail()
    if (queryClient) {
      void queryClient.prefetchQuery({
        queryKey: queryKeys.packages.detail(travelPackage.id),
        queryFn: () => getPackage(travelPackage.id),
        staleTime: 30_000,
      })
    }
  }

  return (
    <article
      className={classes}
      style={{ ['--i' as string]: index }}
      onPointerMove={updateCardSpotlight}
      onPointerLeave={resetCardSpotlight}
    >
      <Link
        className="package-card__link"
        to={`/trips/${travelPackage.id}`}
        state={{ previewPackage: travelPackage }}
        viewTransition
        onPointerEnter={warmDetail}
        onFocus={warmDetail}
      >
        <HotelPhoto
          src={travelPackage.hotel.photoUrl}
          alt={travelPackage.hotel.name}
          cityCode={travelPackage.destination.code}
          viewTransitionName={`package-photo-${travelPackage.id}`}
        />
        {featured ? (
          <span className="package-card__badge">
            <StarIcon size={11} filled />
            <span>Destacado</span>
          </span>
        ) : null}
        <div className="package-card__body">
          <p className="catalog__route">
            {travelPackage.origin.name} → {travelPackage.destination.name}
          </p>
          <h2 className="package-card__title">{travelPackage.name}</h2>
          <p className="package-card__hotel catalog__muted">{travelPackage.hotel.name}</p>
          <p className="catalog__muted">{travelPackage.agency.name}</p>
          <Rating score={travelPackage.averageScore} count={travelPackage.reviewCount} />
          <p className="package-card__price">USD {travelPackage.price}</p>
        </div>
      </Link>
      {favorite ? (
        <FavoriteButton
          className="package-card__favorite"
          active={favorite.active}
          disabled={favorite.pending}
          onClick={favorite.onToggle}
        />
      ) : null}
    </article>
  )
}
