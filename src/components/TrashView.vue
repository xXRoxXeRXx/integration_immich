<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div class="trash-view">
		<div v-if="count > 0 && !store.error" class="trash-view__bar">
			<span class="trash-view__bar-text">
				{{ t('integration_immich', 'Deleted files stay here until Immich removes them for good. Select files to restore them.') }}
			</span>
			<NcButton variant="secondary" :disabled="restoring" @click="showConfirm = true">
				<template #icon>
					<NcLoadingIcon v-if="restoring" :size="20" />
					<RestoreIcon v-else :size="20" />
				</template>
				{{ t('integration_immich', 'Restore all') }}
			</NcButton>
		</div>
		<TimelineView visibility="trash" />

		<NcDialog v-if="showConfirm"
			:name="t('integration_immich', 'Restore all')"
			@closing="showConfirm = false">
			<p style="padding: 8px 0">
				{{ t('integration_immich', 'Restore everything in the trash? All files go back to where they were.') }}
			</p>
			<template #actions>
				<NcButton variant="tertiary" @click="showConfirm = false">
					{{ t('integration_immich', 'Cancel') }}
				</NcButton>
				<NcButton variant="primary" @click="restoreAll">
					{{ t('integration_immich', 'Restore all') }}
				</NcButton>
			</template>
		</NcDialog>
	</div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { NcButton, NcDialog, NcLoadingIcon } from '@nextcloud/vue'
import { translate as t } from '@nextcloud/l10n'
import { showError, showSuccess } from '@nextcloud/dialogs'
import { restoreAllTrash } from '../services/api.js'
import { useImmichStore } from '../store/immich.js'
import TimelineView from './TimelineView.vue'
import RestoreIcon from 'vue-material-design-icons/DeleteRestore.vue'

const store = useImmichStore()
const showConfirm = ref(false)
const restoring = ref(false)
const count = computed(() => store.visibilityBuckets.trash.reduce((sum, bucket) => sum + (bucket.count || 0), 0))

async function restoreAll() {
	showConfirm.value = false
	if (restoring.value) return
	restoring.value = true
	try {
		await restoreAllTrash()
		showSuccess(t('integration_immich', 'Trash restored'))
		store.clearSelection()
		store.trashRestored()
	} catch (e) {
		showError(t('integration_immich', 'Error restoring files: {msg}', { msg: e.response?.data?.error || e.message }))
	} finally {
		restoring.value = false
	}
}
</script>

<style scoped>
.trash-view {
	height: 100%;
	display: flex;
	flex-direction: column;
}

.trash-view__bar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	padding: 8px 16px;
	flex-shrink: 0;
}

.trash-view__bar-text {
	color: var(--color-text-maxcontrast);
}

.trash-view > :deep(.timeline-view) {
	flex: 1;
	min-height: 0;
}
</style>
