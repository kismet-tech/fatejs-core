import { record, text } from './validation.mjs'

const date = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value)

function valid(field, value) {
  switch (field.kind) {
    case 'date': return date(value) && value >= field.min
    case 'integer': return Number.isSafeInteger(value) && value >= field.min && value <= field.max
    case 'choice': return field.options.some(option => option.value === value)
    default: return false
  }
}

// Resolve against the current Line on every call, including after a UI was rendered.
export function definePresentation(catalog, packs) {
  const byType = new Map()
  for (const pack of packs) {
    const definition = catalog.definitionFor(pack.productType)
    if (definition?.kind !== 'bookableProduct' || definition.version !== pack.version ||
        byType.has(pack.productType)) throw new TypeError('invalid_presentation_pack')
    byType.set(pack.productType, pack)
  }

  return function inspect(source, scope, id, answers = {}) {
    const item = catalog.selectCatalog(source, scope).find(row => row.id === id)
    if (!item) throw new RangeError('outside_line')
    const identity = { collectionId: scope.collectionId, lineId: scope.lineId, id,
      productType: item.productType, version: item.version }
    const base = { identity, name: item.name, seller: source.sellerName,
      availability: 'unknown', checkoutApproved: false, selection: null }
    const pack = byType.get(item.productType)
    if (!pack || pack.version !== item.version) return { ...base, status: 'display_only', fields: [], sections: [] }
    const { sections, fields, validate } = pack.describe(item, scope)
    if (!fields.length || new Set(fields.map(f => f.key)).size !== fields.length ||
      fields.some(f => !text(f.key) || !text(f.label))) throw new TypeError('invalid_selection_fields')
    const page = { ...base, sections, fields }
    if (!record(answers) || Object.keys(answers).some(key => !fields.some(f => f.key === key))) {
      return { ...page, status: 'invalid', issue: 'unexpected_field' }
    }
    const missing = fields.filter(f => !Object.hasOwn(answers, f.key)).map(f => f.key)
    const bad = fields.find(f => Object.hasOwn(answers, f.key) && !valid(f, answers[f.key]))
    if (bad) return { ...page, status: 'invalid', issue: bad.key }
    if (missing.length) return { ...page, status: 'incomplete', missing }
    const values = Object.fromEntries(fields.map(f => [f.key, answers[f.key]]))
    const issue = validate(values)
    if (issue) return { ...page, status: 'invalid', issue }
    return { ...page, status: 'selected', selection: { ...identity, values } }
  }
}
