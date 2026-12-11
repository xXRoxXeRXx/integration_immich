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
					:limit="PEOPLE_LIMIT"
					:filter="filterPeopleOptions"
					label="label"
					:input-label="t('integration_immich', 'Only photos with')"
					:placeholder="t('integration_immich', 'Add a person')"
					@update:model-value="onPeopleChanged">
					<template #option="option">
						<span class="search-view__person" :class="{ 'search-view__person--absent': option.absent }">
							<img :src="getPersonThumbnailUrl(option.id)" alt="" class="search-view__person-thumb" loading="lazy">
							<span :class="{ 'search-view__person--unnamed': !option.name }">{{ option.label }}</span>
							<span v-if="option.count" class="search-view__person-note">
								{{ n('integration_immich', 'in {count} photo', 'in {count} photos', option.count, { count: option.count }) }}
							</span>
							<span v-else-if="option.absent" class="search-view__person-note">
								{{ t('integration_immich', 'not in these photos') }}
							</span>
						</span>
					</template>
					<template #selected-option="option">
						<span class="search-view__person">
							<img :src="getPersonThumbnailUrl(option.id)" alt="" class="search-view__person-thumb search-view__person-thumb--small">
							<span :class="{ 'search-view__person--unnamed': !option.name }">{{ option.label }}</span>
						</span>
					</template>
				</NcSelect>
				<p v-if="facets.people && !facets.people.complete" class="search-view__people-note">
					{{ n('integration_immich', 'People sorted by the newest matching photo', 'People sorted by the {count} newest matching photos', facets.people.photos, { count: facets.people.photos }) }}
				</p>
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
				<NcSelect v-model="draft.date"
					:options="dateOptions"
					label="label"
					:input-label="t('integration_immich', 'Date')"
					:placeholder="t('integration_immich', 'Any date')"
					@update:model-value="onDatePresetChanged" />
				<NcDateTimePicker v-if="draft.date?.id === 'custom'"
					v-model="draft.range"
					type="date-range"
					:aria-label="t('integration_immich', 'Date range')"
					:placeholder="t('integration_immich', 'Pick the first and the last day')"
					@update:model-value="onDateRangeChanged" />
				<NcSelect v-model="draft.album"
					:options="albumOptions"
					:loading="optionsLoading"
					label="label"
					:input-label="t('integration_immich', 'Album')"
					:placeholder="t('integration_immich', 'Any album')"
					@update:model-value="submit">
					<template #option="option">
						<span class="search-view__option" :class="{ 'search-view__option--absent': option.absent }">
							<span class="search-view__option-label">{{ option.label }}</span>
							<span v-if="option.count" class="search-view__person-note">{{ option.count }}</span>
							<span v-else-if="option.absent" class="search-view__person-note">{{ t('integration_immich', 'not in these photos') }}</span>
						</span>
					</template>
				</NcSelect>
				<NcSelect v-if="tags.length > 0 || draft.tag"
					v-model="draft.tag"
					:options="tagOptions"
					:loading="optionsLoading"
					label="label"
					:input-label="t('integration_immich', 'Tag')"
					:placeholder="t('integration_immich', 'Any tag')"
					@update:model-value="submit">
					<template #option="option">
						<span class="search-view__option" :class="{ 'search-view__option--absent': option.absent }">
							<span class="search-view__option-label">{{ option.label }}</span>
							<span v-if="option.count" class="search-view__person-note">{{ option.count }}</span>
							<span v-else-if="option.absent" class="search-view__person-note">{{ t('integration_immich', 'not in these photos') }}</span>
						</span>
					</template>
				</NcSelect>
				<NcSelect v-model="draft.place"
					:options="placeOptions"
					:loading="optionsLoading"
					label="label"
					:input-label="t('integration_immich', 'Place')"
					:placeholder="t('integration_immich', 'Any place')"
					@update:model-value="submit">
					<template #option="option">
						<span class="search-view__option" :class="{ 'search-view__option--absent': option.absent }">
							<span class="search-view__option-label">{{ option.label }}</span>
							<span v-if="option.count" class="search-view__person-note">{{ option.count }}</span>
							<span v-else-if="option.absent" class="search-view__person-note">{{ t('integration_immich', 'not in these photos') }}</span>
						</span>
					</template>
				</NcSelect>
				<NcSelect v-model="draft.folder"
					:options="folderOptions"
					:loading="foldersLoading"
					:taggable="true"
					:create-option="folderFromText"
					:limit="FOLDER_LIMIT"
					label="label"
					:input-label="t('integration_immich', 'Folder')"
					:placeholder="t('integration_immich', 'Pick a folder or type part of its name, e.g. Holidays 2018')"
					@update:model-value="submit">
					<template #option="option">
						<span class="search-view__option" :class="{ 'search-view__option--absent': option.absent }">
							<span class="search-view__option-label">{{ option.label }}</span>
							<span v-if="option.count" class="search-view__person-note">{{ option.count }}</span>
							<span v-else-if="option.absent" class="search-view__person-note">{{ t('integration_immich', 'not in these photos') }}</span>
						</span>
					</template>
				</NcSelect>
				<NcTextField v-model="draft.ocr"
					:label="t('integration_immich', 'Text in the photo')"
					:placeholder="t('integration_immich', 'e.g. a word on a sign')" />
				<NcSelect v-model="draft.camera"
					:options="cameraOptions"
					:loading="optionsLoading"
					label="label"
					:input-label="t('integration_immich', 'Camera')"
					:placeholder="t('integration_immich', 'Any camera')"
					@update:model-value="submit">
					<template #option="option">
						<span class="search-view__option" :class="{ 'search-view__option--absent': option.absent }">
							<span class="search-view__option-label">{{ option.label }}</span>
							<span v-if="option.count" class="search-view__person-note">{{ option.count }}</span>
							<span v-else-if="option.absent" class="search-view__person-note">{{ t('integration_immich', 'not in these photos') }}</span>
						</span>
					</template>
				</NcSelect>
				<NcSelect v-model="draft.type"
					:options="typeOptionsRanked"
					label="label"
					:input-label="t('integration_immich', 'Photos or videos')"
					:placeholder="t('integration_immich', 'Photos and videos')"
					@update:model-value="submit">
					<template #option="option">
						<span class="search-view__option" :class="{ 'search-view__option--absent': option.absent }">
							<span class="search-view__option-label">{{ option.label }}</span>
							<span v-if="option.count" class="search-view__person-note">{{ option.count }}</span>
							<span v-else-if="option.absent" class="search-view__person-note">{{ t('integration_immich', 'not in these photos') }}</span>
						</span>
					</template>
				</NcSelect>
				<p v-if="filterFacetsIncomplete" class="search-view__people-note search-view__filters-note">
					{{ n('integration_immich', 'Suggestions sorted by the newest matching photo', 'Suggestions sorted by the {count} newest matching photos', filterFacetsIncomplete, { count: filterFacetsIncomplete }) }}
				</p>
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
				{{ t('integration_immich', 'Under "More filters" you can narrow the search by date, album, tag, place, folder, text in the photo, camera or type.') }}
			</div>
		</div>

		<NcLoadingIcon v-if="store.searchLoading && store.searchAssets.length === 0 && hasSearch"
			:size="64"
			class="search-view__loading" />

		<NcEmptyContent v-else-if="store.searchError && hasSearch"
			:name="t('integration_immich', 'Error')"
			:description="store.searchError">
			<template #icon>
				<AlertIcon :size="64" />
			</template>
		</NcEmptyContent>

		<NcEmptyContent v-else-if="hasSearch && store.searchAssets.length === 0 && !store.searchLoading"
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
				<template v-else-if="store.searchMoreError">
					<span class="search-view__more-error" role="alert">
						{{ t('integration_immich', 'More photos could not be loaded: {error}', { error: store.searchMoreError }) }}
					</span>
					<NcButton variant="secondary" @click="store.fetchMoreSearchAssets()">
						{{ t('integration_immich', 'Try again') }}
					</NcButton>
				</template>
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
import { NcButton, NcDateTimePicker, NcEmptyContent, NcLoadingIcon, NcSelect, NcTextField } from '@nextcloud/vue'
import { translate as t, translatePlural as n } from '@nextcloud/l10n'
import { useImmichStore } from '../store/immich.js'
import { getAlbums, getPeople, getPersonThumbnailUrl, getSearchCameras, getSearchFolders, getSearchPlaces, getSearchTags, getThumbnailUrl, searchFacets } from '../services/api.js'
import { DATE_PRESETS, dateRange, formatDay, parseDay } from '../services/searchDates.js'
import { UNNAMED_TERMS, filterPeople, parseTerms, rankOptions, rankPeople, rollUpFolderCounts } from '../services/searchPeople.js'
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
	// from the route: date (preset), from, to (days of a custom range), album, tag, country, state, city, folder, ocr, make, model, type, similar (asset id)
	filters: { type: Object, default: () => ({}) },
})

const MAX_PEOPLE = 10 // same limit as the backend
const PEOPLE_LIMIT = 20 // options shown at once; unnamed people come after the named ones
// Folders shown at once (typing searches all of them): thousands of rows would make the list slow.
const FOLDER_LIMIT = 500

const store = useImmichStore()
const router = useRouter()
const input = ref(props.query)
const scroller = ref(null)

// Visible people for the picker, named or not, in Immich's order (most photos first).
// Loaded directly (not via the store) so it does not toggle the shared loading flag of the result list.
const people = ref([])
const peopleLoading = ref(false)
const selectedPeople = ref([])

// What is in the photos matching the filters (not the description), from the
// backend, per list: { items, complete, photos } or null (no other filter set).
// The people are always counted, the other lists once "More filters" is open.
const FILTER_FACETS = ['cameras', 'folders', 'types', 'albums', 'tags', 'places']
const facets = ref({})
let facetsKey = ''
let facetsGeneration = 0

const peopleById = computed(() => Object.fromEntries([
	...people.value,
	...(facets.value.people?.items ?? []).map(personOption),
	...selectedPeople.value.filter(p => p.label !== '?'),
].map(p => [p.id, p])))

// Everyone, always; with filters, the people in the matching photos first.
const peopleOptions = computed(() => {
	if (selectedPeople.value.length >= MAX_PEOPLE) return []
	const chosen = new Set(selectedPeople.value.map(p => p.id))
	const f = facets.value.people
	const all = f
		? rankPeople(people.value, f.items.map(p => ({ ...personOption(p), count: p.count })), f.complete)
		: people.value
	return all.filter(p => !chosen.has(p.id))
})

async function loadFacets(filters) {
	const hard = { ...filters }
	delete hard.similarAssetId // "find similar" ranks photos, it does not limit them
	const wanted = filtersOpen.value ? ['people', ...FILTER_FACETS] : ['people']
	const key = JSON.stringify([hard, wanted])
	if (key === facetsKey) return
	facetsKey = key
	const generation = ++facetsGeneration
	const hasFilter = Object.values(hard).some(v => Array.isArray(v) ? v.length > 0 : !!v)
	if (!hasFilter) {
		facets.value = {}
		return
	}
	try {
		const response = await searchFacets(wanted, hard)
		if (generation !== facetsGeneration) return
		const data = response.data ?? {}
		facets.value = Object.fromEntries(wanted.map(name => {
			const facet = data[name]
			return [name, facet && Array.isArray(facet.items)
				? { items: facet.items, complete: facet.complete === true, photos: Number(facet.photos) || 0 }
				: null]
		}))
	} catch (e) {
		// Not essential: the lists then show everything in their usual order.
		// Forget the key, so the same filters are asked for again next time.
		if (generation === facetsGeneration) {
			facets.value = {}
			facetsKey = ''
		}
	}
}

// Unnamed people show up when the list is short, or when the typed text asks for
// them: words like "unnamed" or "unknown", in English and the user's language.
const unnamedTerms = [...UNNAMED_TERMS, ...parseTerms(t('integration_immich', 'unnamed, unknown, no name, nameless, unidentified, anonymous'))]

function filterPeopleOptions(options, search) {
	return filterPeople(options, search, unnamedTerms)
}

// ---- Further filters ("More filters") ----
// `draft` is what the fields show; the route (props.filters) is what was searched.
const EMPTY_DRAFT = { date: null, range: null, album: null, tag: null, place: null, folder: null, ocr: '', camera: null, type: null }
const draft = reactive({ ...EMPTY_DRAFT })
const filtersOpen = ref(false)
const albums = ref([])
const tags = ref([]) // the user's own tags; the field is hidden without any
const places = ref([])
const cameras = ref([])
const optionsLoading = ref(false)

const dateLabels = {
	'this-year': t('integration_immich', 'This year'),
	'last-year': t('integration_immich', 'Last year'),
	'last-30-days': t('integration_immich', 'Last 30 days'),
	custom: t('integration_immich', 'Custom'),
}
const dateOptions = DATE_PRESETS.map(id => ({ id, label: dateLabels[id] }))
const typeOptions = [
	{ id: 'IMAGE', label: t('integration_immich', 'Only photos') },
	{ id: 'VIDEO', label: t('integration_immich', 'Only videos') },
]
// All folders with photos (own and shared), full paths; labels are shown relative to `folderBase`.
const folders = ref([])
const folderBase = ref('/')
const foldersLoading = ref(false)
let foldersLoaded = false

const albumOptions = computed(() => {
	const f = facets.value.albums
	return f ? rankOptions(albums.value, f.items.map(a => ({ id: a.id, label: '?', count: a.count })), f.complete) : albums.value
})
const tagOptions = computed(() => {
	const f = facets.value.tags
	return f ? rankOptions(tags.value, f.items.map(a => ({ id: a.id, label: '?', count: a.count })), f.complete) : tags.value
})
const placeOptions = computed(() => {
	const f = facets.value.places
	return f
		? rankOptions(places.value, f.items.map(p => ({ ...placeOption(p.country, p.state, p.city), count: p.count })), f.complete)
		: places.value
})
const cameraOptions = computed(() => {
	const f = facets.value.cameras
	return f
		? rankOptions(cameras.value, f.items.map(c => ({ ...cameraOption(c.make, c.model), count: c.count })), f.complete)
		: cameras.value
})
const folderOptions = computed(() => {
	const f = facets.value.folders
	if (!f) return folders.value
	const counted = rollUpFolderCounts(f.items.filter(x => x.path), new Set(folders.value.map(o => o.id)))
	return rankOptions(folders.value, counted.map(x => ({ ...folderOption(x.path), count: x.count })), f.complete)
})
const typeOptionsRanked = computed(() => {
	const f = facets.value.types
	if (!f) return typeOptions
	const present = f.items.filter(x => typeOptions.some(o => o.id === x.type)).map(x => ({ id: x.type, count: x.count }))
	return rankOptions(typeOptions, present, f.complete)
})
// Number of photos the suggestions are based on, if not all matching photos were counted.
const filterFacetsIncomplete = computed(() => {
	const partial = FILTER_FACETS.map(name => facets.value[name]).find(f => f && !f.complete && f.photos)
	return partial ? partial.photos : 0
})

// A country, a region in it or a town ('' for the levels below).
function placeOption(country, state, city) {
	return {
		id: JSON.stringify([country, state, city]),
		country,
		state,
		city,
		label: [city, state, country].filter(Boolean).join(', '),
	}
}

function cameraOption(make, model) {
	return { id: JSON.stringify([make, model]), make, model, label: `${make} ${model}`.trim() }
}

// A picked folder matches that folder and its subfolders (its full path with a
// trailing "/"); typed text matches any part of the path.
function folderOption(path) {
	const full = '/' + String(path).replace(/^\/+|\/+$/g, '')
	const base = folderBase.value === '/' ? '' : folderBase.value
	const label = base && full.startsWith(base + '/') ? full.slice(base.length + 1) : full
	return { id: `${full}/`, label }
}

function folderFromText(text) {
	const value = String(text ?? '').trim()
	// a folder picked earlier (from the address)
	if (value.length > 1 && value.startsWith('/') && value.endsWith('/')) return folderOption(value)
	return { id: value, label: value }
}

// The list is kept on the server and comes at once; only the very first time it
// takes seconds (the server goes through all photos), so it is loaded as soon as
// the search opens. A list older than a few hours is refreshed in the background.
// In a large library the server collects the list over several requests: while
// it is not complete, the next part is asked for right away (`more`).
const MAX_FOLDER_ROUNDS = 30
let folderRounds = 0
async function loadFolders(refresh = false, more = false) {
	const first = !refresh && !more
	if (first && (foldersLoaded || foldersLoading.value)) return
	if (first) foldersLoading.value = true
	try {
		const response = await getSearchFolders(refresh)
		const data = response.data ?? {}
		folderBase.value = typeof data.base === 'string' && data.base ? data.base : '/'
		folders.value = (Array.isArray(data.folders) ? data.folders : []).filter(p => typeof p === 'string' && p).map(folderOption)
		foldersLoaded = true
		if (data.complete === false && folderRounds++ < MAX_FOLDER_ROUNDS) loadFolders(false, true)
		else if (first && data.stale === true) loadFolders(true)
	} catch (e) {
		if (first) folders.value = []
	} finally {
		if (first) foldersLoading.value = false
		// Keep a folder that was picked but not applied yet.
		resolveDraftOptions()
	}
}

const activeExtraFilterCount = computed(() => {
	const f = props.filters
	return ['date', 'album', 'tag', 'folder', 'ocr', 'type'].filter(k => f[k]).length + (f.make || f.model ? 1 : 0) + (f.country ? 1 : 0)
})
const hasSearch = computed(() => props.query !== '' || !!props.filters.similar || props.people.length > 0 || activeExtraFilterCount.value > 0)
const hasDraftFilter = computed(() => selectedPeople.value.length > 0
	|| !!(draft.date || draft.album || draft.tag || draft.place || draft.folder || draft.ocr.trim() || draft.camera || draft.type))

async function loadPeople() {
	peopleLoading.value = true
	try {
		const response = await getPeople()
		const list = Array.isArray(response.data) ? response.data : []
		// Immich lists named people first, then by number of photos.
		people.value = list
			.filter(p => p.id && !p.isHidden)
			.map(personOption)
	} catch (e) {
		people.value = []
	} finally {
		peopleLoading.value = false
		syncSelectedPeople()
	}
}

// Albums, tags, places and cameras are only needed once the filters are opened.
// A list that failed to load is requested again the next time the filters are opened.
const albumsLoaded = ref(false)
const tagsLoaded = ref(false)
const placesLoaded = ref(false)
const camerasLoaded = ref(false)

async function loadFilterOptions() {
	if ((albumsLoaded.value && tagsLoaded.value && placesLoaded.value && camerasLoaded.value) || optionsLoading.value) return
	optionsLoading.value = true
	try {
		loadFolders()
		const [albumResponse, cameraResponse, tagResponse, placeResponse] = await Promise.allSettled([
			albumsLoaded.value ? null : getAlbums(),
			camerasLoaded.value ? null : getSearchCameras(),
			tagsLoaded.value ? null : getSearchTags(),
			placesLoaded.value ? null : getSearchPlaces(),
		])
		if (!placesLoaded.value && placeResponse.status === 'fulfilled' && Array.isArray(placeResponse.value?.data)) {
			// each country, then its regions and towns
			places.value = placeResponse.value.data
				.filter(p => p?.country)
				.map(p => placeOption(p.country, p.state ?? '', p.city ?? ''))
				.sort((a, b) => a.country.localeCompare(b.country) || a.state.localeCompare(b.state) || a.city.localeCompare(b.city))
			placesLoaded.value = true
		}
		if (!albumsLoaded.value && albumResponse.status === 'fulfilled' && Array.isArray(albumResponse.value?.data)) {
			albums.value = albumResponse.value.data
				.map(a => ({ id: a.id, label: a.albumName || '?' }))
				.sort((a, b) => a.label.localeCompare(b.label))
			albumsLoaded.value = true
		}
		if (!tagsLoaded.value && tagResponse.status === 'fulfilled' && Array.isArray(tagResponse.value?.data)) {
			tags.value = tagResponse.value.data
				.filter(tag => tag?.id && tag.value)
				.map(tag => ({ id: tag.id, label: tag.value }))
				.sort((a, b) => a.label.localeCompare(b.label))
			tagsLoaded.value = true
		}
		if (!camerasLoaded.value && cameraResponse.status === 'fulfilled' && Array.isArray(cameraResponse.value?.data)) {
			cameras.value = cameraResponse.value.data.map(c => cameraOption(c.make, c.model))
			camerasLoaded.value = true
		}
	} finally {
		optionsLoading.value = false
		// Only swap the placeholders of the chosen album/tag/place/camera for the loaded options;
		// the other fields may hold edits that are not applied yet.
		resolveDraftOptions()
	}
}

function toggleFilters() {
	filtersOpen.value = !filtersOpen.value
	if (filtersOpen.value) {
		loadFilterOptions()
		loadFacets(storeFilters())
	}
}

function personOption(person) {
	const name = person.name ?? ''
	return { id: person.id, name, label: name || t('integration_immich', 'Unnamed person') }
}

// Picker and field state follow the route (people may not be loaded yet).
function syncSelectedPeople() {
	selectedPeople.value = props.people.map(id => peopleById.value[id] ?? { id, name: '', label: '?' })
}

function syncDraft() {
	const f = props.filters
	draft.date = f.date ? (dateOptions.find(o => o.id === f.date) ?? null) : null
	const from = parseDay(f.from)
	const to = parseDay(f.to)
	draft.range = from && to ? [from, to] : null
	draft.folder = f.folder ? folderFromText(f.folder) : null
	draft.ocr = f.ocr ?? ''
	draft.album = f.album ? { id: f.album, label: '?' } : null
	draft.tag = f.tag ? { id: f.tag, label: '?' } : null
	draft.place = f.country ? placeOption(f.country, f.state ?? '', f.city ?? '') : null
	draft.camera = (f.make || f.model)
		? cameraOption(f.make ?? '', f.model ?? '')
		: null
	draft.type = f.type ? (typeOptions.find(o => o.id === f.type) ?? null) : null
	resolveDraftOptions()
}

// The chosen album, tag, place, camera and folder as the loaded options, once they are there.
function resolveDraftOptions() {
	if (draft.folder) {
		draft.folder = folders.value.find(o => o.id === draft.folder.id) ?? draft.folder
	}
	if (draft.album) {
		draft.album = albums.value.find(a => a.id === draft.album.id) ?? draft.album
	}
	if (draft.tag) {
		draft.tag = tags.value.find(t => t.id === draft.tag.id) ?? draft.tag
	}
	if (draft.place) {
		draft.place = places.value.find(p => p.id === draft.place.id) ?? draft.place
	}
	if (draft.camera) {
		draft.camera = cameras.value.find(c => c.make === draft.camera.make && c.model === draft.camera.model) ?? draft.camera
	}
}

// What the store/backend gets for the current route.
function storeFilters() {
	const f = props.filters
	// Presets are relative to today, in the user's time zone.
	const range = f.date ? dateRange(f.date, { from: f.from, to: f.to }) : {}
	return {
		personIds: [...props.people],
		takenAfter: range.takenAfter ?? '',
		takenBefore: range.takenBefore ?? '',
		albumId: f.album ?? '',
		tagId: f.tag ?? '',
		country: f.country ?? '',
		state: f.state ?? '',
		city: f.city ?? '',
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
	loadFacets(filters)
	// Keep the previous results when coming back to the same search (e.g. from the lightbox).
	if (props.query.trim() === store.searchQuery && sameFilters(filters, store.searchFilters)
		&& (store.searchAssets.length > 0 || store.searchLoading)) {
		return
	}
	store.fetchSearchAssets(props.query.trim(), filters)
}

onMounted(() => {
	load()
	loadPeople()
	loadFolders()
})
watch(() => JSON.stringify([props.query, props.people, props.filters]), load)

// Route query for the current text field, people and filter fields.
function currentRouteQuery() {
	const query = {}
	const q = input.value.trim()
	if (q !== '') query.q = q
	// "Find similar" stays until a text is searched instead (or it is removed).
	else if (props.filters.similar) query.similar = props.filters.similar
	if (selectedPeople.value.length > 0) query.p = selectedPeople.value.map(p => p.id).join(',')
	if (draft.date?.id === 'custom') {
		// A custom range only counts once both days are picked.
		if (draft.range?.[0] && draft.range?.[1]) {
			query.date = 'custom'
			query.from = formatDay(draft.range[0])
			query.to = formatDay(draft.range[1])
		}
	} else if (draft.date?.id) {
		query.date = draft.date.id
	}
	if (draft.album?.id) query.album = draft.album.id
	if (draft.tag?.id) query.tag = draft.tag.id
	if (draft.place?.country) {
		query.country = draft.place.country
		if (draft.place.state) query.state = draft.place.state
		if (draft.place.city) query.city = draft.place.city
	}
	if (draft.folder?.id) query.folder = draft.folder.id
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

function onDatePresetChanged(value) {
	draft.date = value
	if (value?.id !== 'custom') draft.range = null
	// A custom range searches once both days are picked.
	if (value?.id !== 'custom' || draft.range) submit()
}

function onDateRangeChanged(value) {
	draft.range = Array.isArray(value) && value[0] && value[1] ? value : null
	if (draft.range) submit()
}

function clearFilters() {
	Object.assign(draft, EMPTY_DRAFT)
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
	// After a failed "load more", wait for "Try again" instead of retrying on every scroll.
	if (!el || !store.searchNextPage || store.searchLoadingMore || store.searchMoreError) return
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

.search-view__person--unnamed {
	font-style: italic;
	color: var(--color-text-maxcontrast);
}

.search-view__person-note {
	font-size: 12px;
	color: var(--color-text-maxcontrast);
}

.search-view__person--absent,
.search-view__option--absent {
	opacity: 0.6;
}

.search-view__option {
	display: inline-flex;
	align-items: baseline;
	gap: 8px;
	min-width: 0;
}

.search-view__option-label {
	overflow: hidden;
	text-overflow: ellipsis;
}

.search-view__filters-note {
	grid-column: 1 / -1;
}

.search-view__people-note {
	font-size: 12px;
	color: var(--color-text-maxcontrast);
	margin: 2px 4px 0;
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
	flex-wrap: wrap;
	align-items: center;
	justify-content: center;
	gap: 8px;
	padding: 16px 0 8px;
}

.search-view__more-error {
	color: var(--color-text-maxcontrast);
}
</style>
