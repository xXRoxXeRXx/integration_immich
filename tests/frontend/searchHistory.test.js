import { beforeEach, describe, expect, it, vi } from 'vitest'

const store = vi.hoisted(() => new Map())
vi.mock('../../src/services/storage.js', () => ({
	appStorage: {
		getItem: key => store.get(key) ?? null,
		setItem: (key, value) => store.set(key, value),
		removeItem: key => store.delete(key),
	},
}))

import {
	MAX_RECENT_SEARCHES,
	addRecentSearch,
	loadRecentSearches,
	matchingRecentSearches,
	removeRecentSearch,
	saveRecentSearches,
} from '../../src/services/searchHistory.js'

describe('recent searches', () => {
	beforeEach(() => store.clear())

	it('puts a new term in front and keeps only the newest ones', () => {
		let list = []
		for (let i = 1; i <= MAX_RECENT_SEARCHES + 2; i++) list = addRecentSearch(list, `term ${i}`)
		expect(list).toHaveLength(MAX_RECENT_SEARCHES)
		expect(list[0]).toBe(`term ${MAX_RECENT_SEARCHES + 2}`)
		expect(list).not.toContain('term 1')
	})

	it('moves a repeated term to the front, ignoring case, and trims it', () => {
		const list = addRecentSearch(['beach', 'Snow'], '  snow ')
		expect(list).toEqual(['snow', 'beach'])
	})

	it('ignores empty and overlong terms', () => {
		expect(addRecentSearch(['a'], '   ')).toEqual(['a'])
		expect(addRecentSearch(['a'], 'x'.repeat(501))).toEqual(['a'])
	})

	it('removes one entry', () => {
		expect(removeRecentSearch(['a', 'b', 'c'], 'b')).toEqual(['a', 'c'])
	})

	it('filters by the typed text, case-insensitively', () => {
		const list = ['Dog in the park', 'beach', 'dogs']
		expect(matchingRecentSearches(list, 'DOG')).toEqual(['Dog in the park', 'dogs'])
		expect(matchingRecentSearches(list, ' ')).toEqual(list)
	})

	it('saves and loads the list, and drops broken entries', () => {
		saveRecentSearches(['a', 'b'])
		expect(loadRecentSearches()).toEqual(['a', 'b'])
		store.set('recent_searches', JSON.stringify(['ok', 3, '', null]))
		expect(loadRecentSearches()).toEqual(['ok'])
		store.set('recent_searches', '{not json')
		expect(loadRecentSearches()).toEqual([])
		saveRecentSearches([])
		expect(store.has('recent_searches')).toBe(false)
	})
})
