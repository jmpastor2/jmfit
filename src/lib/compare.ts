/** Order of two ISO dates, ids or keys: plain, and far cheaper than comparing them as words. */
export const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

/** Names in Spanish order (á next to a). One collator for all: building one per comparison is slow. */
export const byName = new Intl.Collator('es').compare
