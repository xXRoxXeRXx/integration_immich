<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div class="batch-progress-overlay" role="status" aria-live="polite">
		<div class="batch-progress-overlay__header">
			<div class="batch-progress-overlay__text">
				<p class="batch-progress-overlay__label">{{ label }}</p>
				<p v-if="failed > 0" class="batch-progress-overlay__failed">
					{{ t('integration_immich', '{failed} failed', { failed }) }}
				</p>
			</div>
			<NcButton v-if="cancellable"
				variant="tertiary"
				class="batch-progress-overlay__cancel"
				:disabled="cancelling"
				@click="$emit('cancel')">
				{{ t('integration_immich', 'Cancel') }}
			</NcButton>
		</div>
		<NcProgressBar :value="progressPercent" size="small" />
	</div>
</template>

<script setup>
import { computed } from 'vue'
import { NcButton, NcProgressBar } from '@nextcloud/vue'
import { translate as t } from '@nextcloud/l10n'

const props = defineProps({
	label: {
		type: String,
		required: true,
	},
	completed: {
		type: Number,
		default: 0,
	},
	total: {
		type: Number,
		default: 0,
	},
	failed: {
		type: Number,
		default: 0,
	},
	cancellable: {
		type: Boolean,
		default: true,
	},
	cancelling: {
		type: Boolean,
		default: false,
	},
})

defineEmits(['cancel'])

const progressPercent = computed(() => {
	if (props.total <= 0) return 0
	return Math.min(100, Math.round((props.completed / props.total) * 100))
})
</script>

<style scoped>
.batch-progress-overlay {
	position: fixed;
	bottom: 20px;
	left: 50%;
	transform: translateX(-50%);
	z-index: 100000;
	background: var(--color-main-background);
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large);
	box-shadow: var(--filter-drop-shadow);
	padding: 12px 16px;
	min-width: 280px;
	max-width: 420px;
}

.batch-progress-overlay__header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
	margin-bottom: 8px;
}

.batch-progress-overlay__text {
	min-width: 0;
}

.batch-progress-overlay__label {
	margin: 0;
	font-size: 13px;
	color: var(--color-main-text);
}

.batch-progress-overlay__failed {
	margin: 2px 0 0;
	font-size: 12px;
	color: var(--color-error);
}

.batch-progress-overlay__cancel {
	flex-shrink: 0;
}
</style>
