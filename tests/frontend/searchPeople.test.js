/** @vitest-environment node */
import { describe, expect, it } from 'vitest'
import { UNNAMED_TERMS, asksForUnnamed, filterPeople, normalize, parseTerms } from '../../src/services/searchPeople.js'

const terms = [...UNNAMED_TERMS, ...parseTerms('unbenannt, unbekannt, ohne Namen, nicht identifiziert')]

describe('asksForUnnamed', () => {
	it('matches the start of a term, in English or the user\'s language', () => {
		expect(asksForUnnamed('unn', terms)).toBe(true)
		expect(asksForUnnamed('Unknown', terms)).toBe(true)
		expect(asksForUnnamed('nameless', terms)).toBe(true)
		expect(asksForUnnamed('unbek', terms)).toBe(true)
		expect(asksForUnnamed('ohne', terms)).toBe(true)
	})

	it('matches text that starts with a term', () => {
		expect(asksForUnnamed('unknown person', terms)).toBe(true)
	})

	it('needs at least three letters and ignores other words', () => {
		expect(asksForUnnamed('un', terms)).toBe(false)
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
