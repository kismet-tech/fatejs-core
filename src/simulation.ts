/** Bounded, local simulations. All times are integer milliseconds. */
function natural(n: number) {
  if (!Number.isSafeInteger(n) || n < 0) throw new RangeError('Expected a nonnegative integer')
  return n
}

/** Preserve the original rental schedule. The first draw is a warm-up for small seeds. */
export function schedule(seed: number, epoch = 0) {
  if (natural(seed) < 1 || seed > 2147483646) throw new RangeError('Invalid seed')
  let state = seed
  let now = natural(epoch)
  function draw(limit: number) {
    if (!natural(limit) || limit > 2147483646) throw new RangeError('Invalid draw limit')
    state = state * 48271 % 2147483647
    return Math.floor(state / 2147483647 * limit)
  }
  draw(1)

  function advance(ms: number) {
    const next = natural(epoch + natural(ms))
    if (next < now) throw new RangeError('Clock cannot go backwards')
    return now = next
  }

  // Yield in insertion order for ties. A caller may await a decision between events.
  function* timeline<T extends { ms: number }>(events: readonly T[]) {
    for (const { ms } of events) natural(ms)
    for (const event of [...events].sort((a, b) => a.ms - b.ms)) {
      advance(event.ms)
      yield event
    }
  }
  return { draw, advance, timeline, get now() { return now } }
}

/** Run in seed order, keeping just the accumulator. Failed checks stop the sweep. */
export async function sweep<T>(count: number, totals: T,
  visit: (seed: number, totals: T) => void | Promise<void>): Promise<T> {
  if (natural(count) < 1 || count > 10000) throw new RangeError('Use 1 to 10000 runs')
  for (let seed = 1; seed <= count; seed++) {
    try { await visit(seed, totals) }
    catch (cause) { throw new Error('Sweep failed at seed ' + seed, { cause }) }
  }
  return totals
}

export type TapeEntry = { input: unknown, reply: unknown }

// Hooks exchange JSON data. Keep the recording separate from objects the hook can mutate.
function copy(value: unknown) {
  return JSON.parse(JSON.stringify(value))
}

/** Wrap a sequential JSON hook. Call finish after the last decision, including on replay. */
export function decisions<T>(hook: (input: T) => unknown, replay?: readonly TapeEntry[]) {
  const entries: TapeEntry[] = []
  async function propose(input: T): Promise<unknown> {
    const snapshot = copy(input)
    const saved = replay?.[entries.length]
    if (replay && (!saved || !Object.hasOwn(saved, 'reply') ||
      JSON.stringify(saved.input) !== JSON.stringify(snapshot))) {
      throw new Error('Replay input mismatch at decision ' + (entries.length + 1))
    }
    const reply = saved ? saved.reply : await hook(copy(snapshot))
    entries.push({ input: snapshot, reply: copy(reply) })
    return copy(reply)
  }
  function finish() {
    if (replay && replay.length !== entries.length) throw new Error('Unused replay decisions')
    return entries
  }
  return { propose, finish }
}
