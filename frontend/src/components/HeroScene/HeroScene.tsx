import type { ReactNode } from 'react'
import { HeroCanvas3D } from './HeroCanvas3D'
import './HeroScene.css'

interface HeroSceneProps {
  eyebrow: string
  title: string
  subtitle?: string
  /** Optional content under the copy (e.g. a call to action). */
  children?: ReactNode
  /** Shorter banner for secondary pages; the catalog uses the tall one under the search card. */
  compact?: boolean
  /** Optional IATA city code to rotate the 3D globe toward. */
  focusCity?: string
}

/** Architectural backdrop combining Three.js 3D globe & flight arcs with crisp SVG vector fallback. */
export function SceneBackdrop({
  variant = 'banner',
  focusCity,
}: {
  variant?: 'banner' | 'auth'
  focusCity?: string
}) {
  return (
    <div className="hero__scene" aria-hidden="true">
      <span className="hero__wash" />
      <span className="hero__orb" />
      <HeroCanvas3D variant={variant} focusCity={focusCity} />
      <svg
        className="hero__arc"
        viewBox="0 0 1200 320"
        preserveAspectRatio="none"
        fill="none"
      >
        <defs>
          <linearGradient id="hero-arc-gradient" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="rgb(214 182 125 / 0)" />
            <stop offset="45%" stopColor="rgb(214 182 125 / 0.34)" />
            <stop offset="100%" stopColor="rgb(214 182 125 / 0)" />
          </linearGradient>
        </defs>
        <path
          className="hero__arc-line"
          d="M 420 310 Q 780 60 1240 110"
          stroke="url(#hero-arc-gradient)"
          strokeWidth="1.25"
        />
        <path
          className="hero__arc-line hero__arc-line--soft"
          d="M 520 330 Q 860 120 1260 185"
          stroke="url(#hero-arc-gradient)"
          strokeWidth="1"
          strokeDasharray="4 8"
        />
      </svg>
    </div>
  )
}

/**
 * Editorial dark-obsidian banner used across top-level pages.
 */
export function HeroScene({
  eyebrow,
  title,
  subtitle,
  children,
  compact = false,
  focusCity,
}: HeroSceneProps) {
  return (
    <section className={compact ? 'hero hero--compact' : 'hero'}>
      <SceneBackdrop focusCity={focusCity} />
      <div className="hero__copy">
        <p className="hero__eyebrow">{eyebrow}</p>
        <h1 className="hero__title">{title}</h1>
        {subtitle ? <p className="hero__subtitle">{subtitle}</p> : null}
        {children}
      </div>
    </section>
  )
}
