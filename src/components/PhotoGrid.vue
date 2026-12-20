<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div class="photo-grid" :class="{ 'photo-grid--masonry': layout === 'masonry' }">
		<div v-for="(asset, index) in assets"
			:key="asset.id"
			class="photo-grid__item"
			:class="{
				'photo-grid__item--selected': canSelect(asset) && store.selectedAssetIds.has(asset.id),
				'photo-grid__item--selection-mode': canSelect(asset) && store.isSelectionMode,
			}"
			:style="layout === 'masonry' ? { '--item-ratio': String(getItemRatio(asset)) } : {}"
			@click="handleClick(asset, index, $event)">

			<!-- Skeleton shown until image loads -->
			<div class="photo-grid__skeleton" />

			<img :ref="showIfCached"
				:src="getThumbnailUrl(asset.id, isLockedAsset(asset))"
				:alt="asset.originalFileName || ''"
				loading="lazy"
				class="photo-grid__image"
				@load="onLoad"
			>

			<!-- Hover overlay with date -->
			<div class="photo-grid__overlay">
				<span v-if="asset.localDateTime || asset.fileCreatedAt" class="photo-grid__overlay-date">
					{{ formatDate(asset) }}
				</span>
			</div>

			<!-- Video badge — pill bottom-right -->
			<div v-if="asset.isImage === false" class="photo-grid__video-badge">
				<VideoIcon :size="12" />
				<span>Video</span>
			</div>

			<!-- Favorite heart — bottom-left -->
			<div v-if="asset.isFavorite" class="photo-grid__favorite-badge">
				<HeartIcon :size="13" />
			</div>

			<!-- Top-right badges (archive + stack) -->
			<div v-if="(showArchived && asset.visibility === 'archive') || getAssetStack(asset)"
				class="photo-grid__top-right-badges">
				<div v-if="showArchived && asset.visibility === 'archive'"
					class="photo-grid__archive-badge"
					role="img"
					:aria-label="t('integration_immich', 'Archived')">
					<ArchiveIcon :size="18" />
				</div>
				<div v-if="getAssetStack(asset)"
					class="photo-grid__stack-badge"
					role="img"
					:aria-label="t('integration_immich', 'Stack of {count} items', { count: getAssetStack(asset).count })">
					<LayersIcon :size="14" />
					<span>{{ getAssetStack(asset).count }}</span>
				</div>
			</div>

			<!-- Checkbox: always rendered when selectable, hint on hover, full in selection-mode -->
			<NcCheckboxRadioSwitch
				v-if="canSelect(asset)"
				:model-value="store.selectedAssetIds.has(asset.id)"
				:aria-label="t('integration_immich', 'Select photo')"
				class="photo-grid__checkbox"
				:class="{ 'photo-grid__checkbox--checked': store.selectedAssetIds.has(asset.id) }"
				@update:model-value="onCheckboxClick(asset)" />
		</div>
	</div>
</template>

<script setup>
import { getThumbnailUrl, isLockedAsset } from '../services/api.js'
import { getAssetStack } from '../services/stacks.js'
import { useImmichStore } from '../store/immich.js'
import { getCanonicalLocale, translate as t } from '@nextcloud/l10n'
import { NcCheckboxRadioSwitch } from '@nextcloud/vue'
import VideoIcon from 'vue-material-design-icons/Play.vue'
import HeartIcon from 'vue-material-design-icons/Heart.vue'
import ArchiveIcon from 'vue-material-design-icons/ArchiveArrowDownOutline.vue'
import LayersIcon from 'vue-material-design-icons/Layers.vue'

const props = defineProps({
	assets: {
		type: Array,
		required: true,
	},
	selectable: {
		type: Boolean,
		default: false,
	},
	layout: {
		type: String,
		default: 'grid', // 'grid' | 'masonry'
	},
	// Mark archived assets with a badge
	showArchived: {
		type: Boolean,
		default: false,
	},
})

const emit = defineEmits(['click'])
const store = useImmichStore()

/**
 * Returns the aspect ratio (width / height) for a given asset.
 *
 * Sources tried in order:
 *  1. asset.ratio  — present in TimeBucketAssetResponseDto (timeline / person buckets)
 *  2. asset.width / asset.height — present in AssetResponseDto (album detail, single-asset endpoints)
 *  3. 1.0 — square fallback when no dimension data is available (e.g. map markers)
 */
function getItemRatio(asset) {
	if (asset.ratio > 0) return asset.ratio
	if (asset.width > 0 && asset.height > 0) return asset.width / asset.height
	return 1
}

function handleClick(asset, index, event) {
	// If the click originated from the checkbox element, let onCheckboxClick handle it
	// to avoid double-toggling (label click + bubbled parent click)
	if (event?.target?.closest('.photo-grid__checkbox')) return

	if (canSelect(asset) && store.isSelectionMode) {
		store.toggleAssetSelection(asset.id)
	} else {
		emit('click', asset, index)
	}
}

function onCheckboxClick(asset) {
	if (!canSelect(asset)) return
	if (!store.isSelectionMode) {
		store.enterSelectionMode()
	}
	store.toggleAssetSelection(asset.id)
}

function onLoad(e) {
	showImage(e.target)
}

function showImage(img) {
	img.classList.add('photo-grid__image--loaded')
	const skeleton = img.previousElementSibling
	if (skeleton?.classList.contains('photo-grid__skeleton')) {
		skeleton.style.display = 'none'
	}
}

// A thumbnail the browser has already (e.g. preloaded for new search results)
// shows at once: fading it in let the empty tile show through, and with a whole
// page of them the grid flashed white.
function showIfCached(img) {
	if (img && img.complete && img.naturalWidth > 0 && !img.classList.contains('photo-grid__image--loaded')) {
		img.classList.add('photo-grid__image--instant')
		showImage(img)
	}
}

function formatDate(asset) {
	const raw = asset?.localDateTime || asset?.fileCreatedAt
	if (!raw) return ''
	try {
		return new Intl.DateTimeFormat(getCanonicalLocale(), {
			day: '2-digit', month: 'short', year: 'numeric',
		}).format(new Date(raw))
	} catch { return '' }
}

function canSelect() {
	// Selection also supports read-only actions such as download and save.
	// Ownership restrictions belong on the actions, not on the selection itself.
	return props.selectable
}
</script>

<style scoped>
/* ---- Grid ---- */
.photo-grid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
	gap: 3px;
	padding: 0;
}

@media (max-width: 480px) {
	.photo-grid {
		grid-template-columns: repeat(2, 1fr);
	}
}

/* ---- Item ---- */
.photo-grid__item {
	position: relative;
	aspect-ratio: 1;
	overflow: hidden;
	border-radius: 6px;
	cursor: pointer;
	background: var(--color-background-dark);
	transition: transform 0.18s ease;
}

.photo-grid__item:hover {
	transform: scale(1.015);
	z-index: 1;
}

/* Selected: inset border via ::after — more reliable than box-shadow with overflow:hidden */
.photo-grid__item--selected::after {
	content: '';
	position: absolute;
	inset: 0;
	border: 3px solid var(--color-primary);
	border-radius: 6px;
	pointer-events: none;
	z-index: 3;
}

/* ---- Skeleton ---- */
.photo-grid__skeleton {
	position: absolute;
	inset: 0;
	background: linear-gradient(
		90deg,
		var(--color-background-dark) 25%,
		var(--color-background-hover) 50%,
		var(--color-background-dark) 75%
	);
	background-size: 200% 100%;
	animation: pg-shimmer 1.4s ease-in-out infinite;
}

@keyframes pg-shimmer {
	0%   { background-position: 200% 0; }
	100% { background-position: -200% 0; }
}

/* ---- Image — fade in on load ---- */
.photo-grid__image {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	object-fit: cover;
	display: block;
	opacity: 0;
	transition: opacity 0.25s ease;
}

.photo-grid__image--loaded {
	opacity: 1;
}

.photo-grid__image--instant {
	transition: none;
}

/* ---- Hover overlay ---- */
.photo-grid__overlay {
	position: absolute;
	inset: 0;
	background: linear-gradient(
		to top,
		rgba(0,0,0,0.55) 0%,
		transparent 45%
	);
	opacity: 0;
	transition: opacity 0.2s ease;
	display: flex;
	align-items: flex-end;
	padding: 8px;
	pointer-events: none;
}

.photo-grid__item:hover .photo-grid__overlay {
	opacity: 1;
}

.photo-grid__overlay-date {
	font-size: 11px;
	color: rgba(255,255,255,0.9);
	font-weight: 500;
	letter-spacing: 0.02em;
	line-height: 1;
	/* push away from favorite badge */
	padding-left: 22px;
}

/* ---- Video badge — pill bottom-right ---- */
.photo-grid__video-badge {
	position: absolute;
	bottom: 7px;
	right: 7px;
	background: rgba(0,0,0,0.62);
	backdrop-filter: blur(4px);
	color: #fff;
	border-radius: 20px;
	padding: 3px 7px 3px 5px;
	display: flex;
	align-items: center;
	gap: 3px;
	font-size: 10px;
	font-weight: 600;
	letter-spacing: 0.04em;
	line-height: 1;
	pointer-events: none;
}

/* ---- Favorite badge ---- */
.photo-grid__favorite-badge {
	position: absolute;
	bottom: 8px;
	left: 8px;
	color: #ff4d6d;
	filter: drop-shadow(0 1px 3px rgba(0,0,0,0.8));
	pointer-events: none;
	line-height: 0;
	transition: transform 0.15s ease;
}

.photo-grid__item:hover .photo-grid__favorite-badge {
	transform: scale(1.15);
}

/* ---- Top-right badges (archive + stack) ---- */
.photo-grid__top-right-badges {
	position: absolute;
	top: 8px;
	right: 8px;
	display: flex;
	align-items: center;
	gap: 6px;
	pointer-events: none;
}

.photo-grid__archive-badge {
	color: #fff;
	filter: drop-shadow(0 1px 3px rgba(0,0,0,0.8));
	line-height: 0;
}

.photo-grid__stack-badge {
	background: rgba(0,0,0,0.62);
	backdrop-filter: blur(4px);
	color: #fff;
	border-radius: 20px;
	padding: 3px 7px 3px 6px;
	display: inline-flex;
	align-items: center;
	gap: 3px;
	font-size: 11px;
	font-weight: 600;
	line-height: 1;
}

/* ---- Checkbox ---- */
.photo-grid__checkbox {
	position: absolute;
	top: 4px;
	left: 4px;
	z-index: 2;
	cursor: pointer;
	/* hidden by default — shown on hover or in selection-mode */
	opacity: 0;
	transform: scale(0.7);
	transition: opacity 0.15s ease, transform 0.15s ease;
}

/* Show hint on hover (non-selection-mode) */
.photo-grid__item:hover .photo-grid__checkbox {
	opacity: 0.7;
	transform: scale(1);
}

/* Always visible in selection-mode */
.photo-grid__item--selection-mode .photo-grid__checkbox {
	opacity: 1;
	transform: scale(1);
}

.photo-grid__checkbox--checked {
	opacity: 1 !important;
	transform: scale(1) !important;
}

/* ===================== Masonry layout ===================== */
/*
 * Justified rows: newest first from left to right, row by row, as in the grid.
 * Each item starts at --row-height and keeps its aspect ratio; the items of a row
 * grow in proportion to their ratio until the row is full, so they share one height.
 * The row height must match estimateMasonryBucketHeight() in virtualScrollGeometry.js.
 */
.photo-grid--masonry {
	--row-height: 200px;
	display: flex;
	flex-wrap: wrap;
	gap: 3px;
}

@media (max-width: 480px) {
	.photo-grid--masonry {
		--row-height: 120px;
	}
}

/* Takes up the space left in the last row, so that its items keep the row height */
.photo-grid--masonry::after {
	content: '';
	flex: 1000000 1 0;
}

/*
 * Masonry items use the actual aspect ratio from the API (width/height),
 * instead of the forced 1:1 square used in grid mode.
 * --item-ratio is set as an inline CSS variable per item in the template.
 */
.photo-grid--masonry .photo-grid__item {
	flex: var(--item-ratio, 1) 1 calc(var(--item-ratio, 1) * var(--row-height));
	min-width: 0;
	aspect-ratio: var(--item-ratio, 1);
	/* No scale-on-hover in masonry: rows are packed edge to edge */
	transition: none;
}

.photo-grid--masonry .photo-grid__item:hover {
	transform: none;
}
</style>
