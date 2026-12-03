import { useRef, useState, type KeyboardEvent, type TouchEvent } from 'react'
import { photosForCity, responsiveSrcSet } from '../../data/cityPhotos'
import './PhotoCarousel.css'

interface PhotoCarouselProps {
  cityCode: string
  alt: string
  viewTransitionName?: string
}

interface CarouselState {
  cityCode: string
  requestedIndex: number
  previousSrc: string | null
  failed: ReadonlySet<number>
}

type SlideDirection = 'next' | 'prev'

function chevronPath(direction: SlideDirection): string {
  switch (direction) {
    case 'prev':
      return 'M14.5 5.5 8 12l6.5 6.5'
    case 'next':
      return 'M9.5 5.5 16 12l-6.5 6.5'
    default: {
      const exhaustive: never = direction
      return exhaustive
    }
  }
}

function Chevron({ direction }: { direction: SlideDirection }) {
  return (
    <svg
      className="photo-carousel__chevron"
      viewBox="0 0 24 24"
      width="20"
      height="20"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d={chevronPath(direction)}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function usableIndex(
  photos: string[],
  failed: ReadonlySet<number>,
  requestedIndex: number,
): number {
  if (photos.length === 0) {
    return 0
  }
  const start = ((requestedIndex % photos.length) + photos.length) % photos.length
  for (let step = 0; step < photos.length; step += 1) {
    const candidate = (start + step) % photos.length
    if (!failed.has(candidate)) {
      return candidate
    }
  }
  return start
}

function initialState(cityCode: string): CarouselState {
  return {
    cityCode,
    requestedIndex: 0,
    previousSrc: null,
    failed: new Set(),
  }
}

export function PhotoCarousel({ cityCode, alt, viewTransitionName }: PhotoCarouselProps) {
  const [state, setState] = useState<CarouselState>(() => initialState(cityCode))
  const [direction, setDirection] = useState<SlideDirection>('next')
  const touchStartX = useRef<number | null>(null)

  if (state.cityCode !== cityCode) {
    setState(initialState(cityCode))
    setDirection('next')
  }

  const photos = photosForCity(cityCode)
  const index = usableIndex(photos, state.failed, state.requestedIndex)
  const currentSrc = photos[index]
  const showFallback = photos.length === 0 || state.failed.size >= photos.length || !currentSrc
  const transitionStyle = viewTransitionName ? { viewTransitionName } : undefined

  const goTo = (nextIndex: number, slide: SlideDirection) => {
    if (photos.length === 0) {
      return
    }
    setDirection(slide)
    setState((current) => ({
      ...current,
      previousSrc: currentSrc ?? null,
      requestedIndex: (nextIndex + photos.length) % photos.length,
    }))
  }

  const goPrev = () => {
    goTo(index - 1, 'prev')
  }

  const goNext = () => {
    goTo(index + 1, 'next')
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      goPrev()
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault()
      goNext()
    }
  }

  const onTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    touchStartX.current = event.changedTouches[0]?.clientX ?? null
  }

  const onTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    if (touchStartX.current == null || photos.length <= 1) {
      return
    }
    const endX = event.changedTouches[0]?.clientX
    if (endX == null) {
      return
    }
    const delta = endX - touchStartX.current
    touchStartX.current = null
    if (Math.abs(delta) < 40) {
      return
    }
    if (delta > 0) {
      goPrev()
    } else {
      goNext()
    }
  }

  if (showFallback) {
    return (
      <div className="photo-carousel photo-carousel--fallback" aria-hidden="true" style={transitionStyle}>
        <span>{cityCode}</span>
      </div>
    )
  }

  const showControls = photos.length > 1
  const outgoingSrc = state.previousSrc && state.previousSrc !== currentSrc ? state.previousSrc : null

  return (
    <div
      className="photo-carousel"
      style={transitionStyle}
      role="region"
      aria-roledescription="carrusel"
      aria-label={alt}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      {outgoingSrc ? (
        <img
          key={`prev-${outgoingSrc}`}
          className="photo-carousel__img photo-carousel__img--leaving"
          src={outgoingSrc}
          srcSet={responsiveSrcSet(outgoingSrc)}
          sizes="(min-width: 1100px) 1100px, 100vw"
          alt=""
          aria-hidden="true"
        />
      ) : null}
      <img
        key={currentSrc}
        className={`photo-carousel__img photo-carousel__img--active photo-carousel__img--${direction}`}
        src={currentSrc}
        srcSet={responsiveSrcSet(currentSrc)}
        sizes="(min-width: 1100px) 1100px, 100vw"
        alt={`${alt} — foto ${index + 1} de ${photos.length}`}
        decoding="async"
        onError={() => {
          setState((current) => {
            const nextFailed = new Set(current.failed)
            nextFailed.add(index)
            return {
              ...current,
              previousSrc: null,
              failed: nextFailed,
            }
          })
        }}
      />
      {showControls ? (
        <>
          <button
            type="button"
            className="photo-carousel__nav photo-carousel__nav--prev"
            aria-label="Foto anterior"
            onClick={goPrev}
          >
            <Chevron direction="prev" />
          </button>
          <button
            type="button"
            className="photo-carousel__nav photo-carousel__nav--next"
            aria-label="Foto siguiente"
            onClick={goNext}
          >
            <Chevron direction="next" />
          </button>
          <div className="photo-carousel__dots">
            {photos.map((photo, photoIndex) => (
              <button
                key={photo}
                type="button"
                aria-current={photoIndex === index ? 'true' : undefined}
                aria-label={`Ir a la foto ${photoIndex + 1}`}
                className={
                  photoIndex === index
                    ? 'photo-carousel__dot photo-carousel__dot--active'
                    : 'photo-carousel__dot'
                }
                onClick={() => {
                  if (photoIndex === index) {
                    return
                  }
                  goTo(photoIndex, photoIndex > index ? 'next' : 'prev')
                }}
              />
            ))}
          </div>
        </>
      ) : null}
    </div>
  )
}
