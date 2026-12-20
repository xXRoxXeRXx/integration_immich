<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div class="years-view">
		<div class="years-view__header">
			<span class="years-view__title">{{ t('integration_immich', 'All years') }}</span>
			<BrowseModeToggle
				class="years-view__mode-toggle"
				mode="years"
				@select="onSelectBrowseMode" />
		</div>

		<NcEmptyContent v-if="store.error"
			:name="t('integration_immich', 'Error')"
			:description="store.error">
			<template #icon>
				<AlertIcon :size="64" />
			</template>
		</NcEmptyContent>

		<NcLoadingIcon v-else-if="store.loading && store.timelineBuckets.length === 0"
			:size="64"
			class="years-view__loading" />

		<NcEmptyContent v-else-if="years.length === 0"
			:name="t('integration_immich', 'No photos')"
			:description="t('integration_immich', 'Your Immich library does not contain any photos yet.')">
			<template #icon>
				<ImageIcon :size="64" />
			</template>
		</NcEmptyContent>

		<div v-else class="years-view__content">
			<MemoriesStrip />
			<div class="years-view__grid">
				<router-link v-for="yearGroup in years"
					:key="yearGroup.year"
					:ref="el => observeTile(yearGroup.months[0]?.timeBucket, el)"
					:to="{ name: 'years-months', params: { year: String(yearGroup.year) } }"
					class="years-view__tile"
					:class="{ 'years-view__tile--has-cover': Boolean(getCoverUrl(yearGroup.months[0]?.timeBucket)) }">
					<img v-if="getCoverUrl(yearGroup.months[0]?.timeBucket)"
						:src="getCoverUrl(yearGroup.months[0]?.timeBucket)"
						alt=""
						loading="lazy"
						class="years-view__tile-cover"
						@error="onCoverError(yearGroup.months[0]?.timeBucket)">
					<div v-else class="years-view__tile-placeholder" aria-hidden="true">
						<ImageIcon :size="40" class="years-view__tile-placeholder-icon" />
					</div>
					<span v-if="getCoverUrl(yearGroup.months[0]?.timeBucket)"
						class="years-view__tile-overlay"
						aria-hidden="true" />
					<div class="years-view__tile-info">
						<span class="years-view__tile-year">{{ yearGroup.year }}</span>
						<span class="years-view__tile-count">
							{{ n('integration_immich', '{count} photo', '{count} photos', yearGroup.count, { count: yearGroup.count }) }}
						</span>
					</div>
				</router-link>
			</div>
		</div>
	</div>
</template>

<script setup>
import { computed, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { NcEmptyContent, NcLoadingIcon } from '@nextcloud/vue'
import { translate as t, translatePlural as n } from '@nextcloud/l10n'
import AlertIcon from 'vue-material-design-icons/Alert.vue'
import ImageIcon from 'vue-material-design-icons/Image.vue'
import { useImmichStore } from '../store/immich.js'
import { groupBucketsByYear } from '../services/timeBuckets.js'
import { useTileCovers } from '../composables/useTileCovers.js'
import BrowseModeToggle from './BrowseModeToggle.vue'
import MemoriesStrip from './MemoriesStrip.vue'

const store = useImmichStore()
const router = useRouter()
const { observeTile, getCoverUrl, onCoverError } = useTileCovers(store, { datasetId: 'years-covers' })

const years = computed(() => groupBucketsByYear(store.timelineBuckets))

function onSelectBrowseMode(mode) {
	if (mode === 'timeline') {
		store.setBrowseMode('timeline')
		router.push({ name: 'timeline' })
	}
}

onMounted(() => {
	if (store.timelineBuckets.length === 0) {
		store.fetchTimelineBuckets()
	}
})

watch(() => store.assetsMovedGeneration, () => {
	if (store.timelineBuckets.length === 0) {
		store.fetchTimelineBuckets()
	}
})
</script>

<style scoped>
.years-view {
	display: flex;
	flex-direction: column;
	height: 100%;
	overflow-y: auto;
}

.years-view__header {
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

.years-view__title {
	font-size: 13px;
	font-weight: 600;
	letter-spacing: 0.01em;
	color: var(--color-main-text);
}

.years-view__mode-toggle {
	margin-left: auto;
}

.years-view__loading {
	display: flex;
	justify-content: center;
	margin: 48px auto;
}

.years-view__content {
	padding-bottom: 24px;
}

.years-view__grid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
	gap: 12px;
	padding: 16px;
}

.years-view__tile {
	position: relative;
	display: flex;
	align-items: flex-end;
	aspect-ratio: 1;
	border-radius: 8px;
	overflow: hidden;
	background: var(--color-background-dark);
	padding: 12px;
	box-sizing: border-box;
	text-decoration: none;
	color: inherit;
	cursor: pointer;
	transition: background 0.15s ease;
}

.years-view__tile:hover {
	background: var(--color-background-hover);
}

.years-view__tile:focus-visible {
	outline: 2px solid var(--color-primary);
	outline-offset: 2px;
}

.years-view__tile-cover {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	object-fit: cover;
	display: block;
}

.years-view__tile-placeholder {
	position: absolute;
	inset: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	pointer-events: none;
}

.years-view__tile-placeholder-icon {
	color: var(--color-text-maxcontrast);
	opacity: 0.25;
}

.years-view__tile-overlay {
	position: absolute;
	inset: 0;
	z-index: 1;
	background: linear-gradient(to top, rgba(0, 0, 0, 0.72) 0%, rgba(0, 0, 0, 0.22) 55%, rgba(0, 0, 0, 0.05) 100%);
	pointer-events: none;
}

.years-view__tile-info {
	position: relative;
	z-index: 2;
	display: flex;
	flex-direction: column;
	gap: 2px;
	min-width: 0;
}

.years-view__tile-year {
	font-size: 20px;
	font-weight: 700;
	line-height: 1.2;
	color: var(--color-main-text);
}

.years-view__tile-count {
	font-size: 13px;
	color: var(--color-text-maxcontrast);
}

.years-view__tile--has-cover .years-view__tile-year {
	color: #fff;
	text-shadow: 0 1px 2px rgba(0, 0, 0, 0.5);
}

.years-view__tile--has-cover .years-view__tile-count {
	color: rgba(255, 255, 255, 0.88);
	text-shadow: 0 1px 2px rgba(0, 0, 0, 0.5);
}

@media (max-width: 480px) {
	.years-view__grid {
		grid-template-columns: repeat(2, 1fr);
		gap: 8px;
		padding: 8px;
	}
}
</style>
