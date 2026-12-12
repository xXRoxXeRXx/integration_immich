<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div class="albums-view">
		<NcEmptyContent v-if="store.error"
			:name="t('integration_immich', 'Error')"
			:description="store.error">
			<template #icon>
				<AlertIcon :size="64" />
			</template>
		</NcEmptyContent>

		<NcLoadingIcon v-else-if="store.loading && store.albums.length === 0"
			:size="64"
			class="albums-view__loading" />

		<template v-else>
			<!-- Toolbar with create button -->
			<div class="albums-view__toolbar">
				<NcButton variant="primary" @click="showCreateDialog = true">
					<template #icon>
						<PlusIcon :size="20" />
					</template>
					{{ t('integration_immich', 'Create album') }}
				</NcButton>
			</div>

			<NcEmptyContent v-if="store.albums.length === 0"
				:name="t('integration_immich', 'No albums')"
				:description="t('integration_immich', 'Your Immich library does not contain any albums yet.')">
				<template #icon>
					<FolderIcon :size="64" />
				</template>
			</NcEmptyContent>

			<div v-else class="albums-view__grid">
				<div v-for="album in store.albums"
					:key="album.id"
					class="albums-view__item"
					@click="openAlbum(album.id)">
					<div class="albums-view__cover">
						<img v-if="album.albumThumbnailAssetId"
							:src="getAlbumThumbnailUrl(album.id)"
							:alt="album.albumName"
							loading="lazy"
							class="albums-view__cover-image">
						<div v-else class="albums-view__cover-placeholder">
							<FolderIcon :size="48" />
						</div>
					</div>
					<div class="albums-view__info">
						<h3 class="albums-view__name" :title="album.albumName">
							{{ album.albumName }}
						</h3>
						<p v-if="albumDescription(album)" class="albums-view__description" :title="albumDescription(album)">
							{{ albumDescription(album) }}
						</p>
						<div class="albums-view__meta">
							<span class="albums-view__count">
								{{ n('integration_immich', '{count} photo', '{count} photos', album.assetCount || 0, { count: album.assetCount || 0 }) }}
							</span>
							<span v-if="myRoleIn(album)" class="albums-view__count">
								{{ t('integration_immich', 'Shared ({role})', { role: roleLabels[myRoleIn(album)] ?? myRoleIn(album) }) }}
							</span>
						</div>
					</div>
					<button v-if="isOwnedByMe(album)"
						class="albums-view__delete-btn"
						:title="t('integration_immich', 'Delete album')"
						@click.stop="confirmDelete(album)">
						<TrashIcon :size="18" />
					</button>
				</div>
			</div>
		</template>

		<!-- Create Album Dialog -->
		<NcDialog v-if="showCreateDialog"
			:name="t('integration_immich', 'Create album')"
			@closing="showCreateDialog = false; newAlbumName = ''">
			<div class="albums-view__dialog-body">
				<NcTextField :label="t('integration_immich', 'Album name')"
					v-model="newAlbumName"
					:placeholder="t('integration_immich', 'My album')"
					@keyup.enter="createAlbum" />
			</div>
			<template #actions>
				<NcButton variant="tertiary" @click="showCreateDialog = false">
					{{ t('integration_immich', 'Cancel') }}
				</NcButton>
				<NcButton variant="secondary"
					:disabled="!newAlbumName.trim() || creating"
					@click="openAssetPicker">
					<template #icon>
						<ImagePlusIcon :size="20" />
					</template>
					{{ t('integration_immich', 'Select photos') }}
				</NcButton>
				<NcButton variant="primary"
					:disabled="!newAlbumName.trim() || creating"
					@click="createAlbum()">
					<template #icon>
						<NcLoadingIcon v-if="creating" :size="20" />
						<PlusIcon v-else :size="20" />
					</template>
					{{ t('integration_immich', 'Create') }}
				</NcButton>
			</template>
		</NcDialog>

		<!-- Asset Picker Overlay -->
		<AssetPickerModal v-if="showAssetPicker"
			:album-name="newAlbumName"
			:creating="creating"
			@confirm="createAlbum"
			@cancel="showAssetPicker = false" />

		<!-- Delete Confirmation Dialog -->
		<NcDialog v-if="albumToDelete"
			:name="t('integration_immich', 'Delete album')"
			@closing="albumToDelete = null">
			<p style="padding: 8px 0">
				{{ t('integration_immich', 'Really delete album "{name}"?', { name: albumToDelete.albumName }) }}
			</p>
			<template #actions>
				<NcButton variant="tertiary" @click="albumToDelete = null">
					{{ t('integration_immich', 'Cancel') }}
				</NcButton>
				<NcButton variant="error"
					:disabled="deleting"
					@click="deleteAlbumConfirmed">
					<template #icon>
						<NcLoadingIcon v-if="deleting" :size="20" />
						<TrashIcon v-else :size="20" />
					</template>
					{{ t('integration_immich', 'Delete') }}
				</NcButton>
			</template>
		</NcDialog>
	</div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { NcEmptyContent, NcLoadingIcon, NcButton, NcDialog, NcTextField } from '@nextcloud/vue'
import { translate as t, translatePlural as n } from '@nextcloud/l10n'
import { showSuccess, showError } from '@nextcloud/dialogs'
import { useImmichStore } from '../store/immich.js'
import { getAlbumThumbnailUrl, createAlbum as apiCreateAlbum, deleteAlbum as apiDeleteAlbum } from '../services/api.js'
import AlertIcon from 'vue-material-design-icons/Alert.vue'
import FolderIcon from 'vue-material-design-icons/FolderMultipleImage.vue'
import PlusIcon from 'vue-material-design-icons/Plus.vue'
import TrashIcon from 'vue-material-design-icons/Delete.vue'
import ImagePlusIcon from 'vue-material-design-icons/ImagePlus.vue'
import AssetPickerModal from './AssetPickerModal.vue'

const store = useImmichStore()
const router = useRouter()

const showCreateDialog = ref(false)
const showAssetPicker = ref(false)
const newAlbumName = ref('')
const creating = ref(false)
const albumToDelete = ref(null)
const deleting = ref(false)

/**
 * Returns true if the currently authenticated Immich user is the owner of the
 * given album.
 * v2: owner is identified via album.ownerId / album.owner.id (never in albumUsers).
 * v3: ownerId/owner were removed; the owner is now in albumUsers with role 'owner'.
 */
function isOwnedByMe(album) {
	if (!store.currentUserId) return false
	// v2: check ownerId / owner.id directly
	if (album.ownerId === store.currentUserId || album.owner?.id === store.currentUserId) return true
	// v3 (and v2 fallback): owner appears in albumUsers with role 'owner'
	const myEntry = album.albumUsers?.find(u => u.user?.id === store.currentUserId)
	if (myEntry !== undefined) return myEntry.role === 'owner'
	return false
}

/**
 * Returns the current user's role in a shared album, or null for own albums.
 */
function myRoleIn(album) {
	if (!store.currentUserId) return null
	// v2: owner is identified via ownerId / owner.id – never in albumUsers
	if (album.ownerId === store.currentUserId || album.owner?.id === store.currentUserId) return null
	const entry = album.albumUsers?.find(u => u.user?.id === store.currentUserId)
	if (!entry) return null
	// v3: owner is now included in albumUsers with role 'owner' – suppress badge for own albums
	if (entry.role === 'owner') return null
	return entry.role
}

const roleLabels = {
	editor: t('integration_immich', 'Editor'),
	viewer: t('integration_immich', 'Viewer'),
}

function openAlbum(id) {
	router.push({ name: 'album-detail', params: { id } })
}

/** Album description as Immich sends it; empty albums simply show none. */
function albumDescription(album) {
	const text = typeof album?.description === 'string' ? album.description.trim() : ''
	return text
}

function openAssetPicker() {
	if (!newAlbumName.value.trim()) return
	showCreateDialog.value = false
	showAssetPicker.value = true
}

async function createAlbum(assetIds = []) {
	if (!newAlbumName.value.trim() || creating.value) return
	creating.value = true
	try {
		const response = await apiCreateAlbum(newAlbumName.value.trim(), assetIds)
		const newAlbum = response.data
		newAlbumName.value = ''
		showCreateDialog.value = false
		showAssetPicker.value = false
		await store.fetchAlbums()
		if (newAlbum?.id) {
			router.push({ name: 'album-detail', params: { id: newAlbum.id } })
		}
	} catch (e) {
		showError(t('integration_immich', 'Error creating album: {msg}', { msg: e.message }))
	} finally {
		creating.value = false
	}
}


function confirmDelete(album) {
	albumToDelete.value = album
}

async function deleteAlbumConfirmed() {
	if (!albumToDelete.value || deleting.value) return
	deleting.value = true
	try {
		await apiDeleteAlbum(albumToDelete.value.id)
		showSuccess(t('integration_immich', 'Album deleted'))
		albumToDelete.value = null
		await store.fetchAlbums()
	} catch (e) {
		showError(t('integration_immich', 'Error deleting: {msg}', { msg: e.message }))
	} finally {
		deleting.value = false
	}
}

onMounted(() => {
	store.fetchAlbums()
})
</script>

<style scoped>
.albums-view {
	height: 100%;
	overflow-y: auto;
	padding: 24px 16px 16px;
	box-sizing: border-box;
}

.albums-view__loading {
	display: flex;
	justify-content: center;
	margin-top: 64px;
}

.albums-view__toolbar {
	display: flex;
	justify-content: flex-end;
	padding: 0 8px 16px;
}

.albums-view__grid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
	gap: 16px;
}

.albums-view__item {
	cursor: pointer;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large);
	overflow: hidden;
	background-color: var(--color-main-background);
	transition: background 0.15s ease;
	position: relative;
}

.albums-view__item:hover {
	background: var(--color-background-hover);
}

.albums-view__item:hover .albums-view__delete-btn {
	opacity: 1;
}

.albums-view__delete-btn {
	all: unset;
	box-sizing: border-box;
	position: absolute;
	top: 6px;
	right: 6px;
	width: 32px;
	height: 32px;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	background: rgba(0, 0, 0, 0.55);
	color: #fff;
	cursor: pointer;
	opacity: 0;
	transition: opacity 0.15s, background 0.15s;
	z-index: 2;
}

.albums-view__delete-btn:hover {
	background: rgba(var(--color-error-rgb, 211, 47, 47), 0.85);
}

.albums-view__cover {
	aspect-ratio: 4 / 3;
	overflow: hidden;
	background: var(--color-background-dark);
}

.albums-view__cover-image {
	width: 100%;
	height: 100%;
	object-fit: cover;
}

.albums-view__cover-placeholder {
	width: 100%;
	height: 100%;
	display: flex;
	align-items: center;
	justify-content: center;
	color: var(--color-text-maxcontrast);
}

.albums-view__info {
	padding: 12px 16px 16px;
}

.albums-view__name {
	font-size: 18px;
	font-weight: 700;
	line-height: 1.25;
	margin: 0 0 2px;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.albums-view__description {
	margin: 0 0 6px;
	font-size: 13px;
	line-height: 1.35;
	color: var(--color-text-maxcontrast);
	display: -webkit-box;
	-webkit-line-clamp: 2;
	-webkit-box-orient: vertical;
	overflow: hidden;
	overflow-wrap: anywhere;
}

.albums-view__meta {
	display: flex;
	justify-content: space-between;
	align-items: center;
	gap: 8px;
}

.albums-view__count {
	font-size: 13px;
	color: var(--color-text-maxcontrast);
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.albums-view__dialog-body {
	padding: 8px 0;
	min-width: 300px;
}

@media (max-width: 480px) {
	.albums-view {
		padding: 8px;
	}

	.albums-view__grid {
		grid-template-columns: repeat(2, 1fr);
		gap: 8px;
	}

	.albums-view__name {
		font-size: 13px;
	}

	.albums-view__info {
		padding: 8px;
	}
}

@media (hover: none) {
	.albums-view__delete-btn {
		opacity: 1;
	}
}
</style>
