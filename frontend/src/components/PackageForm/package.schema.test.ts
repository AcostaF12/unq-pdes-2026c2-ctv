import { describe, expect, it } from 'vitest'
import { buildPackageSchema } from './package.schema'

const valid = { name: 'Oferta', agencyId: '7', hotelId: '1', outboundFlightId: '1', returnFlightId: '2', price: '19.99' }

describe('límites de la oferta', () => {
  it.each(['Infinity', '1e309', '10000000000', '12.345', 'NaN'])('rejects price %s before sending an unrepresentable amount', (price) => {
    expect(buildPackageSchema(true).safeParse({ ...valid, price }).success).toBe(false)
  })
  it('accepts the storage boundaries and rejects an oversized title', () => {
    expect(buildPackageSchema(true).safeParse({ ...valid, name: 'x'.repeat(160), price: '9999999999.99' }).success).toBe(true)
    expect(buildPackageSchema(true).safeParse({ ...valid, name: 'x'.repeat(161) }).success).toBe(false)
    expect(buildPackageSchema(true).safeParse({ ...valid, price: '0.01' }).success).toBe(true)
  })
})
