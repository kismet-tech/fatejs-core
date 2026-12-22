import assert from 'node:assert/strict'
import { bookableProduct, checkoutProduct, pricedBooking, product, simulate } from '@kismet-tech/fatejs'

// Synthetic catalog and quote adapter. Each fixed option includes applicable taxes.
const common = { source: 'lake-shop', merchant: 'lake', currency: 'USD',
  revision: 'terms-v1', observedAt: 100, expiresAt: 300, available: true }
const walk = bookableProduct({ ...common, type: 'scheduled_experience', typeVersion: '1.0.0',
  id: 'walk', scope: { collection: 'north', installation: 'demo' } })
const pack = { type: walk.type, typeVersion: walk.typeVersion, accepts: s =>
  Object.keys(s).length === 3 && s.timeZone === 'America/New_York' &&
  ['09', '15'].some(h => s.startsAt === '2027-03-09T' + h + ':00:00-05:00' &&
    s.endsAt === '2027-03-09T' + h + ':30:00-05:00') }

let hour = '09'
function read() {
  const selection = { startsAt: '2027-03-09T' + hour + ':00:00-05:00',
    endsAt: '2027-03-09T' + hour + ':30:00-05:00', timeZone: 'America/New_York' }
  const item = pricedBooking(pack, { product: walk, status: 'available', selection,
    quote: { ...common, id: 'tour-price', version: '1', totalMinor: 9000, expiresAt: 150 } })
  const basket = product({ ...common, type: 'retail_item', id: 'basket',
    amountMinor: 3800, selection: { quantity: 1 } })
  return { ...common, id: 'cart', version: '3', totalMinor: 96800, dueNowMinor: 54800,
    base: product({ ...common, type: 'membership', id: 'club', amountMinor: 84000,
      selection: { term: 'annual' } }),
    addOnOffers: [
      { id: 'opt-A', productKind: 'product', productType: basket.type, productId: basket.id,
        amountMinor: 3800, selected: true, item: basket },
      { id: 'opt-B', productKind: 'bookableProduct', productType: walk.type, productId: walk.id,
        amountMinor: 9000, selected: true, item, ...selection }
    ] }
}

const intent = { quoteId: 'cart', quoteVersion: '3', addOnIds: ['opt-A', 'opt-B'] }
const actors = { buyer: 'member', agent: 'assistant' }
let decision = null
const checkout = simulate({
  id: 'group', source: () => checkoutProduct(intent, read()),
  policy: { id: 'quoted', requires: {}, discountMinor: 0, currency: 'USD',
    terms: 'Extras paid today. Balance on arrival.' },
  context: () => ({ ...actors, facts: {} }), approval: () => decision
})
const offer = checkout.quote(105)
decision = { ...actors, merchant: 'lake', offerId: offer.id, action: 'commit',
  approved: true, expiresAt: 180 }
hour = '15' // Even a substitution with unchanged references and total invalidates approval.
assert.throws(() => checkout.commit(offer.id, 110), { code: 'changed' })
const replacement = checkout.quote(115)
assert.throws(() => checkout.commit(replacement.id, 120), { code: 'unauthorized' })
decision = { ...decision, offerId: replacement.id }
const first = checkout.commit(replacement.id, 125)
const retry = checkout.commit(replacement.id, 130)
console.log(JSON.stringify({ mode: first.mode, totalMinor: first.offer.totalMinor,
  dueNowMinor: first.offer.product.selection.dueNowMinor, sameCommitment: first === retry }))
