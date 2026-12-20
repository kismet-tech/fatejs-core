import { CommerceError, simulate } from '@kismet-tech/fatejs'

export function run() {
  const actors = { buyer: 'member', agent: 'assistant' }
  let approval = null
  const exchange = simulate({
    id: 'renewal', approval: () => approval,
    context: () => ({ ...actors, facts: {} }),
    policy: { id: 'annual', terms: 'One year of access.',
      requires: {}, currency: 'USD', discountMinor: 0 },
    source: () => ({
      source: 'plans', merchant: 'studio', id: 'pass', type: 'membership',
      selection: { year: 2027 }, revision: '1', available: true,
      amountMinor: 30000, currency: 'USD', observedAt: 100, expiresAt: 200
    })
  })

  const offer = exchange.quote(110)
  // Synthetic buyer approval, valid until time 150 (exclusive).
  approval = { ...actors, merchant: 'studio', offerId: offer.id,
    action: 'commit', approved: true, expiresAt: 150 }
  const first = exchange.commit(offer.id, 120)
  const retry = exchange.commit(offer.id, 130)
  if (first !== retry) throw Error('Duplicate commitment')

  try {
    exchange.commit(offer.id, 150)
  } catch (error) {
    if (!(error instanceof CommerceError) || error.code !== 'unauthorized') throw error
    return { mode: first.mode, sameCommitment: true, expiredApproval: error.code }
  }
  throw Error('Expected expired approval to fail')
}

if (typeof window === 'undefined') console.log(JSON.stringify(run()))
