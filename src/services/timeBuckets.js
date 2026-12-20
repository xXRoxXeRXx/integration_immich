/**
 * Immich time bucket keys are midnight UTC on the first day of the month
 * (e.g. 2026-12-01T00:00:00.000Z). Format them in UTC: in the browser's
 * local zone, any negative offset rolls them back into the previous month.
 *
 * @param {string} timeBucket bucket key as returned by the Immich API
 * @param {string} [locale] BCP 47 locale; defaults to the browser locale
 * @return {string} e.g. "December 2026"
 */
export function formatTimeBucket(timeBucket, locale = undefined) {
	return new Date(timeBucket).toLocaleDateString(locale, {
		year: 'numeric',
		month: 'long',
		timeZone: 'UTC',
	})
}

/**
 * Format only the localized month name of a monthly Immich time bucket in UTC.
 *
 * @param {string} timeBucket bucket key as returned by the Immich API
 * @param {string} [locale] BCP 47 locale; defaults to the browser locale
 * @return {string} e.g. "December"
 */
export function formatTimeBucketMonth(timeBucket, locale = undefined) {
	return new Date(timeBucket).toLocaleDateString(locale, {
		month: 'long',
		timeZone: 'UTC',
	})
}

/**
 * Parse a monthly Immich time bucket key into its UTC year and 1-based month.
 *
 * @param {string} timeBucket bucket key as returned by the Immich API
 * @return {{ year: number, month: number, monthPadded: string } | null}
 */
export function parseTimeBucket(timeBucket) {
	if (typeof timeBucket !== 'string' || !timeBucket) return null
	const date = new Date(timeBucket)
	if (Number.isNaN(date.getTime())) return null
	const year = date.getUTCFullYear()
	const month = date.getUTCMonth() + 1
	return {
		year,
		month,
		monthPadded: String(month).padStart(2, '0'),
	}
}

/**
 * Group monthly timeline buckets by UTC year, sorted newest year and newest month first.
 * Empty buckets (count <= 0) and years without photos are omitted.
 *
 * @param {Array<{ timeBucket: string, count: number }>} buckets
 * @return {Array<{
 *   year: number,
 *   count: number,
 *   months: Array<{ year: number, month: number, monthPadded: string, timeBucket: string, count: number }>
 * }>}
 */
export function groupBucketsByYear(buckets) {
	if (!Array.isArray(buckets)) return []

	const yearsMap = new Map()

	for (const bucket of buckets) {
		if (!bucket || typeof bucket.count !== 'number' || bucket.count <= 0) continue
		const parsed = parseTimeBucket(bucket.timeBucket)
		if (!parsed) continue

		let yearEntry = yearsMap.get(parsed.year)
		if (!yearEntry) {
			yearEntry = { year: parsed.year, count: 0, months: [] }
			yearsMap.set(parsed.year, yearEntry)
		}

		yearEntry.count += bucket.count
		yearEntry.months.push({
			year: parsed.year,
			month: parsed.month,
			monthPadded: parsed.monthPadded,
			timeBucket: bucket.timeBucket,
			count: bucket.count,
		})
	}

	const years = Array.from(yearsMap.values())
	years.sort((a, b) => b.year - a.year)
	for (const yearEntry of years) {
		yearEntry.months.sort((a, b) => b.month - a.month)
	}
	return years
}
