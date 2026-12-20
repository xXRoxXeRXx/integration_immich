<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<NcAppNavigation>
		<NcAppNavigationList>
			<NcAppNavigationItem :name="t('integration_immich', 'Search')"
				:to="{ name: 'search' }"
				:active="$route.name === 'search'">
				<template #icon>
					<MagnifyIcon :size="20" />
				</template>
			</NcAppNavigationItem>
			<NcAppNavigationSpacer class="immich-navigation__spacer" />
			<NcAppNavigationItem :name="t('integration_immich', 'All media')"
				:to="{ name: allMediaTargetRoute }"
				:active="isAllMediaRoute($route)">
				<template #icon>
					<ImageIcon :size="20" />
				</template>
			</NcAppNavigationItem>
			<NcAppNavigationItem :name="t('integration_immich', 'Explore')"
				:to="{ name: 'explore' }"
				:active="$route.name === 'explore' || $route.name === 'places'">
				<template #icon>
					<CompassIcon :size="20" />
				</template>
			</NcAppNavigationItem>
			<NcAppNavigationItem :name="t('integration_immich', 'Map')"
				:to="{ name: 'map' }"
				:active="$route.name === 'map'">
				<template #icon>
					<MapIcon :size="20" />
				</template>
			</NcAppNavigationItem>
			<NcAppNavigationItem :name="t('integration_immich', 'Memories')"
				:to="{ name: 'memories' }"
				:active="$route.name === 'memories'">
				<template #icon>
					<HistoryIcon :size="20" />
				</template>
			</NcAppNavigationItem>
			<NcAppNavigationItem :name="t('integration_immich', 'People')"
				:to="{ name: 'people' }"
				:active="$route.name === 'people' || $route.name === 'person-detail'">
				<template #icon>
					<AccountGroupIcon :size="20" />
				</template>
			</NcAppNavigationItem>
			<NcAppNavigationItem :name="t('integration_immich', 'Shared with me')"
				:to="{ name: 'partners' }"
				:active="$route.name === 'partners' || $route.name === 'partner-detail'">
				<template #icon>
					<AccountMultipleIcon :size="20" />
				</template>
			</NcAppNavigationItem>
			<NcAppNavigationItem :name="t('integration_immich', 'Shared links')"
				:to="{ name: 'shared-links' }"
				:active="$route.name === 'shared-links'">
				<template #icon>
					<LinkVariantIcon :size="20" />
				</template>
			</NcAppNavigationItem>
			<NcAppNavigationSpacer class="immich-navigation__spacer" />
			<NcAppNavigationItem :name="t('integration_immich', 'Favorites')"
				:to="{ name: 'favorites' }"
				:active="$route.name === 'favorites'">
				<template #icon>
					<HeartIcon :size="20" />
				</template>
			</NcAppNavigationItem>
			<NcAppNavigationItem :name="t('integration_immich', 'Albums')"
				:to="{ name: 'albums' }"
				:active="$route.name === 'albums' || $route.name === 'album-detail'">
				<template #icon>
					<FolderIcon :size="20" />
				</template>
			</NcAppNavigationItem>
			<NcAppNavigationItem :name="t('integration_immich', 'Recently added')"
				:to="{ name: 'recently-added' }"
				:active="$route.name === 'recently-added'">
				<template #icon>
					<ClockOutlineIcon :size="20" />
				</template>
			</NcAppNavigationItem>
			<NcAppNavigationItem :name="t('integration_immich', 'Folders')"
				:to="{ name: 'folders' }"
				:active="$route.name === 'folders'">
				<template #icon>
					<FolderTreeIcon :size="20" />
				</template>
			</NcAppNavigationItem>
			<NcAppNavigationItem :name="t('integration_immich', 'Tags')"
				:to="{ name: 'tags' }"
				:active="$route.name === 'tags' || $route.name === 'tag-detail'">
				<template #icon>
					<TagMultipleOutlineIcon :size="20" />
				</template>
			</NcAppNavigationItem>
			<NcAppNavigationItem :name="t('integration_immich', 'Archive')"
				:to="{ name: 'archive' }"
				:active="$route.name === 'archive'">
				<template #icon>
					<ArchiveIcon :size="20" />
				</template>
			</NcAppNavigationItem>
			<NcAppNavigationItem :name="t('integration_immich', 'Locked Folder')"
				:to="{ name: 'locked' }"
				:active="$route.name === 'locked'">
				<template #icon>
					<LockIcon :size="20" />
				</template>
			</NcAppNavigationItem>
			<NcAppNavigationItem :name="t('integration_immich', 'Trash')"
				:to="{ name: 'trash' }"
				:active="$route.name === 'trash'">
				<template #icon>
					<DeleteIcon :size="20" />
				</template>
			</NcAppNavigationItem>
		</NcAppNavigationList>

		<!-- Footer: link to Immich instance -->
		<template #footer>
			<NcAppNavigationItem v-if="immichUrl"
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
import { computed } from 'vue'
import { getActivePinia } from 'pinia'
import { loadState } from '@nextcloud/initial-state'
import { NcAppNavigation, NcAppNavigationList, NcAppNavigationItem, NcAppNavigationSpacer } from '@nextcloud/vue'
import { translate as t } from '@nextcloud/l10n'
import { useImmichStore } from '../store/immich.js'
import { readBrowseMode } from '../services/browseMode.js'

import ImageIcon from 'vue-material-design-icons/ImageFrame.vue'
import HeartIcon from 'vue-material-design-icons/HeartOutline.vue'
import ArchiveIcon from 'vue-material-design-icons/ArchiveOutline.vue'
import LockIcon from 'vue-material-design-icons/LockOutline.vue'
import FolderIcon from 'vue-material-design-icons/ViewGalleryOutline.vue'
import ClockOutlineIcon from 'vue-material-design-icons/ClockOutline.vue'
import FolderTreeIcon from 'vue-material-design-icons/FolderOutline.vue'
import TagMultipleOutlineIcon from 'vue-material-design-icons/TagMultipleOutline.vue'
import AccountGroupIcon from 'vue-material-design-icons/FaceWomanShimmerOutline.vue'
import AccountMultipleIcon from 'vue-material-design-icons/AccountMultiple.vue'
import LinkVariantIcon from 'vue-material-design-icons/LinkVariant.vue'
import HistoryIcon from 'vue-material-design-icons/History.vue'
import MapIcon from 'vue-material-design-icons/MapOutline.vue'
import CompassIcon from 'vue-material-design-icons/Telescope.vue'
import DeleteIcon from 'vue-material-design-icons/DeleteOutline.vue'
import MagnifyIcon from 'vue-material-design-icons/Magnify.vue'
import OpenInNewIcon from 'vue-material-design-icons/OpenInNew.vue'

const config = loadState('integration_immich', 'user-config', {})
const rawUrl = config?.server_url || ''
const immichUrl = rawUrl.startsWith('http://') || rawUrl.startsWith('https://') ? rawUrl : ''

const ALL_MEDIA_ROUTE_NAMES = new Set(['timeline', 'years', 'years-months', 'years-month'])
const store = getActivePinia() ? useImmichStore() : null
const allMediaTargetRoute = computed(() => (
	(store ? store.browseMode : readBrowseMode()) === 'years' ? 'years' : 'timeline'
))
function isAllMediaRoute(route) {
	return ALL_MEDIA_ROUTE_NAMES.has(route?.name)
		|| route?.path === '/years'
		|| Boolean(route?.path?.startsWith('/years/'))
}
</script>

<style scoped>
/* Half the default gap (22px) between the groups of menu entries.
   Both classes, to win over the component's own scoped rule. */
.immich-navigation__spacer.app-navigation-spacer {
	height: 11px;
}
</style>
