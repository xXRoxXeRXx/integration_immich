/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { appStorage } from './storage.js'

/**
 * Recent searches, as in Immich: the last few descriptions the user searched
 * for, newest first, kept in the browser only.
 */

export const MAX_RECENT_SEARCHES = 5
const STORAGE_KEY = 'recent_searches'
const MAX_TERM_LENGTH = 500 // same limit as the backend

/**
 * The list with `term` in front; the same term in other case is replaced.
 *
 * @param {string[]} list recent searches, newest first
 * @param {string} term the searched text
 * @return {string[]}
 */
export function addRecentSearch(list, term) {
	const value = String(term ?? '').trim()
	if (value === '' || value.length > MAX_TERM_LENGTH) return list
	const lower = value.toLowerCase()
	return [value, ...list.filter(item => item.toLowerCase() !== lower)].slice(0, MAX_RECENT_SEARCHES)
}

/**
 * @param {string[]} list recent searches
 * @param {string} term the entry to remove
 * @return {string[]}
 */
export function removeRecentSearch(list, term) {
	return list.filter(item => item !== term)
}

/**
 * The entries containing the typed text (all of them for an empty text).
 *
 * @param {string[]} list recent searches
 * @param {string} text typed text
 * @return {string[]}
 */
export function matchingRecentSearches(list, text) {
	const lower = String(text ?? '').trim().toLowerCase()
	return lower === '' ? list : list.filter(item => item.toLowerCase().includes(lower))
}

/** @return {string[]} the stored list; empty if there is none or it is unreadable */
export function loadRecentSearches() {
	try {
		const list = JSON.parse(appStorage.getItem(STORAGE_KEY) ?? '[]')
		return Array.isArray(list)
			? list.filter(item => typeof item === 'string' && item.trim() !== '').slice(0, MAX_RECENT_SEARCHES)
			: []
	} catch (e) {
		return []
	}
}

/** @param {string[]} list recent searches to keep */
export function saveRecentSearches(list) {
	try {
		if (list.length === 0) appStorage.removeItem(STORAGE_KEY)
		else appStorage.setItem(STORAGE_KEY, JSON.stringify(list))
	} catch (e) {
		// e.g. storage full or disabled: the list then lasts until the page is left
	}
}
