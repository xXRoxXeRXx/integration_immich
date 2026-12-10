/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/**
 * Date filter of the search: presets and a custom range, turned into the
 * `takenAfter` (inclusive) / `takenBefore` (exclusive) instants sent to Immich.
 * All ranges are whole days in the user's local time zone.
 */

export const DATE_PRESETS = ['this-year', 'last-year', 'last-30-days', 'custom']

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/

/**
 * Local midnight of a `YYYY-MM-DD` day, or null if it is not a real date.
 *
 * @param {string} value e.g. '2024-05-31'
 * @return {Date|null}
 */
export function parseDay(value) {
	const match = ISO_DAY.exec(String(value ?? ''))
	if (!match) return null
	const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
	const date = new Date(year, month - 1, day)
	if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null
	return date
}

/**
 * `YYYY-MM-DD` of a date in local time.
 *
 * @param {Date} date the date
 * @return {string}
 */
export function formatDay(date) {
	const pad = n => String(n).padStart(2, '0')
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function startOfDay(date) {
	return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

function addDays(date, days) {
	return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

/**
 * The time range of a date filter, as instants for Immich.
 *
 * @param {string} preset one of DATE_PRESETS
 * @param {{from?: string, to?: string}} custom days of a custom range (inclusive, `YYYY-MM-DD`; either may be missing)
 * @param {Date} now the current time (for the presets)
 * @return {{takenAfter?: string, takenBefore?: string}} ISO-8601 instants (UTC); empty if there is no valid range
 */
export function dateRange(preset, custom = {}, now = new Date()) {
	const today = startOfDay(now)
	let after = null
	let before = null
	switch (preset) {
	case 'this-year':
		after = new Date(today.getFullYear(), 0, 1)
		before = new Date(today.getFullYear() + 1, 0, 1)
		break
	case 'last-year':
		after = new Date(today.getFullYear() - 1, 0, 1)
		before = new Date(today.getFullYear(), 0, 1)
		break
	case 'last-30-days':
		// today and the 29 days before it
		after = addDays(today, -29)
		before = addDays(today, 1)
		break
	case 'custom': {
		const from = parseDay(custom.from)
		const to = parseDay(custom.to)
		after = from
		before = to ? addDays(to, 1) : null
		if (after && before && after >= before) {
			// swapped days: take the range between them
			after = parseDay(custom.to)
			before = addDays(from, 1)
		}
		break
	}
	}
	const range = {}
	if (after) range.takenAfter = after.toISOString()
	if (before) range.takenBefore = before.toISOString()
	return range
}
