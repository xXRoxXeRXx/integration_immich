<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div class="trash-view">
		<div class="trash-view__bar">
			<span>{{ n('integration_immich', '{count} item in trash', '{count} items in trash', totalCount, { count: totalCount }) }}</span>
			<NcButton variant="primary" :disabled="totalCount === 0 || restoringAll" @click="restoreAll">
				{{ t('integration_immich', 'Restore all') }}
			</NcButton>
		</div>
		<NcLoadingIcon v-if="loading && buckets.length === 0" :size="64" class="trash-view__loading" />
		<NcEmptyContent v-else-if="error" :name="t('integration_immich', 'Error')" :description="error">
			<template #icon><AlertIcon :size="64" /></template>
		</NcEmptyContent>
		<NcEmptyContent v-else-if="buckets.length === 0" :name="t('integration_immich', 'Trash is empty')" :description="t('integration_immich', 'Deleted photos will appear here and can be restored.')">
			<template #icon><DeleteIcon :size="64" /></template>
		</NcEmptyContent>
		<template v-else>
			<section v-for="bucket in buckets" :key="bucket.timeBucket" class="trash-view__bucket">
				<h2 class="trash-view__date">{{ formatBucketDate(bucket.timeBucket) }}</h2>
				<div v-if="assetsFor(bucket.timeBucket).length === 0" class="trash-view__loading-row">
					<NcButton variant="tertiary" :disabled="loadingBuckets.has(bucket.timeBucket)" @click="loadBucket(bucket.timeBucket)">{{ t('integration_immich', 'Load photos') }}</NcButton>
				</div>
				<div v-else class="trash-view__grid">
					<div v-for="asset in assetsFor(bucket.timeBucket)" :key="asset.id" class="trash-view__item">
						<img :src="getThumbnailUrl(asset.id)" :alt="asset.originalFileName || ''" loading="lazy" class="trash-view__img">
						<div class="trash-view__actions">
							<NcButton variant="secondary" :disabled="restoringId === asset.id" @click="restoreOne(asset.id)">{{ t('integration_immich', 'Restore') }}</NcButton>
						</div>
					</div>
				</div>
			</section>
		</template>
	</div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { NcButton, NcEmptyContent, NcLoadingIcon } from '@nextcloud/vue'
import { translate as t, translatePlural as n } from '@nextcloud/l10n'
import { showSuccess, showError } from '@nextcloud/dialogs'
import { getTimeline, getThumbnailUrl, restoreTrash } from '../services/api.js'
import AlertIcon from 'vue-material-design-icons/Alert.vue'
import DeleteIcon from 'vue-material-design-icons/Delete.vue'

const loading = ref(true)
const error = ref('')
const restoringAll = ref(false)
const restoringId = ref('')
const buckets = ref([])
const bucketAssets = ref({})
const loadingBuckets = ref(new Set())

const totalCount = computed(() => buckets.value.reduce((sum, b) => sum + (b.count || 0), 0))

function assetsFor(timeBucket) {
	return bucketAssets.value[timeBucket] || []
}

function formatBucketDate(timeBucket) {
	const d = new Date(timeBucket)
	return Number.isNaN(d.getTime()) ? String(timeBucket) : d.toLocaleDateString(undefined, { year: 'numeric', month: 'long' })
}

async function loadBucket(timeBucket) {
	if (bucketAssets.value[timeBucket] || loadingBuckets.value.has(timeBucket)) return
	loadingBuckets.value = new Set([...loadingBuckets.value, timeBucket])
	try {
		const response = await getTimeline({ isTrashed: 'true', timeBucket })
		bucketAssets.value = { ...bucketAssets.value, [timeBucket]: Array.isArray(response.data) ? response.data : [] }
	} catch (e) {
		showError(t('integration_immich', 'Error loading trashed photos: {msg}', { msg: e.message }))
	} finally {
		const next = new Set(loadingBuckets.value)
		next.delete(timeBucket)
		loadingBuckets.value = next
	}
}

async function restoreOne(id) {
	if (restoringId.value) return
	restoringId.value = id
	try {
		await restoreTrash([id])
		showSuccess(t('integration_immich', 'Photo restored'))
		await reload()
	} catch (e) {
		showError(t('integration_immich', 'Error restoring: {msg}', { msg: e.response?.data?.error || e.message }))
	} finally {
		restoringId.value = ''
	}
}

async function restoreAll() {
	if (restoringAll.value || totalCount.value === 0) return
	restoringAll.value = true
	try {
		await restoreTrash(null)
		showSuccess(t('integration_immich', 'Trash restored'))
		await reload()
	} catch (e) {
		showError(t('integration_immich', 'Error restoring trash: {msg}', { msg: e.response?.data?.error || e.message }))
	} finally {
		restoringAll.value = false
	}
}

async function reload() {
	const response = await getTimeline({ isTrashed: 'true' })
	buckets.value = Array.isArray(response.data) ? response.data : []
	bucketAssets.value = {}
}

onMounted(async () => {
	try {
		await reload()
		for (const bucket of buckets.value.slice(0, 3)) {
			await loadBucket(bucket.timeBucket)
		}
	} catch (e) {
		error.value = e.response?.data?.error || e.message
	} finally {
		loading.value = false
	}
})
</script>

<style scoped>
.trash-view { height: 100%; overflow-y: auto; padding: 24px 16px 16px; box-sizing: border-box; }
.trash-view__bar { display: flex; justify-content: space-between; align-items: center; max-width: 1100px; margin: 0 auto 16px; gap: 12px; }
.trash-view__loading { display: block; margin: 48px auto; }
.trash-view__bucket { max-width: 1100px; margin: 0 auto 24px; }
.trash-view__date { font-size: 16px; margin: 0 0 8px; }
.trash-view__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
.trash-view__item { display: flex; flex-direction: column; gap: 6px; }
.trash-view__img { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 8px; display: block; background: var(--color-background-dark); }
.trash-view__actions { display: flex; }
</style>
