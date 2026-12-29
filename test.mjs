import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import './test/bookable-product.mjs'
const expected = {
  "try.mjs": {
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
  },
  "retry-commit.mjs": {
    "mode": "TEST",
    "sameCommitment": true,
    "expiredApproval": "unauthorized"
  },
  "connect-catalog.mjs": {
    "mode": "TEST",
    "totalMinor": 2400,
    "soldOut": "unavailable"
  }
}

for (const [file, value] of Object.entries(expected)) {
  test(file, () => assert.deepEqual(JSON.parse(execFileSync(process.execPath, ['examples/' + file])), value))
}

test('bookable product types from the package root', () => {
  execFileSync(process.execPath, ['node_modules/typescript/bin/tsc', '--noEmit', '--strict',
    '--target', 'ES2022', '--module', 'NodeNext', 'test/bookable-product.types.ts'])
})
