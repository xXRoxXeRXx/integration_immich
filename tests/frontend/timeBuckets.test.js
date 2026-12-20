import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
	buildTimeBucketKey,
	findAdjacentMonthBuckets,
	findMonthBucket,
	formatTimeBucket,
	formatTimeBucketMonth,
	groupBucketsByYear,
	isValidYearParam,
} from '../../src/services/timeBuckets.js'

describe('formatTimeBucket', () => {
	let originalTz

	beforeEach(() => {
		originalTz = process.env.TZ
	})

	afterEach(() => {
		if (originalTz === undefined) delete process.env.TZ
		else process.env.TZ = originalTz
	})

	it.each(['America/New_York', 'America/Los_Angeles', 'Pacific/Honolulu', 'Asia/Tokyo', 'UTC'])(
		'labels the bucket with its UTC month in %s',
		(tz) => {
			process.env.TZ = tz
			expect(formatTimeBucket('2026-12-01T00:00:00.000Z', 'en-US')).toBe('December 2026')
			expect(formatTimeBucket('2026-01-01T00:00:00.000Z', 'en-US')).toBe('January 2026')
		},
	)

	it('accepts date-only bucket keys', () => {
		process.env.TZ = 'America/New_York'
		expect(formatTimeBucket('2026-12-01', 'en-US')).toBe('December 2026')
	})
})

describe('formatTimeBucketMonth', () => {
	let originalTz

	beforeEach(() => {
		originalTz = process.env.TZ
	})

	afterEach(() => {
		if (originalTz === undefined) delete process.env.TZ
		else process.env.TZ = originalTz
	})

	it.each(['America/New_York', 'America/Los_Angeles', 'Pacific/Honolulu', 'Asia/Tokyo', 'UTC'])(
		'formats only the UTC month name in %s without timezone rollover',
		(tz) => {
			process.env.TZ = tz
			expect(formatTimeBucketMonth('2026-12-01T00:00:00.000Z', 'en-US')).toBe('December')
			expect(formatTimeBucketMonth('2026-01-01T00:00:00.000Z', 'en-US')).toBe('January')
		},
	)

	it('respects the requested locale', () => {
		process.env.TZ = 'America/New_York'
		expect(formatTimeBucketMonth('2026-05-01T00:00:00.000Z', 'de-DE')).toBe('Mai')
		expect(formatTimeBucketMonth('2026-03-01T00:00:00.000Z', 'fr-FR')).toBe('mars')
	})
})

describe('groupBucketsByYear', () => {
	let originalTz

	beforeEach(() => {
		originalTz = process.env.TZ
	})

	afterEach(() => {
		if (originalTz === undefined) delete process.env.TZ
		else process.env.TZ = originalTz
	})

	it('groups monthly buckets into years with total counts, newest year and month first', () => {
		const buckets = [
			{ timeBucket: '2024-03-01T00:00:00.000Z', count: 5 },
			{ timeBucket: '2026-01-01T00:00:00.000Z', count: 2 },
			{ timeBucket: '2024-11-01T00:00:00.000Z', count: 7 },
			{ timeBucket: '2026-12-01T00:00:00.000Z', count: 10 },
		]

		expect(groupBucketsByYear(buckets)).toEqual([
			{
				year: 2026,
				count: 12,
				months: [
					{ year: 2026, month: 12, monthPadded: '12', timeBucket: '2026-12-01T00:00:00.000Z', count: 10 },
					{ year: 2026, month: 1, monthPadded: '01', timeBucket: '2026-01-01T00:00:00.000Z', count: 2 },
				],
			},
			{
				year: 2024,
				count: 12,
				months: [
					{ year: 2024, month: 11, monthPadded: '11', timeBucket: '2024-11-01T00:00:00.000Z', count: 7 },
					{ year: 2024, month: 3, monthPadded: '03', timeBucket: '2024-03-01T00:00:00.000Z', count: 5 },
				],
			},
		])
	})

	it('omits empty buckets and years whose buckets are all empty', () => {
		const buckets = [
			{ timeBucket: '2026-05-01T00:00:00.000Z', count: 0 },
			{ timeBucket: '2025-08-01T00:00:00.000Z', count: 4 },
			{ timeBucket: '2025-07-01T00:00:00.000Z', count: 0 },
			{ timeBucket: '2024-01-01T00:00:00.000Z', count: -1 },
		]

		expect(groupBucketsByYear(buckets)).toEqual([
			{
				year: 2025,
				count: 4,
				months: [
					{ year: 2025, month: 8, monthPadded: '08', timeBucket: '2025-08-01T00:00:00.000Z', count: 4 },
				],
			},
		])
	})

	it.each(['America/New_York', 'America/Los_Angeles', 'Pacific/Honolulu', 'Asia/Tokyo', 'UTC'])(
		'derives UTC year and month in %s without rolling January 1st back to the previous year',
		(tz) => {
			process.env.TZ = tz
			const buckets = [
				{ timeBucket: '2026-01-01T00:00:00.000Z', count: 3 },
				{ timeBucket: '2025-12-01T00:00:00.000Z', count: 8 },
			]

			expect(groupBucketsByYear(buckets)).toEqual([
				{
					year: 2026,
					count: 3,
					months: [
						{ year: 2026, month: 1, monthPadded: '01', timeBucket: '2026-01-01T00:00:00.000Z', count: 3 },
					],
				},
				{
					year: 2025,
					count: 8,
					months: [
						{ year: 2025, month: 12, monthPadded: '12', timeBucket: '2025-12-01T00:00:00.000Z', count: 8 },
					],
				},
			])
		},
	)

	it('returns an empty array for empty or invalid input', () => {
		expect(groupBucketsByYear([])).toEqual([])
		expect(groupBucketsByYear(null)).toEqual([])
		expect(groupBucketsByYear([{ timeBucket: 'not-a-date', count: 5 }])).toEqual([])
	})
})

describe('findMonthBucket', () => {
	it('finds the matching non-empty month bucket in UTC', () => {
		const buckets = [
			{ timeBucket: '2024-05-01T00:00:00.000Z', count: 4 },
			{ timeBucket: '2024-06-01T00:00:00.000Z', count: 0 },
		]

		expect(findMonthBucket(buckets, 2024, 5)).toEqual({
			year: 2024,
			month: 5,
			monthPadded: '05',
			timeBucket: '2024-05-01T00:00:00.000Z',
			count: 4,
		})
		expect(findMonthBucket(buckets, 2024, 6)).toBeNull()
		expect(findMonthBucket(buckets, 2024, 1)).toBeNull()
	})
})

describe('findAdjacentMonthBuckets', () => {
	let originalTz

	beforeEach(() => {
		originalTz = process.env.TZ
	})

	afterEach(() => {
		if (originalTz === undefined) delete process.env.TZ
		else process.env.TZ = originalTz
	})

	it('returns previous (older) and next (newer) non-empty months, skipping empty months', () => {
		const buckets = [
			{ timeBucket: '2024-01-01T00:00:00.000Z', count: 2 },
			{ timeBucket: '2024-03-01T00:00:00.000Z', count: 0 },
			{ timeBucket: '2024-05-01T00:00:00.000Z', count: 6 },
			{ timeBucket: '2024-08-01T00:00:00.000Z', count: 0 },
			{ timeBucket: '2024-11-01T00:00:00.000Z', count: 9 },
		]

		expect(findAdjacentMonthBuckets(buckets, 2024, 5)).toEqual({
			previous: { year: 2024, month: 1, monthPadded: '01', timeBucket: '2024-01-01T00:00:00.000Z', count: 2 },
			next: { year: 2024, month: 11, monthPadded: '11', timeBucket: '2024-11-01T00:00:00.000Z', count: 9 },
		})
	})

	it('crosses year boundaries and returns null at the oldest and newest ends', () => {
		const buckets = [
			{ timeBucket: '2025-02-01T00:00:00.000Z', count: 3 },
			{ timeBucket: '2024-12-01T00:00:00.000Z', count: 8 },
			{ timeBucket: '2023-10-01T00:00:00.000Z', count: 1 },
		]

		expect(findAdjacentMonthBuckets(buckets, 2024, 12)).toEqual({
			previous: { year: 2023, month: 10, monthPadded: '10', timeBucket: '2023-10-01T00:00:00.000Z', count: 1 },
			next: { year: 2025, month: 2, monthPadded: '02', timeBucket: '2025-02-01T00:00:00.000Z', count: 3 },
		})
		expect(findAdjacentMonthBuckets(buckets, 2023, 10)).toEqual({
			previous: null,
			next: { year: 2024, month: 12, monthPadded: '12', timeBucket: '2024-12-01T00:00:00.000Z', count: 8 },
		})
		expect(findAdjacentMonthBuckets(buckets, 2025, 2)).toEqual({
			previous: { year: 2024, month: 12, monthPadded: '12', timeBucket: '2024-12-01T00:00:00.000Z', count: 8 },
			next: null,
		})
	})

	it.each(['America/New_York', 'America/Los_Angeles', 'Pacific/Honolulu', 'Asia/Tokyo', 'UTC'])(
		'resolves adjacent months in UTC in %s without timezone rollover',
		(tz) => {
			process.env.TZ = tz
			const buckets = [
				{ timeBucket: '2026-01-01T00:00:00.000Z', count: 5 },
				{ timeBucket: '2025-12-01T00:00:00.000Z', count: 4 },
			]

			expect(findAdjacentMonthBuckets(buckets, 2026, 1)).toEqual({
				previous: { year: 2025, month: 12, monthPadded: '12', timeBucket: '2025-12-01T00:00:00.000Z', count: 4 },
				next: null,
			})
		},
	)

	it('returns nulls for empty or invalid inputs', () => {
		expect(findAdjacentMonthBuckets([], 2024, 5)).toEqual({ previous: null, next: null })
		expect(findAdjacentMonthBuckets(null, 2024, 5)).toEqual({ previous: null, next: null })
	})
})

describe('buildTimeBucketKey', () => {
	it('builds a midnight UTC ISO time bucket key with zero-padded year and month', () => {
		expect(buildTimeBucketKey(2024, 5)).toBe('2024-05-01T00:00:00.000Z')
		expect(buildTimeBucketKey(2026, 12)).toBe('2026-12-01T00:00:00.000Z')
		expect(buildTimeBucketKey(99, 1)).toBe('0099-01-01T00:00:00.000Z')
	})

	it('returns null for non-integer or out-of-range year or month', () => {
		expect(buildTimeBucketKey(0, 5)).toBeNull()
		expect(buildTimeBucketKey(2024, 0)).toBeNull()
		expect(buildTimeBucketKey(2024, 13)).toBeNull()
		expect(buildTimeBucketKey(2024.5, 5)).toBeNull()
		expect(buildTimeBucketKey('2024', 5)).toBeNull()
	})
})

describe('isValidYearParam', () => {
	it('accepts four-digit positive year strings and rejects invalid values', () => {
		expect(isValidYearParam('2024')).toBe(true)
		expect(isValidYearParam('0001')).toBe(true)
		expect(isValidYearParam('0000')).toBe(false)
		expect(isValidYearParam('24')).toBe(false)
		expect(isValidYearParam('20245')).toBe(false)
		expect(isValidYearParam('abcd')).toBe(false)
		expect(isValidYearParam(2024)).toBe(false)
		expect(isValidYearParam(null)).toBe(false)
	})
})
