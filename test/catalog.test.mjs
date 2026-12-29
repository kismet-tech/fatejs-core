import { test } from 'node:test'
import assert from 'node:assert/strict'
import schema from '@kismet-tech/fatejs/catalog/schema.json' with { type: 'json' }
import { CatalogError, defineCatalog } from '@kismet-tech/fatejs/catalog/core'

const definitions = [
  { kind: 'product', productType: 'membership', version: 1 },
  { kind: 'bookableProduct', productType: 'appointment', version: 2 }
]
const { selectCatalog, defineDestination } = defineCatalog(definitions)

const id = n => 'aaaaaaaa-0000-4000-8000-' + String(n).padStart(12, '0')
const appointment = { kind: 'bookableProduct', productType: 'appointment' }
function fixture() {
  const selection = { collectionId: id(1), lineId: id(2), now: '2027-01-01T12:00:00.000Z' }
  const catalog = {
    version: 'catalog/1', collectionId: id(1), observedAt: selection.now, sellerName: 'Studio',
    items: [
      { ...appointment, id: id(4), name: 'Massage', slug: 'massage' },
      { kind: 'product', productType: 'membership', id: id(5), name: 'Pass', slug: 'pass' },
      { ...appointment, id: id(6), name: 'Facial', slug: 'facial' },
      { ...appointment, id: id(7), name: 'Consultation', slug: 'consultation' }
    ],
    lines: [{ id: id(2), itemIds: [id(6), id(5), id(4)] }, { id: id(3), itemIds: [id(4), id(7)] }]
  }
  return { catalog, selection }
}

// Test codec only. No destination-specific rules in selection or projection dispatch.
const options = {
  destination: 'directory', filename: 'directory.json', mediaType: 'application/json',
  project: entry => entry.kind === 'product' ? { reason: 'unsupported' } : { row: { name: entry.name } },
  serialize: rows => JSON.stringify(rows)
}

test('source order wins, Lines may overlap, returned entries are detached', () => {
  const { catalog, selection } = fixture()
  const selected = selectCatalog(catalog, selection)
  assert.deepEqual(selected.map(x => x.id), [id(4), id(5), id(6)])
  selected[0].name = 'edited'
  assert.deepEqual(selectCatalog(catalog, { ...selection, lineId: id(3) }).map(x => x.name), ['Massage', 'Consultation'])
  assert.deepEqual({ catalog, selection }, fixture())
})

test('every selected subject is accounted for once, with no implicit collection fallback', () => {
  const { catalog, selection } = fixture()
  const generate = defineDestination(options)
  const result = generate(catalog, selection)
  assert.deepEqual(result, {
    destination: 'directory', filename: 'directory.json', mediaType: 'application/json',
    body: '[{"name":"Massage"},{"name":"Facial"}]', included: [id(4), id(6)],
    excluded: [{ id: id(5), reason: 'unsupported' }]
  })
  assert.deepEqual(generate(catalog, selection), result)
  catalog.lines[0].itemIds = []
  assert.deepEqual(generate(catalog, selection), { ...result, body: '[]', included: [], excluded: [] })
})

test('reject broken scope, identity and snapshot before any destination call', () => {
  let calls = 0
  const generate = defineDestination({
    ...options, project() { calls++; return { row: {} } }, serialize() { calls++; return '' }
  })
  for (const edit of [
    (_, s) => s.collectionId = id(8), (_, s) => s.lineId = id(8),
    (_, s) => s.lineId = s.lineId.toUpperCase(), (_, s) => s.now = '2027-02-30T00:00:00Z',
    c => c.observedAt = '2027-01-01T12:00:00.001Z', c => c.version = 'catalog/2',
    c => delete c.sellerName, c => delete c.lines, c => delete c.items, c => c.nextCursor = 'more',
    c => c.items[0].kind = 'product', c => c.items[3].id = 'bad',
    c => c.items[3].id = id(5), c => delete c.items[3].name, c => delete c.items[1],
    c => c.lines[1].nextCursor = 'more', c => c.lines[1].id = id(2), c => c.lines[0].id = 'bad',
    c => c.lines[1].itemIds.push(id(4)), c => c.lines[1].itemIds.push(id(9)),
    c => c.lines[0].itemIds.push(id(6)), c => delete c.lines[0].itemIds
  ]) {
    const { catalog, selection } = fixture()
    edit(catalog, selection)
    assert.throws(() => selectCatalog(catalog, selection), TypeError, String(edit))
    assert.throws(() => generate(catalog, selection), TypeError, String(edit))
  }
  assert.equal(calls, 0)
})

test('callbacks share one read-only snapshot and cannot mutate the source', () => {
  const { catalog, selection } = fixture()
  let source, request
  defineDestination({
    ...options,
    project(entry, c, s) {
      source = c
      request = s
      assert.ok(c.items.includes(entry))
      assert.throws(() => { entry.name = 'changed' }, TypeError)
      assert.throws(() => c.lines[0].itemIds.pop(), TypeError)
      assert.throws(() => { s.lineId = id(3) }, TypeError)
      return options.project(entry)
    },
    serialize(rows, c, s) {
      assert.equal(source, c)
      assert.equal(request, s)
      return options.serialize(rows)
    }
  })(catalog, selection)
  assert.deepEqual({ catalog, selection }, fixture())
  assert.equal(Object.isFrozen(catalog.items[0]), false)
})

test('invalid or asynchronous callback results cannot produce partial artifacts', () => {
  const { catalog, selection } = fixture()
  for (const result of [null, {}, { row: null }, { reason: ' ' }, { row: {}, reason: 'both' }, Promise.resolve({ row: {} })]) {
    assert.throws(() => defineDestination({ ...options, project: () => result })(catalog, selection), TypeError)
  }
  assert.throws(() => defineDestination({ ...options, serialize: async () => '' })(catalog, selection), TypeError)
  assert.throws(() => defineDestination({ ...options, filename: '../unsafe' }), TypeError)
})

test('a new pack and a new destination work with both product kinds in one Line', () => {
  const { catalog, selection } = fixture()
  catalog.items[0].productType = 'class'
  assert.throws(() => selectCatalog(catalog, selection), /invalid_catalog_identity/)
  const extended = defineCatalog([...definitions, { kind: 'bookableProduct', productType: 'class', version: 1 }])
  const render = extended.defineDestination({
    ...options, destination: 'print',
    project: ({ kind, productType }) => ({ row: { kind, productType } })
  })
  const result = render(catalog, selection)
  assert.equal(result.destination, 'print')
  assert.deepEqual(JSON.parse(result.body), [
    { kind: 'bookableProduct', productType: 'class' },
    { kind: 'product', productType: 'membership' },
    { kind: 'bookableProduct', productType: 'appointment' }
  ])
  assert.deepEqual(result.excluded, [])
  assert.deepEqual(render(catalog, selection), result)
})

test('definitions require one positive version per product type', () => {
  assert.throws(() => defineCatalog([...definitions, definitions[0]]), /duplicate_product_definition/)
  for (const version of [0, 1.5, undefined]) {
    assert.throws(() => defineCatalog([{ ...definitions[0], version }]), /invalid_product_definition/)
  }
  assert.throws(() => defineDestination({ ...options, destination: '' }), /invalid_destination/)
})

test('core sources and declarations stay independent of packs and providers', async () => {
  const { readFile } = await import('node:fs/promises')
  for (const file of ['catalog.mjs', 'catalog.d.mts', 'line.mjs', 'destination.mjs', 'validation.mjs']) {
    const source = await readFile(new URL('../catalog/' + file, import.meta.url), 'utf8')
    assert.doesNotMatch(source, /vacation[_-]?rental|bedrooms|nightly|merchandise|\bchannel\b|kismet|\bmeta\b|google|chatgpt/i, file)
  }
})

test('the pack can inspect its registered version independently of the caller', () => {
  const input = structuredClone(definitions)
  const catalog = defineCatalog(input)
  input[1].version = 3
  const registered = catalog.definitionFor('appointment')
  assert.deepEqual(registered, definitions[1])
  assert.throws(() => { registered.version = 4 }, TypeError)
  assert.equal(catalog.definitionFor('unknown'), undefined)
})

test('validation exposes repair locations without exposing input values', () => {
  function rejects(run, code, path) {
    assert.throws(run, error => {
      assert.ok(error instanceof TypeError && error instanceof CatalogError)
      assert.equal(error.message, code)
      assert.deepEqual(JSON.parse(JSON.stringify(error)), { code, path })
      return true
    })
  }
  rejects(() => defineCatalog([null]), 'invalid_product_definition', '/definitions/0')
  rejects(() => defineCatalog([...definitions, definitions[0]]), 'duplicate_product_definition', '/definitions/2/productType')
  const { catalog, selection } = fixture()
  rejects(() => selectCatalog(catalog, { ...selection, now: 'bad' }), 'invalid_catalog_time', '/selection/now')
  rejects(() => selectCatalog(catalog, { ...selection, lineId: id(9) }), 'unknown_catalog_line', '/selection/lineId')
  rejects(() => defineDestination(null), 'invalid_destination', '/destination')
  const render = defineDestination({ ...options, project: () => ({}) })
  rejects(() => render(catalog, selection), 'invalid_projection', '/destination/project')
  catalog.lines[1].itemIds[1] = 'private input'
  rejects(() => selectCatalog(catalog, selection), 'invalid_catalog_membership', '/source/lines/1/itemIds/1')
  catalog.items[2].kind = 'product'
  rejects(() => selectCatalog(catalog, selection), 'invalid_catalog_identity', '/source/items/2/kind')
})

test('schema export covers the catalog, registry and selection', () => {
  const { catalog, selection } = fixture()
  assert.deepEqual(new Set(schema.required), new Set(Object.keys(catalog)))
  assert.deepEqual(schema.$defs.selection.required, Object.keys(selection))
  assert.deepEqual(schema.$defs.definitions.items.required, Object.keys(definitions[0]))
  assert.ok(new RegExp(schema.$defs.id.pattern).test(selection.lineId))
  assert.ok(new RegExp(schema.$defs.instant.pattern).test(selection.now))
})
