import { parseArgs } from 'node:util'
import { readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { decisions } from '@kismet-tech/fatejs/simulation'
import { defaultAgent, badAgents, runStay, scenario } from './rental/program.mjs'
import { grid } from './rental/grid.mjs'
import { runRental } from './rental/stress.mjs'

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  sweep: { type: 'string' }, explain: { type: 'boolean' }, pending: { type: 'boolean' },
  record: { type: 'string' }, replay: { type: 'string' }, agent: { type: 'string' },
  bad: { type: 'string' }, stress: { type: 'string' }
} })
const { sweep, explain, pending, record, replay, agent, bad, stress } = values
if (Object.values(values).includes('') || positionals.length > 1 || [agent, bad, replay].filter(Boolean).length > 1 ||
  (agent && !record) || (record && replay) || (sweep && (pending || explain || positionals.length)) ||
  (stress && (Object.keys(values).length !== 1 || positionals.length))) {
  throw Error('Choose one seed or --sweep N. Use --agent MODULE with --record FILE, or --replay FILE.')
}
if (bad && !Object.hasOwn(badAgents, bad)) throw Error('Unknown bad proposal')
if (stress) {
  console.log(JSON.stringify(runRental(Number(stress)), null, 2))
} else {
  const saved = replay ? JSON.parse(await readFile(replay, 'utf8')) : null
  const run = { seed: sweep ? null : Number(positionals[0] ?? 7), count: sweep ? Number(sweep) : null,
    pending: Boolean(pending) }
  if (replay && (!Array.isArray(saved?.entries) || typeof saved.standard !== 'boolean' ||
      JSON.stringify(saved.run) !== JSON.stringify(run))) throw Error('Replay run mismatch')
  const hook = agent ? (await import(pathToFileURL(agent).href)).default : bad ? badAgents[bad] : defaultAgent
  if (typeof hook !== 'function') throw Error('The module must export a default function')
  const tape = decisions(hook, saved?.entries)
  const standard = saved?.standard ?? (hook === defaultAgent)
  let result
  if (sweep) result = await grid(run.count, tape.propose, standard)
  else {
    const inputs = scenario(run.seed)
    if (pending) inputs.guest.approveChanges = false
    result = await runStay(run.seed, { ...inputs, agent: tape.propose })
  }
  const entries = tape.finish()
  if (record) await writeFile(record, JSON.stringify({ run, standard, entries }, null, 2) + '\n',
    { flag: 'wx', mode: 0o600 })
  console.log(explain ? result.trace.map(line => line.actor + ' — ' + line.why).join('\n')
    : JSON.stringify(result, null, 2))
}
