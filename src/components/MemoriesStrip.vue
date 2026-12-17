<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<section v-if="store.memories.length > 0"
		class="memories-strip"
		:aria-label="t('integration_immich', 'Memories')">
		<button v-for="memory in store.memories"
			:key="memory.id"
			type="button"
			class="memories-strip__card"
			:title="memoryDay(memory)"
			@click="store.openLightbox(memory.assets, 0)">
			<img :src="getThumbnailUrl(memory.assets[0].id)"
				alt=""
				loading="lazy"
				class="memories-strip__cover">
			<span class="memories-strip__title">{{ memoryTitle(memory) }}</span>
		</button>
	</section>
</template>

<script setup>
import { watch } from 'vue'
import { translate as t } from '@nextcloud/l10n'
import { useImmichStore } from '../store/immich.js'
import { getThumbnailUrl } from '../services/api.js'
import { memoryDay, memoryTitle } from '../services/memories.js'
import { formatDay } from '../services/searchDates.js'

const store = useImmichStore()

// Again after a restore or unarchive, which may bring back an asset of a memory
watch(() => store.assetsMovedGeneration, () => store.ensureMemories(formatDay(new Date())), { immediate: true })
</script>

<style scoped>
.memories-strip {
	display: flex;
	gap: 8px;
	overflow-x: auto;
	padding: 12px 16px;
	scrollbar-width: thin;
}

.memories-strip__card {
	all: unset;
	position: relative;
	flex: 0 0 200px;
	height: 150px;
	border-radius: var(--border-radius-large);
	overflow: hidden;
	cursor: pointer;
	background: var(--color-background-dark);
}

.memories-strip__card:focus-visible {
	outline: 2px solid var(--color-primary);
	outline-offset: 2px;
}

.memories-strip__cover {
	display: block;
	width: 100%;
	height: 100%;
	object-fit: cover;
	transition: transform 0.2s ease;
}

.memories-strip__card:hover .memories-strip__cover {
	transform: scale(1.04);
}

.memories-strip__title {
	position: absolute;
	inset-inline: 0;
	bottom: 0;
	padding: 28px 10px 8px;
	/* On the photo, so independent of the theme */
	background: linear-gradient(to top, rgba(0, 0, 0, 0.65), transparent);
	color: #fff;
	font-weight: 600;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

@media (max-width: 480px) {
	.memories-strip__card {
		flex-basis: 140px;
		height: 110px;
	}
}
</style>
