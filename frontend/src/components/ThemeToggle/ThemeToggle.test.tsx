import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { ThemeToggle } from './ThemeToggle'

afterEach(() => {
  cleanup()
  localStorage.clear()
  delete document.documentElement.dataset.theme
})

describe('ThemeToggle', () => {
  it('switches both ways and remembers the selection after remounting', () => {
    const view = render(<ThemeToggle />)
    fireEvent.click(screen.getByRole('button', { name: 'Activar modo oscuro' }))
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
    expect(localStorage.getItem('ctv-theme')).toBe('dark')
    view.unmount()
    render(<ThemeToggle />)
    fireEvent.click(screen.getByRole('button', { name: 'Activar modo claro' }))
    expect(document.documentElement).toHaveAttribute('data-theme', 'light')
    expect(localStorage.getItem('ctv-theme')).toBe('light')
  })
})
