/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Pure helpers for the timeline grouping modes (year / month / day), shared
 * by TimelineView and covered by tests/frontend/timelineGrouping.test.js.
 *
 * The Immich timeline API returns month buckets (timeBucket + count) and the
 * assets of one bucket on demand. The day view therefore groups the loaded
 * assets of a bucket by their local date on the client; no extra request.
 */

/** Grouping modes offered by the timeline. 'day' is the default view. */
export const TIMELINE_GROUPINGS = ['year', 'month', 'day']

/** Layouts inside the day view: headers per day, or one flat grid. */
export const DAY_LAYOUTS = ['grouped', 'flat']

/** The date an asset belongs to: local date first, then the file/exif dates. */
export function assetDateValue(asset) {
	return asset?.localDateTime || asset?.fileCreatedAt || asset?.exifInfo?.dateTimeOriginal || null
}

/**
 * Local calendar day of an asset as 'YYYY-MM-DD', or null without a date.
 * Uses the local (viewer) day, matching the Lightbox/PhotoGrid date display.
 */
export function assetDayKey(asset) {
	const raw = assetDateValue(asset)
	if (!raw) return null
	const date = new Date(raw)
	if (Number.isNaN(date.getTime())) return null
	const month = String(date.getMonth() + 1).padStart(2, '0')
	const day = String(date.getDate()).padStart(2, '0')
	return `${date.getFullYear()}-${month}-${day}`
}

/**
 * Group one month bucket's assets by day, newest first.
 * Assets without a usable date go to one trailing group with dayKey null.
 * The images inside a day keep their incoming order (Immich: newest first).
 *
 * @param {Array} assets assets of one bucket
 * @return {Array<{dayKey: ?string, assets: Array}>} at least one group (possibly empty)
 */
export function groupAssetsByDay(assets) {
	const list = Array.isArray(assets) ? assets : []
	const byDay = new Map()
	const undated = []
	for (const asset of list) {
		const key = assetDayKey(asset)
		if (key === null) {
			undated.push(asset)
		} else {
			if (!byDay.has(key)) byDay.set(key, [])
			byDay.get(key).push(asset)
		}
	}
	const groups = [...byDay.entries()]
		.sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
		.map(([dayKey, dayAssets]) => ({ dayKey, assets: dayAssets }))
	if (undated.length > 0 || groups.length === 0) {
		groups.push({ dayKey: null, assets: undated })
	}
	return groups
}

/**
 * The year overview from the month buckets the timeline already has: one card
 * per year, newest first, with photo count, the months that have photos and
 * the cover bucket (the newest month of that year, whose first photo becomes
 * the card image). No extra request is needed for the counts — the bucket
 * list carries both values.
 *
 * @param {Array<{timeBucket: string, count: number}>} buckets month buckets
 * @return {Array<{year: number, count: number, coverTimeBucket: string, months: Array<{timeBucket: string, count: number}>}>}
 */
export function summarizeBucketsByYear(buckets) {
	const list = Array.isArray(buckets) ? buckets : []
	const byYear = new Map()
	for (const bucket of list) {
		const date = new Date(bucket?.timeBucket)
		if (Number.isNaN(date.getTime())) continue
		const year = date.getFullYear()
		if (!byYear.has(year)) byYear.set(year, { year, count: 0, coverTimeBucket: bucket.timeBucket, months: [] })
		const row = byYear.get(year)
		const count = Math.max(0, Number(bucket.count) || 0)
		row.count += count
		row.months.push({ timeBucket: bucket.timeBucket, count })
	}
	return [...byYear.values()].sort((a, b) => b.year - a.year)
}

/** Index of the bucket whose month contains the scroll offset (helper for jump-to-month). */
export function findBucketIndexForTimeBucket(buckets, timeBucket) {
	const list = Array.isArray(buckets) ? buckets : []
	return list.findIndex(bucket => bucket?.timeBucket === timeBucket)
}

/** Clamp any stored value to a known grouping mode; unknown means the default 'day'. */
export function normalizeTimelineGrouping(value) {
	return TIMELINE_GROUPINGS.includes(value) ? value : 'day'
}

/** Clamp any stored value to a known day layout; unknown means 'grouped'. */
export function normalizeDayLayout(value) {
	return DAY_LAYOUTS.includes(value) ? value : 'grouped'
}
