import { HOME_PATH, LOGIN_PATH } from '../router/paths'

interface RedirectLocationState {
  from?: {
    pathname?: string
    search?: string
  }
}

/**
 * Resolves the post-auth destination from router state while staying strictly inside the app.
 */
export function resolveReturnPath(state: unknown): string {
  const from = (state as RedirectLocationState | null)?.from
  const pathname = from?.pathname
  if (
    !pathname ||
    !pathname.startsWith('/') ||
    pathname.startsWith('//') ||
    pathname === LOGIN_PATH ||
    pathname === '/register'
  ) {
    return HOME_PATH
  }
  return `${pathname}${from?.search ?? ''}`
}
