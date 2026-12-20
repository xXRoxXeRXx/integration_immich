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
				<CoverTile v-for="yearGroup in years"
					:key="yearGroup.year"
					:ref="el => observeTile(yearGroup.months[0]?.timeBucket, el)"
					:to="{ name: 'years-months', params: { year: String(yearGroup.year) } }"
					:title="yearGroup.year"
					:subtitle="n('integration_immich', '{count} photo', '{count} photos', yearGroup.count, { count: yearGroup.count })"
					:cover-url="getCoverUrl(yearGroup.months[0]?.timeBucket)"
					class="years-view__tile"
					@cover-error="onCoverError(yearGroup.months[0]?.timeBucket)" />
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
import CoverTile from './CoverTile.vue'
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
	--cover-tile-title-size: 20px;
}

@media (max-width: 480px) {
	.years-view__grid {
		grid-template-columns: repeat(2, 1fr);
		gap: 8px;
		padding: 8px;
	}
}
</style>
