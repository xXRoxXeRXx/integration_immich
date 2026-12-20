<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div class="recently-added">
		<NcLoadingIcon v-if="store.recentlyAddedLoading && store.recentlyAddedAssets.length === 0"
			:size="64"
			class="recently-added__loading" />

		<NcEmptyContent v-else-if="store.recentlyAddedError"
			:name="t('integration_immich', 'Error')"
			:description="store.recentlyAddedError">
			<template #icon>
				<AlertIcon :size="64" />
			</template>
		</NcEmptyContent>

		<template v-else>
			<div class="recently-added__header">
				<NcBreadcrumbs>
					<NcBreadcrumb :name="t('integration_immich', 'Explore')" @click="goBack" />
					<NcBreadcrumb :name="t('integration_immich', 'Recently added')" :title="t('integration_immich', 'Recently added')" />
				</NcBreadcrumbs>
				<div class="recently-added__meta-row">
					<span class="recently-added__count">
						{{ n('integration_immich', '{count} photo', '{count} photos', store.recentlyAddedAssets.length, { count: store.recentlyAddedAssets.length }) }}
					</span>
					<button v-if="store.recentlyAddedAssets.length > 0"
						type="button"
						class="recently-added__select-all"
						:title="t('integration_immich', 'Select all photos')"
						:aria-label="t('integration_immich', 'Select all photos')"
						@click="store.toggleAssetsSelection(store.recentlyAddedAssets.map(asset => asset.id))">
						<CheckboxMultipleOutlineIcon :size="18" />
					</button>
					<div class="recently-added__layout-toggle">
						<button
							type="button"
							class="recently-added__layout-btn"
							:class="{ 'recently-added__layout-btn--active': store.gridLayout === 'grid' }"
							:title="t('integration_immich', 'Square grid')"
							:aria-label="t('integration_immich', 'Square grid')"
							@click="store.setGridLayout('grid')">
							<ViewGridIcon :size="16" />
						</button>
						<button
							type="button"
							class="recently-added__layout-btn"
							:class="{ 'recently-added__layout-btn--active': store.gridLayout === 'masonry' }"
							:title="t('integration_immich', 'Masonry grid')"
							:aria-label="t('integration_immich', 'Masonry grid')"
							@click="store.setGridLayout('masonry')">
							<ViewQuiltIcon :size="16" />
						</button>
					</div>
				</div>
			</div>

			<NcEmptyContent v-if="store.recentlyAddedAssets.length === 0 && !store.recentlyAddedLoading"
				:name="t('integration_immich', 'No photos')"
				:description="t('integration_immich', 'No recently added photos found.')">
				<template #icon>
					<ClockOutlineIcon :size="64" />
				</template>
			</NcEmptyContent>

			<div v-else class="recently-added__scroll">
				<PhotoGrid
					:assets="store.recentlyAddedAssets"
					:selectable="true"
					:layout="store.gridLayout"
					@click="(_, idx) => store.openLightbox(store.recentlyAddedAssets, idx)" />
				<div v-if="store.recentlyAddedNextPage" class="recently-added__more">
					<NcLoadingIcon v-if="store.recentlyAddedLoadingMore" :size="32" />
					<template v-else-if="store.recentlyAddedMoreError">
						<span class="recently-added__more-error" role="alert">
							{{ t('integration_immich', 'More photos could not be loaded: {error}', { error: store.recentlyAddedMoreError }) }}
						</span>
						<NcButton variant="secondary" @click="store.fetchMoreRecentlyAdded()">
							{{ t('integration_immich', 'Try again') }}
						</NcButton>
					</template>
					<NcButton v-else variant="secondary" @click="store.fetchMoreRecentlyAdded()">
						{{ t('integration_immich', 'Load more') }}
					</NcButton>
				</div>
			</div>
		</template>
	</div>
</template>

<script setup>
import { onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { NcButton, NcEmptyContent, NcLoadingIcon, NcBreadcrumbs, NcBreadcrumb } from '@nextcloud/vue'
import { translate as t, translatePlural as n } from '@nextcloud/l10n'
import { useImmichStore } from '../store/immich.js'
import PhotoGrid from './PhotoGrid.vue'
import AlertIcon from 'vue-material-design-icons/Alert.vue'
import ClockOutlineIcon from 'vue-material-design-icons/ClockOutline.vue'
import ViewGridIcon from 'vue-material-design-icons/ViewGrid.vue'
import ViewQuiltIcon from 'vue-material-design-icons/ViewQuilt.vue'
import CheckboxMultipleOutlineIcon from 'vue-material-design-icons/CheckboxMultipleOutline.vue'

const store = useImmichStore()
const router = useRouter()

onMounted(() => {
	store.fetchRecentlyAdded()
})

watch(() => store.stacksGeneration, () => {
	store.fetchRecentlyAdded()
})

function goBack() {
	router.push({ name: 'explore' })
}
</script>

<style scoped>
.recently-added {
	display: flex;
	flex-direction: column;
	height: 100%;
}

.recently-added__loading {
	display: flex;
	justify-content: center;
	margin-top: 64px;
}

.recently-added__header {
	display: flex;
	flex-direction: column;
	padding: 8px 16px 6px;
	flex-shrink: 0;
	border-bottom: 1px solid var(--color-border);
}

.recently-added__meta-row {
	display: flex;
	align-items: center;
	gap: 8px;
	margin-top: 2px;
}

.recently-added__count {
	font-size: 13px;
	color: var(--color-text-maxcontrast);
	padding-left: 4px;
	margin-top: 2px;
}

.recently-added__select-all {
	all: unset;
	box-sizing: border-box;
	width: 28px;
	height: 28px;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 6px;
	cursor: pointer;
	color: var(--color-text-maxcontrast);
}

.recently-added__select-all:hover {
	color: var(--color-main-text);
	background: var(--color-background-hover);
}

.recently-added__layout-toggle {
	display: flex;
	align-items: center;
	gap: 2px;
	margin-left: auto;
	background: var(--color-background-dark);
	border-radius: 6px;
	padding: 2px;
}

.recently-added__layout-btn {
	all: unset;
	box-sizing: border-box;
	width: 28px;
	height: 28px;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 4px;
	cursor: pointer;
	color: var(--color-text-maxcontrast);
	transition: background 0.15s, color 0.15s;
}

.recently-added__layout-btn:hover {
	color: var(--color-main-text);
	background: var(--color-background-hover);
}

.recently-added__layout-btn--active {
	background: var(--color-main-background);
	color: var(--color-primary-element);
	box-shadow: 0 1px 2px rgba(0, 0, 0, 0.12);
}

.recently-added__scroll {
	flex: 1;
	overflow-y: auto;
	padding: 8px 16px 24px;
}

.recently-added__more {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 10px;
	padding: 20px 0 8px;
}

.recently-added__more-error {
	font-size: 13px;
	color: var(--color-error);
	text-align: center;
}
</style>
