import { test } from 'node:test'
import assert from 'node:assert/strict'
import { simulate } from '@kismet-tech/fatejs'
import { epoch, snapshot, request, readStay, rules } from '../examples/rental/pms.mjs'
import { runRental, schedule, stress } from '../examples/rental/stress.mjs'

test('source maps only a priced selection, preserving closed dates and excluding private data', () => {
  const feed = snapshot()
  feed.privateNote = 'do not copy'
  const copy = structuredClone(feed)
  const expected = {
    id: 'pine', merchant: 'test-host', source: 'test-pms', type: 'vacation_rental',
    revision: 'r1', observedAt: epoch, expiresAt: epoch + 60000, available: true,
    currency: 'USD', amountMinor: 118800, selection: {
      arrival: '2027-04-09', departure: '2027-04-12', guests: 8, pets: 1, nights: 3,
      ratesMinor: '30000,30000,30000', nightlyMinor: 90000, cleaningMinor: 12000,
      petMinor: 6000, taxMinor: 10800, freeUntil: '2027-03-26', minNights: 3, maxGuests: 10
    }
  }
  assert.deepEqual(readStay(feed), expected)
  assert.deepEqual(feed, copy)
  feed.calendar.reverse()
  assert.deepEqual(readStay(feed), expected)
  feed.calendar[1].open = false
  assert.equal(readStay(feed).available, false)
  delete feed.calendar[1].open
  assert.throws(() => readStay(feed), { code: 'invalid' })
})

test('reject untrusted observations and bad requests', () => {
  for (const change of [f => f.calendar.pop(), f => f.calendar.push(f.calendar[0]),
    f => f.calendar[0].open = 'true', f => f.calendar[2].rateMinor = -1,
    f => f.currency = 'EUR', f => f.unit = 'other', f => f.revision = '',
    f => f.cleaningMinor = Number.MAX_SAFE_INTEGER, f => delete f.expiresAt]) {
    const feed = snapshot()
    change(feed)
    assert.throws(() => readStay(feed))
  }
  for (const change of [{ guests: 0 }, { guests: 1.1 }, { pets: -1 }, { arrival: '2027-02-31' }]) {
    assert.throws(() => readStay(snapshot(), { ...request, ...change }), { code: 'invalid' })
  }
})

test('host rules run before quote and prices use integer cents', () => {
  for (const change of [{ guests: 11 }, { departure: '2027-04-11' }]) {
    const run = runRental(1, { party: { ...request, ...change } })
    assert.equal(run.refusal, 'ineligible')
    assert.equal(run.offer, undefined)
    assert.equal(run.commitment, undefined)
  }
  assert.equal(readStay(snapshot(), { ...request, guests: 10, pets: 0 }).amountMinor, 112200)
  assert.equal(readStay({ ...snapshot(), cleaningMinor: 12005 }).selection.taxMinor, 10801)
  const run = runRental(1, { policy: { ...rules, freeDays: 7 } })
  assert.match(run.offer.terms, /7 days/)
  assert.equal(run.offer.product.selection.freeUntil, '2027-04-02')
})

test('the same Saturday booking before vs after the response changes the result', () => {
  const plan = { ...schedule(1), kind: 'occupied', respondAt: 30000, withdrawnAt: Infinity }
  assert.equal(runRental(1, { plan: { ...plan, at: 30000 } }).refusal, 'unavailable')
  assert.ok(runRental(1, { plan: { ...plan, at: 30001 } }).commitment)
  assert.equal(runRental(1, { plan: { ...plan, respondAt: 60000 } }).refusal, 'stale')
})

test('loss, retries and fulfillment retain one commitment and trace', () => {
  const result = runRental(3)
  assert.deepEqual(result.trace.map(e => e.event), ['quote', 'approval', 'commit', 'lost', 'retry', 'fulfilled'])
  assert.equal(result.evidence.commitmentId, result.commitment.id)
  assert.deepEqual(result, runRental(3))
})
test('calendar, rate, fee, stale, withdrawn and supplier refusal all block commitment', () => {
  for (const [seed, code] of [[7,'unavailable'],[9,'changed'],[12,'changed'],[5,'stale'],[27,'unauthorized'],[2,'declined']]) {
    const result = runRental(seed)
    assert.equal(result.refusal, code)
    assert.equal(result.commitment, undefined)
    assert.equal(result.evidence, undefined)
    assert.equal(result.trace.at(-1).event, 'refused')
  }
})
test('seeded sweep exercises every path', async () => {
  assert.deepEqual(await stress(100), { runs: 100, commitments: 36, fulfilled: 36, duplicatesPrevented: 20, retriesDenied: 0,
    refusals: { declined: 15, stale: 18, unavailable: 9, changed: 10, unauthorized: 12 } })
})

test('separate two-night member stay, all fees included', () => {
  const sim = simulate({
    id: 'cohort-01', source: () => ({ id: 'unit-8', source: 'test-inventory', merchant: 'test-merchant',
      type: 'stay', selection: { arrival: '2027-04-09', departure: '2027-04-11', guests: 8 },
      available: true, currency: 'USD', amountMinor: 50000, revision: 'v1',
      observedAt: 1801483200000, expiresAt: 1801483260000 }),
    policy: { id: 'returning-v1', requires: { member: true }, discountMinor: 5000, currency: 'USD',
      terms: 'Two nights, all fees included' },
    context: () => ({ buyer: 'test-member', agent: 'test-agent', facts: { member: true } }),
    approval: () => null
  })
  const offer = sim.quote(1801483200000)
  assert.equal(offer.totalMinor, 45000)
  assert.throws(() => sim.commit(offer.id, offer.issuedAt), { code: 'unauthorized' })
})

test('a second merchant can bind their own unit without trusting feed identity', () => {
  const party = { ...request, unit: 'cedar' }
  const feed = { ...snapshot(), unit: 'cedar', merchant: 'forged' }
  assert.throws(() => readStay(feed, party), { code: 'invalid' })
  const item = readStay(feed, party, rules, { unit: 'cedar', merchant: 'test-two', source: 'test-import' })
  assert.equal(item.id, 'cedar')
  assert.equal(item.merchant, 'test-two')
  assert.equal(item.source, 'test-import')
})
test('withdrawal after a lost response denies the retry without undoing a commitment', () => {
  const plan = schedule(3)
  const result = runRental(3, { plan: { ...plan, withdrawnAt: plan.respondAt + 500 } })
  assert.equal(result.retryRefusal, 'unauthorized')
  assert.equal(result.retried, false)
  assert.equal(result.evidence.commitmentId, result.commitment.id)
})
