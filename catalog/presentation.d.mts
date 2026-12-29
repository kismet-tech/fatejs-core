import type { Catalog, Entry, Selection, defineCatalog } from './catalog.mjs'
type Base = { key: string, label: string }
export type Field = Base & (
  { kind: 'date', min: string } |
  { kind: 'integer', min: number, max: number } |
  { kind: 'choice', options: { value: string, label: string }[] })
export type Section = Base & { items: string[] }
type Answers = Record<string, string | number>
export type PresentationPack<E extends Entry> = {
  productType: string, version: number,
  describe(item: E, scope: Selection): {
    sections: Section[], fields: Field[], validate(values: Answers): string | undefined
  }
}
type Identity = { collectionId: string, lineId: string, id: string, productType: string, version?: number }
export type Page = {
  identity: Identity, name: string, seller: string, availability: 'unknown', checkoutApproved: false,
  fields: Field[], sections: Section[]
} & (
  { status: 'display_only', selection: null } |
  { status: 'incomplete', missing: string[], selection: null } |
  { status: 'invalid', issue: string, selection: null } |
  { status: 'selected', selection: Identity & { values: Answers } })
export function definePresentation<E extends Entry>(
  catalog: ReturnType<typeof defineCatalog<E>>, packs: readonly PresentationPack<E>[]
): (source: Catalog<E>, scope: Selection, id: string, answers?: Answers) => Page
