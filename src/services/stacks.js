/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/**
 * Normalizes Immich stack metadata from either a timeline bucket tuple
 * (`[stackId, count]`) or a full asset stack object
 * (`{ id, assetCount, primaryAssetId }`).
 *
 * Returns `null` when the asset is not stacked or has fewer than 2 items.
 *
 * @param {unknown} stack
 * @return {{ id: string, count: number, primaryAssetId: string|null }|null}
 */
export function normalizeStack(stack) {
	if (Array.isArray(stack)) {
		const [id, rawCount] = stack
		const count = Number(rawCount)
		if (typeof id !== 'string' || id.trim() === '' || !Number.isInteger(count) || count < 2) {
			return null
		}
		return { id, count, primaryAssetId: null }
	}
	if (stack && typeof stack === 'object') {
		const id = stack.id
		const rawCount = stack.assetCount ?? stack.count
		const count = Number(rawCount)
		if (typeof id !== 'string' || id.trim() === '' || !Number.isInteger(count) || count < 2) {
			return null
		}
		const primaryAssetId = typeof stack.primaryAssetId === 'string' && stack.primaryAssetId.trim() !== ''
			? stack.primaryAssetId
			: null
		return { id, count, primaryAssetId }
	}
	return null
}

/**
 * Extracts normalized stack metadata from an Immich asset object.
 *
 * @param {object|null|undefined} asset
 * @return {{ id: string, count: number, primaryAssetId: string|null }|null}
 */
export function getAssetStack(asset) {
	return normalizeStack(asset?.stack)
}

/**
 * Orders stack member assets with the primary asset first while preserving the
 * relative order of remaining members, and normalizes `isImage` for lightbox rendering.
 *
 * @param {Array<object>|null|undefined} assets
 * @param {string|null|undefined} primaryAssetId
 * @return {Array<object>}
 */
export function orderStackAssets(assets, primaryAssetId) {
	if (!Array.isArray(assets)) {
		return []
	}
	const normalized = assets
		.filter(asset => asset && typeof asset === 'object' && typeof asset.id === 'string' && asset.id !== '')
		.map(asset => ({
			...asset,
			isImage: asset.isImage !== undefined ? asset.isImage : asset.type !== 'VIDEO',
		}))

	if (!primaryAssetId) {
		return normalized
	}

	const primaryIndex = normalized.findIndex(asset => asset.id === primaryAssetId)
	if (primaryIndex <= 0) {
		return normalized
	}

	return [
		normalized[primaryIndex],
		...normalized.slice(0, primaryIndex),
		...normalized.slice(primaryIndex + 1),
	]
}
