<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div class="memories-view">
		<NcLoadingIcon v-if="loading" :size="64" class="memories-view__loading" />
		<NcEmptyContent v-else-if="error" :name="t('integration_immich', 'Error')" :description="error">
			<template #icon><AlertIcon :size="64" /></template>
		</NcEmptyContent>
		<NcEmptyContent v-else-if="memories.length === 0" :name="t('integration_immich', 'No memories')" :description="t('integration_immich', 'No memories were found for today. Immich builds “On this day” memories automatically from your older photos.')">
			<template #icon><HistoryIcon :size="64" /></template>
		</NcEmptyContent>
		<template v-else>
			<section v-for="memory in memories" :key="memory.id" class="memories-view__memory">
				<h2 class="memories-view__title">{{ memoryTitle(memory) }}</h2>
				<p v-if="memory.data?.personName" class="memories-view__sub">
					{{ t('integration_immich', 'With {name}', { name: memory.data.personName }) }}
				</p>
				<div class="memories-view__grid">
					<button v-for="(asset, i) in memory.assets || []" :key="asset.id" type="button" class="memories-view__thumb" @click="openMemory(memory, i)">
						<img :src="getThumbnailUrl(asset.id)" :alt="asset.originalFileName || ''" loading="lazy">
					</button>
				</div>
			</section>
		</template>
	</div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { NcEmptyContent, NcLoadingIcon } from '@nextcloud/vue'
import { translate as t } from '@nextcloud/l10n'
import { getMemories, getThumbnailUrl } from '../services/api.js'
import { useImmichStore } from '../store/immich.js'
import AlertIcon from 'vue-material-design-icons/Alert.vue'
import HistoryIcon from 'vue-material-design-icons/History.vue'

const store = useImmichStore()
const loading = ref(true)
const error = ref('')
const memories = ref([])

function memoryTitle(memory) {
	const year = memory.data?.year
	if (memory.type === 'birthday' && year) {
		return t('integration_immich', '{count} years ago today', { count: year })
	}
	if (year) {
		return t('integration_immich', '{count} years ago', { count: year })
	}
	return t('integration_immich', 'On this day')
}

function openMemory(memory, index) {
	const assets = memory.assets || []
	if (assets.length === 0) return
	store.openLightbox(assets, index)
}

onMounted(async () => {
	try {
		const response = await getMemories({ for: new Date().toISOString().slice(0, 10) })
		memories.value = Array.isArray(response.data) ? response.data : []
	} catch (e) {
		error.value = e.response?.data?.error || e.message || t('integration_immich', 'Memories could not be loaded.')
	} finally {
		loading.value = false
	}
})
</script>

<style scoped>
.memories-view { height: 100%; overflow-y: auto; padding: 24px 16px 16px; box-sizing: border-box; }
.memories-view__loading { display: block; margin: 48px auto; }
.memories-view__memory { margin: 0 auto 32px; max-width: 1100px; }
.memories-view__title { font-size: 20px; margin: 0 0 4px; }
.memories-view__sub { margin: 0 0 12px; color: var(--color-text-maxcontrast); }
.memories-view__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 8px; }
.memories-view__thumb { padding: 0; border: 0; background: none; cursor: pointer; border-radius: 8px; overflow: hidden; aspect-ratio: 1; }
.memories-view__thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
</style>
