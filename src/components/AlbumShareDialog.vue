<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<NcDialog
		:name="t('integration_immich', 'Share album: {name}', { name: album.albumName })"
		size="large"
		@closing="emit('close')">
		<div class="album-share-dialog">
			<!-- Tab switcher -->
			<div class="album-share-dialog__tabs" role="tablist">
				<NcButton
					role="tab"
					class="album-share-dialog__tab"
					:variant="activeTab === 'users' ? 'primary' : 'tertiary'"
					:aria-selected="activeTab === 'users'"
					@click="activeTab = 'users'">
					<template #icon>
						<AccountMultipleIcon :size="18" />
					</template>
					{{ sharedMembers.length > 0
						? `${t('integration_immich', 'Immich users')} (${sharedMembers.length})`
						: t('integration_immich', 'Immich users') }}
				</NcButton>
				<NcButton
					role="tab"
					class="album-share-dialog__tab"
					:variant="activeTab === 'links' ? 'primary' : 'tertiary'"
					:aria-selected="activeTab === 'links'"
					@click="activeTab = 'links'">
					<template #icon>
						<LinkVariantIcon :size="18" />
					</template>
					{{ albumLinks.length > 0
						? `${t('integration_immich', 'Public links')} (${albumLinks.length})`
						: t('integration_immich', 'Public links') }}
				</NcButton>
			</div>

			<!-- Tab 1: Immich users -->
			<div v-if="activeTab === 'users'" class="album-share-dialog__panel" role="tabpanel">
				<NcNoteCard v-if="usersError" type="error">
					{{ usersError }}
				</NcNoteCard>

				<div class="album-share-dialog__invite">
					<NcSelect
						v-model="selectedUsers"
						class="album-share-dialog__user-select"
						:options="availableUserOptions"
						label="displayLabel"
						:multiple="true"
						:loading="loadingUsers"
						:append-to-body="false"
						:input-label="t('integration_immich', 'Search Immich users')"
						:label-outside="true"
						:placeholder="t('integration_immich', 'Name or email …')"
						:disabled="inviting">
						<template #no-options>
							{{ t('integration_immich', 'No matching Immich users found.') }}
						</template>
					</NcSelect>
					<div class="album-share-dialog__invite-controls">
						<NcSelect
							v-model="inviteRoleOption"
							class="album-share-dialog__role-select"
							:options="roleOptions"
							label="label"
							:clearable="false"
							:searchable="false"
							:append-to-body="false"
							:input-label="t('integration_immich', 'Role')"
							:disabled="inviting" />
						<NcButton
							variant="primary"
							:disabled="selectedUsers.length === 0 || inviting"
							@click="inviteSelectedUsers">
							<template #icon>
								<NcLoadingIcon v-if="inviting" :size="20" />
								<AccountPlusIcon v-else :size="20" />
							</template>
							{{ t('integration_immich', 'Invite') }}
						</NcButton>
					</div>
				</div>

				<h3 class="album-share-dialog__section-title">
					{{ t('integration_immich', 'Current members') }}
				</h3>
				<p v-if="sharedMembers.length === 0" class="album-share-dialog__empty-hint">
					{{ t('integration_immich', 'This album is not shared with any Immich users yet.') }}
				</p>
				<ul v-else class="album-share-dialog__member-list">
					<li v-for="member in sharedMembers" :key="member.user.id" class="album-share-dialog__member">
						<div class="album-share-dialog__member-info">
							<span class="album-share-dialog__member-name">{{ member.user.name || member.user.email }}</span>
							<span v-if="member.user.name && member.user.email" class="album-share-dialog__member-email">{{ member.user.email }}</span>
						</div>
						<div class="album-share-dialog__member-actions">
							<NcSelect
								:model-value="roleOptionFor(member.role)"
								class="album-share-dialog__role-select album-share-dialog__role-select--compact"
								:options="roleOptions"
								label="label"
								:clearable="false"
								:searchable="false"
								:append-to-body="false"
								:input-label="t('integration_immich', 'Role for {name}', { name: member.user.name || member.user.email })"
								:disabled="busyMemberId === member.user.id"
								@update:model-value="opt => opt && opt.value !== member.role && changeMemberRole(member.user.id, opt.value)" />
							<NcButton
								variant="tertiary"
								:aria-label="t('integration_immich', 'Remove {name}', { name: member.user.name || member.user.email })"
								:title="t('integration_immich', 'Remove member')"
								:disabled="busyMemberId === member.user.id"
								@click="removeMember(member.user.id)">
								<template #icon>
									<NcLoadingIcon v-if="busyMemberId === member.user.id" :size="18" />
									<AccountRemoveIcon v-else :size="18" />
								</template>
							</NcButton>
						</div>
					</li>
				</ul>
			</div>

			<!-- Tab 2: Public links -->
			<div v-else class="album-share-dialog__panel" role="tabpanel">
				<NcNoteCard v-if="linksError" type="error">
					{{ linksError }}
				</NcNoteCard>

				<div class="album-share-dialog__links-header">
					<span class="album-share-dialog__links-subtitle">
						{{ t('integration_immich', 'Create one or more public links for this album with individual permissions.') }}
					</span>
					<NcButton variant="primary" @click="openCreateLink">
						<template #icon>
							<PlusIcon :size="20" />
						</template>
						{{ t('integration_immich', 'Create public link') }}
					</NcButton>
				</div>

				<NcLoadingIcon v-if="loadingLinks" :size="32" class="album-share-dialog__loading" />
				<p v-else-if="albumLinks.length === 0 && !linksError" class="album-share-dialog__empty-hint">
					{{ t('integration_immich', 'No public links exist for this album yet.') }}
				</p>
				<ul v-else class="album-share-dialog__link-list">
					<li v-for="link in albumLinks" :key="link.id" class="album-share-dialog__link-item">
						<div class="album-share-dialog__link-info">
							<span class="album-share-dialog__link-title">
								{{ link.description || (link.slug ? `/s/${link.slug}` : t('integration_immich', 'Public link')) }}
							</span>
							<span class="album-share-dialog__link-meta">
								<span :class="{ 'album-share-dialog__link-expired': isSharedLinkExpired(link) }">
									{{ isSharedLinkExpired(link)
										? t('integration_immich', 'Expired')
										: (link.expiresAt
											? t('integration_immich', 'Expires {date}', { date: formatDate(link.expiresAt) })
											: t('integration_immich', 'Never expires')) }}
								</span>
								<template v-if="link.hasPassword"> · {{ t('integration_immich', 'Password') }}</template>
								<template v-if="link.allowDownload !== false"> · {{ t('integration_immich', 'Download') }}</template>
								<template v-if="link.allowUpload"> · {{ t('integration_immich', 'Upload') }}</template>
							</span>
						</div>
						<div class="album-share-dialog__link-actions">
							<NcButton
								variant="tertiary"
								:title="t('integration_immich', 'Copy link')"
								:aria-label="t('integration_immich', 'Copy link')"
								@click="copyLink(link)">
								<template #icon>
									<ContentCopyIcon :size="18" />
								</template>
							</NcButton>
							<NcButton
								variant="tertiary"
								:title="t('integration_immich', 'Edit')"
								:aria-label="t('integration_immich', 'Edit')"
								@click="openEditLink(link)">
								<template #icon>
									<PencilIcon :size="18" />
								</template>
							</NcButton>
							<NcButton
								variant="tertiary"
								:title="t('integration_immich', 'Delete')"
								:aria-label="t('integration_immich', 'Delete')"
								:disabled="deletingLinkId === link.id"
								@click="confirmDeleteLink(link)">
								<template #icon>
									<NcLoadingIcon v-if="deletingLinkId === link.id" :size="18" />
									<DeleteOutlineIcon v-else :size="18" />
								</template>
							</NcButton>
						</div>
					</li>
				</ul>
			</div>
		</div>

		<template #actions>
			<NcButton variant="tertiary" @click="emit('close')">
				{{ t('integration_immich', 'Close') }}
			</NcButton>
		</template>
	</NcDialog>

	<SharedLinkDialog
		v-if="showLinkDialog"
		:link="editingLink"
		type="ALBUM"
		:album-id="album.id"
		:public-base-url="publicBaseUrl"
		@close="showLinkDialog = false"
		@created="onLinkChanged"
		@updated="onLinkChanged" />

	<NcDialog
		v-if="linkToDelete"
		:name="t('integration_immich', 'Delete share link')"
		@closing="linkToDelete = null">
		<p style="padding: 8px 0;">
			{{ t('integration_immich', 'Are you sure you want to revoke this public share link? Anyone with the link will immediately lose access.') }}
		</p>
		<template #actions>
			<NcButton variant="tertiary" @click="linkToDelete = null">
				{{ t('integration_immich', 'Cancel') }}
			</NcButton>
			<NcButton variant="error" :disabled="Boolean(deletingLinkId)" @click="executeDeleteLink">
				{{ t('integration_immich', 'Delete') }}
			</NcButton>
		</template>
	</NcDialog>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import {
	NcButton,
	NcDialog,
	NcLoadingIcon,
	NcNoteCard,
	NcSelect,
} from '@nextcloud/vue'
import { translate as t } from '@nextcloud/l10n'
import { showSuccess, showError } from '@nextcloud/dialogs'
import AccountMultipleIcon from 'vue-material-design-icons/AccountMultiple.vue'
import AccountPlusIcon from 'vue-material-design-icons/AccountPlus.vue'
import AccountRemoveIcon from 'vue-material-design-icons/AccountRemove.vue'
import ContentCopyIcon from 'vue-material-design-icons/ContentCopy.vue'
import DeleteOutlineIcon from 'vue-material-design-icons/DeleteOutline.vue'
import LinkVariantIcon from 'vue-material-design-icons/LinkVariant.vue'
import PencilIcon from 'vue-material-design-icons/Pencil.vue'
import PlusIcon from 'vue-material-design-icons/Plus.vue'
import SharedLinkDialog from './SharedLinkDialog.vue'
import {
	addAlbumUsers,
	deleteSharedLink,
	getSharedLinks,
	getUsers,
	removeAlbumUser,
	updateAlbumUserRole,
} from '../services/api.js'
import {
	buildSharedLinkUrl,
	copyTextToClipboard,
	formatSharingError,
	isSharedLinkExpired,
} from '../services/sharing.js'

const props = defineProps({
	album: {
		type: Object,
		required: true,
	},
	currentUserId: {
		type: String,
		default: '',
	},
})

const emit = defineEmits(['close', 'updated'])

const activeTab = ref('users')

// --- Immich users tab ---
const allUsers = ref([])
const loadingUsers = ref(false)
const usersError = ref('')
const roleOptions = [
	{ value: 'viewer', label: t('integration_immich', 'Viewer') },
	{ value: 'editor', label: t('integration_immich', 'Editor') },
]
const inviteRoleOption = ref(roleOptions[0])
const selectedUsers = ref([])
const inviting = ref(false)
const busyMemberId = ref(null)

function roleOptionFor(role) {
	return roleOptions.find(o => o.value === role) || roleOptions[0]
}

// Exclude the album owner (Immich v3 puts the owner in albumUsers with role === 'owner')
const sharedMembers = computed(() => {
	const list = props.album?.albumUsers || []
	return list.filter(m => m?.user?.id && m.role !== 'owner' && m.user.id !== props.album?.ownerId)
})

const existingMemberIds = computed(() => {
	const ids = new Set()
	if (props.album?.ownerId) ids.add(props.album.ownerId)
	if (props.album?.owner?.id) ids.add(props.album.owner.id)
	if (props.currentUserId) ids.add(props.currentUserId)
	for (const m of props.album?.albumUsers || []) {
		if (m?.user?.id) ids.add(m.user.id)
	}
	return ids
})

const availableUserOptions = computed(() =>
	allUsers.value
		.filter(u => u?.id && !existingMemberIds.value.has(u.id))
		.map(u => ({
			...u,
			displayLabel: u.name && u.email ? `${u.name} (${u.email})` : (u.name || u.email || u.id),
		})),
)

async function loadUsers() {
	loadingUsers.value = true
	usersError.value = ''
	try {
		const res = await getUsers()
		allUsers.value = Array.isArray(res.data) ? res.data : []
	} catch (e) {
		usersError.value = formatSharingError(e, t('integration_immich', 'Could not load Immich users'))
	} finally {
		loadingUsers.value = false
	}
}

async function inviteSelectedUsers() {
	if (selectedUsers.value.length === 0 || inviting.value) return
	inviting.value = true
	usersError.value = ''
	try {
		const albumUsers = selectedUsers.value.map(u => ({
			userId: u.id,
			role: inviteRoleOption.value?.value || 'viewer',
		}))
		await addAlbumUsers(props.album.id, albumUsers)
		selectedUsers.value = []
		showSuccess(t('integration_immich', 'Users added to album'))
		emit('updated')
	} catch (e) {
		const msg = formatSharingError(e, t('integration_immich', 'Could not add users to album'))
		usersError.value = msg
		showError(msg)
	} finally {
		inviting.value = false
	}
}

async function changeMemberRole(userId, role) {
	busyMemberId.value = userId
	usersError.value = ''
	try {
		await updateAlbumUserRole(props.album.id, userId, role)
		showSuccess(t('integration_immich', 'Member role updated'))
		emit('updated')
	} catch (e) {
		const msg = formatSharingError(e, t('integration_immich', 'Could not update member role'))
		usersError.value = msg
		showError(msg)
	} finally {
		busyMemberId.value = null
	}
}

async function removeMember(userId) {
	busyMemberId.value = userId
	usersError.value = ''
	try {
		await removeAlbumUser(props.album.id, userId)
		showSuccess(t('integration_immich', 'Member removed from album'))
		emit('updated')
	} catch (e) {
		const msg = formatSharingError(e, t('integration_immich', 'Could not remove member from album'))
		usersError.value = msg
		showError(msg)
	} finally {
		busyMemberId.value = null
	}
}

// --- Public links tab ---
const albumLinks = ref([])
const publicBaseUrl = ref('')
const loadingLinks = ref(false)
const linksError = ref('')
const showLinkDialog = ref(false)
const editingLink = ref(null)
const linkToDelete = ref(null)
const deletingLinkId = ref(null)

async function loadAlbumLinks() {
	loadingLinks.value = true
	linksError.value = ''
	try {
		const res = await getSharedLinks(props.album.id)
		publicBaseUrl.value = res.data?.publicBaseUrl || ''
		const rawLinks = Array.isArray(res.data?.links) ? res.data.links : []
		// Filter client-side as well in case an older Immich version ignores the albumId query param
		albumLinks.value = rawLinks.filter(l => l.type === 'ALBUM' && (l.album?.id === props.album.id || l.albumId === props.album.id))
	} catch (e) {
		linksError.value = formatSharingError(e, t('integration_immich', 'Could not load public links'))
	} finally {
		loadingLinks.value = false
	}
}

function openCreateLink() {
	editingLink.value = null
	showLinkDialog.value = true
}

function openEditLink(link) {
	editingLink.value = link
	showLinkDialog.value = true
}

function onLinkChanged() {
	loadAlbumLinks()
	emit('updated')
}

async function copyLink(link) {
	const url = buildSharedLinkUrl(link, publicBaseUrl.value)
	if (!url) return
	try {
		await copyTextToClipboard(url)
		showSuccess(t('integration_immich', 'Share link copied to clipboard'))
	} catch {
		showError(t('integration_immich', 'Could not copy link to clipboard'))
	}
}

function confirmDeleteLink(link) {
	linkToDelete.value = link
}

async function executeDeleteLink() {
	if (!linkToDelete.value) return
	const id = linkToDelete.value.id
	deletingLinkId.value = id
	try {
		await deleteSharedLink(id)
		linkToDelete.value = null
		showSuccess(t('integration_immich', 'Share link deleted'))
		await loadAlbumLinks()
		emit('updated')
	} catch (e) {
		const msg = formatSharingError(e, t('integration_immich', 'Could not delete share link'))
		linksError.value = msg
		showError(msg)
	} finally {
		deletingLinkId.value = null
	}
}

function formatDate(iso) {
	try {
		return new Date(iso).toLocaleDateString()
	} catch {
		return iso
	}
}

onMounted(() => {
	loadUsers()
	loadAlbumLinks()
})
</script>

<style scoped>
.album-share-dialog {
	display: flex;
	flex-direction: column;
	gap: 16px;
	padding: 4px 0;
	min-width: 460px;
}

.album-share-dialog__tabs {
	display: flex;
	gap: 8px;
	border-bottom: 1px solid var(--color-border);
	padding-bottom: 10px;
}

.album-share-dialog__panel {
	display: flex;
	flex-direction: column;
	gap: 12px;
}

.album-share-dialog__invite {
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.album-share-dialog__invite-controls {
	display: flex;
	align-items: center;
	gap: 8px;
	justify-content: flex-end;
}

.album-share-dialog__user-select {
	width: 100%;
}

.album-share-dialog__role-select {
	min-width: 150px;
}

.album-share-dialog__role-select--compact {
	min-width: 140px;
}

.album-share-dialog__section-title {
	margin: 4px 0 0;
	font-size: 14px;
	font-weight: 600;
}

.album-share-dialog__member-list,
.album-share-dialog__link-list {
	list-style: none;
	margin: 0;
	padding: 0;
	display: flex;
	flex-direction: column;
	gap: 8px;
}

.album-share-dialog__member,
.album-share-dialog__link-item {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 10px;
	padding: 8px 10px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large);
}

.album-share-dialog__member-info,
.album-share-dialog__link-info {
	display: flex;
	flex-direction: column;
	gap: 4px;
	min-width: 0;
}

.album-share-dialog__member-name,
.album-share-dialog__link-title {
	font-weight: 600;
	font-size: 14px;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.album-share-dialog__member-email {
	font-size: 12px;
	color: var(--color-text-light);
}

.album-share-dialog__member-actions,
.album-share-dialog__link-actions {
	display: flex;
	align-items: center;
	gap: 4px;
	flex-shrink: 0;
}

.album-share-dialog__links-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	flex-wrap: wrap;
}

.album-share-dialog__links-subtitle {
	font-size: 13px;
	color: var(--color-text-light);
}

.album-share-dialog__link-meta {
	font-size: 12px;
	color: var(--color-text-maxcontrast);
}

.album-share-dialog__link-expired {
	color: var(--color-error);
	font-weight: 600;
}

.album-share-dialog__empty-hint {
	margin: 4px 0;
	font-size: 13px;
	color: var(--color-text-light);
}

.album-share-dialog__loading {
	margin: 16px auto;
}

@media (max-width: 560px) {
	.album-share-dialog {
		min-width: 0;
	}

	.album-share-dialog__member,
	.album-share-dialog__link-item {
		flex-direction: column;
		align-items: stretch;
	}

	.album-share-dialog__member-actions,
	.album-share-dialog__link-actions {
		justify-content: flex-end;
	}
}
</style>
