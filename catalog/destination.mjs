import { requireValid, text, record } from './validation.mjs'

// Give both callbacks the same immutable snapshot without freezing caller data.
function freeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const child of Object.values(value)) freeze(child)
  }
  return value
}

export function defineDestination(select, options) {
  const { destination, filename, mediaType, project, serialize } = options ?? {}
  requireValid(text(destination) && text(filename) &&
    /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(filename) && text(mediaType) &&
    typeof project === 'function' && typeof serialize === 'function', 'invalid_destination', '/destination')
  return (catalog, selection) => {
    const [source, request] = freeze(structuredClone([catalog, selection]))
    const entries = select(source, request)
    const included = [], excluded = [], rows = []
    for (const entry of entries) {
      const result = project(entry, source, request)
      requireValid(record(result) && Reflect.ownKeys(result).length === 1, 'invalid_projection', '/destination/project')
      if (Object.hasOwn(result, 'reason')) {
        requireValid(text(result.reason), 'invalid_exclusion_reason', '/destination/project/reason')
        excluded.push({ id: entry.id, reason: result.reason })
      } else {
        requireValid(Object.hasOwn(result, 'row') && record(result.row), 'invalid_projection', '/destination/project')
        included.push(entry.id)
        rows.push(result.row)
      }
    }
    const body = serialize(rows, source, request)
    requireValid(typeof body === 'string', 'invalid_serialization', '/destination/serialize')
    return { destination, filename, mediaType, body, included, excluded }
  }
}
