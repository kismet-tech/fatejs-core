import assert from 'node:assert/strict'
import test from 'node:test'
import { bookableProduct, pricedBooking, product, simulate } from '../dist/index.js'

const stay = { checkIn: '2027-04-09', checkOut: '2027-04-12', guests: 2, pets: 1 }
const ref = { source: 'supplier', merchant: 'host', id: 'cabin', type: 'vacation_rental',
  typeVersion: '1.0.0', scope: { collectionId: 'north', installation: 'test-1' } }
const pack = { type: ref.type, typeVersion: ref.typeVersion,
  accepts: s => Object.keys(s).length === 4 && s.checkIn === stay.checkIn &&
    s.checkOut === stay.checkOut && [1, 2].includes(s.guests) && s.pets === 1 }
const quote = { id: 'q1', version: 'v1', revision: 'policy-a', currency: 'USD',
  totalMinor: 72000, observedAt: 100, expiresAt: 200 }
const observation = { product: bookableProduct(ref), selection: stay, status: 'available', quote }
const price = changes => pricedBooking(pack, { ...observation, ...changes })

function exchange(source) {
  let decision
  const sim = simulate({ id: 'demo', source, approval: () => decision,
    context: () => ({ buyer: 'buyer', agent: 'agent', facts: {} }),
    policy: { id: 'standard', requires: {}, currency: 'USD', discountMinor: 0, terms: 'Standard' } })
  return { ...sim, approve(offer) {
    decision = { buyer: 'buyer', agent: 'agent', merchant: offer.product.merchant,
      action: 'commit', offerId: offer.id, approved: true, expiresAt: 300 }
  } }
}

test('catalog identity is unpriced and immutable, even with a display price', () => {
  const input = { ...structuredClone(ref), price: 100, selection: stay, available: true }
  const item = bookableProduct(input)
  input.scope.collectionId = 'other'
  assert.deepEqual(item, { kind: 'BookableProduct', ...ref })
  assert.ok(Object.isFrozen(item) && Object.isFrozen(item.scope))
  assert.throws(() => product(item), { code: 'invalid' })
  assert.throws(() => price({ product: { ...ref, resourceType: 'bookable_product' } }), { code: 'invalid' })
  const unknown = bookableProduct({ ...ref, type: 'future_service' })
  assert.equal(unknown.type, 'future_service')
  assert.throws(() => price({ product: unknown }), { code: 'invalid' })
  assert.throws(() => price({ product: bookableProduct({ ...ref, typeVersion: '2' }) }), { code: 'invalid' })
  assert.throws(() => pricedBooking(undefined, observation), { code: 'invalid' })
})

test('openings, unsupported selections and indicative prices cannot produce an offer', () => {
  for (const status of ['unknown', 'unavailable']) assert.throws(() => price({ status }), { code: status })
  for (const change of [{ quote: undefined }, { status: 'open' },
    { quote: { ...quote, totalMinor: undefined, dueNowMinor: 18000 } },
    { quote: { ...quote, id: '' } }, { quote: { ...quote, version: '' } },
    { selection: {} }, { selection: { ...stay, pets: 2 } }, { selection: { ...stay, extra: true } }]) {
    assert.throws(() => price(change), { code: 'invalid' })
  }
  assert.throws(() => exchange(() => price()).quote(200), { code: 'stale' })
  assert.throws(() => exchange(() => price()).quote(99), { code: 'stale' })
})

test('the full quote survives JSON, approval and retry', () => {
  const item = price({ quote: { ...quote, dueNowMinor: 18000, confidential: 'omit' } })
  assert.deepEqual(product(JSON.parse(JSON.stringify(item))), item)
  const sim = exchange(() => item)
  const offer = sim.quote(105)
  assert.equal(offer.totalMinor, 72000)
  assert.deepEqual(offer.product.booking, { scope: ref.scope, typeVersion: ref.typeVersion,
    quoteId: 'q1', quoteVersion: 'v1' })
  assert.ok(Object.isFrozen(offer.product.booking.scope) && Object.isFrozen(offer.product.booking))
  assert.throws(() => sim.commit(offer.id, 110), { code: 'unauthorized' })
  sim.approve(offer)
  const first = sim.commit(offer.id, 115)
  assert.equal(sim.commit(offer.id, 120), first)
})

test('same total does not carry approval across changes in identity, selection or terms', () => {
  for (const change of [
    { product: bookableProduct({ ...ref, scope: { ...ref.scope, collectionId: 'south' } }) },
    { product: bookableProduct({ ...ref, scope: { ...ref.scope, installation: 'test-2' } }) },
    { selection: { ...stay, guests: 1 } }, { quote: { ...quote, id: 'q2' } },
    { quote: { ...quote, version: 'v2' } }, { quote: { ...quote, revision: 'policy-b' } }
  ]) {
    let item = price()
    const sim = exchange(() => item)
    const offer = sim.quote(105)
    sim.approve(offer)
    item = price(change)
    assert.throws(() => sim.commit(offer.id, 110), { code: 'changed' })
  }
})

for (const [type, selection] of [['appointment', { therapist: 'r', slot: 'noon' }],
  ['ticket', { performance: 'opening', seat: 'C12' }], ['membership', { term: 'annual' }]]) {
  test(type + ' uses its own selection rules', () => {
    const item = bookableProduct({ ...ref, type, id: type })
    const local = { type, typeVersion: item.typeVersion, accepts: value =>
      Object.keys(value).length === Object.keys(selection).length &&
      Object.keys(selection).every(k => value[k] === selection[k]) }
    const read = s => pricedBooking(local, { ...observation, product: item, selection: s })
    assert.deepEqual(exchange(() => read(selection)).quote(120).product.selection, selection)
    assert.throws(() => read(stay), { code: 'invalid' })
  })
}

test('existing product snapshots keep ignoring unrecognized provider fields', () => {
  const { kind, booking, ...legacy } = price()
  assert.deepEqual(product({ ...legacy, booking: 'internal' }), legacy)
  assert.throws(() => product({ ...legacy, kind }), { code: 'invalid' })
  assert.throws(() => product({ ...legacy, kind, booking, selection: {} }), { code: 'invalid' })
})
