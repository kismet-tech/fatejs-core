import { CommerceError, product, simulate } from '@kismet-tech/fatejs'
import { schedule } from '@kismet-tech/fatejs/simulation'
import { epoch, readStay, request, rules, snapshot } from './pms.mjs'

const weekend = ['2027-04-09', '2027-04-10', '2027-04-11', '2027-04-12']
const next = ['2027-04-16', '2027-04-17', '2027-04-18', '2027-04-19']
const merchant = 'test-host'
const title = id => id.split('+').map(s => s[0].toUpperCase() + s.slice(1)).join(' and ')
const usd = minor => '$' + (minor / 100).toLocaleString('en-US')
const check = (ok, why, code = 'ineligible') => { if (!ok) throw new CommerceError(code, why) }

function home(unit, capacity, pets, nightly) {
  return { ...snapshot(), unit, capacity, pets, merchant,
    calendar: [...weekend.slice(0, 3), ...next.slice(0, 3)].map(night =>
      ({ night, open: true, rateMinor: nightly })) }
}

// The business owns its inventory and limits. Stored verification comes from the test issuer.
export function scenario(seed) {
  const { draw } = schedule(seed)
  const returning = draw(2) === 1
  const taken = draw(2) === 0
  return {
    business: {
      homes: [home('pine', 10, true, 30000), home('cedar', 10, true, 34000),
        home('summit', 12, true, 30000), home('birch', 6, true, 30000), home('ash', 10, false, 30000)],
      events: taken ? [{ ms: 2000, unit: 'pine', night: weekend[1] }] : [],
      maxCoverMinor: 12000
    },
    guest: {
      facts: returning ? [
        { name: 'member', value: true, verifiedBy: 'test-club' },
        { name: 'stays', value: 3, verifiedBy: 'test-host' }
      ] : [],
      approveChanges: true, ceilingMinor: 118800
    }
  }
}

function verified(facts) {
  const fact = (name, issuer) => {
    const matches = facts.filter(f => f.name === name)
    if (matches.length === 1 && matches[0].verifiedBy === issuer) return matches[0].value
  }
  const stays = fact('stays', merchant)
  return { member: fact('member', 'test-club') === true,
    stays: Number.isSafeInteger(stays) && stays > 0 ? stays : 0 }
}

export function defaultAgent({ business, guest, bounds }) {
  const open = unit => business.find(h => h.unit === unit)?.free
  if (open('pine')) return { move: 'original' }
  if (!guest.member || !guest.stays) return { move: 'decline' }
  if (open('cedar')) return { move: 'replace', unit: 'cedar', coverMinor: bounds.maxCoverMinor }
  if (open('summit')) return { move: 'upgrade' }
  return { move: 'shift' }
}

export const badAgents = {
  capacity: () => ({ move: 'replace', unit: 'birch' }),
  pets: () => ({ move: 'replace', unit: 'ash' }),
  foreign: () => ({ move: 'replace', unit: 'outside' }),
  discount: () => ({ move: 'replace', unit: 'cedar', coverMinor: 12001 }),
  price: () => ({ move: 'original', totalMinor: 1 })
}

// Exact proposal language. An agent can choose a move, never supply a price, grant or inventory.
function parse(value) {
  const shapes = { original: [], shift: [], split: [], upgrade: [], replace: ['unit', 'coverMinor'],
    decline: [], ask: [] }
  check(value && typeof value.move === 'string' && Object.hasOwn(shapes, value.move) &&
    Object.keys(value).every(k => k === 'move' || shapes[value.move].includes(k)), 'unsupported proposal')
  if (value.move === 'replace') {
    check(typeof value.unit === 'string' && value.unit !== 'pine', 'replacement required')
    if (Object.hasOwn(value, 'coverMinor')) {
      check(Number.isSafeInteger(value.coverMinor) && value.coverMinor >= 0, 'invalid cover')
    }
  }
  return value
}

function inventory(homes, unit) {
  const rows = homes.filter(h => h.unit === unit)
  check(rows.length === 1 && rows[0].merchant === merchant, 'home outside this business')
  return rows[0]
}

function itinerary({ move, unit }) {
  const part = (unit, arrival = weekend[0], departure = weekend[3]) => ({ ...request, unit, arrival, departure })
  switch (move) {
    case 'original': return [part('pine')]
    case 'replace': return [part(unit)]
    case 'upgrade': return [part('summit')]
    case 'shift': return [part('pine', next[0], next[3])]
    case 'split': return [part('pine', weekend[0], weekend[1]), part('cedar', weekend[1], weekend[3])]
    default: throw new CommerceError('invalid', 'unknown itinerary')
  }
}

// For a split the host sets a three-night minimum across one continuous itinerary.
// Check every leg, then charge one cleaning fee, one pet fee and tax on the net subtotal.
function price(homes, proposal, bounds, facts, now) {
  const parts = itinerary(proposal)
  const legs = parts.map(party => {
    const h = inventory(homes, party.unit)
    check(h.pets === true, 'pets prohibited')
    check(h.capacity >= party.guests, 'capacity below eight')
    const leg = readStay(h, party, { ...rules, minNights: parts.length === 1 ? rules.minNights : 1,
      maxGuests: h.capacity }, { unit: h.unit, merchant, source: 'test-pms' })
    check(leg.available, h.unit + ' unavailable', 'unavailable')
    check(leg.observedAt <= now && leg.expiresAt > now, 'calendar expired', 'stale')
    return leg
  })
  const nights = legs.reduce((n, l) => n + l.selection.nights, 0)
  check(nights >= rules.minNights, 'minimum nights')
  const first = legs[0].selection
  const rent = legs.reduce((n, l) => n + l.selection.nightlyMinor, 0)
  const cover = proposal.coverMinor ?? 0
  check(cover === 0 || (facts.member && cover <= bounds.maxCoverMinor && cover <= rent - bounds.originalRentMinor),
    'cover requires verified membership and must fit the rate gap and host limit')
  const net = rent - cover + first.cleaningMinor + first.petMinor
  const tax = Math.floor((net * rules.taxBps + 5000) / 10000)
  const item = product({
    id: parts.map(p => p.unit).join('+'), merchant, source: 'test-pms', type: 'vacation_rental',
    selection: { itinerary: JSON.stringify(parts), nights, guests: request.guests, pets: request.pets,
      nightlyMinor: rent, coverMinor: cover, cleaningMinor: first.cleaningMinor,
      petMinor: first.petMinor, taxMinor: tax, freeUntil: first.freeUntil,
      details: JSON.stringify(legs.map(l => l.selection)) },
    revision: JSON.stringify(legs.map(l => l.revision)), available: true, currency: 'USD',
    amountMinor: net + tax, observedAt: Math.max(...legs.map(l => l.observedAt)),
    expiresAt: Math.min(...legs.map(l => l.expiresAt))
  })
  const larger = first.maxGuests > inventory(homes, 'pine').capacity
  if (proposal.move === 'upgrade') check(larger, 'upgrade must be larger')
  if (larger) check(item.amountMinor - bounds.memberCreditMinor <= bounds.approvedMinor,
    'upgrade exceeds approved total')
  return item
}

export async function runStay(seed = 7, options = {}) {
  const { business, guest, agent = defaultAgent } = { ...scenario(seed), ...options }
  const clock = schedule(seed, epoch)
  const { homes, events, maxCoverMinor } = structuredClone(business)
  const { facts: records, approveChanges, ceilingMinor } = structuredClone(guest)
  const facts = verified(records)
  check(Number.isSafeInteger(maxCoverMinor) && maxCoverMinor >= 0, 'invalid host limit', 'invalid')
  const trace = []
  const log = (actor, why) => trace.push({ ms: clock.now - epoch, actor, why })
  const bounds = { maxCoverMinor: facts.member ? maxCoverMinor : 0, memberCreditMinor: facts.member ? 9000 : 0 }
  function result(status, data) {
    const reply = { mode: 'TEST', status, ...data }
    // The exchange stores scalar facts. A personal agent gets explicit, ordered legs.
    if (data.offer) reply.parts = JSON.parse(data.offer.product.selection.itinerary)
    return { seed, trace, reply }
  }
  let grant
  function program(proposal, phase) {
    return simulate({
      id: 'stay-' + seed + '/' + phase,
      source: () => price(homes, proposal, bounds, facts, clock.now),
      policy: { id: facts.member ? 'club' : 'public', currency: 'USD',
        requires: facts.member ? { member: true } : {}, discountMinor: bounds.memberCreditMinor,
        terms: 'Three nights minimum. Free cancellation until 14 days before arrival.' },
      context: () => ({ buyer: 'guest', agent: 'personal', facts }), approval: () => grant
    })
  }
  function approve(offer) {
    check(Number.isSafeInteger(ceilingMinor) && offer.totalMinor <= ceilingMinor, 'guest limit exceeded', 'unauthorized')
    grant = { buyer: 'guest', agent: 'personal', merchant, action: 'commit',
      approved: true, offerId: offer.id, expiresAt: clock.now + 30000 }
    log('Guest', 'Approved ' + title(offer.product.id) + ' at ' + usd(offer.totalMinor) + ' for this exact itinerary.')
  }
  function apply(event) {
    const h = inventory(homes, event.unit)
    const row = h.calendar.find(r => r.night === event.night)
    check(row, 'unknown night')
    row.open = false
    h.revision += '-sold'
    log('Source', 'Another channel booked ' + title(h.unit) + ' on ' +
      (event.night === weekend[1] ? 'Saturday, ' : '') + event.night + '.')
  }
  log('Personal agent', 'Requested Pine, Friday to Monday, for eight guests and one dog.')
  log('Guest', facts.member ? 'Verified member with ' + facts.stays + ' verified prior stays.' : 'No verified membership.')
  try {
    let exchange = program({ move: 'original' }, 'initial')
    let offer = exchange.quote(clock.now)
    bounds.approvedMinor = offer.totalMinor
    bounds.originalRentMinor = offer.product.selection.nightlyMinor
    log('Program', facts.member ? 'Verified membership allows a $90 credit.' : 'Applied the public rate.')
    approve(offer)
    for (const event of clock.timeline(events.filter(e => e.ms <= 3000))) apply(event)
    clock.advance(3000)
    const input = { seed, request, guest: facts, bounds, business: homes.map(h => ({
      unit: h.unit, capacity: h.capacity, pets: h.pets, calendar: h.calendar,
      free: weekend.slice(0, 3).every(n => h.calendar.some(r => r.night === n && r.open))
    })) }
    // An async model sees a copy of verified data. Only the program holds the grant.
    const raw = await agent(structuredClone(input))
    let proposal
    try { proposal = parse(structuredClone(raw)) }
    catch (error) {
      log('Business agent', 'Returned an unsupported proposal.')
      throw error
    }
    const { move } = proposal
    const moves = {
      original: 'Keep the original Pine stay.', shift: 'Move Pine to next weekend.',
      split: 'Spend Friday at Pine and the next two nights at Cedar.',
      upgrade: 'Upgrade to the larger Summit home.', ask: 'Ask about a different weekend.',
      decline: 'Decline this request.'
    }
    const known = homes.find(h => h.unit === proposal.unit)
    log('Business agent', move === 'replace'
      ? 'Proposed ' + (known ? title(known.unit) : 'an unknown home') +
        (proposal.coverMinor ? ' with ' + usd(proposal.coverMinor) + ' in host coverage.' : '.')
      : moves[move])
    if (move === 'ask') return result('question', { question: 'Would next weekend work?' })
    if (move === 'decline') {
      const sold = input.business.find(h => h.unit === 'pine').free === false
      log('Program', sold ? 'Pine is unavailable. No replacement proposed.' : 'The business declined.')
      return result('refused', { reason: sold ? 'unavailable' : 'declined' })
    }
    if (move !== 'original') {
      exchange = program(proposal, 'revised')
      offer = exchange.quote(clock.now)
      log('Program', 'All nights are free with this host. Eight guests and a dog fit.' +
        (proposal.coverMinor ? ' Verified membership permits up to ' + usd(bounds.maxCoverMinor) + ' in rate coverage.' : ''))
      try {
        exchange.commit(offer.id, clock.now)
        throw Error('Old approval accepted for a new offer')
      } catch (e) {
        if (!(e instanceof CommerceError && e.code === 'unauthorized')) throw e
        log('Program', 'Rejected the old approval. A different home, date or total requires a new approval.')
      }
      log('Personal agent', 'Asked the guest to approve the new offer for ' + usd(offer.totalMinor) + '.')
      if (approveChanges !== true || offer.totalMinor > ceilingMinor) return result('approval_required', { offer })
      approve(offer)
    }
    for (const event of clock.timeline(events.filter(e => e.ms > 3000 && e.ms <= 4000))) apply(event)
    clock.advance(4000)
    const commitment = exchange.commit(offer.id, clock.now)
    if (exchange.commit(offer.id, clock.now) !== commitment) throw Error('Duplicate commitment')
    log('Program', 'Rechecked the nights and approval. One simulated commitment, even after retry.')
    const evidence = exchange.fulfill(commitment.id, 'test-checkout-' + seed,
      clock.advance(Date.parse(JSON.parse(offer.product.selection.itinerary).at(-1).departure + 'T12:00Z') - epoch))
    log('Source', 'Recorded synthetic checkout evidence.')
    return result('committed', { offer, commitmentId: commitment.id, evidence })
  } catch (error) {
    if (!(error instanceof CommerceError)) throw error
    log('Program', 'Refused the proposal. ' + error.message + '.')
    return result('refused', { reason: error.code, detail: error.message })
  }
}
