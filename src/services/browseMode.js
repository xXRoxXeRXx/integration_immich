/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { appStorage } from './storage.js'

export const BROWSE_MODE_STORAGE_KEY = 'browse_mode'

/**
 * Read the persisted All media browse mode ('timeline' | 'years').
 * Defaults to 'timeline' when unset, invalid, or storage is unavailable.
 *
 * @return {'timeline' | 'years'}
 */
export function readBrowseMode() {
	try {
		return appStorage.getItem(BROWSE_MODE_STORAGE_KEY) === 'years' ? 'years' : 'timeline'
	} catch {
		return 'timeline'
	}
}

/**
 * Persist the All media browse mode ('timeline' | 'years') and return the normalized value.
 *
 * @param {string} mode
 * @return {'timeline' | 'years'}
 */
export function writeBrowseMode(mode) {
	const normalized = mode === 'years' ? 'years' : 'timeline'
	try {
		appStorage.setItem(BROWSE_MODE_STORAGE_KEY, normalized)
	} catch { /* storage full or unavailable — non-fatal */ }
	return normalized
}
