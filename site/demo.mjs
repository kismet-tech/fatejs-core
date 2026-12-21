import { runStay } from '../examples/rental/program.mjs'
import { grid } from '../examples/rental/grid.mjs'

const trace = document.querySelector('.trace')
const links = document.querySelectorAll('.matrix a')
async function show(link) {
  const { trace: lines, reply } = await runStay(Number(link.dataset.seed))
  for (const a of links) {
    if (a === link) a.setAttribute('aria-current', 'true')
    else a.removeAttribute('aria-current')
  }
  trace.querySelector('.summary').textContent = {
    1: 'Pine is available. The program applied the public rate.',
    2: 'Pine lost Saturday. The business agent declined the request.',
    6: 'Verified membership earned a $90 credit at Pine.',
    7: 'The business agent found Cedar. The host covered $120. The guest approved the new home.'
  }[link.dataset.seed]
  trace.querySelector('h3').textContent = link.textContent.split('Seed')[0].trim() + ' · ' + reply.status
  const list = trace.querySelector('ol')
  list.replaceChildren(...lines.map(line => {
    const item = document.createElement('li')
    const actor = document.createElement('b')
    actor.textContent = line.actor
    item.append(actor, document.createTextNode(line.why))
    return item
  }))
  trace.querySelector('details').open = true
}
for (const link of links) link.onclick = e => {
  if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
  e.preventDefault()
  show(link).catch(err => { trace.querySelector('output').textContent = err.message })
}
const launch = document.querySelector('a[href="#simulation"]')
if (launch) launch.addEventListener('click', () => show(links[3]))
const deepLink = [...links].find(link => location.hash === '#seed-' + link.dataset.seed)
if (deepLink) {
  await show(deepLink)
  trace.scrollIntoView({ block: 'center' })
}
const button = trace.querySelector('button')
button.hidden = false
button.onclick = async () => {
  const output = trace.querySelector('output')
  button.disabled = true
  try {
    const totals = await grid(100)
    const refused = Object.values(totals.rejected).reduce((a,b) => a+b)
    output.textContent = totals.checks + ' ' + totals.competingBookingsBlocked + ' competing bookings blocked. ' +
      refused + ' invalid proposals refused.'
    for (const link of links) {
      const cell = totals.cells[link.dataset.cell]
      link.querySelector('small').textContent = 'Seed ' + link.dataset.seed + ' · ' + cell.runs + ' runs'
    }
  } catch (err) { output.textContent = 'Check failed. ' + err.message }
  finally { button.disabled = false }
}
