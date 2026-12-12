<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div class="libraries-view">
		<div class="libraries-view__bar">
			<h2 class="libraries-view__title"><BookshelfIcon :size="22" />{{ t('integration_immich', 'External libraries') }}</h2>
			<NcButton variant="primary" @click="showCreate = true"><template #icon><PlusIcon :size="18" /></template>{{ t('integration_immich', 'New library') }}</NcButton>
		</div>
		<NcLoadingIcon v-if="loading && libraries.length === 0" :size="64" class="libraries-view__loading" />
		<NcEmptyContent v-else-if="error" :name="t('integration_immich', 'Error')" :description="error">
			<template #icon><AlertIcon :size="64" /></template>
		</NcEmptyContent>
		<NcEmptyContent v-else-if="libraries.length === 0" :name="t('integration_immich', 'No external libraries')" :description="t('integration_immich', 'External libraries are folder on the Immich server that Immich scans automatically.')">
			<template #icon><FolderOutlineIcon :size="64" /></template>
		</NcEmptyContent>
		<div v-else class="libraries-view__list">
			<section v-for="library in libraries" :key="library.id" class="libraries-view__card">
				<div class="libraries-view__header">
					<div class="libraries-view__heading">
						<FolderMultipleImageIcon :size="28" class="libraries-view__card-icon" />
						<div>
						<strong>{{ library.name || t('integration_immich', 'Untitled library') }}</strong>
						<div class="libraries-view__meta">{{ n('integration_immich', '{count} photo', '{count} photos', library.assetCount || 0, { count: library.assetCount || 0 }) }}</div>
						</div>
					</div>
					<div class="libraries-view__actions">
						<NcButton variant="secondary" :disabled="scanningId === library.id" @click="scanLibraryAction(library.id)"><template #icon><PlayIcon :size="18" /></template>{{ t('integration_immich', 'Scan now') }}</NcButton>
						<NcButton variant="tertiary" :disabled="removingId === library.id" @click="removeLibraryAction(library.id)"><template #icon><DeleteIcon :size="18" /></template>{{ t('integration_immich', 'Delete') }}</NcButton>
					</div>
				</div>
				<div v-if="library.importPaths?.length" class="libraries-view__paths">
					<div v-for="path in library.importPaths" :key="path">{{ path }}</div>
				</div>
				<div v-if="library.exclusionPatterns?.length" class="libraries-view__paths libraries-view__paths--muted">
					<div v-for="pattern in library.exclusionPatterns" :key="pattern">!{{ pattern }}</div>
				</div>
			</section>
		</div>

		<NcDialog v-if="showCreate" :name="t('integration_immich', 'New external library')" @closing="showCreate = false">
			<form class="libraries-view__form" @submit.prevent="createLibraryAction">
				<label>
					<span>{{ t('integration_immich', 'Name') }}</span>
					<input v-model="form.name" type="text">
				</label>
				<label>
					<span>{{ t('integration_immich', 'Owner') }}</span>
					<select v-model="form.ownerId" required>
						<option value="" disabled>{{ t('integration_immich', 'Choose a person') }}</option>
						<option v-for="user in users" :key="user.id" :value="user.id">{{ user.name || user.email }}</option>
					</select>
				</label>
				<label>
					<span>{{ t('integration_immich', 'Import paths (one per line)') }}</span>
					<textarea v-model="form.importPaths" rows="3" :placeholder="t('integration_immich', '/photos/family')"></textarea>
				</label>
				<label>
					<span>{{ t('integration_immich', 'Exclusion patterns (one per line)') }}</span>
					<textarea v-model="form.exclusionPatterns" rows="2"></textarea>
				</label>
				<NcButton variant="primary" type="submit" :disabled="!form.ownerId || creating">{{ t('integration_immich', 'Create library') }}</NcButton>
			</form>
			<template #actions>
				<NcButton variant="tertiary" @click="showCreate = false">{{ t('integration_immich', 'Cancel') }}</NcButton>
			</template>
		</NcDialog>
	</div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { NcButton, NcDialog, NcEmptyContent, NcLoadingIcon } from '@nextcloud/vue'
import { translate as t, translatePlural as n } from '@nextcloud/l10n'
import { showSuccess, showError } from '@nextcloud/dialogs'
import { getLibraries, createLibrary, scanLibrary, deleteLibrary, getUsers } from '../services/api.js'
import { useImmichStore } from '../store/immich.js'
import AlertIcon from 'vue-material-design-icons/Alert.vue'
import FolderOutlineIcon from 'vue-material-design-icons/FolderOutline.vue'
import BookshelfIcon from 'vue-material-design-icons/Bookshelf.vue'
import FolderMultipleImageIcon from 'vue-material-design-icons/FolderMultipleImage.vue'
import PlusIcon from 'vue-material-design-icons/Plus.vue'
import PlayIcon from 'vue-material-design-icons/Play.vue'
import DeleteIcon from 'vue-material-design-icons/Delete.vue'

const store = useImmichStore()
const loading = ref(true)
const error = ref('')
const libraries = ref([])
const users = ref([])
const showCreate = ref(false)
const creating = ref(false)
const scanningId = ref('')
const removingId = ref('')
const form = ref({ name: '', ownerId: '', importPaths: '', exclusionPatterns: '' })

function lines(value) {
	return value.split('\n').map(line => line.trim()).filter(Boolean).slice(0, 128)
}

async function loadLibraries() {
	const [librariesRes, usersRes] = await Promise.all([getLibraries(), getUsers()])
	libraries.value = Array.isArray(librariesRes.data) ? librariesRes.data : []
	users.value = Array.isArray(usersRes.data) ? usersRes.data : []
	if (!form.value.ownerId) {
		form.value.ownerId = store.currentUserId || users.value[0]?.id || ''
	}
}

async function scanLibraryAction(id) {
	if (scanningId.value) return
	scanningId.value = id
	try {
		await scanLibrary(id)
		showSuccess(t('integration_immich', 'Library scan started'))
	} catch (e) {
		showError(t('integration_immich', 'Error scanning library: {msg}', { msg: e.response?.data?.error || e.message }))
	} finally {
		scanningId.value = ''
	}
}

async function removeLibraryAction(id) {
	if (removingId.value) return
	removingId.value = id
	try {
		await deleteLibrary(id)
		libraries.value = libraries.value.filter(library => library.id !== id)
		showSuccess(t('integration_immich', 'Library deleted'))
	} catch (e) {
		showError(t('integration_immich', 'Error deleting library: {msg}', { msg: e.response?.data?.error || e.message }))
	} finally {
		removingId.value = ''
	}
}

async function createLibraryAction() {
	if (creating.value || !form.value.ownerId) return
	creating.value = true
	try {
		await createLibrary({
			ownerId: form.value.ownerId,
			name: form.value.name.trim() || null,
			importPaths: lines(form.value.importPaths),
			exclusionPatterns: lines(form.value.exclusionPatterns),
		})
		showSuccess(t('integration_immich', 'Library created'))
		showCreate.value = false
		form.value = { name: '', ownerId: store.currentUserId || '', importPaths: '', exclusionPatterns: '' }
		await loadLibraries()
	} catch (e) {
		showError(t('integration_immich', 'Error creating library: {msg}', { msg: e.response?.data?.error || e.message }))
	} finally {
		creating.value = false
	}
}

onMounted(async () => {
	try {
		await loadLibraries()
	} catch (e) {
		error.value = e.response?.data?.error || e.message
	} finally {
		loading.value = false
	}
})
</script>

<style scoped>
.libraries-view { height: 100%; overflow-y: auto; padding: 24px 16px 16px; box-sizing: border-box; }
.libraries-view__bar { max-width: 1100px; margin: 0 auto 16px; display: flex; justify-content: space-between; align-items: center; gap: 12px; }
.libraries-view__bar h2 { margin: 0; font-size: 18px; }
.libraries-view__loading { display: block; margin: 48px auto; }
.libraries-view__list { max-width: 1100px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
.libraries-view__card { border: 1px solid var(--color-border); border-radius: var(--border-radius-large); padding: 16px; background: var(--color-main-background); }
.libraries-view__header { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; flex-wrap: wrap; }
.libraries-view__meta, .libraries-view__paths--muted { color: var(--color-text-maxcontrast); }
.libraries-view__actions { display: flex; gap: 8px; }
.libraries-view__paths { margin-top: 8px; font-family: monospace; word-break: break-all; }
.libraries-view__form { display: flex; flex-direction: column; gap: 12px; min-width: 320px; }
.libraries-view__form label { display: flex; flex-direction: column; gap: 4px; }
.libraries-view__form input, .libraries-view__form select, .libraries-view__form textarea { width: 100%; box-sizing: border-box; }
.libraries-view__title { display: flex; align-items: center; gap: 8px; }
.libraries-view__heading { display: flex; align-items: center; gap: 10px; min-width: 0; }
.libraries-view__card-icon { flex: 0 0 auto; color: var(--color-text-maxcontrast); }
</style>
