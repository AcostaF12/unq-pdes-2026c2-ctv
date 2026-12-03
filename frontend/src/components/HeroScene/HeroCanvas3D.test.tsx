import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { HeroCanvas3D } from './HeroCanvas3D'
import { HeroScene } from './HeroScene'

describe('HeroCanvas3D & HeroScene', () => {
  it('renders banner and auth 3D canvases gracefully even without WebGL', () => {
    const { container, rerender } = render(<HeroCanvas3D variant="banner" />)
    expect(container.querySelector('canvas.hero__canvas')).toBeInTheDocument()

    rerender(<HeroCanvas3D variant="auth" />)
    expect(container.querySelector('canvas.hero__canvas')).toBeInTheDocument()
  })

  it('renders HeroScene with copy and backdrop canvas', () => {
    const { container, getByRole, getByText } = render(
      <HeroScene eyebrow="Vuelo + hotel" title="Paquetes" subtitle="Viajá sin vueltas" />,
    )

    expect(getByRole('heading', { level: 1, name: 'Paquetes' })).toBeInTheDocument()
    expect(getByText('Vuelo + hotel')).toBeInTheDocument()
    expect(container.querySelector('canvas.hero__canvas')).toBeInTheDocument()
  })
})
