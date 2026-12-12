<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div class="timeline-view">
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
			:name="t('integration_immich', 'No photos')"
			:description="emptyDescription">
			<template #icon>
				<ImageIcon :size="64" />
			</template>
		</NcEmptyContent>

		<!-- Virtual scroll container (month/day). The year overview needs no
		     extra request: it is summed from the month buckets already loaded. -->
		<div v-else-if="isYearOverview"
			class="timeline-view__year-overview">
			<div class="timeline-view__overview-bar">
				<GroupingButtons />
			</div>
						<section v-if="isMainTimeline && memoryCards.length > 0" class="timeline-view__memories" aria-label="memories">
				<div class="timeline-view__memories-head">
					<strong>{{ t('integration_immich', 'On this day') }}</strong>
					<router-link :to="{ name: 'memories' }" class="timeline-view__memories-link">{{ t('integration_immich', 'All memories') }}</router-link>
				</div>
				<div class="timeline-view__memory-cards">
					<button v-for="memory in memoryCards" :key="memory.id" type="button" class="timeline-view__memory-card"
						:title="memoryCardTitle(memory)" @click="openMemoryCard(memory)">
						<img v-if="memory.assets?.[0]" :src="getThumbnailUrl(memory.assets[0].id)" :alt="memoryCardTitle(memory)" loading="lazy" class="timeline-view__memory-cover">
						<div v-else class="timeline-view__memory-placeholder"><HistoryIcon :size="32" /></div>
						<span class="timeline-view__memory-overlay">
							<CakeIcon v-if="memory.type === 'birthday'" :size="16" />
							<HistoryIcon v-else :size="16" />
							{{ memoryCardTitle(memory) }}
						</span>
					</button>
				</div>
			</section>
			<div class="timeline-view__year-cards">
				<article v-for="row in yearSummary" :key="row.year" class="timeline-view__year-card">
					<button class="timeline-view__year-cover"
						:title="t('integration_immich', 'Open {year}', { year: row.year })"
						@click="jumpToMonth(row.coverTimeBucket)">
						<img v-if="yearCoverAsset(row)"
							:src="getThumbnailUrl(yearCoverAsset(row).id, isLockedAsset(yearCoverAsset(row)))"
							:alt="String(row.year)"
							loading="lazy"
							class="timeline-view__year-cover-image">
						<div v-else class="timeline-view__year-cover-placeholder">
							<ImageIcon :size="48" />
						</div>
						<div class="timeline-view__year-cover-overlay">
							<span class="timeline-view__year-label">{{ row.year }}</span>
							<span class="timeline-view__year-count">{{ n('integration_immich', '{count} photo', '{count} photos', row.count, { count: row.count }) }}</span>
						</div>
					</button>
				</article>
			</div>
			<NcEmptyContent v-if="yearSummary.length === 0"
				:name="t('integration_immich', 'No photos')"
				:description="emptyDescription">
				<template #icon><ImageIcon :size="64" /></template>
			</NcEmptyContent>
		</div>

		<!-- Month grouping: one card per month, grouped by year. Clicking a
		     card opens that month in the day view (photos grouped by day). -->
		<div v-else-if="isMonthGrouping"
			class="timeline-view__month-overview">
			<div class="timeline-view__overview-bar">
				<GroupingButtons />
			</div>
						<section v-if="isMainTimeline && memoryCards.length > 0" class="timeline-view__memories" aria-label="memories">
				<div class="timeline-view__memories-head">
					<strong>{{ t('integration_immich', 'On this day') }}</strong>
					<router-link :to="{ name: 'memories' }" class="timeline-view__memories-link">{{ t('integration_immich', 'All memories') }}</router-link>
				</div>
				<div class="timeline-view__memory-cards">
					<button v-for="memory in memoryCards" :key="memory.id" type="button" class="timeline-view__memory-card"
						:title="memoryCardTitle(memory)" @click="openMemoryCard(memory)">
						<img v-if="memory.assets?.[0]" :src="getThumbnailUrl(memory.assets[0].id)" :alt="memoryCardTitle(memory)" loading="lazy" class="timeline-view__memory-cover">
						<div v-else class="timeline-view__memory-placeholder"><HistoryIcon :size="32" /></div>
						<span class="timeline-view__memory-overlay">
							<CakeIcon v-if="memory.type === 'birthday'" :size="16" />
							<HistoryIcon v-else :size="16" />
							{{ memoryCardTitle(memory) }}
						</span>
					</button>
				</div>
			</section>
			<section v-for="row in yearSummary" :key="row.year" class="timeline-view__month-year">
				<h2 class="timeline-view__month-year-title"><button type="button" class="timeline-view__date-part timeline-view__year-jump" :title="t('integration_immich', 'Open year overview')" @click="openYearOverview">{{ row.year }}</button></h2>
				<div class="timeline-view__month-cards">
					<button v-for="month in row.months" :key="month.timeBucket"
						class="timeline-view__month-card"
						:title="formatBucketDate(month.timeBucket)"
						@click="openMonthInDayView(month.timeBucket)">
						<img v-if="monthCoverAsset(month)"
							:src="getThumbnailUrl(monthCoverAsset(month).id, isLockedAsset(monthCoverAsset(month)))"
							:alt="formatBucketDate(month.timeBucket)"
							loading="lazy"
							class="timeline-view__month-cover-image">
						<div v-else class="timeline-view__month-cover-placeholder">
							<ImageIcon :size="40" />
						</div>
						<div class="timeline-view__month-cover-overlay">
							<span class="timeline-view__month-label">{{ formatMonthName(month.timeBucket) }}</span>
							<span class="timeline-view__month-count">{{ n('integration_immich', '{count} photo', '{count} photos', month.count, { count: month.count }) }}</span>
						</div>
					</button>
				</div>
			</section>
		</div>

		<div v-else
			ref="scrollContainer"
			class="timeline-view__scroll"
			@scroll="onScroll">
			<!-- Sticky date overlay -->
			<div ref="stickyDate" class="timeline-view__sticky-date">
				<button v-if="currentBucketTimeBucket" type="button" class="timeline-view__sticky-label timeline-view__sticky-jump"
						:title="t('integration_immich', 'Open month overview')"
						:aria-label="t('integration_immich', 'Open month overview: {date}', { date: currentBucketLabel })"
						@click="openMonthOverview">{{ currentBucketLabel }}</button>
					<button v-else type="button" class="timeline-view__sticky-label timeline-view__sticky-jump"
						:title="t('integration_immich', 'Open month overview')"
						:aria-label="t('integration_immich', 'Open month overview')"
						@click="store.setTimelineGrouping('month')">{{ currentBucketLabel }}</button>
				<span class="timeline-view__sticky-count">{{ currentBucketCount }}</span>
				<div class="timeline-view__layout-toggle">
					<DayLayoutButtons v-if="store.timelineGrouping === 'day'" />
					<GroupingButtons />
					<button
						class="timeline-view__layout-btn"
						:class="{ 'timeline-view__layout-btn--active': store.gridLayout === 'grid' }"
						:title="t('integration_immich', 'Square grid')"
						:aria-label="t('integration_immich', 'Square grid')"
						@click="setLayout('grid')">
						<ViewGridIcon :size="16" />
					</button>
					<button
						class="timeline-view__layout-btn"
						:class="{ 'timeline-view__layout-btn--active': store.gridLayout === 'masonry' }"
						:title="t('integration_immich', 'Masonry grid')"
						:aria-label="t('integration_immich', 'Masonry grid')"
						@click="setLayout('masonry')">
						<ViewQuiltIcon :size="16" />
					</button>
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
			<section v-if="isMainTimeline && memoryCards.length > 0" class="timeline-view__memories" aria-label="memories">
				<div class="timeline-view__memories-head">
					<strong>{{ t('integration_immich', 'On this day') }}</strong>
					<router-link :to="{ name: 'memories' }" class="timeline-view__memories-link">{{ t('integration_immich', 'All memories') }}</router-link>
				</div>
				<div class="timeline-view__memory-cards">
					<button v-for="memory in memoryCards" :key="memory.id" type="button" class="timeline-view__memory-card"
						:title="memoryCardTitle(memory)" @click="openMemoryCard(memory)">
						<img v-if="memory.assets?.[0]" :src="getThumbnailUrl(memory.assets[0].id)" :alt="memoryCardTitle(memory)" loading="lazy" class="timeline-view__memory-cover">
						<div v-else class="timeline-view__memory-placeholder"><HistoryIcon :size="32" /></div>
						<span class="timeline-view__memory-overlay">
							<CakeIcon v-if="memory.type === 'birthday'" :size="16" />
							<HistoryIcon v-else :size="16" />
							{{ memoryCardTitle(memory) }}
						</span>
					</button>
				</div>
			</section>
			<!-- Spacer to create full scrollable height -->
			<div class="timeline-view__runway" :style="{ height: totalHeight + 'px' }">
				<!-- Only render buckets in the sliding window -->
				<div v-for="index in windowIndices"
					:key="buckets[index].timeBucket"
					class="timeline-view__bucket"
					:style="{ transform: `translateY(${bucketOffsets[index]}px)` }">
					<div class="timeline-view__bucket-header">
						<span class="timeline-view__bucket-label"><button type="button" class="timeline-view__date-part" :title="t('integration_immich', 'Open month overview')" @click.stop="openMonthOverview">{{ formatMonthPart(buckets[index].timeBucket) }}</button> <button type="button" class="timeline-view__date-part" :title="t('integration_immich', 'Open year overview')" @click.stop="openYearOverview">{{ formatYearPart(buckets[index].timeBucket) }}</button></span>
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
																<PhotoGrid v-else-if="assetsCache[buckets[index].timeBucket] && !isDayGrouped" 
						:assets="assetsCache[buckets[index].timeBucket]"
						selectable
						:layout="store.gridLayout"
						@click="(_, idx) => openLightboxFromBucket(idx, index)" />
					<template v-else-if="assetsCache[buckets[index].timeBucket]">
						<div v-for="(group, groupIndex) in groupedAssets[index]"
							:key="group.dayKey ?? 'undated-' + groupIndex"
							class="timeline-view__day-group">
							<div class="timeline-view__day-label">{{ formatDayLabel(group.dayKey) }}</div>
							<PhotoGrid v-if="group.assets.length > 0"
								:assets="group.assets"
								selectable
								:layout="store.gridLayout"
								@click="(_, localIdx) => openLightboxFromDayGroup(index, group, localIdx)" />
						</div>
					</template>
					<div v-else
						class="timeline-view__bucket-placeholder"
						:style="{ height: Math.max(0, bucketHeights[index] - bucketGeometry.verticalChrome) + 'px' }" />
				</div>
			</div>
		</div>
	</div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick, defineComponent, h } from 'vue'
import { NcEmptyContent, NcLoadingIcon } from '@nextcloud/vue'
import { translate as t, translatePlural as n } from '@nextcloud/l10n'
import { useImmichStore } from '../store/immich.js'
import { useVirtualScroll } from '../composables/useVirtualScroll.js'
import { BucketRequestScheduler } from '../services/BucketRequestScheduler.js'
import {
	estimateGridBucketHeight,
	estimateMasonryBucketHeight,
	getBucketIndexAtOffset,
	getCumulativeOffsets,
	evictDistantBuckets as evictLoadedBuckets,
	getLightboxAssetsInBucketOrder,
	getResponsiveBucketGeometry,
	getTotalHeight,
	getWindowPriority,
	getVirtualWindowIndices,
} from '../services/virtualScrollGeometry.js'
import { groupAssetsByDay, summarizeBucketsByYear, findBucketIndexForTimeBucket } from '../services/timelineGrouping.js'
import { getThumbnailUrl, isLockedAsset, getMemories } from '../services/api.js'
import PhotoGrid from './PhotoGrid.vue'
import AlertIcon from 'vue-material-design-icons/Alert.vue'
import ImageIcon from 'vue-material-design-icons/Image.vue'
import ViewGridIcon from 'vue-material-design-icons/ViewGrid.vue'
import ViewQuiltIcon from 'vue-material-design-icons/ViewQuilt.vue'
import CheckboxMultipleOutlineIcon from 'vue-material-design-icons/CheckboxMultipleOutline.vue'
import HistoryIcon from 'vue-material-design-icons/History.vue'
import CakeIcon from 'vue-material-design-icons/CakeVariant.vue'

// Small grouping switch (year / month / day) next to the layout toggle. Defined
// here so it shares the store instance without a new file.
const GroupingButtons = defineComponent({
	setup() {
		const s = useImmichStore()
		const modes = [
			{ value: 'year', label: t('integration_immich', 'Year'), title: t('integration_immich', 'Year overview: one card per year') },
			{ value: 'month', label: t('integration_immich', 'Month'), title: t('integration_immich', 'Month overview: one card per month, grouped by year') },
			{ value: 'day', label: t('integration_immich', 'Day'), title: t('integration_immich', 'Day view: photos in the timeline (default)') },
		]
		return () => h('div', { class: 'timeline-view__grouping' }, modes.map(mode => h('button', {
			key: mode.value,
			class: ['timeline-view__grouping-btn', { 'timeline-view__grouping-btn--active': s.timelineGrouping === mode.value }],
			title: mode.title,
			'aria-label': mode.title,
			onClick: () => s.setTimelineGrouping(mode.value),
		}, mode.label)))
	},
})

// Day sub-layout switch, shown only in the day view: grouped by day with
// headers, or all photos side by side in one flat grid.
const DayLayoutButtons = defineComponent({
	setup() {
		const s = useImmichStore()
		const modes = [
			{ value: 'grouped', label: t('integration_immich', 'Grouped by day'), title: t('integration_immich', 'Group photos by day with day headers') },
			{ value: 'flat', label: t('integration_immich', 'All side by side'), title: t('integration_immich', 'Show all photos side by side without day grouping') },
		]
		return () => h('div', { class: 'timeline-view__grouping timeline-view__day-layout' }, modes.map(mode => h('button', {
			key: mode.value,
			class: ['timeline-view__grouping-btn', { 'timeline-view__grouping-btn--active': s.dayLayout === mode.value }],
			title: mode.title,
			'aria-label': mode.title,
			onClick: () => s.setDayLayout(mode.value),
		}, mode.label)))
	},
})

const props = defineProps({
	assetType: { type: String, default: null },
	isFavorite: { type: Boolean, default: false },
	userId: { type: String, default: null },
	// 'archive': the assets hidden from the timeline
	visibility: { type: String, default: null },
})

const store = useImmichStore()

// "On this day" memory cards, shown at the top of the main timeline
// (all media only). Loaded once per mount; clicking opens the full
// memories page, clicking a cover opens that memory in the lightbox.
const memoryCards = ref([])
const isMainTimeline = computed(() => !props.assetType && !props.isFavorite && !props.userId && !props.visibility)
function memoryCardYears(memory) {
	const y = Number(memory?.data?.year)
	return Number.isFinite(y) && y > 0 ? Math.round(y) : null
}
function memoryCardTitle(memory) {
	const years = memoryCardYears(memory)
	if (memory?.type === 'birthday') {
		return years === 1
			? t('integration_immich', 'Birthday today — 1 year ago')
			: years
				? t('integration_immich', 'Birthday today — {count} years ago', { count: years })
				: t('integration_immich', 'Birthday today')
	}
	return years === 1
		? t('integration_immich', 'On this day — 1 year ago')
		: years
			? t('integration_immich', 'On this day — {count} years ago', { count: years })
			: t('integration_immich', 'On this day')
}
function openMemoryCard(memory) {
	const assets = (memory?.assets || []).filter(a => a?.id)
	if (assets.length === 0) return
	store.openLightbox(assets, 0)
}
async function loadMemoryCards() {
	if (!isMainTimeline.value) return
	try {
		const res = await getMemories({ for: new Date().toISOString().slice(0, 10), size: 12 })
		memoryCards.value = (Array.isArray(res.data) ? res.data : []).filter(m => (m.assets || []).some(a => a?.id))
	} catch {
		memoryCards.value = []
	}
}

onMounted(loadMemoryCards)

const emptyDescription = computed(() => props.visibility === 'archive'
	? t('integration_immich', 'Archived photos and videos are hidden from the timeline and show up here.')
	: t('integration_immich', 'Your Immich library does not contain any photos yet.'))

// Point to the right store state based on assetType / isFavorite prop
const buckets = computed(() => {
	if (props.visibility) return store.visibilityBuckets[props.visibility] || []
	if (props.userId) return store.partnerBuckets[props.userId] || []
	if (props.isFavorite) return store.favoriteBuckets
	if (props.assetType) return store.filteredBuckets[props.assetType]
	return store.timelineBuckets
})
const assetsCache = computed(() => {
	if (props.visibility) return store.visibilityAssets[props.visibility] || {}
	if (props.userId) return store.partnerAssets[props.userId] || {}
	if (props.isFavorite) return store.favoriteAssets
	if (props.assetType) return store.filteredAssets[props.assetType]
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
	if (props.assetType) return `filtered:${props.assetType}`
	return 'timeline'
}
scheduler.setDataset(getDatasetId())
const loadingSet = scheduler.loadingKeys
const stickyDate = ref(null)

const {
	scrollContainer,
	scrollTop,
	viewportHeight,
	containerWidth,
	viewportWidth,
	stickyOffset,
	onScroll,
	resetScroll,
} = useVirtualScroll({
	onLargeScrollJump: () => scheduler.setVisibleKeys([]),
	stickyElement: stickyDate,
})

// --- Layout toggle ---
function setLayout(layout) {
	store.setGridLayout(layout)
}

const bucketGeometry = computed(() => getResponsiveBucketGeometry({
	containerWidth: containerWidth.value,
	viewportWidth: viewportWidth.value,
	gridBreakpoint: 480,
	bucketPaddingBreakpoint: null,
	desktopHorizontalPadding: 32,
	desktopVerticalChrome: 53,
	mobileVerticalChrome: 53,
}))

// Track actual measured heights (initially estimated). In day grouping each
// day group adds a small header line on top of the plain bucket height.
const DAY_HEADER_HEIGHT = 24
const isDayGrouping = computed(() => store.timelineGrouping === 'day')
const isDayGrouped = computed(() => isDayGrouping.value && store.dayLayout === 'grouped')
const isYearOverview = computed(() => store.timelineGrouping === 'year')
const isMonthGrouping = computed(() => store.timelineGrouping === 'month')
const groupedAssets = computed(() => buckets.value.map(bucket =>
	groupAssetsByDay(assetsCache.value[bucket.timeBucket] || [])))
const yearSummary = computed(() => summarizeBucketsByYear(buckets.value))

// Cover photo per year card: the first photo of the year's newest month.
// Reuses already loaded bucket assets; otherwise loads only that one month
// (through the scheduler, max. 2 at a time) and unloads it again afterwards,
// so the year view does not keep a whole month per year in memory.
const yearCoverAssets = ref({})
const yearCoverLoading = new Set()

function yearCoverAsset(row) {
	return yearCoverAssets.value[row.year]
		|| (assetsCache.value[row.coverTimeBucket] || []).find(asset => asset?.id)
		|| null
}

async function ensureYearCovers() {
	if (!isYearOverview.value) return
	for (const row of yearSummary.value) {
		if (yearCoverAsset(row) || yearCoverLoading.has(row.year)) continue
		yearCoverLoading.add(row.year)
		try {
			const datasetId = getDatasetId()
			const loaded = await loadBucket(row.coverTimeBucket, { priority: 0, retain: true })
			if (!loaded || datasetId !== getDatasetId()) continue
			const first = (assetsCache.value[row.coverTimeBucket] || []).find(asset => asset?.id)
			if (first) yearCoverAssets.value = { ...yearCoverAssets.value, [row.year]: first }
			unloadBucket(row.coverTimeBucket)
		} catch { /* keep the placeholder; the month view still works */ } finally {
			yearCoverLoading.delete(row.year)
		}
	}
}

watch([isYearOverview, yearSummary], () => { ensureYearCovers() }, { immediate: true })
const bucketHeights = computed(() => {
	return buckets.value.map((b, bucketIndex) => {
		let height = store.gridLayout === 'masonry'
			? estimateMasonryBucketHeight(b.count, assetsCache.value[b.timeBucket], bucketGeometry.value)
			: estimateGridBucketHeight(b.count, bucketGeometry.value)
		if (isDayGrouped.value) {
			const groups = groupedAssets.value[bucketIndex] || []
			height += groups.filter(group => group.assets.length > 0).length * DAY_HEADER_HEIGHT
		}
		return height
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
	stickyOffset.value,
))

// --- Fetch/unload helpers depending on assetType / isFavorite ---
async function fetchBuckets() {
	if (props.visibility) {
		await store.fetchVisibilityBuckets(props.visibility)
	} else if (props.userId) {
		await store.fetchPartnerBuckets(props.userId)
	} else if (props.isFavorite) {
		await store.fetchFavoriteBuckets()
	} else if (props.assetType) {
		await store.fetchFilteredBuckets(props.assetType)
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
	} else if (context.assetType) {
		return store.fetchFilteredBucket(context.assetType, timeBucket, signal)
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
	} else if (props.assetType) {
		store.unloadFilteredBucket(props.assetType, timeBucket)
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
		assetType: props.assetType,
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

// Day grouping reorders the assets inside one bucket (newest day first), so
// the click index inside a day group must be mapped back to the bucket order
// that the lightbox walk uses.
function openLightboxFromDayGroup(bucketIndex, group, localIdx) {
	const bucketAssets = assetsCache.value[buckets.value[bucketIndex]?.timeBucket] || []
	const clicked = group.assets[localIdx]
	const bucketLocalIdx = clicked ? bucketAssets.indexOf(clicked) : localIdx
	openLightboxFromBucket(bucketLocalIdx >= 0 ? bucketLocalIdx : 0, bucketIndex)
}

function formatBucketDate(timeBucket) {
	const date = new Date(timeBucket)
	return date.toLocaleDateString(undefined, { year: 'numeric', month: 'long' })
}

function formatMonthName(timeBucket) {
	return new Date(timeBucket).toLocaleDateString(undefined, { month: 'long' })
}

// Cover photo per month card (first photo of that month, same loading idea
// as the year cards: reuse loaded assets, else load just this month once).
const monthCoverAssets = ref({})
const monthCoverLoading = new Set()

function monthCoverAsset(month) {
	return monthCoverAssets.value[month.timeBucket]
		|| (assetsCache.value[month.timeBucket] || []).find(asset => asset?.id)
		|| null
}

async function ensureMonthCovers() {
	if (!isMonthGrouping.value) return
	for (const row of yearSummary.value) {
		for (const month of row.months) {
			const key = month.timeBucket
			if (monthCoverAsset(month) || monthCoverLoading.has(key)) continue
			monthCoverLoading.add(key)
			try {
				const datasetId = getDatasetId()
				const loaded = await loadBucket(key, { priority: 0, retain: true })
				if (!loaded || datasetId !== getDatasetId()) continue
				const first = (assetsCache.value[key] || []).find(asset => asset?.id)
				if (first) monthCoverAssets.value = { ...monthCoverAssets.value, [key]: first }
				unloadBucket(key)
			} catch { /* keep the placeholder */ } finally {
				monthCoverLoading.delete(key)
			}
		}
	}
}

watch([isMonthGrouping, yearSummary], () => { ensureMonthCovers() }, { immediate: true })

function openMonthInDayView(timeBucket) {
	jumpToMonth(timeBucket)
}

function formatDayLabel(dayKey) {
	if (!dayKey) return t('integration_immich', 'No date')
	return new Date(dayKey + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short', day: '2-digit', month: 'long', year: 'numeric' })
}

let pendingJumpTimeBucket = null
let pendingJumpGrouping = null

function jumpToMonth(timeBucket) {
	pendingJumpTimeBucket = timeBucket
	pendingJumpGrouping = 'day'
	store.setTimelineGrouping('day')
	restoreJumpIfPending()
}

async function restoreJumpIfPending() {
	if (!pendingJumpTimeBucket || pendingJumpGrouping !== store.timelineGrouping) return
	await nextTick()
	requestAnimationFrame(() => {
		if (!pendingJumpTimeBucket || pendingJumpGrouping !== store.timelineGrouping) return
		const index = findBucketIndexForTimeBucket(buckets.value, pendingJumpTimeBucket)
		if (index >= 0 && scrollContainer.value) {
			const top = (bucketOffsets.value[index] ?? 0) + stickyOffset.value
			scrollContainer.value.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
		}
		pendingJumpTimeBucket = null
		pendingJumpGrouping = null
	})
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
	return getBucketIndexAtOffset(bucketOffsets.value, scrollTop.value, stickyOffset.value)
})

const currentBucketLabel = computed(() => {
	if (buckets.value.length === 0) return ''
	return formatBucketDate(buckets.value[currentBucketIndex.value].timeBucket)
})

const currentBucketTimeBucket = computed(() => buckets.value.length
	? buckets.value[currentBucketIndex.value]?.timeBucket || null
	: null)

function formatMonthPart(timeBucket) {
	if (!timeBucket) return ''
	return new Date(timeBucket).toLocaleDateString(undefined, { month: 'long' })
}

function formatYearPart(timeBucket) {
	if (!timeBucket) return ''
	return String(new Date(timeBucket).getFullYear())
}

function openMonthOverview() {
	store.setTimelineGrouping('month')
}

function openYearOverview() {
	store.setTimelineGrouping('year')
}

const currentBucketCount = computed(() => {
	if (buckets.value.length === 0) return 0
	return buckets.value[currentBucketIndex.value].count
})

// Lifecycle ---
onMounted(async () => {
	await fetchBuckets()
})

// When navigating between timeline / photos / videos / favorites, Vue Router reuses this
// component instance — onMounted does NOT fire again. Watch the props instead.
watch([() => props.assetType, () => props.isFavorite, () => props.userId, () => props.visibility, () => store.assetsMovedGeneration], async () => {
	scheduler.setDataset(getDatasetId())
	resetScroll()
	await fetchBuckets()
})

// When favorites are mutated externally (e.g. removed via toolbar), re-trigger
// the window watcher by resetting scroll — buckets ref already changed reactively.
watch(() => store.favoriteBuckets.length, (newLen, oldLen) => {
	if (props.isFavorite && newLen !== oldLen) {
		loadingSet.value = new Set()
	}
})

// When grouping changes (year -> month/day), run a pending jump-to-month once
// the scroll container is mounted again.
watch(() => store.timelineGrouping, () => { restoreJumpIfPending() })

onBeforeUnmount(() => {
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

/* Slim bar above the year/month overviews (the day view uses the sticky bar) */
.timeline-view__overview-bar {
	display: flex;
	justify-content: flex-end;
	align-items: center;
	padding: 8px 16px 0;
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

/* ---- Layout toggle ---- */
.timeline-view__layout-toggle {
	margin-left: auto;
	pointer-events: auto; /* re-enable clicks, parent has pointer-events: none */
	display: flex;
	gap: 2px;
}

.timeline-view__layout-btn {
	all: unset;
	box-sizing: border-box;
	width: 28px;
	height: 28px;
	border-radius: 6px;
	display: flex;
	align-items: center;
	justify-content: center;
	cursor: pointer;
	color: var(--color-text-maxcontrast);
	transition: color 0.15s ease, background 0.15s ease;
}

.timeline-view__layout-btn:hover {
	color: var(--color-main-text);
	background: var(--color-background-hover);
}

.timeline-view__layout-btn:focus-visible {
	outline: 2px solid var(--color-primary);
	outline-offset: 2px;
}

.timeline-view__layout-btn--active {
	color: var(--color-primary);
	background: var(--color-primary-element-light);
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

/* ---- Grouping toggle (Year / Month / Day) ---- */
.timeline-view__day-layout {
	margin-right: 4px;
}

.timeline-view__grouping {
	display: flex;
	gap: 2px;
	margin-left: 8px;
	pointer-events: auto;
}

.timeline-view__grouping-btn {
	all: unset;
	box-sizing: border-box;
	min-height: 28px;
	padding: 0 8px;
	border-radius: 6px;
	display: flex;
	align-items: center;
	justify-content: center;
	cursor: pointer;
	color: var(--color-text-maxcontrast);
	font-size: 12px;
	font-weight: 600;
	transition: color 0.15s ease, background 0.15s ease;
}

.timeline-view__grouping-btn:hover {
	color: var(--color-main-text);
	background: var(--color-background-hover);
}

.timeline-view__grouping-btn--active {
	color: var(--color-primary);
	background: var(--color-primary-element-light);
}

/* ---- Day groups inside a month bucket ---- */
.timeline-view__day-label {
	padding: 10px 0 4px;
	font-size: 12px;
	font-weight: 600;
	color: var(--color-text-maxcontrast);
}

/* ---- Year overview: one card per year, with a cover photo ---- */
.timeline-view__year-overview {
	flex: 1;
	overflow-y: auto;
	padding: 16px 24px 32px;
}

.timeline-view__year-cards {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
	gap: 16px;
}

.timeline-view__year-card {
	border-radius: 10px;
	overflow: hidden;
	background: var(--color-background-dark);
}

.timeline-view__year-cover {
	all: unset;
	box-sizing: border-box;
	position: relative;
	display: block;
	width: 100%;
	aspect-ratio: 4 / 3;
	cursor: pointer;
	overflow: hidden;
}

.timeline-view__year-cover-image {
	width: 100%;
	height: 100%;
	object-fit: cover;
	display: block;
}

.timeline-view__year-cover-placeholder {
	width: 100%;
	height: 100%;
	display: flex;
	align-items: center;
	justify-content: center;
	color: var(--color-text-maxcontrast);
	background: var(--color-background-hover);
}

.timeline-view__year-cover-overlay {
	position: absolute;
	inset-inline: 0;
	bottom: 0;
	display: flex;
	align-items: baseline;
	gap: 10px;
	padding: 28px 12px 10px;
	background: linear-gradient(to top, rgba(0, 0, 0, 0.62), transparent);
	color: #fff;
	pointer-events: none;
}

.timeline-view__year-label {
	font-size: 26px;
	font-weight: 700;
	line-height: 1.1;
}

.timeline-view__year-count {
	font-size: 12px;
	opacity: 0.92;
}

/* ---- Month cards, grouped by year ---- */
.timeline-view__month-overview {
	flex: 1;
	overflow-y: auto;
	padding: 8px 24px 32px;
}

.timeline-view__month-year {
	margin-bottom: 24px;
}

.timeline-view__month-year-title {
	font-size: 20px;
	font-weight: 700;
	margin: 8px 0 12px;
	color: var(--color-main-text);
}

.timeline-view__month-cards {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
	gap: 14px;
}

.timeline-view__month-card {
	all: unset;
	box-sizing: border-box;
	position: relative;
	display: block;
	width: 100%;
	aspect-ratio: 4 / 3;
	border-radius: 10px;
	overflow: hidden;
	cursor: pointer;
	background: var(--color-background-dark);
}

.timeline-view__month-cover-image {
	width: 100%;
	height: 100%;
	object-fit: cover;
	display: block;
}

.timeline-view__month-cover-placeholder {
	width: 100%;
	height: 100%;
	display: flex;
	align-items: center;
	justify-content: center;
	color: var(--color-text-maxcontrast);
	background: var(--color-background-hover);
}

.timeline-view__month-cover-overlay {
	position: absolute;
	inset-inline: 0;
	bottom: 0;
	display: flex;
	align-items: baseline;
	gap: 10px;
	padding: 26px 12px 10px;
	background: linear-gradient(to top, rgba(0, 0, 0, 0.62), transparent);
	color: #fff;
	pointer-events: none;
}

.timeline-view__month-label {
	font-size: 19px;
	font-weight: 700;
	line-height: 1.15;
}

.timeline-view__month-count {
	font-size: 12px;
	opacity: 0.92;
}


/* ---- "On this day" memory cards (main timeline only) ---- */
.timeline-view__memories { padding: 12px 24px 0; max-width: 1400px; }
.timeline-view__memories-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 10px; }
.timeline-view__memories-link { color: var(--color-primary-element); text-decoration: none; font-weight: 600; }
.timeline-view__memory-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 12px; }
.timeline-view__memory-card { all: unset; box-sizing: border-box; position: relative; display: block; width: 100%; aspect-ratio: 4 / 3; border-radius: 10px; overflow: hidden; cursor: pointer; background: var(--color-background-dark); }
.timeline-view__memory-card:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 2px; }
.timeline-view__memory-cover { width: 100%; height: 100%; object-fit: cover; display: block; }
.timeline-view__memory-placeholder { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; color: var(--color-text-maxcontrast); background: var(--color-background-hover); }
.timeline-view__memory-overlay { position: absolute; inset-inline: 0; bottom: 0; display: flex; align-items: center; gap: 6px; padding: 24px 10px 8px; background: linear-gradient(to top, rgba(0, 0, 0, 0.62), transparent); color: #fff; font-size: 13px; font-weight: 600; pointer-events: none; text-align: left; }

.timeline-view__sticky-jump { all: unset; box-sizing: border-box; cursor: pointer; font: inherit; color: inherit; }
.timeline-view__sticky-jump:hover { text-decoration: underline; }
.timeline-view__date-part { all: unset; box-sizing: border-box; cursor: pointer; font: inherit; color: inherit; }
.timeline-view__date-part:hover { text-decoration: underline; }
.timeline-view__year-jump { font-size: inherit; font-weight: inherit; }
</style>
