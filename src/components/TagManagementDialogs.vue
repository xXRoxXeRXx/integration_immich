<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div>
		<!-- Create Tag / Sub-tag Dialog -->
		<NcDialog v-if="props.mode === 'create'"
			:name="props.targetTag ? t('integration_immich', 'Create sub-tag') : t('integration_immich', 'Create tag')"
			@closing="close">
			<form class="tag-dialog__form" @submit.prevent="submitCreate">
				<NcTextField
					v-model="createPath"
					:label="t('integration_immich', 'Tag name or path')"
					:placeholder="t('integration_immich', 'e.g. Travel/2025/Japan')"
					:helper-text="createValidationError || t('integration_immich', 'Use “/” to create nested tags, e.g. Travel/2025/Japan.')"
					:error="Boolean(createValidationError)"
					:disabled="submitting" />
				<p v-if="submitError" class="tag-dialog__error" role="alert">
					{{ submitError }}
				</p>
			</form>
			<template #actions>
				<NcButton variant="tertiary" :disabled="submitting" @click="close">
					{{ t('integration_immich', 'Cancel') }}
				</NcButton>
				<NcButton variant="primary" :disabled="submitting || !isCreateValid" @click="submitCreate">
					{{ t('integration_immich', 'Create') }}
				</NcButton>
			</template>
		</NcDialog>

		<!-- Edit Tag Dialog -->
		<NcDialog v-else-if="props.mode === 'edit' && props.targetTag"
			:name="t('integration_immich', 'Edit tag')"
			@closing="close">
			<form class="tag-dialog__form" @submit.prevent="submitEdit">
				<NcTextField
					v-model="editName"
					:label="t('integration_immich', 'Tag name')"
					:placeholder="t('integration_immich', 'Tag name')"
					:helper-text="editNameError || ''"
					:error="Boolean(editNameError)"
					:disabled="submitting" />

				<div class="tag-dialog__color-section">
					<span class="tag-dialog__color-label">{{ t('integration_immich', 'Color') }}</span>
					<div class="tag-dialog__palette" role="radiogroup" :aria-label="t('integration_immich', 'Tag color')">
						<button
							type="button"
							class="tag-dialog__no-color"
							:class="{ 'tag-dialog__swatch--active': normalizedEditColor === null && !editColorError }"
							data-color="none"
							:aria-pressed="String(normalizedEditColor === null && !editColorError)"
							:disabled="submitting"
							@click="selectColor(null)">
							{{ t('integration_immich', 'No color') }}
						</button>
						<button
							v-for="hex in TAG_COLOR_PALETTE"
							:key="hex"
							type="button"
							class="tag-dialog__swatch"
							:class="{ 'tag-dialog__swatch--active': normalizedEditColor === hex }"
							:data-color="hex"
							:style="{ backgroundColor: hex }"
							:title="hex"
							:aria-label="hex"
							:aria-pressed="String(normalizedEditColor === hex)"
							:disabled="submitting"
							@click="selectColor(hex)" />
					</div>

					<NcTextField
						v-model="editColorInput"
						:label="t('integration_immich', 'Custom hex color')"
						:placeholder="t('integration_immich', '#0082c9')"
						:helper-text="editColorError || t('integration_immich', 'Optional 6-digit hex color (e.g. #0082c9).')"
						:error="Boolean(editColorError)"
						:disabled="submitting" />
				</div>

				<p v-if="submitError" class="tag-dialog__error" role="alert">
					{{ submitError }}
				</p>
			</form>
			<template #actions>
				<NcButton variant="tertiary" :disabled="submitting" @click="close">
					{{ t('integration_immich', 'Cancel') }}
				</NcButton>
				<NcButton variant="primary" :disabled="submitting || !isEditValid" @click="submitEdit">
					{{ t('integration_immich', 'Save') }}
				</NcButton>
			</template>
		</NcDialog>

		<!-- Delete Tag Confirmation Dialog -->
		<NcDialog v-else-if="props.mode === 'delete' && props.targetTag"
			:name="t('integration_immich', 'Delete tag')"
			@closing="close">
			<div class="tag-dialog__delete-body">
				<p>
					{{ t('integration_immich', 'Are you sure you want to delete the tag “{name}”?', { name: props.targetTag.value || props.targetTag.name }) }}
				</p>
				<p class="tag-dialog__note">
					{{ t('integration_immich', 'Photos and videos will not be deleted.') }}
				</p>
				<p v-if="descendantCount > 0" class="tag-dialog__warning" role="alert">
					{{ n('integration_immich', 'This will also delete {count} sub-tag.', 'This will also delete {count} sub-tags.', descendantCount, { count: descendantCount }) }}
				</p>
				<p v-if="submitError" class="tag-dialog__error" role="alert">
					{{ submitError }}
				</p>
			</div>
			<template #actions>
				<NcButton variant="tertiary" :disabled="submitting" @click="close">
					{{ t('integration_immich', 'Cancel') }}
				</NcButton>
				<NcButton variant="error" :disabled="submitting" @click="submitDelete">
					{{ t('integration_immich', 'Delete') }}
				</NcButton>
			</template>
		</NcDialog>
	</div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { NcButton, NcDialog, NcTextField } from '@nextcloud/vue'
import { showError, showSuccess } from '@nextcloud/dialogs'
import { translate as t, translatePlural as n } from '@nextcloud/l10n'
import { useTagsStore } from '../store/tags.js'
import { getTagDescendantIds } from '../services/tagTree.js'

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/

const TAG_COLOR_PALETTE = [
	'#0082c9',
	'#4f46e5',
	'#0d9488',
	'#16a34a',
	'#d97706',
	'#ea580c',
	'#dc2626',
	'#db2777',
	'#9333ea',
	'#64748b',
]

const props = defineProps({
	mode: { type: String, default: null },
	targetTag: { type: Object, default: null },
})

const emit = defineEmits(['close', 'created', 'updated', 'deleted'])

const tagsStore = useTagsStore()

const createPath = ref('')
const editName = ref('')
const editColorInput = ref('')
const submitting = ref(false)
const submitError = ref('')

watch(
	() => [props.mode, props.targetTag],
	([mode, target]) => {
		submitError.value = ''
		submitting.value = false
		if (mode === 'create') {
			const prefix = target?.value || target?.name || ''
			createPath.value = prefix ? `${prefix}/` : ''
		} else if (mode === 'edit' && target) {
			editName.value = target.name || ''
			editColorInput.value = target.color ? target.color.toLowerCase() : ''
		}
	},
	{ immediate: true },
)

const createValidationError = computed(() => {
	const raw = createPath.value.trim()
	if (!raw) return ''
	const segments = raw.split('/')
	if (segments.some(seg => seg.trim() === '')) {
		return t('integration_immich', 'Tag path cannot start or end with “/” or contain empty segments.')
	}
	return ''
})

const isCreateValid = computed(() => {
	const raw = createPath.value.trim()
	if (!raw) return false
	return !createValidationError.value
})

const editNameError = computed(() => {
	const trimmed = editName.value.trim()
	if (!trimmed) {
		return t('integration_immich', 'Tag name cannot be empty.')
	}
	if (trimmed.includes('/')) {
		return t('integration_immich', 'Tag name cannot contain “/”.')
	}
	return ''
})

const editColorError = computed(() => {
	const trimmed = editColorInput.value.trim()
	if (!trimmed) return ''
	if (!HEX_COLOR_RE.test(trimmed)) {
		return t('integration_immich', 'Enter a 6-digit hex color (e.g. #0082c9) or leave empty.')
	}
	return ''
})

const normalizedEditColor = computed(() => {
	const trimmed = editColorInput.value.trim()
	if (!trimmed) return null
	return HEX_COLOR_RE.test(trimmed) ? trimmed.toLowerCase() : null
})

const isEditValid = computed(() => !editNameError.value && !editColorError.value)

const descendantCount = computed(() => {
	if (!props.targetTag?.id) return 0
	return getTagDescendantIds(props.targetTag.id, tagsStore.tags).length
})

function selectColor(hex) {
	editColorInput.value = hex ?? ''
}

function close() {
	if (submitting.value) return
	emit('close')
}

function formatError(err, fallback) {
	const data = err?.response?.data
	if (typeof data?.missingPermission === 'string') {
		return t('integration_immich', 'Your Immich API key lacks the permission “{permission}”.', {
			permission: data.missingPermission,
		})
	}
	if (typeof data?.error === 'string' && data.error) {
		return data.error
	}
	return err?.message || fallback
}

async function submitCreate() {
	if (!isCreateValid.value || submitting.value) return
	submitting.value = true
	submitError.value = ''
	try {
		const created = await tagsStore.createTag(createPath.value)
		showSuccess(t('integration_immich', 'Tag created'))
		emit('created', created)
		emit('close')
	} catch (err) {
		const msg = formatError(err, t('integration_immich', 'Tag could not be created'))
		submitError.value = msg
		showError(msg)
	} finally {
		submitting.value = false
	}
}

async function submitEdit() {
	if (!props.targetTag || !isEditValid.value || submitting.value) return
	submitting.value = true
	submitError.value = ''
	try {
		const updated = await tagsStore.updateTag(props.targetTag.id, {
			name: editName.value.trim(),
			color: normalizedEditColor.value,
		})
		showSuccess(t('integration_immich', 'Tag updated'))
		emit('updated', updated)
		emit('close')
	} catch (err) {
		const msg = formatError(err, t('integration_immich', 'Tag could not be updated'))
		submitError.value = msg
		showError(msg)
	} finally {
		submitting.value = false
	}
}

async function submitDelete() {
	if (!props.targetTag || submitting.value) return
	submitting.value = true
	submitError.value = ''
	const deletedTag = { ...props.targetTag }
	try {
		await tagsStore.deleteTag(deletedTag.id)
		showSuccess(t('integration_immich', 'Tag deleted'))
		emit('deleted', deletedTag)
		emit('close')
	} catch (err) {
		const msg = formatError(err, t('integration_immich', 'Tag could not be deleted'))
		submitError.value = msg
		showError(msg)
	} finally {
		submitting.value = false
	}
}
</script>

<style scoped>
.tag-dialog__form,
.tag-dialog__delete-body {
	display: flex;
	flex-direction: column;
	gap: 14px;
	padding: 8px 0;
	min-width: 320px;
}

.tag-dialog__color-section {
	display: flex;
	flex-direction: column;
	gap: 10px;
}

.tag-dialog__color-label {
	font-size: 0.875rem;
	font-weight: 600;
	color: var(--color-main-text);
}

.tag-dialog__palette {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 8px;
}

.tag-dialog__no-color {
	padding: 4px 10px;
	border: 1px solid var(--color-border-dark);
	border-radius: var(--border-radius-pill, 999px);
	background: var(--color-main-background);
	color: var(--color-main-text);
	font: inherit;
	font-size: 0.8125rem;
	cursor: pointer;
}

.tag-dialog__swatch {
	width: 26px;
	height: 26px;
	border-radius: 50%;
	border: 2px solid transparent;
	cursor: pointer;
	padding: 0;
}

.tag-dialog__swatch--active {
	outline: 2px solid var(--color-primary-element);
	outline-offset: 2px;
}

.tag-dialog__note {
	color: var(--color-text-maxcontrast);
	margin: 0;
}

.tag-dialog__warning {
	color: var(--color-warning-text, var(--color-error));
	font-weight: 500;
	margin: 0;
}

.tag-dialog__error {
	color: var(--color-error);
	font-size: 0.875rem;
	margin: 0;
}
</style>
