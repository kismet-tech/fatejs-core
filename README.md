# Fate.js

Coding agents build commerce apps. Business agents set terms and operate the catalog. Personal agents act on a buyer’s instructions. Fate.js gives each pair a way to describe the same offer and check exactly what was approved.

Test what an AI agent may commit to when a seller changes an offer. This TypeScript simulator runs locally in Node.js 22+ with no runtime dependencies.

A fan approves B12 and B13 for $180. The seller substitutes B12 and F9 for $150. The fan wants to sit together. A lower price gives the agent no permission to switch seats.

## Try it

In an empty directory with Node 22 or newer, run

```sh
npm init -y
npm install --save-exact @kismet-tech/fatejs@0.1.0-alpha.3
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

## Model a bookable product

**Source preview.** Run the following example in this checkout after building it. The published alpha.3 package predates these exports.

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

For Kismet SDK adapters, check the product type, version and supported operation explicitly. The shared `bookable_product` resource label also appears on merchandise. A display Pack, an open calendar or a starting price alone cannot establish a booking quote. See the [Kismet adapter guide](https://fatejs.org/kismet-adapter.html) for the existing alpha.3 flow.

## Approve a checkout with extras

This source preview adds a retail item and one timed experience to a membership. Run
`npm run build` and `node examples/mixed-checkout.mjs`. The merchant changes a
walk from 9 AM to 3 PM at the same price. The first commitment fails. Only a
newly approved offer can proceed. Retrying returns the same TEST commitment.

Call `checkoutProduct({ quoteId, quoteVersion, addOnIds }, quote)` on every
simulator source read. Use a zero-discount policy when the quote already
includes all discounts. The quote carries the merchant, source, currency,
revision, observation window, total, optional deposit, base product and
`addOnOffers`. Supply the authoritative base amount after fees and taxes,
excluding extras. Each selected offer is one fixed unit with a complete
tax-inclusive amount. The sample has a $840 base, a $38 basket and a $90 walk.
The merchant quotes $968 total and $548 due today, including both extras.

- Join each selected offer ID to a current `item` using trusted merchant and
  collection scope. Use `product()` for an ordinary item and `pricedBooking()`
  with the registered Pack for a booking. Map any quoted `startsAt`, `endsAt`
  and `timeZone` into the Pack selection exactly.
- The adapter checks the opaque selection against the returned offers, permits
  one option per product and verifies line totals. The earliest expiry controls.
  Selection and terms changes require new approval. Set `revision` to cover
  fulfillment, taxes, payment schedule and cancellation terms.
- For Kismet, register each TEST type and version in the product type registry
  with its supported operations, Pack and adapter. Use `retail_item` and
  `scheduled_experience` as synthetic examples here. Explicitly enable and
  publish inventory for the intended TEST collection. Never grant checkout
  based on a catalog label, listing, or read-only merchandise permission.
- The trusted runtime must independently enforce buyer approval, grants,
  availability, reservation or stock holds, payment routing and durable
  idempotency. Report completion only from the authoritative receipt.
  This example uses synthetic facts and makes no reservations or charges.

## Developer guides

- [Handle a changed offer](https://fatejs.org/changed-offers.html)
- [Retry without duplicates](https://fatejs.org/retry-commit.html)
- [Connect an existing catalog](https://fatejs.org/connect-catalog.html)

[Contact the team](https://fatejs.org/contact.html) · [Agent messages](https://fatejs.org/messages.md)

## From source

Use Node 22+ and npm. Run `npm ci`, `npm run build`, `npm test` and `npm run examples`. All examples use synthetic data.

[MIT license](https://github.com/kismet-tech/fatejs-core/blob/main/LICENSE) · [Source](https://github.com/kismet-tech/fatejs-core)
