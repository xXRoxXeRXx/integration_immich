<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<NcContent app-name="integration_immich">
		<Navigation />
		<NcAppContent>
			<!-- Not set up yet: how to connect, instead of the views and their errors. -->
			<SetupView v-if="!configured"
				:default-server-url="userConfig.default_server_url || ''"
				@connected="onConnected" />
			<div v-else class="view-content">
				<!-- Sticky toolbar — inside scroll container like NC Photos -->
				<div class="view-toolbar">
					<!-- Normal mode: title + optional select button -->
					<template v-if="!store.isSelectionMode">
						<h2 class="view-toolbar__title">{{ pageTitle }}</h2>
						<NcButton v-if="showSelectButton"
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
							<!-- In the trash, restoring is the only action -->
							<NcButton v-if="isTrashView"
								variant="primary"
								:disabled="!store.selectedAssetsCanEdit || restoring"
								@click="restoreSelected">
								<template #icon>
									<NcLoadingIcon v-if="restoring" :size="20" />
									<RestoreIcon v-else :size="20" />
								</template>
								{{ t('integration_immich', 'Restore') }}
							</NcButton>

							<!-- Primary action: always visible -->
							<NcButton v-else
								variant="primary"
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
							<div v-if="!isTrashView" class="selection-actions-desktop">
								<NcButton variant="secondary"
									:disabled="store.selectedAssetIds.size === 0 || downloadLimitExceeded || downloading"
									:title="downloadLimitExceeded ? downloadLimitHint : undefined"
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
									:disabled="!hasSelectableViewAssets || loadingBuckets || saving"
									@click="toggleSelectAllInCurrentView">
									<template #icon>
										<CheckboxMultipleBlankOutlineIcon v-if="allCurrentViewSelected" :size="20" />
										<CheckboxMultipleOutlineIcon v-else :size="20" />
									</template>
									{{ allCurrentViewSelected
										? t('integration_immich', 'Deselect all')
										: t('integration_immich', 'Select all') }}
								</NcActionButton>
								<template v-if="!isTrashView">
									<NcActionButton v-if="!isLockedView"
										:disabled="!store.selectedAssetsCanEdit"
										@click="openShareSelectionDialog">
										<template #icon>
											<ShareVariantOutlineIcon :size="20" />
										</template>
										{{ t('integration_immich', 'Share') }}
									</NcActionButton>
									<NcActionButton
										:disabled="store.selectedAssetIds.size === 0 || downloadLimitExceeded || downloading"
										:title="downloadLimitExceeded ? downloadLimitHint : undefined"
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
									<NcActionButton v-if="canRemoveFromCurrentTag"
										type="error"
										:disabled="removingFromCurrentTag"
										@click="removeFromCurrentTag">
										<template #icon>
											<TagRemoveOutlineIcon :size="20" />
										</template>
										{{ t('integration_immich', 'Remove from this tag') }}
									</NcActionButton>
									<NcActionButton v-if="canEditTagsOnSelection"
										:disabled="removingFromCurrentTag"
										@click="openBatchTagDialog">
										<template #icon>
											<TagMultipleOutlineIcon :size="20" />
										</template>
										{{ t('integration_immich', 'Edit tags…') }}
									</NcActionButton>
									<NcActionButton v-if="!isLockedView"
										:disabled="!store.canCreateStackFromSelection || stacking"
										@click="createStackFromSelection">
										<template #icon>
											<NcLoadingIcon v-if="stacking" :size="20" />
											<LayersPlusIcon v-else :size="20" />
										</template>
										{{ t('integration_immich', 'Create stack') }}
									</NcActionButton>
									<NcActionButton v-if="!isLockedView && store.selectedEditableStackIds.length > 0"
										:disabled="stacking"
										@click="unstackSelection">
										<template #icon>
											<NcLoadingIcon v-if="stacking" :size="20" />
											<LayersOffOutlineIcon v-else :size="20" />
										</template>
										{{ t('integration_immich', 'Unstack') }}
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
										@click="moveSelected(selectedAllArchived ? 'timeline' : 'archive')">
										<template #icon>
											<ArchiveArrowUpIcon v-if="selectedAllArchived" :size="20" />
											<ArchiveArrowDownIcon v-else :size="20" />
										</template>
										{{ selectedAllArchived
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
									<NcActionButton v-if="!isAlbumDetailView"
										type="error"
										:disabled="!store.selectedAssetsCanEdit || deleting"
										@click="deleteSelectedAssets">
										<template #icon>
											<DeleteIcon :size="20" />
										</template>
										{{ t('integration_immich', 'Delete') }}
									</NcActionButton>
								</template>
							</NcActions>

							<NcButton variant="tertiary" :disabled="saving || loadingBuckets" @click="store.clearSelection()">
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
	<BatchProgressOverlay v-if="batchProgress"
		:label="batchProgress.label"
		:completed="batchProgress.completed"
		:total="batchProgress.total"
		:failed="batchProgress.failed"
		:cancellable="batchProgress.cancellable"
		:cancelling="batchProgress.cancelling"
		@cancel="batchProgress.onCancel?.()" />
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

	<SharedLinkDialog v-if="showShareSelection"
		type="INDIVIDUAL"
		:asset-ids="shareSelectionAssetIds"
		@close="showShareSelection = false" />

	<BatchTagDialog v-if="showBatchTagDialog"
		:asset-ids="batchTagAssetIds"
		:current-tag-id="isTagDetailView ? (String(route.params.id || '') || null) : null"
		@applied="onBatchTagsApplied"
		@close="showBatchTagDialog = false" />
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useRoute } from 'vue-router'
import { NcContent, NcAppContent, NcButton, NcLoadingIcon, NcDialog, NcActions, NcActionButton, NcListItem } from '@nextcloud/vue'
import { translate as t } from '@nextcloud/l10n'
import { loadState } from '@nextcloud/initial-state'
import { showSuccess, showError, getFilePickerBuilder, FilePickerClosed } from '@nextcloud/dialogs'
import { useImmichStore } from './store/immich.js'
import { useTagsStore } from './store/tags.js'
import { canShowSelectButton, isCurrentViewFullySelected, resolveCurrentViewSelection } from './services/viewSelection.js'
import { saveAssetsToNextcloud, downloadAssets, addAssetsToAlbum, removeAssetsFromAlbum, getAlbums, updateAsset, deleteAssets, restoreAssets, setAssetsVisibility, createStack, deleteStack, untagAssets } from './services/api.js'
import { DOWNLOAD_MAX_ASSETS, FAVORITE_CONCURRENCY, BULK_MUTATION_CHUNK_SIZE, SELECT_ALL_BUCKET_CONCURRENCY, chunkIds, runWithConcurrency } from './services/bulkGuardrails.js'
import Navigation from './components/Navigation.vue'
import SetupView from './components/SetupView.vue'
import LightboxView from './components/LightboxView.vue'
import BatchProgressOverlay from './components/BatchProgressOverlay.vue'
import BatchTagDialog from './components/BatchTagDialog.vue'
import SharedLinkDialog from './components/SharedLinkDialog.vue'
import CheckboxMultipleOutlineIcon from 'vue-material-design-icons/CheckboxMultipleOutline.vue'
import CheckboxMultipleBlankOutlineIcon from 'vue-material-design-icons/CheckboxMultipleBlankOutline.vue'
import ContentSaveIcon from 'vue-material-design-icons/ContentSave.vue'
import DownloadIcon from 'vue-material-design-icons/Download.vue'
import FolderPlusIcon from 'vue-material-design-icons/FolderPlus.vue'
import FolderRemoveIcon from 'vue-material-design-icons/FolderMinus.vue'
import HeartOutlineIcon from 'vue-material-design-icons/HeartOutline.vue'
import HeartIcon from 'vue-material-design-icons/Heart.vue'
import DeleteIcon from 'vue-material-design-icons/Delete.vue'
import RestoreIcon from 'vue-material-design-icons/DeleteRestore.vue'
import ArchiveArrowDownIcon from 'vue-material-design-icons/ArchiveArrowDownOutline.vue'
import ArchiveArrowUpIcon from 'vue-material-design-icons/ArchiveArrowUpOutline.vue'
import LockIcon from 'vue-material-design-icons/LockOutline.vue'
import LockOpenIcon from 'vue-material-design-icons/LockOpenVariantOutline.vue'
import ShareVariantOutlineIcon from 'vue-material-design-icons/ShareVariantOutline.vue'
import LayersPlusIcon from 'vue-material-design-icons/LayersPlus.vue'
import LayersOffOutlineIcon from 'vue-material-design-icons/LayersOffOutline.vue'
import TagMultipleOutlineIcon from 'vue-material-design-icons/TagMultipleOutline.vue'
import TagRemoveOutlineIcon from 'vue-material-design-icons/TagRemoveOutline.vue'

const store = useImmichStore()
const tagsStore = useTagsStore()
const route = useRoute()
const saving = ref(false)
const loadingBuckets = ref(false)
const batchProgress = ref(null)
const fullyLoadedViewAssetIds = ref(null)
let activeSaveCancel = null
let activeBucketLoadCancel = null
let isUnmounted = false

function onBeforeUnload(event) {
	event.preventDefault()
	event.returnValue = ''
}
const downloading = ref(false)
const addingToAlbum = ref(false)
const removingFromAlbum = ref(false)
const removingFromCurrentTag = ref(false)
const togglingFavorite = ref(false)
const stacking = ref(false)
const deleting = ref(false)
const showDeleteConfirm = ref(false)
const deleteConfirmCount = ref(0)
let pendingDeleteResolve = null
const movingAssets = ref(false)
const showLockConfirm = ref(false)
const lockConfirmCount = ref(0)
let pendingLockResolve = null
const restoring = ref(false)
const showAlbumPicker = ref(false)
const albums = ref([])
const loadingAlbums = ref(false)
const showShareSelection = ref(false)
const shareSelectionAssetIds = ref([])
const showBatchTagDialog = ref(false)
const batchTagAssetIds = ref([])

function openShareSelectionDialog() {
	if (!store.selectedAssetsCanEdit || isTrashView.value || isLockedView.value) return
	shareSelectionAssetIds.value = [...store.selectedAssetIds]
	showShareSelection.value = true
}

function openBatchTagDialog() {
	if (!canEditTagsOnSelection.value) return
	batchTagAssetIds.value = [...store.selectedAssetIds]
	showBatchTagDialog.value = true
}

function onBatchTagsApplied() {
	store.clearSelection()
}

const downloadLimitExceeded = computed(() => store.selectedAssetIds.size > DOWNLOAD_MAX_ASSETS)
const downloadLimitHint = t(
	'integration_immich',
	'ZIP download is limited to {max} files. Use "Save to Nextcloud" for larger selections.',
	{ max: DOWNLOAD_MAX_ASSETS },
)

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
const isTagDetailView = computed(() => route.name === 'tag-detail')
// Archived assets are in the archive, and among others in albums → archive button becomes "unarchive"
const selectedAllArchived = computed(() => route.name === 'archive' || store.selectedAllArchived)
// The Locked Folder's assets go through its unlocked session; they have no albums or favorites.
const isLockedView = computed(() => route.name === 'locked')
const isTrashView = computed(() => route.name === 'trash')

const canEditTagsOnSelection = computed(() => (
	!isTrashView.value
	&& !isLockedView.value
	&& tagsStore.capabilities.canTagAssets
	&& store.selectedAssetsCanEdit
	&& store.selectedEditableAssetIds.length === store.selectedAssetIds.size
))
const canRemoveFromCurrentTag = computed(() => (
	isTagDetailView.value
	&& Boolean(route.params.id)
	&& canEditTagsOnSelection.value
))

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
	'years': t('integration_immich', 'All media'),
	'years-months': t('integration_immich', 'All media'),
	'years-month': t('integration_immich', 'All media'),
	'favorites': t('integration_immich', 'Favorites'),
	'archive': t('integration_immich', 'Archive'),
	'locked': t('integration_immich', 'Locked Folder'),
	'trash': t('integration_immich', 'Trash'),
	'albums': t('integration_immich', 'Albums'),
	'album-detail': t('integration_immich', 'Albums'),
	'people': t('integration_immich', 'People'),
	'person-detail': t('integration_immich', 'People'),
	'partners': t('integration_immich', 'Shared with me'),
	'partner-detail': t('integration_immich', 'Shared with me'),
	'shared-links': t('integration_immich', 'Shared links'),
	'map': t('integration_immich', 'Map'),
	'memories': t('integration_immich', 'Memories'),
	'explore': t('integration_immich', 'Explore'),
	'places': t('integration_immich', 'Places'),
	'recently-added': t('integration_immich', 'Recently added'),
	'search': t('integration_immich', 'Search'),
	'folders': t('integration_immich', 'Folders'),
	'tags': t('integration_immich', 'Tags'),
	'tag-detail': t('integration_immich', 'Tags'),
}

const pageTitle = computed(() => pageTitles[route.name] ?? 'Immich')
const showSelectButton = computed(() => canShowSelectButton(route, store))
const currentViewSelection = computed(() => resolveCurrentViewSelection(route, store))
const allCurrentViewSelected = computed(() => isCurrentViewFullySelected(
	currentViewSelection.value,
	store.selectedAssetIds,
	fullyLoadedViewAssetIds.value,
))
const hasSelectableViewAssets = computed(() => (
	currentViewSelection.value.loadedAssetIds.length > 0
	|| currentViewSelection.value.unloadedBuckets.length > 0
))

async function toggleSelectAllInCurrentView() {
	if (loadingBuckets.value || saving.value) return
	const selection = currentViewSelection.value
	if (allCurrentViewSelected.value) {
		const idsToDeselect = fullyLoadedViewAssetIds.value
			? [...new Set([...fullyLoadedViewAssetIds.value, ...selection.loadedAssetIds])]
			: selection.loadedAssetIds
		store.deselectAssets(idsToDeselect)
		return
	}
	if (selection.loadedAssetIds.length > 0) {
		store.selectAssets(selection.loadedAssetIds)
	}
	if (selection.unloadedBuckets.length === 0 || !selection.fetchBucket) {
		if (selection.unloadedBuckets.length === 0 && selection.loadedAssetIds.length > 0) {
			fullyLoadedViewAssetIds.value = [...selection.loadedAssetIds]
		}
		return
	}

	loadingBuckets.value = true
	const hadErrorBeforeLoad = store.error !== null
	const allViewIds = new Set(selection.loadedAssetIds)
	const total = selection.totalBuckets
	let loaded = selection.loadedBucketCount
	let failed = 0
	const controller = new AbortController()
	let cancelled = false

	function updateBucketProgress() {
		if (isUnmounted || cancelled || activeBucketLoadCancel !== cancelLoad) return
		batchProgress.value = {
			label: t('integration_immich', 'Loading months ({loaded}/{total})', { loaded, total }),
			completed: loaded,
			total,
			failed,
			cancellable: true,
			cancelling: cancelled,
			onCancel: cancelLoad,
		}
	}

	function cancelLoad() {
		cancelled = true
		controller.abort()
		if (activeBucketLoadCancel === cancelLoad) {
			batchProgress.value = null
			loadingBuckets.value = false
		}
	}
	activeBucketLoadCancel = cancelLoad
	updateBucketProgress()

	try {
		await runWithConcurrency(selection.unloadedBuckets, SELECT_ALL_BUCKET_CONCURRENCY, async (timeBucket) => {
			if (cancelled || controller.signal.aborted || isUnmounted) return
			let ok = false
			try {
				ok = await selection.fetchBucket(timeBucket, controller.signal)
			} catch (e) {
				if (cancelled || controller.signal.aborted || isUnmounted) return
				if (!hadErrorBeforeLoad) {
					store.error = null
				}
				failed += 1
				updateBucketProgress()
				return
			}
			if (cancelled || controller.signal.aborted || isUnmounted) return
			if (ok) {
				loaded += 1
				const latest = resolveCurrentViewSelection(route, store)
				if (latest.loadedAssetIds.length > 0) {
					latest.loadedAssetIds.forEach(id => allViewIds.add(id))
					store.selectAssets(latest.loadedAssetIds)
				}
				updateBucketProgress()
			} else if (isLockedView.value && store.lockedFolderNeedsUnlock) {
				cancelLoad()
			}
		})

		if (!cancelled && !isUnmounted) {
			if (failed > 0) {
				showError(t('integration_immich', 'Could not load {failed} month(s). Loaded months remain selected.', { failed }))
			} else if (allViewIds.size > 0) {
				fullyLoadedViewAssetIds.value = [...allViewIds]
			}
		}
	} finally {
		if (activeBucketLoadCancel === cancelLoad) {
			activeBucketLoadCancel = null
			batchProgress.value = null
			loadingBuckets.value = false
		}
	}
}

// Also clear selection when switching between partners on the same route.
watch(() => route.fullPath, () => {
	activeSaveCancel?.({ silent: true })
	activeBucketLoadCancel?.()
	fullyLoadedViewAssetIds.value = null
	if (store.isSelectionMode) {
		store.clearSelection()
	}
})

// Fetch the current Immich user once on startup so album ownership checks work
const userConfig = loadState('integration_immich', 'user-config', {})
// Unknown (no initial state): the views load, and tell what is wrong themselves.
const configured = userConfig.configured !== false

watch(() => store.isSelectionMode, (active) => {
	if (!active) {
		fullyLoadedViewAssetIds.value = null
		showBatchTagDialog.value = false
	} else if (configured && !tagsStore.loaded && !tagsStore.loading) {
		tagsStore.fetchTags()
	}
}, { immediate: true })

// Signed in from the setup screen: the page starts again with the person's library.
function onConnected() {
	window.location.reload()
}

const YEARS_ROUTE_NAMES = new Set(['years', 'years-months', 'years-month'])
watch(() => route.name, (name) => {
	if (name === 'timeline') {
		store.browseMode = 'timeline'
	} else if (YEARS_ROUTE_NAMES.has(name)) {
		store.browseMode = 'years'
	}
}, { immediate: true })

onMounted(() => {
	if (configured) store.fetchCurrentUser()
})

onBeforeUnmount(() => {
	isUnmounted = true
	activeSaveCancel?.({ silent: true })
	activeBucketLoadCancel?.()
	window.removeEventListener('beforeunload', onBeforeUnload)
	batchProgress.value = null
})

async function saveToNextcloud() {
	if (saving.value || store.selectedAssetIds.size === 0) return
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
	const assetIds = [...store.selectedAssetIds]
	const total = assetIds.length
	let saved = 0
	let failed = 0
	let processed = 0
	let cancelled = false
	let abortedOnLeave = false
	let stoppedByLock = false

	function cancelSave({ silent = false } = {}) {
		cancelled = true
		if (silent) {
			abortedOnLeave = true
			window.removeEventListener('beforeunload', onBeforeUnload)
			if (activeSaveCancel === cancelSave) {
				activeSaveCancel = null
				batchProgress.value = null
				saving.value = false
			}
			return
		}
		if (batchProgress.value) {
			batchProgress.value = { ...batchProgress.value, cancelling: true }
		}
	}

	function updateSaveProgress() {
		if (isUnmounted || abortedOnLeave || activeSaveCancel !== cancelSave) return
		batchProgress.value = {
			label: t('integration_immich', 'Saving to Nextcloud ({done}/{total})', { done: processed, total }),
			completed: processed,
			total,
			failed,
			cancellable: true,
			cancelling: cancelled,
			onCancel: () => cancelSave(),
		}
	}

	activeSaveCancel = cancelSave
	window.addEventListener('beforeunload', onBeforeUnload)
	updateSaveProgress()
	try {
		for (const id of assetIds) {
			if (cancelled || abortedOnLeave || isUnmounted) break
			try {
				const response = await saveAssetsToNextcloud([id], path, isLockedView.value)
				if (abortedOnLeave || isUnmounted) break
				const data = response?.data ?? {}
				const savedIds = Array.isArray(data.savedIds) ? data.savedIds : (data.saved > 0 ? [id] : [])
				if (savedIds.length > 0) {
					saved += savedIds.length
					savedIds.forEach(savedId => store.deselectAsset(savedId))
				} else {
					failed += data.failed > 0 ? data.failed : 1
				}
			} catch (e) {
				if (abortedOnLeave || isUnmounted) break
				const lockedSaved = store.lockedSaveAnswer(e)
				if (lockedSaved !== null) {
					saved += lockedSaved
					stoppedByLock = true
					break
				}
				failed += 1
			}
			processed += 1
			updateSaveProgress()
		}

		if (isUnmounted || abortedOnLeave) return

		if (stoppedByLock) {
			if (saved > 0) {
				showError(t('integration_immich', '{count} file(s) saved, then the Locked Folder locked itself. Enter your PIN and save again to save the rest.', { count: saved }))
			} else {
				showError(t('integration_immich', 'The Locked Folder locked itself. Enter your PIN and save again.'))
			}
		} else if (cancelled) {
			if (failed > 0) {
				showError(t('integration_immich', 'Save cancelled: {saved} saved, {failed} failed', { saved, failed }))
			} else if (saved > 0) {
				showSuccess(t('integration_immich', 'Save cancelled: {count} file(s) saved to Nextcloud', { count: saved }))
			} else {
				showSuccess(t('integration_immich', 'Save cancelled'))
			}
		} else if (failed === 0) {
			showSuccess(t('integration_immich', '{count} file(s) saved to Nextcloud', { count: saved }))
			store.clearSelection()
		} else if (saved > 0) {
			showError(t('integration_immich', '{saved} saved, {failed} failed', { saved, failed }))
		} else {
			showError(t('integration_immich', 'Save failed'))
		}
	} finally {
		if (activeSaveCancel === cancelSave) {
			window.removeEventListener('beforeunload', onBeforeUnload)
			activeSaveCancel = null
			batchProgress.value = null
			saving.value = false
		}
	}
}

async function downloadSelected() {
	const assetIds = [...store.selectedAssetIds]
	if (assetIds.length === 0 || assetIds.length > DOWNLOAD_MAX_ASSETS) return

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
		let succeeded = 0
		let failed = 0
		for (const chunk of chunkIds(assetIds, BULK_MUTATION_CHUNK_SIZE)) {
			const response = await addAssetsToAlbum(albumId, chunk)
			const results = response.data ?? []
			succeeded += results.filter(r => r.success).length
			failed += results.filter(r => !r.success).length
		}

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
		let succeeded = 0
		let failed = 0
		for (const chunk of chunkIds(assetIds, BULK_MUTATION_CHUNK_SIZE)) {
			const response = await removeAssetsFromAlbum(albumId, chunk)
			const results = response.data ?? []
			const chunkSucceeded = results.filter(r => r.success !== false).length
			succeeded += chunkSucceeded
			failed += results.length - chunkSucceeded
		}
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

async function removeFromCurrentTag() {
	if (!canRemoveFromCurrentTag.value || removingFromCurrentTag.value) return
	const tagId = String(route.params.id || '')
	if (!tagId) return
	removingFromCurrentTag.value = true
	let succeeded = 0
	let failed = 0
	try {
		const assetIds = [...store.selectedAssetIds]
		for (const chunk of chunkIds(assetIds, BULK_MUTATION_CHUNK_SIZE)) {
			const response = await untagAssets(tagId, chunk)
			const results = Array.isArray(response?.data) ? response.data : null
			const chunkRemovedIds = []
			if (results && results.length > 0) {
				for (const item of results) {
					if (item?.success !== false) {
						succeeded += 1
						if (typeof item?.id === 'string' && item.id) chunkRemovedIds.push(item.id)
					} else if (item?.error === 'not_found') {
						// Assets in a parent tag view that only carry a descendant tag return not_found;
						// treat as a no-op rather than an error, and keep them in the grid since the child tag remains.
						succeeded += 1
					} else {
						failed += 1
					}
				}
			} else {
				succeeded += chunk.length
				chunkRemovedIds.push(...chunk)
			}
			if (chunkRemovedIds.length > 0) {
				store.removeAssetsFromTagView(tagId, chunkRemovedIds)
				store.patchAssetsTags(chunkRemovedIds, [tagId], 'remove')
			}
		}

		if (failed === 0) {
			showSuccess(t('integration_immich', '{count} photo(s) removed from tag', { count: succeeded }))
		} else if (succeeded > 0) {
			showError(t('integration_immich', '{succeeded} removed, {failed} failed', { succeeded, failed }))
		} else {
			showError(t('integration_immich', 'Error removing from tag'))
		}
		store.clearSelection()
	} catch (e) {
		const msg = e.response?.data?.error || e.message
		if (succeeded > 0) {
			showError(t('integration_immich', '{succeeded} removed before error: {msg}', { succeeded, msg }))
			store.clearSelection()
		} else {
			showError(t('integration_immich', 'Error removing from tag: {msg}', { msg }))
		}
	} finally {
		removingFromCurrentTag.value = false
	}
}

async function toggleFavoritesSelection() {
	if (!store.selectedAssetsCanEdit || togglingFavorite.value) return
	const removing = selectedAllFavorited.value
	togglingFavorite.value = true
	const succeededIds = []
	try {
		const assetIds = [...store.selectedAssetIds]
		await runWithConcurrency(assetIds, FAVORITE_CONCURRENCY, async (id) => {
			await updateAsset(id, { isFavorite: !removing })
			succeededIds.push(id)
		})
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
		if (succeededIds.length > 0) {
			store.patchAssetFavorite(succeededIds, !removing)
			store.invalidateFavoriteCache()
		}
		showError(t('integration_immich', 'Error updating favorites: {msg}', { msg: e.message }))
	} finally {
		togglingFavorite.value = false
	}
}

async function createStackFromSelection() {
	if (isTrashView.value || isLockedView.value || stacking.value) return
	if (!store.canCreateStackFromSelection) return
	const ids = store.selectedEditableAssetIds
	stacking.value = true
	try {
		await createStack(ids)
		showSuccess(t('integration_immich', 'Stack created'))
		store.clearSelection()
		store.notifyStacksChanged()
	} catch (e) {
		showError(t('integration_immich', 'Error creating stack: {msg}', { msg: e.response?.data?.error || e.message }))
	} finally {
		stacking.value = false
	}
}

async function unstackSelection() {
	if (isTrashView.value || isLockedView.value || stacking.value) return
	const stackIds = store.selectedEditableStackIds
	if (stackIds.length === 0) return
	stacking.value = true
	let dissolvedCount = 0
	try {
		for (const stackId of stackIds) {
			await deleteStack(stackId)
			dissolvedCount++
		}
		showSuccess(
			dissolvedCount === 1
				? t('integration_immich', 'Stack dissolved')
				: t('integration_immich', '{count} stacks dissolved', { count: dissolvedCount }),
		)
		store.clearSelection()
		store.notifyStacksChanged()
	} catch (e) {
		if (dissolvedCount > 0) {
			store.clearSelection()
			store.notifyStacksChanged()
		}
		showError(t('integration_immich', 'Error dissolving stack: {msg}', { msg: e.response?.data?.error || e.message }))
	} finally {
		stacking.value = false
	}
}

// visibility: 'timeline' (unarchive), 'archive' or 'locked'
async function moveSelected(visibility) {
	if (!store.selectedAssetsCanEdit || movingAssets.value) return
	movingAssets.value = true
	const ids = Array.from(store.selectedAssetIds)
	const movedIds = []
	try {
		for (const chunk of chunkIds(ids, BULK_MUTATION_CHUNK_SIZE)) {
			await setAssetsVisibility(chunk, visibility, isLockedView.value)
			movedIds.push(...chunk)
		}
		const messages = {
			timeline: isLockedView.value
				? t('integration_immich', '{count} file(s) moved out of the Locked Folder', { count: ids.length })
				: t('integration_immich', '{count} file(s) unarchived', { count: ids.length }),
			archive: t('integration_immich', '{count} file(s) archived', { count: ids.length }),
			locked: t('integration_immich', '{count} file(s) moved to the Locked Folder', { count: ids.length }),
		}
		showSuccess(messages[visibility])
		store.clearSelection()
		store.assetsMoved(ids, visibility)
	} catch (e) {
		if (movedIds.length > 0) {
			fullyLoadedViewAssetIds.value = null
			store.assetsMoved(movedIds, visibility)
		}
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

async function restoreSelected() {
	if (!store.selectedAssetsCanEdit || restoring.value) return
	restoring.value = true
	const ids = Array.from(store.selectedAssetIds)
	let restoredAny = false
	try {
		for (const chunk of chunkIds(ids, BULK_MUTATION_CHUNK_SIZE)) {
			await restoreAssets(chunk)
			restoredAny = true
		}
		showSuccess(t('integration_immich', '{count} file(s) restored', { count: ids.length }))
		store.clearSelection()
		store.trashRestored()
	} catch (e) {
		if (restoredAny) {
			fullyLoadedViewAssetIds.value = null
			store.trashRestored()
		}
		showError(t('integration_immich', 'Error restoring files: {msg}', { msg: e.response?.data?.error || e.message }))
	} finally {
		restoring.value = false
	}
}

function onDeleteDialogAction(confirmed) {
	showDeleteConfirm.value = false
	pendingDeleteResolve?.(confirmed)
	pendingDeleteResolve = null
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
	const deletedIds = []
	try {
		for (const chunk of chunkIds(ids, BULK_MUTATION_CHUNK_SIZE)) {
			await deleteAssets(chunk, isLockedView.value)
			deletedIds.push(...chunk)
		}
		showSuccess(t('integration_immich', '{count} file(s) deleted', { count: ids.length }))
		// Remove from all caches
		ids.forEach(id => store.removeAssetFromAllCaches(id))
		store.clearSelection()
	} catch (e) {
		if (deletedIds.length > 0) {
			fullyLoadedViewAssetIds.value = null
			deletedIds.forEach(id => store.removeAssetFromAllCaches(id))
		}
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
</style>
