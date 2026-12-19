/** @vitest-environment jsdom */
import { describe, expect, it, vi } from 'vitest'

vi.mock('@nextcloud/l10n', () => ({
	translate: (_app, text, vars = {}) => text.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? `{${k}}`),
}))

import {
	buildSharedLinkUrl,
	computeExpiresAt,
	copyTextToClipboard,
	formatSharingError,
	isSharedLinkExpired,
} from '../../src/services/sharing.js'

describe('sharing helpers', () => {
	it('computes expiration timestamps for Immich presets', () => {
		const now = new Date('2026-06-01T12:00:00.000Z')
		expect(computeExpiresAt('never', now)).toBeNull()
		expect(computeExpiresAt('30m', now)).toBe('2026-06-01T12:30:00.000Z')
		expect(computeExpiresAt('1h', now)).toBe('2026-06-01T13:00:00.000Z')
		expect(computeExpiresAt('6h', now)).toBe('2026-06-01T18:00:00.000Z')
		expect(computeExpiresAt('1d', now)).toBe('2026-06-02T12:00:00.000Z')
		expect(computeExpiresAt('7d', now)).toBe('2026-06-08T12:00:00.000Z')
		expect(computeExpiresAt('30d', now)).toBe('2026-07-01T12:00:00.000Z')
		expect(computeExpiresAt('3m', now)).toBe('2026-08-30T12:00:00.000Z')
		expect(computeExpiresAt('1y', now)).toBe('2027-06-01T12:00:00.000Z')
	})

	it('builds /s/<slug> when slug is set and /share/<key> otherwise', () => {
		expect(buildSharedLinkUrl({ key: 'abc123', slug: 'summer-2026', publicBaseUrl: 'https://share.example.org/' }))
			.toBe('https://share.example.org/s/summer-2026')
		expect(buildSharedLinkUrl({ key: 'abc123' }, 'https://photos.example.com/'))
			.toBe('https://photos.example.com/share/abc123')
		expect(buildSharedLinkUrl({ key: 'abc123', publicBaseUrl: 'javascript:alert(1)' }))
			.toBe('')
	})

	it('detects expired vs active shared links', () => {
		const now = new Date('2026-06-01T12:00:00.000Z')
		expect(isSharedLinkExpired({ expiresAt: null }, now)).toBe(false)
		expect(isSharedLinkExpired({ expiresAt: '2026-06-01T11:59:59.000Z' }, now)).toBe(true)
		expect(isSharedLinkExpired({ expiresAt: '2026-06-01T12:00:01.000Z' }, now)).toBe(false)
	})

	it('formats 403 missing permission guidance and 409 slug conflict', () => {
		const err403 = { response: { status: 403, data: { missingPermission: 'sharedLink.create' } } }
		expect(formatSharingError(err403, 'fallback')).toContain('sharedLink.create')

		const err409 = { response: { status: 409, data: {} } }
		expect(formatSharingError(err409, 'fallback')).toContain('slug')

		expect(formatSharingError(new Error('network'), 'fallback')).toBe('fallback')
	})

	it('copies text using navigator.clipboard', async () => {
		const writeText = vi.fn().mockResolvedValue(undefined)
		Object.defineProperty(navigator, 'clipboard', {
			value: { writeText },
			configurable: true,
		})
		const ok = await copyTextToClipboard('https://share.example.org/s/test')
		expect(ok).toBe(true)
		expect(writeText).toHaveBeenCalledWith('https://share.example.org/s/test')
	})
})
