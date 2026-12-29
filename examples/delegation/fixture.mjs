import { readFileSync } from 'node:fs'
import { operationsRelation, readCatalog, readOperations } from '@kismet-tech/fatejs/discovery'

export const origin = 'https://pine.example'
export const link = { rel: operationsRelation, type: 'application/json',
  href: origin + '/.well-known/fate-operations.json' }
export const json = name => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'))

// The host has already verified both subjects and recorded explicit links.
const links = [
  { provider: 'a', subject: 's1', guest: 'g1', active: true },
  { provider: 'b', subject: 's2', guest: 'g1', active: true }
]

export function fixture(provider, subject) {
  const [product] = readCatalog(origin, json('fate.json'), json('catalog.jsonld'))
  const companion = readOperations(origin, link, json('fate-operations.json'))
  const rows = links.filter(row => row.provider === provider && row.subject === subject)
  const guest = rows.length === 1 && rows[0].active ? rows[0].guest : null
  const grant = { guest: 'g1', actor: 'a1', merchant: product.provider, resource: 'r1',
    purpose: 'stay-options', action: 'reservations:read', revision: 'v1', expiresAt: 200 }
  const session = { guest, actor: 'a1', merchant: product.provider, resource: 'r1',
    purpose: 'stay-options', action: 'reservations:read', revision: 'v1', now: 100,
    guestAuthenticated: guest !== null, agentAuthenticated: true, grant }
  const stay = { guest: 'g1', resource: 'r1', merchant: product.provider, product: product.id,
    terms: { currency: 'USD', moveMinor: 3000, cancelMinor: 9000, expiresAt: 150 } }
  return { product, companion, session, stay }
}
