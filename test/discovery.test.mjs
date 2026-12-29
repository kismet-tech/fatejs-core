import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canonicalId, catalogProfile, discoveryLinks, operationsRelation,
  readCatalog, readOperations } from '@kismet-tech/fatejs/discovery'
import { fixture, json, link, origin } from '../examples/delegation/fixture.mjs'
import { compareStay } from '../examples/delegation/compare.mjs'

const manifest = json('fate.json')
const service = json('catalog.jsonld')
const graph = (...nodes) => ({ '@context': 'https://schema.org', '@graph': nodes })
const valid = () => fixture('a', 's1')
const compare = ({ product, companion, session, stay }, read = () => stay) =>
  compareStay(product, companion, () => session, read)
const denyRead = () => assert.fail('read without permission')
const denied = { outcome: 'denied' }
const unknown = { outcome: 'unknown' }
const expected = { outcome: 'compared', currency: 'USD', moveMinor: 3000, cancelMinor: 9000, cheaper: 'move' }

test('strict draft-1 stays unchanged, with optional typed links outside the body', () => {
  assert.deepEqual(manifest, { version: 'draft-1', capabilities: { catalog: '/catalog.jsonld' } })
  assert.equal(catalogProfile, 'https://fatejs.org/profiles/catalog/1')
  assert.equal(operationsRelation, 'https://fatejs.org/rel/operations')
  assert.equal(discoveryLinks(),
    '</catalog.jsonld>; rel="describedby"; type="application/ld+json"; profile="' + catalogProfile +
    '", </.well-known/fate-operations.json>; rel="' + operationsRelation + '"; type="application/json", ' +
    '<https://fatejs.org/rel/operations>; rel="service-doc"; type="text/html", ' +
    '<https://fatejs.org/schemas/manifest/draft-1.json>; rel="describedby"; type="application/schema+json"')
  const [single] = readCatalog(origin, manifest, service)
  const entries = readCatalog(origin, manifest, graph({ ...service, identifier: 'oak' }, service))
  assert.deepEqual(entries[1], single)
  const inherited = { ...service }
  delete inherited['@context']
  assert.deepEqual(readCatalog(origin, manifest, graph(inherited)), [single])
  assert.equal(single.id, origin + '/#product/pine')
  assert.equal(single.provider, origin + '/#organization/pine-house')
  assert.notEqual(single.id, canonicalId(origin, 'line', 'pine'))
  assert.notEqual(single.id, canonicalId('https://other.example', 'product', 'pine'))
  assert.equal(valid().companion.merchant, single.provider)
  assert.deepEqual(compareStay(single, null, denyRead, denyRead), unknown)
})

test('malformed catalogs and unexpected fields cannot extend the discovery profile', () => {
  for (const bad of [null, { ...manifest, operations: {} }, { ...manifest, version: 'draft-2' },
    { ...manifest, capabilities: { ...manifest.capabilities, login: true } },
    { ...manifest, capabilities: { catalog: '//other.example/catalog.jsonld' } }]) {
    assert.throws(() => readCatalog(origin, bad, service), TypeError)
  }
  for (const bad of [graph(), graph(service, service), { ...service, grant: 'v1' },
    { ...service, identifier: '../foo' }, { ...service, '@context': 'https://other.example' },
    { ...service, provider: { ...service.provider, guest: 'g1' } }]) {
    assert.throws(() => readCatalog(origin, manifest, bad), TypeError)
  }
  for (const bad of ['http://pine.example', origin + '/x', 'https://a@pine.example', 'https://127.0.0.1']) {
    assert.throws(() => readCatalog(bad, manifest, service), TypeError)
  }
})

test('only the linked same-origin TEST companion can advertise scoped reads', () => {
  const doc = json('fate-operations.json')
  for (const patch of [{ rel: 'other' }, { type: 'text/html' },
    { href: 'https://other.example/.well-known/fate-operations.json' }, { href: link.href + '?x' }]) {
    assert.throws(() => readOperations(origin, { ...link, ...patch }, doc), TypeError)
  }
  for (const patch of [{ version: 'operations/2' }, { grant: {} }, { operations: { network: true } }]) {
    assert.throws(() => readOperations(origin, link, { ...doc, ...patch }), TypeError)
  }
  const read = doc.operations['reservation.read']
  for (const patch of [{ effect: 'write' }, { guestLogin: 'optional' }, { agentConsent: false },
    { agentAuthentication: null }, { scopes: ['reservations:read', 'write'] }, { environment: 'LIVE' },
    { policy: '/policies/../private' }, { interface: '//other.example' }, { confirmation: 'required' },
    { credential: 'unexpected' }, { protocol: 'reservation/2' }, { status: 'unknown' }]) {
    const operations = { 'reservation.read': { ...read, ...patch } }
    assert.throws(() => readOperations(origin, link, { ...doc, operations }), TypeError)
  }
  for (const name of ['modification.execute', 'cancellation.execute']) {
    assert.equal(valid().companion.operations[name].status, 'unsupported')
    assert.throws(() => readOperations(origin, link, { ...doc, operations: { [name]: read } }), TypeError)
  }
})

test('missing, unknown and unsupported operations never imply support or trigger a read', () => {
  for (const name of ['reservation.read', 'modification.preview', 'cancellation.preview']) {
    for (const status of [null, 'unsupported', 'unknown']) {
      const doc = json('fate-operations.json')
      if (status) doc.operations[name] = { status }
      else delete doc.operations[name]
      const companion = readOperations(origin, link, doc)
      assert.deepEqual(compare({ ...valid(), companion }, denyRead), unknown)
    }
  }
  const other = readOperations(origin, link, { ...json('fate-operations.json'), merchant: 'other' })
  assert.deepEqual(compare({ ...valid(), companion: other }, denyRead), unknown)
})

test('either linked login can compare binding terms. No sign-in creates consent', () => {
  for (const sample of [valid(), fixture('b', 's2')]) {
    const original = structuredClone(sample)
    assert.deepEqual(compare(sample), expected)
    assert.deepEqual(sample, original)
    for (const change of [{ guestAuthenticated: false }, { agentAuthenticated: false }, { grant: null },
      { actor: 'a2' }, { guest: 'g2' }, { merchant: 'other' }, { resource: 'r2' },
      { purpose: 'marketing' }, { revision: 'v2' }, { now: 200 }]) {
      assert.deepEqual(compare({ ...sample, session: { ...sample.session, ...change } }, denyRead), denied)
    }
    for (const action of ['modification.execute', 'cancellation.execute', 'book', 'pay']) {
      const session = { ...sample.session, action, grant: { ...sample.session.grant, action } }
      assert.deepEqual(compare({ ...sample, session }, denyRead), denied)
    }
  }
  assert.deepEqual(compare(fixture('b', 's1'), denyRead), denied)
})

test('withdrawal, expiry or immediate regrant during the read withholds all costs', () => {
  for (const change of [{ grant: null }, { guestAuthenticated: false }, { agentAuthenticated: false },
    { now: 99 }, { now: 200 }, { revision: 'v3', grant: { ...valid().session.grant, revision: 'v3' } }]) {
    const sample = valid()
    let calls = 0
    const result = compareStay(sample.product, sample.companion, () => {
      calls++
      return sample.session
    }, resource => {
      assert.equal(resource, 'r1')
      Object.assign(sample.session, change)
      return sample.stay
    })
    assert.equal(calls, 2)
    assert.deepEqual(result, denied)
    if (change.revision === 'v3') assert.deepEqual(compare(sample), expected)
  }
})

test('binding terms supersede defaults and incomplete or stale terms stay unknown', () => {
  const sample = valid()
  const { stay } = sample
  const defaults = { moveMinor: 200, cancelMinor: 100 }
  const withTerms = patch => compare(sample, () => ({ ...stay, defaults, terms: { ...stay.terms, ...patch } }))
  assert.deepEqual(withTerms({}), expected)
  assert.equal(withTerms({ cancelMinor: 3000 }).cheaper, 'equal')
  assert.equal(withTerms({ cancelMinor: 0 }).cheaper, 'cancel')
  for (const patch of [{ moveMinor: undefined }, { cancelMinor: null }, { moveMinor: -1 },
    { currency: 'CAD' }, { expiresAt: 100 }]) {
    assert.deepEqual(withTerms(patch), unknown)
  }
  for (const key of ['guest', 'merchant', 'resource', 'product']) {
    assert.deepEqual(compare(sample, () => ({ ...stay, [key]: 'other' })), denied)
  }
  assert.deepEqual(compare(sample, () => null), { outcome: 'unavailable' })
})
