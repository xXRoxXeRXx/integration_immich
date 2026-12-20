/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { onBeforeUnmount, ref, watch } from 'vue'
import { getThumbnailUrl, getTimeline } from '../services/api.js'
import { BucketRequestScheduler } from '../services/BucketRequestScheduler.js'

export function useTileCovers(store, { datasetId = 'tile-covers', maxConcurrent = 2 } = {}) {
	const failedBuckets = ref(new Set())
	// Store only the single newest asset id per bucket (never full asset arrays in store.timelineAssets)
	const coverAssetIds = ref(new Map())

	function markFailed(timeBucket) {
		if (!timeBucket || failedBuckets.value.has(timeBucket)) return
		const next = new Set(failedBuckets.value)
		next.add(timeBucket)
		failedBuckets.value = next
	}

	function setCoverAssetId(timeBucket, assetId) {
		const next = new Map(coverAssetIds.value)
		next.set(timeBucket, assetId)
		coverAssetIds.value = next
	}

	const scheduler = new BucketRequestScheduler({
		maxConcurrent,
		onError: (_error, timeBucket) => {
			markFailed(timeBucket)
		},
	})
	scheduler.setDataset(datasetId)

	// Keyed by DOM element so re-pointing an existing tile element to a new bucket
	// updates its mapping cleanly without losing intersection state.
	const elToBucket = new Map()
	const visibleEls = new Set()

	function getVisibleBuckets() {
		const buckets = new Set()
		for (const el of visibleEls) {
			const timeBucket = elToBucket.get(el)
			if (timeBucket) buckets.add(timeBucket)
		}
		return buckets
	}

	async function fetchCoverAssetId(timeBucket, signal) {
		if (store.timelineAssets[timeBucket] || coverAssetIds.value.has(timeBucket)) {
			return true
		}
		try {
			const response = await getTimeline({ timeBucket, withPartners: store.includePartnerAssets }, signal)
			const assets = Array.isArray(response.data) ? response.data : []
			const newestId = assets.length > 0 && assets[0]?.id ? assets[0].id : null
			setCoverAssetId(timeBucket, newestId)
			return true
		} catch (e) {
			if (e?.name === 'AbortError' || e?.code === 'ERR_CANCELED') return false
			throw e
		}
	}

	let observer = null
	if (typeof IntersectionObserver === 'function') {
		observer = new IntersectionObserver(entries => {
			const newlyVisible = []
			for (const entry of entries) {
				if (entry.isIntersecting) {
					visibleEls.add(entry.target)
					const timeBucket = elToBucket.get(entry.target)
					if (timeBucket) newlyVisible.push(timeBucket)
				} else {
					visibleEls.delete(entry.target)
				}
			}

			scheduler.setVisibleKeys(getVisibleBuckets())
			for (const timeBucket of newlyVisible) {
				requestBucket(timeBucket)
			}
		}, { rootMargin: '100px' })
	}

	function requestBucket(timeBucket) {
		if (!timeBucket) return
		if (failedBuckets.value.has(timeBucket)) return
		if (store.timelineAssets[timeBucket]) return
		if (coverAssetIds.value.has(timeBucket)) return
		scheduler.request(timeBucket, signal => fetchCoverAssetId(timeBucket, signal))
	}

	function observeTile(timeBucket, elOrComponent) {
		if (!timeBucket) return
		const el = elOrComponent?.$el ?? elOrComponent ?? null
		const validEl = el && el.nodeType === 1 ? el : null

		if (validEl) {
			const prevBucket = elToBucket.get(validEl)
			if (prevBucket === timeBucket) return

			elToBucket.set(validEl, timeBucket)
			if (prevBucket === undefined) {
				observer?.observe(validEl)
			} else {
				scheduler.setVisibleKeys(getVisibleBuckets())
				if (visibleEls.has(validEl)) {
					requestBucket(timeBucket)
				}
			}
			return
		}

		let removed = false
		for (const [elEntry, mappedBucket] of elToBucket.entries()) {
			if (mappedBucket === timeBucket) {
				observer?.unobserve(elEntry)
				elToBucket.delete(elEntry)
				visibleEls.delete(elEntry)
				removed = true
			}
		}
		if (removed) {
			scheduler.setVisibleKeys(getVisibleBuckets())
		}
	}

	function getCoverUrl(timeBucket) {
		if (!timeBucket || failedBuckets.value.has(timeBucket)) return null
		const cachedAssets = store.timelineAssets[timeBucket]
		if (Array.isArray(cachedAssets) && cachedAssets.length > 0 && cachedAssets[0]?.id) {
			return getThumbnailUrl(cachedAssets[0].id)
		}
		const coverId = coverAssetIds.value.get(timeBucket)
		if (!coverId) return null
		return getThumbnailUrl(coverId)
	}

	function onCoverError(timeBucket) {
		markFailed(timeBucket)
	}

	watch(() => store.assetsMovedGeneration, () => {
		failedBuckets.value = new Set()
		coverAssetIds.value = new Map()
		scheduler.invalidateDataset()
		const visibleBuckets = getVisibleBuckets()
		scheduler.setVisibleKeys(visibleBuckets)
		for (const timeBucket of visibleBuckets) {
			requestBucket(timeBucket)
		}
	})

	onBeforeUnmount(() => {
		observer?.disconnect()
		observer = null
		elToBucket.clear()
		visibleEls.clear()
		coverAssetIds.value = new Map()
		failedBuckets.value = new Set()
		scheduler.destroy()
	})

	return {
		observeTile,
		getCoverUrl,
		onCoverError,
	}
}
