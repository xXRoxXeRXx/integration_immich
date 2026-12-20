/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { findMonthBucket } from './timeBuckets.js'

const ALWAYS_SELECTABLE_VIEWS = new Set([
	'timeline',
	'years-month',
	'favorites',
	'archive',
	'locked',
	'trash',
	'album-detail',
	'person-detail',
	'recently-added',
	'tag-detail',
	'partner-detail',
	'memories',
])

const EMPTY_SELECTION = Object.freeze({
	loadedAssetIds: [],
	unloadedBuckets: [],
	totalBuckets: 0,
	loadedBucketCount: 0,
	fetchBucket: null,
})

function collectUniqueAssetIds(lists) {
	const seen = new Set()
	const ids = []
	for (const list of lists) {
		if (!Array.isArray(list)) continue
		for (const asset of list) {
			if (!asset?.id || seen.has(asset.id)) continue
			seen.add(asset.id)
			ids.push(asset.id)
		}
	}
	return ids
}

function resolveBucketedView(buckets, loadedMap, fetchBucket) {
	const safeBuckets = Array.isArray(buckets) ? buckets : []
	const safeMap = loadedMap && typeof loadedMap === 'object' ? loadedMap : {}

	const bucketKeys = safeBuckets.map(b => b.timeBucket)
	const unloadedBuckets = bucketKeys.filter(tb => !(tb in safeMap))

	const loadedLists = safeBuckets.length > 0
		? bucketKeys.filter(tb => tb in safeMap).map(tb => safeMap[tb])
		: Object.values(safeMap)

	return {
		loadedAssetIds: collectUniqueAssetIds(loadedLists),
		unloadedBuckets,
		totalBuckets: safeBuckets.length,
		loadedBucketCount: safeBuckets.length - unloadedBuckets.length,
		fetchBucket,
	}
}

function resolveFlatView(lists) {
	return {
		loadedAssetIds: collectUniqueAssetIds(lists),
		unloadedBuckets: [],
		totalBuckets: 0,
		loadedBucketCount: 0,
		fetchBucket: null,
	}
}

/**
 * Whether the top toolbar should show the "Select" entry button for the active route.
 */
export function canShowSelectButton(route, store) {
	if (route.name === 'search') {
		return store.searchAssets.length > 0
	}
	if (route.name === 'folders') {
		return store.folderAssets.length > 0
	}
	return ALWAYS_SELECTABLE_VIEWS.has(route.name)
}

/**
 * Resolve the selectable assets and bucket state strictly for the currently active view.
 * Bucketed views expose `unloadedBuckets` and `fetchBucket(timeBucket, signal)` so callers
 * can load remaining time buckets on demand.
 */
export function resolveCurrentViewSelection(route, store) {
	switch (route.name) {
	case 'timeline':
		return resolveBucketedView(
			store.timelineBuckets,
			store.timelineAssets,
			(tb, signal) => store.fetchTimelineBucket(tb, signal),
		)
	case 'years-month': {
		const year = Number(route.params?.year)
		const month = Number(route.params?.month)
		const bucket = findMonthBucket(store.timelineBuckets, year, month)
		if (!bucket) return EMPTY_SELECTION
		return resolveBucketedView(
			[bucket],
			store.timelineAssets,
			(tb, signal) => store.fetchTimelineBucket(tb, signal),
		)
	}
	case 'favorites':
		return resolveBucketedView(
			store.favoriteBuckets,
			store.favoriteAssets,
			(tb, signal) => store.fetchFavoriteBucket(tb, signal),
		)
	case 'archive':
		return resolveBucketedView(
			store.visibilityBuckets.archive,
			store.visibilityAssets.archive,
			(tb, signal) => store.fetchVisibilityBucket('archive', tb, signal),
		)
	case 'locked':
		return resolveBucketedView(
			store.visibilityBuckets.locked,
			store.visibilityAssets.locked,
			(tb, signal) => store.fetchVisibilityBucket('locked', tb, signal),
		)
	case 'trash':
		return resolveBucketedView(
			store.visibilityBuckets.trash,
			store.visibilityAssets.trash,
			(tb, signal) => store.fetchVisibilityBucket('trash', tb, signal),
		)
	case 'album-detail': {
		const albumId = route.params?.id
		if (store.currentAlbumId && albumId && store.currentAlbumId !== albumId) {
			return EMPTY_SELECTION
		}
		return resolveBucketedView(
			store.albumBuckets,
			store.albumBucketAssets,
			albumId ? (tb, signal) => store.fetchAlbumBucketAssets(albumId, tb, signal) : null,
		)
	}
	case 'person-detail': {
		const personId = route.params?.id
		if (store.currentPersonId && personId && store.currentPersonId !== personId) {
			return EMPTY_SELECTION
		}
		return resolveBucketedView(
			store.personBuckets,
			store.personBucketAssets,
			personId ? (tb, signal) => store.fetchPersonBucketAsset(personId, tb, signal) : null,
		)
	}
	case 'partner-detail': {
		const partnerId = route.params?.id
		if (!partnerId) return EMPTY_SELECTION
		return resolveBucketedView(
			store.partnerBuckets[partnerId] ?? [],
			store.partnerAssets[partnerId] ?? {},
			(tb, signal) => store.fetchPartnerBucket(partnerId, tb, signal),
		)
	}
	case 'memories':
		return resolveFlatView(store.memories.map(memory => memory.assets))
	case 'recently-added':
		return resolveFlatView([store.recentlyAddedAssets])
	case 'tag-detail': {
		const tagId = route.params?.id
		if (store.currentTagId && tagId && store.currentTagId !== tagId) {
			return EMPTY_SELECTION
		}
		return resolveFlatView([store.tagAssets])
	}
	case 'search':
		return resolveFlatView([store.searchAssets])
	case 'folders':
		return resolveFlatView([store.folderAssets])
	default:
		return EMPTY_SELECTION
	}
}

/**
 * True only when every asset in the current view is loaded and selected.
 * When `fullyLoadedAssetIds` is provided (captured after a complete Select all),
 * distant buckets evicted from the store cache still count as fully selected as
 * long as every known asset ID remains in `selectedAssetIds`.
 */
export function isCurrentViewFullySelected(viewSelection, selectedAssetIds, fullyLoadedAssetIds = null) {
	if (!viewSelection) {
		return false
	}
	if (viewSelection.unloadedBuckets.length > 0) {
		if (!Array.isArray(fullyLoadedAssetIds) || fullyLoadedAssetIds.length === 0) {
			return false
		}
		return fullyLoadedAssetIds.every(id => selectedAssetIds.has(id))
			&& viewSelection.loadedAssetIds.every(id => selectedAssetIds.has(id))
	}
	if (viewSelection.loadedAssetIds.length === 0) {
		return false
	}
	return viewSelection.loadedAssetIds.every(id => selectedAssetIds.has(id))
}
