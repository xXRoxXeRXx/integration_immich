<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div class="year-months-view">
		<div class="year-months-view__header">
			<nav class="year-months-view__breadcrumb"
				:aria-label="t('integration_immich', 'Breadcrumb')">
				<router-link :to="{ name: 'years' }" class="year-months-view__crumb-link">
					{{ t('integration_immich', 'All years') }}
				</router-link>
				<span class="year-months-view__crumb-sep" aria-hidden="true">›</span>
				<router-link :to="{ name: 'years-months', params: { year: String(year) } }"
					class="year-months-view__crumb-link year-months-view__crumb-link--current"
					aria-current="page">
					{{ year }}
				</router-link>
			</nav>
			<BrowseModeToggle
				class="year-months-view__mode-toggle"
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
			class="year-months-view__loading" />

		<NcEmptyContent v-else-if="months.length === 0"
			:name="t('integration_immich', 'No photos')"
			:description="t('integration_immich', 'No photos found for {year}.', { year })">
			<template #icon>
				<ImageIcon :size="64" />
			</template>
		</NcEmptyContent>

		<div v-else class="year-months-view__content">
			<div class="year-months-view__grid">
				<router-link v-for="monthGroup in months"
					:key="monthGroup.timeBucket"
					:ref="el => observeTile(monthGroup.timeBucket, el)"
					:to="{ name: 'years-month', params: { year: String(monthGroup.year), month: monthGroup.monthPadded } }"
					class="year-months-view__tile"
					:class="{ 'year-months-view__tile--has-cover': Boolean(getCoverUrl(monthGroup.timeBucket)) }">
					<img v-if="getCoverUrl(monthGroup.timeBucket)"
						:src="getCoverUrl(monthGroup.timeBucket)"
						alt=""
						loading="lazy"
						class="year-months-view__tile-cover"
						@error="onCoverError(monthGroup.timeBucket)">
					<div v-else class="year-months-view__tile-placeholder" aria-hidden="true">
						<ImageIcon :size="40" class="year-months-view__tile-placeholder-icon" />
					</div>
					<span v-if="getCoverUrl(monthGroup.timeBucket)"
						class="year-months-view__tile-overlay"
						aria-hidden="true" />
					<div class="year-months-view__tile-info">
						<span class="year-months-view__tile-month">{{ monthGroup.label }}</span>
						<span class="year-months-view__tile-count">
							{{ n('integration_immich', '{count} photo', '{count} photos', monthGroup.count, { count: monthGroup.count }) }}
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
import { getCanonicalLocale, translate as t, translatePlural as n } from '@nextcloud/l10n'
import AlertIcon from 'vue-material-design-icons/Alert.vue'
import ImageIcon from 'vue-material-design-icons/Image.vue'
import { useImmichStore } from '../store/immich.js'
import { formatTimeBucketMonth, groupBucketsByYear } from '../services/timeBuckets.js'
import { useTileCovers } from '../composables/useTileCovers.js'
import BrowseModeToggle from './BrowseModeToggle.vue'

const props = defineProps({
	year: {
		type: Number,
		required: true,
	},
})

const store = useImmichStore()
const router = useRouter()
const { observeTile, getCoverUrl, onCoverError } = useTileCovers(store, { datasetId: 'year-months-covers' })

const months = computed(() => {
	const yearGroup = groupBucketsByYear(store.timelineBuckets).find(entry => entry.year === props.year)
	if (!yearGroup) return []
	const locale = getCanonicalLocale()
	return yearGroup.months.map(month => ({
		...month,
		label: formatTimeBucketMonth(month.timeBucket, locale),
	}))
})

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
.year-months-view {
	display: flex;
	flex-direction: column;
	height: 100%;
	overflow-y: auto;
}

.year-months-view__header {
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

.year-months-view__breadcrumb {
	display: flex;
	align-items: center;
	gap: 6px;
	min-width: 0;
	font-size: 13px;
	letter-spacing: 0.01em;
}

.year-months-view__crumb-link {
	color: var(--color-text-maxcontrast);
	text-decoration: none;
	font-weight: 500;
	border-radius: 4px;
	padding: 2px 4px;
}

.year-months-view__crumb-link:hover {
	color: var(--color-main-text);
	background: var(--color-background-hover);
}

.year-months-view__crumb-link:focus-visible {
	outline: 2px solid var(--color-primary);
	outline-offset: 2px;
}

.year-months-view__crumb-link--current {
	color: var(--color-main-text);
	font-weight: 600;
}

.year-months-view__crumb-sep {
	color: var(--color-text-maxcontrast);
	user-select: none;
}

.year-months-view__mode-toggle {
	margin-left: auto;
}

.year-months-view__loading {
	display: flex;
	justify-content: center;
	margin: 48px auto;
}

.year-months-view__content {
	padding-bottom: 24px;
}

.year-months-view__grid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
	gap: 12px;
	padding: 16px;
}

.year-months-view__tile {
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

.year-months-view__tile:hover {
	background: var(--color-background-hover);
}

.year-months-view__tile:focus-visible {
	outline: 2px solid var(--color-primary);
	outline-offset: 2px;
}

.year-months-view__tile-cover {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	object-fit: cover;
	display: block;
}

.year-months-view__tile-placeholder {
	position: absolute;
	inset: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	pointer-events: none;
}

.year-months-view__tile-placeholder-icon {
	color: var(--color-text-maxcontrast);
	opacity: 0.25;
}

.year-months-view__tile-overlay {
	position: absolute;
	inset: 0;
	z-index: 1;
	background: linear-gradient(to top, rgba(0, 0, 0, 0.72) 0%, rgba(0, 0, 0, 0.22) 55%, rgba(0, 0, 0, 0.05) 100%);
	pointer-events: none;
}

.year-months-view__tile-info {
	position: relative;
	z-index: 2;
	display: flex;
	flex-direction: column;
	gap: 2px;
	min-width: 0;
}

.year-months-view__tile-month {
	font-size: 18px;
	font-weight: 700;
	line-height: 1.2;
	color: var(--color-main-text);
}

.year-months-view__tile-count {
	font-size: 13px;
	color: var(--color-text-maxcontrast);
}

.year-months-view__tile--has-cover .year-months-view__tile-month {
	color: #fff;
	text-shadow: 0 1px 2px rgba(0, 0, 0, 0.5);
}

.year-months-view__tile--has-cover .year-months-view__tile-count {
	color: rgba(255, 255, 255, 0.88);
	text-shadow: 0 1px 2px rgba(0, 0, 0, 0.5);
}

@media (max-width: 480px) {
	.year-months-view__grid {
		grid-template-columns: repeat(2, 1fr);
		gap: 8px;
		padding: 8px;
	}
}
</style>
