import { AxiosError, AxiosHeaders, type AxiosResponse } from 'axios'
import { describe, expect, it } from 'vitest'
import { getApiErrorMessage } from './errors'

describe('errores recuperables de la API', () => {
  it.each(['ECONNABORTED', 'ETIMEDOUT'])('makes an unconfirmed result explicit after %s', (code) => {
    expect(getApiErrorMessage(new AxiosError('timeout', code))).toMatch(/pudo haberse completado/)
  })
  it('explains a lost connection without claiming the operation failed to persist', () => {
    expect(getApiErrorMessage(new AxiosError('network', 'ERR_NETWORK'))).toMatch(/Verificá el listado antes de repetir/)
  })
  it('ignores a malformed server description instead of rendering an object in React', () => {
    const error = new AxiosError('bad response', undefined, undefined, undefined, { data: { errorData: { description: { unexpected: true } } } } as AxiosResponse)
    expect(getApiErrorMessage(error)).toBeUndefined()
  })
  it('includes a validated support reference so an administrator can locate the request', () => {
    const reference = 'e91d5728-769d-40c5-97c8-280c334a3230'
    const error = new AxiosError('request failed', undefined, undefined, undefined, { status: 400, statusText: 'Bad Request', config: { headers: new AxiosHeaders() }, headers: new AxiosHeaders({ 'x-request-id': reference }), data: { errorData: { description: 'La oferta cambió.' } } })
    expect(getApiErrorMessage(error)).toBe(`La oferta cambió. Referencia: ${reference}.`)
  })

  it('keeps valid business errors from the server', () => {
    const error = new AxiosError('bad response', undefined, undefined, undefined, { data: { errorData: { description: 'La oferta fue archivada.' } } } as AxiosResponse)
    expect(getApiErrorMessage(error)).toBe('La oferta fue archivada.')
  })
})
