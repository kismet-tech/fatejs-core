import { runStay, scenario } from '../examples/rental/program.mjs'

export default async function Page({ searchParams }) {
  const query = await searchParams
  const seed = [1, 2, 6, 7].includes(Number(query.seed)) ? Number(query.seed) : 7
  const pending = query.pending === '1'
  const inputs = scenario(seed)
  inputs.guest.approveChanges = !pending
  const { trace, reply } = await runStay(seed, inputs)
  return <main>
    <header><b>Fate.js</b><span>TEST / Local simulation</span></header>
    <h1>Can the guest still stay?</h1>
    <p>Pine · April 9–12, 2027 · Eight guests and a dog</p>
    <form className="controls">
      <label>Guest and calendar <select name="seed" defaultValue={seed}>
        <option value="1">Stranger · free</option><option value="2">Stranger · Saturday taken</option>
        <option value="6">Member · free</option><option value="7">Member · Saturday taken</option>
      </select></label>
      <label><input type="checkbox" name="pending" value="1" defaultChecked={pending}/> Pause for new approval</label>
      <button>Run case</button>
    </form>
    <section>
      <h2>{reply.status.replaceAll('_', ' ')} {reply.offer && '· $' + reply.offer.totalMinor / 100}</h2>
      {trace.map(({actor, why}, i) => <div className="row" key={i}><code>{actor}</code><span>{why}</span></div>)}
    </section>
    <a href={'/api/stay?seed=' + seed + '&pending=' + Number(pending)}>Read the personal agent’s JSON response →</a>
    <p>Synthetic guest decisions. No live booking or payment.</p>
  </main>
}
