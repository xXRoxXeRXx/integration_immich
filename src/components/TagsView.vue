<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div class="tags-view">
		<div class="tags-view__inner">
		<NcLoadingIcon v-if="tagsStore.loading && !tagsStore.loaded"
			:size="64"
			class="tags-view__loading" />

		<NcEmptyContent v-else-if="tagsStore.error"
			:name="t('integration_immich', 'Tags could not be loaded')"
			:description="errorDescription">
			<template #icon>
				<AlertIcon :size="64" />
			</template>
			<template #action>
				<NcButton variant="primary" @click="tagsStore.fetchTags({ force: true })">
					{{ t('integration_immich', 'Try again') }}
				</NcButton>
			</template>
		</NcEmptyContent>

		<NcEmptyContent v-else-if="tagsStore.tags.length === 0"
			:name="t('integration_immich', 'No tags')"
			:description="t('integration_immich', 'Your Immich library does not contain any tags yet.')">
			<template #icon>
				<TagMultipleOutlineIcon :size="64" />
			</template>
			<template v-if="tagsStore.capabilities.canCreate" #action>
				<NcButton variant="primary" @click="openCreateDialog()">
					<template #icon>
						<PlusIcon :size="20" />
					</template>
					{{ t('integration_immich', 'New tag') }}
				</NcButton>
			</template>
		</NcEmptyContent>

		<template v-else>
			<div class="tags-view__toolbar">
				<NcTextField v-model="searchQuery"
					class="tags-view__search"
					:label="t('integration_immich', 'Filter tags')"
					:placeholder="t('integration_immich', 'Filter tags …')"
					:show-trailing-button="searchQuery !== ''"
					trailing-button-icon="close"
					@trailing-button-click="searchQuery = ''" />
				<NcButton v-if="tagsStore.capabilities.canCreate"
					variant="primary"
					class="tags-view__new-btn"
					@click="openCreateDialog()">
					<template #icon>
						<PlusIcon :size="20" />
					</template>
					{{ t('integration_immich', 'New tag') }}
				</NcButton>
			</div>

			<NcEmptyContent v-if="visibleRows.length === 0"
				:name="t('integration_immich', 'No matching tags')"
				:description="t('integration_immich', 'Try a different tag name.')">
				<template #icon>
					<MagnifyIcon :size="64" />
				</template>
			</NcEmptyContent>

			<div v-else
				class="tags-view__tree"
				role="tree"
				:aria-label="t('integration_immich', 'Tags')">
				<div v-for="row in visibleRows"
					:key="row.node.id"
					class="tags-view__item"
					role="treeitem"
					:data-tag-id="row.node.id"
					:aria-level="row.depth + 1"
					:aria-expanded="row.hasChildren ? String(row.isExpanded) : undefined"
					:style="{ paddingLeft: `${row.depth * 24}px` }">
					<NcButton v-if="row.hasChildren"
						variant="tertiary-no-background"
						class="tags-view__toggle"
						:aria-label="row.isExpanded
							? t('integration_immich', 'Collapse {name}', { name: row.node.name })
							: t('integration_immich', 'Expand {name}', { name: row.node.name })"
						@click.stop="toggleExpand(row.node.id)">
						<template #icon>
							<ChevronDownIcon v-if="row.isExpanded" :size="20" />
							<ChevronRightIcon v-else :size="20" />
						</template>
					</NcButton>
					<span v-else class="tags-view__toggle-spacer" aria-hidden="true" />

					<NcListItem
						class="tags-view__list-item"
						:name="row.node.name"
						:to="{ name: 'tag-detail', params: { id: row.node.id } }"
						:compact="true"
						:force-menu="true"
						:actions-aria-label="t('integration_immich', 'Tag actions')">
						<template #icon>
							<span class="tags-view__dot"
								:class="{ 'tags-view__dot--neutral': !row.node.color }"
								:style="row.node.color ? { backgroundColor: row.node.color } : null"
								aria-hidden="true" />
						</template>
						<template v-if="searchQuery.trim() && row.node.value !== row.node.name" #subname>
							<span class="tags-view__path">{{ row.node.value }}</span>
						</template>
						<template v-if="hasRowActions" #actions>
							<NcActionButton v-if="tagsStore.capabilities.canCreate" @click="openCreateDialog(row.node)">
								<template #icon>
									<PlusIcon :size="20" />
								</template>
								{{ t('integration_immich', 'Create sub-tag') }}
							</NcActionButton>
							<NcActionButton v-if="tagsStore.capabilities.canUpdate" @click="openEditDialog(row.node)">
								<template #icon>
									<PencilIcon :size="20" />
								</template>
								{{ t('integration_immich', 'Edit') }}
							</NcActionButton>
							<NcActionButton v-if="tagsStore.capabilities.canDelete" @click="openDeleteDialog(row.node)">
								<template #icon>
									<DeleteIcon :size="20" />
								</template>
								{{ t('integration_immich', 'Delete') }}
							</NcActionButton>
						</template>
					</NcListItem>
				</div>
			</div>
		</template>

		<TagManagementDialogs
			:mode="dialogMode"
			:target-tag="dialogTag"
			@close="closeDialog" />
		</div>
	</div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { NcActionButton, NcButton, NcEmptyContent, NcListItem, NcLoadingIcon, NcTextField } from '@nextcloud/vue'
import { translate as t } from '@nextcloud/l10n'
import AlertIcon from 'vue-material-design-icons/Alert.vue'
import ChevronDownIcon from 'vue-material-design-icons/ChevronDown.vue'
import ChevronRightIcon from 'vue-material-design-icons/ChevronRight.vue'
import DeleteIcon from 'vue-material-design-icons/Delete.vue'
import MagnifyIcon from 'vue-material-design-icons/Magnify.vue'
import PencilIcon from 'vue-material-design-icons/Pencil.vue'
import PlusIcon from 'vue-material-design-icons/Plus.vue'
import TagMultipleOutlineIcon from 'vue-material-design-icons/TagMultipleOutline.vue'
import TagManagementDialogs from './TagManagementDialogs.vue'
import { useTagsStore } from '../store/tags.js'
import { useTagTree } from '../composables/useTagTree.js'

const tagsStore = useTagsStore()

const { searchQuery, visibleRows, toggleExpand } = useTagTree(() => tagsStore.tree)
const dialogMode = ref(null)
const dialogTag = ref(null)

const hasRowActions = computed(() => (
	tagsStore.capabilities.canCreate
	|| tagsStore.capabilities.canUpdate
	|| tagsStore.capabilities.canDelete
))

const errorDescription = computed(() => {
	if (tagsStore.missingPermission === 'tag.read') {
		return t('integration_immich', 'Your Immich API key lacks the permission “tag.read”. Add it to the key in Immich (Account Settings → API Keys).')
	}
	return tagsStore.error || ''
})

function openCreateDialog(parentTag = null) {
	dialogTag.value = parentTag
	dialogMode.value = 'create'
}

function openEditDialog(tag) {
	dialogTag.value = tag
	dialogMode.value = 'edit'
}

function openDeleteDialog(tag) {
	dialogTag.value = tag
	dialogMode.value = 'delete'
}

function closeDialog() {
	dialogMode.value = null
	dialogTag.value = null
}

onMounted(() => {
	tagsStore.fetchTags()
})
</script>

<style scoped>
.tags-view {
	height: 100%;
	overflow-y: auto;
	box-sizing: border-box;
	padding: 20px 24px 32px;
}

.tags-view__inner {
	max-width: 960px;
}

.tags-view__loading {
	margin: 64px auto;
	display: block;
}

.tags-view__toolbar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	flex-wrap: wrap;
	gap: 12px;
	margin-bottom: 16px;
}

.tags-view__new-btn {
	flex-shrink: 0;
}

.tags-view__row-actions {
	flex-shrink: 0;
	padding-right: 4px;
}

.tags-view__search {
	max-width: 360px;
	flex: 1 1 auto;
}

.tags-view__tree {
	list-style: none;
	margin: 0;
	padding: 0;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large);
	background: var(--color-main-background);
	overflow: hidden;
}

.tags-view__item {
	display: flex;
	align-items: center;
	min-height: 44px;
	border-bottom: 1px solid var(--color-border);
	transition: background-color 120ms ease;
}

.tags-view__item:last-child {
	border-bottom: none;
}

.tags-view__item:hover {
	background: var(--color-background-hover);
}

.tags-view__toggle-spacer {
	width: 44px;
	height: 44px;
	flex: 0 0 44px;
	display: inline-flex;
	align-items: center;
	justify-content: center;
}

.tags-view__toggle {
	flex: 0 0 auto;
}

.tags-view__list-item {
	flex: 1 1 auto;
	min-width: 0;
}

.tags-view__dot {
	width: 12px;
	height: 12px;
	border-radius: 50%;
	display: inline-block;
	border: 1px solid rgba(0, 0, 0, 0.12);
}

.tags-view__dot--neutral {
	background-color: var(--color-text-maxcontrast);
	opacity: 0.45;
	border-color: transparent;
}

.tags-view__path {
	color: var(--color-text-maxcontrast);
	font-size: 0.875rem;
}
</style>
