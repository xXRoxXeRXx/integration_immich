/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/**
 * Options of the people picker in the search.
 *
 * Unnamed people are listed after the named ones, so with the picker's limit
 * they show up when the list is short, or when the typed text asks for them
 * ("unnamed", "unknown", … or a translation of these).
 */

/** Words that ask for unnamed people, in English; translations are added by the view. */
export const UNNAMED_TERMS = ['unnamed', 'unknown', 'no name', 'nameless', 'unidentified', 'anonymous', 'unlabeled', 'unlabelled']

/**
 * Typed text shorter than this never asks for unnamed people: the first three
 * letters of the terms start many names ("Nam…", "Uni…", "Ano…").
 */
const MIN_UNNAMED_QUERY = 4

/**
 * Lower case, without accents and surrounding spaces.
 *
 * @param {string} text the text
 * @return {string}
 */
export function normalize(text) {
	return String(text ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
}

/**
 * Terms from a comma-separated list (a translated string).
 *
 * @param {string} list e.g. 'unbenannt, unbekannt'
 * @return {string[]}
 */
export function parseTerms(list) {
	return String(list ?? '').split(',').map(normalize).filter(Boolean)
}

/**
 * Whether the typed text asks for unnamed people: it is the start of one of
 * the terms ("unkn") or starts with one ("unknown person").
 *
 * @param {string} search typed text
 * @param {string[]} terms normalised terms
 * @return {boolean}
 */
export function asksForUnnamed(search, terms) {
	const q = normalize(search)
	if (q.length < MIN_UNNAMED_QUERY) return false
	return terms.some(term => term.startsWith(q) || q.startsWith(term))
}

/**
 * The options matching the typed text: named people whose name contains it,
 * and all unnamed people if it asks for them. The order is kept.
 *
 * @param {Array<{name: string}>} options picker options ('' = unnamed)
 * @param {string} search typed text
 * @param {string[]} terms normalised terms for unnamed people
 * @return {Array}
 */
export function filterPeople(options, search, terms) {
	const q = normalize(search)
	if (q === '') return options
	const unnamed = asksForUnnamed(q, terms)
	return options.filter(option => option.name ? normalize(option.name).includes(q) : unnamed)
}
