/** A price in cents, as the store shows it. */
export function formatPrice(cents: number) {
  return `$${(cents / 100).toFixed(2)}`
}
