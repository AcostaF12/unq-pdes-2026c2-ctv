import type { PointerEvent } from 'react'
import { Link } from 'react-router-dom'
import type { Hotel } from '../../api/hotels'
import { HotelPhoto } from '../HotelPhoto/HotelPhoto'
import './HotelCard.css'

interface HotelCardProps {
  hotel: Hotel
}

function updateCardSpotlight(event: PointerEvent<HTMLElement>) {
  const rect = event.currentTarget.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) {
    return
  }
  event.currentTarget.style.setProperty('--mx', `${event.clientX - rect.left}px`)
  event.currentTarget.style.setProperty('--my', `${event.clientY - rect.top}px`)
}

export function HotelCard({ hotel }: HotelCardProps) {
  return (
    <Link
      className="hotel-card"
      to={`/hotels/${hotel.id}`}
      viewTransition
      onPointerMove={updateCardSpotlight}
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
