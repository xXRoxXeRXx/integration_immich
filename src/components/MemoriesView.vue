<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div class="memories-view">
		<NcLoadingIcon v-if="loading" :size="64" class="memories-view__loading" />

		<NcEmptyContent v-else-if="error"
			:name="t('integration_immich', 'Memories could not be loaded')"
			:description="error">
			<template #icon>
				<AlertIcon :size="64" />
			</template>
		</NcEmptyContent>

		<NcEmptyContent v-else-if="store.memories.length === 0"
			:name="t('integration_immich', 'No memories today')"
			:description="t('integration_immich', 'Immich shows photos here that were taken on this day in earlier years.')">
			<template #icon>
				<HistoryIcon :size="64" />
			</template>
		</NcEmptyContent>

		<template v-else>
			<section v-for="memory in store.memories" :key="memory.id" class="memories-view__memory">
				<div class="memories-view__header">
					<h3 class="memories-view__title">{{ memoryTitle(memory) }}</h3>
					<span v-if="memoryTitle(memory) !== memoryDay(memory)" class="memories-view__day">{{ memoryDay(memory) }}</span>
					<NcButton variant="tertiary"
						:aria-label="t('integration_immich', 'Select all photos')"
						:title="t('integration_immich', 'Select all photos')"
						@click="store.toggleAssetsSelection(memory.assets.map(asset => asset.id))">
						<template #icon>
							<CheckboxMultipleOutlineIcon :size="18" />
						</template>
					</NcButton>
				</div>
				<PhotoGrid :assets="memory.assets"
					:selectable="true"
					:layout="store.gridLayout"
					@click="(_, index) => store.openLightbox(memory.assets, index)" />
			</section>
		</template>
	</div>
</template>

<script setup>
import { onMounted, ref, watch } from 'vue'
import { NcButton, NcEmptyContent, NcLoadingIcon } from '@nextcloud/vue'
import { translate as t } from '@nextcloud/l10n'
import { useImmichStore } from '../store/immich.js'
import { memoryDay, memoryTitle } from '../services/memories.js'
import { formatDay } from '../services/searchDates.js'
import PhotoGrid from './PhotoGrid.vue'
import AlertIcon from 'vue-material-design-icons/Alert.vue'
import CheckboxMultipleOutlineIcon from 'vue-material-design-icons/CheckboxMultipleOutline.vue'
import HistoryIcon from 'vue-material-design-icons/History.vue'

const store = useImmichStore()
const loading = ref(true)
const error = ref('')

async function loadMemories() {
	try {
		// The day in the person's own time zone, not the UTC day
		await store.fetchMemories(formatDay(new Date()))
	} catch (e) {
		error.value = e.response?.status === 403
			? t('integration_immich', 'Your Immich API key lacks the permission “memory.read”. Add it to the key in Immich (Account Settings → API Keys).')
			: (e.response?.data?.error || e.message)
	} finally {
		loading.value = false
	}
}

onMounted(loadMemories)
watch(() => store.stacksGeneration, loadMemories)
</script>

<style scoped>
.memories-view {
	height: 100%;
	overflow-y: auto;
	padding: 16px;
	box-sizing: border-box;
}

.memories-view__loading {
	margin-top: 64px;
}

.memories-view__memory {
	margin-bottom: 32px;
}

.memories-view__header {
	display: flex;
	align-items: center;
	gap: 8px;
	margin-bottom: 4px;
}

.memories-view__title {
	margin: 0;
	font-size: 18px;
	font-weight: bold;
}

.memories-view__day {
	color: var(--color-text-maxcontrast);
}

@media (max-width: 480px) {
	.memories-view {
		padding: 8px;
	}
}
</style>
