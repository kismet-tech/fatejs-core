import assert from 'node:assert/strict'
import test from 'node:test'
import { bookableProduct, checkoutProduct, pricedBooking, product, simulate } from '../dist/index.js'
import { intent, request, session } from './guest-session.fixture.mjs'

// Reconstruct the reviewed quote from a synthetic completed TEST session. The server
// authenticates the guest. The SDK checks the quote and receipt. Fate receives only public facts.
const now = Date.parse('2027-01-01T11:56:00Z')
const terms = { merchant: 'forest', source: 'test-shop', revision: 'v1', currency: 'USD',
  available: true, observedAt: now, expiresAt: now + 300000 }
const slot = { startsAt: '2027-03-11T14:00:00Z', endsAt: '2027-03-11T15:00:00Z',
  timeZone: 'America/Denver' }
const pack = { type: 'scheduled_experience', typeVersion: '1',
  accepts: value => Object.entries(slot).every(([k, v]) => value[k] === v) }

// Independent catalog read for this single installation, merchant and quote.
function snapshot({ quote, stay, pets, livemode }) {
  assert.equal(livemode, false)
  assert.deepEqual(stay, request.stay)
  assert.equal(pets, request.pets)
  const coffee = product({ ...terms, id: '44444444-4444-4444-8444-444444444444',
    type: 'retail_item', selection: { quantity: 1 }, amountMinor: 300 })
  const lesson = pricedBooking(pack, {
    product: bookableProduct({ ...terms, type: pack.type, typeVersion: pack.typeVersion,
      id: '22222222-2222-4222-8222-222222222222', scope: { installation: 'test' } }),
    selection: slot, status: 'available',
    quote: { ...terms, id: 'lesson-price', version: '1', totalMinor: 1200 }
  })
  const options = new Map([[request.addOnIds[0], coffee], [request.addOnIds[1], lesson]])
  return checkoutProduct(intent, { ...terms, id: quote.id, version: quote.version,
    expiresAt: Date.parse(quote.expiresAt), currency: quote.currency,
    totalMinor: quote.totalMinor, dueNowMinor: quote.dueNowMinor,
    base: product({ ...terms, type: 'stay', id: stay.property, amountMinor: 8000,
      selection: { ...stay, pets } }),
    addOnOffers: quote.addOnOffers.map(offer => ({ ...offer, item: options.get(offer.id) })) })
}

test('signed guest checkout projection binds both extras and retries locally without transport data', () => {
  const actors = { buyer: 'guest', agent: 'assistant' }
  let approval
  let current = session
  const sim = simulate({ id: 'review', source: () => snapshot(current),
    policy: { id: 'standard', terms: session.quote.cancellation,
      requires: {}, currency: 'USD', discountMinor: 0 },
    context: () => ({ ...actors, facts: {} }), approval: () => approval })
  const offer = sim.quote(now)
  assert.equal(offer.totalMinor, 9500)
  assert.equal(offer.product.expiresAt, Date.parse(session.quote.expiresAt))
  for (const secret of [session.sessionId, session.receipt.reservationId, session.receipt.confirmationCode]) {
    assert.equal(JSON.stringify(offer).includes(secret), false)
  }
  assert.throws(() => sim.commit(offer.id, now + 1), { code: 'unauthorized' })
  approval = { ...actors, approved: true, merchant: 'forest', offerId: offer.id,
    action: 'commit', expiresAt: now + 10000 }
  current = structuredClone(session)
  current.quote.addOnOffers[0].startsAt = '2027-03-11T14:30:00Z'
  assert.throws(() => sim.commit(offer.id, now + 2), { code: 'changed' })
  current = session
  const committed = sim.commit(offer.id, now + 3)
  assert.equal(sim.commit(offer.id, now + 4), committed)
  const { selection, currency } = committed.offer.product
  assert.equal(currency, session.receipt.currency)
  assert.equal(selection.dueNowMinor, session.receipt.capturedMinor)
  assert.deepEqual(JSON.parse(selection.addOns).map(line => line.id), session.receipt.addOnIds.toSorted())
  const evidence = sim.fulfill(committed.id, 'synthetic-evidence', now + 5)
  assert.equal(sim.fulfill(committed.id, 'synthetic-evidence', now + 6), evidence)
})
