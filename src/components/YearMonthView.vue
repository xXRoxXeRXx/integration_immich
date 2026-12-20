<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div class="year-month-view">
		<div class="year-month-view__header">
			<nav class="year-month-view__breadcrumb"
				:aria-label="t('integration_immich', 'Breadcrumb')">
				<router-link :to="{ name: 'years' }" class="year-month-view__crumb-link">
					{{ t('integration_immich', 'All years') }}
				</router-link>
				<span class="year-month-view__crumb-sep" aria-hidden="true">›</span>
				<router-link :to="{ name: 'years-months', params: { year: String(year) } }"
					class="year-month-view__crumb-link">
					{{ year }}
				</router-link>
				<span class="year-month-view__crumb-sep" aria-hidden="true">›</span>
				<router-link :to="{ name: 'years-month', params: { year: String(year), month: monthPadded } }"
					class="year-month-view__crumb-link year-month-view__crumb-link--current"
					aria-current="page">
					{{ monthLabel }}
				</router-link>
			</nav>
			<div class="year-month-view__nav">
				<button
					type="button"
					class="year-month-view__nav-btn"
					:disabled="!adjacentMonths.previous"
					:title="previousMonthTitle"
					:aria-label="t('integration_immich', 'Previous month')"
					@click="goToMonth(adjacentMonths.previous)">
					<ChevronLeftIcon :size="18" />
				</button>
				<button
					type="button"
					class="year-month-view__nav-btn"
					:disabled="!adjacentMonths.next"
					:title="nextMonthTitle"
					:aria-label="t('integration_immich', 'Next month')"
					@click="goToMonth(adjacentMonths.next)">
					<ChevronRightIcon :size="18" />
				</button>
			</div>
			<div class="year-month-view__controls">
				<BrowseModeToggle
					mode="years"
					@select="onSelectBrowseMode" />
				<span class="year-month-view__controls-divider" aria-hidden="true" />
				<LayoutToggle />
			</div>
		</div>

		<NcEmptyContent v-if="store.error"
			:name="t('integration_immich', 'Error')"
			:description="store.error">
			<template #icon>
				<AlertIcon :size="64" />
			</template>
		</NcEmptyContent>

		<NcLoadingIcon v-else-if="isLoading"
			:size="64"
			class="year-month-view__loading" />

		<NcEmptyContent v-else-if="monthAssets.length === 0"
			:name="t('integration_immich', 'No photos')"
			:description="t('integration_immich', 'No photos found for {period}.', { period: periodLabel })">
			<template #icon>
				<ImageIcon :size="64" />
			</template>
		</NcEmptyContent>

		<div v-else class="year-month-view__content">
			<PhotoGrid
				:assets="monthAssets"
				selectable
				:layout="store.gridLayout"
				@click="(_, idx) => openLightbox(idx)" />
		</div>
	</div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { NcEmptyContent, NcLoadingIcon } from '@nextcloud/vue'
import { getCanonicalLocale, translate as t } from '@nextcloud/l10n'
import AlertIcon from 'vue-material-design-icons/Alert.vue'
import ChevronLeftIcon from 'vue-material-design-icons/ChevronLeft.vue'
import ChevronRightIcon from 'vue-material-design-icons/ChevronRight.vue'
import ImageIcon from 'vue-material-design-icons/Image.vue'
import { useImmichStore } from '../store/immich.js'
import {
	findAdjacentMonthBuckets,
	findMonthBucket,
	formatTimeBucket,
	formatTimeBucketMonth,
} from '../services/timeBuckets.js'
import BrowseModeToggle from './BrowseModeToggle.vue'
import LayoutToggle from './LayoutToggle.vue'
import PhotoGrid from './PhotoGrid.vue'

const props = defineProps({
	year: {
		type: Number,
		required: true,
	},
	month: {
		type: Number,
		required: true,
	},
})

const store = useImmichStore()
const router = useRouter()

const loadingBucket = ref(false)
const hadAssets = ref(false)
let activeController = null

const monthPadded = computed(() => String(props.month).padStart(2, '0'))
const syntheticBucketKey = computed(() => `${String(props.year).padStart(4, '0')}-${monthPadded.value}-01T00:00:00.000Z`)

const currentBucket = computed(() => findMonthBucket(store.timelineBuckets, props.year, props.month))
const currentTimeBucket = computed(() => currentBucket.value?.timeBucket ?? null)
const adjacentMonths = computed(() => findAdjacentMonthBuckets(store.timelineBuckets, props.year, props.month))

const previousMonthTitle = computed(() => (
	adjacentMonths.value.previous
		? formatTimeBucket(adjacentMonths.value.previous.timeBucket, getCanonicalLocale())
		: t('integration_immich', 'Previous month')
))

const nextMonthTitle = computed(() => (
	adjacentMonths.value.next
		? formatTimeBucket(adjacentMonths.value.next.timeBucket, getCanonicalLocale())
		: t('integration_immich', 'Next month')
))

const monthAssets = computed(() => {
	if (!currentTimeBucket.value) return []
	return store.timelineAssets[currentTimeBucket.value] ?? []
})

const monthLabel = computed(() => formatTimeBucketMonth(
	currentTimeBucket.value ?? syntheticBucketKey.value,
	getCanonicalLocale(),
))

const periodLabel = computed(() => formatTimeBucket(
	currentTimeBucket.value ?? syntheticBucketKey.value,
	getCanonicalLocale(),
))

const isLoading = computed(() => (
	(store.loading && store.timelineBuckets.length === 0)
	|| loadingBucket.value
))

function openLightbox(index) {
	store.openLightbox(monthAssets.value, index)
}

function goToMonth(target) {
	if (!target) return
	router.push({
		name: 'years-month',
		params: { year: String(target.year), month: target.monthPadded },
	})
}

function onSelectBrowseMode(mode) {
	if (mode === 'timeline') {
		store.setBrowseMode('timeline')
		router.push({
			name: 'timeline',
			query: { bucket: currentTimeBucket.value ?? syntheticBucketKey.value },
		})
	}
}

function redirectToYearMonths() {
	router.replace({
		name: 'years-months',
		params: { year: String(props.year) },
	})
}

async function loadMonth({ redirectIfEmpty = false } = {}) {
	if (activeController) {
		activeController.abort()
	}
	const controller = new AbortController()
	activeController = controller

	if (store.timelineBuckets.length === 0) {
		await store.fetchTimelineBuckets()
	}
	if (controller.signal.aborted) return

	const bucket = currentBucket.value
	if (!bucket) {
		if (redirectIfEmpty && !store.error) {
			redirectToYearMonths()
		}
		return
	}

	if (!store.timelineAssets[bucket.timeBucket]) {
		loadingBucket.value = true
		try {
			await store.fetchTimelineBucket(bucket.timeBucket, controller.signal)
		} catch {
			// store.error is already set by fetchTimelineBucket
		} finally {
			if (activeController === controller) {
				loadingBucket.value = false
			}
		}
	}
	if (controller.signal.aborted) return

	if (monthAssets.value.length > 0) {
		hadAssets.value = true
	} else if (redirectIfEmpty && !store.error) {
		redirectToYearMonths()
	}
}

onMounted(() => {
	loadMonth()
})

watch(() => [props.year, props.month], () => {
	hadAssets.value = false
	loadMonth()
})

watch(() => monthAssets.value.length, (length) => {
	if (length > 0) {
		hadAssets.value = true
		return
	}
	// In-place deletions (removeAssetFromAllCaches) mutate timelineAssets[bucket]
	// without clearing timelineBuckets or incrementing assetsMovedGeneration.
	if (hadAssets.value && currentBucket.value && !isLoading.value && !store.error) {
		redirectToYearMonths()
	}
})

watch(() => store.assetsMovedGeneration, () => {
	loadMonth({ redirectIfEmpty: true })
})

onBeforeUnmount(() => {
	if (activeController) {
		activeController.abort()
		activeController = null
	}
})
</script>

<style scoped>
.year-month-view {
	display: flex;
	flex-direction: column;
	height: 100%;
	overflow-y: auto;
}

.year-month-view__header {
	position: sticky;
	top: 0;
	z-index: 10;
	padding: 7px 16px;
	display: flex;
	align-items: center;
	gap: 8px;
	background: var(--color-main-background);
	border-bottom: 1px solid var(--color-border-dark);
}

.year-month-view__breadcrumb {
	display: flex;
	align-items: center;
	gap: 6px;
	min-width: 0;
	font-size: 13px;
	letter-spacing: 0.01em;
}

.year-month-view__crumb-link {
	color: var(--color-text-maxcontrast);
	text-decoration: none;
	font-weight: 500;
	border-radius: 4px;
	padding: 2px 4px;
}

.year-month-view__crumb-link:hover {
	color: var(--color-main-text);
	background: var(--color-background-hover);
}

.year-month-view__crumb-link:focus-visible {
	outline: 2px solid var(--color-primary);
	outline-offset: 2px;
}

.year-month-view__crumb-link--current {
	color: var(--color-main-text);
	font-weight: 600;
}

.year-month-view__crumb-sep {
	color: var(--color-text-maxcontrast);
	user-select: none;
}

.year-month-view__nav {
	display: flex;
	align-items: center;
	gap: 2px;
}

.year-month-view__nav-btn {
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

.year-month-view__nav-btn:hover:not(:disabled) {
	color: var(--color-main-text);
	background: var(--color-background-hover);
}

.year-month-view__nav-btn:focus-visible {
	outline: 2px solid var(--color-primary);
	outline-offset: 2px;
}

.year-month-view__nav-btn:disabled {
	opacity: 0.35;
	cursor: default;
}

.year-month-view__controls {
	margin-left: auto;
	display: flex;
	align-items: center;
	gap: 8px;
}

.year-month-view__controls-divider {
	width: 1px;
	height: 18px;
	background: var(--color-border-dark);
}

.year-month-view__loading {
	display: flex;
	justify-content: center;
	margin: 48px auto;
}

.year-month-view__content {
	padding: 8px 16px 24px;
}
</style>
