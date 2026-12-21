import assert from 'node:assert/strict'
import { test } from 'node:test'
import { GET } from '../app/api/stay/route.js'
import { runStay, scenario } from '../examples/rental/program.mjs'

test('the wire reply equals the simulation reply and never exposes the trace or grant', async () => {
  for (const seed of [1,2,6,7]) for (const pending of [0,1]) {
    const inputs = scenario(seed)
    inputs.guest.approveChanges = !pending
    const { reply } = await runStay(seed, inputs)
    const res = await GET(new Request('http://localhost/api/stay?seed=' + seed + '&pending=' + pending))
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), reply)
    for (const key of ['trace','guest','approval','facts']) assert.ok(!(key in reply))
  }
})

test('route only selects synthetic cases', async () => {
  for (const query of ['seed=0', 'seed=7&seed=1', 'member=1', 'approved=true', 'pending=yes']) {
    assert.equal((await GET(new Request('http://localhost/api/stay?' + query))).status, 400)
  }
})
