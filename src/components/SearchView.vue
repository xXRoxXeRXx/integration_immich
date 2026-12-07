<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div class="search-view">
		<!-- Sticky header with the search field -->
		<div class="search-view__header">
			<form class="search-view__form" role="search" @submit.prevent="submit">
				<NcTextField v-model="input"
					:label="t('integration_immich', 'Search by description')"
					:placeholder="t('integration_immich', 'e.g. children playing in the snow')"
					:show-trailing-button="input !== ''"
					trailing-button-icon="close"
					@trailing-button-click="clear" />
				<NcButton type="submit"
					variant="primary"
					:disabled="input.trim() === ''"
					:aria-label="t('integration_immich', 'Search')">
					<template #icon>
						<MagnifyIcon :size="20" />
					</template>
				</NcButton>
			</form>
			<div v-if="props.query && store.searchAssets.length > 0" class="search-view__meta-row">
				<span class="search-view__count">
					{{ t('integration_immich', 'Best matches first') }}
				</span>
				<button class="search-view__select-all"
					:title="t('integration_immich', 'Select all photos')"
					:aria-label="t('integration_immich', 'Select all photos')"
					@click="store.toggleAssetsSelection(store.searchAssets.map(asset => asset.id))">
					<CheckboxMultipleOutlineIcon :size="18" />
				</button>
				<div class="search-view__layout-toggle">
					<button
						class="search-view__layout-btn"
						:class="{ 'search-view__layout-btn--active': store.gridLayout === 'grid' }"
						:title="t('integration_immich', 'Square grid')"
						:aria-label="t('integration_immich', 'Square grid')"
						@click="store.setGridLayout('grid')">
						<ViewGridIcon :size="16" />
					</button>
					<button
						class="search-view__layout-btn"
						:class="{ 'search-view__layout-btn--active': store.gridLayout === 'masonry' }"
						:title="t('integration_immich', 'Masonry grid')"
						:aria-label="t('integration_immich', 'Masonry grid')"
						@click="store.setGridLayout('masonry')">
						<ViewQuiltIcon :size="16" />
					</button>
				</div>
			</div>
			<div v-else-if="!props.query" class="search-view__hint">
				{{ t('integration_immich', 'Describe what is in the photo, in your own words. Immich finds matching photos by their content.') }}
			</div>
		</div>

		<NcLoadingIcon v-if="store.loading && store.searchAssets.length === 0 && props.query"
			:size="64"
			class="search-view__loading" />

		<NcEmptyContent v-else-if="store.error && props.query"
			:name="t('integration_immich', 'Error')"
			:description="store.error">
			<template #icon>
				<AlertIcon :size="64" />
			</template>
		</NcEmptyContent>

		<NcEmptyContent v-else-if="props.query && store.searchAssets.length === 0 && !store.loading"
			:name="t('integration_immich', 'No photos')"
			:description="t('integration_immich', 'No photos found for this search.')">
			<template #icon>
				<MagnifyIcon :size="64" />
			</template>
		</NcEmptyContent>

		<div v-else-if="props.query"
			ref="scroller"
			class="search-view__scroll"
			@scroll.passive="onScroll">
			<PhotoGrid
				:assets="store.searchAssets"
				:selectable="true"
				:layout="store.gridLayout"
				@click="(_, idx) => store.openLightbox(store.searchAssets, idx)" />
			<div v-if="store.searchNextPage" class="search-view__more">
				<NcLoadingIcon v-if="store.searchLoadingMore" :size="32" />
				<NcButton v-else variant="secondary" @click="store.fetchMoreSearchAssets()">
					{{ t('integration_immich', 'Show more') }}
				</NcButton>
			</div>
		</div>
	</div>
</template>

<script setup>
import { onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { NcButton, NcEmptyContent, NcLoadingIcon, NcTextField } from '@nextcloud/vue'
import { translate as t } from '@nextcloud/l10n'
import { useImmichStore } from '../store/immich.js'
import PhotoGrid from './PhotoGrid.vue'
import AlertIcon from 'vue-material-design-icons/Alert.vue'
import MagnifyIcon from 'vue-material-design-icons/Magnify.vue'
import ViewGridIcon from 'vue-material-design-icons/ViewGrid.vue'
import ViewQuiltIcon from 'vue-material-design-icons/ViewQuilt.vue'
import CheckboxMultipleOutlineIcon from 'vue-material-design-icons/CheckboxMultipleOutline.vue'

const props = defineProps({
	query: { type: String, default: '' }, // from the route: #/search?q=...
})

const store = useImmichStore()
const router = useRouter()
const input = ref(props.query)
const scroller = ref(null)

function load() {
	input.value = props.query
	// Keep the previous results when coming back to the same search (e.g. from the lightbox).
	if (props.query === store.searchQuery && (store.searchAssets.length > 0 || store.loading)) {
		return
	}
	store.fetchSearchAssets(props.query.trim())
}

onMounted(load)
watch(() => props.query, load)

function submit() {
	const q = input.value.trim()
	if (q === '') return
	if (q === props.query) {
		store.fetchSearchAssets(q)
	} else {
		router.push({ name: 'search', query: { q } })
	}
}

function clear() {
	input.value = ''
	router.push({ name: 'search' })
}

function onScroll() {
	const el = scroller.value
	if (!el || !store.searchNextPage || store.searchLoadingMore) return
	if (el.scrollTop + el.clientHeight >= el.scrollHeight - 600) {
		store.fetchMoreSearchAssets()
	}
}
</script>

<style scoped>
.search-view {
	display: flex;
	flex-direction: column;
	height: 100%;
}

.search-view__loading {
	display: flex;
	justify-content: center;
	margin-top: 64px;
}

.search-view__header {
	display: flex;
	flex-direction: column;
	padding: 8px 16px 6px;
	flex-shrink: 0;
	border-bottom: 1px solid var(--color-border);
}

.search-view__count {
	font-size: 13px;
	color: var(--color-text-maxcontrast);
	padding-left: 4px;
	margin-top: 2px;
}

.search-view__meta-row {
	display: flex;
	align-items: center;
	gap: 8px;
	margin-top: 2px;
}

.search-view__select-all {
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

.search-view__select-all:hover { color: var(--color-main-text); background: var(--color-background-hover); }
.search-view__select-all:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 2px; }

.search-view__layout-toggle {
	margin-left: auto;
	display: flex;
	gap: 2px;
}

.search-view__layout-btn {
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

.search-view__layout-btn:hover {
	color: var(--color-main-text);
	background: var(--color-background-hover);
}

.search-view__layout-btn:focus-visible {
	outline: 2px solid var(--color-primary);
	outline-offset: 2px;
}

.search-view__layout-btn--active {
	color: var(--color-primary);
	background: var(--color-primary-element-light);
}

.search-view__scroll {
	flex: 1;
	overflow-y: auto;
	padding: 16px;
	box-sizing: border-box;
}

@media (max-width: 480px) {
	.search-view__header {
		padding: 8px 8px 6px;
	}

	.search-view__scroll {
		padding: 8px;
	}
}

.search-view__form {
	display: flex;
	align-items: flex-end;
	gap: 8px;
	max-width: 640px;
}

.search-view__form :deep(.input-field) {
	flex: 1;
}

.search-view__hint {
	font-size: 13px;
	color: var(--color-text-maxcontrast);
	padding: 4px 4px 0;
}

.search-view__more {
	display: flex;
	justify-content: center;
	padding: 16px 0 8px;
}
</style>
