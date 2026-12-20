import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { formatTimeBucket, formatTimeBucketMonth, groupBucketsByYear } from '../../src/services/timeBuckets.js'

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
