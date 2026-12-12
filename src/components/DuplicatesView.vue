<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div class="duplicates-view">
		<div class="duplicates-view__bar">
			<h2 class="duplicates-view__title"><ContentCopyIcon :size="22" />{{ t('integration_immich', 'Duplicates') }}</h2>
		</div>
		<NcLoadingIcon v-if="loading && groups.length === 0" :size="64" class="duplicates-view__loading" />
		<NcEmptyContent v-else-if="error" :name="t('integration_immich', 'Error')" :description="error">
			<template #icon><AlertIcon :size="64" /></template>
		</NcEmptyContent>
		<NcEmptyContent v-else-if="groups.length === 0" :name="t('integration_immich', 'No duplicates found')" :description="t('integration_immich', 'Immich did not report any duplicate groups.')">
			<template #icon><ContentCopyIcon :size="64" /></template>
		</NcEmptyContent>
		<div v-else class="duplicates-view__list">
			<section v-for="group in groups" :key="group.duplicateId" class="duplicates-view__card">
				<div class="duplicates-view__header">
					<strong class="duplicates-view__group-title"><ContentCopyIcon :size="18" />{{ n('integration_immich', '{count} similar photos', '{count} similar photos', group.assets?.length || 0, { count: group.assets?.length || 0 }) }}</strong>
					<div class="duplicates-view__header-actions">
						<NcButton variant="tertiary" :disabled="busyId === group.duplicateId" @click="useSuggested(group)"><template #icon><CheckAllIcon :size="18" /></template>{{ t('integration_immich', 'Use recommendation') }}</NcButton>
						<NcButton variant="tertiary" :disabled="busyId === group.duplicateId" @click="dismissGroup(group.duplicateId)"><template #icon><EyeOffIcon :size="18" /></template>{{ t('integration_immich', 'Dismiss') }}</NcButton>
						<NcButton variant="primary" :disabled="busyId === group.duplicateId || !canResolve(group)" @click="resolveGroup(group)"><template #icon><CheckIcon :size="18" /></template>{{ t('integration_immich', 'Resolve duplicates') }}</NcButton>
					</div>
				</div>
				<p class="duplicates-view__hint">{{ t('integration_immich', 'Checked photos are kept. All others in this group will be moved to trash when you resolve.') }}</p>
				<div class="duplicates-view__grid">
					<label v-for="asset in group.assets" :key="asset.id" class="duplicates-view__item" :class="{ 'duplicates-view__item--suggested': group.suggestedKeepAssetIds?.includes(asset.id) }">
						<img :src="getThumbnailUrl(asset.id)" :alt="asset.originalFileName || ''" loading="lazy">
						<span class="duplicates-view__meta">
							<input type="checkbox" :checked="selectedKeep[group.duplicateId]?.includes(asset.id)" @change="toggleKeep(group.duplicateId, asset.id, $event.target.checked)">
							<span>{{ asset.originalFileName || asset.id }}</span>
						</span>
						<span v-if="group.suggestedKeepAssetIds?.includes(asset.id)" class="duplicates-view__badge"><StarIcon :size="14" />{{ t('integration_immich', 'Recommended') }}</span>
					</label>
				</div>
			</section>
		</div>
	</div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { NcButton, NcEmptyContent, NcLoadingIcon } from '@nextcloud/vue'
import { translate as t, translatePlural as n } from '@nextcloud/l10n'
import { showSuccess, showError } from '@nextcloud/dialogs'
import { getDuplicates, resolveDuplicates, dismissDuplicate, getThumbnailUrl } from '../services/api.js'
import AlertIcon from 'vue-material-design-icons/Alert.vue'
import ContentCopyIcon from 'vue-material-design-icons/ContentCopy.vue'
import CheckAllIcon from 'vue-material-design-icons/CheckAll.vue'
import CheckIcon from 'vue-material-design-icons/Check.vue'
import EyeOffIcon from 'vue-material-design-icons/EyeOffOutline.vue'
import StarIcon from 'vue-material-design-icons/Star.vue'

const loading = ref(true)
const error = ref('')
const groups = ref([])
const selectedKeep = ref({})
const busyId = ref('')

function canResolve(group) {
	const keep = selectedKeep.value[group.duplicateId] || []
	return keep.length > 0 && keep.length < (group.assets?.length || 0)
}

function toggleKeep(groupId, assetId, checked) {
	const current = new Set(selectedKeep.value[groupId] || [])
	if (checked) {
		current.add(assetId)
	} else {
		current.delete(assetId)
	}
	selectedKeep.value = { ...selectedKeep.value, [groupId]: [...current] }
}

function useSuggested(group) {
	selectedKeep.value = { ...selectedKeep.value, [group.duplicateId]: [...(group.suggestedKeepAssetIds || [])] }
}

async function loadGroups() {
	const response = await getDuplicates()
	const data = Array.isArray(response.data) ? response.data : []
	groups.value = data
	const keep = {}
	for (const group of data) {
		keep[group.duplicateId] = [...(group.suggestedKeepAssetIds || [])]
	}
	selectedKeep.value = keep
}

async function resolveGroup(group) {
	if (busyId.value || !canResolve(group)) return
	busyId.value = group.duplicateId
	const keep = [...(selectedKeep.value[group.duplicateId] || [])]
	const trash = (group.assets || []).map(asset => asset.id).filter(id => !keep.includes(id))
	try {
		await resolveDuplicates([{ duplicateId: group.duplicateId, keepAssetIds: keep, trashAssetIds: trash }])
		groups.value = groups.value.filter(item => item.duplicateId !== group.duplicateId)
		showSuccess(t('integration_immich', 'Duplicates resolved'))
	} catch (e) {
		showError(t('integration_immich', 'Error resolving duplicates: {msg}', { msg: e.response?.data?.error || e.message }))
	} finally {
		busyId.value = ''
	}
}

async function dismissGroup(groupId) {
	if (busyId.value) return
	busyId.value = groupId
	try {
		await dismissDuplicate(groupId)
		groups.value = groups.value.filter(item => item.duplicateId !== groupId)
		showSuccess(t('integration_immich', 'Duplicate group dismissed'))
	} catch (e) {
		showError(t('integration_immich', 'Error dismissing duplicates: {msg}', { msg: e.response?.data?.error || e.message }))
	} finally {
		busyId.value = ''
	}
}

onMounted(async () => {
	try {
		await loadGroups()
	} catch (e) {
		error.value = e.response?.data?.error || e.message
	} finally {
		loading.value = false
	}
})
</script>

<style scoped>
.duplicates-view { height: 100%; overflow-y: auto; padding: 24px 16px 16px; box-sizing: border-box; }
.duplicates-view__loading { display: block; margin: 48px auto; }
.duplicates-view__list { max-width: 1100px; margin: 0 auto; display: flex; flex-direction: column; gap: 24px; }
.duplicates-view__card { border: 1px solid var(--color-border); border-radius: var(--border-radius-large); padding: 14px; }
.duplicates-view__header { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
.duplicates-view__header-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.duplicates-view__hint { color: var(--color-text-maxcontrast); margin: 8px 0 12px; }
.duplicates-view__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 10px; }
.duplicates-view__item { position: relative; display: flex; flex-direction: column; gap: 6px; cursor: pointer; }
.duplicates-view__item img { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 8px; display: block; background: var(--color-background-dark); }
.duplicates-view__item--suggested img { outline: 3px solid var(--color-primary-element); }
.duplicates-view__meta { display: flex; gap: 6px; align-items: center; min-width: 0; }
.duplicates-view__meta span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.duplicates-view__badge { position: absolute; top: 6px; left: 6px; background: var(--color-primary-element); color: var(--color-primary-text); border-radius: 999px; padding: 2px 8px; font-size: 12px; }
.duplicates-view__bar { max-width: 1100px; margin: 0 auto 16px; }
.duplicates-view__title { display: flex; align-items: center; gap: 8px; margin: 0; font-size: 18px; }
.duplicates-view__group-title { display: inline-flex; align-items: center; gap: 6px; }
.duplicates-view__badge { display: inline-flex; align-items: center; gap: 4px; }
</style>
