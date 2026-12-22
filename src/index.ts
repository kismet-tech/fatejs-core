/** Open, application-defined fields. Time values in the contract are Unix milliseconds. */
export type Facts = Readonly<Record<string, string | number | boolean>>

/** Stable, selectable catalog identity. A Pack supplies the rules for one type and version. */
export interface BookableProduct<T extends string = string> {
  readonly kind: 'BookableProduct'
  readonly source: string
  readonly merchant: string
  readonly id: string
  readonly type: T
  readonly typeVersion: string
  /** Public-safe identity qualifiers, e.g. collection, parent, variant or venue. */
  readonly scope: Facts
}

export interface BookingPack<T extends string, S extends Facts> {
  readonly type: T
  readonly typeVersion: string
  readonly accepts: (selection: Facts) => selection is S
}

/** A source binds the exact selection to a complete quote before calling the simulator. */
export type BookingObservation<T extends string, S extends Facts> = {
  readonly product: BookableProduct<T>
  readonly selection: S
} & (
  | { readonly status: 'unknown' | 'unavailable' }
  | { readonly status: 'available'
      readonly quote: {
        readonly id: string
        readonly version: string
        /** Change when any material term changes, including payment and cancellation. */
        readonly revision: string
        readonly currency: string
        readonly totalMinor: number
        readonly observedAt: number
        readonly expiresAt: number
      } }
)

export interface Booking {
  readonly typeVersion: string
  readonly scope: Facts
  readonly quoteId: string
  readonly quoteVersion: string
}

export interface PricedBooking<T extends string = string, S extends Facts = Facts> extends Product {
  readonly kind: 'PricedBooking'
  readonly type: T
  readonly selection: S
  readonly booking: Booking
}

export interface Product {
  readonly booking?: Booking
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

/** Project an explicitly chosen catalog reference. Do not infer this from a provider label. */
export function bookableProduct<const T extends string>(
  input: Omit<BookableProduct<T>, 'kind'>
): BookableProduct<T> {
  record(input)
  const { source, merchant, id, type, typeVersion } = input
  check(label(source) && label(merchant) && label(id) && label(type) && label(typeVersion),
    'invalid', 'bookable product reference')
  return Object.freeze({ kind: 'BookableProduct', source, merchant, id, type, typeVersion,
    scope: fields(input.scope) })
}

function booking(input: unknown): Booking {
  record(input)
  const { typeVersion, scope, quoteId, quoteVersion } = input
  check(label(typeVersion) && label(quoteId) && label(quoteVersion), 'invalid', 'booking reference')
  return Object.freeze({ typeVersion, scope: fields(scope), quoteId, quoteVersion })
}

/** Call on each source read. The adapter verifies the quote belongs to this item and selection. */
export function pricedBooking<T extends string, S extends Facts>(
  pack: BookingPack<T, S>, observation: BookingObservation<NoInfer<T>, NoInfer<S>>
): PricedBooking<T, S> {
  record(observation)
  check(observation.product?.kind === 'BookableProduct', 'invalid', 'expected a bookable product')
  const item = bookableProduct(observation.product)
  check(pack?.type === item.type && pack.typeVersion === item.typeVersion &&
    typeof pack.accepts === 'function', 'invalid', 'unsupported booking pack')
  const selection = fields(observation.selection)
  check(Object.keys(selection).length > 0 && pack.accepts(selection) === true,
    'invalid', 'unsupported selection')
  if (observation.status === 'unknown') throw new CommerceError('unknown', 'availability')
  if (observation.status === 'unavailable') throw new CommerceError('unavailable', 'selection')
  check(observation.status === 'available', 'invalid', 'availability')
  const { quote } = observation
  record(quote)
  const { source, merchant, id, type, typeVersion, scope } = item
  const details = booking({ typeVersion, scope, quoteId: quote.id, quoteVersion: quote.version })
  const snapshot = product({ source, merchant, id, type, revision: quote.revision,
    available: true, selection, currency: quote.currency, amountMinor: quote.totalMinor,
    observedAt: quote.observedAt, expiresAt: quote.expiresAt })
  return Object.freeze({ ...snapshot, kind: 'PricedBooking', type, selection, booking: details })
}

/** Parse untrusted JSON into an immutable snapshot. Extra source fields stay at the source. */
export function product(input: unknown): Product {
  record(input)
  check(input.kind !== 'BookableProduct', 'invalid', 'catalog reference requires a quote')
  const { source, merchant, id, type, revision, available, observedAt, expiresAt } = input
  check(label(source) && label(merchant) && label(id) && label(type) && label(revision),
    'invalid', 'product reference')
  check(typeof available === 'boolean' && integer(observedAt) && integer(expiresAt) &&
    observedAt < expiresAt, 'invalid', 'availability or observation window')
  money(input.currency, input.amountMinor)
  const selection = fields(input.selection)
  const snapshot = { source, merchant, id, type, revision, selection,
    available, currency: input.currency as string, amountMinor: input.amountMinor as number,
    observedAt, expiresAt }
  // Unrelated provider fields (including a raw "booking") stay at the source.
  if (input.kind !== 'PricedBooking') return Object.freeze(snapshot)
  check(Object.keys(selection).length > 0, 'invalid', 'empty booking selection')
  return Object.freeze({ ...snapshot, kind: 'PricedBooking', booking: booking(input.booking) })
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

/** A buyer's reviewed selection. All prices come from the source. */
export interface CheckoutIntent {
  readonly quoteId: string
  readonly quoteVersion: string
  readonly addOnIds: readonly string[]
}

/** Enrich each selected server offer with a fresh, independently read line snapshot. */
export type CheckoutAddOn = {
  readonly id: string
  readonly productId: string
  readonly productType: string
  readonly amountMinor: number
  readonly startsAt?: string
  readonly endsAt?: string
  readonly timeZone?: string
} & (
  | { readonly selected: false; readonly productKind: 'product' | 'bookableProduct' }
  | { readonly selected: true; readonly productKind: 'product'; readonly item: Product }
  | { readonly selected: true; readonly productKind: 'bookableProduct'; readonly item: PricedBooking }
)

export interface CheckoutQuote {
  readonly source: string
  readonly merchant: string
  readonly id: string
  readonly version: string
  /** Covers the complete terms, including schedule, cancellation and fulfillment. */
  readonly revision: string
  readonly observedAt: number
  readonly expiresAt: number
  readonly currency: string
  readonly totalMinor: number
  readonly dueNowMinor?: number
  /** Authoritative remainder including fees and taxes, excluding the selected extras. */
  readonly base: Product
  readonly addOnOffers: readonly CheckoutAddOn[]
}

/**
 * Adapt a single merchant's mixed quote for simulate(). Call on every source read.
 * The caller must check grants and join current inventory using the full scoped identity.
 * Bookable lines must come from pricedBooking() with the appropriate Pack.
 */
export function checkoutProduct(intent: CheckoutIntent, quote: CheckoutQuote): Product {
  record(intent)
  record(quote)
  check(label(quote.id) && label(quote.version) && Array.isArray(intent.addOnIds) &&
    Array.isArray(quote.addOnOffers), 'invalid', 'checkout references')
  check(intent.quoteId === quote.id && intent.quoteVersion === quote.version, 'changed', 'review quote')
  money(quote.currency, quote.totalMinor)
  const due = quote.dueNowMinor
  check(due === undefined || (integer(due) && due <= quote.totalMinor), 'invalid', 'deposit')
  check(integer(quote.observedAt) && integer(quote.expiresAt), 'invalid', 'checkout window')
  let start = quote.observedAt
  let end = quote.expiresAt
  let sum = 0
  function line(raw: Product) {
    const item = product(raw)
    check(item.available, 'unavailable', 'checkout line')
    check(item.currency === quote.currency && item.merchant === quote.merchant,
      'invalid', 'checkout merchant or currency')
    start = Math.max(start, item.observedAt)
    end = Math.min(end, item.expiresAt)
    sum += item.amountMinor
    check(integer(sum), 'invalid', 'checkout overflow')
    return item
  }
  const base = line(quote.base)
  const requested = new Set(intent.addOnIds)
  check(requested.size === intent.addOnIds.length && intent.addOnIds.every(label),
    'invalid', 'add-on selection')
  const seen = new Set<string>()
  const selectedProducts = new Set<string>()
  const extras: { id: string; item: Product }[] = []
  for (const offer of quote.addOnOffers) {
    check(label(offer?.id) && !seen.has(offer.id), 'invalid', 'add-on reference')
    seen.add(offer.id)
    check(offer.selected === requested.has(offer.id), 'changed', 'add-on selection')
    if (!offer.selected) continue
    const item = line(offer.item)
    const key = JSON.stringify([item.type, item.id])
    check(!selectedProducts.has(key), 'invalid', 'choose one option per product')
    selectedProducts.add(key)
    check(offer.productId === item.id && offer.productType === item.type &&
      offer.amountMinor === item.amountMinor, 'changed', 'add-on identity or price')
    check(offer.productKind === (item.booking ? 'bookableProduct' : 'product'),
      'invalid', 'incorrect add-on kind')
    for (const field of ['startsAt', 'endsAt', 'timeZone'] as const) {
      if (offer[field] !== undefined) {
        check(item.booking && label(offer[field]) && offer[field] === item.selection[field],
          'changed', 'add-on schedule')
      }
    }
    extras.push({ id: offer.id, item })
  }
  check(extras.length === requested.size, 'changed', 'missing add-on')
  check(sum === quote.totalMinor, 'changed', 'checkout total')
  check(start < end, 'stale', 'no common observation window')
  // Facts are scalar. Serialize only normalized, public-safe snapshots in a stable order.
  extras.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  return product({ source: quote.source, merchant: quote.merchant, id: quote.id, type: 'checkout',
    revision: quote.revision, available: true, observedAt: start, expiresAt: end,
    currency: quote.currency, amountMinor: quote.totalMinor,
    selection: { quoteVersion: quote.version, base: JSON.stringify(base), addOns: JSON.stringify(extras),
      ...(due === undefined ? {} : { dueNowMinor: due }) } })
}
