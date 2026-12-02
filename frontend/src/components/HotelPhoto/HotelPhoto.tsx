import { useState } from 'react'
import { isUnusableHotelPhotoUrl, photosForCity, responsiveSrcSet } from '../../data/cityPhotos'
import './HotelPhoto.css'

interface HotelPhotoProps {
  src: string
  alt: string
  cityCode: string
  size?: 'default' | 'large'
  viewTransitionName?: string
}

export function HotelPhoto({
  src,
  alt,
  cityCode,
  size = 'default',
  viewTransitionName,
}: HotelPhotoProps) {
  const [failedSrcs, setFailedSrcs] = useState<ReadonlySet<string>>(() => new Set())
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null)
  const citySrc = photosForCity(cityCode)[0]
  const hotelUsable = Boolean(src) && !isUnusableHotelPhotoUrl(src) && !failedSrcs.has(src)
  const cityUsable = Boolean(citySrc) && !failedSrcs.has(citySrc)
  const displaySrc = hotelUsable ? src : cityUsable ? citySrc : null
  const isLoaded = displaySrc !== null && loadedSrc === displaySrc
  const classes = [
    'hotel-photo',
    size === 'large' ? 'hotel-photo--large' : '',
    isLoaded ? 'hotel-photo--loaded' : '',
  ]
    .filter(Boolean)
    .join(' ')
  const transitionStyle = viewTransitionName ? { viewTransitionName } : undefined

  if (!displaySrc) {
    return (
      <div className={`${classes} hotel-photo--fallback`} aria-hidden="true" style={transitionStyle}>
        <span>{cityCode}</span>
      </div>
    )
  }

  return (
    <div className={classes} style={transitionStyle}>
      <img
        className="hotel-photo__img"
        src={displaySrc}
        srcSet={responsiveSrcSet(displaySrc)}
        sizes={size === 'large' ? '(min-width: 1100px) 1100px, 100vw' : '(min-width: 640px) 280px, 100vw'}
        alt={alt}
        loading={size === 'large' ? 'eager' : 'lazy'}
        decoding="async"
        onLoad={() => setLoadedSrc(displaySrc)}
        onError={() => {
          setFailedSrcs((current) => {
            const next = new Set(current)
            next.add(displaySrc)
            return next
          })
        }}
      />
      <span className="hotel-photo__badge" aria-hidden="true">
        {cityCode}
      </span>
    </div>
  )
}
