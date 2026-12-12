<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div class="stacks-view">
		<NcLoadingIcon v-if="loading && stacks.length === 0" :size="64" class="stacks-view__loading" />
		<NcEmptyContent v-else-if="error" :name="t('integration_immich', 'Error')" :description="error">
			<template #icon><AlertIcon :size="64" /></template>
		</NcEmptyContent>
		<NcEmptyContent v-else-if="stacks.length === 0" :name="t('integration_immich', 'No stacks')" :description="t('integration_immich', 'Select at least two photos and create a stack from the selection actions.')">
			<template #icon><LayersIcon :size="64" /></template>
		</NcEmptyContent>
		<div v-else class="stacks-view__list">
			<section v-for="stack in stacks" :key="stack.id" class="stacks-view__card">
				<div class="stacks-view__header">
					<strong>{{ n('integration_immich', '{count} photo', '{count} photos', stack.assets?.length || 0, { count: stack.assets?.length || 0 }) }}</strong>
					<NcButton variant="tertiary" :disabled="removingId === stack.id" @click="removeStackAction(stack.id)">{{ t('integration_immich', 'Remove stack') }}</NcButton>
				</div>
				<div class="stacks-view__grid">
					<button v-for="asset in stack.assets" :key="asset.id" type="button" class="stacks-view__item" :class="{ 'stacks-view__item--primary': asset.id === stack.primaryAssetId }" :title="asset.id === stack.primaryAssetId ? t('integration_immich', 'Primary photo') : t('integration_immich', 'Make primary')" :disabled="settingPrimaryId === asset.id" @click="makePrimary(stack, asset.id)">
						<img :src="getThumbnailUrl(asset.id)" :alt="asset.originalFileName || ''" loading="lazy">
						<span v-if="asset.id === stack.primaryAssetId" class="stacks-view__badge">{{ t('integration_immich', 'Primary') }}</span>
					</button>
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
import { getStacks, removeStack, setStackPrimary, getThumbnailUrl } from '../services/api.js'
import AlertIcon from 'vue-material-design-icons/Alert.vue'
import LayersIcon from 'vue-material-design-icons/LayersOutline.vue'

const loading = ref(true)
const error = ref('')
const stacks = ref([])
const removingId = ref('')
const settingPrimaryId = ref('')

async function loadStacks() {
	const response = await getStacks()
	stacks.value = Array.isArray(response.data) ? response.data : []
}

async function removeStackAction(id) {
	if (removingId.value) return
	removingId.value = id
	try {
		await removeStack(id)
		stacks.value = stacks.value.filter(stack => stack.id !== id)
		showSuccess(t('integration_immich', 'Stack removed'))
	} catch (e) {
		showError(t('integration_immich', 'Error removing stack: {msg}', { msg: e.response?.data?.error || e.message }))
	} finally {
		removingId.value = ''
	}
}

async function makePrimary(stack, assetId) {
	if (settingPrimaryId.value || assetId === stack.primaryAssetId) return
	settingPrimaryId.value = assetId
	try {
		await setStackPrimary(stack.id, assetId)
		stack.primaryAssetId = assetId
		showSuccess(t('integration_immich', 'Primary photo updated'))
	} catch (e) {
		showError(t('integration_immich', 'Error updating stack: {msg}', { msg: e.response?.data?.error || e.message }))
	} finally {
		settingPrimaryId.value = ''
	}
}

onMounted(async () => {
	try {
		await loadStacks()
	} catch (e) {
		error.value = e.response?.data?.error || e.message
	} finally {
		loading.value = false
	}
})
</script>

<style scoped>
.stacks-view { height: 100%; overflow-y: auto; padding: 24px 16px 16px; box-sizing: border-box; }
.stacks-view__loading { display: block; margin: 48px auto; }
.stacks-view__list { max-width: 1100px; margin: 0 auto; display: flex; flex-direction: column; gap: 24px; }
.stacks-view__card { border: 1px solid var(--color-border); border-radius: var(--border-radius-large); padding: 16px; background: var(--color-main-background); }
.stacks-view__header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; gap: 12px; }
.stacks-view__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 8px; }
.stacks-view__item { position: relative; padding: 0; border: 0; background: none; cursor: pointer; }
.stacks-view__item img { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 8px; display: block; background: var(--color-background-dark); }
.stacks-view__item--primary img { outline: 3px solid var(--color-primary-element); }
.stacks-view__badge { position: absolute; left: 6px; bottom: 6px; background: var(--color-primary-element); color: var(--color-primary-text); border-radius: 999px; padding: 2px 8px; font-size: 12px; }
</style>
