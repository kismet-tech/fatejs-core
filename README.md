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

## Developer guides

- [Handle a changed offer](https://fatejs.org/changed-offers.html)
- [Retry without duplicates](https://fatejs.org/retry-commit.html)
- [Connect an existing catalog](https://fatejs.org/connect-catalog.html)

[Contact the team](https://fatejs.org/contact.html) · [Agent messages](https://fatejs.org/messages.md)

## From source

Use Node 22+ and npm. Run `npm ci`, `npm run build`, `npm test` and `npm run examples`. All examples use synthetic data.

[MIT license](https://github.com/kismet-tech/fatejs-core/blob/main/LICENSE) · [Source](https://github.com/kismet-tech/fatejs-core)
