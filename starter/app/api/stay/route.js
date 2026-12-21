import { runStay, scenario } from '../../../examples/rental/program.mjs'

// Stateless demonstration of a fixed test case. A URL selects a fixture, never a live grant.
export async function GET(request) {
  const params = new URL(request.url).searchParams
  const seed = params.get('seed') ?? '7'
  if (!/^[1-9]\d{0,3}$/.test(seed) || !['0', '1'].includes(params.get('pending') ?? '0') ||
    [...params.keys()].some(k => !['seed', 'pending'].includes(k) || params.getAll(k).length !== 1)) {
    return Response.json({ mode: 'TEST', error: 'Use seed 1–9999 and optional pending=1.' }, { status: 400 })
  }
  const inputs = scenario(Number(seed))
  if (params.get('pending') === '1') inputs.guest.approveChanges = false
  const { reply } = await runStay(Number(seed), inputs)
  return Response.json(reply, { headers: { 'Cache-Control': 'no-store' } })
}
