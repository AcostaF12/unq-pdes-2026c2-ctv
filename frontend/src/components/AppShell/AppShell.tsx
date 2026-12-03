import { Suspense, useContext, useEffect, useRef, useState } from 'react'
import { QueryClientContext } from '@tanstack/react-query'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext'
import { ADMIN_PATH, FLIGHTS_PATH, LOGIN_PATH } from '../../router/paths'
import { AccountMenu } from '../AccountMenu/AccountMenu'
import { BrandMark } from '../BrandMark/BrandMark'
import { PageFallback } from '../PageFallback/PageFallback'
import './AppShell.css'
import { ThemeToggle } from '../ThemeToggle/ThemeToggle'

const supportsViewTransitions =
  typeof document !== 'undefined' && typeof document.startViewTransition === 'function'

function useGlobalLoading(): boolean {
  const queryClient = useContext(QueryClientContext)
  const [fetching, setFetching] = useState(false)

  useEffect(() => {
    if (!queryClient) {
      return
    }
    const sync = () => {
      setFetching(queryClient.isFetching() > 0)
    }
    sync()
    return queryClient.getQueryCache().subscribe(sync)
  }, [queryClient])

  return fetching
}

export function AppShell() {
  const { user, isAdmin, isBuyer, isAgency, logout } = useAuth()
  const location = useLocation()
  const { pathname } = location
  const isGlobalLoading = useGlobalLoading()

  const mainRef = useRef<HTMLElement>(null)
  const firstRender = useRef(true)

  useEffect(() => {
    window.scrollTo?.({ top: 0 })
    // Move focus to the new page content on client-side navigation (not on first load).
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    mainRef.current?.focus({ preventScroll: true })
  }, [pathname])

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Saltar al contenido
      </a>
      <header className="app-shell__header">
        <div
          className={isGlobalLoading ? 'app-shell__progress app-shell__progress--active' : 'app-shell__progress'}
          aria-hidden="true"
        />
        <NavLink className="app-shell__brand" to="/trips" aria-label="Compra Tu Viaje" viewTransition>
          <BrandMark />
        </NavLink>
        <nav className="app-shell__nav" aria-label="Principal">
          <NavLink to="/trips" viewTransition>
            Paquetes
          </NavLink>
          <NavLink to={FLIGHTS_PATH} end viewTransition>
            Vuelos
          </NavLink>
          <NavLink to="/hotels" end viewTransition>
            Hoteles
          </NavLink>
          {isBuyer ? (
            <NavLink to="/favorites" viewTransition>
              Favoritos
            </NavLink>
          ) : null}
          {isBuyer ? (
            <NavLink to="/purchases" viewTransition>
              Mis compras
            </NavLink>
          ) : null}
          {isAgency ? (
            <NavLink to="/agency" end viewTransition>
              Agencia
            </NavLink>
          ) : null}
          {isAgency ? (
            <NavLink to="/agency/sales" viewTransition>
              Ventas
            </NavLink>
          ) : null}
          {isAdmin ? (
            <NavLink to={ADMIN_PATH} viewTransition>
              Administración
            </NavLink>
          ) : null}
        </nav>
        <div className="app-shell__session">
          <ThemeToggle />
          {user ? (
            <AccountMenu
              firstName={user.firstName}
              lastName={user.lastName}
              username={user.username}
              onLogout={logout}
            />
          ) : (
            <div className="app-shell__guest">
              <Link className="app-shell__guest-link" to={LOGIN_PATH} state={{ from: location }} viewTransition>
                Ingresar
              </Link>
              <Link className="app-shell__guest-cta" to="/register" state={{ from: location }} viewTransition>
                Crear cuenta
              </Link>
            </div>
          )}
        </div>
      </header>
      <main id="main-content" ref={mainRef} tabIndex={-1} className="app-shell__main">
        <div
          key={supportsViewTransitions ? undefined : pathname}
          className={supportsViewTransitions ? 'app-shell__stage' : 'app-shell__stage page-transition'}
        >
          <Suspense fallback={<PageFallback />}>
            <Outlet />
          </Suspense>
        </div>
      </main>
      <footer className="app-shell__footer">
        <div className="app-shell__footer-inner">
          <span>
            <strong>Compra Tu Viaje</strong> · Vuelo y hotel en un solo lugar
          </span>
          <span>Proyecto UNQ · Prácticas de Desarrollo de Software 2026</span>
        </div>
      </footer>
    </div>
  )
}
