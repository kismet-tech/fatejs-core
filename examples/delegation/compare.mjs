// Portable TEST host example. The caller supplies fresh, verified observations.
// Only the host may resolve a subject, authenticate the agent or supply a grant.
const reads = ['reservation.read', 'modification.preview', 'cancellation.preview']
const scope = ['guest', 'actor', 'merchant', 'resource', 'purpose', 'action', 'revision']
const alias = x => typeof x === 'string' && x.length > 0 && !/[\s@]/u.test(x)
const time = x => Number.isSafeInteger(x) && x >= 0

function authorized(s, merchant) {
  return s?.guestAuthenticated === true && s.agentAuthenticated === true &&
    s.merchant === merchant && s.actor !== s.guest && s.purpose === 'stay-options' &&
    s.action === 'reservations:read' && scope.every(key => alias(s[key]) && s.grant?.[key] === s[key]) &&
    time(s.now) && time(s.grant.expiresAt) && s.now < s.grant.expiresAt
}

// A result requires a fresh decision after retrieving the protected reservation.
// Discard the result even on a valid replacement grant. Start a new read instead.
export function compareStay(product, companion, current, readReservation) {
  if (product?.type !== 'Service' || product.serviceType !== 'rental' ||
      !product.provider || product.provider !== companion?.merchant ||
      !reads.every(name => companion.operations?.[name]?.status === 'supported')) {
    return { outcome: 'unknown' }
  }
  const merchant = product.provider
  const productId = product.id
  const start = current()
  if (!authorized(start, merchant)) return { outcome: 'denied' }
  const pinned = scope.map(key => start[key])
  const beganAt = start.now
  const stay = readReservation(start.resource)
  const end = current()
  if (!authorized(end, merchant) || end.now < beganAt ||
      scope.some((key, i) => pinned[i] !== end[key])) return { outcome: 'denied' }

  if (!stay) return { outcome: 'unavailable' }
  if (stay.guest !== end.guest || stay.resource !== end.resource ||
      stay.merchant !== merchant || stay.product !== productId) return { outcome: 'denied' }
  // The binding one-night change and cancellation terms use USD cents.
  // Merchant defaults cannot fill gaps in these reservation-specific figures.
  const { currency, moveMinor, cancelMinor, expiresAt } = stay.terms ?? {}
  if (currency !== 'USD' || !time(expiresAt) || expiresAt <= end.now ||
      ![moveMinor, cancelMinor].every(n => Number.isSafeInteger(n) && n >= 0)) {
    return { outcome: 'unknown' }
  }
  return { outcome: 'compared', currency, moveMinor, cancelMinor,
    cheaper: moveMinor === cancelMinor ? 'equal' : moveMinor < cancelMinor ? 'move' : 'cancel' }
}
