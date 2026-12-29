export type CatalogErrorCode =
  | 'invalid_product_definition' | 'duplicate_product_definition'
  | 'incomplete_catalog_snapshot' | 'catalog_scope_mismatch' | 'invalid_catalog_time'
  | 'future_catalog_snapshot' | 'invalid_catalog_identity' | 'invalid_catalog_line'
  | 'invalid_catalog_membership' | 'unknown_catalog_line'
  | 'invalid_destination' | 'unknown_destination' | 'invalid_projection'
  | 'invalid_exclusion_reason' | 'invalid_serialization'

export class CatalogError extends TypeError {
  constructor(code: CatalogErrorCode, path: string)
  readonly code: CatalogErrorCode
  /** JSON Pointer relative to { definitions, source, selection, destination }. */
  readonly path: string
}

type Base = { id: string, productType: string, name: string, slug: string }
export type Product = Base & { kind: 'product' }
export type BookableProduct = Base & { kind: 'bookableProduct' }
export type Entry = Product | BookableProduct
export type ProductDefinition = Pick<Entry, 'kind' | 'productType'> & { version: number }
export type Line = { id: string, itemIds: readonly string[] }
export type Catalog<E extends Entry = Entry> = {
  version: 'catalog/1'
  collectionId: string
  observedAt: string
  sellerName: string
  items: readonly E[]
  lines: readonly Line[]
}
export type Selection = { collectionId: string, lineId: string, now: string }
export type Artifact<D extends string = string> = {
  destination: D, filename: string, mediaType: string, body: string
  included: string[], excluded: { id: string, reason: string }[]
}
type Snapshot<T> = T extends object ? { readonly [K in keyof T]: Snapshot<T[K]> } : T
export type Projection<R> = { row: R, reason?: never } | { reason: string, row?: never }

export function defineCatalog<E extends Entry = Entry>(definitions: readonly ProductDefinition[]): {
  definitionFor(productType: string): Readonly<ProductDefinition> | undefined
  selectCatalog(source: Catalog<E>, selection: Selection): E[]
  defineDestination<D extends string, R extends object>(options: {
    destination: D
    filename: string
    mediaType: string
    project(product: Snapshot<E>, source: Snapshot<Catalog<E>>, selection: Snapshot<Selection>): Projection<R>
    serialize(rows: R[], source: Snapshot<Catalog<E>>, selection: Snapshot<Selection>): string
  }): (source: Catalog<E>, selection: Selection) => Artifact<D>
}
