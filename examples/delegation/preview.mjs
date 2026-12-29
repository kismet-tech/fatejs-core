import { compareStay } from './compare.mjs'
import { fixture } from './fixture.mjs'

function run(provider, subject) {
  const { product, companion, session, stay } = fixture(provider, subject)
  let current = { ...session, grant: null }
  const compare = read => compareStay(product, companion, () => current, read)
  const before = compare(() => stay)
  current = session
  const allowed = compare(() => stay)
  const revokedDuringRead = compare(() => {
    current = { ...session, now: 101, revision: 'v2', grant: null }
    return stay
  })
  const after = compare(() => stay)
  return { before, allowed, revokedDuringRead, after }
}

console.log(JSON.stringify({ mode: 'TEST', first: run('a', 's1'), alternate: run('b', 's2') }))
