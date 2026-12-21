# Add booking to a vacation rental site

Run this Next.js starter with Node 22+ in its own directory. No account or keys.

```sh
npm ci
npm run check
npm run simulate -- 7 --explain
npm run dev
```

Open http://127.0.0.1:3000. Run the member case twice. Pause for approval to see the new offer, then let the simulated guest approve. Each request is a separate TEST run. Read the response a personal agent gets.

```sh
curl 'http://127.0.0.1:3000/api/stay?seed=7&pending=1'
curl 'http://127.0.0.1:3000/api/stay?seed=7'
```

Expect `approval_required` followed by `committed` in the second fixture. Changing the query selects test data and grants no real authority. Seed 2 refuses an unavailable stay. Seed 1 uses the public rate. Seed 6 applies a verified member credit.

Edit the business rules or replace `defaultAgent` in `examples/rental/program.mjs`. Only the program prices and validates the proposal. Try lowering the coverage limit to $100. The expected total should fail in `npm run check` and block `npm run build`. Review the rule and test expectations together. Replay the original calendar stress cases with `npm run simulate -- --stress 3`.

For a synthetic calendar replace `snapshot` in `examples/rental/pms.mjs`. Bind each unit to its verified host. Preserve full nightly inventory, revisions, expiry and integer cents. Test closed and missing dates. The three-night minimum applies to the complete continuous itinerary. No live source, holds, payments, or cross-process retry guarantee.

The public dependency is @kismet-tech/fatejs@0.1.0-alpha.3. This starter includes the candidate harness in examples/simulation.mjs. Bring a business agent or use the local example. Kismet is an optional managed runtime.
