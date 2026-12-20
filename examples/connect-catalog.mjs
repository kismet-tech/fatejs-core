import { CommerceError, product, simulate } from '@kismet-tech/fatejs'

export function run() {
  // Synthetic catalog row. The source owns the price and availability.
  const row = { sku: 'mug', color: 'blue', cents: 2400, inStock: true,
    revision: '3', observed: 100, expires: 200 }

  function source() {
    if (!['blue', 'red'].includes(row.color)) throw Error('Unknown color')
    return product({
      source: 'shop', merchant: 'kiln', id: row.sku, type: 'merchandise',
      selection: { color: row.color }, revision: row.revision,
      available: row.inStock, amountMinor: row.cents, currency: 'USD',
      observedAt: row.observed, expiresAt: row.expires
    })
  }

  const shop = simulate({
    id: 'catalog', source, approval: () => null,
    context: () => ({ buyer: 'guest', agent: 'assistant', facts: {} }),
    policy: { id: 'pickup', terms: 'One mug for pickup.',
      requires: {}, currency: 'USD', discountMinor: 0 }
  })
  const offer = shop.quote(110)
  row.inStock = false
  row.revision = '4'
  try {
    shop.quote(120)
  } catch (error) {
    if (!(error instanceof CommerceError) || error.code !== 'unavailable') throw error
    return { mode: offer.mode, totalMinor: offer.totalMinor, soldOut: error.code }
  }
  throw Error('Expected sold-out selection to fail')
}

if (typeof window === 'undefined') console.log(JSON.stringify(run()))
