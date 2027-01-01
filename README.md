# Fate.js

Test what a buyer’s agent can still do when a seller changes an offer. Fate.js is a local TypeScript simulator for Node.js 22+ with no runtime dependencies.

## Try a vacation rental

A guest approves Friday through Monday. Before checkout, another channel books Saturday. Should the agent book the remaining nights? **No.** The approved stay is gone. If only the confirmation was lost, a retry should return the same commitment.

[Run the interactive demo](https://fatejs.org/vacation-rental) · [Use the Next.js template](https://github.com/kismet-tech/fatejs-rental-starter/generate) · [Deploy the demo on Vercel](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fkismet-tech%2Ffatejs-rental-starter)

### Copy this task into your coding agent

```text
Use a fresh copy of https://github.com/kismet-tech/fatejs-rental-starter
with Node 22+. Run npm ci and npm run check. Compare npm run simulate -- 7
with npm run simulate -- 3. Show why the missing night stops checkout and
why retrying a lost response records one commitment. Add a test for a
changed price after approval, then run npm run build. Use synthetic data
only. No credentials, provider calls, deployments or real bookings.
```

## Try a ticket purchase

A fan approves B12 and B13 for $180. The seller substitutes B12 and F9 for $150. The fan wants to sit together. A lower price gives the agent no permission to switch seats.

In an empty directory with Node 22 or newer, run

```sh
npm init -y
npm install --save-exact @kismet-tech/fatejs@0.1.0-alpha.4
node node_modules/@kismet-tech/fatejs/examples/try.mjs
```

Expect one TEST result.

```json
{
  "mode": "TEST",
  "beforeApproval": "unauthorized",
  "originalOffer": "changed",
  "oldApproval": "unauthorized",
  "splitMinor": 15000,
  "seats": [
    "C12",
    "C13"
  ],
  "totalMinor": 18000,
  "sameCommitment": true,
  "commitmentId": "show/offer/3/commit"
}
```

## Use it in your application

Import `simulate` from `@kismet-tech/fatejs`. Supply current catalog data, a policy, buyer context and the approval for a specific offer. Call `quote()` to capture the selection and terms. Call `commit()` with the approved offer ID. If the selection changes, request a fresh quote and approval. Use `fulfill()` to record evidence provided by the application.

Run the other examples from the same directory.

```sh
node node_modules/@kismet-tech/fatejs/examples/retry-commit.mjs
node node_modules/@kismet-tech/fatejs/examples/connect-catalog.mjs
```

Retries reuse a commitment inside one simulator instance. A live provider must handle authorization, inventory, duplicate prevention across processes, payment and delivery.

## Read a merchant’s public catalog

A merchant chooses what to publish. The strict [draft-1 manifest](https://fatejs.org/schemas/manifest/draft-1.json) points to a [public catalog](https://fatejs.org/profiles/catalog/1). A separate HTTP Link can advertise [reservation operations](https://fatejs.org/rel/operations). This example uses decoded responses from a fictional merchant and runs offline.

```js
import { operationsRelation, readCatalog, readOperations } from '@kismet-tech/fatejs/discovery'

const origin = 'https://inn.example'
const manifest = { version: 'draft-1', capabilities: { catalog: '/catalog.jsonld' } }
const catalog = { '@context': 'https://schema.org', '@type': 'Product', identifier: 'cap' }
const link = { href: origin + '/.well-known/fate-operations.json',
  rel: operationsRelation, type: 'application/json' }
const declaration = { version: 'operations/1', merchant: 'inn',
  operations: { 'reservation.read': { status: 'unknown' } } }

console.log(readCatalog(origin, manifest, catalog)[0].id) // https://inn.example/#product/cap
console.log(readOperations(origin, link, declaration).operations['reservation.read'].status) // unknown
```

For a live merchant, GET `/.well-known/fate.json` on its verified HTTPS origin. Require the exact manifest shape above before fetching `/catalog.jsonld`. Parse the HTTP Link values on the manifest. The operations relation identifies the link. Fetch the target inside angle brackets only when it resolves to the exact same-origin path shown above. Reject redirects, conflicting links and a merchant mismatch. The reader does no networking. A missing or unknown operation grants no access. Supported reads here are limited to TEST with login, authenticated agent and explicit consent. Execution is never available through this profile.

A host serving the companion can use `discoveryLinks()` for the manifest response. Keep the JSON body unchanged. The package includes `@kismet-tech/fatejs/schemas/manifest/draft-1.json`, `@kismet-tech/fatejs/schemas/catalog/1.json` and `@kismet-tech/fatejs/schemas/operations/1.json`. The reader also checks invariants such as unique catalog IDs.

Run the permission example from an installed project. The first read is denied. The second compares a move and a cancellation. Withdrawing consent during a read prevents disclosure.

```sh
node node_modules/@kismet-tech/fatejs/examples/delegation/preview.mjs
```

## Test a proposed replacement

```sh
node node_modules/@kismet-tech/fatejs/examples/vacation-rental.mjs 7 --explain
node node_modules/@kismet-tech/fatejs/examples/vacation-rental.mjs 7 --bad capacity
node node_modules/@kismet-tech/fatejs/examples/vacation-rental.mjs --sweep 100
```

Pine loses Saturday. The business agent proposes Cedar. The program checks capacity, pets, verified membership and the host’s coverage limit. The simulated guest approves the replacement before commitment. An undersized home is refused. The sweep checks stale quotes and duplicate bookings against a serialized test calendar.

Import `schedule`, `sweep` and `decisions` from `@kismet-tech/fatejs/simulation` to reuse the virtual clock, seeded runs and record/replay in another program. Use `--record run.json` and `--replay run.json` on separate runs of the same seed. Keep sensitive material out of recordings.

## Model a bookable product

Use `defineCatalog` from `@kismet-tech/fatejs/catalog/core` with `definePresentation` from `@kismet-tech/fatejs/catalog/presentation` to describe the fields a guest must choose. See the [rental and spa example](https://github.com/kismet-tech/fatejs-core/tree/main/examples/catalog/pages). Its application snapshot is distinct from the public JSON-LD catalog. Selecting dates or a slot grants no availability guarantee.

A cabin is a `BookableProduct`. The dates, party and pets are a selection. A supplier quotes that exact selection for a limited time. The same pattern works for a seat at a performance or a visit with a therapist. Use the existing `product()` path for merchandise.

```js
import { bookableProduct, pricedBooking } from '@kismet-tech/fatejs'

const cabin = bookableProduct({ source: 'calendar', merchant: 'host', id: 'pine',
  type: 'vacation_rental', typeVersion: '1.0.0', scope: { collectionId: 'north' } })

// A synthetic Pack for one weekend. Real adapters validate all supported choices.
const weekend = { type: 'vacation_rental', typeVersion: '1.0.0',
  accepts: s => Object.keys(s).length === 3 && s.checkIn === '2027-04-09' &&
    s.checkOut === '2027-04-12' && [1, 2].includes(s.guests) }

const item = pricedBooking(weekend, { product: cabin, status: 'available',
  selection: { checkIn: '2027-04-09', checkOut: '2027-04-12', guests: 2 },
  quote: { id: 'q1', version: '1', revision: 'terms-a', totalMinor: 72000,
    currency: 'USD', observedAt: 100, expiresAt: 200 } })
console.log(item.amountMinor) // 72000
```

Return a fresh observation from your simulator source. Run `pricedBooking` on every read. The Pack checks the selection for its exact type and version. Unknown availability, sold-out inventory and missing quotes stop the exchange. The simulator checks time in Unix milliseconds. A different scope, selection, quote ID, version or terms revision requires fresh approval even at the same price.

The source must verify the item and selection against the quote. Keep stable identity qualifiers in `scope`, use the full total, and bind payment schedules, cancellation and other material terms to `revision`. Use opaque, safe references. Keep credentials and private provider data out of snapshots. The application retains responsibility for access, reservations and payments.

## Developer guides

- [Handle a changed offer](https://fatejs.org/changed-offers)
- [Retry without duplicates](https://fatejs.org/retry-commit)
- [Connect an existing catalog](https://fatejs.org/connect-catalog)

[Contact the team](https://fatejs.org/contact) · [Agent messages](https://fatejs.org/messages.md)

## From source

Use Node 22+ and npm. Run `npm ci`, `npm run build`, `npm test` and `npm run examples`. All examples use synthetic data.

[MIT license](https://github.com/kismet-tech/fatejs-core/blob/main/LICENSE) · [Source](https://github.com/kismet-tech/fatejs-core)
