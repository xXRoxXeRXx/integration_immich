/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { onBeforeUnmount, ref, watch } from 'vue'
import { getThumbnailUrl } from '../services/api.js'
import { BucketRequestScheduler } from '../services/BucketRequestScheduler.js'

export function useTileCovers(store, { datasetId = 'tile-covers', maxConcurrent = 2 } = {}) {
	const failedBuckets = ref(new Set())

	function markFailed(timeBucket) {
		if (!timeBucket || failedBuckets.value.has(timeBucket)) return
		const next = new Set(failedBuckets.value)
		next.add(timeBucket)
		failedBuckets.value = next
	}

	const scheduler = new BucketRequestScheduler({
		maxConcurrent,
		onError: (_error, timeBucket) => {
			markFailed(timeBucket)
		},
	})
	scheduler.setDataset(datasetId)

	const bucketToEl = new Map()
	const elToBucket = new Map()
	const visibleBuckets = new Set()

	let observer = null
	if (typeof IntersectionObserver === 'function') {
		observer = new IntersectionObserver(entries => {
			const newlyVisible = []
			for (const entry of entries) {
				const timeBucket = elToBucket.get(entry.target)
				if (!timeBucket) continue
				if (entry.isIntersecting) {
					visibleBuckets.add(timeBucket)
					newlyVisible.push(timeBucket)
				} else {
					visibleBuckets.delete(timeBucket)
				}
			}

			scheduler.setVisibleKeys(visibleBuckets)
			for (const timeBucket of newlyVisible) {
				requestBucket(timeBucket)
			}
		}, { rootMargin: '100px' })
	}

	function requestBucket(timeBucket) {
		if (!timeBucket) return
		if (failedBuckets.value.has(timeBucket)) return
		if (store.timelineAssets[timeBucket]) return
		scheduler.request(timeBucket, signal => store.fetchTimelineBucket(timeBucket, signal, { silent: true }))
	}

	function observeTile(timeBucket, elOrComponent) {
		if (!timeBucket) return
		const el = elOrComponent?.$el ?? elOrComponent ?? null
		const validEl = el && el.nodeType === 1 ? el : null
		const prevEl = bucketToEl.get(timeBucket) || null

		if (prevEl === validEl) return

		if (prevEl) {
			observer?.unobserve(prevEl)
			elToBucket.delete(prevEl)
			bucketToEl.delete(timeBucket)
			if (!validEl && visibleBuckets.delete(timeBucket)) {
				scheduler.setVisibleKeys(visibleBuckets)
			}
		}

		if (validEl) {
			bucketToEl.set(timeBucket, validEl)
			elToBucket.set(validEl, timeBucket)
			observer?.observe(validEl)
		}
	}

	function getCoverUrl(timeBucket) {
		if (!timeBucket || failedBuckets.value.has(timeBucket)) return null
		const assets = store.timelineAssets[timeBucket]
		if (!Array.isArray(assets) || assets.length === 0) return null
		const newest = assets[0]
		if (!newest?.id) return null
		return getThumbnailUrl(newest.id)
	}

	function onCoverError(timeBucket) {
		markFailed(timeBucket)
	}

	watch(() => store.assetsMovedGeneration, () => {
		failedBuckets.value = new Set()
		scheduler.invalidateDataset()
		scheduler.setVisibleKeys(visibleBuckets)
		for (const timeBucket of visibleBuckets) {
			requestBucket(timeBucket)
		}
	})

	onBeforeUnmount(() => {
		observer?.disconnect()
		observer = null
		bucketToEl.clear()
		elToBucket.clear()
		visibleBuckets.clear()
		failedBuckets.value = new Set()
		scheduler.destroy()
	})

	return {
		observeTile,
		getCoverUrl,
		onCoverError,
	}
}
