/** Open, application-defined fields. Time values in the contract are Unix milliseconds. */
export type Facts = Readonly<Record<string, string | number | boolean>>

export interface Product {
  readonly source: string
  readonly merchant: string
  readonly id: string
  readonly type: string
  readonly revision: string
  readonly selection: Facts
  readonly available: boolean
  readonly currency: string
  readonly amountMinor: number
  readonly observedAt: number
  readonly expiresAt: number
}

export interface Policy {
  readonly id: string
  readonly requires: Facts
  readonly discountMinor: number
  /** Permit a zero total when the discount exceeds the price. Defaults to false. */
  readonly capAtPrice?: boolean
  readonly currency: string
  readonly terms: string
}

export interface Context {
  readonly buyer: string
  readonly agent: string
  readonly facts: Facts
}

export interface Offer {
  readonly mode: 'TEST'
  readonly id: string
  readonly buyer: string
  readonly agent: string
  readonly product: Product
  readonly policyId: string
  readonly terms: string
  readonly totalMinor: number
  readonly issuedAt: number
}

/** Synthetic, revocable decision supplied by the application, never a credential. */
export interface Approval {
  readonly offerId: string
  readonly buyer: string
  readonly agent: string
  readonly merchant: string
  readonly action: 'commit'
  readonly approved: true
  readonly expiresAt: number
}

export interface Commitment {
  readonly mode: 'TEST'
  readonly id: string
  readonly offer: Offer
  readonly approval: Approval
  readonly committedAt: number
}

export interface Evidence {
  readonly mode: 'TEST'
  readonly commitmentId: string
  readonly reference: string
  readonly fulfilledAt: number
}

export type Source = () => Product
export type Destination<Input, Output> = (value: Input) => Output

export interface Simulation {
  /** Unique per run. Reuse only to reproduce the same simulation from the same inputs. */
  readonly id: string
  readonly source: Source
  readonly policy: Policy
  readonly context: () => Context
  readonly approval: () => Approval | null
}

type Code = 'invalid' | 'stale' | 'unavailable' | 'ineligible' | 'unauthorized' |
  'changed' | 'unknown' | 'conflict'

export class CommerceError extends Error {
  constructor(readonly code: Code, detail: string) {
    super(code + ': ' + detail)
  }
}

function check(ok: unknown, code: Code, detail: string): asserts ok {
  if (!ok) throw new CommerceError(code, detail)
}

function integer(n: unknown): n is number {
  return Number.isSafeInteger(n) && (n as number) >= 0
}

function label(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function record(value: unknown): asserts value is Record<string, unknown> {
  check(value !== null && typeof value === 'object' &&
    [Object.prototype, null].includes(Object.getPrototypeOf(value)), 'invalid', 'expected object')
}

function fields(value: unknown): Facts {
  record(value)
  const entries = Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
  for (const [key, item] of entries) {
    check(label(key) && (label(item) || typeof item === 'boolean' || Number.isFinite(item)),
      'invalid', 'expected scalar facts')
  }
  return Object.freeze(Object.fromEntries(entries)) as Facts
}

function money(currency: unknown, minor: unknown) {
  check(typeof currency === 'string' && /^[A-Z]{3}$/.test(currency) && integer(minor),
    'invalid', 'expected currency and nonnegative integer minor units')
}

/** Parse untrusted JSON into an immutable snapshot. Extra source fields stay at the source. */
export function product(input: unknown): Product {
  record(input)
  const { source, merchant, id, type, revision, available, observedAt, expiresAt } = input
  check(label(source) && label(merchant) && label(id) && label(type) && label(revision),
    'invalid', 'product reference')
  check(typeof available === 'boolean' && integer(observedAt) && integer(expiresAt) &&
    observedAt < expiresAt, 'invalid', 'availability or observation window')
  money(input.currency, input.amountMinor)
  return Object.freeze({ source, merchant, id, type, revision, selection: fields(input.selection),
    available, currency: input.currency as string, amountMinor: input.amountMinor as number,
    observedAt, expiresAt })
}

export function policy(input: unknown): Policy {
  record(input)
  check(label(input.id) && label(input.terms), 'invalid', 'policy id or terms')
  money(input.currency, input.discountMinor)
  check(input.capAtPrice === undefined || typeof input.capAtPrice === 'boolean', 'invalid', 'capAtPrice')
  return Object.freeze({ id: input.id, requires: fields(input.requires),
    discountMinor: input.discountMinor as number, capAtPrice: input.capAtPrice ?? false,
    currency: input.currency as string, terms: input.terms })
}

export function simulate(config: Simulation) {
  const { id, source, context, approval } = config
  check(label(id) && [source, context, approval].every(f => typeof f === 'function'),
    'invalid', 'simulation inputs')
  const rule = policy(config.policy)
  const offers = new Map<string, Offer>()
  const commits = new Map<string, Commitment>()
  const receipts = new Map<string, Evidence>()
  let clock = 0

  function tick(now: number) {
    check(integer(now) && now >= clock, 'invalid', 'time must be monotonic')
    clock = now
  }

  function evaluate(now: number) {
    const item = product(source())
    check(item.observedAt <= now && now < item.expiresAt, 'stale', 'source observation')
    check(item.available, 'unavailable', 'product')
    const who = context()
    check(who && label(who.buyer) && label(who.agent), 'invalid', 'context')
    const facts = fields(who.facts)
    for (const [key, value] of Object.entries(rule.requires)) {
      check(Object.hasOwn(facts, key) && facts[key] === value, 'ineligible', 'required fact')
    }
    check(item.currency === rule.currency && (rule.capAtPrice || rule.discountMinor <= item.amountMinor),
      'invalid', 'incompatible discount')
    return { buyer: who.buyer, agent: who.agent, product: item, policyId: rule.id,
      terms: rule.terms, totalMinor: Math.max(0, item.amountMinor - rule.discountMinor) }
  }

  function quote(now: number): Offer {
    tick(now)
    const offer = Object.freeze({ mode: 'TEST' as const, id: id + '/offer/' + (offers.size + 1),
      issuedAt: now, ...evaluate(now) })
    offers.set(offer.id, offer)
    return offer
  }

  function commit(offerId: string, now: number): Commitment {
    tick(now)
    const offer = offers.get(offerId)
    check(offer, 'unknown', 'offer')
    const grant = approval()
    check(grant && grant.approved === true && grant.action === 'commit' &&
      grant.offerId === offer.id && grant.merchant === offer.product.merchant &&
      grant.buyer === offer.buyer && grant.agent === offer.agent &&
      integer(grant.expiresAt) && grant.expiresAt > now, 'unauthorized', 'approval')
    const commitmentId = offer.id + '/commit'
    const prior = commits.get(commitmentId)
    if (prior) {
      const actor = context()
      check(actor && actor.buyer === offer.buyer && actor.agent === offer.agent,
        'unauthorized', 'actor changed')
      return prior
    }
    check(now < offer.product.expiresAt, 'stale', 'offer')
    const current = evaluate(now)
    // Both snapshots have a fixed field order and sorted scalar selections.
    check(JSON.stringify(offer) === JSON.stringify({ ...offer, ...current }),
      'changed', 'request a new offer')
    const { buyer, agent, merchant, action, approved, expiresAt } = grant
    const decision = Object.freeze({ offerId, buyer, agent, merchant, action, approved, expiresAt })
    const result = Object.freeze({ mode: 'TEST' as const, id: commitmentId, offer,
      approval: decision, committedAt: now })
    commits.set(commitmentId, result)
    return result
  }

  function fulfill(commitmentId: string, reference: string, now: number): Evidence {
    tick(now)
    check(commits.has(commitmentId), 'unknown', 'commitment')
    check(label(reference), 'invalid', 'evidence reference')
    const prior = receipts.get(commitmentId)
    if (prior) {
      check(prior.reference === reference, 'conflict', 'already fulfilled')
      return prior
    }
    const receipt = Object.freeze({ mode: 'TEST' as const, commitmentId, reference, fulfilledAt: now })
    receipts.set(commitmentId, receipt)
    return receipt
  }

  return { quote, commit, fulfill }
}
