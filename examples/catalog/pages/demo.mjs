import { defineCatalog } from '@kismet-tech/fatejs/catalog/core'
import { definePresentation } from '@kismet-tech/fatejs/catalog/presentation'
import { rental, spa } from './packs.mjs'

const id = n => 'aa700000-0000-4000-9000-00000000000' + n
export const scope = { collectionId: id(1), lineId: id(2), now: '2027-04-01T12:00:00Z' }
export const source = {
  version: 'catalog/1', collectionId: scope.collectionId, sellerName: 'Pine House', observedAt: scope.now,
  lines: [{ id: scope.lineId, itemIds: [id(3), id(4)] }],
  items: [
    { id: id(3), kind: 'bookableProduct', productType: rental.productType, version: 1,
      name: 'The Garden Loft', slug: 'garden-loft', rental: {
        description: 'A quiet loft above the garden with a private balcony and a writing desk overlooking the pines.',
        beds: ['Bedroom · One king bed', 'Living room · One sofa bed'], amenities: ['Kitchen', 'Wi-Fi', 'Garden access'],
        rules: ['Check in after 3 pm', 'Check out by 11 am', 'No smoking'], maxGuests: 4, firstArrival: '2027-04-02'
      } },
    { id: id(4), kind: 'bookableProduct', productType: spa.productType, version: 1,
      name: 'Forest Massage', slug: 'forest-massage', treatment: {
        description: 'A slow, full-body massage with warm cedar oil. Choose your preferred pressure when you arrive.',
        preparation: ['Arrive 15 minutes early', 'Robes and lockers provided'], rules: ['Guests must be 18 or older'],
        venue: 'Pine House Spa', venueId: 'garden-spa', durations: [60, 90],
        slots: [
          { id: 's1', start: '2027-04-10T10:00:00-07:00', label: 'Apr 10 · 10 am PT', minutes: 60 },
          { id: 's2', start: '2027-04-10T13:00:00-07:00', label: 'Apr 10 · 1 pm PT', minutes: 90 }
        ]
      } }
  ]
}
const packs = [rental, spa]
export const catalog = defineCatalog(packs.map(({ productType, version }) => ({ kind: 'bookableProduct', productType, version })))
export const inspect = definePresentation(catalog, packs)
