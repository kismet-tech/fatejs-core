import {
  checkoutProduct, type Product, type CheckoutIntent, type CheckoutQuote, type BookableProduct,
  type PricedBooking, type CheckoutAddOn
} from '@kismet-tech/fatejs'

declare const quote: CheckoutQuote
declare const intent: CheckoutIntent
declare const catalog: BookableProduct
declare const item: PricedBooking
declare const plain: Product

const snapshot: Product = checkoutProduct(intent, quote)
const scheduled = { id: 'option', productId: 'service', productType: 'appointment',
  productKind: 'bookableProduct', selected: true, amountMinor: 1000 } as const
const valid: CheckoutAddOn = { ...scheduled, item }
// @ts-expect-error Unpriced catalog identities have no approved slot or amount.
const unpriced: CheckoutAddOn = { ...scheduled, item: catalog }
// @ts-expect-error Plain products do not have a booking quote.
const unbound: CheckoutAddOn = { ...scheduled, item: plain }
// @ts-expect-error Intent must identify the reviewed quote version.
checkoutProduct({ quoteId: 'cart', addOnIds: [] }, quote)
