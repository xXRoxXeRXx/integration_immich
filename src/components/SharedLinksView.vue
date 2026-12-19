<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div class="shared-links-view">
		<NcLoadingIcon v-if="loading" :size="64" class="shared-links-view__loading" />

		<NcEmptyContent
			v-else-if="error"
			:name="t('integration_immich', 'Could not load shared links')"
			:description="error">
			<template #icon>
				<AlertIcon :size="64" />
			</template>
		</NcEmptyContent>

		<NcEmptyContent
			v-else-if="links.length === 0"
			:name="t('integration_immich', 'No shared links')"
			:description="t('integration_immich', 'Public share links you create for photos, selections, or albums will appear here.')">
			<template #icon>
				<LinkVariantIcon :size="64" />
			</template>
		</NcEmptyContent>

		<template v-else>
			<!-- Filter bar -->
			<div class="shared-links-view__toolbar">
				<div class="shared-links-view__filters" role="tablist" :aria-label="t('integration_immich', 'Filter shared links')">
					<NcButton
						role="tab"
						class="shared-links-view__filter"
						:variant="statusFilter === 'all' ? 'primary' : 'tertiary'"
						:aria-selected="statusFilter === 'all'"
						@click="statusFilter = 'all'">
						{{ `${t('integration_immich', 'All')} (${links.length})` }}
					</NcButton>
					<NcButton
						role="tab"
						class="shared-links-view__filter"
						:variant="statusFilter === 'active' ? 'primary' : 'tertiary'"
						:aria-selected="statusFilter === 'active'"
						@click="statusFilter = 'active'">
						{{ `${t('integration_immich', 'Active')} (${activeCount})` }}
					</NcButton>
					<NcButton
						role="tab"
						class="shared-links-view__filter"
						:variant="statusFilter === 'expired' ? 'primary' : 'tertiary'"
						:aria-selected="statusFilter === 'expired'"
						@click="statusFilter = 'expired'">
						{{ `${t('integration_immich', 'Expired')} (${expiredCount})` }}
					</NcButton>
				</div>
				<span class="shared-links-view__summary">
					{{ n('integration_immich', '{count} shared link', '{count} shared links', filteredLinks.length, { count: filteredLinks.length }) }}
				</span>
			</div>

			<NcEmptyContent
				v-if="filteredLinks.length === 0"
				:name="t('integration_immich', 'No matching shared links')"
				:description="statusFilter === 'expired'
					? t('integration_immich', 'None of your shared links have expired.')
					: t('integration_immich', 'There are currently no active shared links.')">
				<template #icon>
					<LinkVariantIcon :size="48" />
				</template>
			</NcEmptyContent>

			<!-- Nextcloud Files-style full-width list -->
			<div v-else class="shared-links-view__table" role="table">
				<div class="shared-links-view__head" role="row">
					<span class="shared-links-view__col-name" role="columnheader">{{ t('integration_immich', 'Name') }}</span>
					<span class="shared-links-view__col-options" role="columnheader">{{ t('integration_immich', 'Options') }}</span>
					<span class="shared-links-view__col-expiration" role="columnheader">{{ t('integration_immich', 'Expiration') }}</span>
					<span class="shared-links-view__col-actions" role="columnheader" />
				</div>

				<div
					v-for="link in filteredLinks"
					:key="link.id"
					class="shared-links-view__row"
					:class="{ 'shared-links-view__row--expired': isSharedLinkExpired(link) }"
					role="row">
					<!-- Name + thumbnail -->
					<div class="shared-links-view__col-name" role="cell">
						<div class="shared-links-view__thumb">
							<img
								v-if="thumbUrl(link) && !brokenThumbs.has(link.id)"
								:src="thumbUrl(link)"
								alt=""
								loading="lazy"
								@error="onThumbError(link.id)">
							<LinkVariantIcon v-else :size="20" class="shared-links-view__thumb-icon" />
						</div>
						<div class="shared-links-view__identity">
							<span class="shared-links-view__title" :title="linkTitle(link)">{{ linkTitle(link) }}</span>
							<div class="shared-links-view__subline">
								<span>{{ linkSubline(link) }}</span>
								<template v-if="link.slug">
									<span>·</span>
									<span class="shared-links-view__slug">/s/{{ link.slug }}</span>
								</template>
							</div>
						</div>
					</div>

					<!-- Permission icons -->
					<div class="shared-links-view__col-options" role="cell">
						<span
							v-if="link.hasPassword"
							class="shared-links-view__option-icon"
							:title="t('integration_immich', 'Password protected')"
							:aria-label="t('integration_immich', 'Password protected')">
							<LockOutlineIcon :size="18" />
						</span>
						<span
							v-if="link.allowDownload !== false"
							class="shared-links-view__option-icon"
							:title="t('integration_immich', 'Download allowed')"
							:aria-label="t('integration_immich', 'Download allowed')">
							<DownloadIcon :size="18" />
						</span>
						<span
							v-if="link.allowUpload"
							class="shared-links-view__option-icon"
							:title="t('integration_immich', 'Upload allowed')"
							:aria-label="t('integration_immich', 'Upload allowed')">
							<UploadIcon :size="18" />
						</span>
						<span
							v-if="!link.hasPassword && link.allowDownload === false && !link.allowUpload"
							class="shared-links-view__option-empty">
							—
						</span>
					</div>

					<!-- Expiration / status -->
					<div class="shared-links-view__col-expiration" role="cell">
						<span
							v-if="isSharedLinkExpired(link)"
							class="shared-links-view__expired-text"
							:title="t('integration_immich', 'Expired on {date}', { date: formatDate(link.expiresAt) })">
							{{ t('integration_immich', 'Expired') }}
						</span>
						<span v-else-if="link.expiresAt" class="shared-links-view__date">
							{{ t('integration_immich', 'Expires {date}', { date: formatDate(link.expiresAt) }) }}
						</span>
						<span v-else class="shared-links-view__date">
							{{ t('integration_immich', 'Never expires') }}
						</span>
					</div>

					<!-- Actions -->
					<div class="shared-links-view__col-actions" role="cell">
						<NcButton
							variant="tertiary"
							:title="t('integration_immich', 'Copy link')"
							:aria-label="t('integration_immich', 'Copy link')"
							@click="copyLink(link)">
							<template #icon>
								<ContentCopyIcon :size="20" />
							</template>
						</NcButton>
						<NcActions :aria-label="t('integration_immich', 'More actions')">
							<NcActionButton @click="copyLink(link)">
								<template #icon>
									<ContentCopyIcon :size="20" />
								</template>
								{{ t('integration_immich', 'Copy link') }}
							</NcActionButton>
							<NcActionButton
								v-if="linkUrl(link)"
								@click="openLink(link)">
								<template #icon>
									<OpenInNewIcon :size="20" />
								</template>
								{{ t('integration_immich', 'Open in new tab') }}
							</NcActionButton>
							<NcActionButton @click="editLink(link)">
								<template #icon>
									<PencilIcon :size="20" />
								</template>
								{{ t('integration_immich', 'Edit') }}
							</NcActionButton>
							<NcActionButton type="error" @click="confirmDelete(link)">
								<template #icon>
									<DeleteOutlineIcon :size="20" />
								</template>
								{{ t('integration_immich', 'Delete') }}
							</NcActionButton>
						</NcActions>
					</div>
				</div>
			</div>
		</template>

		<SharedLinkDialog
			v-if="editingLink"
			:link="editingLink"
			:public-base-url="publicBaseUrl"
			@close="editingLink = null"
			@updated="onLinkUpdated" />

		<NcDialog
			v-if="deletingLink"
			:name="t('integration_immich', 'Delete share link')"
			@closing="deletingLink = null">
			<p style="padding: 8px 0;">
				{{ t('integration_immich', 'Are you sure you want to delete this share link? Anyone with the link will immediately lose access.') }}
			</p>
			<template #actions>
				<NcButton variant="tertiary" :disabled="deleting" @click="deletingLink = null">
					{{ t('integration_immich', 'Cancel') }}
				</NcButton>
				<NcButton variant="error" :disabled="deleting" @click="executeDelete">
					<template #icon>
						<NcLoadingIcon v-if="deleting" :size="20" />
						<DeleteOutlineIcon v-else :size="20" />
					</template>
					{{ t('integration_immich', 'Delete') }}
				</NcButton>
			</template>
		</NcDialog>
	</div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import {
	NcActionButton,
	NcActions,
	NcButton,
	NcDialog,
	NcEmptyContent,
	NcLoadingIcon,
} from '@nextcloud/vue'
import { translate as t, translatePlural as n } from '@nextcloud/l10n'
import { showSuccess, showError } from '@nextcloud/dialogs'
import AlertIcon from 'vue-material-design-icons/Alert.vue'
import ContentCopyIcon from 'vue-material-design-icons/ContentCopy.vue'
import DeleteOutlineIcon from 'vue-material-design-icons/DeleteOutline.vue'
import DownloadIcon from 'vue-material-design-icons/Download.vue'
import LinkVariantIcon from 'vue-material-design-icons/LinkVariant.vue'
import LockOutlineIcon from 'vue-material-design-icons/LockOutline.vue'
import OpenInNewIcon from 'vue-material-design-icons/OpenInNew.vue'
import PencilIcon from 'vue-material-design-icons/Pencil.vue'
import UploadIcon from 'vue-material-design-icons/Upload.vue'
import SharedLinkDialog from './SharedLinkDialog.vue'
import { deleteSharedLink, getAlbumThumbnailUrl, getSharedLinks, getThumbnailUrl } from '../services/api.js'
import {
	buildSharedLinkUrl,
	copyTextToClipboard,
	formatSharingError,
	isSharedLinkExpired,
} from '../services/sharing.js'

const links = ref([])
const publicBaseUrl = ref('')
const loading = ref(true)
const error = ref('')
const statusFilter = ref('all')
const brokenThumbs = ref(new Set())
const editingLink = ref(null)
const deletingLink = ref(null)
const deleting = ref(false)

const activeCount = computed(() => links.value.filter(l => !isSharedLinkExpired(l)).length)
const expiredCount = computed(() => links.value.filter(l => isSharedLinkExpired(l)).length)

const filteredLinks = computed(() => {
	if (statusFilter.value === 'active') return links.value.filter(l => !isSharedLinkExpired(l))
	if (statusFilter.value === 'expired') return links.value.filter(l => isSharedLinkExpired(l))
	return links.value
})

async function loadLinks() {
	loading.value = true
	error.value = ''
	try {
		const res = await getSharedLinks()
		publicBaseUrl.value = res.data?.publicBaseUrl || ''
		links.value = Array.isArray(res.data?.links) ? res.data.links : []
	} catch (e) {
		error.value = formatSharingError(e, t('integration_immich', 'Failed to load shared links'))
	} finally {
		loading.value = false
	}
}

function thumbUrl(link) {
	if (link.type === 'ALBUM' && link.album?.id) {
		return getAlbumThumbnailUrl(link.album.id)
	}
	const firstAssetId = link.assets?.[0]?.id
	if (firstAssetId) {
		return getThumbnailUrl(firstAssetId)
	}
	return ''
}

function onThumbError(linkId) {
	const next = new Set(brokenThumbs.value)
	next.add(linkId)
	brokenThumbs.value = next
}

function assetCount(link) {
	if (typeof link.assetCount === 'number') {
		return link.assetCount
	}
	if (link.type === 'ALBUM' && typeof link.album?.assetCount === 'number') {
		return link.album.assetCount
	}
	// Immich's GET /shared-links list endpoint may truncate `assets` to 1 preview item
	// for INDIVIDUAL links without sending `assetCount`, so only trust the array length
	// when more than 1 asset is returned.
	if (Array.isArray(link.assets) && link.assets.length > 1) {
		return link.assets.length
	}
	return null
}

function linkTitle(link) {
	if (link.description) return link.description
	if (link.type === 'ALBUM') {
		return link.album?.albumName || t('integration_immich', 'Shared album')
	}
	const count = assetCount(link)
	if (count === 1) {
		const first = link.assets?.[0]
		if (first?.originalFileName) return first.originalFileName
		return first?.type === 'VIDEO'
			? t('integration_immich', 'Shared video')
			: t('integration_immich', 'Shared photo')
	}
	if (typeof count === 'number' && count > 1) {
		return n('integration_immich', '{count} shared photo', '{count} shared photos', count, { count })
	}
	return t('integration_immich', 'Shared media')
}

function linkSubline(link) {
	const count = assetCount(link)
	if (link.type === 'ALBUM') {
		if (typeof count === 'number') {
			return `${t('integration_immich', 'Album')} · ${n('integration_immich', '{count} photo', '{count} photos', count, { count })}`
		}
		return t('integration_immich', 'Album')
	}
	if (count === 1) {
		return link.assets?.[0]?.type === 'VIDEO'
			? t('integration_immich', 'Video')
			: t('integration_immich', 'Photo')
	}
	if (typeof count === 'number' && count > 1) {
		return n('integration_immich', '{count} photo', '{count} photos', count, { count })
	}
	return t('integration_immich', 'Shared media')
}

function linkUrl(link) {
	return buildSharedLinkUrl(link, publicBaseUrl.value)
}

function formatDate(iso) {
	try {
		return new Date(iso).toLocaleDateString()
	} catch {
		return iso
	}
}

async function copyLink(link) {
	const url = linkUrl(link)
	if (!url) {
		showError(t('integration_immich', 'Could not determine share link URL'))
		return
	}
	try {
		await copyTextToClipboard(url)
		showSuccess(t('integration_immich', 'Share link copied to clipboard'))
	} catch {
		showError(t('integration_immich', 'Could not copy link to clipboard'))
	}
}

function openLink(link) {
	const url = linkUrl(link)
	if (!url) return
	window.open(url, '_blank', 'noopener,noreferrer')
}

function editLink(link) {
	editingLink.value = link
}

function onLinkUpdated(updated) {
	const idx = links.value.findIndex(l => l.id === updated.id)
	if (idx !== -1) {
		links.value[idx] = { ...links.value[idx], ...updated }
	} else {
		loadLinks()
	}
}

function confirmDelete(link) {
	deletingLink.value = link
}

async function executeDelete() {
	if (!deletingLink.value || deleting.value) return
	deleting.value = true
	const id = deletingLink.value.id
	try {
		await deleteSharedLink(id)
		links.value = links.value.filter(l => l.id !== id)
		deletingLink.value = null
		showSuccess(t('integration_immich', 'Share link deleted'))
	} catch (e) {
		showError(formatSharingError(e, t('integration_immich', 'Could not delete share link')))
	} finally {
		deleting.value = false
	}
}

onMounted(() => {
	loadLinks()
})
</script>

<style scoped>
.shared-links-view {
	height: 100%;
	overflow-y: auto;
	padding: 8px 16px 32px;
	box-sizing: border-box;
}

.shared-links-view__loading {
	display: block;
	margin: 64px auto;
}

.shared-links-view__toolbar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	flex-wrap: wrap;
	padding: 8px 4px 12px;
}

.shared-links-view__filters {
	display: flex;
	align-items: center;
	gap: 6px;
	flex-wrap: wrap;
}

.shared-links-view__summary {
	font-size: 13px;
	color: var(--color-text-maxcontrast);
}

.shared-links-view__table {
	width: 100%;
}

.shared-links-view__head,
.shared-links-view__row {
	display: grid;
	grid-template-columns: minmax(0, 1fr) 120px 180px 92px;
	align-items: center;
	gap: 12px;
	padding: 0 8px;
}

.shared-links-view__head {
	height: 40px;
	border-bottom: 1px solid var(--color-border);
	color: var(--color-text-maxcontrast);
	font-size: 13px;
	font-weight: 600;
}

.shared-links-view__row {
	min-height: 60px;
	padding-top: 8px;
	padding-bottom: 8px;
	border-bottom: 1px solid var(--color-border);
	transition: background-color 0.12s ease;
}

.shared-links-view__row:hover {
	background: var(--color-background-hover);
}

.shared-links-view__row--expired .shared-links-view__thumb,
.shared-links-view__row--expired .shared-links-view__title {
	opacity: 0.65;
}

.shared-links-view__col-name {
	display: flex;
	align-items: center;
	gap: 12px;
	min-width: 0;
}

.shared-links-view__thumb {
	width: 44px;
	height: 44px;
	border-radius: var(--border-radius-large);
	overflow: hidden;
	background: var(--color-background-dark);
	display: flex;
	align-items: center;
	justify-content: center;
	flex-shrink: 0;
}

.shared-links-view__thumb img {
	width: 100%;
	height: 100%;
	object-fit: cover;
	display: block;
}

.shared-links-view__thumb-icon {
	color: var(--color-text-maxcontrast);
}

.shared-links-view__identity {
	display: flex;
	flex-direction: column;
	min-width: 0;
	gap: 2px;
}

.shared-links-view__title {
	font-weight: 500;
	font-size: 14px;
	color: var(--color-main-text);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.shared-links-view__subline {
	display: flex;
	align-items: center;
	gap: 6px;
	flex-wrap: wrap;
	font-size: 12px;
	color: var(--color-text-maxcontrast);
}

.shared-links-view__slug {
	font-family: monospace;
	font-size: 12px;
}

.shared-links-view__col-options {
	display: flex;
	align-items: center;
	gap: 8px;
	color: var(--color-text-maxcontrast);
}

.shared-links-view__option-icon {
	display: inline-flex;
	align-items: center;
	justify-content: center;
}

.shared-links-view__option-empty {
	color: var(--color-text-maxcontrast);
	opacity: 0.5;
}

.shared-links-view__col-expiration {
	font-size: 13px;
	color: var(--color-text-maxcontrast);
}

.shared-links-view__expired-text {
	color: var(--color-error);
	font-weight: 600;
}

.shared-links-view__col-actions {
	display: flex;
	align-items: center;
	justify-content: flex-end;
	gap: 2px;
}

@media (max-width: 768px) {
	.shared-links-view {
		padding: 8px 8px 24px;
	}

	.shared-links-view__head {
		display: none;
	}

	.shared-links-view__row {
		grid-template-columns: minmax(0, 1fr) auto;
		grid-template-areas:
			'name actions'
			'meta actions';
		gap: 4px 8px;
	}

	.shared-links-view__col-name {
		grid-area: name;
	}

	.shared-links-view__col-options,
	.shared-links-view__col-expiration {
		grid-area: meta;
		padding-left: 56px;
	}

	.shared-links-view__col-options {
		display: none;
	}

	.shared-links-view__col-actions {
		grid-area: actions;
		align-self: center;
	}
}
</style>
