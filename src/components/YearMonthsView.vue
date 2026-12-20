<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div class="year-months-view">
		<div class="year-months-view__header">
			<YearsBreadcrumb :year="year" />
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
				<CoverTile v-for="monthGroup in months"
					:key="monthGroup.timeBucket"
					:ref="el => observeTile(monthGroup.timeBucket, el)"
					:to="{ name: 'years-month', params: { year: String(monthGroup.year), month: monthGroup.monthPadded } }"
					:title="monthGroup.label"
					:subtitle="n('integration_immich', '{count} photo', '{count} photos', monthGroup.count, { count: monthGroup.count })"
					:cover-url="getCoverUrl(monthGroup.timeBucket)"
					class="year-months-view__tile"
					@cover-error="onCoverError(monthGroup.timeBucket)" />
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
import CoverTile from './CoverTile.vue'
import YearsBreadcrumb from './YearsBreadcrumb.vue'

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
		const targetBucket = months.value[0]?.timeBucket
		router.push(targetBucket
			? { name: 'timeline', query: { bucket: targetBucket } }
			: { name: 'timeline' })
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

@media (max-width: 480px) {
	.year-months-view__grid {
		grid-template-columns: repeat(2, 1fr);
		gap: 8px;
		padding: 8px;
	}
}
</style>
