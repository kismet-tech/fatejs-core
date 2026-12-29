export { CatalogError } from './validation.mjs'
import { selectLine } from './line.mjs'
import { requireValid, text } from './validation.mjs'
import { defineDestination } from './destination.mjs'

// A product definition supplies meaning. It grants no permission to distribute or sell.
export function defineCatalog(definitions) {
  const productTypes = new Map()
  requireValid(Array.isArray(definitions), 'invalid_product_definition', '/definitions')
  for (const [index, definition] of definitions.entries()) {
    const path = `/definitions/${index}`
    const { productType, kind, version } = definition ?? {}
    requireValid(text(productType) && Number.isSafeInteger(version) && version > 0 &&
      (kind === 'product' || kind === 'bookableProduct'), 'invalid_product_definition', path)
    requireValid(!productTypes.has(productType), 'duplicate_product_definition', path + '/productType')
    productTypes.set(productType, Object.freeze({ kind, productType, version }))
  }

  const select = (catalog, selection) => selectLine(catalog, selection, productTypes)
  return {
    definitionFor: productType => productTypes.get(productType),
    selectCatalog: (catalog, selection) => structuredClone(select(catalog, selection)),
    defineDestination: options => defineDestination(select, options)
  }
}
