import assert from 'node:assert/strict'
import test from 'node:test'
import { checkoutProduct, bookableProduct, pricedBooking, simulate } from '../dist/index.js'

const intent = { quoteId: 'cart', quoteVersion: '1', addOnIds: ['gift', 'slot'] }
const common = { source: 'desk', merchant: 'studio', currency: 'USD', available: true,
  observedAt: 100, expiresAt: 200, revision: 'v1' }
const base = { ...common, type: 'membership', id: 'month', selection: { months: 1 }, amountMinor: 2000 }
const gift = { ...common, id: 'mug', type: 'retail_item', amountMinor: 300, selection: { color: 'blue' } }
const service = bookableProduct({ ...common, id: 'class', type: 'appointment', typeVersion: '1',
  scope: { venue: 'north' } })
const pack = { type: service.type, typeVersion: service.typeVersion,
  accepts: s => s.timeZone === 'UTC' && s.startsAt === '2027-05-01T09:00Z' }
const slot = pricedBooking(pack, { product: service, status: 'available',
  selection: { timeZone: 'UTC', startsAt: '2027-05-01T09:00Z' },
  quote: { ...common, id: 'session', version: '2', totalMinor: 500, observedAt: 105, expiresAt: 140 } })
const retail = { id: 'gift', productId: gift.id, productType: gift.type, productKind: 'product',
  selected: true, amountMinor: 300, item: gift }
const visit = { id: 'slot', productId: slot.id, productType: slot.type, productKind: 'bookableProduct',
  selected: true, amountMinor: 500, item: slot, ...slot.selection }
const quote = { ...common, id: 'cart', version: '1', base, totalMinor: 2800,
  dueNowMinor: 1800, addOnOffers: [retail, visit] }

test('exact membership, price, type and scheduled slot must match', () => {
  const reject = (changes, code) => assert.throws(
    () => checkoutProduct(intent, { ...quote, ...changes }), { code })
  reject({ version: '2' }, 'changed')
  reject({ id: 'cart2' }, 'changed')
  reject({ totalMinor: 3000 }, 'changed')
  reject({ dueNowMinor: 3000 }, 'invalid')
  reject({ base: { ...base, amountMinor: Number.MAX_SAFE_INTEGER } }, 'invalid')
  reject({ base: { ...base, expiresAt: 105 } }, 'stale')
  reject({ addOnOffers: [{ ...retail, item: undefined }, visit] }, 'invalid')
  reject({ addOnOffers: [{ ...retail, selected: false }, visit] }, 'changed')
  reject({ addOnOffers: [retail] }, 'changed')
  reject({ addOnOffers: [retail, retail] }, 'invalid')
  for (const change of [{ selected: false }, { productId: 'different' }, { productType: 'other' },
    { amountMinor: 400 }, { startsAt: '2027-05-01T09:01Z' }, { timeZone: 'Europe/Paris' }]) {
    reject({ addOnOffers: [retail, { ...visit, ...change }] }, 'changed')
  }
  for (const item of [service, gift, { ...slot, currency: 'EUR' }, { ...slot, merchant: 'other' }]) {
    reject({ addOnOffers: [retail, { ...visit, item }] }, 'invalid')
  }
  reject({ addOnOffers: [retail, { ...visit, productKind: 'product' }] }, 'invalid')
  reject({ addOnOffers: [retail, { ...visit, item: { ...slot, available: false } }] }, 'unavailable')
  assert.throws(() => checkoutProduct({ ...intent, addOnIds: ['gift', 'gift'] }, quote), { code: 'invalid' })
  assert.throws(() => checkoutProduct({ ...intent, addOnIds: ['slot', 'slot2'] },
    { ...quote, addOnOffers: [visit, { ...visit, id: 'slot2' }] }), { code: 'invalid' })
})

test('sorted selection excludes unselected data, private provider fields and stale inventory', () => {
  const item = checkoutProduct(intent, quote)
  assert.equal(item.amountMinor, 2800)
  assert.equal(item.selection.dueNowMinor, 1800)
  assert.equal(item.observedAt, 105)
  assert.equal(item.expiresAt, 140)
  assert.deepEqual(item, checkoutProduct(intent, { ...quote, addOnOffers: [
    { ...visit, item: { ...slot, providerSecret: 'omit' } }, retail, { ...visit, id: 'extra', selected: false }
  ] }))
  const without = checkoutProduct({ ...intent, addOnIds: [] }, { ...quote,
    totalMinor: 2000, addOnOffers: [{ ...visit, selected: false }] })
  assert.equal(without.selection.addOns, '[]')
  assert.equal(without.expiresAt, 200)
})

test('approval binds time, deposit and every line even when total is unchanged', () => {
  let current = quote
  let approval
  const actors = { buyer: 'm', agent: 'a' }
  const sim = simulate({ id: 'test', source: () => checkoutProduct(intent, current),
    context: () => ({ ...actors, facts: {} }), approval: () => approval,
    policy: { id: 'one', terms: 'Fixed', requires: {}, currency: 'USD', discountMinor: 0 } })
  assert.throws(() => sim.quote(104), { code: 'stale' })
  const offer = sim.quote(105)
  approval = { ...actors, offerId: offer.id, merchant: 'studio', action: 'commit', approved: true, expiresAt: 200 }
  for (const change of [{ dueNowMinor: 1801 }, { revision: 'v2' }, { base: { ...base, id: 'another' } },
    { addOnOffers: [{ ...retail, item: { ...gift, selection: { color: 'green' } } }, visit] }]) {
    current = { ...quote, ...change }
    assert.throws(() => sim.commit(offer.id, 110), { code: 'changed' })
  }
  current = quote
  assert.throws(() => sim.commit(offer.id, 140), { code: 'stale' })
})
