# Fate.js

Build the TypeScript logic behind a commerce endpoint. Test what happens when a guest approves a stay, another channel takes Saturday and a business agent suggests a different home at the same price.

A coding agent writes the rules and integrations at build time. At run time a business agent proposes a response and a personal agent acts with the guest’s permission. The program decides whether the proposal can become an offer, then checks approval again before committing.

## Try the published package

Use Node 22+ in an empty folder. The unscoped `fatejs` package is unrelated.

```sh
npm init -y
npm install --save-exact @kismet-tech/fatejs@0.1.0-alpha.3
node node_modules/@kismet-tech/fatejs/examples/try.mjs
```

Expect `originalOffer: "changed"`, `oldApproval: "unauthorized"` and `sameCommitment: true`. A cheaper pair of split seats cannot use the approval for adjacent seats. The guest approves a new pair. A retry reuses the commitment in the same simulator.

## Run the rental candidate from this checkout

The registry’s alpha.3 lacks the rental and `/simulation` tools. Use this source revision for the commands below. No account, model or production credentials required.

```sh
npm ci
npm run build
node examples/vacation-rental.mjs 7 --explain
node examples/vacation-rental.mjs 7 --pending
node examples/vacation-rental.mjs 7 --bad capacity
npm run check
```

| Guest | No change | Another channel takes Saturday |
| --- | --- | --- |
| Stranger | Seed 1 · Pine at $1,188 | Seed 2 · Unavailable |
| Verified returning member | Seed 6 · Pine at $1,098 | Seed 7 · Cedar at $1,098 after fresh approval |

**What changed?** Pine lost Saturday. **Who decided?** The business agent proposed Cedar. The program checked the proposal. The simulated guest approved the replacement. **Which rule allowed it?** Verified membership permits a $90 credit and up to $120 in host coverage. Cedar fits eight guests and a dog, costs $40 more per night and belongs to the same host. Changing the home always requires fresh approval.

`--pending` stops before the new approval. `--bad capacity` proposes a six-person home and gets refused before a new offer exists. Run `--sweep 100` for grid counts, invalid proposals and the separate stress checks. A stale quote or a second accepted booking for a sold night fails the build. These are deterministic TEST fixtures using a serialized calendar, with no guarantee across processes.

## Install the candidate in an empty test project

From this built checkout, install the local archive by path. The candidate retains the registry version until a release is selected.

```sh
consumer=$(mktemp -d)
archive=$(npm pack --silent --pack-destination "$consumer")
cd "$consumer"
npm init -y
npm install --offline --ignore-scripts "./$archive"
node node_modules/@kismet-tech/fatejs/examples/vacation-rental.mjs 7 --explain
```

## Use the tools in another program

The root exports stay the same. Use `product` to normalize a priced selection. Supply a source, policy, buyer context and current approval to `simulate`. Call `quote`, `commit` and `fulfill`. See [catalog mapping](examples/connect-catalog.mjs) and [safe retry](examples/retry-commit.mjs).

The candidate adds an optional, dependency-free [simulation module](src/simulation.ts). Sample a repeatable schedule, advance a virtual clock, and fail on the first broken invariant. Run in this built checkout or an installation of its local archive.

```js
import { schedule, sweep } from '@kismet-tech/fatejs/simulation'

const results = await sweep(100, { revoked: 0 }, (seed, totals) => {
  const clock = schedule(seed, 1000)
  let allowed = true
  const revoke = clock.draw(10)
  for (const { event } of clock.timeline([
    { ms: revoke, event: 'revoke' }, { ms: 5, event: 'purchase' }
  ])) {
    if (event === 'revoke') allowed = false
    if (event === 'purchase' && !allowed) totals.revoked++
  }
})
console.log(results)
```

Event times are offsets in milliseconds. Equal times preserve insertion order. `clock.now` is the absolute time. `sweep` accepts 1–10,000 sequential cases. Keep expected outcomes independent of the code they test. The [appointment and membership checks](test/simulation.test.mjs) use the same harness.

## Bring a business agent

[The example](examples/rental/program.mjs) takes `runStay(seed, { business, guest, agent })`. Use `scenario(seed)` for synthetic inputs. The agent receives a copy of current inventory, verified facts, request and bounds. It returns one JSON proposal. Supported moves are original, replace, shift, split, upgrade, ask and decline. The program checks ownership, nights, party, pets, rates and coverage. A split must form one continuous three-night itinerary. The program calculates all totals. A reply with an offer includes an ordered `parts` array for the personal agent.

Save this as `agent.mjs` in the checkout. A trusted local module can call a model with synthetic inputs. The hook runs in the Node process and is not sandboxed.

```js
export default async function agent({ guest, business }) {
  if (business.find(h => h.unit === 'pine').free) return { move: 'original' }
  if (!guest.member) return { move: 'decline' }
  return { move: 'replace', unit: 'cedar', coverMinor: 12000 }
}
```

```sh
node examples/vacation-rental.mjs --sweep 100 --agent ./agent.mjs --record run.tape.json
node examples/vacation-rental.mjs --sweep 100 --replay run.tape.json
```

Use a new file for each recording. `decisions(hook, replay?)` records sequential JSON inputs and replies. Replay checks the exact input sequence and runs proposals through the same rules again. Inspect `reply` for the wire result and `trace` for the explanation. The [Next.js starter](site/README.md) returns that reply at `/api/stay?seed=7`.

## Where the framework stops

Use the same program behind a website, MCP, ACP, UCP or Poppy integration. Supply the relevant protocol or channel adapter. None ships in the core package. Bring your own business agent. Kismet is an optional managed runtime. Cross-manager inventory and agreements belong to an external network.

Local simulation has no live inventory hold, identity verification, charge or delivery. Real providers must enforce these and durable retry protection. A fulfillment record represents evidence supplied by the application.

[Developer guides](https://fatejs.org/docs.html) · [Agent index](https://fatejs.org/llms.txt) · [Contact](https://fatejs.org/contact.html) · [License](LICENSE)
