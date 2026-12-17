/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { getCanonicalLocale, translate as t, translatePlural as n } from '@nextcloud/l10n'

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
 * @return {string} the day of the memory, or '' if unknown
 */
export function memoryDay(memory) {
	const date = new Date(memory.memoryAt)
	if (!memory.memoryAt || Number.isNaN(date.getTime())) return ''
	// Immich stores the day as midnight UTC
	return new Intl.DateTimeFormat(getCanonicalLocale(), { dateStyle: 'long', timeZone: 'UTC' }).format(date)
}

/**
 * @param {object} memory
 * @return {string} e.g. "5 years ago" or "Anna's birthday"
 */
export function memoryTitle(memory) {
	if (memory.type === 'birthday' && memory.data?.personName) {
		// Vue escapes the text; escaping it here too would show e.g. "O&#39;Brien"
		return t('integration_immich', '{name}\'s birthday', { name: memory.data.personName }, { escape: false, sanitize: false })
	}
	const years = yearsAgo(memory)
	if (years !== null) {
		return n('integration_immich', '{count} year ago', '{count} years ago', years, { count: years })
	}
	return memoryDay(memory)
}
