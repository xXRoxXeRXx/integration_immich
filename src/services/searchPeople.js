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

/**
 * Orders the options of a list by what is in the photos matching the filters.
 * Nobody is left out: first the values in those photos (most frequent first,
 * with `count`), then everything else. If all matching photos were counted
 * (`complete`), everything else is certainly not in them and gets
 * `absent: true`; otherwise it is only further down.
 *
 * @param {Array<{id: string}>} options all options, in their usual order
 * @param {Array<{id: string, count: number}>} present values in the matches, most frequent first
 * @param {boolean} complete whether all matching photos were counted
 * @return {Array}
 */
export function rankOptions(options, present, complete) {
	const byId = new Map(options.map(option => [option.id, option]))
	const ranked = present.map(item => ({ ...(byId.get(item.id) ?? item), count: item.count }))
	const presentIds = new Set(ranked.map(item => item.id))
	const rest = options
		.filter(option => !presentIds.has(option.id))
		.map(option => complete ? { ...option, absent: true } : option)
	return [...ranked, ...rest]
}

/**
 * Folder counts with their subfolders: a picked folder also matches the photos in
 * its subfolders, so each folder of `folderIds` gets the photos of all folders
 * below it. Folders counted but not in `folderIds` keep their own count.
 *
 * @param {Array<{path: string, count: number}>} items photos per folder (the folder they are directly in)
 * @param {Set<string>} folderIds the folders of the list, as "/full/path/"
 * @return {Array<{id: string, path: string, count: number}>} most first
 */
export function rollUpFolderCounts(items, folderIds) {
	const counts = new Map()
	const add = (id, path, count) => {
		const entry = counts.get(id) ?? { id, path, count: 0 }
		entry.count += count
		counts.set(id, entry)
	}
	for (const { path, count } of items) {
		const full = '/' + String(path).replace(/^\/+|\/+$/g, '')
		add(`${full}/`, full, count)
		// every parent folder that is in the list
		let i = full.lastIndexOf('/')
		while (i > 0) {
			const parent = full.slice(0, i)
			if (folderIds.has(`${parent}/`)) add(`${parent}/`, parent, count)
			i = parent.lastIndexOf('/')
		}
	}
	return [...counts.values()].sort((a, b) => b.count - a.count)
}

/**
 * Like rankOptions() for the people picker: in the matches, named people come
 * before unnamed ones.
 *
 * @param {Array<{id: string, name: string}>} options all people, in Immich's order
 * @param {Array<{id: string, name: string, count: number}>} present people in the matches, most frequent first
 * @param {boolean} complete whether all matching photos were counted
 * @return {Array}
 */
export function rankPeople(options, present, complete) {
	const ordered = [...present.filter(p => p.name), ...present.filter(p => !p.name)]
	return rankOptions(options, ordered, complete)
}
