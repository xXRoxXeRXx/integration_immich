<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div class="search-view">
		<!-- Sticky header with the search field -->
		<div class="search-view__header">
			<div v-if="props.filters.similar" class="search-view__similar">
				<img :src="getThumbnailUrl(props.filters.similar)" alt="" class="search-view__similar-thumb">
				<span>{{ t('integration_immich', 'Photos similar to this one') }}</span>
				<NcButton variant="tertiary"
					:aria-label="t('integration_immich', 'Stop searching for similar photos')"
					:title="t('integration_immich', 'Stop searching for similar photos')"
					@click="clearSimilar">
					<template #icon>
						<CloseIcon :size="20" />
					</template>
				</NcButton>
			</div>
			<form class="search-view__form" role="search" @submit.prevent="submit">
				<NcTextField v-model="input"
					:label="t('integration_immich', 'Search by description')"
					:placeholder="t('integration_immich', 'e.g. children playing in the snow')"
					:show-trailing-button="input !== ''"
					trailing-button-icon="close"
					@trailing-button-click="clear" />
				<NcButton type="submit"
					variant="primary"
					:disabled="input.trim() === '' && !hasDraftFilter"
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
			<div class="search-view__more-row">
				<NcButton variant="tertiary"
					:aria-expanded="filtersOpen ? 'true' : 'false'"
					@click="toggleFilters">
					<template #icon>
						<ChevronUpIcon v-if="filtersOpen" :size="20" />
						<ChevronDownIcon v-else :size="20" />
					</template>
					{{ activeExtraFilterCount > 0
						? t('integration_immich', 'More filters ({count})', { count: activeExtraFilterCount })
						: t('integration_immich', 'More filters') }}
				</NcButton>
				<NcButton v-if="activeExtraFilterCount > 0" variant="tertiary" @click="clearFilters">
					{{ t('integration_immich', 'Clear filters') }}
				</NcButton>
			</div>
			<form v-if="filtersOpen" class="search-view__filters" @submit.prevent="submit">
				<div class="search-view__years">
					<NcTextField v-model="draft.from"
						type="number"
						min="1800"
						max="2200"
						:label="t('integration_immich', 'From year')"
						placeholder="2005" />
					<NcTextField v-model="draft.to"
						type="number"
						min="1800"
						max="2200"
						:label="t('integration_immich', 'To year')"
						placeholder="2010" />
				</div>
				<NcSelect v-model="draft.album"
					:options="albumOptions"
					:loading="optionsLoading"
					label="name"
					:input-label="t('integration_immich', 'Album')"
					:placeholder="t('integration_immich', 'Any album')"
					@update:model-value="submit" />
				<NcTextField v-model="draft.folder"
					:label="t('integration_immich', 'Folder')"
					:placeholder="t('integration_immich', 'Part of the folder or file name, e.g. Holidays 2018')" />
				<NcTextField v-model="draft.ocr"
					:label="t('integration_immich', 'Text in the photo')"
					:placeholder="t('integration_immich', 'e.g. a word on a sign')" />
				<NcSelect v-model="draft.camera"
					:options="cameraOptions"
					:loading="optionsLoading"
					label="label"
					:input-label="t('integration_immich', 'Camera')"
					:placeholder="t('integration_immich', 'Any camera')"
					@update:model-value="submit" />
				<NcSelect v-model="draft.type"
					:options="typeOptions"
					label="label"
					:input-label="t('integration_immich', 'Photos or videos')"
					:placeholder="t('integration_immich', 'Photos and videos')"
					@update:model-value="submit" />
				<div class="search-view__filters-actions">
					<NcButton type="submit" variant="primary">
						{{ t('integration_immich', 'Apply filters') }}
					</NcButton>
				</div>
			</form>
			<div v-if="hasSearch && store.searchAssets.length > 0" class="search-view__meta-row">
				<span class="search-view__count">
					{{ props.filters.similar
						? (props.filters.folder ? t('integration_immich', 'Most similar first (up to 500)') : t('integration_immich', 'Most similar first'))
						: !props.query
						? t('integration_immich', 'Newest first')
						: (props.filters.folder ? t('integration_immich', 'Best matches first (up to 500)') : t('integration_immich', 'Best matches first')) }}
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
				{{ t('integration_immich', 'Under "More filters" you can narrow the search by year, album, folder, text in the photo, camera or type.') }}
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
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { NcButton, NcEmptyContent, NcLoadingIcon, NcSelect, NcTextField } from '@nextcloud/vue'
import { translate as t } from '@nextcloud/l10n'
import { useImmichStore } from '../store/immich.js'
import { getAlbums, getPeople, getPersonThumbnailUrl, getSearchCameras, getThumbnailUrl } from '../services/api.js'
import PhotoGrid from './PhotoGrid.vue'
import AlertIcon from 'vue-material-design-icons/Alert.vue'
import ChevronDownIcon from 'vue-material-design-icons/ChevronDown.vue'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import ChevronUpIcon from 'vue-material-design-icons/ChevronUp.vue'
import MagnifyIcon from 'vue-material-design-icons/Magnify.vue'
import ViewGridIcon from 'vue-material-design-icons/ViewGrid.vue'
import ViewQuiltIcon from 'vue-material-design-icons/ViewQuilt.vue'
import CheckboxMultipleOutlineIcon from 'vue-material-design-icons/CheckboxMultipleOutline.vue'

const props = defineProps({
	query: { type: String, default: '' }, // from the route: #/search?q=...
	people: { type: Array, default: () => [] }, // from the route: #/search?p=<personId>,<personId>
	// from the route: from, to (years), album, folder, ocr, make, model, type, similar (asset id)
	filters: { type: Object, default: () => ({}) },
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

// ---- Further filters ("More filters") ----
// `draft` is what the fields show; the route (props.filters) is what was searched.
const draft = reactive({ from: '', to: '', album: null, folder: '', ocr: '', camera: null, type: null })
const filtersOpen = ref(false)
const albums = ref([])
const cameras = ref([])
const optionsLoaded = ref(false)
const optionsLoading = ref(false)

const typeOptions = [
	{ id: 'IMAGE', label: t('integration_immich', 'Only photos') },
	{ id: 'VIDEO', label: t('integration_immich', 'Only videos') },
]
const albumOptions = computed(() => albums.value)
const cameraOptions = computed(() => cameras.value)

const activeExtraFilterCount = computed(() => {
	const f = props.filters
	return ['from', 'to', 'album', 'folder', 'ocr', 'type'].filter(k => f[k]).length + (f.make || f.model ? 1 : 0)
})
const hasSearch = computed(() => props.query !== '' || !!props.filters.similar || props.people.length > 0 || activeExtraFilterCount.value > 0)
const hasDraftFilter = computed(() => selectedPeople.value.length > 0
	|| !!(String(draft.from).trim() || String(draft.to).trim() || draft.album || draft.folder.trim()
		|| draft.ocr.trim() || draft.camera || draft.type))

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

// Albums and cameras are only needed once the filters are opened.
async function loadFilterOptions() {
	if (optionsLoaded.value || optionsLoading.value) return
	optionsLoading.value = true
	try {
		const [albumResponse, cameraResponse] = await Promise.allSettled([getAlbums(), getSearchCameras()])
		if (albumResponse.status === 'fulfilled' && Array.isArray(albumResponse.value.data)) {
			albums.value = albumResponse.value.data
				.map(a => ({ id: a.id, name: a.albumName || '?' }))
				.sort((a, b) => a.name.localeCompare(b.name))
		}
		if (cameraResponse.status === 'fulfilled' && Array.isArray(cameraResponse.value.data)) {
			cameras.value = cameraResponse.value.data.map(c => ({
				id: `${c.make}|${c.model}`, make: c.make, model: c.model, label: `${c.make} ${c.model}`,
			}))
		}
		optionsLoaded.value = true
	} finally {
		optionsLoading.value = false
		syncDraft()
	}
}

function toggleFilters() {
	filtersOpen.value = !filtersOpen.value
	if (filtersOpen.value) loadFilterOptions()
}

// Picker and field state follow the route (people may be unnamed or not yet loaded).
function syncSelectedPeople() {
	selectedPeople.value = props.people.map(id => peopleById.value[id] ?? { id, name: '?' })
}

function syncDraft() {
	const f = props.filters
	draft.from = f.from ?? ''
	draft.to = f.to ?? ''
	draft.folder = f.folder ?? ''
	draft.ocr = f.ocr ?? ''
	draft.album = f.album ? (albums.value.find(a => a.id === f.album) ?? { id: f.album, name: '?' }) : null
	draft.camera = (f.make || f.model)
		? (cameras.value.find(c => c.make === (f.make ?? '') && c.model === (f.model ?? ''))
			?? { id: `${f.make ?? ''}|${f.model ?? ''}`, make: f.make ?? '', model: f.model ?? '', label: `${f.make ?? ''} ${f.model ?? ''}`.trim() })
		: null
	draft.type = f.type ? (typeOptions.find(o => o.id === f.type) ?? null) : null
}

// What the store/backend gets for the current route.
function storeFilters() {
	const f = props.filters
	return {
		personIds: [...props.people],
		takenFrom: f.from ?? '',
		takenTo: f.to ?? '',
		albumId: f.album ?? '',
		folder: f.folder ?? '',
		ocr: f.ocr ?? '',
		make: f.make ?? '',
		model: f.model ?? '',
		type: f.type ?? '',
		similarAssetId: f.similar ?? '',
	}
}

function sameFilters(a, b) {
	return JSON.stringify(a) === JSON.stringify(b)
}

function load() {
	input.value = props.query
	syncSelectedPeople()
	syncDraft()
	if (activeExtraFilterCount.value > 0 && !filtersOpen.value) {
		filtersOpen.value = true
		loadFilterOptions()
	}
	const filters = storeFilters()
	// Keep the previous results when coming back to the same search (e.g. from the lightbox).
	if (props.query === store.searchQuery && sameFilters(filters, store.searchFilters)
		&& (store.searchAssets.length > 0 || store.loading)) {
		return
	}
	store.fetchSearchAssets(props.query.trim(), filters)
}

onMounted(() => {
	load()
	loadPeople()
})
watch(() => JSON.stringify([props.query, props.people, props.filters]), load)

function validYear(value) {
	const v = String(value ?? '').trim()
	return /^\d{4}$/.test(v) ? v : ''
}

// Route query for the current text field, people and filter fields.
function currentRouteQuery() {
	const query = {}
	const q = input.value.trim()
	if (q !== '') query.q = q
	// "Find similar" stays until a text is searched instead (or it is removed).
	else if (props.filters.similar) query.similar = props.filters.similar
	if (selectedPeople.value.length > 0) query.p = selectedPeople.value.map(p => p.id).join(',')
	const from = validYear(draft.from)
	const to = validYear(draft.to)
	if (from) query.from = from
	if (to) query.to = to
	if (draft.album?.id) query.album = draft.album.id
	if (draft.folder.trim()) query.folder = draft.folder.trim()
	if (draft.ocr.trim()) query.ocr = draft.ocr.trim()
	if (draft.camera?.make) query.make = draft.camera.make
	if (draft.camera?.model) query.model = draft.camera.model
	if (draft.type?.id) query.type = draft.type.id
	return query
}

function go() {
	const query = currentRouteQuery()
	const current = { ...(props.query ? { q: props.query } : {}), ...(props.people.length ? { p: props.people.join(',') } : {}), ...props.filters }
	if (sameFilters(Object.entries(query).sort(), Object.entries(current).sort())) {
		if (Object.keys(query).length > 0) store.fetchSearchAssets(props.query.trim(), storeFilters())
	} else {
		router.push({ name: 'search', query })
	}
}

function submit() {
	if (input.value.trim() === '' && !hasDraftFilter.value && !props.filters.similar) {
		if (hasSearch.value) router.push({ name: 'search' })
		return
	}
	go()
}

// Adding or removing a person searches right away (with the text as currently typed).
function onPeopleChanged(value) {
	selectedPeople.value = Array.isArray(value) ? value.slice(0, MAX_PEOPLE) : []
	submit()
}

function clearFilters() {
	Object.assign(draft, { from: '', to: '', album: null, folder: '', ocr: '', camera: null, type: null })
	submit()
}

function clearSimilar() {
	const query = { ...router.currentRoute.value.query }
	delete query.similar
	router.push({ name: 'search', query })
}

function clear() {
	input.value = ''
	submit()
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

.search-view__similar {
	display: flex;
	align-items: center;
	gap: 8px;
	margin-bottom: 4px;
	font-weight: bold;
}

.search-view__similar-thumb {
	width: 48px;
	height: 48px;
	object-fit: cover;
	border-radius: var(--border-radius-large, 8px);
}

.search-view__more-row {
	display: flex;
	gap: 4px;
	margin-top: 4px;
}

.search-view__filters {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
	gap: 8px 16px;
	max-width: 900px;
	padding: 4px 0 8px;
}

.search-view__filters :deep(.v-select) {
	width: 100%;
}

.search-view__years {
	display: flex;
	gap: 8px;
}

.search-view__filters-actions {
	display: flex;
	align-items: flex-end;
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
