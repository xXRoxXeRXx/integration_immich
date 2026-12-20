<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div class="layout-toggle">
		<button
			type="button"
			class="layout-toggle__btn"
			:class="{ 'layout-toggle__btn--active': store.gridLayout === 'grid' }"
			:title="t('integration_immich', 'Square grid')"
			:aria-label="t('integration_immich', 'Square grid')"
			:aria-pressed="store.gridLayout === 'grid'"
			@click="store.setGridLayout('grid')">
			<ViewGridIcon :size="16" />
		</button>
		<button
			type="button"
			class="layout-toggle__btn"
			:class="{ 'layout-toggle__btn--active': store.gridLayout === 'masonry' }"
			:title="t('integration_immich', 'Masonry grid')"
			:aria-label="t('integration_immich', 'Masonry grid')"
			:aria-pressed="store.gridLayout === 'masonry'"
			@click="store.setGridLayout('masonry')">
			<ViewQuiltIcon :size="16" />
		</button>
	</div>
</template>

<script setup>
import { translate as t } from '@nextcloud/l10n'
import ViewGridIcon from 'vue-material-design-icons/ViewGrid.vue'
import ViewQuiltIcon from 'vue-material-design-icons/ViewQuilt.vue'
import { useImmichStore } from '../store/immich.js'

const store = useImmichStore()
</script>

<style scoped>
.layout-toggle {
	display: flex;
	gap: 2px;
}

.layout-toggle__btn {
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

.layout-toggle__btn:hover {
	color: var(--color-main-text);
	background: var(--color-background-hover);
}

.layout-toggle__btn:focus-visible {
	outline: 2px solid var(--color-primary);
	outline-offset: 2px;
}

.layout-toggle__btn--active {
	color: var(--color-primary);
	background: var(--color-primary-element-light);
}
</style>
