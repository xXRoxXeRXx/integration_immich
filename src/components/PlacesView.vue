<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div class="places-view">
		<NcLoadingIcon v-if="loading"
			:size="64"
			class="places-view__loading" />

		<NcEmptyContent v-else-if="error"
			:name="t('integration_immich', 'Error')"
			:description="error">
			<template #icon>
				<AlertIcon :size="64" />
			</template>
		</NcEmptyContent>

		<NcEmptyContent v-else-if="places.length === 0"
			:name="t('integration_immich', 'No places')"
			:description="t('integration_immich', 'Immich has not recognized any places yet.')">
			<template #icon>
				<MapMarkerIcon :size="64" />
			</template>
		</NcEmptyContent>

		<template v-else>
			<div class="places-view__toolbar">
				<NcTextField v-model="searchQuery"
					class="places-view__search"
					:label="t('integration_immich', 'Search places')"
					:placeholder="t('integration_immich', 'Filter by city or country …')"
					:show-trailing-button="searchQuery !== ''"
					trailing-button-icon="close"
					@trailing-button-click="searchQuery = ''" />
			</div>

			<NcEmptyContent v-if="groupedPlaces.length === 0"
				:name="t('integration_immich', 'No matching places')"
				:description="t('integration_immich', 'Try a different city or country name.')">
				<template #icon>
					<MagnifyIcon :size="64" />
				</template>
			</NcEmptyContent>

			<div v-else class="places-view__sections">
				<section v-for="group in groupedPlaces"
					:key="group.key"
					class="places-view__section">
					<h2 class="places-view__section-title">{{ group.country }}</h2>
					<div class="places-view__grid">
						<button v-for="place in group.items"
							:key="`${group.key}-${place.state || ''}-${place.city}-${place.id}`"
							type="button"
							class="places-view__item"
							@click="openCity(place)">
							<img :src="getThumbnailUrl(place.id)"
								:alt="place.city"
								loading="lazy"
								class="places-view__cover-img">
							<span class="places-view__overlay" />
							<span class="places-view__label">{{ place.city }}</span>
						</button>
					</div>
				</section>
			</div>
		</template>
	</div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { NcEmptyContent, NcLoadingIcon, NcTextField } from '@nextcloud/vue'
import { translate as t } from '@nextcloud/l10n'
import { getPlaces, getThumbnailUrl } from '../services/api.js'
import AlertIcon from 'vue-material-design-icons/Alert.vue'
import MagnifyIcon from 'vue-material-design-icons/Magnify.vue'
import MapMarkerIcon from 'vue-material-design-icons/MapMarker.vue'

const router = useRouter()
const places = ref([])
const loading = ref(true)
const error = ref(null)
const searchQuery = ref('')

function openCity(place) {
	const query = { city: place.city }
	if (place.country) query.country = place.country
	if (place.state) query.state = place.state
	router.push({ name: 'search', query })
}

const filteredPlaces = computed(() => {
	const needle = searchQuery.value.trim().toLowerCase()
	if (needle === '') {
		return places.value
	}
	return places.value.filter(place => {
		const city = typeof place.city === 'string' ? place.city.toLowerCase() : ''
		const country = typeof place.country === 'string' ? place.country.toLowerCase() : ''
		return city.includes(needle) || country.includes(needle)
	})
})

const groupedPlaces = computed(() => {
	const byCountry = new Map()
	const unknownItems = []

	for (const place of filteredPlaces.value) {
		const country = typeof place.country === 'string' ? place.country.trim() : ''
		if (country === '') {
			unknownItems.push(place)
		} else {
			if (!byCountry.has(country)) {
				byCountry.set(country, [])
			}
			byCountry.get(country).push(place)
		}
	}

	const groups = Array.from(byCountry.entries())
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([country, items]) => ({
			key: country,
			country,
			items: [...items].sort((a, b) => a.city.localeCompare(b.city)),
		}))

	if (unknownItems.length > 0) {
		groups.push({
			key: '__unknown__',
			country: t('integration_immich', 'Unknown'),
			items: [...unknownItems].sort((a, b) => a.city.localeCompare(b.city)),
		})
	}

	return groups
})

onMounted(async () => {
	loading.value = true
	error.value = null
	try {
		const response = await getPlaces()
		places.value = Array.isArray(response.data) ? response.data : []
	} catch (e) {
		error.value = e?.response?.data?.error || e?.message || t('integration_immich', 'Could not load places')
	} finally {
		loading.value = false
	}
})
</script>

<style scoped>
.places-view {
	padding: 24px 16px 16px;
	overflow-y: auto;
	height: 100%;
	box-sizing: border-box;
}

.places-view__loading {
	display: flex;
	justify-content: center;
	margin-top: 64px;
}

.places-view__toolbar {
	margin-bottom: 24px;
	max-width: 420px;
}

.places-view__search {
	width: 100%;
}

.places-view__sections {
	display: flex;
	flex-direction: column;
	gap: 32px;
}

.places-view__section-title {
	font-size: 20px;
	font-weight: bold;
	margin: 0 0 16px;
	color: var(--color-main-text);
}

.places-view__grid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
	gap: 12px;
}

.places-view__item {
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
	transition: box-shadow 0.2s, transform 0.15s;
}

.places-view__item:hover {
	box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25);
}

.places-view__item:focus-visible {
	outline: 2px solid var(--color-primary-element);
	outline-offset: 2px;
}

.places-view__cover-img {
	width: 100%;
	height: 100%;
	object-fit: cover;
	display: block;
}

.places-view__overlay {
	position: absolute;
	inset: 0;
	background: linear-gradient(to top, rgba(0, 0, 0, 0.65) 0%, rgba(0, 0, 0, 0.18) 55%, rgba(0, 0, 0, 0.08) 100%);
	pointer-events: none;
}

.places-view__label {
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

@media (max-width: 480px) {
	.places-view {
		padding: 8px;
	}

	.places-view__section-title {
		font-size: 16px;
		margin-bottom: 10px;
	}

	.places-view__grid {
		grid-template-columns: repeat(2, 1fr);
		gap: 8px;
	}
}
</style>
