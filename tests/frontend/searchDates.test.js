/** @vitest-environment node */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dateRange, formatDay, parseDay } from '../../src/services/searchDates.js'

// Ranges are local days; run in a time zone east of UTC, where UTC midnight
// would put a photo taken just after New Year into the previous year.
let previousTz
beforeAll(() => {
	previousTz = process.env.TZ
	process.env.TZ = 'Europe/Helsinki'
})
afterAll(() => {
	if (previousTz === undefined) delete process.env.TZ
	else process.env.TZ = previousTz
})

const now = () => new Date(2026, 11, 10, 15, 30) // 10 Dec 2026, 15:30 local

describe('dateRange', () => {
	it('this year starts and ends at local midnight', () => {
		expect(dateRange('this-year', {}, now())).toEqual({
			takenAfter: '2025-12-31T22:00:00.000Z',
			takenBefore: '2026-12-31T22:00:00.000Z',
		})
	})

	it('last year', () => {
		expect(dateRange('last-year', {}, now())).toEqual({
			takenAfter: '2024-12-31T22:00:00.000Z',
			takenBefore: '2025-12-31T22:00:00.000Z',
		})
	})

	it('last 30 days are today and the 29 days before', () => {
		expect(dateRange('last-30-days', {}, now())).toEqual({
			takenAfter: '2026-11-10T22:00:00.000Z',
			takenBefore: '2026-12-10T22:00:00.000Z',
		})
	})

	it('last 30 days across a daylight saving change stay whole local days', () => {
		// 2026-10-25: Finland goes back from UTC+3 to UTC+2
		expect(dateRange('last-30-days', {}, new Date(2026, 10, 5, 9))).toEqual({
			takenAfter: '2026-10-06T21:00:00.000Z',
			takenBefore: '2026-11-05T22:00:00.000Z',
		})
	})

	it('a custom range includes both days', () => {
		expect(dateRange('custom', { from: '2024-05-01', to: '2024-05-31' }, now())).toEqual({
			takenAfter: '2024-04-30T21:00:00.000Z',
			takenBefore: '2024-05-31T21:00:00.000Z',
		})
	})

	it('a custom range with swapped days is put in order', () => {
		expect(dateRange('custom', { from: '2024-05-31', to: '2024-05-01' }, now())).toEqual({
			takenAfter: '2024-04-30T21:00:00.000Z',
			takenBefore: '2024-05-31T21:00:00.000Z',
		})
	})

	it('a custom range may be open on one side', () => {
		expect(dateRange('custom', { from: '2024-05-01' }, now())).toEqual({ takenAfter: '2024-04-30T21:00:00.000Z' })
		expect(dateRange('custom', { to: '2024-05-31' }, now())).toEqual({ takenBefore: '2024-05-31T21:00:00.000Z' })
	})

	it('ignores invalid days and unknown presets', () => {
		expect(dateRange('custom', { from: '2024-02-30', to: 'x' }, now())).toEqual({})
		expect(dateRange('next-year', {}, now())).toEqual({})
	})
})

describe('parseDay / formatDay', () => {
	it('round-trips a local day', () => {
		expect(formatDay(parseDay('2024-01-01'))).toBe('2024-01-01')
	})

	it('rejects malformed or impossible days', () => {
		expect(parseDay('2024-1-1')).toBeNull()
		expect(parseDay('2023-02-29')).toBeNull()
		expect(parseDay(undefined)).toBeNull()
	})
})
