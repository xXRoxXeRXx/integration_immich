<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<NcAppNavigation>
		<NcAppNavigationList>
			<NcAppNavigationItem :name="t('integration_immich', 'Search')"
				:to="{ name: 'search' }" icon="icon-immich-search"
				:active="$route.name === 'search'">
				<template #icon>
					<MagnifyIcon :size="20" />
				</template>
			</NcAppNavigationItem>
			<NcAppNavigationItem :name="t('integration_immich', 'All media')"
				:to="{ name: 'timeline' }" icon="icon-immich-timeline"
				:active="$route.name === 'timeline'">
				<template #icon>
					<ImageIcon :size="20" />
				</template>
			</NcAppNavigationItem>

			<!-- Media: the filtered timeline views -->
			<NcAppNavigationItem :name="t('integration_immich', 'Media')"
				icon="icon-immich-media" allow-collapse
				:open="mediaOpen" @update:open="mediaOpen = $event">
				<template #icon>
					<MediaIcon :size="20" />
				</template>
				<NcAppNavigationItem :name="t('integration_immich', 'Photos')"
					:to="{ name: 'photos' }" icon="icon-immich-photos"
					:active="$route.name === 'photos'">
					<template #icon>
						<PhotosIcon :size="20" />
					</template>
				</NcAppNavigationItem>
				<NcAppNavigationItem :name="t('integration_immich', 'Videos')"
					:to="{ name: 'videos' }" icon="icon-immich-videos"
					:active="$route.name === 'videos'">
					<template #icon>
						<VideoIcon :size="20" />
					</template>
				</NcAppNavigationItem>
				<NcAppNavigationItem :name="t('integration_immich', 'Favorites')"
					:to="{ name: 'favorites' }" icon="icon-immich-favorites"
					:active="$route.name === 'favorites'">
					<template #icon>
						<HeartIcon :size="20" />
					</template>
				</NcAppNavigationItem>
				<NcAppNavigationItem :name="t('integration_immich', 'Archive')"
					:to="{ name: 'archive' }" icon="icon-immich-archive"
					:active="$route.name === 'archive'">
					<template #icon>
						<ArchiveIcon :size="20" />
					</template>
				</NcAppNavigationItem>
				<NcAppNavigationItem :name="t('integration_immich', 'Locked Folder')"
					:to="{ name: 'locked' }" icon="icon-immich-locked"
					:active="$route.name === 'locked'">
					<template #icon>
						<LockIcon :size="20" />
					</template>
				</NcAppNavigationItem>
				<NcAppNavigationItem :name="t('integration_immich', 'Trash')"
					:to="{ name: 'trash' }" icon="icon-immich-trash"
					:active="$route.name === 'trash'">
					<template #icon>
						<DeleteIcon :size="20" />
					</template>
				</NcAppNavigationItem>
			</NcAppNavigationItem>

			<!-- Collections: albums, folders, people -->
			<NcAppNavigationItem :name="t('integration_immich', 'Collections')"
				icon="icon-immich-collections" allow-collapse
				:open="collectionsOpen" @update:open="collectionsOpen = $event">
				<template #icon>
					<CollectionsIcon :size="20" />
				</template>
				<NcAppNavigationItem :name="t('integration_immich', 'Albums')"
					:to="{ name: 'albums' }" icon="icon-immich-albums"
					:active="$route.name === 'albums' || $route.name === 'album-detail'">
					<template #icon>
						<FolderIcon :size="20" />
					</template>
				</NcAppNavigationItem>
				<NcAppNavigationItem :name="t('integration_immich', 'Folders')"
					:to="{ name: 'folders' }" icon="icon-immich-folders"
					:active="$route.name === 'folders'">
					<template #icon>
						<FolderTreeIcon :size="20" />
					</template>
				</NcAppNavigationItem>
				<NcAppNavigationItem :name="t('integration_immich', 'People')"
					:to="{ name: 'people' }" icon="icon-immich-people"
					:active="$route.name === 'people' || $route.name === 'person-detail'">
					<template #icon>
						<AccountGroupIcon :size="20" />
					</template>
				</NcAppNavigationItem>
				<NcAppNavigationItem :name="t('integration_immich', 'Shared with me')"
					:to="{ name: 'partners' }" icon="icon-immich-partners"
					:active="$route.name === 'partners' || $route.name === 'partner-detail'">
					<template #icon>
						<AccountMultipleIcon :size="20" />
					</template>
				</NcAppNavigationItem>
			</NcAppNavigationItem>

			<!-- Discover: map, place explorer, memories -->
			<NcAppNavigationItem :name="t('integration_immich', 'Discover')"
				icon="icon-immich-places" allow-collapse
				:open="discoverOpen" @update:open="discoverOpen = $event">
				<template #icon>
					<DiscoverIcon :size="20" />
				</template>
				<NcAppNavigationItem :name="t('integration_immich', 'Map')"
					:to="{ name: 'map' }" icon="icon-immich-map"
					:active="$route.name === 'map'">
					<template #icon>
						<MapIcon :size="20" />
					</template>
				</NcAppNavigationItem>
				<NcAppNavigationItem :name="t('integration_immich', 'Explore')"
					:to="{ name: 'explore' }" icon="icon-immich-explore"
					:active="$route.name === 'explore' || $route.name === 'place-detail'">
					<template #icon>
						<CompassIcon :size="20" />
					</template>
				</NcAppNavigationItem>
				<NcAppNavigationItem :name="t('integration_immich', 'Memories')"
					:to="{ name: 'memories' }" icon="icon-immich-memories"
					:active="$route.name === 'memories'">
					<template #icon>
						<HistoryIcon :size="20" />
					</template>
				</NcAppNavigationItem>
			</NcAppNavigationItem>

			<!-- Administration: stacks, libraries, jobs -->
			<NcAppNavigationItem :name="t('integration_immich', 'Administration')"
				icon="icon-immich-admin" allow-collapse
				:open="adminOpen" @update:open="adminOpen = $event">
				<template #icon>
					<AdminIcon :size="20" />
				</template>
				<NcAppNavigationItem :name="t('integration_immich', 'Stacks')"
					:to="{ name: 'stacks' }" icon="icon-immich-stacks"
					:active="$route.name === 'stacks'">
					<template #icon>
						<LayersIcon :size="20" />
					</template>
				</NcAppNavigationItem>
				<NcAppNavigationItem :name="t('integration_immich', 'Libraries')"
					:to="{ name: 'libraries' }" icon="icon-immich-libraries"
					:active="$route.name === 'libraries'">
					<template #icon>
						<FolderOutlineIcon :size="20" />
					</template>
				</NcAppNavigationItem>
				<NcAppNavigationItem :name="t('integration_immich', 'Jobs')"
					:to="{ name: 'jobs' }" icon="icon-immich-jobs"
					:active="$route.name === 'jobs'">
					<template #icon>
						<CogIcon :size="20" />
					</template>
				</NcAppNavigationItem>
			</NcAppNavigationItem>
		</NcAppNavigationList>

		<!-- Footer: link to Immich instance -->
		<template #footer>
			<NcAppNavigationItem v-if="immichUrl" icon="icon-immich-open"
				:name="t('integration_immich', 'Open Immich')"
				:href="immichUrl"
				target="_blank"
				rel="noopener noreferrer">
				<template #icon>
					<OpenInNewIcon :size="20" />
				</template>
			</NcAppNavigationItem>
		</template>
	</NcAppNavigation>
</template>

<script setup>
import { ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { loadState } from '@nextcloud/initial-state'
import { NcAppNavigation, NcAppNavigationList, NcAppNavigationItem } from '@nextcloud/vue'
import { translate as t } from '@nextcloud/l10n'

import ImageIcon from 'vue-material-design-icons/ImageFrame.vue'
import PhotosIcon from 'vue-material-design-icons/ImageOutline.vue'
import VideoIcon from 'vue-material-design-icons/PlayCircleOutline.vue'
import HeartIcon from 'vue-material-design-icons/HeartOutline.vue'
import ArchiveIcon from 'vue-material-design-icons/ArchiveOutline.vue'
import LockIcon from 'vue-material-design-icons/LockOutline.vue'
import FolderIcon from 'vue-material-design-icons/ViewGalleryOutline.vue'
import FolderTreeIcon from 'vue-material-design-icons/FolderOutline.vue'
import AccountGroupIcon from 'vue-material-design-icons/FaceWomanShimmerOutline.vue'
import AccountMultipleIcon from 'vue-material-design-icons/AccountMultiple.vue'
import MapIcon from 'vue-material-design-icons/MapOutline.vue'
import CompassIcon from 'vue-material-design-icons/Telescope.vue'
import HistoryIcon from 'vue-material-design-icons/History.vue'
import DeleteIcon from 'vue-material-design-icons/Delete.vue'
import LayersIcon from 'vue-material-design-icons/LayersOutline.vue'
import MagnifyIcon from 'vue-material-design-icons/Magnify.vue'
import OpenInNewIcon from 'vue-material-design-icons/OpenInNew.vue'
import MediaIcon from 'vue-material-design-icons/ImageMultipleOutline.vue'
import CollectionsIcon from 'vue-material-design-icons/FolderOpenOutline.vue'
import DiscoverIcon from 'vue-material-design-icons/MapMarkerRadiusOutline.vue'
import AdminIcon from 'vue-material-design-icons/WrenchOutline.vue'
import FolderOutlineIcon from 'vue-material-design-icons/Bookshelf.vue'
import CogIcon from 'vue-material-design-icons/CogOutline.vue'

// Group open states: collapsed by default. A group opens automatically
// when one of its pages is active, so the current page stays visible.
const route = useRoute()
const mediaOpen = ref(false)
const collectionsOpen = ref(false)
const discoverOpen = ref(false)
const adminOpen = ref(false)

const GROUPS = {
	media: ['photos', 'videos', 'favorites', 'archive', 'locked', 'trash'],
	collections: ['albums', 'album-detail', 'folders', 'people', 'person-detail', 'partners', 'partner-detail'],
	discover: ['map', 'explore', 'place-detail', 'memories'],
	admin: ['stacks', 'libraries', 'jobs'],
}

function syncGroups() {
	const name = route.name
	if (GROUPS.media.includes(name)) mediaOpen.value = true
	if (GROUPS.collections.includes(name)) collectionsOpen.value = true
	if (GROUPS.discover.includes(name)) discoverOpen.value = true
	if (GROUPS.admin.includes(name)) adminOpen.value = true
}

watch(() => route.name, syncGroups, { immediate: true })

const config = loadState('integration_immich', 'user-config', {})
const rawUrl = config?.server_url || ''
const immichUrl = rawUrl.startsWith('http://') || rawUrl.startsWith('https://') ? rawUrl : ''
</script>
