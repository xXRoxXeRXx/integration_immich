<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div class="tags-view">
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
			</div>

			<NcEmptyContent v-if="visibleRows.length === 0"
				:name="t('integration_immich', 'No matching tags')"
				:description="t('integration_immich', 'Try a different tag name.')">
				<template #icon>
					<MagnifyIcon :size="64" />
				</template>
			</NcEmptyContent>

			<ul v-else
				class="tags-view__tree"
				role="tree"
				:aria-label="t('integration_immich', 'Tags')">
				<li v-for="row in visibleRows"
					:key="row.node.id"
					class="tags-view__item"
					role="treeitem"
					:data-tag-id="row.node.id"
					:aria-level="row.depth + 1"
					:aria-expanded="row.hasChildren ? String(row.isExpanded) : undefined"
					:style="{ paddingLeft: `${row.depth * 24}px` }">
					<button v-if="row.hasChildren"
						type="button"
						class="tags-view__toggle"
						:aria-label="row.isExpanded
							? t('integration_immich', 'Collapse {name}', { name: row.node.name })
							: t('integration_immich', 'Expand {name}', { name: row.node.name })"
						@click.stop="toggleExpand(row.node.id)">
						<ChevronDownIcon v-if="row.isExpanded" :size="20" />
						<ChevronRightIcon v-else :size="20" />
					</button>
					<span v-else class="tags-view__toggle-spacer" aria-hidden="true" />

					<button type="button"
						class="tags-view__row-button"
						@click="openTag(row.node)">
						<span class="tags-view__dot"
							:class="{ 'tags-view__dot--neutral': !row.node.color }"
							:style="row.node.color ? { backgroundColor: row.node.color } : null"
							aria-hidden="true" />
						<span class="tags-view__name">{{ row.node.name }}</span>
						<span v-if="searchQuery.trim() && row.node.value !== row.node.name"
							class="tags-view__path">
							{{ row.node.value }}
						</span>
					</button>
				</li>
			</ul>
		</template>
	</div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { NcButton, NcEmptyContent, NcLoadingIcon, NcTextField } from '@nextcloud/vue'
import { translate as t } from '@nextcloud/l10n'
import AlertIcon from 'vue-material-design-icons/Alert.vue'
import ChevronDownIcon from 'vue-material-design-icons/ChevronDown.vue'
import ChevronRightIcon from 'vue-material-design-icons/ChevronRight.vue'
import MagnifyIcon from 'vue-material-design-icons/Magnify.vue'
import TagMultipleOutlineIcon from 'vue-material-design-icons/TagMultipleOutline.vue'
import { useTagsStore } from '../store/tags.js'
import { filterTagTree, flattenVisibleTree } from '../services/tagTree.js'

const router = useRouter()
const tagsStore = useTagsStore()

const searchQuery = ref('')
const expandedIds = ref(new Set())

const filtered = computed(() => filterTagTree(tagsStore.tree, searchQuery.value))

const effectiveExpandedIds = computed(() => {
	if (!searchQuery.value.trim()) return expandedIds.value
	const combined = new Set(expandedIds.value)
	for (const id of filtered.value.autoExpandedIds) {
		combined.add(id)
	}
	return combined
})

const visibleRows = computed(() => flattenVisibleTree(filtered.value.nodes, effectiveExpandedIds.value))

const errorDescription = computed(() => {
	if (tagsStore.missingPermission === 'tag.read') {
		return t('integration_immich', 'Your Immich API key lacks the permission “tag.read”. Add it to the key in Immich (Account Settings → API Keys).')
	}
	return tagsStore.error || ''
})

function toggleExpand(tagId) {
	const next = new Set(expandedIds.value)
	if (next.has(tagId)) {
		next.delete(tagId)
	} else {
		next.add(tagId)
	}
	expandedIds.value = next
}

function openTag(tag) {
	if (router.hasRoute('tag-detail')) {
		router.push({ name: 'tag-detail', params: { id: tag.id } })
	} else {
		router.push({ name: 'search', query: { tag: tag.id } })
	}
}

onMounted(() => {
	tagsStore.fetchTags()
})
</script>

<style scoped>
.tags-view {
	padding: 20px 24px 32px;
	max-width: 960px;
}

.tags-view__loading {
	margin: 64px auto;
	display: block;
}

.tags-view__toolbar {
	display: flex;
	align-items: center;
	gap: 12px;
	margin-bottom: 16px;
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

.tags-view__toggle,
.tags-view__toggle-spacer {
	width: 36px;
	height: 36px;
	flex: 0 0 36px;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	margin-left: 4px;
}

.tags-view__toggle {
	border: none;
	background: transparent;
	color: var(--color-text-maxcontrast);
	border-radius: var(--border-radius-pill);
	cursor: pointer;
	padding: 0;
}

.tags-view__toggle:hover,
.tags-view__toggle:focus-visible {
	background: var(--color-background-dark);
	color: var(--color-main-text);
}

.tags-view__row-button {
	flex: 1 1 auto;
	min-width: 0;
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 10px 14px 10px 4px;
	border: none;
	background: transparent;
	color: var(--color-main-text);
	text-align: left;
	cursor: pointer;
	font: inherit;
}

.tags-view__row-button:focus-visible {
	outline: 2px solid var(--color-primary-element);
	outline-offset: -2px;
	border-radius: var(--border-radius);
}

.tags-view__dot {
	width: 10px;
	height: 10px;
	border-radius: 50%;
	flex: 0 0 10px;
	border: 1px solid rgba(0, 0, 0, 0.12);
}

.tags-view__dot--neutral {
	background-color: var(--color-text-maxcontrast);
	opacity: 0.45;
	border-color: transparent;
}

.tags-view__name {
	font-weight: 500;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.tags-view__path {
	color: var(--color-text-maxcontrast);
	font-size: 0.875rem;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
</style>
