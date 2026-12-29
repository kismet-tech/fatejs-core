/** Experimental discovery profile. The caller supplies decoded JSON and verified origins. */
export const catalogProfile = 'https://fatejs.org/profiles/catalog/1'
export const operationsRelation = 'https://fatejs.org/rel/operations'
const catalogPath = '/catalog.jsonld'
const operationsPath = '/.well-known/fate-operations.json'

/** Supply this Link on a draft-1 manifest only when the companion is available. */
export function discoveryLinks() {
  return [
    '<' + catalogPath + '>; rel="describedby"; type="application/ld+json"; profile="' + catalogProfile + '"',
    '<' + operationsPath + '>; rel="' + operationsRelation + '"; type="application/json"',
    '<' + operationsRelation + '>; rel="service-doc"; type="text/html"',
    '<https://fatejs.org/schemas/manifest/draft-1.json>; rel="describedby"; type="application/schema+json"'
  ].join(', ')
}

type RecordValue = Record<string, unknown>
function record(value: unknown): value is RecordValue {
  return value !== null && typeof value === 'object' &&
    [Object.prototype, null].includes(Object.getPrototypeOf(value))
}
function exact(value: unknown, keys: string[]): value is RecordValue {
  return record(value) && Object.keys(value).length === keys.length &&
    keys.every(key => Object.hasOwn(value, key))
}
function check(condition: unknown, part: string): asserts condition {
  if (!condition) throw new TypeError('Invalid ' + part)
}
function alias(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,127}$/i.test(value)
}

// This profile accepts canonical lowercase HTTPS DNS origins, without ports or paths.
function checkOrigin(origin: string) {
  check(typeof origin === 'string' && origin.startsWith('https://') && origin.length <= 261, 'origin')
  const labels = origin.slice(8).split('.')
  check(labels.length > 1 && /^[a-z]+$/.test(labels.at(-1)!) &&
    labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)), 'origin')
}

export function canonicalId(origin: string, kind: 'organization' | 'product' | 'line', id: string) {
  checkOrigin(origin)
  check(['organization', 'product', 'line'].includes(kind) && alias(id), 'identifier')
  return origin + '/#' + kind + '/' + id
}

export interface Entry {
  readonly id: string
  readonly identifier: string
  readonly type: 'Service' | 'Product'
  readonly provider?: string
  readonly serviceType?: string
}

/** Preserve the strict draft-1 manifest and normalize the two catalog shapes. */
export function readCatalog(origin: string, manifest: unknown, catalog: unknown): readonly Entry[] {
  checkOrigin(origin)
  check(exact(manifest, ['version', 'capabilities']) && manifest.version === 'draft-1' &&
    exact(manifest.capabilities, ['catalog']) && manifest.capabilities.catalog === catalogPath, 'manifest')
  const context = 'https://schema.org'
  const graph = exact(catalog, ['@context', '@graph']) && catalog['@context'] === context
  const nodes = graph ? catalog['@graph'] : [catalog]
  check(Array.isArray(nodes) && nodes.length > 0, 'catalog')
  const seen = new Set<string>()
  return Array.from(nodes, (node: unknown): Entry => {
    check(record(node) && alias(node.identifier) &&
      !seen.has(node.identifier), 'catalog entry')
    const inherited = graph && !Object.hasOwn(node, '@context')
    check(inherited || node['@context'] === context, 'context')
    seen.add(node.identifier)
    const identifier = node.identifier
    const id = canonicalId(origin, 'product', identifier)
    const keys = inherited ? ['@type', 'identifier'] : ['@context', '@type', 'identifier']
    if (node['@type'] === 'Product') {
      check(exact(node, keys), 'product')
      return { id, identifier, type: 'Product' }
    }
    check(exact(node, [...keys, 'provider', 'serviceType']) && node['@type'] === 'Service' &&
      alias(node.serviceType) && exact(node.provider, ['@type', 'identifier']) &&
      node.provider['@type'] === 'Organization' && alias(node.provider.identifier), 'service')
    return { id, identifier, type: 'Service', serviceType: node.serviceType,
      provider: canonicalId(origin, 'organization', node.provider.identifier) }
  })
}

const names = ['reservation.read', 'modification.preview', 'cancellation.preview',
  'modification.execute', 'cancellation.execute'] as const
export type Operation = typeof names[number]
export type Declaration = { readonly status: 'unknown' | 'unsupported' } | {
  readonly status: 'supported'
  readonly effect: 'read'
  readonly guestLogin: 'required'
  readonly agentAuthentication: 'required'
  readonly agentConsent: 'required'
  readonly scopes: readonly ['reservations:read']
  readonly confirmation: 'none'
  readonly interface: string
  readonly protocol: 'reservation/1'
  readonly environment: 'TEST'
  readonly policy: string
}
export interface Companion {
  readonly version: 'operations/1'
  readonly merchant: string
  readonly operations: Readonly<Partial<Record<Operation, Declaration>>>
}

function declaration(name: string, value: unknown): Declaration {
  check(record(value), 'declaration')
  if (value.status === 'unknown' || value.status === 'unsupported') {
    check(exact(value, ['status']), 'status')
    return { status: value.status }
  }
  // Only this experimental read profile is understood. Never upgrade an execute name.
  check(!name.endsWith('.execute') && exact(value, ['status', 'effect', 'guestLogin',
    'agentAuthentication', 'agentConsent', 'scopes', 'confirmation', 'interface',
    'protocol', 'environment', 'policy']) &&
    value.status === 'supported' && value.effect === 'read' && value.guestLogin === 'required' &&
    value.agentAuthentication === 'required' && value.agentConsent === 'required' &&
    Array.isArray(value.scopes) && value.scopes.length === 1 && value.scopes[0] === 'reservations:read' &&
    value.confirmation === 'none' && value.protocol === 'reservation/1' &&
    value.environment === 'TEST' && typeof value.interface === 'string' &&
    /^\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+$/.test(value.interface) &&
    typeof value.policy === 'string' && /^\/policies\/[a-z0-9_-]+$/.test(value.policy), 'read declaration')
  return { status: 'supported', effect: 'read', guestLogin: 'required',
    agentAuthentication: 'required', agentConsent: 'required', scopes: ['reservations:read'],
    confirmation: 'none', interface: value.interface, protocol: 'reservation/1',
    environment: 'TEST', policy: value.policy }
}

/** The host parses the Link header and verifies the final response URL. No I/O here. */
export function readOperations(origin: string, link: unknown, document: unknown): Companion {
  checkOrigin(origin)
  check(exact(link, ['rel', 'type', 'href']) && link.rel === operationsRelation &&
    link.type === 'application/json' && link.href === origin + operationsPath, 'operations link')
  check(exact(document, ['version', 'merchant', 'operations']) && document.version === 'operations/1' &&
    alias(document.merchant) && record(document.operations), 'operations document')
  const operations: Partial<Record<Operation, Declaration>> = {}
  for (const [name, value] of Object.entries(document.operations)) {
    const key = names.find(item => item === name)
    check(key, 'operation')
    operations[key] = declaration(key, value)
  }
  return { version: 'operations/1', merchant: canonicalId(origin, 'organization', document.merchant), operations }
}
