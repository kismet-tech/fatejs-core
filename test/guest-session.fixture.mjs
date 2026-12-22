// Synthetic signed-in TEST transport fixture. No actual session, contact or payment data.
const lesson = { id: '11111111-1111-4111-8111-111111111111', label: 'Lesson', selected: true,
  productKind: 'bookableProduct', productType: 'scheduled_experience', amountMinor: 1200,
  productId: '22222222-2222-4222-8222-222222222222', startsAt: '2027-03-11T14:00:00Z',
  endsAt: '2027-03-11T15:00:00Z', timeZone: 'America/Denver' }
const coffee = { id: '33333333-3333-4333-8333-333333333333', label: 'Coffee', selected: true,
  productKind: 'product', productType: 'retail_item', amountMinor: 300,
  productId: '44444444-4444-4444-8444-444444444444' }

export const request = {
  stay: { property: 'forest-house', checkIn: '2027-03-10', checkOut: '2027-03-13', guests: 2 },
  pets: 0, includeUpsells: true, addOnIds: [coffee.id, lesson.id]
}
export const intent = { quoteId: 'quote-1', quoteVersion: '1', addOnIds: [...request.addOnIds] }
export const session = {
  livemode: false, status: 'complete', sessionId: '55555555-5555-4555-8555-555555555555',
  stay: { ...request.stay }, pets: 0,
  property: { vacationRentalSlug: 'forest-house', name: 'Forest House', location: 'CO' },
  quote: { id: 'quote-1', version: '1', currency: 'USD', expiresAt: '2027-01-01T12:00:00Z',
    lines: [{ label: 'Room', amountMinor: 8000 }, { kind: 'add-on', label: 'Lesson', amountMinor: 1200 },
      { kind: 'add-on', label: 'Coffee', amountMinor: 300 }],
    addOnOffers: [lesson, coffee], totalMinor: 9500, dueNowMinor: 9500,
    installments: [], cancellation: 'Fully refundable', consents: [] },
  receipt: { reservationId: '66666666-6666-4666-8666-666666666666', confirmationCode: 'TEST-ONLY',
    merchantLabel: 'Forest', currency: 'USD', capturedMinor: 9500, addOnIds: [lesson.id, coffee.id] }
}
