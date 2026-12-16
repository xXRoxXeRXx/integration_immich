import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { formatTimeBucket } from '../../src/services/timeBuckets.js'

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
