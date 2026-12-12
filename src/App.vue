<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<NcContent app-name="integration_immich">
		<Navigation />
		<NcAppContent>
			<div class="view-content">
				<!-- Sticky toolbar — inside scroll container like NC Photos -->
				<div class="view-toolbar">
					<!-- Normal mode: title + optional select button -->
					<template v-if="!store.isSelectionMode">
						<h2 class="view-toolbar__title">{{ pageTitle }}</h2>
						<NcButton v-if="isPhotoView"
							variant="tertiary"
							class="view-toolbar__select-btn"
							@click="store.enterSelectionMode()">
							<template #icon>
								<CheckboxMultipleOutlineIcon :size="20" />
							</template>
							{{ t('integration_immich', 'Select') }}
						</NcButton>
					</template>

					<!-- Selection mode: count + action buttons -->
					<template v-else>
						<span class="view-toolbar__selection-count">
							{{ t('integration_immich', '{count} selected', { count: store.selectedAssetIds.size }) }}
						</span>
						<div class="view-toolbar__selection-actions">
							<!-- Primary action: always visible -->
							<NcButton variant="primary"
								:title="t('integration_immich', 'Save to Nextcloud')"
								:aria-label="t('integration_immich', 'Save to Nextcloud')"
								:disabled="store.selectedAssetIds.size === 0 || saving"
								@click="saveToNextcloud">
								<template #icon>
									<NcLoadingIcon v-if="saving" :size="20" />
									<ContentSaveIcon v-else :size="20" />
								</template>
								<span class="selection-btn-label">{{ t('integration_immich', 'Save to Nextcloud') }}</span>
							</NcButton>

							<!-- Secondary actions: visible on desktop, collapsed on mobile -->
							<div class="selection-actions-desktop">
								<NcButton variant="secondary"
									:disabled="store.selectedAssetIds.size === 0 || downloading"
									@click="downloadSelected">
									<template #icon>
										<NcLoadingIcon v-if="downloading" :size="20" />
										<DownloadIcon v-else :size="20" />
									</template>
									{{ t('integration_immich', 'Download') }}
								</NcButton>
							</div>

							<!-- Overflow menu: secondary selection actions via NcActions -->
							<NcActions :force-menu="true" :aria-label="t('integration_immich', 'More actions')">
								<NcActionButton
									:disabled="store.selectedAssetIds.size === 0 || downloading"
									@click="downloadSelected">
									<template #icon>
										<NcLoadingIcon v-if="downloading" :size="20" />
										<DownloadIcon v-else :size="20" />
									</template>
									{{ t('integration_immich', 'Download') }}
								</NcActionButton>
								<NcActionButton v-if="isAlbumDetailView && currentAlbumCanEdit"
									type="error"
									:disabled="store.selectedAssetIds.size === 0 || removingFromAlbum"
									@click="removeFromCurrentAlbum">
									<template #icon>
										<FolderRemoveIcon :size="20" />
									</template>
									{{ t('integration_immich', 'Remove from album') }}
								</NcActionButton>
								<NcActionButton v-else-if="!isAlbumDetailView && !isLockedView"
									:disabled="!store.selectedAssetsCanEdit || addingToAlbum"
									@click="showAlbumPicker = true">
									<template #icon>
										<FolderPlusIcon :size="20" />
									</template>
									{{ t('integration_immich', 'Add to album') }}
								</NcActionButton>
								<NcActionButton v-if="!isLockedView"
									:disabled="!store.selectedAssetsCanEdit || togglingFavorite"
									@click="toggleFavoritesSelection">
									<template #icon>
										<HeartIcon v-if="selectedAllFavorited" :size="20" />
										<HeartOutlineIcon v-else :size="20" />
									</template>
									{{ selectedAllFavorited
										? t('integration_immich', 'Remove from favorites')
										: t('integration_immich', 'Add to favorites') }}
								</NcActionButton>
								<NcActionButton v-if="isLockedView"
									:disabled="!store.selectedAssetsCanEdit || movingAssets"
									@click="moveSelected('timeline')">
									<template #icon>
										<LockOpenIcon :size="20" />
									</template>
									{{ t('integration_immich', 'Move out of Locked Folder') }}
								</NcActionButton>
								<NcActionButton v-if="!isLockedView"
									:disabled="!store.selectedAssetsCanEdit || movingAssets"
									@click="moveSelected(isArchiveView ? 'timeline' : 'archive')">
									<template #icon>
										<ArchiveArrowUpIcon v-if="isArchiveView" :size="20" />
										<ArchiveArrowDownIcon v-else :size="20" />
									</template>
									{{ isArchiveView
										? t('integration_immich', 'Unarchive')
										: t('integration_immich', 'Archive') }}
								</NcActionButton>
								<NcActionButton v-if="!isLockedView"
									:disabled="!store.selectedAssetsCanEdit || movingAssets"
									@click="moveSelectedToLockedFolder">
									<template #icon>
										<LockIcon :size="20" />
									</template>
									{{ t('integration_immich', 'Move to Locked Folder') }}
								</NcActionButton>
								<NcActionButton v-if="!isLockedView"
									:disabled="!store.selectedAssetsCanEdit || tagging"
									@click="openTagDialog">
									<template #icon>
										<TagIcon :size="20" />
									</template>
									{{ t('integration_immich', 'Tags…') }}
								</NcActionButton>
								<NcActionButton v-if="!isLockedView"
									:disabled="!store.selectedAssetsCanEdit || stacking || store.selectedAssetIds.size < 2"
									@click="createStackFromSelection">
									<template #icon>
										<LayersIcon :size="20" />
									</template>
									{{ t('integration_immich', 'Create stack') }}
								</NcActionButton>
								<NcActionButton v-if="!isAlbumDetailView"
									type="error"
									:disabled="!store.selectedAssetsCanEdit || deleting"
									@click="deleteSelectedAssets">
									<template #icon>
										<DeleteIcon :size="20" />
									</template>
									{{ t('integration_immich', 'Delete') }}
								</NcActionButton>
							</NcActions>

														<NcButton variant="tertiary" @click="store.clearSelection()">
								{{ t('integration_immich', 'Cancel') }}
							</NcButton>
						</div>
					</template>
				</div>
				<div class="view-page">
					<router-view />
				</div>
			</div>
		</NcAppContent>
	</NcContent>
	<LightboxView />
	<NcDialog v-if="showAlbumPicker"
		:name="t('integration_immich', 'Select album')"
		@closing="showAlbumPicker = false">
		<div class="album-picker">
			<NcLoadingIcon v-if="loadingAlbums" :size="32" class="album-picker__loading" />
			<template v-else>
				<div v-if="albums.length === 0" class="album-picker__empty">
					{{ t('integration_immich', 'No albums available') }}
				</div>
				<NcListItem v-for="album in albums"
					:key="album.id"
					:name="album.albumName"
					compact
					@click="addToAlbum(album.id)" />
			</template>
		</div>
	</NcDialog>

	<NcDialog v-if="showLockConfirm"
		:name="t('integration_immich', 'Move to Locked Folder')"
		@closing="onLockDialogAction(false)">
		<p style="padding: 8px 0">
			{{ t('integration_immich', 'Move {count} file(s) to the Locked Folder? They disappear from the timeline, albums and search, and only show again behind your Immich PIN.', { count: lockConfirmCount }) }}
		</p>
		<template #actions>
			<NcButton variant="tertiary" @click="onLockDialogAction(false)">
				{{ t('integration_immich', 'Cancel') }}
			</NcButton>
			<NcButton variant="primary" @click="onLockDialogAction(true)">
				{{ t('integration_immich', 'Move to Locked Folder') }}
			</NcButton>
		</template>
	</NcDialog>

	<NcDialog v-if="showTagDialog"
		:name="t('integration_immich', 'Tags for selected photos')"
		@closing="showTagDialog = false">
		<div class="tag-picker">
			<p>{{ t('integration_immich', '{count} selected', { count: store.selectedAssetIds.size }) }}</p>
			<div class="tag-picker__mode">
				<NcButton variant="tertiary" :class="{ 'tag-picker__mode--active': tagMode === 'add' }" @click="tagMode = 'add'">{{ t('integration_immich', 'Add tags') }}</NcButton>
				<NcButton variant="tertiary" :class="{ 'tag-picker__mode--active': tagMode === 'remove' }" @click="tagMode = 'remove'">{{ t('integration_immich', 'Remove tags') }}</NcButton>
			</div>
			<NcLoadingIcon v-if="loadingTags" :size="32" />
			<template v-else>
				<div v-if="availableTags.length === 0" class="tag-picker__empty">{{ t('integration_immich', 'No tags yet. Create the first one below.') }}</div>
				<NcListItem v-for="tag in availableTags"
					:key="tag.id"
					:name="tag.value || tag.name || tag.id"
					compact
					@click="applyTag(tag.id)" />
			</template>
			<form class="tag-picker__create" @submit.prevent="createTagAndApply">
				<input v-model="newTagName" class="tag-picker__input" :placeholder="t('integration_immich', 'New tag name')" maxlength="255">
				<NcButton variant="primary" type="submit" :disabled="!newTagName.trim() || creatingTag">{{ t('integration_immich', 'Create and apply') }}</NcButton>
			</form>
		</div>
		<template #actions>
			<NcButton variant="tertiary" @click="showTagDialog = false">{{ t('integration_immich', 'Close') }}</NcButton>
		</template>
	</NcDialog>

	<NcDialog v-if="showDeleteConfirm"
		:name="t('integration_immich', 'Delete files')"
		@closing="onDeleteDialogAction(false)">
		<p style="padding: 8px 0">
			{{ t('integration_immich', 'Are you sure you want to delete {count} file(s)? If trash is enabled in Immich, they will be moved to trash, otherwise they will be permanently deleted.', { count: deleteConfirmCount }) }}
		</p>
		<template #actions>
			<NcButton variant="tertiary" @click="onDeleteDialogAction(false)">
				{{ t('integration_immich', 'Cancel') }}
			</NcButton>
			<NcButton variant="error" @click="onDeleteDialogAction(true)">
				{{ t('integration_immich', 'Delete') }}
			</NcButton>
		</template>
	</NcDialog>
</template>

<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { NcContent, NcAppContent, NcButton, NcLoadingIcon, NcDialog, NcActions, NcActionButton, NcListItem } from '@nextcloud/vue'
import { translate as t } from '@nextcloud/l10n'
import { showSuccess, showError, getFilePickerBuilder, FilePickerClosed } from '@nextcloud/dialogs'
import { useImmichStore } from './store/immich.js'
import { saveAssetsToNextcloud, downloadAssets, addAssetsToAlbum, removeAssetsFromAlbum, getAlbums, updateAsset, deleteAssets, setAssetsVisibility, getSearchTags, createTag, tagAssets, createStack } from './services/api.js'
import Navigation from './components/Navigation.vue'
import LightboxView from './components/LightboxView.vue'
import CheckboxMultipleOutlineIcon from 'vue-material-design-icons/CheckboxMultipleOutline.vue'
import ContentSaveIcon from 'vue-material-design-icons/ContentSave.vue'
import DownloadIcon from 'vue-material-design-icons/Download.vue'
import FolderPlusIcon from 'vue-material-design-icons/FolderPlus.vue'
import FolderRemoveIcon from 'vue-material-design-icons/FolderMinus.vue'
import HeartOutlineIcon from 'vue-material-design-icons/HeartOutline.vue'
import HeartIcon from 'vue-material-design-icons/Heart.vue'
import DeleteIcon from 'vue-material-design-icons/Delete.vue'
import ArchiveArrowDownIcon from 'vue-material-design-icons/ArchiveArrowDownOutline.vue'
import ArchiveArrowUpIcon from 'vue-material-design-icons/ArchiveArrowUpOutline.vue'
import LockIcon from 'vue-material-design-icons/LockOutline.vue'
import LockOpenIcon from 'vue-material-design-icons/LockOpenVariantOutline.vue'
import TagIcon from 'vue-material-design-icons/Tag.vue'
import LayersIcon from 'vue-material-design-icons/LayersOutline.vue'

const store = useImmichStore()
const route = useRoute()
const saving = ref(false)
const downloading = ref(false)
const addingToAlbum = ref(false)
const removingFromAlbum = ref(false)
const togglingFavorite = ref(false)
const deleting = ref(false)
const showDeleteConfirm = ref(false)
const deleteConfirmCount = ref(0)
let pendingDeleteResolve = null
const movingAssets = ref(false)
const showLockConfirm = ref(false)
const lockConfirmCount = ref(0)
let pendingLockResolve = null
const showAlbumPicker = ref(false)
const showTagDialog = ref(false)
const availableTags = ref([])
const loadingTags = ref(false)
const newTagName = ref('')
const creatingTag = ref(false)
const tagging = ref(false)
const stacking = ref(false)
const tagMode = ref('add')
const albums = ref([])
const loadingAlbums = ref(false)

// True when ALL selected assets are already favorited → show "remove" action
const selectedAllFavorited = computed(() => {
	if (store.selectedAssetIds.size === 0) return false
	const map = store.allLoadedAssetsMap
	for (const id of store.selectedAssetIds) {
		const asset = map[id]
		if (!asset || !asset.isFavorite) return false
	}
	return true
})

// True when we are inside an album detail view → album button becomes "remove"
const isAlbumDetailView = computed(() => route.name === 'album-detail')
const isArchiveView = computed(() => route.name === 'archive')
// The Locked Folder's assets go through its unlocked session; they have no albums or favorites.
const isLockedView = computed(() => route.name === 'locked')

// Role of the current user in the currently open album (for album-detail view).
// v2: owner is identified via ownerId / owner.id (never in albumUsers).
// v3: ownerId/owner were removed; the owner is now in albumUsers with role 'owner'.
const currentAlbumMyRole = computed(() => {
	if (!store.currentUserId || !store.currentAlbum
		|| store.currentAlbumDetailId !== route.params.id) return 'viewer'
	// v2: check ownerId / owner.id directly
	if (store.currentAlbum.ownerId === store.currentUserId
		|| store.currentAlbum.owner?.id === store.currentUserId) return 'owner'
	// v3 (and v2 fallback): role is in albumUsers
	const entry = store.currentAlbum.albumUsers?.find(u => u.user?.id === store.currentUserId)
	if (entry !== undefined) return entry.role
	return 'viewer'
})
const currentAlbumCanEdit = computed(() =>
	currentAlbumMyRole.value === 'owner' || currentAlbumMyRole.value === 'editor'
)

const pageTitles = {
	'timeline': t('integration_immich', 'All media'),
	'photos': t('integration_immich', 'Photos'),
	'videos': t('integration_immich', 'Videos'),
	'favorites': t('integration_immich', 'Favorites'),
	'archive': t('integration_immich', 'Archive'),
	'locked': t('integration_immich', 'Locked Folder'),
	'albums': t('integration_immich', 'Albums'),
	'album-detail': t('integration_immich', 'Albums'),
	'people': t('integration_immich', 'People'),
	'person-detail': t('integration_immich', 'People'),
	'partners': t('integration_immich', 'Shared with me'),
	'partner-detail': t('integration_immich', 'Shared with me'),
	'map': t('integration_immich', 'Map'),
	'explore': t('integration_immich', 'Explore'),
	'place-detail': t('integration_immich', 'Explore'),
}

// Views that contain individual selectable assets (photos/videos)
const photoViews = new Set(['timeline', 'photos', 'videos', 'favorites', 'archive', 'locked', 'album-detail', 'person-detail', 'place-detail', 'partner-detail'])

const pageTitle = computed(() => pageTitles[route.name] ?? 'Immich')
const isPhotoView = computed(() => photoViews.has(route.name))

// Also clear selection when switching between partners on the same route.
watch(() => route.fullPath, () => {
	if (store.isSelectionMode) {
		store.clearSelection()
	}
})

// Fetch the current Immich user once on startup so album ownership checks work
onMounted(() => {
	store.fetchCurrentUser()
})

async function saveToNextcloud() {
	const picker = getFilePickerBuilder(t('integration_immich', 'Choose save location in Nextcloud'))
		.setMultiSelect(false)
		.allowDirectories(true)
		.addButton({
			label: t('integration_immich', 'Save here'),
			type: 'primary',
			callback: () => {},
		})
		.build()

	let path
	try {
		path = await picker.pick()
	} catch (e) {
		if (!(e instanceof FilePickerClosed)) {
			showError(t('integration_immich', 'Error opening folder dialog'))
		}
		return
	}

	if (!path) return

	saving.value = true
	try {
		const assetIds = [...store.selectedAssetIds]
		const response = await saveAssetsToNextcloud(assetIds, path, isLockedView.value)
		const { saved, failed } = response.data

		if (failed === 0) {
			showSuccess(t('integration_immich', '{count} file(s) saved to Nextcloud', { count: saved }))
		} else if (saved > 0) {
			showError(t('integration_immich', '{saved} saved, {failed} failed', { saved, failed }))
		} else {
			showError(t('integration_immich', 'Save failed'))
		}
		store.clearSelection()
	} catch (e) {
		const saved = store.lockedSaveAnswer(e)
		if (saved === null) {
			showError(t('integration_immich', 'Error saving: {msg}', { msg: e.message }))
		} else if (saved > 0) {
			showError(t('integration_immich', '{count} file(s) saved, then the Locked Folder locked itself. Enter your PIN and save again to save the rest.', { count: saved }))
		} else {
			showError(t('integration_immich', 'The Locked Folder locked itself. Enter your PIN and save again.'))
		}
	} finally {
		saving.value = false
	}
}

async function downloadSelected() {
	const assetIds = [...store.selectedAssetIds]
	if (assetIds.length === 0) return

	downloading.value = true
	try {
		const response = await downloadAssets(assetIds, isLockedView.value)

		// Derive filename from Content-Disposition or fall back to a default
		const disposition = response.headers?.['content-disposition'] ?? ''
		let fileName = assetIds.length === 1 ? 'immich-download.bin' : `immich-download-${new Date().toISOString().slice(0, 10)}.zip`
		const match = disposition.match(/filename="?([^";\n]+)"?/)
		if (match) {
			fileName = match[1]
		}

		// Trigger browser download
		const url = URL.createObjectURL(response.data)
		const a = document.createElement('a')
		a.href = url
		a.download = fileName
		document.body.appendChild(a)
		a.click()
		document.body.removeChild(a)
		URL.revokeObjectURL(url)

		store.clearSelection()
	} catch (e) {
		showError(t('integration_immich', 'Error downloading: {msg}', { msg: e.message }))
	} finally {
		downloading.value = false
	}
}

watch(showAlbumPicker, async (val) => {
	if (val) {
		loadingAlbums.value = true
		try {
			const response = await getAlbums()
			albums.value = response.data ?? []
		} catch (e) {
			showError(t('integration_immich', 'Could not load albums'))
			showAlbumPicker.value = false
		} finally {
			loadingAlbums.value = false
		}
	}
})

async function addToAlbum(albumId) {
	if (!store.selectedAssetsCanEdit || addingToAlbum.value) return
	addingToAlbum.value = true
	showAlbumPicker.value = false
	try {
		const assetIds = [...store.selectedAssetIds]
		const response = await addAssetsToAlbum(albumId, assetIds)
		const results = response.data ?? []
		const succeeded = results.filter(r => r.success).length
		const failed = results.filter(r => !r.success).length

		if (failed === 0) {
			showSuccess(t('integration_immich', '{count} asset(s) added to album', { count: succeeded }))
		} else if (succeeded > 0) {
			showError(t('integration_immich', '{succeeded} added, {failed} failed', { succeeded, failed }))
		} else {
			showError(t('integration_immich', 'Error adding to album'))
		}
		store.clearSelection()
	} catch (e) {
		showError(t('integration_immich', 'Error adding: {msg}', { msg: e.message }))
	} finally {
		addingToAlbum.value = false
	}
}

async function removeFromCurrentAlbum() {
	if (store.selectedAssetIds.size === 0 || removingFromAlbum.value) return
	const albumId = route.params.id
	if (!albumId) return
	removingFromAlbum.value = true
	try {
		const assetIds = [...store.selectedAssetIds]
		const response = await removeAssetsFromAlbum(albumId, assetIds)
		const results = response.data ?? []
		const succeeded = results.filter(r => r.success !== false).length
		const failed = results.length - succeeded
		if (failed === 0) {
			showSuccess(t('integration_immich', '{count} asset(s) removed from album', { count: succeeded }))
		} else if (succeeded > 0) {
			showError(t('integration_immich', '{succeeded} removed, {failed} failed', { succeeded, failed }))
		} else {
			showError(t('integration_immich', 'Error removing from album'))
		}
		store.clearSelection()
		await store.fetchAlbum(albumId)
	} catch (e) {
		showError(t('integration_immich', 'Error removing: {msg}', { msg: e.message }))
	} finally {
		removingFromAlbum.value = false
	}
}

async function toggleFavoritesSelection() {
	if (!store.selectedAssetsCanEdit || togglingFavorite.value) return
	const removing = selectedAllFavorited.value
	togglingFavorite.value = true
	try {
		const assetIds = [...store.selectedAssetIds]
		await Promise.all(assetIds.map(id => updateAsset(id, { isFavorite: !removing })))
		// Patch isFavorite in all loaded caches immediately so the UI updates
		store.patchAssetFavorite(assetIds, !removing)
		if (removing) {
			showSuccess(
				t('integration_immich', '{count} asset(s) removed from favorites', { count: assetIds.length }),
			)
		} else {
			showSuccess(
				t('integration_immich', '{count} asset(s) added to favorites', { count: assetIds.length }),
			)
		}
		// Invalidate favorites cache and immediately reload if currently on favorites view
		store.invalidateFavoriteCache()
		if (route.name === 'favorites') {
			await store.fetchFavoriteBuckets()
		}
		store.clearSelection()
	} catch (e) {
		showError(t('integration_immich', 'Error updating favorites: {msg}', { msg: e.message }))
	} finally {
		togglingFavorite.value = false
	}
}

// visibility: 'timeline' (unarchive), 'archive' or 'locked'
async function moveSelected(visibility) {
	if (!store.selectedAssetsCanEdit || movingAssets.value) return
	movingAssets.value = true
	const ids = Array.from(store.selectedAssetIds)
	try {
		await setAssetsVisibility(ids, visibility, isLockedView.value)
		const messages = {
			timeline: isLockedView.value
				? t('integration_immich', '{count} file(s) moved out of the Locked Folder', { count: ids.length })
				: t('integration_immich', '{count} file(s) unarchived', { count: ids.length }),
			archive: t('integration_immich', '{count} file(s) archived', { count: ids.length }),
			locked: t('integration_immich', '{count} file(s) moved to the Locked Folder', { count: ids.length }),
		}
		showSuccess(messages[visibility])
		store.clearSelection()
		store.assetsMoved(ids)
	} catch (e) {
		showError(t('integration_immich', 'Error moving files: {msg}', { msg: e.response?.data?.error || e.message }))
	} finally {
		movingAssets.value = false
	}
}

function onLockDialogAction(confirmed) {
	showLockConfirm.value = false
	pendingLockResolve?.(confirmed)
	pendingLockResolve = null
}

async function moveSelectedToLockedFolder() {
	if (!store.selectedAssetsCanEdit || movingAssets.value) return
	lockConfirmCount.value = store.selectedAssetIds.size
	const confirmed = await new Promise((resolve) => {
		pendingLockResolve = resolve
		showLockConfirm.value = true
	})
	if (confirmed) {
		await moveSelected('locked')
	}
}

function onDeleteDialogAction(confirmed) {
	showDeleteConfirm.value = false
	pendingDeleteResolve?.(confirmed)
	pendingDeleteResolve = null
}

async function createStackFromSelection() {
	if (stacking.value || store.selectedAssetIds.size < 2 || !store.selectedAssetsCanEdit) return
	stacking.value = true
	try {
		await createStack([...store.selectedAssetIds])
		showSuccess(t('integration_immich', 'Stack created'))
		store.clearSelection()
	} catch (e) {
		showError(t('integration_immich', 'Error creating stack: {msg}', { msg: e.response?.data?.error || e.message }))
	} finally {
		stacking.value = false
	}
}

async function openTagDialog() {
	if (!store.selectedAssetsCanEdit || tagging.value) return
	showTagDialog.value = true
	if (availableTags.value.length > 0) return
	loadingTags.value = true
	try {
		const response = await getSearchTags()
		availableTags.value = Array.isArray(response.data) ? response.data : []
	} catch (e) {
		showError(t('integration_immich', 'Error loading tags: {msg}', { msg: e.response?.data?.error || e.message }))
	} finally {
		loadingTags.value = false
	}
}

async function applyTag(tagId) {
	if (tagging.value || store.selectedAssetIds.size === 0) return
	tagging.value = true
	try {
		await tagAssets([tagId], [...store.selectedAssetIds], tagMode.value === 'remove')
		showSuccess(tagMode.value === 'remove'
			? t('integration_immich', 'Tags removed')
			: t('integration_immich', 'Tags added'))
		showTagDialog.value = false
		store.clearSelection()
	} catch (e) {
		showError(t('integration_immich', 'Error tagging photos: {msg}', { msg: e.response?.data?.error || e.message }))
	} finally {
		tagging.value = false
	}
}

async function createTagAndApply() {
	const name = newTagName.value.trim()
	if (!name || creatingTag.value || tagging.value) return
	creatingTag.value = true
	try {
		const response = await createTag(name)
		const tag = response.data
		if (tag?.id) availableTags.value = [tag, ...availableTags.value]
		newTagName.value = ''
		if (tag?.id) await applyTag(tag.id)
	} catch (e) {
		showError(t('integration_immich', 'Error creating tag: {msg}', { msg: e.response?.data?.error || e.message }))
	} finally {
		creatingTag.value = false
	}
}

async function deleteSelectedAssets() {
	if (!store.selectedAssetsCanEdit || deleting.value) return

	deleteConfirmCount.value = store.selectedAssetIds.size
	const confirmed = await new Promise((resolve) => {
		pendingDeleteResolve = resolve
		showDeleteConfirm.value = true
	})

	if (!confirmed || !store.selectedAssetsCanEdit) return

	deleting.value = true
	const ids = Array.from(store.selectedAssetIds)
	try {
		await deleteAssets(ids, isLockedView.value)
		showSuccess(t('integration_immich', '{count} file(s) deleted', { count: ids.length }))
		// Remove from all caches
		ids.forEach(id => store.removeAssetFromAllCaches(id))
		store.clearSelection()
	} catch (e) {
		showError(t('integration_immich', 'Error deleting files: {msg}', { msg: e.response?.data?.error || e.message }))
	} finally {
		deleting.value = false
	}
}
</script>

<style scoped>
/* Let NC handle app-content layout natively, only prevent outer scroll */
:deep(.app-content) {
	overflow: hidden;
}

/* Single scroll container — full height, scrolls internally */
.view-content {
	height: 100%;
	overflow-y: auto;
	display: flex;
	flex-direction: column;
}

/* Sticky toolbar — same pattern as NC Photos HeaderNavigation */
.view-toolbar {
	position: sticky;
	top: 0;
	z-index: 20;
	flex-shrink: 0;
	min-height: var(--default-clickable-area, 44px);
	display: flex;
	align-items: center;
	gap: 8px;
	/* left: clear the nav toggle button; block: standard nav padding */
	padding-inline-start: calc(var(--default-clickable-area, 44px) + 2 * var(--app-navigation-padding, 4px));
	padding-inline-end: var(--app-navigation-padding, 4px);
	padding-block: var(--app-navigation-padding, 4px);
	background-color: var(--color-main-background);
	border-bottom: 1px solid var(--color-border);
}

.view-toolbar__title {
	font-size: 20px;
	font-weight: 700;
	margin: 0;
	color: var(--color-main-text);
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
	flex: 1;
}

.view-toolbar__select-btn {
	margin-inline-start: auto;
	flex-shrink: 0;
}

.view-toolbar__selection-count {
	font-size: 16px;
	font-weight: 600;
	color: var(--color-main-text);
	flex: 1;
	white-space: nowrap;
}

.view-toolbar__selection-actions {
	display: flex;
	align-items: center;
	gap: 8px;
	flex-shrink: 0;
}

/* Desktop: show inline secondary actions; mobile: collapse into overflow menu */
.selection-actions-desktop {
	display: flex;
	align-items: center;
	gap: 8px;
}

@media (max-width: 680px) {
	.view-toolbar {
		flex-wrap: wrap;
		row-gap: 4px;
	}

	.view-toolbar__selection-count {
		flex: 1 1 100%;
	}

	.view-toolbar__selection-actions {
		flex: 1 1 100%;
		justify-content: flex-end;
	}

	.selection-actions-desktop {
		display: none;
	}
}

@media (max-width: 480px) {
	.selection-btn-label {
		display: none;
	}
}

/* View container — fills remaining space below toolbar */
.view-page {
	flex: 1;
	min-height: 0;
	overflow: hidden;
	display: flex;
	flex-direction: column;
}

/* Make router-view children fill the view-page */
.view-page > :deep(*) {
	flex: 1;
	min-height: 0;
}

/* Album picker dialog */
.album-picker {
	min-width: 300px;
	min-height: 80px;
	max-height: 400px;
	overflow-y: auto;
	padding: 4px 0;
}

.album-picker__loading {
	display: flex;
	justify-content: center;
	padding: 24px 0;
}

.album-picker__empty {
	padding: 16px;
	text-align: center;
	color: var(--color-text-maxcontrast);
}
.tag-picker { display: flex; flex-direction: column; gap: 10px; min-width: 300px; }
.tag-picker__mode { display: flex; gap: 8px; }
.tag-picker__mode--active { font-weight: 700; text-decoration: underline; }
.tag-picker__empty { color: var(--color-text-maxcontrast); }
.tag-picker__create { display: flex; gap: 8px; margin-top: 8px; }
.tag-picker__input { flex: 1; }
</style>