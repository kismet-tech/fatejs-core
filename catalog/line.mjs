import { requireValid, text, record } from './validation.mjs'

// catalog/1. An explicit Line selects subjects, never permission to deliver.
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const identity = id => typeof id === 'string' && uuid.test(id)

// A page or partially loaded Line is not a complete snapshot.
function fields(value, keys) {
  return record(value) && Object.keys(value).length === keys.length &&
    keys.every(key => Object.hasOwn(value, key))
}

function instant(value, path) {
  requireValid(typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value),
    'invalid_catalog_time', path)
  const ms = Date.parse(value)
  requireValid(Number.isFinite(ms) && new Date(ms).toISOString() ===
    (value.includes('.') ? value : value.replace('Z', '.000Z')), 'invalid_catalog_time', path)
  return ms
}

export function selectLine(catalog, selection, productTypes) {
  const incomplete = 'incomplete_catalog_snapshot'
  const mismatch = 'catalog_scope_mismatch'
  requireValid(fields(catalog, ['version', 'collectionId', 'observedAt', 'sellerName', 'items', 'lines']),
    incomplete, '/source')
  requireValid(catalog.version === 'catalog/1', incomplete, '/source/version')
  requireValid(text(catalog.sellerName), incomplete, '/source/sellerName')
  requireValid(Array.isArray(catalog.items), incomplete, '/source/items')
  requireValid(Array.isArray(catalog.lines), incomplete, '/source/lines')
  requireValid(fields(selection, ['collectionId', 'lineId', 'now']), mismatch, '/selection')
  requireValid(identity(selection.lineId), mismatch, '/selection/lineId')
  requireValid(identity(catalog.collectionId), mismatch, '/source/collectionId')
  requireValid(selection.collectionId === catalog.collectionId, mismatch, '/selection/collectionId')
  const observed = instant(catalog.observedAt, '/source/observedAt')
  requireValid(observed <= instant(selection.now, '/selection/now'), 'future_catalog_snapshot', '/source/observedAt')

  // Validate every item, including those outside the selected Line.
  const ids = new Set()
  for (const [index, item] of catalog.items.entries()) {
    const path = `/source/items/${index}`
    const invalid = 'invalid_catalog_identity'
    requireValid(record(item), invalid, path)
    requireValid(identity(item.id) && !ids.has(item.id), invalid, path + '/id')
    requireValid(productTypes.has(item.productType), invalid, path + '/productType')
    requireValid(productTypes.get(item.productType).kind === item.kind, invalid, path + '/kind')
    requireValid(text(item.name), incomplete, path + '/name')
    requireValid(text(item.slug), incomplete, path + '/slug')
    ids.add(item.id)
  }

  const lines = new Set()
  let selected
  for (const [index, line] of catalog.lines.entries()) {
    const path = `/source/lines/${index}`
    requireValid(record(line) && identity(line.id) && !lines.has(line.id), 'invalid_catalog_line', path + '/id')
    lines.add(line.id)
    requireValid(fields(line, ['id', 'itemIds']), incomplete, path)
    requireValid(Array.isArray(line.itemIds), incomplete, path + '/itemIds')
    const members = new Set()
    for (const [position, id] of line.itemIds.entries()) {
      requireValid(ids.has(id) && !members.has(id), 'invalid_catalog_membership', `${path}/itemIds/${position}`)
      members.add(id)
    }
    if (line.id === selection.lineId) selected = members
  }
  requireValid(selected, 'unknown_catalog_line', '/selection/lineId')
  return catalog.items.filter(item => selected.has(item.id))
}
