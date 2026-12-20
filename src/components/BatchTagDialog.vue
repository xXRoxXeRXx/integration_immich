<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<NcDialog
		:name="t('integration_immich', 'Edit tags')"
		@closing="close">
		<div class="batch-tag-dialog">
			<div class="batch-tag-dialog__mode" role="radiogroup" :aria-label="t('integration_immich', 'Tagging mode')">
				<button
					type="button"
					class="batch-tag-dialog__mode-btn"
					:class="{ 'batch-tag-dialog__mode-btn--active': mode === 'add' }"
					data-mode="add"
					:aria-pressed="String(mode === 'add')"
					:disabled="submitting"
					@click="mode = 'add'">
					{{ t('integration_immich', 'Add tags') }}
				</button>
				<button
					type="button"
					class="batch-tag-dialog__mode-btn"
					:class="{ 'batch-tag-dialog__mode-btn--active': mode === 'remove' }"
					data-mode="remove"
					:aria-pressed="String(mode === 'remove')"
					:disabled="submitting"
					@click="mode = 'remove'">
					{{ t('integration_immich', 'Remove tags') }}
				</button>
			</div>

			<div v-if="tagsStore.loading && !tagsStore.loaded" class="batch-tag-dialog__loading">
				<NcLoadingIcon :size="32" />
			</div>

			<div v-else-if="tagsStore.error" class="batch-tag-dialog__error-state">
				<p class="batch-tag-dialog__empty">{{ tagsStore.error }}</p>
				<NcButton variant="secondary" @click="tagsStore.fetchTags({ force: true })">
					{{ t('integration_immich', 'Try again') }}
				</NcButton>
			</div>

			<template v-else>
				<div class="batch-tag-dialog__search">
					<NcTextField
						v-model="searchQuery"
						:label="t('integration_immich', 'Filter tags')"
						:placeholder="t('integration_immich', 'Filter tags …')"
						:disabled="submitting" />
				</div>

				<div v-if="tagsStore.capabilities.canCreate && mode === 'add'" class="batch-tag-dialog__create">
					<NcTextField
						v-model="newTagPath"
						:label="t('integration_immich', 'Create new tag')"
						:placeholder="t('integration_immich', 'e.g. Travel/2025/Japan')"
						:show-trailing-button="Boolean(newTagPath.trim()) && !creatingTag && !submitting"
						trailing-button-icon="arrowEnd"
						:trailing-button-label="t('integration_immich', 'Create tag')"
						:disabled="creatingTag || submitting"
						@keyup.enter="createInlineTag"
						@trailing-button-click="createInlineTag" />
				</div>

				<p v-if="tagsStore.tags.length === 0" class="batch-tag-dialog__empty">
					{{ t('integration_immich', 'No tags') }}
				</p>
				<p v-else-if="visibleRows.length === 0" class="batch-tag-dialog__empty">
					{{ t('integration_immich', 'No matching tags') }}
				</p>
				<div v-else class="batch-tag-dialog__tree" role="tree" :aria-label="t('integration_immich', 'Tags')">
					<div
						v-for="row in visibleRows"
						:key="row.node.id"
						class="batch-tag-dialog__row"
						role="treeitem"
						:aria-expanded="row.hasChildren ? String(row.isExpanded) : undefined"
						:style="{ paddingLeft: `${8 + row.depth * 18}px` }">
						<button
							v-if="row.hasChildren"
							type="button"
							class="batch-tag-dialog__toggle"
							:aria-label="row.isExpanded
								? t('integration_immich', 'Collapse {name}', { name: row.node.name })
								: t('integration_immich', 'Expand {name}', { name: row.node.name })"
							@click="toggleExpand(row.node.id)">
							<ChevronDownIcon v-if="row.isExpanded" :size="18" />
							<ChevronRightIcon v-else :size="18" />
						</button>
						<span v-else class="batch-tag-dialog__toggle-spacer" aria-hidden="true" />
						<NcCheckboxRadioSwitch
							class="batch-tag-dialog__checkbox"
							:data-tag-id="row.node.id"
							:model-value="selectedTagIds.has(row.node.id)"
							:disabled="submitting"
							:title="row.node.value || row.node.name"
							@update:model-value="checked => toggleTagSelection(row.node.id, Boolean(checked))">
							<span class="batch-tag-dialog__label-content">
								<span
									class="batch-tag-dialog__dot"
									:class="{ 'batch-tag-dialog__dot--neutral': !row.node.color }"
									:style="row.node.color ? { backgroundColor: row.node.color } : null"
									aria-hidden="true" />
								<span class="batch-tag-dialog__name">{{ row.node.name }}</span>
							</span>
						</NcCheckboxRadioSwitch>
					</div>
				</div>
			</template>
		</div>

		<template #actions>
			<NcButton variant="tertiary" :disabled="submitting" @click="close">
				{{ t('integration_immich', 'Cancel') }}
			</NcButton>
			<NcButton
				:variant="mode === 'remove' ? 'error' : 'primary'"
				:disabled="submitting || selectedTagIds.size === 0 || props.assetIds.length === 0"
				@click="apply">
				{{ mode === 'remove'
					? t('integration_immich', 'Remove tags')
					: t('integration_immich', 'Add tags') }}
			</NcButton>
		</template>
	</NcDialog>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { NcButton, NcCheckboxRadioSwitch, NcDialog, NcLoadingIcon, NcTextField } from '@nextcloud/vue'
import { showError, showSuccess } from '@nextcloud/dialogs'
import { translate as t } from '@nextcloud/l10n'
import ChevronDownIcon from 'vue-material-design-icons/ChevronDown.vue'
import ChevronRightIcon from 'vue-material-design-icons/ChevronRight.vue'
import { tagAssets, untagAssets } from '../services/api.js'
import { BULK_MUTATION_CHUNK_SIZE, chunkIds } from '../services/bulkGuardrails.js'
import { findTagByPath, getTagAncestors, normalizeTagPath } from '../services/tagTree.js'
import { useTagTree } from '../composables/useTagTree.js'
import { useImmichStore } from '../store/immich.js'
import { useTagsStore } from '../store/tags.js'

const props = defineProps({
	assetIds: { type: Array, required: true },
	currentTagId: { type: String, default: null },
})

const emit = defineEmits(['close', 'applied'])

const store = useImmichStore()
const tagsStore = useTagsStore()

const mode = ref('add')
const newTagPath = ref('')
const creatingTag = ref(false)
const selectedTagIds = ref(new Set())
const submitting = ref(false)

const { searchQuery, visibleRows, toggleExpand, expandIds } = useTagTree(() => tagsStore.tree)

onMounted(() => {
	if (!tagsStore.loaded && !tagsStore.loading) {
		tagsStore.fetchTags()
	}
})

function toggleTagSelection(tagId, checked) {
	const next = new Set(selectedTagIds.value)
	if (checked) {
		next.add(tagId)
	} else {
		next.delete(tagId)
	}
	selectedTagIds.value = next
}

function close() {
	if (submitting.value) return
	emit('close')
}

async function createInlineTag() {
	const normalized = normalizeTagPath(newTagPath.value)
	if (!normalized || creatingTag.value || submitting.value || !tagsStore.capabilities.canCreate) return

	creatingTag.value = true
	try {
		const created = await tagsStore.createTag(normalized)
		const matched = findTagByPath(normalized, created, tagsStore.tags)

		if (matched?.id) {
			const nextSelected = new Set(selectedTagIds.value)
			nextSelected.add(matched.id)
			selectedTagIds.value = nextSelected

			const ancestors = getTagAncestors(matched.id, tagsStore.byId)
			if (ancestors.length > 1) {
				expandIds(ancestors.slice(0, -1).map(a => a.id))
			}
		}
		newTagPath.value = ''
		showSuccess(t('integration_immich', 'Tag created'))
	} catch (e) {
		showError(t('integration_immich', 'Error creating tag: {msg}', { msg: e.response?.data?.error || e.message }))
	} finally {
		creatingTag.value = false
	}
}

function parseBulkResults(response, fallbackAssetIds, { treatNotFoundAsSuccess = false } = {}) {
	const results = Array.isArray(response?.data) ? response.data : null
	if (!results || results.length === 0) {
		return {
			succeeded: fallbackAssetIds.length,
			failed: 0,
			changedIds: [...fallbackAssetIds],
		}
	}
	let succeeded = 0
	let failed = 0
	const changedIds = []
	for (const item of results) {
		if (item?.success !== false) {
			succeeded += 1
			if (typeof item?.id === 'string' && item.id) changedIds.push(item.id)
		} else if (treatNotFoundAsSuccess && item?.error === 'not_found') {
			// Immich returns { success: false, error: 'not_found' } for assets that did not
			// directly carry this tag (mixed selection or descendant-only assets) — a no-op.
			succeeded += 1
		} else {
			failed += 1
		}
	}
	return { succeeded, failed, changedIds }
}

async function apply() {
	if (submitting.value || selectedTagIds.value.size === 0 || props.assetIds.length === 0) return
	const tagIds = [...selectedTagIds.value]
	const assetIds = [...props.assetIds]
	const activeMode = mode.value
	submitting.value = true
	let totalSucceeded = 0
	let totalFailed = 0
	const allSucceededAssetIds = new Set()
	try {
		if (activeMode === 'add') {
			for (const tagChunk of chunkIds(tagIds, BULK_MUTATION_CHUNK_SIZE)) {
				const tagObjects = tagChunk.map(id => tagsStore.byId[id]).filter(Boolean)
				for (const assetChunk of chunkIds(assetIds, BULK_MUTATION_CHUNK_SIZE)) {
					const response = await tagAssets(tagChunk, assetChunk)
					const { succeeded, failed, changedIds } = parseBulkResults(response, assetChunk)
					totalSucceeded += succeeded
					totalFailed += failed
					const idsToPatch = changedIds.length > 0 ? changedIds : (failed === 0 ? assetChunk : [])
					if (idsToPatch.length > 0) {
						idsToPatch.forEach(id => allSucceededAssetIds.add(id))
						store.patchAssetsTags(idsToPatch, tagObjects, 'add')
					}
				}
			}
			if (totalFailed === 0) {
				showSuccess(t('integration_immich', 'Tags added to {count} photo(s)', { count: assetIds.length }))
				emit('applied', { mode: activeMode, tagIds, assetIds })
				emit('close')
			} else if (totalSucceeded > 0) {
				showError(t('integration_immich', '{succeeded} updated, {failed} failed', { succeeded: totalSucceeded, failed: totalFailed }))
				emit('applied', { mode: activeMode, tagIds, assetIds: [...allSucceededAssetIds] })
				emit('close')
			} else {
				showError(t('integration_immich', 'Error updating tags'))
			}
		} else {
			for (const tagId of tagIds) {
				for (const assetChunk of chunkIds(assetIds, BULK_MUTATION_CHUNK_SIZE)) {
					const response = await untagAssets(tagId, assetChunk)
					const { succeeded, failed, changedIds } = parseBulkResults(response, assetChunk, {
						treatNotFoundAsSuccess: true,
					})
					totalSucceeded += succeeded
					totalFailed += failed
					if (changedIds.length > 0) {
						changedIds.forEach(id => allSucceededAssetIds.add(id))
						store.patchAssetsTags(changedIds, [tagId], 'remove')
						if (props.currentTagId && tagId === props.currentTagId) {
							store.removeAssetsFromTagView(props.currentTagId, changedIds)
						}
					}
				}
			}
			if (totalFailed === 0) {
				showSuccess(t('integration_immich', 'Tags removed from {count} photo(s)', { count: assetIds.length }))
				emit('applied', { mode: activeMode, tagIds, assetIds })
				emit('close')
			} else if (totalSucceeded > 0) {
				showError(t('integration_immich', '{succeeded} updated, {failed} failed', { succeeded: totalSucceeded, failed: totalFailed }))
				emit('applied', { mode: activeMode, tagIds, assetIds: [...allSucceededAssetIds] })
				emit('close')
			} else {
				showError(t('integration_immich', 'Error updating tags'))
			}
		}
	} catch (e) {
		const msg = e.response?.data?.error || e.message
		if (totalSucceeded > 0) {
			showError(t('integration_immich', '{succeeded} updated before error: {msg}', { succeeded: totalSucceeded, msg }))
			emit('applied', { mode: activeMode, tagIds, assetIds: [...allSucceededAssetIds] })
		} else {
			showError(t('integration_immich', 'Error updating tags: {msg}', { msg }))
		}
	} finally {
		submitting.value = false
	}
}
</script>

<style scoped>
.batch-tag-dialog {
	display: flex;
	flex-direction: column;
	gap: 12px;
	padding: 8px 0;
	min-width: min(420px, 82vw);
}

.batch-tag-dialog__mode {
	display: inline-flex;
	align-self: flex-start;
	padding: 2px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-pill, 100px);
	background: var(--color-background-dark);
}

.batch-tag-dialog__mode-btn {
	border: none;
	background: transparent;
	color: var(--color-text-maxcontrast);
	padding: 6px 14px;
	border-radius: var(--border-radius-pill, 100px);
	font-size: 13px;
	font-weight: 500;
	cursor: pointer;
	transition: background-color 0.15s ease, color 0.15s ease;
}

.batch-tag-dialog__mode-btn--active {
	background: var(--color-main-background);
	color: var(--color-main-text);
	box-shadow: 0 1px 2px var(--color-box-shadow, rgba(0, 0, 0, 0.12));
}

.batch-tag-dialog__loading {
	display: flex;
	justify-content: center;
	padding: 24px 0;
}

.batch-tag-dialog__error-state {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 10px;
	padding: 16px 0;
}

.batch-tag-dialog__tree {
	max-height: 280px;
	overflow-y: auto;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large, 10px);
	padding: 6px 4px;
}

.batch-tag-dialog__row {
	display: flex;
	align-items: center;
	gap: 4px;
	min-height: 36px;
	border-radius: var(--border-radius, 6px);
}

.batch-tag-dialog__row:hover {
	background: var(--color-background-hover);
}

.batch-tag-dialog__toggle {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 24px;
	height: 24px;
	padding: 0;
	border: none;
	background: transparent;
	color: var(--color-text-maxcontrast);
	border-radius: var(--border-radius, 6px);
	cursor: pointer;
	flex-shrink: 0;
}

.batch-tag-dialog__toggle:hover {
	background: var(--color-background-dark);
	color: var(--color-main-text);
}

.batch-tag-dialog__toggle-spacer {
	width: 24px;
	flex-shrink: 0;
}

.batch-tag-dialog__checkbox {
	flex: 1;
	min-width: 0;
	margin: 0;
}

.batch-tag-dialog__label-content {
	display: inline-flex;
	align-items: center;
	gap: 8px;
	min-width: 0;
}

.batch-tag-dialog__dot {
	width: 10px;
	height: 10px;
	border-radius: 50%;
	flex-shrink: 0;
	border: 1px solid rgba(0, 0, 0, 0.12);
}

.batch-tag-dialog__dot--neutral {
	background-color: var(--color-text-maxcontrast);
	opacity: 0.45;
	border-color: transparent;
}

.batch-tag-dialog__name {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	color: var(--color-main-text);
}

.batch-tag-dialog__empty {
	margin: 12px 0;
	text-align: center;
	color: var(--color-text-maxcontrast);
}
</style>
