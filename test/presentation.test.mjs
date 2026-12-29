import test from 'node:test'
import assert from 'node:assert/strict'
import { inspect, scope, source, catalog } from '../examples/catalog/pages/demo.mjs'
import { definePresentation } from '@kismet-tech/fatejs/catalog/presentation'
import { spa } from '../examples/catalog/pages/packs.mjs'

const [home, treatment] = source.items
const dates = { checkIn: '2027-04-10', checkOut: '2027-04-12', guests: 2 }
const visit = { venue: 'garden-spa', minutes: '60', slot: 's1' }
for (const [item, values] of [[home, dates], [treatment, visit]]) {
  test(item.productType + ' is a repeatable selection with no checkout authority', () => {
    const initial = inspect(source, scope, item.id)
    assert.deepEqual(initial.missing, Object.keys(values))
    const page = inspect(source, scope, item.id, values)
    assert.equal(page.status, 'selected')
    assert.equal(page.availability, 'unknown')
    assert.equal(page.checkoutApproved, false)
    assert.deepEqual(page.selection.values, values)
    assert.deepEqual(page, inspect(source, scope, item.id, values))
    assert.equal(inspect(source, scope, item.id, { ...values, checkoutApproved: true }).status, 'invalid')
    const changed = structuredClone(source)
    changed.items.find(i => i.id === item.id).version++
    assert.equal(inspect(changed, scope, item.id, values).status, 'display_only')
    changed.lines[0].itemIds = []
    assert.throws(() => inspect(changed, scope, item.id, values), /outside_line/)
  })
}
test('rental dates, party bounds and foreign fields', () => {
  for (const patch of [{ guests: 5 }, { guests: 0 }, { guests: 1.5 }, { guests: '2' },
    { checkIn: '2027-02-30' }, { checkIn: '2027-04-01' }, { checkOut: dates.checkIn }, visit]) {
    assert.equal(inspect(source, scope, home.id, { ...dates, ...patch }).status, 'invalid')
  }
})
test('venue, duration and current slot must agree', () => {
  for (const patch of [{ minutes: '90' }, { slot: 's3' }, { venue: 'other' }]) {
    assert.equal(inspect(source, scope, treatment.id, { ...visit, ...patch }).status, 'invalid')
  }
  const later = { ...scope, now: new Date(treatment.treatment.slots[0].start).toISOString() }
  assert.equal(inspect(source, later, treatment.id, visit).status, 'invalid')
  const changed = structuredClone(source)
  changed.items[1].treatment.slots.shift()
  assert.equal(inspect(changed, scope, treatment.id, visit).status, 'invalid')
})
test('refuse ambiguous registration and cross-collection reads', () => {
  assert.throws(() => definePresentation(catalog, [spa, spa]), /invalid_presentation_pack/)
  assert.throws(() => inspect(source, { ...scope, collectionId: home.id }, home.id), /catalog_scope_mismatch/)
  assert.equal(definePresentation(catalog, [])(source, scope, home.id).status, 'display_only')
})
