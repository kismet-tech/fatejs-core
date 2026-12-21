import { schedule as clockFor, sweep as checkSeeds } from '@kismet-tech/fatejs/simulation'
import { simulate, CommerceError } from '@kismet-tech/fatejs'
import { calendarSource, epoch, request, rules } from './pms.mjs'

export function schedule(seed) {
  const { draw } = clockFor(seed)
  return {
    kind: ['rate', 'occupied', 'cleaning'][draw(3)],
    at: 3000 + draw(95000), approvedAt: 1000 + draw(1500),
    withdrawnAt: draw(6) === 0 ? 3000 + draw(50000) : Infinity,
    respondAt: 5000 + draw(70000), accepts: draw(7) !== 0, loseReply: draw(3) === 0
  }
}

export function runRental(seed, { party = request, policy = rules, plan = schedule(seed) } = {}) {
  const timeline = []
  const clock = clockFor(seed, epoch)
  const sourceAt = calendarSource(plan, party, policy)
  const context = () => ({ buyer: 'guest', agent: 'personal', facts: {} })
  let grant = null
  const exchange = simulate({
    id: 'stay-' + seed, source: () => sourceAt(clock.now), context, approval: () => grant,
    policy: { id: 'host-v1', currency: 'USD', requires: {}, discountMinor: 0,
      terms: 'Minimum ' + policy.minNights + ' nights. Up to ' + policy.maxGuests +
        ' guests. Free cancellation until ' + policy.freeDays + ' days before check-in.' }
  })
  const trace = []
  const log = (event, detail) => trace.push({ ms: clock.now - epoch, event, detail })
  const on = (ms, act, afterCommit = false) => timeline.push({ ms, act, afterCommit })
  let offer, commitment, evidence, refusal, retryRefusal, retried = false
  const refuse = (code, detail) => { refusal = code; log('refused', detail) }

  on(0, () => {
    offer = exchange.quote(clock.now)
    log('quote', 'USD ' + (offer.totalMinor / 100).toFixed(2) + ' for the full stay')
  })
  on(plan.approvedAt, () => {
    grant = { offerId: offer.id, buyer: offer.buyer, agent: offer.agent, merchant: offer.product.merchant,
      approved: true, action: 'commit', expiresAt: clock.now + 90000 }
    log('approval', 'Guest approved this price, stay and cancellation policy')
  })
  on(plan.at, () => log('calendar', {
    rate: 'Saturday rate rose by $40', cleaning: 'Cleaning fee rose by $25',
    occupied: 'Another channel booked Saturday'
  }[plan.kind]))
  if (Number.isFinite(plan.withdrawnAt)) on(plan.withdrawnAt, () => {
    grant = null
    log('withdrawal', 'Guest withdrew approval')
  }, true)
  on(plan.respondAt, () => {
    if (!plan.accepts) return refuse('declined', 'Host declined the request before commitment')
    commitment = exchange.commit(offer.id, clock.now)
    log('commit', commitment.id)
    if (plan.loseReply) log('lost', 'Confirmation did not reach the guest')
  })
  if (plan.loseReply) on(plan.respondAt + 1000, () => {
    const retry = exchange.commit(offer.id, clock.now)
    if (retry !== commitment) throw new Error('duplicate commitment')
    retried = true
    log('retry', 'Same commitment returned')
  }, true)

  for (const { act, afterCommit } of clock.timeline(timeline)) {
    if (refusal || retried || retryRefusal || (commitment && !plan.loseReply)) break
    if (commitment && !afterCommit) continue
    try { act() } catch (error) {
      if (!(error instanceof CommerceError) || !['unavailable','unauthorized','changed','stale','ineligible'].includes(error.code)) throw error
      if (commitment) {
        retryRefusal = error.code
        log('retry refused', error.message)
      } else refuse(error.code, error.message)
    }
  }
  if (commitment) {
    clock.advance(Date.parse(party.departure + 'T12:00:00Z') - epoch)
    evidence = exchange.fulfill(commitment.id, 'test-checkout-' + seed, clock.now)
    log('fulfilled', evidence.reference)
  }
  return { seed, trace, offer, commitment, evidence, refusal, retryRefusal, retried }
}

export function stress(count = 100) {
  const totals = { runs: count, commitments: 0, refusals: {}, duplicatesPrevented: 0, retriesDenied: 0, fulfilled: 0 }
  return checkSeeds(count, totals, seed => {
    const plan = schedule(seed)
    const result = runRental(seed, { plan })
    const { refusal, commitment, offer, retried, evidence } = result
    // Independent oracle for the fixed synthetic fixture. Fail even if bad code returned a plausible result.
    const expected = !plan.accepts ? 'declined' : plan.withdrawnAt <= plan.respondAt ? 'unauthorized'
      : plan.respondAt >= 60000 ? 'stale' : plan.at <= plan.respondAt ?
        (plan.kind === 'occupied' ? 'unavailable' : 'changed') : undefined
    const revokedRetry = !expected && plan.loseReply && plan.withdrawnAt <= plan.respondAt + 1000
    if (result.retryRefusal !== (revokedRetry ? 'unauthorized' : undefined) || offer?.totalMinor !== 118800 || refusal !== expected || Boolean(commitment) !== !expected ||
        retried !== (!expected && plan.loseReply && !revokedRetry) || Boolean(evidence) !== !expected ||
        (commitment && (commitment.offer !== offer || evidence?.commitmentId !== commitment.id))) {
      throw new Error('Replay failed seed ' + seed + ' ' + JSON.stringify(result.trace))
    }
    if (refusal) totals.refusals[refusal] = (totals.refusals[refusal] || 0) + 1
    if (commitment) ++totals.commitments
    if (evidence) ++totals.fulfilled
    if (retried) ++totals.duplicatesPrevented
    if (result.retryRefusal) ++totals.retriesDenied
  })
}
