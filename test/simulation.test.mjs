import assert from 'node:assert/strict'
import { test } from 'node:test'
import { decisions, schedule, sweep } from '@kismet-tech/fatejs/simulation'
import { simulate } from '@kismet-tech/fatejs'

test('clock orders ties, preserves the input and rejects invalid time', async () => {
  const clock = schedule(7, 10)
  const events = [{ ms: 4 }, { ms: 1, n: 1 }, { ms: 1, n: 2 }]
  assert.deepEqual(Array.from(clock.timeline(events), e => [clock.now, e.n]), [[11,1],[11,2],[14,undefined]])
  assert.equal(events[0].ms, 4)
  for (const n of [-1,1,1.2,NaN,Infinity,Number.MAX_SAFE_INTEGER]) assert.throws(() => clock.advance(n))
  for (const n of [-1,0,0.5,2147483647]) assert.throws(() => schedule(n))
  assert.throws(() => clock.draw(0))
  for (const n of [0,1.1,10001]) await assert.rejects(sweep(n, {}, () => {}))
  await assert.rejects(sweep(3, {}, n => { if (n === 2) throw Error() }), /seed 2/)
})

for (const type of ['appointment', 'membership']) {
  test(type + ' can schedule a revocation at the purchase boundary', async () => {
    const run = () => sweep(20, [], (seed, results) => {
      const clock = schedule(seed, 100)
      let grant
      const app = simulate({ id: type + seed,
        source: () => ({ source: 'test', merchant: 'seller', id: type, type, selection: {},
          revision: '1', available: true, currency: 'USD', amountMinor: 500, observedAt: 100, expiresAt: 200 }),
        context: () => ({ buyer: 'guest', agent: 'personal', facts: {} }),
        approval: () => grant,
        policy: { id: type, terms: 'One visit', currency: 'USD', discountMinor: 0, requires: {} } })
      const offer = app.quote(clock.now)
      grant = { buyer: 'guest', agent: 'personal', merchant: 'seller', action: 'commit',
        offerId: offer.id, approved: true, expiresAt: 200 }
      const revoke = clock.draw(10)
      for (const { event } of clock.timeline([{ ms: revoke, event: 'revoke' }, { ms: 5, event: 'buy' }])) {
        if (event === 'revoke') grant = null
        else {
          const commit = () => app.commit(offer.id, clock.now)
          if (revoke <= 5) assert.throws(commit, { code: 'unauthorized' })
          else assert.equal(commit().committedAt, 105)
          results.push(Boolean(grant))
        }
      }
    })
    const results = await run()
    assert.equal(new Set(results).size, 2)
    assert.deepEqual(results, await run())
  })
}

test('replay is bound to the inputs and consumes exactly the saved decisions', async () => {
  const writer = decisions(async input => { input.id++; return input })
  const request = { id: 1 }
  const result = await writer.propose(request)
  result.id++
  const reader = decisions(() => assert.fail(), writer.finish())
  assert.throws(() => reader.finish(), /Unused/)
  await assert.rejects(reader.propose({ id: 3 }), /mismatch/)
  assert.deepEqual(await reader.propose(request), { id: 2 })
  await assert.rejects(reader.propose(request), /mismatch/)
  assert.deepEqual(reader.finish(), writer.finish())
})
