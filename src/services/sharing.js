/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { translate as t } from '@nextcloud/l10n'

export const SLUG_PATTERN = /^[a-zA-Z0-9_-]{1,100}$/

const MINUTE_MS = 60 * 1000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS

export const EXPIRATION_PRESETS = [
	{ value: 'never', ms: null },
	{ value: '30m', ms: 30 * MINUTE_MS },
	{ value: '1h', ms: 1 * HOUR_MS },
	{ value: '6h', ms: 6 * HOUR_MS },
	{ value: '1d', ms: 1 * DAY_MS },
	{ value: '7d', ms: 7 * DAY_MS },
	{ value: '30d', ms: 30 * DAY_MS },
	{ value: '3m', ms: 90 * DAY_MS },
	{ value: '1y', ms: 365 * DAY_MS },
]

/**
 * Returns localized labels for Immich's expiration presets.
 */
export function getExpirationPresetOptions() {
	return [
		{ value: 'never', label: t('integration_immich', 'Never') },
		{ value: '30m', label: t('integration_immich', '30 minutes') },
		{ value: '1h', label: t('integration_immich', '1 hour') },
		{ value: '6h', label: t('integration_immich', '6 hours') },
		{ value: '1d', label: t('integration_immich', '1 day') },
		{ value: '7d', label: t('integration_immich', '7 days') },
		{ value: '30d', label: t('integration_immich', '30 days') },
		{ value: '3m', label: t('integration_immich', '3 months') },
		{ value: '1y', label: t('integration_immich', '1 year') },
	]
}

/**
 * Computes an ISO-8601 expiration timestamp for a preset key, or null for 'never'.
 *
 * @param {string} preset
 * @param {Date} [now]
 * @return {string|null}
 */
export function computeExpiresAt(preset, now = new Date()) {
	const entry = EXPIRATION_PRESETS.find(p => p.value === preset)
	if (!entry || entry.ms === null) return null
	return new Date(now.getTime() + entry.ms).toISOString()
}

/**
 * Builds the public Immich share URL for a shared link:
 * /s/<slug> when a custom slug is set, otherwise /share/<key>.
 *
 * @param {object} link
 * @param {string} [fallbackBaseUrl]
 * @return {string}
 */
export function buildSharedLinkUrl(link, fallbackBaseUrl = '') {
	const rawBase = (link?.publicBaseUrl || fallbackBaseUrl || '').trim().replace(/\/+$/, '')
	if (!rawBase || (!rawBase.startsWith('http://') && !rawBase.startsWith('https://'))) {
		return ''
	}
	if (link?.slug) {
		return `${rawBase}/s/${encodeURIComponent(link.slug)}`
	}
	if (link?.key) {
		return `${rawBase}/share/${encodeURIComponent(link.key)}`
	}
	return ''
}

/**
 * Whether a shared link has passed its expiration timestamp.
 *
 * @param {object} link
 * @param {Date} [now]
 * @return {boolean}
 */
export function isSharedLinkExpired(link, now = new Date()) {
	if (!link?.expiresAt) return false
	const ts = Date.parse(link.expiresAt)
	return Number.isFinite(ts) && ts <= now.getTime()
}

/**
 * Copies text to the clipboard using the Clipboard API with a fallback.
 *
 * @param {string} text
 * @return {Promise<boolean>}
 */
export async function copyTextToClipboard(text) {
	if (!text) return false
	if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
		await navigator.clipboard.writeText(text)
		return true
	}
	if (typeof document !== 'undefined') {
		const textarea = document.createElement('textarea')
		textarea.value = text
		textarea.setAttribute('readonly', '')
		textarea.style.position = 'fixed'
		textarea.style.opacity = '0'
		document.body.appendChild(textarea)
		textarea.select()
		const ok = document.execCommand('copy')
		document.body.removeChild(textarea)
		return ok
	}
	return false
}

/**
 * Formats an API error from sharing endpoints, producing actionable 403 permission guidance.
 *
 * @param {any} error
 * @param {string} fallbackMessage
 * @return {string}
 */
export function formatSharingError(error, fallbackMessage) {
	const status = error?.response?.status
	const data = error?.response?.data
	if (status === 403) {
		const permission = data?.missingPermission
		if (permission) {
			return t(
				'integration_immich',
				'Your Immich API key is missing the "{permission}" permission. Grant it in Immich or sign in with your Immich account.',
				{ permission },
			)
		}
		return t(
			'integration_immich',
			'Your Immich API key does not have permission for this sharing action. Grant the required permission in Immich or sign in with your Immich account.',
		)
	}
	if (status === 409) {
		return t('integration_immich', 'This custom URL slug is already in use. Choose a different slug.')
	}
	return data?.error || fallbackMessage
}
