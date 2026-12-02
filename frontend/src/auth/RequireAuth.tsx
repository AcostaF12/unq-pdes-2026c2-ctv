import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { PageFallback } from '../components/PageFallback/PageFallback'
import { LOGIN_PATH } from '../router/paths'
import { useAuth } from './AuthContext'

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, isReady } = useAuth()
  const location = useLocation()

  if (user) {
    return children
  }

  if (!isReady) {
    return <PageFallback />
  }

  return <Navigate to={LOGIN_PATH} state={{ from: location }} replace />
}
