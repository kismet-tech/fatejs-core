import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runStay, scenario, defaultAgent } from '../examples/rental/program.mjs'
import { grid } from '../examples/rental/grid.mjs'

const run = async (proposal, edit = () => {}, seed = 7) => {
  const inputs = scenario(seed)
  edit(inputs)
  return (await runStay(seed, { ...inputs, agent: () => proposal })).reply
}
const replacement = { move: 'replace', unit: 'cedar', coverMinor: 12000 }

test('named seeds hold the request fixed while verified facts and dates change', async () => {
  for (const [seed, id, total] of [[1,'pine',118800],[2,null,null],[6,'pine',109800],[7,'cedar',109800]]) {
    const { reply } = await runStay(seed)
    if (!id) assert.deepEqual(reply, { mode: 'TEST', status: 'refused', reason: 'unavailable' })
    else {
      assert.equal(reply.offer.product.id, id)
      assert.equal(reply.offer.totalMinor, total)
      assert.equal(reply.evidence.commitmentId, reply.commitmentId)
      assert.equal(reply.offer.product.selection.guests, 8)
    }
  }
  const totals = await grid(100)
  assert.deepEqual(Object.values(totals.cells).map(c => [c.runs, c.committed]), [[24,24],[27,0],[22,22],[27,27]])
  assert.deepEqual(totals.rejected, { capacity: 100, pets: 100, foreign: 100, discount: 100, price: 100 })
  assert.equal(totals.competingBookingsBlocked, 100)
})

test('each revised itinerary blocks the old approval even at the same total', async () => {
  for (const proposal of [replacement, { move: 'shift' }, { move: 'split' }, { move: 'upgrade' }]) {
    const pending = await run(proposal, ({guest}) => { guest.approveChanges = false })
    assert.equal(pending.status, 'approval_required')
    assert.equal(pending.commitmentId, undefined)
    const approved = await run(proposal)
    assert.equal(approved.status, 'committed')
    assert.deepEqual(approved.offer, pending.offer)
    const parts = approved.parts
    assert.deepEqual(parts, pending.parts)
    assert.deepEqual(parts, JSON.parse(approved.offer.product.selection.itinerary))
    if (proposal.move === 'shift') assert.equal(parts[0].arrival, '2027-04-16')
    if (proposal.move === 'split') {
      assert.equal(parts.length, 2)
      assert.equal(parts[0].departure, parts[1].arrival)
      assert.equal(approved.offer.totalMinor, 118600)
    }
    if (proposal.move === 'upgrade') assert.equal(parts[0].unit, 'summit')
  }
  const expensive = await run({ move: 'replace', unit: 'cedar' })
  assert.equal(expensive.status, 'approval_required')
  assert.equal(expensive.offer.totalMinor, 123000)
  assert.equal((await run({ move: 'ask' })).status, 'question')
  assert.equal((await run({ move: 'decline' })).status, 'refused')
})

test('input isolation, unverified claims, malformed decisions and late inventory changes fail closed', async () => {
  const inputs = scenario(2)
  const bad = async input => {
    input.guest.member = true
    input.bounds.maxCoverMinor = 99999
    input.business[0].calendar[1].open = true
    return replacement
  }
  assert.equal((await runStay(2, { ...inputs, agent: bad })).reply.reason, 'ineligible')
  assert.equal((await run(replacement, ({guest}) => { guest.facts[0].verifiedBy = 'self' })).reason, 'ineligible')
  assert.equal((await run(replacement, ({business}) => { business.maxCoverMinor-- })).reason, 'ineligible')
  for (const p of [null, 'original', {}, [], { move: 'book' }, { ...replacement, coverMinor: -1 },
    { ...replacement, coverMinor: 1.1 }, { ...replacement, approved: true }, { ...replacement, member: true }]) {
    assert.equal((await run(p)).status, 'refused')
  }
  const close = (unit, night, ms) => ({ business }) => business.events.push({ unit, night, ms })
  assert.equal((await run({ move: 'original' })).reason, 'unavailable')
  assert.equal((await run(replacement, close('cedar', '2027-04-11', 4000))).reason, 'unavailable')
  assert.equal((await run({ move: 'shift' }, close('pine', '2027-04-17', 2999))).reason, 'unavailable')
  assert.equal((await run({ move: 'split' }, close('cedar', '2027-04-11', 3500))).reason, 'unavailable')
  assert.equal((await run({ move: 'upgrade' }, ({business}) => {
    business.homes[2].calendar[0].rateMinor += 1000
  })).reason, 'ineligible')
  assert.equal((await run(replacement, ({business}) => { business.homes[1].expiresAt -= 57000 })).reason, 'stale')
  assert.equal((await run({ move: 'replace', unit: 'summit' }, ({business}) => {
    business.homes[2].calendar[0].rateMinor += 1000
  })).reason, 'ineligible')
  const custom = await runStay(7, { agent: async () => ({ move: 'ask' }) })
  assert.equal(custom.reply.status, 'question')
  const fallback = scenario(7)
  fallback.business.homes[1].calendar[0].open = false
  assert.equal((await runStay(7, { ...fallback, agent: defaultAgent })).reply.offer.product.id, 'summit')
})

const cli = (...args) => execFileSync(process.execPath, ['examples/vacation-rental.mjs', ...args],
  { encoding: 'utf8', stdio: 'pipe' })

test('explain identifies the change, the decision, the limit and fresh permission in order', () => {
  assert.match(cli('7', '--explain'), /Source .*Saturday.*Business agent .*Cedar.*Program .*Verified membership.*\$120.*Rejected the old approval.*Personal agent .*Asked.*Guest .*Approved Cedar.*One simulated commitment/s)
  assert.equal(JSON.parse(cli('7','--pending')).reply.status, 'approval_required')
  assert.equal(JSON.parse(cli('7','--bad','pets')).reply.status, 'refused')
})

test('custom async model recordings replay offline, can never confer permission, and reject drift', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rental-'))
  const file = join(dir, 'tape.json')
  const module = join(dir, 'model.mjs')
  try {
    writeFileSync(module, "export default async () => ({ move: 'ask' })")
    const first = cli('--sweep','8','--agent',module,'--record',file)
    writeFileSync(module, "throw Error('model called during replay')")
    assert.equal(cli('--sweep','8','--replay',file), first)
    const saved = JSON.parse(readFileSync(file))
    saved.entries[0].reply = { move: 'replace', unit: 'birch' }
    writeFileSync(file, JSON.stringify(saved))
    assert.equal(JSON.parse(cli('--sweep','8','--replay',file)).cells['stranger/free'].refused, 1)
    saved.entries.pop()
    writeFileSync(file, JSON.stringify(saved))
    assert.throws(() => cli('--sweep','8','--replay',file), /mismatch/)
  } finally { rmSync(dir, { recursive: true }) }
})
