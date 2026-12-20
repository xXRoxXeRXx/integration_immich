<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div class="browse-mode-toggle"
		role="group"
		:aria-label="t('integration_immich', 'Browse mode')">
		<button
			type="button"
			class="browse-mode-toggle__btn"
			:class="{ 'browse-mode-toggle__btn--active': mode === 'timeline' }"
			:title="t('integration_immich', 'Timeline')"
			:aria-label="t('integration_immich', 'Timeline')"
			:aria-pressed="mode === 'timeline'"
			@click="emit('select', 'timeline')">
			<TimelineIcon :size="16" />
		</button>
		<button
			type="button"
			class="browse-mode-toggle__btn"
			:class="{ 'browse-mode-toggle__btn--active': mode === 'years' }"
			:title="t('integration_immich', 'Years')"
			:aria-label="t('integration_immich', 'Years')"
			:aria-pressed="mode === 'years'"
			@click="emit('select', 'years')">
			<CalendarMonthOutlineIcon :size="16" />
		</button>
	</div>
</template>

<script setup>
import { translate as t } from '@nextcloud/l10n'
import TimelineIcon from 'vue-material-design-icons/Timeline.vue'
import CalendarMonthOutlineIcon from 'vue-material-design-icons/CalendarMonthOutline.vue'

defineProps({
	mode: {
		type: String,
		required: true,
		validator: value => value === 'timeline' || value === 'years',
	},
})

const emit = defineEmits(['select'])
</script>

<style scoped>
.browse-mode-toggle {
	display: flex;
	gap: 2px;
}

.browse-mode-toggle__btn {
	all: unset;
	box-sizing: border-box;
	width: 28px;
	height: 28px;
	border-radius: 6px;
	display: flex;
	align-items: center;
	justify-content: center;
	cursor: pointer;
	color: var(--color-text-maxcontrast);
	transition: color 0.15s ease, background 0.15s ease;
}

.browse-mode-toggle__btn:hover {
	color: var(--color-main-text);
	background: var(--color-background-hover);
}

.browse-mode-toggle__btn:focus-visible {
	outline: 2px solid var(--color-primary);
	outline-offset: 2px;
}

.browse-mode-toggle__btn--active {
	color: var(--color-primary);
	background: var(--color-primary-element-light);
}
</style>
