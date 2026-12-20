import { CommerceError, simulate } from '@kismet-tech/fatejs'

// One synthetic show. The application supplies exact seat IDs and a pair total.
export function run() {
  const actors = { buyer: 'fan', agent: 'assistant' }
  const pair = (first, second, cents) => ({
    source: 'box-office', merchant: 'hall', id: 'show', type: 'tickets',
    selection: { first, second }, amountMinor: cents, currency: 'USD',
    revision: '1', available: true, observedAt: 100, expiresAt: 200
  })
  let seats = pair('B12', 'B13', 18000)
  let approval = null
  const show = simulate({
    id: 'show', source: () => seats, approval: () => approval,
    context: () => ({ ...actors, facts: {} }),
    policy: { id: 'pair', terms: 'Two assigned seats.', requires: {},
      currency: 'USD', discountMinor: 0 }
  })

  // Stand in for a separate buyer decision. Times are synthetic Unix milliseconds.
  function approve(offer) {
    approval = { ...actors, merchant: seats.merchant, offerId: offer.id,
      action: 'commit', approved: true, expiresAt: 160 }
  }

  function refuse(offer, time, code) {
    try {
      show.commit(offer.id, time)
    } catch (error) {
      if (error instanceof CommerceError && error.code === code) return error.code
      throw error
    }
    throw Error('Expected refusal: ' + code)
  }

  const first = show.quote(110)
  const beforeApproval = refuse(first, 111, 'unauthorized')
  approve(first)
  seats = pair('B12', 'F9', 15000)
  const originalOffer = refuse(first, 120, 'changed')
  const split = show.quote(121)
  const oldApproval = refuse(split, 122, 'unauthorized')

  // The buyer selects a new pair. Fate.js has no seating chart or price limit.
  seats = pair('C12', 'C13', 18000)
  const next = show.quote(130)
  approve(next)
  const order = show.commit(next.id, 131)
  // Simulate a lost confirmation by retrying with only the offer ID.
  const retry = show.commit(next.id, 132)
  if (retry !== order) throw Error('Duplicate commitment')
  const { first: a, second: b } = retry.offer.product.selection
  return { mode: retry.mode, beforeApproval, originalOffer, oldApproval,
    splitMinor: split.totalMinor, seats: [a, b], totalMinor: retry.offer.totalMinor,
    sameCommitment: retry === order, commitmentId: retry.id }
}

if (typeof window === 'undefined') console.log(JSON.stringify(run()))
