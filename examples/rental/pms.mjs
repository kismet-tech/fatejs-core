import { product, CommerceError } from '@kismet-tech/fatejs'

export const request = Object.freeze({ unit: 'pine', arrival: '2027-04-09', departure: '2027-04-12', guests: 8, pets: 1 })
export const rules = Object.freeze({ minNights: 3, maxGuests: 10, freeDays: 14, taxBps: 1000 })
export const epoch = Date.parse('2027-02-01T12:00Z')
const day = 86400000
const requireInput = (ok, why) => { if (!ok) throw new CommerceError('invalid', why) }
function integer(value, min = 0) {
  requireInput(Number.isSafeInteger(value) && value >= min, 'expected integer')
  return value
}
function date(value) {
  const at = Date.parse(value)
  requireInput(typeof value === 'string' && Number.isFinite(at) &&
    new Date(at).toISOString().slice(0, 10) === value, 'invalid date')
  return at
}

// One synthetic PMS response. A real reader must bind the merchant, unit and source independently.
export function snapshot() {
  return {
    unit: 'pine', revision: 'r1', observedAt: epoch, expiresAt: epoch + 60000,
    currency: 'USD', cleaningMinor: 12000, perPetMinor: 6000,
    calendar: ['2027-04-09', '2027-04-10', '2027-04-11'].map(night =>
      ({ night, open: true, rateMinor: 30000 }))
  }
}

// The checkout day is exclusive. Only selected nights can affect the quote.
export function readStay(feed, party = request, policy = rules,
  binding = { unit: 'pine', merchant: 'test-host', source: 'test-pms' }) {
  requireInput(feed && Array.isArray(feed.calendar) && feed.unit === party.unit &&
    party.unit === binding.unit && feed.currency === 'USD', 'unrecognized source')
  const arrival = date(party.arrival)
  const nights = integer((date(party.departure) - arrival) / day, 1)
  integer(party.pets)
  if (integer(party.guests, 1) > integer(policy.maxGuests, 1) ||
      nights < integer(policy.minNights, 1)) throw new CommerceError('ineligible', 'stay rules')
  const byDay = new Map()
  for (const row of feed.calendar) {
    requireInput(row && typeof row.open === 'boolean', 'unknown inventory')
    const at = date(row.night)
    requireInput(!byDay.has(at), 'ambiguous calendar')
    byDay.set(at, row)
  }
  if (nights > byDay.size) throw new CommerceError('unavailable', 'incomplete calendar')
  let available = true
  let nightlyMinor = 0
  const rates = []
  for (let i = 0; i < nights; ++i) {
    const row = byDay.get(arrival + i * day)
    if (!row) throw new CommerceError('unavailable', 'missing night')
    available &&= row.open
    rates.push(integer(row.rateMinor))
    nightlyMinor = integer(nightlyMinor + row.rateMinor)
  }
  const cleaningMinor = integer(feed.cleaningMinor)
  const petMinor = integer(party.pets * integer(feed.perPetMinor))
  const subtotal = integer(nightlyMinor + cleaningMinor + petMinor, 1)
  const taxMinor = Math.floor(integer(integer(subtotal * integer(policy.taxBps)) + 5000) / 10000)
  const cutoff = arrival - integer(policy.freeDays) * day
  requireInput(Number.isFinite(new Date(cutoff).valueOf()), 'cancellation date')
  const freeUntil = new Date(cutoff).toISOString().slice(0, 10)
  return product({
    id: party.unit, merchant: binding.merchant, source: binding.source, type: 'vacation_rental',
    revision: feed.revision, observedAt: feed.observedAt, expiresAt: feed.expiresAt,
    selection: { arrival: party.arrival, departure: party.departure, guests: party.guests,
      pets: party.pets, nights, ratesMinor: rates.join(','), nightlyMinor, cleaningMinor,
      petMinor, taxMinor, freeUntil, minNights: policy.minNights, maxGuests: policy.maxGuests },
    available, currency: feed.currency, amountMinor: integer(subtotal + taxMinor)
  })
}

// The merchant observes a time-indexed feed. No caller mutates a quote or the original response.
export function calendarSource(change, party, policy) {
  const initial = snapshot()
  const revised = snapshot()
  revised.observedAt = epoch + change.at
  revised.expiresAt = revised.observedAt + 60000
  revised.revision = 'r2'
  if (change.kind === 'occupied') revised.calendar[1].open = false
  if (change.kind === 'rate') revised.calendar[1].rateMinor += 4000
  if (change.kind === 'cleaning') revised.cleaningMinor += 2500
  return now => readStay(now < revised.observedAt ? initial : revised, party, policy)
}
