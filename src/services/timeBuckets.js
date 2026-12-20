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

/**
 * Find the non-empty month bucket entry matching a UTC year and 1-based month.
 *
 * @param {Array<{ timeBucket: string, count: number }>} buckets
 * @param {number} year
 * @param {number} month 1-based month (1–12)
 * @return {{ year: number, month: number, monthPadded: string, timeBucket: string, count: number } | null}
 */
export function findMonthBucket(buckets, year, month) {
	const yearGroup = groupBucketsByYear(buckets).find(entry => entry.year === year)
	if (!yearGroup) return null
	return yearGroup.months.find(entry => entry.month === month) ?? null
}

/**
 * Find the previous (older) and next (newer) non-empty month buckets relative
 * to a given UTC year and 1-based month, skipping empty months and crossing
 * year boundaries.
 *
 * @param {Array<{ timeBucket: string, count: number }>} buckets
 * @param {number} year
 * @param {number} month 1-based month (1–12)
 * @return {{
 *   previous: { year: number, month: number, monthPadded: string, timeBucket: string, count: number } | null,
 *   next: { year: number, month: number, monthPadded: string, timeBucket: string, count: number } | null,
 * }}
 */
export function findAdjacentMonthBuckets(buckets, year, month) {
	const years = groupBucketsByYear(buckets)
	if (years.length === 0 || !Number.isInteger(year) || !Number.isInteger(month)) {
		return { previous: null, next: null }
	}

	// Flatten newest-first: index i - 1 is newer (next), index i + 1 is older (previous)
	const targetKey = year * 12 + month
	let previous = null
	let next = null

	for (const yearEntry of years) {
		for (const entry of yearEntry.months) {
			const entryKey = entry.year * 12 + entry.month
			if (entryKey > targetKey) {
				next = entry
			} else if (entryKey < targetKey) {
				previous = entry
				return { previous, next }
			}
		}
	}

	return { previous, next }
}
