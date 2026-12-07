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
					:disabled="input.trim() === '' && selectedPeople.length === 0"
					:aria-label="t('integration_immich', 'Search')">
					<template #icon>
						<MagnifyIcon :size="20" />
					</template>
				</NcButton>
			</form>
			<div class="search-view__people">
				<NcSelect v-model="selectedPeople"
					:options="peopleOptions"
					:multiple="true"
					:close-on-select="true"
					:loading="peopleLoading"
					:limit="20"
					label="name"
					:input-label="t('integration_immich', 'Only photos with')"
					:placeholder="t('integration_immich', 'Add a person')"
					@update:model-value="onPeopleChanged">
					<template #option="option">
						<span class="search-view__person">
							<img :src="getPersonThumbnailUrl(option.id)" alt="" class="search-view__person-thumb" loading="lazy">
							<span>{{ option.name }}</span>
						</span>
					</template>
					<template #selected-option="option">
						<span class="search-view__person">
							<img :src="getPersonThumbnailUrl(option.id)" alt="" class="search-view__person-thumb search-view__person-thumb--small">
							<span>{{ option.name }}</span>
						</span>
					</template>
				</NcSelect>
			</div>
			<div v-if="hasSearch && store.searchAssets.length > 0" class="search-view__meta-row">
				<span class="search-view__count">
					{{ props.query ? t('integration_immich', 'Best matches first') : t('integration_immich', 'Newest first') }}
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
			<div v-else-if="!hasSearch" class="search-view__hint">
				{{ t('integration_immich', 'Describe what is in the photo, in your own words. Immich finds matching photos by their content.') }}
				{{ t('integration_immich', 'Add people to see only photos that show all of them.') }}
			</div>
		</div>

		<NcLoadingIcon v-if="store.loading && store.searchAssets.length === 0 && hasSearch"
			:size="64"
			class="search-view__loading" />

		<NcEmptyContent v-else-if="store.error && hasSearch"
			:name="t('integration_immich', 'Error')"
			:description="store.error">
			<template #icon>
				<AlertIcon :size="64" />
			</template>
		</NcEmptyContent>

		<NcEmptyContent v-else-if="hasSearch && store.searchAssets.length === 0 && !store.loading"
			:name="t('integration_immich', 'No photos')"
			:description="t('integration_immich', 'No photos found for this search.')">
			<template #icon>
				<MagnifyIcon :size="64" />
			</template>
		</NcEmptyContent>

		<div v-else-if="hasSearch"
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
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { NcButton, NcEmptyContent, NcLoadingIcon, NcSelect, NcTextField } from '@nextcloud/vue'
import { translate as t } from '@nextcloud/l10n'
import { useImmichStore } from '../store/immich.js'
import { getPeople, getPersonThumbnailUrl } from '../services/api.js'
import PhotoGrid from './PhotoGrid.vue'
import AlertIcon from 'vue-material-design-icons/Alert.vue'
import MagnifyIcon from 'vue-material-design-icons/Magnify.vue'
import ViewGridIcon from 'vue-material-design-icons/ViewGrid.vue'
import ViewQuiltIcon from 'vue-material-design-icons/ViewQuilt.vue'
import CheckboxMultipleOutlineIcon from 'vue-material-design-icons/CheckboxMultipleOutline.vue'

const props = defineProps({
	query: { type: String, default: '' }, // from the route: #/search?q=...
	people: { type: Array, default: () => [] }, // from the route: #/search?p=<personId>,<personId>
})

const MAX_PEOPLE = 10 // same limit as the backend

const store = useImmichStore()
const router = useRouter()
const input = ref(props.query)
const scroller = ref(null)

// Named, visible people for the picker. Loaded directly (not via the store)
// so it does not toggle the shared loading flag of the result list.
const people = ref([])
const peopleLoading = ref(false)
const selectedPeople = ref([])

const peopleById = computed(() => Object.fromEntries(people.value.map(p => [p.id, p])))
const peopleOptions = computed(() => {
	if (selectedPeople.value.length >= MAX_PEOPLE) return []
	const chosen = new Set(selectedPeople.value.map(p => p.id))
	return people.value.filter(p => !chosen.has(p.id))
})
const hasSearch = computed(() => props.query !== '' || props.people.length > 0)

async function loadPeople() {
	peopleLoading.value = true
	try {
		const response = await getPeople()
		const list = Array.isArray(response.data) ? response.data : []
		people.value = list
			.filter(p => p.name && !p.isHidden)
			.map(p => ({ id: p.id, name: p.name }))
			.sort((a, b) => a.name.localeCompare(b.name))
	} catch (e) {
		people.value = []
	} finally {
		peopleLoading.value = false
		syncSelectedPeople()
	}
}

// Picker state follows the route (people may be unnamed or not yet loaded).
function syncSelectedPeople() {
	selectedPeople.value = props.people.map(id => peopleById.value[id] ?? { id, name: '?' })
}

function sameIds(a, b) {
	return a.length === b.length && a.every((id, i) => id === b[i])
}

function load() {
	input.value = props.query
	syncSelectedPeople()
	// Keep the previous results when coming back to the same search (e.g. from the lightbox).
	if (props.query === store.searchQuery && sameIds(props.people, store.searchPersonIds)
		&& (store.searchAssets.length > 0 || store.loading)) {
		return
	}
	store.fetchSearchAssets(props.query.trim(), props.people)
}

onMounted(() => {
	load()
	loadPeople()
})
watch(() => [props.query, props.people.join(',')], load)

function go(q, personIds) {
	const query = {}
	if (q !== '') query.q = q
	if (personIds.length > 0) query.p = personIds.join(',')
	if (q === props.query && sameIds(personIds, props.people)) {
		if (q !== '' || personIds.length > 0) store.fetchSearchAssets(q, personIds)
	} else {
		router.push({ name: 'search', query })
	}
}

function submit() {
	const q = input.value.trim()
	const personIds = selectedPeople.value.map(p => p.id)
	if (q === '' && personIds.length === 0) return
	go(q, personIds)
}

// Adding or removing a person searches right away (with the text as currently typed).
function onPeopleChanged(value) {
	selectedPeople.value = Array.isArray(value) ? value.slice(0, MAX_PEOPLE) : []
	go(input.value.trim(), selectedPeople.value.map(p => p.id))
}

function clear() {
	input.value = ''
	go('', selectedPeople.value.map(p => p.id))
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

.search-view__people {
	max-width: 640px;
	margin-top: 4px;
}

.search-view__people :deep(.v-select) {
	width: 100%;
}

.search-view__person {
	display: inline-flex;
	align-items: center;
	gap: 8px;
	min-width: 0;
}

.search-view__person-thumb {
	width: 32px;
	height: 32px;
	border-radius: 50%;
	object-fit: cover;
	flex-shrink: 0;
}

.search-view__person-thumb--small {
	width: 20px;
	height: 20px;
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
