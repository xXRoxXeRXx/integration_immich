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
