const section = (key, label, ...items) => ({ key, label, items })
const date = (key, label, min) => ({ key, label, kind: 'date', min })
const choice = (key, label, options) => ({ key, label, kind: 'choice', options })

export const rental = {
  productType: 'vacation_rental', version: 1,
  describe({ rental: home }) {
    return {
      sections: [
        section('description', 'About this home', home.description),
        section('beds', 'Where you’ll sleep', ...home.beds),
        section('amenities', 'Amenities', ...home.amenities),
        section('rules', 'House rules', ...home.rules)
      ],
      fields: [date('checkIn', 'Check-in', home.firstArrival), date('checkOut', 'Check-out', home.firstArrival),
        { key: 'guests', label: 'Guests', kind: 'integer', min: 1, max: home.maxGuests }],
      validate: a => a.checkOut <= a.checkIn ? 'checkout_after_arrival' : undefined
    }
  }
}

// A sample appointment, with venue-local labels and exact, dated slot IDs.
export const spa = {
  productType: 'spa_treatment', version: 1,
  describe({ treatment: t }, scope) {
    const slots = t.slots.filter(s => Date.parse(s.start) > Date.parse(scope.now))
    return {
      sections: [
        section('description', 'About this treatment', t.description),
        section('location', 'Where to go', t.venue),
        section('preparation', 'Before you arrive', ...t.preparation),
        section('rules', 'Spa policies', ...t.rules)
      ],
      fields: [
        choice('venue', 'Location', [{ value: t.venueId, label: t.venue }]),
        choice('minutes', 'Duration', t.durations.map(n => ({ value: String(n), label: n + ' minutes' }))),
        choice('slot', 'Appointment', slots.map(s => ({ value: s.id, label: s.label })))
      ],
      validate: a => slots.some(s => s.id === a.slot && s.minutes === Number(a.minutes))
        ? undefined : 'duration_slot_mismatch'
    }
  }
}
