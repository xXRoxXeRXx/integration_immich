<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<router-link :to="to"
		class="cover-tile"
		:class="{ 'cover-tile--has-cover': Boolean(coverUrl) }">
		<img v-if="coverUrl"
			:src="coverUrl"
			alt=""
			loading="lazy"
			class="cover-tile__cover"
			@error="$emit('cover-error')">
		<div v-else class="cover-tile__placeholder" aria-hidden="true">
			<ImageIcon :size="40" class="cover-tile__placeholder-icon" />
		</div>
		<span v-if="coverUrl"
			class="cover-tile__overlay"
			aria-hidden="true" />
		<div class="cover-tile__info">
			<span class="cover-tile__title">{{ title }}</span>
			<span class="cover-tile__subtitle">{{ subtitle }}</span>
		</div>
	</router-link>
</template>

<script setup>
import ImageIcon from 'vue-material-design-icons/Image.vue'

defineProps({
	to: {
		type: [String, Object],
		required: true,
	},
	title: {
		type: [String, Number],
		required: true,
	},
	subtitle: {
		type: String,
		required: true,
	},
	coverUrl: {
		type: String,
		default: null,
	},
})

defineEmits(['cover-error'])
</script>

<style scoped>
.cover-tile {
	position: relative;
	display: flex;
	align-items: flex-end;
	aspect-ratio: 1;
	border-radius: 8px;
	overflow: hidden;
	background: var(--color-background-dark);
	padding: 12px;
	box-sizing: border-box;
	text-decoration: none;
	color: inherit;
	cursor: pointer;
	transition: background 0.15s ease;
}

.cover-tile:hover {
	background: var(--color-background-hover);
}

.cover-tile:focus-visible {
	outline: 2px solid var(--color-primary);
	outline-offset: 2px;
}

.cover-tile__cover {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	object-fit: cover;
	display: block;
}

.cover-tile__placeholder {
	position: absolute;
	inset: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	pointer-events: none;
}

.cover-tile__placeholder-icon {
	color: var(--color-text-maxcontrast);
	opacity: 0.25;
}

.cover-tile__overlay {
	position: absolute;
	inset: 0;
	z-index: 1;
	background: linear-gradient(to top, rgba(0, 0, 0, 0.72) 0%, rgba(0, 0, 0, 0.22) 55%, rgba(0, 0, 0, 0.05) 100%);
	pointer-events: none;
}

.cover-tile__info {
	position: relative;
	z-index: 2;
	display: flex;
	flex-direction: column;
	gap: 2px;
	min-width: 0;
}

.cover-tile__title {
	font-size: var(--cover-tile-title-size, 18px);
	font-weight: 700;
	line-height: 1.2;
	color: var(--color-main-text);
}

.cover-tile__subtitle {
	font-size: 13px;
	color: var(--color-text-maxcontrast);
}

.cover-tile--has-cover .cover-tile__title {
	color: #fff;
	text-shadow: 0 1px 2px rgba(0, 0, 0, 0.5);
}

.cover-tile--has-cover .cover-tile__subtitle {
	color: rgba(255, 255, 255, 0.88);
	text-shadow: 0 1px 2px rgba(0, 0, 0, 0.5);
}
</style>
