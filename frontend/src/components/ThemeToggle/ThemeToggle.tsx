import { useEffect, useState } from 'react'
import './ThemeToggle.css'
import { readTheme } from './theme'

export function ThemeToggle() {
  const [theme, setTheme] = useState(readTheme)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem('ctv-theme', theme)
    } catch {
      // The switch still works when browser storage is unavailable.
    }
  }, [theme])

  return (
    <button
      type="button"
      className="theme-toggle"
      aria-label={`Activar modo ${theme === 'dark' ? 'claro' : 'oscuro'}`}
      aria-pressed={theme === 'dark'}
      onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        {theme === 'dark' ? <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" /></> : <path d="M20.5 14A8.5 8.5 0 0 1 10 3.5 8.5 8.5 0 1 0 20.5 14Z" />}
      </svg>
      Modo {theme === 'dark' ? 'claro' : 'oscuro'}
    </button>
  )
}
