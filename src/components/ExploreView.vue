<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div ref="containerRef" class="explore-view">
		<NcLoadingIcon v-if="loading"
			:size="64"
			class="explore-view__loading" />

		<NcEmptyContent v-else-if="error"
			:name="t('integration_immich', 'Error')"
			:description="error">
			<template #icon>
				<AlertIcon :size="64" />
			</template>
		</NcEmptyContent>

		<NcEmptyContent v-else-if="!hasAnyContent"
			:name="t('integration_immich', 'Nothing to explore')"
			:description="t('integration_immich', 'Immich has not recognized any people, places, memories, or recent photos yet.')">
			<template #icon>
				<CompassIcon :size="64" />
			</template>
		</NcEmptyContent>

		<div v-else class="explore-view__sections">
			<!-- 1. People -->
			<section v-if="displayedPeople.length > 0" class="explore-view__section">
				<div class="explore-view__section-header">
					<h2 class="explore-view__section-title">{{ t('integration_immich', 'People') }}</h2>
					<RouterLink :to="{ name: 'people' }" class="explore-view__view-all">
						{{ t('integration_immich', 'View all') }}
					</RouterLink>
				</div>
				<div class="explore-view__row explore-view__row--people"
					:style="{ '--row-cols': peopleRowCount }">
					<button v-for="person in displayedPeople"
						:key="person.id"
						type="button"
						class="explore-view__person"
						@click="openPerson(person.id)">
						<span class="explore-view__avatar">
							<img :src="getPersonThumbnailUrl(person.id)"
								:alt="person.name || t('integration_immich', 'Unknown')"
								loading="lazy"
								class="explore-view__avatar-img">
						</span>
						<span class="explore-view__person-name">{{ person.name || t('integration_immich', 'Unknown') }}</span>
					</button>
				</div>
			</section>

			<!-- 2. Places -->
			<section v-if="displayedPlaces.length > 0" class="explore-view__section">
				<div class="explore-view__section-header">
					<h2 class="explore-view__section-title">{{ t('integration_immich', 'Places') }}</h2>
					<RouterLink :to="{ name: 'places' }" class="explore-view__view-all">
						{{ t('integration_immich', 'View all') }}
					</RouterLink>
				</div>
				<div class="explore-view__row explore-view__row--places"
					:style="{ '--row-cols': placesRowCount }">
					<button v-for="place in displayedPlaces"
						:key="`${place.value}-${place.data.id}`"
						type="button"
						class="explore-view__place"
						@click="openCity(place)">
						<img :src="getThumbnailUrl(place.data.id)"
							:alt="place.value"
							loading="lazy"
							class="explore-view__tile-img">
						<span class="explore-view__place-overlay" />
						<span class="explore-view__place-label">{{ place.value }}</span>
					</button>
				</div>
			</section>

			<!-- 3. Memories -->
			<section v-if="memories.length > 0" class="explore-view__section">
				<div class="explore-view__section-header">
					<h2 class="explore-view__section-title">{{ t('integration_immich', 'Memories') }}</h2>
					<RouterLink :to="{ name: 'memories' }" class="explore-view__view-all">
						{{ t('integration_immich', 'View all') }}
					</RouterLink>
				</div>
				<div class="explore-view__memories-row">
					<button v-for="memory in memories"
						:key="memory.id"
						type="button"
						class="explore-view__memory"
						:title="memoryDay(memory)"
						@click="openMemory(memory)">
						<img :src="getThumbnailUrl(memory.assets[0].id)"
							alt=""
							loading="lazy"
							class="explore-view__tile-img">
						<span class="explore-view__memory-title">{{ memoryTitle(memory) }}</span>
					</button>
				</div>
			</section>

			<!-- 4. Recently added -->
			<section v-if="displayedRecentAssets.length > 0" class="explore-view__section">
				<div class="explore-view__section-header">
					<h2 class="explore-view__section-title">{{ t('integration_immich', 'Recently added') }}</h2>
					<RouterLink :to="{ name: 'recently-added' }" class="explore-view__view-all">
						{{ t('integration_immich', 'View all') }}
					</RouterLink>
				</div>
				<div class="explore-view__row explore-view__row--recent"
					:style="{ '--row-cols': recentRowCount }">
					<button v-for="(asset, index) in displayedRecentAssets"
						:key="asset.id"
						type="button"
						class="explore-view__recent"
						@click="openRecent(index)">
						<img :src="getThumbnailUrl(asset.id)"
							:alt="asset.originalFileName || ''"
							loading="lazy"
							class="explore-view__tile-img">
						<span v-if="asset.isImage === false" class="explore-view__video-badge" aria-hidden="true">▶</span>
					</button>
				</div>
			</section>
		</div>
	</div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { NcEmptyContent, NcLoadingIcon } from '@nextcloud/vue'
import { translate as t } from '@nextcloud/l10n'
import { useImmichStore } from '../store/immich.js'
import { getPersonThumbnailUrl, getRecentlyAdded, getThumbnailUrl } from '../services/api.js'
import { memoryDay, memoryTitle } from '../services/memories.js'
import { formatDay } from '../services/searchDates.js'
import AlertIcon from 'vue-material-design-icons/Alert.vue'
import CompassIcon from 'vue-material-design-icons/Compass.vue'

const PEOPLE_ITEM_WIDTH = 112
const PEOPLE_GAP = 16
const PEOPLE_FALLBACK = 8

const PLACES_ITEM_WIDTH = 160
const PLACES_GAP = 12
const PLACES_FALLBACK = 6

const RECENT_ITEM_WIDTH = 140
const RECENT_GAP = 8
const RECENT_FALLBACK = 8
const RECENT_FALLBACK_FETCH_SIZE = 24

const store = useImmichStore()
const router = useRouter()

const containerRef = ref(null)
const containerWidth = ref(0)
const fallbackRecentAssets = ref([])
const requestStates = ref({
	explore: { settled: false, error: null },
	recent: { settled: true, error: null },
	people: { settled: false, error: null },
	memories: { settled: false, error: null },
})

let resizeObserver = null
let active = true

function calcRowCount(width, itemWidth, gap, fallback) {
	if (!width || width <= 0) return fallback
	return Math.max(2, Math.floor((width + gap) / (itemWidth + gap)))
}

const peopleRowCount = computed(() => calcRowCount(containerWidth.value, PEOPLE_ITEM_WIDTH, PEOPLE_GAP, PEOPLE_FALLBACK))
const placesRowCount = computed(() => calcRowCount(containerWidth.value, PLACES_ITEM_WIDTH, PLACES_GAP, PLACES_FALLBACK))
const recentRowCount = computed(() => calcRowCount(containerWidth.value, RECENT_ITEM_WIDTH, RECENT_GAP, RECENT_FALLBACK))

const visiblePeople = computed(() => store.people.filter(p => !p.isHidden))
const displayedPeople = computed(() => visiblePeople.value.slice(0, peopleRowCount.value))

const places = computed(() => {
	const section = store.exploreData.find(s => s.fieldName === 'exifInfo.city')
	if (!section || !Array.isArray(section.items)) return []
	return section.items.filter(item => typeof item?.value === 'string' && item.value !== '' && item?.data?.id)
})
const displayedPlaces = computed(() => places.value.slice(0, placesRowCount.value))

const memories = computed(() => store.memories.filter(m => Array.isArray(m.assets) && m.assets.length > 0))

function itemTimestamp(item) {
	const raw = item?.data?.createdAt || item?.value || ''
	const parsed = Date.parse(raw)
	return Number.isNaN(parsed) ? 0 : parsed
}

const exploreRecentAssets = computed(() => {
	const section = store.exploreData.find(s => s.fieldName === 'createdAt')
	if (!section || !Array.isArray(section.items)) return []
	return [...section.items]
		.filter(item => item?.data?.id)
		.sort((a, b) => itemTimestamp(b) - itemTimestamp(a))
		.map(item => ({
			...item.data,
			isImage: item.data.isImage ?? (item.data.type !== 'VIDEO'),
		}))
})
const recentAssets = computed(() => (
	exploreRecentAssets.value.length > 0 ? exploreRecentAssets.value : fallbackRecentAssets.value
))
const displayedRecentAssets = computed(() => recentAssets.value.slice(0, recentRowCount.value))

const hasAnyContent = computed(() =>
	displayedPeople.value.length > 0
	|| displayedPlaces.value.length > 0
	|| memories.value.length > 0
	|| displayedRecentAssets.value.length > 0,
)

const allSettled = computed(() => Object.values(requestStates.value).every(r => r.settled))
const loading = computed(() => !allSettled.value && !hasAnyContent.value)
const error = computed(() => {
	if (!allSettled.value || hasAnyContent.value) return null
	const reason = requestStates.value.explore.error
		|| requestStates.value.recent.error
		|| requestStates.value.people.error
		|| requestStates.value.memories.error
	if (!reason) return null
	return reason?.response?.data?.error || reason?.message || t('integration_immich', 'Could not load explore data')
})

function runRequest(key, promise, onSuccess = null) {
	requestStates.value[key] = { settled: false, error: null }
	promise.then(
		result => {
			if (!active) return
			requestStates.value[key] = { settled: true, error: null }
			onSuccess?.(result)
		},
		err => {
			if (!active) return
			requestStates.value[key] = { settled: true, error: err }
		},
	)
}

function openPerson(id) {
	router.push({ name: 'person-detail', params: { id } })
}

function openCity(place) {
	const query = { city: place.value }
	const exif = place.data?.exifInfo
	if (exif?.country) query.country = exif.country
	if (exif?.state) query.state = exif.state
	router.push({ name: 'search', query })
}

function openMemory(memory) {
	store.openLightbox(memory.assets, 0)
}

function openRecent(index) {
	store.openLightbox(recentAssets.value, index)
}

onMounted(() => {
	if (typeof ResizeObserver !== 'undefined' && containerRef.value) {
		resizeObserver = new ResizeObserver(entries => {
			const width = entries[0]?.contentRect?.width ?? 0
			if (width > 0) containerWidth.value = width
		})
		resizeObserver.observe(containerRef.value)
	}

	runRequest('explore', store.fetchExplore(), () => {
		if (exploreRecentAssets.value.length > 0) return
		runRequest('recent', getRecentlyAdded(1, RECENT_FALLBACK_FETCH_SIZE), response => {
			const items = Array.isArray(response?.data?.items) ? response.data.items : []
			fallbackRecentAssets.value = items
				.filter(item => item?.id)
				.map(item => ({
					...item,
					isImage: item.isImage ?? (item.type !== 'VIDEO'),
				}))
		})
	})
	runRequest('people', store.fetchPeople({ silent: true }))
	runRequest('memories', store.fetchMemories(formatDay(new Date())))
})

onBeforeUnmount(() => {
	active = false
	resizeObserver?.disconnect()
	resizeObserver = null
})
</script>

<style scoped>
.explore-view {
	padding: 24px 16px 16px;
	overflow-y: auto;
	height: 100%;
	box-sizing: border-box;
}

.explore-view__loading {
	display: flex;
	justify-content: center;
	margin-top: 64px;
}

.explore-view__sections {
	display: flex;
	flex-direction: column;
	gap: 32px;
}

.explore-view__section-header {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	gap: 12px;
	margin-bottom: 12px;
}

.explore-view__section-title {
	font-size: 20px;
	font-weight: bold;
	margin: 0;
	color: var(--color-main-text);
}

.explore-view__view-all {
	font-size: 13px;
	font-weight: 600;
	color: var(--color-primary-element-text-dark, var(--color-primary-element));
	text-decoration: none;
	white-space: nowrap;
}

.explore-view__view-all:hover {
	text-decoration: underline;
}

.explore-view__row {
	display: grid;
	grid-template-columns: repeat(var(--row-cols, 6), minmax(0, 1fr));
}

.explore-view__row--people {
	gap: 16px;
}

.explore-view__row--places {
	gap: 12px;
}

.explore-view__row--recent {
	gap: 8px;
}

/* People */
.explore-view__person {
	all: unset;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 8px;
	padding: 6px;
	border-radius: 8px;
	cursor: pointer;
	min-width: 0;
	transition: background 0.15s;
}

.explore-view__person:hover {
	background: var(--color-background-hover);
}

.explore-view__person:focus-visible {
	outline: 2px solid var(--color-primary-element);
	outline-offset: 2px;
}

.explore-view__avatar {
	display: block;
	width: 100%;
	max-width: 112px;
	aspect-ratio: 1;
	border-radius: 50%;
	overflow: hidden;
	background: var(--color-background-dark);
}

.explore-view__avatar-img {
	width: 100%;
	height: 100%;
	object-fit: cover;
	object-position: center top;
	display: block;
}

.explore-view__person-name {
	font-size: 13px;
	text-align: center;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
	max-width: 100%;
	color: var(--color-main-text);
}

/* Places */
.explore-view__place {
	position: relative;
	display: block;
	width: 100%;
	aspect-ratio: 1;
	padding: 0;
	border: none;
	border-radius: 8px;
	overflow: hidden;
	background: var(--color-background-dark);
	cursor: pointer;
	text-align: left;
	transition: box-shadow 0.2s;
}

.explore-view__place:hover {
	box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25);
}

.explore-view__place:focus-visible {
	outline: 2px solid var(--color-primary-element);
	outline-offset: 2px;
}

.explore-view__place-overlay {
	position: absolute;
	inset: 0;
	background: linear-gradient(to top, rgba(0, 0, 0, 0.65) 0%, rgba(0, 0, 0, 0.18) 55%, rgba(0, 0, 0, 0.08) 100%);
	pointer-events: none;
}

.explore-view__place-label {
	position: absolute;
	left: 10px;
	right: 10px;
	bottom: 10px;
	font-size: 14px;
	font-weight: 600;
	color: #fff;
	text-shadow: 0 1px 2px rgba(0, 0, 0, 0.5);
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

/* Memories */
.explore-view__memories-row {
	display: flex;
	gap: 12px;
	overflow-x: auto;
	padding-bottom: 4px;
	scrollbar-width: thin;
}

.explore-view__memory {
	all: unset;
	position: relative;
	flex: 0 0 200px;
	height: 150px;
	border-radius: 8px;
	overflow: hidden;
	cursor: pointer;
	background: var(--color-background-dark);
}

.explore-view__memory:focus-visible {
	outline: 2px solid var(--color-primary-element);
	outline-offset: 2px;
}

.explore-view__memory-title {
	position: absolute;
	inset-inline: 0;
	bottom: 0;
	padding: 28px 10px 8px;
	background: linear-gradient(to top, rgba(0, 0, 0, 0.65), transparent);
	color: #fff;
	font-weight: 600;
	font-size: 14px;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

/* Recently added */
.explore-view__recent {
	position: relative;
	display: block;
	width: 100%;
	aspect-ratio: 1;
	padding: 0;
	border: none;
	border-radius: 8px;
	overflow: hidden;
	background: var(--color-background-dark);
	cursor: pointer;
	transition: box-shadow 0.2s;
}

.explore-view__recent:hover {
	box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25);
}

.explore-view__recent:focus-visible {
	outline: 2px solid var(--color-primary-element);
	outline-offset: 2px;
}

.explore-view__tile-img {
	width: 100%;
	height: 100%;
	object-fit: cover;
	display: block;
}

.explore-view__video-badge {
	position: absolute;
	top: 6px;
	right: 6px;
	font-size: 12px;
	line-height: 1;
	padding: 3px 5px;
	border-radius: 4px;
	background: rgba(0, 0, 0, 0.6);
	color: #fff;
}

@media (max-width: 480px) {
	.explore-view {
		padding: 8px;
	}

	.explore-view__section-title {
		font-size: 16px;
	}

	.explore-view__memory {
		flex-basis: 140px;
		height: 110px;
	}
}
</style>
