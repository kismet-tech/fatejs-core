export const text = value => typeof value === 'string' && value.trim().length > 0
export const record = value => !!value && typeof value === 'object' &&
  [Object.prototype, null].includes(Object.getPrototypeOf(value))

// Preserve TypeError and the original message for existing callers.
export class CatalogError extends TypeError {
  constructor(code, path) {
    super(code)
    this.code = code
    this.path = path
  }
}

export function requireValid(condition, code, path) {
  if (!condition) throw new CatalogError(code, path)
}
