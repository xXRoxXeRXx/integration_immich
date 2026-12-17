/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/**
 * How many years ago an "on this day" memory was. Immich sends the calendar year, not a count.
 * For a birthday the year is the one of birth, so there is no such count.
 *
 * @param {object} memory
 * @param {Date} now
 * @return {number|null}
 */
export function yearsAgo(memory, now = new Date()) {
	const years = now.getFullYear() - Number(memory.data?.year)
	return memory.type === 'on_this_day' && years > 0 ? years : null
}

/**
 * @param {object} memory
 * @param {string} locale
 * @return {string} the day of the memory, or '' if unknown
 */
export function memoryDay(memory, locale) {
	const date = new Date(memory.memoryAt)
	if (!memory.memoryAt || Number.isNaN(date.getTime())) return ''
	// Immich stores the day as midnight UTC
	return new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(date)
}
