<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<NcDialog
		:name="dialogTitle"
		size="normal"
		@closing="emit('close')">
		<div class="shared-link-dialog">
			<NcNoteCard v-if="errorMessage" type="error" class="shared-link-dialog__error">
				{{ errorMessage }}
			</NcNoteCard>

			<!-- Post-create success state: show resolved public URL + one-click copy -->
			<template v-if="createdLink">
				<p class="shared-link-dialog__success-hint">
					{{ t('integration_immich', 'Your public share link is ready. Anyone with this link can view the shared media.') }}
				</p>
				<div class="shared-link-dialog__url-row">
					<NcTextField
						:model-value="createdUrl"
						:label="t('integration_immich', 'Share link')"
						readonly />
					<NcButton
						variant="primary"
						:disabled="!createdUrl"
						@click="copyCreatedUrl">
						<template #icon>
							<CheckIcon v-if="copied" :size="20" />
							<ContentCopyIcon v-else :size="20" />
						</template>
						{{ copied ? t('integration_immich', 'Copied') : t('integration_immich', 'Copy link') }}
					</NcButton>
				</div>
			</template>

			<!-- Create / Edit form -->
			<template v-else>
				<div class="shared-link-dialog__field">
					<NcTextField
						v-model="description"
						:label="t('integration_immich', 'Description (optional)')"
						:placeholder="t('integration_immich', 'e.g. Family holiday photos')"
						:disabled="saving" />
				</div>

				<div class="shared-link-dialog__field">
					<NcSelect
						v-model="selectedExpirationOption"
						:options="expirationSelectOptions"
						label="label"
						:clearable="false"
						:searchable="false"
						:append-to-body="false"
						:input-label="t('integration_immich', 'Expiration')"
						:label-outside="true"
						:disabled="saving" />
				</div>

				<div class="shared-link-dialog__field">
					<NcTextField
						v-model="password"
						type="password"
						:label="isEditMode && hasExistingPassword
							? t('integration_immich', 'New password (leave empty to keep current)')
							: t('integration_immich', 'Password (optional)')"
						:placeholder="t('integration_immich', 'Optional passphrase')"
						:disabled="saving || clearPassword" />
					<NcCheckboxRadioSwitch
						v-if="isEditMode && hasExistingPassword"
						v-model="clearPassword"
						type="switch"
						class="shared-link-dialog__clear-password"
						:disabled="saving">
						{{ t('integration_immich', 'Remove password protection') }}
					</NcCheckboxRadioSwitch>
				</div>

				<div class="shared-link-dialog__field">
					<NcTextField
						v-model="slug"
						:label="t('integration_immich', 'Custom URL slug (optional)')"
						:placeholder="t('integration_immich', 'e.g. summer-2026')"
						:error="Boolean(slugError)"
						:helper-text="slugError || t('integration_immich', 'Letters, numbers, hyphens and underscores only (/s/<slug>).')"
						:disabled="saving" />
				</div>

				<div class="shared-link-dialog__switches">
					<NcCheckboxRadioSwitch
						v-model="showMetadata"
						type="switch"
						:disabled="saving">
						{{ t('integration_immich', 'Show metadata (EXIF, location, camera)') }}
					</NcCheckboxRadioSwitch>
					<NcCheckboxRadioSwitch
						v-model="allowDownload"
						type="switch"
						:disabled="saving">
						{{ t('integration_immich', 'Allow download') }}
					</NcCheckboxRadioSwitch>
					<NcCheckboxRadioSwitch
						v-model="allowUpload"
						type="switch"
						:disabled="saving">
						{{ t('integration_immich', 'Allow upload') }}
					</NcCheckboxRadioSwitch>
				</div>
			</template>
		</div>

		<template #actions>
			<template v-if="createdLink">
				<NcButton variant="primary" @click="emit('close')">
					{{ t('integration_immich', 'Done') }}
				</NcButton>
			</template>
			<template v-else>
				<NcButton variant="tertiary" :disabled="saving" @click="emit('close')">
					{{ t('integration_immich', 'Cancel') }}
				</NcButton>
				<NcButton
					variant="primary"
					:disabled="saving || Boolean(slugError)"
					@click="submit">
					<template #icon>
						<NcLoadingIcon v-if="saving" :size="20" />
						<CheckIcon v-else :size="20" />
					</template>
					{{ isEditMode ? t('integration_immich', 'Save') : t('integration_immich', 'Create link') }}
				</NcButton>
			</template>
		</template>
	</NcDialog>
</template>

<script setup>
import { ref, computed, onBeforeUnmount } from 'vue'
import {
	NcButton,
	NcCheckboxRadioSwitch,
	NcDialog,
	NcLoadingIcon,
	NcNoteCard,
	NcSelect,
	NcTextField,
} from '@nextcloud/vue'
import { translate as t } from '@nextcloud/l10n'
import { showSuccess, showError } from '@nextcloud/dialogs'
import CheckIcon from 'vue-material-design-icons/Check.vue'
import ContentCopyIcon from 'vue-material-design-icons/ContentCopy.vue'
import { createSharedLink, updateSharedLink } from '../services/api.js'
import {
	SLUG_PATTERN,
	buildSharedLinkUrl,
	computeExpiresAt,
	copyTextToClipboard,
	formatSharingError,
	getExpirationPresetOptions,
} from '../services/sharing.js'

const props = defineProps({
	link: {
		type: Object,
		default: null,
	},
	type: {
		type: String,
		default: 'INDIVIDUAL',
	},
	albumId: {
		type: String,
		default: '',
	},
	assetIds: {
		type: Array,
		default: () => [],
	},
	publicBaseUrl: {
		type: String,
		default: '',
	},
	title: {
		type: String,
		default: '',
	},
})

const emit = defineEmits(['close', 'created', 'updated'])

const isEditMode = computed(() => Boolean(props.link?.id))
const hasExistingPassword = computed(() => Boolean(props.link?.hasPassword))

const dialogTitle = computed(() => {
	if (props.title) return props.title
	return isEditMode.value
		? t('integration_immich', 'Edit share link')
		: t('integration_immich', 'Create share link')
})

const expirationOptions = getExpirationPresetOptions()

const expirationSelectOptions = computed(() => {
	if (isEditMode.value && props.link?.expiresAt) {
		return [
			{ value: 'keep', label: t('integration_immich', 'Keep current ({date})', { date: formatDate(props.link.expiresAt) }) },
			...expirationOptions,
		]
	}
	return expirationOptions
})

const description = ref(props.link?.description || '')
const selectedExpirationOption = ref(expirationSelectOptions.value[0])
const expirationPreset = computed(() => selectedExpirationOption.value?.value || 'never')
const password = ref('')
const clearPassword = ref(false)
const slug = ref(props.link?.slug || '')
const showMetadata = ref(props.link ? props.link.showMetadata !== false : true)
const allowDownload = ref(props.link ? props.link.allowDownload !== false : true)
const allowUpload = ref(props.link ? props.link.allowUpload === true : false)

const saving = ref(false)
const errorMessage = ref('')
const createdLink = ref(null)
const copied = ref(false)
let copyTimer = null

const slugError = computed(() => {
	const trimmed = slug.value.trim()
	if (!trimmed) return ''
	if (!SLUG_PATTERN.test(trimmed)) {
		return t('integration_immich', 'Slug may only contain letters, numbers, hyphens, and underscores.')
	}
	return ''
})

const createdUrl = computed(() => {
	if (!createdLink.value) return ''
	return buildSharedLinkUrl(createdLink.value, props.publicBaseUrl)
})

function formatDate(iso) {
	try {
		return new Date(iso).toLocaleString()
	} catch {
		return iso
	}
}

async function copyCreatedUrl() {
	if (!createdUrl.value) return
	try {
		await copyTextToClipboard(createdUrl.value)
		copied.value = true
		showSuccess(t('integration_immich', 'Share link copied to clipboard'))
		clearTimeout(copyTimer)
		copyTimer = setTimeout(() => {
			copied.value = false
		}, 2000)
	} catch {
		showError(t('integration_immich', 'Could not copy link to clipboard'))
	}
}

async function submit() {
	if (saving.value || slugError.value) return
	errorMessage.value = ''
	saving.value = true

	try {
		const trimmedSlug = slug.value.trim()
		if (isEditMode.value) {
			const payload = {
				description: description.value.trim(),
				slug: trimmedSlug || null,
				showMetadata: showMetadata.value,
				allowDownload: allowDownload.value,
				allowUpload: allowUpload.value,
			}
			if (expirationPreset.value !== 'keep') {
				payload.expiresAt = computeExpiresAt(expirationPreset.value)
			}
			if (clearPassword.value) {
				payload.password = null
			} else if (password.value !== '') {
				payload.password = password.value
			}

			const response = await updateSharedLink(props.link.id, payload)
			showSuccess(t('integration_immich', 'Share link updated'))
			emit('updated', response.data)
			emit('close')
		} else {
			const payload = {
				type: props.type,
				description: description.value.trim(),
				expiresAt: computeExpiresAt(expirationPreset.value),
				showMetadata: showMetadata.value,
				allowDownload: allowDownload.value,
				allowUpload: allowUpload.value,
			}
			if (props.type === 'ALBUM') {
				payload.albumId = props.albumId
			} else {
				payload.assetIds = props.assetIds
			}
			if (password.value !== '') {
				payload.password = password.value
			}
			if (trimmedSlug) {
				payload.slug = trimmedSlug
			}

			const response = await createSharedLink(payload)
			createdLink.value = response.data
			emit('created', response.data)
		}
	} catch (e) {
		const message = formatSharingError(
			e,
			isEditMode.value
				? t('integration_immich', 'Could not update share link')
				: t('integration_immich', 'Could not create share link'),
		)
		errorMessage.value = message
		showError(message)
	} finally {
		saving.value = false
	}
}

onBeforeUnmount(() => {
	clearTimeout(copyTimer)
})
</script>

<style scoped>
.shared-link-dialog {
	display: flex;
	flex-direction: column;
	gap: 14px;
	padding: 8px 0;
	min-width: 340px;
}

.shared-link-dialog__error {
	margin: 0;
}

.shared-link-dialog__field {
	display: flex;
	flex-direction: column;
	gap: 6px;
}

.shared-link-dialog__clear-password {
	margin-top: 4px;
}

.shared-link-dialog__switches {
	display: flex;
	flex-direction: column;
	gap: 8px;
	padding-top: 4px;
}

.shared-link-dialog__success-hint {
	margin: 0;
	color: var(--color-text-light);
	font-size: 14px;
}

.shared-link-dialog__url-row {
	display: flex;
	align-items: flex-end;
	gap: 8px;
}

.shared-link-dialog__url-row > :first-child {
	flex: 1;
}

@media (max-width: 520px) {
	.shared-link-dialog {
		min-width: 0;
	}

	.shared-link-dialog__url-row {
		flex-direction: column;
		align-items: stretch;
	}
}
</style>
