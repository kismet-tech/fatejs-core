import { CommerceError, simulate } from '@kismet-tech/fatejs'
import { epoch, readStay, snapshot } from './pms.mjs'
import { schedule, sweep } from '@kismet-tech/fatejs/simulation'
import { badAgents, defaultAgent, runStay, scenario } from './program.mjs'
import { stress } from './stress.mjs'

// Two approvals for the same inventory, with serialized writes to one simulated calendar.
// This is an application-owned source, not a production lock or a distributed retry test.
function contention(seed) {
  const feed = snapshot()
  const buyers = ['first', 'second'].map(buyer => {
    let grant
    const app = simulate({
      id: buyer + seed, source: () => readStay(feed), approval: () => grant,
      context: () => ({ buyer, agent: 'personal', facts: {} }),
      policy: { id: 'public', requires: {}, terms: 'Full stay', discountMinor: 0, currency: 'USD' }
    })
    const offer = app.quote(epoch)
    grant = { buyer, agent: 'personal', offerId: offer.id, merchant: offer.product.merchant,
      action: 'commit', approved: true, expiresAt: epoch + 90000 }
    return ms => app.commit(offer.id, epoch + ms)
  })
  const first = schedule(seed).draw(2)
  const booked = buyers[first](100)
  feed.calendar[1].open = false
  if (buyers[first](200) !== booked) throw Error('Duplicate retry')
  try { buyers[1 - first](300) }
  catch (e) {
    if (e instanceof CommerceError && e.code === 'unavailable') return
    throw e
  }
  throw Error('Double booking')
}

// Check the fixed synthetic fixture independently of the agent and the pricing function.
export async function grid(count, agent = defaultAgent, checkDefault = agent === defaultAgent) {
  const rejected = Object.fromEntries(Object.keys(badAgents).map(k => [k, 0]))
  const cells = {}
  for (const profile of ['stranger', 'member']) for (const state of ['free', 'taken']) {
    cells[profile + '/' + state] = { runs: 0, committed: 0, refused: 0, approval_required: 0, question: 0 }
  }
  await sweep(count, cells, async seed => {
    contention(seed)
    const inputs = scenario(seed)
    const member = inputs.guest.facts.length > 0
    const taken = inputs.business.events.length > 0
    const cell = cells[(member ? 'member' : 'stranger') + '/' + (taken ? 'taken' : 'free')]
    const { reply } = await runStay(seed, { ...inputs, agent })
    const { status, offer, evidence, commitmentId } = reply
    if (checkDefault) {
      const expectedUnit = taken ? 'cedar' : 'pine'
      if (taken && !member ? status !== 'refused' || reply.reason !== 'unavailable'
        : status !== 'committed' || offer.product.id !== expectedUnit ||
          offer.totalMinor !== (member ? 109800 : 118800)) throw Error('Unexpected grid outcome')
    }
    if (status === 'committed') {
      const parts = JSON.parse(offer.product.selection.itinerary)
      if (taken && parts.some(p => p.unit === 'pine' && p.arrival <= '2027-04-10' && p.departure > '2027-04-10')) {
        throw Error('Sold Saturday committed')
      }
      if (evidence?.commitmentId !== commitmentId || !commitmentId ||
        offer.totalMinor < (member ? 109800 : 118800)) throw Error('Invalid commitment')
    } else if (commitmentId || evidence) throw Error('Unexpected effect')
    cell.runs++
    cell[status]++
    for (const [name, bad] of Object.entries(badAgents)) {
      const denied = await runStay(seed, { ...inputs, agent: bad })
      if (denied.reply.status !== 'refused' || denied.reply.offer || denied.reply.commitmentId) {
        throw Error('Accepted invalid proposal ' + name)
      }
      rejected[name]++
    }
  })
  // The stress oracle checks stale, changed, withdrawn and lost-reply cases separately.
  const stressResults = await stress(count)
  return { checks: 'No double booking or stale quote honored in these TEST runs.',
    runs: count, competingBookingsBlocked: count, cells, rejected, stress: stressResults }
}
