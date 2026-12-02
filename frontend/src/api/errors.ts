import axios from 'axios'

export interface ApiErrorResponse {
  httpCode: number
  httpStatus: string
  errorData: { description: string }
  timestamp: string
}

export function getApiErrorMessage(error: unknown): string | undefined {
  if (axios.isAxiosError<ApiErrorResponse>(error)) {
    const description = error.response?.data?.errorData?.description
    const header = error.response?.headers?.['x-request-id']
    const reference = typeof header === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(header) ? header : null
    if (typeof description === 'string' && description.trim()) return reference ? `${description} Referencia: ${reference}.` : description
    if (reference) return `No pudimos completar la solicitud. Referencia: ${reference}.`
    if (!error.response && (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT')) {
      return 'El servidor tardó demasiado en responder. Verificá el listado antes de repetir la operación: pudo haberse completado.'
    }
    if (!error.response && error.code === 'ERR_NETWORK') {
      return 'Se perdió la conexión con el servidor. Verificá el listado antes de repetir la operación.'
    }
  }
  return undefined
}

export function isNotFoundError(error: unknown): boolean {
  return axios.isAxiosError(error) && error.response?.status === 404
}
