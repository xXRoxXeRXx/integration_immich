<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div class="tag-detail">
		<NcLoadingIcon v-if="isInitialLoading"
			:size="64"
			class="tag-detail__loading" />

		<NcEmptyContent v-else-if="tagsStore.error"
			:name="t('integration_immich', 'Tags could not be loaded')"
			:description="tagsErrorDescription">
			<template #icon>
				<AlertIcon :size="64" />
			</template>
			<template #action>
				<NcButton variant="primary" @click="reloadAll">
					{{ t('integration_immich', 'Try again') }}
				</NcButton>
			</template>
		</NcEmptyContent>

		<NcEmptyContent v-else-if="tagsStore.loaded && !currentTag"
			:name="t('integration_immich', 'Tag not found')"
			:description="t('integration_immich', 'This tag does not exist or was deleted.')">
			<template #icon>
				<TagMultipleOutlineIcon :size="64" />
			</template>
			<template #action>
				<NcButton variant="primary" @click="goToTags">
					{{ t('integration_immich', 'Back to Tags') }}
				</NcButton>
			</template>
		</NcEmptyContent>

		<template v-else>
			<div class="tag-detail__header">
				<div class="tag-detail__header-row">
					<NcBreadcrumbs>
						<NcBreadcrumb :name="t('integration_immich', 'Tags')" @click="goToTags" />
						<NcBreadcrumb
							v-for="(crumb, index) in ancestors"
							:key="crumb.id"
							:name="crumb.name"
							:title="crumb.value || crumb.name"
							@click="index < ancestors.length - 1 ? openTag(crumb.id) : undefined" />
					</NcBreadcrumbs>

					<div class="tag-detail__actions">
						<NcActions :aria-label="t('integration_immich', 'More actions')">
							<NcActionButton v-if="tagsStore.capabilities.canCreate" @click="openDialog('create')">
								<template #icon>
									<PlusIcon :size="20" />
								</template>
								{{ t('integration_immich', 'Create sub-tag') }}
							</NcActionButton>
							<NcActionButton v-if="tagsStore.capabilities.canUpdate" @click="openDialog('edit')">
								<template #icon>
									<PencilIcon :size="20" />
								</template>
								{{ t('integration_immich', 'Edit') }}
							</NcActionButton>
							<NcActionButton @click="openInSearch">
								<template #icon>
									<MagnifyIcon :size="20" />
								</template>
								{{ t('integration_immich', 'Open in Search') }}
							</NcActionButton>
							<NcActionButton v-if="tagsStore.capabilities.canDelete" @click="openDialog('delete')">
								<template #icon>
									<DeleteIcon :size="20" />
								</template>
								{{ t('integration_immich', 'Delete') }}
							</NcActionButton>
						</NcActions>
					</div>
				</div>

				<div class="tag-detail__meta-row">
					<span class="tag-detail__count">
						{{ n('integration_immich', '{count} photo', '{count} photos', store.tagAssets.length, { count: store.tagAssets.length }) }}
					</span>
					<NcButton v-if="store.tagAssets.length > 0"
						variant="tertiary-no-background"
						class="tag-detail__select-all"
						:title="t('integration_immich', 'Select all photos')"
						:aria-label="t('integration_immich', 'Select all photos')"
						@click="store.toggleAssetsSelection(store.tagAssets.map(asset => asset.id))">
						<template #icon>
							<CheckboxMultipleOutlineIcon :size="18" />
						</template>
					</NcButton>
					<NcRadioGroup
						class="tag-detail__layout-toggle"
						:model-value="store.gridLayout"
						:label="t('integration_immich', 'Grid layout')"
						:hide-label="true"
						@update:model-value="val => store.setGridLayout(val)">
						<NcRadioGroupButton
							value="grid"
							:aria-label="t('integration_immich', 'Square grid')"
							:title="t('integration_immich', 'Square grid')">
							<template #icon>
								<ViewGridIcon :size="16" />
							</template>
						</NcRadioGroupButton>
						<NcRadioGroupButton
							value="masonry"
							:aria-label="t('integration_immich', 'Masonry grid')"
							:title="t('integration_immich', 'Masonry grid')">
							<template #icon>
								<ViewQuiltIcon :size="16" />
							</template>
						</NcRadioGroupButton>
					</NcRadioGroup>
				</div>
			</div>

			<div v-if="childTags.length > 0"
				class="tag-detail__children"
				:aria-label="t('integration_immich', 'Sub-tags')">
				<NcChip
					v-for="child in childTags"
					:key="child.id"
					class="tag-detail__chip"
					:text="child.name"
					:no-close="true"
					variant="secondary"
					role="button"
					tabindex="0"
					@click="openTag(child.id)"
					@keydown.enter.prevent="openTag(child.id)"
					@keydown.space.prevent="openTag(child.id)">
					<template #icon>
						<span
							class="tag-detail__chip-dot"
							:class="{ 'tag-detail__chip-dot--neutral': !child.color }"
							:style="child.color ? { backgroundColor: child.color } : null"
							aria-hidden="true" />
					</template>
				</NcChip>
			</div>

			<NcEmptyContent v-if="store.tagError"
				:name="t('integration_immich', 'Error')"
				:description="store.tagError">
				<template #icon>
					<AlertIcon :size="64" />
				</template>
				<template #action>
					<NcButton variant="primary" @click="store.fetchTagAssets(props.id)">
						{{ t('integration_immich', 'Try again') }}
					</NcButton>
				</template>
			</NcEmptyContent>

			<NcEmptyContent v-else-if="store.tagAssets.length === 0 && !store.tagLoading"
				:name="t('integration_immich', 'No photos')"
				:description="t('integration_immich', 'No photos or videos have this tag yet.')">
				<template #icon>
					<TagMultipleOutlineIcon :size="64" />
				</template>
			</NcEmptyContent>

			<div v-else
				ref="scrollContainer"
				class="tag-detail__scroll"
				@scroll="onScroll">
				<PhotoGrid
					:assets="store.tagAssets"
					:selectable="true"
					:layout="store.gridLayout"
					@click="(_, idx) => store.openLightbox(store.tagAssets, idx)" />
				<div v-if="store.tagNextPage" ref="loadMoreSentinel" class="tag-detail__more">
					<NcLoadingIcon v-if="store.tagLoadingMore" :size="32" />
					<NcNoteCard v-else-if="store.tagMoreError"
						type="error"
						:show-alert="true"
						:text="t('integration_immich', 'More photos could not be loaded: {error}', { error: store.tagMoreError })">
						<template #actions>
							<NcButton variant="secondary" @click="store.fetchMoreTagAssets()">
								{{ t('integration_immich', 'Try again') }}
							</NcButton>
						</template>
					</NcNoteCard>
					<NcButton v-else variant="secondary" @click="store.fetchMoreTagAssets()">
						{{ t('integration_immich', 'Load more') }}
					</NcButton>
				</div>
			</div>
		</template>

		<TagManagementDialogs
			:mode="dialogMode"
			:target-tag="currentTag"
			@close="closeDialog"
			@deleted="onTagDeleted" />
	</div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
	NcActionButton,
	NcActions,
	NcBreadcrumb,
	NcBreadcrumbs,
	NcButton,
	NcChip,
	NcEmptyContent,
	NcLoadingIcon,
	NcNoteCard,
	NcRadioGroup,
	NcRadioGroupButton,
} from '@nextcloud/vue'
import { translate as t, translatePlural as n } from '@nextcloud/l10n'
import AlertIcon from 'vue-material-design-icons/Alert.vue'
import CheckboxMultipleOutlineIcon from 'vue-material-design-icons/CheckboxMultipleOutline.vue'
import DeleteIcon from 'vue-material-design-icons/Delete.vue'
import MagnifyIcon from 'vue-material-design-icons/Magnify.vue'
import PencilIcon from 'vue-material-design-icons/Pencil.vue'
import PlusIcon from 'vue-material-design-icons/Plus.vue'
import TagMultipleOutlineIcon from 'vue-material-design-icons/TagMultipleOutline.vue'
import ViewGridIcon from 'vue-material-design-icons/ViewGrid.vue'
import ViewQuiltIcon from 'vue-material-design-icons/ViewQuilt.vue'
import PhotoGrid from './PhotoGrid.vue'
import TagManagementDialogs from './TagManagementDialogs.vue'
import { useImmichStore } from '../store/immich.js'
import { useTagsStore } from '../store/tags.js'
import { getTagAncestors } from '../services/tagTree.js'

const props = defineProps({
	id: { type: String, required: true },
})

const store = useImmichStore()
const tagsStore = useTagsStore()
const router = useRouter()

const scrollContainer = ref(null)
const loadMoreSentinel = ref(null)
const dialogMode = ref(null)
let intersectionObserver = null

const currentTag = computed(() => tagsStore.byId[props.id] ?? null)
const ancestors = computed(() => getTagAncestors(props.id, tagsStore.byId))
const childTags = computed(() => tagsStore.tags
	.filter(tag => tag.parentId === props.id)
	.sort((a, b) => (a.name || a.value || '').localeCompare(b.name || b.value || '', undefined, { sensitivity: 'base' })))

const isInitialLoading = computed(() => (
	(tagsStore.loading && !tagsStore.loaded)
	|| (store.tagLoading && store.tagAssets.length === 0 && !tagsStore.error && (!tagsStore.loaded || Boolean(currentTag.value)))
))

const tagsErrorDescription = computed(() => {
	if (tagsStore.missingPermission === 'tag.read') {
		return t('integration_immich', 'Your Immich API key lacks the permission “tag.read”. Add it to the key in Immich (Account Settings → API Keys).')
	}
	return tagsStore.error || ''
})

function goToTags() {
	router.push({ name: 'tags' })
}

function openTag(tagId) {
	if (!tagId || tagId === props.id) return
	router.push({ name: 'tag-detail', params: { id: tagId } })
}

function openInSearch() {
	router.push({ name: 'search', query: { tag: props.id } })
}

function openDialog(mode) {
	if (!currentTag.value) return
	dialogMode.value = mode
}

function closeDialog() {
	dialogMode.value = null
}

function onTagDeleted(deletedTag) {
	if (deletedTag?.parentId && tagsStore.byId[deletedTag.parentId]) {
		router.push({ name: 'tag-detail', params: { id: deletedTag.parentId } })
	} else {
		router.push({ name: 'tags' })
	}
}

function reloadAll() {
	tagsStore.fetchTags({ force: true })
	store.fetchTagAssets(props.id)
}

function maybeLoadMore() {
	if (!store.tagNextPage || store.tagLoadingMore || store.tagMoreError) return
	store.fetchMoreTagAssets()
}

function onScroll() {
	const el = scrollContainer.value
	if (!el || !store.tagNextPage || store.tagLoadingMore || store.tagMoreError) return
	const remaining = el.scrollHeight - el.scrollTop - el.clientHeight
	if (remaining <= 320) {
		maybeLoadMore()
	}
}

function disconnectObserver() {
	if (intersectionObserver) {
		intersectionObserver.disconnect()
		intersectionObserver = null
	}
}

function setupObserver() {
	disconnectObserver()
	if (typeof IntersectionObserver === 'undefined' || !loadMoreSentinel.value || !scrollContainer.value) {
		return
	}
	intersectionObserver = new IntersectionObserver(entries => {
		if (entries.some(entry => entry.isIntersecting)) {
			maybeLoadMore()
		}
	}, {
		root: scrollContainer.value,
		rootMargin: '200px',
	})
	intersectionObserver.observe(loadMoreSentinel.value)
}

watch(
	() => props.id,
	tagId => {
		if (!tagsStore.loaded && !tagsStore.loading) {
			tagsStore.fetchTags()
		}
		store.fetchTagAssets(tagId)
	},
	{ immediate: true },
)

watch([loadMoreSentinel, scrollContainer], () => {
	setupObserver()
})

watch(() => store.stacksGeneration, () => {
	if (props.id) store.fetchTagAssets(props.id)
})

watch(() => store.assetsMovedGeneration, () => {
	if (props.id) store.fetchTagAssets(props.id)
})

onMounted(() => {
	setupObserver()
})

onBeforeUnmount(() => {
	disconnectObserver()
})
</script>

<style scoped>
.tag-detail {
	display: flex;
	flex-direction: column;
	height: 100%;
}

.tag-detail__loading {
	display: flex;
	justify-content: center;
	margin-top: 64px;
}

.tag-detail__header {
	display: flex;
	flex-direction: column;
	padding: 8px 16px 6px;
	flex-shrink: 0;
	border-bottom: 1px solid var(--color-border);
}

.tag-detail__header-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}

.tag-detail__actions {
	flex-shrink: 0;
}

.tag-detail__meta-row {
	display: flex;
	align-items: center;
	gap: 8px;
	margin-top: 2px;
}

.tag-detail__count {
	font-size: 13px;
	color: var(--color-text-maxcontrast);
	padding-left: 4px;
	margin-top: 2px;
}

.tag-detail__select-all {
	all: unset;
	box-sizing: border-box;
	width: 28px;
	height: 28px;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 6px;
	cursor: pointer;
	color: var(--color-text-maxcontrast);
}

.tag-detail__select-all:hover {
	color: var(--color-main-text);
	background: var(--color-background-hover);
}

.tag-detail__layout-toggle {
	display: flex;
	align-items: center;
	gap: 2px;
	margin-left: auto;
	background: var(--color-background-dark);
	border-radius: 6px;
	padding: 2px;
}

.tag-detail__layout-btn {
	all: unset;
	box-sizing: border-box;
	width: 28px;
	height: 28px;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 4px;
	cursor: pointer;
	color: var(--color-text-maxcontrast);
	transition: background 0.15s, color 0.15s;
}

.tag-detail__layout-btn:hover {
	color: var(--color-main-text);
	background: var(--color-background-hover);
}

.tag-detail__layout-btn--active {
	background: var(--color-main-background);
	color: var(--color-primary-element);
	box-shadow: 0 1px 2px rgba(0, 0, 0, 0.12);
}

.tag-detail__children {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 8px;
	padding: 10px 16px;
	flex-shrink: 0;
	border-bottom: 1px solid var(--color-border);
}

.tag-detail__chip {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	padding: 4px 12px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-pill, 999px);
	background: var(--color-background-hover);
	color: var(--color-main-text);
	font: inherit;
	font-size: 0.875rem;
	line-height: 1.4;
	cursor: pointer;
	transition: background-color 120ms ease, border-color 120ms ease;
}

.tag-detail__chip:hover,
.tag-detail__chip:focus-visible {
	background: var(--color-background-dark);
	border-color: var(--color-border-dark);
}

.tag-detail__chip:focus-visible {
	outline: 2px solid var(--color-primary-element);
	outline-offset: 2px;
}

.tag-detail__chip-dot {
	width: 8px;
	height: 8px;
	border-radius: 50%;
	flex: 0 0 8px;
	border: 1px solid rgba(0, 0, 0, 0.12);
}

.tag-detail__chip-dot--neutral {
	background-color: var(--color-text-maxcontrast);
	opacity: 0.45;
	border-color: transparent;
}

.tag-detail__chip-label {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	max-width: 240px;
}

.tag-detail__scroll {
	flex: 1;
	overflow-y: auto;
	padding: 8px 16px 24px;
}

.tag-detail__more {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 10px;
	padding: 20px 0 8px;
}

.tag-detail__more-error {
	font-size: 13px;
	color: var(--color-error);
	text-align: center;
}
</style>
