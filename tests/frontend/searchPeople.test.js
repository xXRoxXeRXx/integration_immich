/** @vitest-environment node */
import { describe, expect, it } from 'vitest'
import { UNNAMED_TERMS, asksForUnnamed, filterPeople, normalize, parseTerms, rankOptions, rankPeople, rollUpFolderCounts } from '../../src/services/searchPeople.js'

const terms = [...UNNAMED_TERMS, ...parseTerms('unbenannt, unbekannt, ohne Namen, nicht identifiziert')]

describe('asksForUnnamed', () => {
	it('matches the start of a term, in English or the user\'s language', () => {
		expect(asksForUnnamed('unna', terms)).toBe(true)
		expect(asksForUnnamed('Unknown', terms)).toBe(true)
		expect(asksForUnnamed('nameless', terms)).toBe(true)
		expect(asksForUnnamed('unbek', terms)).toBe(true)
		expect(asksForUnnamed('ohne', terms)).toBe(true)
	})

	it('matches text that starts with a term', () => {
		expect(asksForUnnamed('unknown person', terms)).toBe(true)
	})

	it('needs at least four letters and ignores other words', () => {
		expect(asksForUnnamed('un', terms)).toBe(false)
		// The start of ordinary names: Namika, Unity, Anouk
		expect(asksForUnnamed('Nam', terms)).toBe(false)
		expect(asksForUnnamed('uni', terms)).toBe(false)
		expect(asksForUnnamed('ano', terms)).toBe(false)
		expect(asksForUnnamed('anna', terms)).toBe(false)
	})
})

describe('filterPeople', () => {
	const options = [
		{ id: 'a', name: 'Anna' },
		{ id: 'b', name: 'Jörg' },
		{ id: 'c', name: '' },
		{ id: 'd', name: '' },
	]

	it('keeps everything without text', () => {
		expect(filterPeople(options, '', terms)).toBe(options)
	})

	it('finds names, ignoring case and accents', () => {
		expect(filterPeople(options, 'jorg', terms).map(o => o.id)).toEqual(['b'])
		expect(filterPeople(options, 'AN', terms).map(o => o.id)).toEqual(['a'])
	})

	it('lists unnamed people when asked for them', () => {
		expect(filterPeople(options, 'unknown', terms).map(o => o.id)).toEqual(['c', 'd'])
		expect(filterPeople(options, 'unbenannt', terms).map(o => o.id)).toEqual(['c', 'd'])
	})
})

describe('normalize', () => {
	it('drops accents, case and spaces around', () => {
		expect(normalize('  Éva ')).toBe('eva')
	})
})

describe('rankPeople', () => {
	const all = [
		{ id: 'a', name: 'Anna' },
		{ id: 'r', name: 'Ruut' },
		{ id: 'b', name: 'Ben' },
		{ id: 'u1', name: '' },
	]
	const present = [
		{ id: 'u2', name: '', count: 9 }, // not in the people list Immich sent (it sends 500 at most)
		{ id: 'r', name: 'Ruut', count: 6 },
		{ id: 'a', name: 'Anna', count: 5 },
	]

	it('puts the people in the matches first, named before unnamed, and keeps everyone', () => {
		expect(rankPeople(all, present, false)).toEqual([
			{ id: 'r', name: 'Ruut', count: 6 },
			{ id: 'a', name: 'Anna', count: 5 },
			{ id: 'u2', name: '', count: 9 },
			{ id: 'b', name: 'Ben' },
			{ id: 'u1', name: '' },
		])
	})

	it('marks the others as absent only when all matches were counted', () => {
		const ranked = rankPeople(all, present, true)
		expect(ranked.map(p => p.id)).toEqual(['r', 'a', 'u2', 'b', 'u1'])
		expect(ranked.filter(p => p.absent).map(p => p.id)).toEqual(['b', 'u1'])
	})

	it('keeps the order of everyone when nobody is in the matches', () => {
		expect(rankPeople(all, [], true).map(p => p.id)).toEqual(['a', 'r', 'b', 'u1'])
	})
})

describe('rankOptions', () => {
	const cameras = [{ id: 'g|7', label: 'Google Pixel 7' }, { id: 'g|9a', label: 'Google Pixel 9a' }, { id: 'c|5d', label: 'Canon EOS 5D' }]

	it('puts the values in the matches first and keeps the rest', () => {
		const ranked = rankOptions(cameras, [{ id: 'g|9a', label: 'x', count: 3 }, { id: 'n|1', label: 'New', count: 1 }], true)
		expect(ranked).toEqual([
			{ id: 'g|9a', label: 'Google Pixel 9a', count: 3 },
			{ id: 'n|1', label: 'New', count: 1 },
			{ id: 'g|7', label: 'Google Pixel 7', absent: true },
			{ id: 'c|5d', label: 'Canon EOS 5D', absent: true },
		])
	})
})

describe('rollUpFolderCounts', () => {
	const list = new Set(['/lib/2025/', '/lib/2025/Summer/', '/lib/DCIM/'])

	it('counts the photos of subfolders for the folders in the list', () => {
		const counted = rollUpFolderCounts([{ path: '/lib/2025/Summer', count: 4 }, { path: '/lib/2025', count: 1 }], list)
		expect(counted).toEqual([
			{ id: '/lib/2025/', path: '/lib/2025', count: 5 },
			{ id: '/lib/2025/Summer/', path: '/lib/2025/Summer', count: 4 },
		])
	})

	it('marks a parent folder present even without photos of its own', () => {
		const counted = rollUpFolderCounts([{ path: '/lib/2025/Summer', count: 2 }], list)
		expect(counted.map(x => x.id)).toEqual(['/lib/2025/Summer/', '/lib/2025/'])
	})

	it('keeps folders that are not in the list, without adding their parents', () => {
		expect(rollUpFolderCounts([{ path: '/other/x', count: 1 }], list)).toEqual([{ id: '/other/x/', path: '/other/x', count: 1 }])
	})
})
