import { useContext } from 'react'
import { QueryClientContext } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { getHotel, type Hotel } from '../../api/hotels'
import { resetCardSpotlight, updateCardSpotlight } from '../../lib/spotlight'
import { queryKeys } from '../../query/keys'
import { preloadHotelDetail } from '../../router/preload'
import { HotelPhoto } from '../HotelPhoto/HotelPhoto'
import './HotelCard.css'

interface HotelCardProps {
  hotel: Hotel
}

export function HotelCard({ hotel }: HotelCardProps) {
  const queryClient = useContext(QueryClientContext)
  const warmHotel = () => {
    preloadHotelDetail()
    if (queryClient) {
      void queryClient.prefetchQuery({
        queryKey: queryKeys.hotels.detail(hotel.id),
        queryFn: () => getHotel(hotel.id),
        staleTime: 30_000,
      })
    }
  }
  return (
    <Link
      className="hotel-card"
      to={`/hotels/${hotel.id}`}
      state={{ previewHotel: hotel }}
      viewTransition
      onPointerEnter={warmHotel}
      onFocus={warmHotel}
      onPointerMove={updateCardSpotlight}
      onPointerLeave={resetCardSpotlight}
    >
      <HotelPhoto
        src={hotel.photoUrl}
        alt={hotel.name}
        cityCode={hotel.city.code}
        viewTransitionName={`hotel-photo-${hotel.id}`}
      />
      <div className="hotel-card__body">
        <h2 className="hotel-card__title">{hotel.name}</h2>
        <p className="hotel-card__meta">
          {hotel.city.name} · {hotel.city.code}
        </p>
      </div>
    </Link>
  )
}
