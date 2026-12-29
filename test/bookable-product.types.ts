import { bookableProduct, pricedBooking, type BookingPack, type PricedBooking,
  type Product } from '@kismet-tech/fatejs'

type Slot = { readonly time: string }
const pack: BookingPack<'appointment', Slot> = {
  type: 'appointment', typeVersion: '1',
  accepts: (s): s is Slot => Object.keys(s).length === 1 && typeof s.time === 'string'
}
const product = bookableProduct({ source: 'calendar', merchant: 'spa', id: 'visit',
  type: 'appointment', typeVersion: '1', scope: {} })
const selection = { time: 'noon' }
const quote = { id: 'q', version: '1', revision: 'terms', observedAt: 1,
  expiresAt: 3, currency: 'USD', totalMinor: 1000 }
const item: PricedBooking<'appointment', Slot> = pricedBooking(pack,
  { product, selection, status: 'available', quote })
const snapshot: Product = item
// @ts-expect-error A catalog reference has no current selection or price.
const unpriced: Product = product
// @ts-expect-error A different product type cannot use this Pack.
pricedBooking(pack, { product: { ...product, type: 'ticket' }, selection, status: 'available', quote })
// @ts-expect-error A matching opening still requires a quote.
pricedBooking(pack, { product, selection, status: 'available' })
// @ts-expect-error Selection fields belong to the Pack.
pricedBooking(pack, { product, selection: { seat: 12 }, status: 'available', quote })
