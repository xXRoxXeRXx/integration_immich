<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div class="timeline-view">
		<div v-if="isMainTimeline && (store.error || buckets.length === 0)"
			class="timeline-view__empty-header">
			<div class="timeline-view__controls">
				<BrowseModeToggle
					mode="timeline"
					@select="onSelectBrowseMode" />
			</div>
		</div>

		<NcEmptyContent v-if="store.error"
			:name="t('integration_immich', 'Error')"
			:description="store.error">
			<template #icon>
				<AlertIcon :size="64" />
			</template>
		</NcEmptyContent>

		<NcLoadingIcon v-else-if="store.loading && buckets.length === 0"
			:size="64"
			class="timeline-view__loading" />

		<NcEmptyContent v-else-if="buckets.length === 0"
			:name="visibility === 'trash' ? t('integration_immich', 'Trash is empty') : t('integration_immich', 'No photos')"
			:description="emptyDescription">
			<template #icon>
				<ImageIcon :size="64" />
			</template>
		</NcEmptyContent>

		<!-- Virtual scroll container -->
		<div v-else
			ref="scrollContainer"
			class="timeline-view__scroll"
			@scroll="onScroll"
			@wheel.passive="releaseScrollTarget"
			@touchstart.passive="releaseScrollTarget"
			@pointerdown="releaseScrollTarget">
			<!-- Memories of the day, above the buckets: its height is part of contentOffset -->
			<div v-if="isMainTimeline" ref="memories">
				<MemoriesStrip />
			</div>
			<!-- Sticky date overlay -->
			<div ref="stickyDate" class="timeline-view__sticky-date">
				<span class="timeline-view__sticky-label">{{ currentBucketLabel }}</span>
				<span class="timeline-view__sticky-count">{{ currentBucketCount }}</span>
				<div class="timeline-view__controls">
					<!-- Browse mode toggle: Timeline vs. Years (All media only) -->
					<template v-if="isMainTimeline">
						<BrowseModeToggle
							mode="timeline"
							@select="onSelectBrowseMode" />
						<span class="timeline-view__controls-divider" aria-hidden="true" />
					</template>
					<!-- Layout toggle: square grid vs. masonry -->
					<LayoutToggle class="timeline-view__layout-toggle" />
				</div>
			</div>
			<!-- Scroll-to-top button -->
			<Transition name="timeline-fab">
				<button v-if="scrollTop > 600"
					class="timeline-view__fab"
					:title="t('integration_immich', 'Scroll to top')"
					@click="scrollToTop">
					<svg viewBox="0 0 24 24" aria-hidden="true">
						<path d="M7.41 15.41L12 10.83l4.59 4.58L18 14l-6-6-6 6z" />
					</svg>
				</button>
			</Transition>
			<!-- Spacer to create full scrollable height -->
			<div class="timeline-view__runway" :style="{ height: totalHeight + 'px' }">
				<!-- Only render buckets in the sliding window -->
				<div v-for="index in windowIndices"
					:key="buckets[index].timeBucket"
					class="timeline-view__bucket"
					:style="{ transform: `translateY(${bucketOffsets[index]}px)` }">
					<div class="timeline-view__bucket-header">
						<span class="timeline-view__bucket-label">{{ formatBucketDate(buckets[index].timeBucket) }}</span>
						<span class="timeline-view__bucket-count">{{ buckets[index].count }}</span>
						<button class="timeline-view__select-bucket"
							:title="t('integration_immich', 'Select all photos in this month')"
							:aria-label="t('integration_immich', 'Select all photos in this month')"
							@click.stop="selectBucket(index)">
							<CheckboxMultipleOutlineIcon :size="18" />
						</button>
					</div>
					<NcLoadingIcon v-if="loadingSet.has(buckets[index].timeBucket)"
						:size="32"
						class="timeline-view__bucket-loading" />
					<PhotoGrid v-else-if="assetsCache[buckets[index].timeBucket]"
						:assets="assetsCache[buckets[index].timeBucket]"
						selectable
						:layout="store.gridLayout"
					@click="(_, idx) => openLightboxFromBucket(idx, index)" />
					<div v-else
						class="timeline-view__bucket-placeholder"
						:style="{ height: Math.max(0, bucketHeights[index] - bucketGeometry.verticalChrome) + 'px' }" />
				</div>
			</div>
		</div>
	</div>
</template>

<script setup>
import { ref, computed, nextTick, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRouter } from 'vue-router'
import { NcEmptyContent, NcLoadingIcon } from '@nextcloud/vue'
import { translate as t } from '@nextcloud/l10n'
import { useImmichStore } from '../store/immich.js'
import { useVirtualScroll } from '../composables/useVirtualScroll.js'
import { BucketRequestScheduler } from '../services/BucketRequestScheduler.js'
import { formatTimeBucket as formatBucketDate, isValidYearParam, parseTimeBucket } from '../services/timeBuckets.js'
import {
	estimateGridBucketHeight,
	estimateMasonryBucketHeight,
	getBucketIndexAtOffset,
	getBucketScrollOffset,
	getCumulativeOffsets,
	evictDistantBuckets as evictLoadedBuckets,
	getLightboxAssetsInBucketOrder,
	getResponsiveBucketGeometry,
	getTotalHeight,
	getWindowPriority,
	getVirtualWindowIndices,
} from '../services/virtualScrollGeometry.js'
import BrowseModeToggle from './BrowseModeToggle.vue'
import LayoutToggle from './LayoutToggle.vue'
import MemoriesStrip from './MemoriesStrip.vue'
import PhotoGrid from './PhotoGrid.vue'
import AlertIcon from 'vue-material-design-icons/Alert.vue'
import ImageIcon from 'vue-material-design-icons/Image.vue'
import CheckboxMultipleOutlineIcon from 'vue-material-design-icons/CheckboxMultipleOutline.vue'

const props = defineProps({
	isFavorite: { type: Boolean, default: false },
	userId: { type: String, default: null },
	// 'archive', 'locked' or 'trash': the assets hidden from the timeline
	visibility: { type: String, default: null },
	scrollToBucket: { type: String, default: null },
})

const store = useImmichStore()
const router = useRouter()

function onSelectBrowseMode(mode) {
	if (mode === 'years') {
		store.setBrowseMode('years')
		const currentBucket = store.error ? null : buckets.value[currentBucketIndex.value]
		const parsed = parseTimeBucket(currentBucket?.timeBucket)
		const yearParam = parsed ? String(parsed.year) : null
		if (isValidYearParam(yearParam)) {
			router?.push({ name: 'years-months', params: { year: yearParam } })
		} else {
			router?.push({ name: 'years' })
		}
	}
}

const emptyDescription = computed(() => {
	if (props.visibility === 'archive') return t('integration_immich', 'Archived photos and videos are hidden from the timeline and show up here.')
	if (props.visibility === 'trash') return t('integration_immich', 'Deleted photos and videos show up here and can be restored.')
	return t('integration_immich', 'Your Immich library does not contain any photos yet.')
})

// Point to the right store state based on the props
const buckets = computed(() => {
	if (props.visibility) return store.visibilityBuckets[props.visibility] || []
	if (props.userId) return store.partnerBuckets[props.userId] || []
	if (props.isFavorite) return store.favoriteBuckets
	return store.timelineBuckets
})
const assetsCache = computed(() => {
	if (props.visibility) return store.visibilityAssets[props.visibility] || {}
	if (props.userId) return store.partnerAssets[props.userId] || {}
	if (props.isFavorite) return store.favoriteAssets
	return store.timelineAssets
})

// --- Constants ---
const MAX_LOADED_BUCKETS = 12 // max buckets with loaded assets in memory

// --- Reactive state ---
const scheduler = new BucketRequestScheduler({ maxConcurrent: 2 })
function getDatasetId() {
	if (props.visibility) return `visibility:${props.visibility}`
	if (props.userId) return `partner:${props.userId}`
	if (props.isFavorite) return 'favorites'
	return 'timeline'
}
scheduler.setDataset(getDatasetId())
const loadingSet = scheduler.loadingKeys
const stickyDate = ref(null)
const memories = ref(null)
const isMainTimeline = computed(() => getDatasetId() === 'timeline')

const {
	scrollContainer,
	scrollTop,
	viewportHeight,
	containerWidth,
	viewportWidth,
	contentOffset,
	onScroll,
	resetScroll,
	scrollToOffset,
} = useVirtualScroll({
	onLargeScrollJump: () => scheduler.setVisibleKeys([]),
	stickyElement: stickyDate,
	leadingElement: memories,
})

const bucketGeometry = computed(() => getResponsiveBucketGeometry({
	containerWidth: containerWidth.value,
	viewportWidth: viewportWidth.value,
	gridBreakpoint: 480,
	bucketPaddingBreakpoint: null,
	desktopHorizontalPadding: 32,
	desktopVerticalChrome: 53,
	mobileVerticalChrome: 53,
}))

// Track actual measured heights (initially estimated)
const bucketHeights = computed(() => {
	return buckets.value.map(b => {
		if (store.gridLayout === 'masonry') {
			return estimateMasonryBucketHeight(b.count, assetsCache.value[b.timeBucket], bucketGeometry.value)
		}
		return estimateGridBucketHeight(b.count, bucketGeometry.value)
	})
})

const bucketOffsets = computed(() => getCumulativeOffsets(bucketHeights.value))
const totalHeight = computed(() => getTotalHeight(bucketHeights.value, bucketOffsets.value))

// --- Sliding window: which bucket indices are in/near the viewport ---
const windowIndices = computed(() => getVirtualWindowIndices(
	bucketHeights.value,
	bucketOffsets.value,
	scrollTop.value,
	viewportHeight.value,
	800,
	contentOffset.value,
))

// --- Fetch/unload helpers depending on the props ---
async function fetchBuckets() {
	if (props.visibility) {
		await store.fetchVisibilityBuckets(props.visibility)
	} else if (props.userId) {
		await store.fetchPartnerBuckets(props.userId)
	} else if (props.isFavorite) {
		await store.fetchFavoriteBuckets()
	} else {
		await store.fetchTimelineBuckets()
	}
}

async function fetchBucket(timeBucket, signal, context) {
	if (context.visibility) {
		return store.fetchVisibilityBucket(context.visibility, timeBucket, signal)
	} else if (context.userId) {
		return store.fetchPartnerBucket(context.userId, timeBucket, signal)
	} else if (context.isFavorite) {
		return store.fetchFavoriteBucket(timeBucket, signal)
	} else {
		return store.fetchTimelineBucket(timeBucket, signal)
	}
}

function unloadBucket(timeBucket) {
	if (props.visibility) {
		store.unloadVisibilityBucket(props.visibility, timeBucket)
	} else if (props.userId) {
		store.unloadPartnerBucket(props.userId, timeBucket)
	} else if (props.isFavorite) {
		store.unloadFavoriteBucket(timeBucket)
	} else {
		store.unloadTimelineBucket(timeBucket)
	}
}

// --- Load / unload bucket data ---
function loadBucket(timeBucket, options = {}) {
	if (assetsCache.value[timeBucket]) return Promise.resolve(true)
	const context = {
		visibility: props.visibility,
		userId: props.userId,
		isFavorite: props.isFavorite,
	}
	return scheduler.request(timeBucket, signal => fetchBucket(timeBucket, signal, context), options)
}

function evictDistantBuckets(currentIndices) {
	const loadedKeys = Object.keys(assetsCache.value)
	const visibleKeys = new Set(
		currentIndices.map(i => buckets.value[i].timeBucket),
	)
	evictLoadedBuckets(loadedKeys, visibleKeys, MAX_LOADED_BUCKETS, unloadBucket)
}

// Watch visible window and trigger load/unload
watch(windowIndices, (indices) => {
	if (containerWidth.value <= 0) {
		scheduler.setVisibleKeys([])
		return
	}
	const visibleKeys = new Set(indices.map(i => buckets.value[i]?.timeBucket))
	scheduler.setVisibleKeys(visibleKeys)

	// Load visible buckets
	const prioritizedIndices = [...indices].sort((a, b) => getWindowPriority(a, indices) - getWindowPriority(b, indices))
	for (const i of prioritizedIndices) {
		const bucket = buckets.value[i]
		if (bucket && !assetsCache.value[bucket.timeBucket]) {
			loadBucket(bucket.timeBucket, { priority: getWindowPriority(i, indices) })
		}
	}

	// Evict far-away buckets from memory
	evictDistantBuckets(indices)
}, { immediate: true })

function openLightboxFromBucket(localIdx, bucketIndex) {
	const { assets, index } = getLightboxAssetsInBucketOrder(
		buckets.value,
		assetsCache.value,
		bucketIndex,
		localIdx,
		bucket => bucket.timeBucket,
	)
	store.openLightbox(assets, index)
}

async function selectBucket(index) {
	const bucket = buckets.value[index]
	if (!bucket) return
	const datasetId = getDatasetId()
	const loaded = await loadBucket(bucket.timeBucket, { priority: -1, retain: true })
	if (!loaded || datasetId !== getDatasetId()) return
	const assets = assetsCache.value[bucket.timeBucket] || []
	store.toggleAssetsSelection(assets.map(asset => asset.id))
}

const currentBucketIndex = computed(() => {
	if (buckets.value.length === 0) return 0
	return getBucketIndexAtOffset(bucketOffsets.value, scrollTop.value, contentOffset.value)
})

const currentBucketLabel = computed(() => {
	if (buckets.value.length === 0) return ''
	return formatBucketDate(buckets.value[currentBucketIndex.value].timeBucket)
})

const currentBucketCount = computed(() => {
	if (buckets.value.length === 0) return 0
	return buckets.value[currentBucketIndex.value].count
})

const pendingScrollBucket = ref(props.scrollToBucket)
const bucketsLoaded = ref(false)
let lastAppliedScrollOffset = null
let scrollSettleTimer = null
const SCROLL_SETTLE_MS = 1000

function clearScrollSettleTimer() {
	if (scrollSettleTimer !== null) {
		clearTimeout(scrollSettleTimer)
		scrollSettleTimer = null
	}
}

function releaseScrollTarget() {
	clearScrollSettleTimer()
	pendingScrollBucket.value = null
	lastAppliedScrollOffset = null
}

function clearRouteBucketQuery() {
	if (props.scrollToBucket) {
		router?.replace?.({ name: 'timeline' })
	}
}

function scheduleScrollSettle() {
	clearScrollSettleTimer()
	scrollSettleTimer = setTimeout(() => {
		scrollSettleTimer = null
		pendingScrollBucket.value = null
		lastAppliedScrollOffset = null
	}, SCROLL_SETTLE_MS)
}

async function tryApplyPendingScroll() {
	const target = pendingScrollBucket.value
	if (!target) return
	if (buckets.value.length === 0) {
		if (bucketsLoaded.value) {
			clearRouteBucketQuery()
			releaseScrollTarget()
		}
		return
	}
	const initialOffset = getBucketScrollOffset(buckets.value, bucketOffsets.value, target, contentOffset.value)
	if (initialOffset === null) {
		if (bucketsLoaded.value) {
			clearRouteBucketQuery()
			releaseScrollTarget()
		}
		return
	}
	if (!scrollContainer.value || containerWidth.value <= 0) return

	// Wait for Vue to commit the updated runway height (:style="{ height: totalHeight + 'px' }")
	// to the DOM before setting scrollTop, otherwise the browser clamps scrollTop to the stale
	// initial runway height (e.g. in masonry mode where width=0 collapses bucket heights).
	await nextTick()
	if (pendingScrollBucket.value !== target || !scrollContainer.value || containerWidth.value <= 0) return

	const offset = getBucketScrollOffset(buckets.value, bucketOffsets.value, target, contentOffset.value)
	if (offset === null) return

	// If the user has scrolled away since we last applied the target offset, stop adjusting.
	if (lastAppliedScrollOffset !== null && Math.abs(scrollContainer.value.scrollTop - lastAppliedScrollOffset) > 1) {
		releaseScrollTarget()
		return
	}

	const isFirstApply = lastAppliedScrollOffset === null
	if (isFirstApply || Math.abs(offset - lastAppliedScrollOffset) > 1) {
		scrollToOffset?.(offset)
		// Record the actual scrollTop after browser clamping (e.g. near the bottom of the runway)
		lastAppliedScrollOffset = scrollContainer.value.scrollTop
		if (isFirstApply) {
			clearRouteBucketQuery()
		}
		scheduleScrollSettle()
	}
}

watch(() => props.scrollToBucket, (nextBucket) => {
	if (nextBucket) {
		clearScrollSettleTimer()
		lastAppliedScrollOffset = null
		pendingScrollBucket.value = nextBucket
	}
})

watch(
	[pendingScrollBucket, buckets, bucketOffsets, scrollContainer, containerWidth, contentOffset, bucketsLoaded],
	() => {
		tryApplyPendingScroll()
	},
	{ flush: 'post' },
)

// Lifecycle ---
onMounted(async () => {
	bucketsLoaded.value = false
	await fetchBuckets()
	bucketsLoaded.value = true
})

// When navigating between timeline / favorites / partners / archive, Vue Router reuses this
// component instance — onMounted does NOT fire again. Watch the props instead.
watch([() => props.isFavorite, () => props.userId, () => props.visibility, () => store.assetsMovedGeneration], async () => {
	releaseScrollTarget()
	scheduler.setDataset(getDatasetId())
	resetScroll()
	bucketsLoaded.value = false
	await fetchBuckets()
	bucketsLoaded.value = true
})

// When favorites are mutated externally (e.g. removed via toolbar), re-trigger
// the window watcher by resetting scroll — buckets ref already changed reactively.
watch(() => store.favoriteBuckets.length, (newLen, oldLen) => {
	if (props.isFavorite && newLen !== oldLen) {
		loadingSet.value = new Set()
	}
})

onBeforeUnmount(() => {
	releaseScrollTarget()
	scheduler.destroy()
})

function scrollToTop() {
	scrollContainer.value?.scrollTo({ top: 0, behavior: 'smooth' })
}
</script>

<style scoped>
.timeline-view {
	display: flex;
	flex-direction: column;
	height: 100%;
}

.timeline-view__loading {
	display: flex;
	justify-content: center;
	margin-top: 64px;
}

.timeline-view__scroll {
	flex: 1;
	overflow-y: auto;
	position: relative;
}

.timeline-view__runway {
	position: relative;
	width: 100%;
}

.timeline-view__bucket {
	position: absolute;
	top: 0;
	left: 0;
	right: 0;
	padding: 15px 16px 0;
}

.timeline-view__bucket-header {
	height: 32px;
	margin-bottom: 6px;
	display: flex;
	align-items: center;
	gap: 8px;
}

.timeline-view__bucket-label {
	font-size: 13px;
	font-weight: 600;
	color: var(--color-main-text);
}

.timeline-view__bucket-count {
	font-size: 11px;
	color: var(--color-text-maxcontrast);
}

.timeline-view__select-bucket {
	all: unset;
	box-sizing: border-box;
	width: 28px;
	height: 28px;
	margin-left: auto;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 6px;
	cursor: pointer;
	color: var(--color-text-maxcontrast);
}

.timeline-view__select-bucket:hover {
	color: var(--color-main-text);
	background: var(--color-background-hover);
}

.timeline-view__select-bucket:focus-visible {
	outline: 2px solid var(--color-primary);
	outline-offset: 2px;
}

.timeline-view__empty-header {
	padding: 7px 16px;
	display: flex;
	align-items: center;
	background: var(--color-main-background);
	border-bottom: 1px solid var(--color-border-dark);
}

/* ---- Sticky date — slim & elegant ---- */
.timeline-view__sticky-date {
	position: sticky;
	top: 0;
	z-index: 10;
	padding: 7px 16px;
	display: flex;
	align-items: center;
	gap: 8px;
	background: var(--color-main-background);
	pointer-events: none;
	border-bottom: 1px solid var(--color-border-dark);
}

/* ---- Sticky bar controls (mode toggle + layout toggle) ---- */
.timeline-view__controls {
	margin-left: auto;
	display: flex;
	align-items: center;
	gap: 8px;
	pointer-events: auto; /* re-enable clicks, parent has pointer-events: none */
}

.timeline-view__controls-divider {
	width: 1px;
	height: 18px;
	background: var(--color-border-dark);
}

.timeline-view__sticky-label {
	font-size: 13px;
	font-weight: 600;
	letter-spacing: 0.01em;
	color: var(--color-main-text);
}

.timeline-view__sticky-count {
	font-size: 11px;
	font-weight: 400;
	color: var(--color-text-maxcontrast);
	background: var(--color-background-dark);
	border-radius: 20px;
	padding: 1px 7px;
}

/* ---- Scroll-to-top FAB ---- */
.timeline-view__fab {
	all: unset;
	box-sizing: border-box;
	position: fixed;
	bottom: 28px;
	right: 28px;
	z-index: 50;
	width: 44px;
	height: 44px;
	border-radius: 50%;
	background: var(--color-main-background);
	border: 1px solid var(--color-border);
	box-shadow: 0 4px 16px rgba(0,0,0,0.18);
	display: flex;
	align-items: center;
	justify-content: center;
	cursor: pointer;
	color: var(--color-main-text);
	transition: box-shadow 0.2s ease, transform 0.2s ease, background 0.15s;
}

.timeline-view__fab svg {
	width: 22px;
	height: 22px;
	fill: currentColor;
	display: block;
}

.timeline-view__fab:hover {
	box-shadow: 0 6px 24px rgba(0,0,0,0.26);
	transform: translateY(-2px);
	background: var(--color-background-hover);
}

/* FAB enter/leave transition */
.timeline-fab-enter-active,
.timeline-fab-leave-active {
	transition: opacity 0.2s ease, transform 0.2s ease;
}
.timeline-fab-enter-from,
.timeline-fab-leave-to {
	opacity: 0;
	transform: translateY(12px);
}

.timeline-view__bucket-loading {
	display: flex;
	justify-content: center;
	padding: 16px;
}

.timeline-view__bucket-placeholder {
	background: var(--color-background-dark);
	border-radius: 8px;
	opacity: 0.15;
}
</style>
