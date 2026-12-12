/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { describe, it, expect } from 'vitest'
import {
	assetDayKey,
	groupAssetsByDay,
	summarizeBucketsByYear,
	normalizeTimelineGrouping,
	normalizeDayLayout,
	findBucketIndexForTimeBucket,
} from '../../src/services/timelineGrouping.js'

const asset = (id, extra = {}) => ({ id, ...extra })

describe('assetDayKey', () => {
	it('uses the local date first', () => {
		expect(assetDayKey(asset('a', { localDateTime: '2026-03-04T10:15:00', fileCreatedAt: '2026-01-01T00:00:00Z' }))).toBe('2026-03-04')
	})

	it('falls back to fileCreatedAt and exif date', () => {
		expect(assetDayKey(asset('a', { fileCreatedAt: '2026-03-04T23:30:00' }))).toBe('2026-03-04')
		expect(assetDayKey(asset('a', { exifInfo: { dateTimeOriginal: '2025-12-31T08:00:00' } }))).toBe('2025-12-31')
	})

	it('returns null without or with an invalid date', () => {
		expect(assetDayKey(asset('a'))).toBeNull()
		expect(assetDayKey(asset('a', { localDateTime: 'not-a-date' }))).toBeNull()
		expect(assetDayKey(null)).toBeNull()
	})
})

describe('groupAssetsByDay', () => {
	it('groups newest day first and keeps the order inside a day', () => {
		const groups = groupAssetsByDay([
			asset('1', { localDateTime: '2026-03-04T09:00:00' }),
			asset('2', { localDateTime: '2026-03-05T09:00:00' }),
			asset('3', { localDateTime: '2026-03-04T20:00:00' }),
		])
		expect(groups.map(g => g.dayKey)).toEqual(['2026-03-05', '2026-03-04'])
		expect(groups[1].assets.map(a => a.id)).toEqual(['1', '3'])
	})

	it('puts undated assets in one trailing group', () => {
		const groups = groupAssetsByDay([
			asset('x'),
			asset('1', { localDateTime: '2026-03-04T09:00:00' }),
			asset('y', { localDateTime: 'junk' }),
		])
		expect(groups.map(g => g.dayKey)).toEqual(['2026-03-04', null])
		expect(groups[1].assets.map(a => a.id)).toEqual(['x', 'y'])
	})

	it('returns one empty group for an empty bucket', () => {
		expect(groupAssetsByDay([])).toEqual([{ dayKey: null, assets: [] }])
		expect(groupAssetsByDay(undefined)).toEqual([{ dayKey: null, assets: [] }])
	})
})

describe('summarizeBucketsByYear', () => {
	it('sums counts per year and keeps the months', () => {
		const rows = summarizeBucketsByYear([
			{ timeBucket: '2026-03-01T00:00:00.000Z', count: 5 },
			{ timeBucket: '2026-01-01T00:00:00.000Z', count: 7 },
			{ timeBucket: '2025-12-01T00:00:00.000Z', count: 3 },
			{ timeBucket: 'not-a-date', count: 99 },
		])
		expect(rows).toHaveLength(2)
		expect(rows[0].year).toBe(2026)
		expect(rows[0].count).toBe(12)
		expect(rows[0].months).toHaveLength(2)
		expect(rows[1]).toMatchObject({ year: 2025, count: 3 })
		// The card cover comes from the newest month of the year (first in the
		// newest-first bucket list).
		expect(rows[0].coverTimeBucket).toBe('2026-03-01T00:00:00.000Z')
		expect(rows[1].coverTimeBucket).toBe('2025-12-01T00:00:00.000Z')
	})

	it('tolerates missing input', () => {
		expect(summarizeBucketsByYear([])).toEqual([])
		expect(summarizeBucketsByYear(undefined)).toEqual([])
	})
})

describe('normalizeTimelineGrouping', () => {
	it('keeps known modes and defaults unknown values to month', () => {
		expect(normalizeTimelineGrouping('year')).toBe('year')
		expect(normalizeTimelineGrouping('day')).toBe('day')
		expect(normalizeTimelineGrouping('month')).toBe('month')
		expect(normalizeTimelineGrouping('bogus')).toBe('day')
		expect(normalizeTimelineGrouping(null)).toBe('day')
		expect(normalizeTimelineGrouping(undefined)).toBe('day')
	})
})

describe('normalizeDayLayout', () => {
	it('keeps known layouts and defaults unknown values to grouped', () => {
		expect(normalizeDayLayout('grouped')).toBe('grouped')
		expect(normalizeDayLayout('flat')).toBe('flat')
		expect(normalizeDayLayout('bogus')).toBe('grouped')
		expect(normalizeDayLayout(null)).toBe('grouped')
	})
})

describe('findBucketIndexForTimeBucket', () => {
	it('finds the index or -1', () => {
		const buckets = [{ timeBucket: 'a' }, { timeBucket: 'b' }]
		expect(findBucketIndexForTimeBucket(buckets, 'b')).toBe(1)
		expect(findBucketIndexForTimeBucket(buckets, 'zzz')).toBe(-1)
		expect(findBucketIndexForTimeBucket(undefined, 'b')).toBe(-1)
	})
})
