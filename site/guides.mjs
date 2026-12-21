export const install = `npm init -y
npm install -E @kismet-tech/fatejs@0.1.0-alpha.3`
export const commands = `${install}
curl -fsSLO https://fatejs.org/rental.mjs
node rental.mjs 7 --explain`
export const pitch = 'A coding agent writes the commerce program at build time, including the rules and integrations. At run time a business agent proposes an offer and a personal agent acts with permission. The program checks the proposal before quoting and the approval before committing.'
export const limits = 'Bring your own business agent. Kismet is an optional managed runtime. The example is local TEST code. No account, live hold, payment or booking.'
export const version = 'Use Node 22+ in an empty folder. The rental download includes the simulation harness. The published alpha.3 package provides the exchange checks. The unscoped fatejs package is unrelated.'
export const guides = [
  {
    slug: 'connect-endpoints', heading: 'Channels', title: 'Use one catalog behind two endpoints',
    intro: 'Give a website and an agent the same product and price. Each endpoint chooses the fields it can disclose.',
    command: `${install}
node node_modules/@kismet-tech/fatejs/examples/connect-catalog.mjs`,
    outcome: 'Expect totalMinor 2400, then soldOut unavailable. Both endpoints must read a fresh selection before issuing an offer.',
    extra: [
      ['Share the business logic', 'Run this second example in the same folder. One public catalog row feeds two local responses. The private source key stays out of both.', `node --input-type=module <<'JS'
import { product } from '@kismet-tech/fatejs'
const row = product({
  source: 'test-shop', merchant: 'kiln', id: 'internal-1',
  revision: '1', type: 'merchandise', selection: { color: 'blue' },
  available: true, amountMinor: 2400, currency: 'USD',
  observedAt: 0, expiresAt: 20
})
function read(now) {
  if (!row.available || now < row.observedAt || now >= row.expiresAt) return null
  return { name: 'Blue mug', cents: row.amountMinor, currency: row.currency }
}
const web = now => read(now)?.name ?? 'Unavailable'
const agent = now => JSON.stringify(read(now))
console.log(web(1), agent(1))
if (web(20) !== 'Unavailable' || agent(20) !== 'null') throw Error('stale')
JS`],
      ['Choose a channel separately', 'MCP, ACP, UCP and Poppy handle access or messages. Put the same commerce program behind each endpoint. Supply the channel adapter and obtain any necessary permission. Alpha.3 ships no protocol adapters. This example uses two local functions and a synthetic public product.']
    ]
  },
  {
    slug: 'price-a-stay', heading: 'Offers', title: 'Quote a member rate for the same stay',
    intro: 'Hold the dates, party and home constant. Change only the verified guest facts.',
    command: commands.replace('7 --explain', '1 --explain') + '\nnode rental.mjs 6 --explain',
    outcome: 'The stranger gets a $1,188 quote. The test club verifies membership for the second guest, so the program applies a $90 credit and quotes $1,098.',
    extra: [
      ['Audit the total', 'Three nights at $300 plus $120 cleaning, $60 for a dog and $108 tax. The synthetic credit applies after tax. A self-reported membership gives no credit. Only the program calculates money.'],
      ['Change availability', 'Run seed 2 for a stranger and seed 7 for a member. Another channel took Saturday. The first request is unavailable. For the second, the business agent proposes Cedar. The program checks capacity, pets, each night and the $120 coverage limit.', 'node rental.mjs 2 --explain\nnode rental.mjs 7 --explain']
    ]
  },
  {
    slug: 'check-a-replacement', heading: 'Authority', title: 'Require approval before changing a booking',
    intro: 'A different home at the same price needs a new decision. Test the gap between an agent’s proposal and a commitment.',
    command: commands.replace('--explain', '--pending') + '\nnode rental.mjs 7 --bad capacity --explain\nnode rental.mjs 7 --explain',
    outcome: 'The first run returns approval_required without a commitment. The second rejects a six-person home. In the third the simulated guest approves Cedar and a retry returns the same commitment.',
    extra: [
      ['Reject a bad proposal', 'Try --bad pets, --bad foreign, --bad discount or --bad price. The program checks each proposal before quoting. The hook cannot set the total, grant approval or sell another business’s home.'],
      ['Check the boundary', 'Bring a business agent that returns JSON. A real deployment needs trusted inventory, verified facts, scoped grants, payment handling and durable retry protection. In-memory identity lasts for one simulation.']
    ]
  },
  {
    slug: 'vacation-rental', title: 'Add booking to a vacation rental site',
    intro: 'Eight guests and a dog want Pine from Friday to Monday, April 9–12, 2027. Saturday sells while the guest decides. Can the business still offer a stay?',
    command: commands, outcome: 'The verified member approved Pine at $1,098. The business agent finds Cedar for the same dates. The program allows the host to cover $40 per night before tax. Even at $1,098 the replacement requires new approval.',
    extra: [
      ['Test the rules', 'Across 100 synthetic cases, check for zero double bookings and zero stale quotes honored. The separate stress run intentionally changes rates, fees, availability, expiry and consent. It tests a serialized calendar and in-memory retries. These counts do not predict booking rates.', 'node rental.mjs --sweep 100\nnode rental.mjs --stress 3\nnode rental.mjs 7 --bad pets --explain'],
      ['Try the Next.js starter', 'Download the standalone project. In a fresh directory run the checks, then open the loopback server. The build also runs the checks before compilation.', `curl -fsSLO https://fatejs.org/vacation-rental.tgz
mkdir rental && cd rental
tar -xzf ../vacation-rental.tgz
npm ci
npm run check
npm run dev`],
      ['Read the wire reply', 'In a second terminal, compare the proposal awaiting approval with the completed fixture. The route returns exactly the reply field. Each GET selects a synthetic scenario and has no external effect.', `curl 'http://127.0.0.1:3000/api/stay?seed=7&pending=1'
curl 'http://127.0.0.1:3000/api/stay?seed=7'`],
      ['Plug in a business agent', 'In the starter edit examples/rental/program.mjs, or pass a trusted local module that exports an async default function. It receives business, guest, request, seed and bounds. Return a JSON proposal. Record synthetic responses once and replay without calling the model. Save this example as agent.mjs.', `export default async function agent({ guest, business, bounds }) {
  if (business.find(h => h.unit === 'pine').free) return { move: 'original' }
  if (!guest.member || !guest.stays) return { move: 'decline' }
  return { move: 'replace', unit: 'cedar', coverMinor: bounds.maxCoverMinor }
}`],
      ['Replay the same inputs', 'Use a fresh recording path. The program checks replayed proposals again. Other moves are ask, shift, split and upgrade. Try changing a rule and keep the old expectation to see the check fail.', `npm run simulate -- --sweep 100 --agent ./agent.mjs --record test.tape.json
npm run simulate -- --sweep 100 --replay test.tape.json`],
      ['Connect real inventory separately', 'In the starter, examples/rental/pms.mjs maps a synthetic calendar to a priced stay. Bind each unit to a trusted business and recheck every selected night. Pine and Cedar share one host. A replacement across managers needs inventory and commercial agreements in a network such as Kismet’s. The framework supplies neither.']
    ]
  }
]
