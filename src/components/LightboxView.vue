<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<Teleport to="body">
		<div
			v-if="store.lightbox.visible"
			class="ic-lb"
			:class="{ 'ic-lb--info': showInfo || showAlbumPanel || showTagPanel, 'ic-lb--hidden': pickerOpen, 'ic-lb--has-stack-strip': hasStackStrip || stackForbidden }"
			ref="overlayEl"
			tabindex="-1"
			@click.self="close"
		>
			<!-- Top bar -->
			<div class="ic-lb-bar">
				<span class="ic-lb-counter">{{ currentIndex + 1 }}&thinsp;/&thinsp;{{ assets.length }}</span>
				<div class="ic-lb-bar-end">
					<button
						v-if="activeAsset"
						class="ic-lb-btn"
						:class="{ 'ic-lb-btn--loading': savingToNc }"
						:title="t('integration_immich', 'Save to Nextcloud')"
						:disabled="savingToNc"
						@click.stop="saveCurrentToNextcloud"
					>
						<NcLoadingIcon v-if="savingToNc" :size="20" />
						<svg v-else viewBox="0 0 24 24" aria-hidden="true"><path d="M15 9H5V5h10m-3 14a3 3 0 0 1-3-3 3 3 0 0 1 3-3 3 3 0 0 1 3 3 3 3 0 0 1-3 3m5-16H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V7z" /></svg>
					</button>
					<button
						v-if="activeAsset"
						class="ic-lb-btn"
						:class="{ 'ic-lb-btn--loading': downloadingAsset }"
						:title="t('integration_immich', 'Download')"
						:disabled="downloadingAsset"
						@click.stop="downloadCurrent"
					>
						<NcLoadingIcon v-if="downloadingAsset" :size="20" />
						<svg v-else viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20h14v-2H5m14-9h-4V3H9v6H5l7 7z" /></svg>
					</button>
					<button
						v-if="canOrganize"
						class="ic-lb-btn"
						:title="t('integration_immich', 'Share')"
						:aria-label="t('integration_immich', 'Share')"
						@click.stop="openShareDialog"
					>
						<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92 1.61 0 2.92-1.31 2.92-2.92s-1.31-2.92-2.92-2.92z" /></svg>
					</button>
					<button
						v-if="canOrganize"
						class="ic-lb-btn"
						:class="{ 'ic-lb-btn--active': isFavorite }"
						:title="isFavorite ? t('integration_immich', 'Remove from favorites') : t('integration_immich', 'Add to favorites')"
						:disabled="togglingFavorite"
						@click.stop="toggleFavorite"
					>
						<NcLoadingIcon v-if="togglingFavorite" :size="20" />
						<svg v-else viewBox="0 0 24 24" aria-hidden="true">
							<path v-if="isFavorite" d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54z" />
							<path v-else d="M16.5 3c-1.74 0-3.41.81-4.5 2.09C10.91 3.81 9.24 3 7.5 3 4.42 3 2 5.42 2 8.5c0 3.78 3.4 6.86 8.55 11.54L12 21.35l1.45-1.32C18.6 15.36 22 12.28 22 8.5 22 5.42 19.58 3 16.5 3zm-4.4 15.55l-.1.1-.1-.1C7.14 14.24 4 11.39 4 8.5 4 6.5 5.5 5 7.5 5c1.54 0 3.04.99 3.57 2.36h1.87C13.46 5.99 14.96 5 16.5 5c2 0 3.5 1.5 3.5 3.5 0 2.89-3.14 5.74-7.9 10.05z" />
						</svg>
					</button>
					<button
						v-if="canOrganize"
						class="ic-lb-btn"
						:class="{ 'ic-lb-btn--active': showAlbumPanel }"
						:title="t('integration_immich', 'Add to album')"
						:disabled="addingToAlbum"
						@click.stop="toggleAlbumPanel()"
					>
						<NcLoadingIcon v-if="addingToAlbum" :size="20" />
						<svg v-else viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6h-8l-2-2H4c-1.11 0-2 .89-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2m-1 8h-3v3h-2v-3h-3v-2h3V9h2v3h3z" /></svg>
					</button>
					<button
						v-if="canTagActiveAsset"
						type="button"
						class="ic-lb-btn"
						:class="{ 'ic-lb-btn--active': showTagPanel }"
						:title="t('integration_immich', 'Tags')"
						:aria-label="t('integration_immich', 'Tags')"
						@click.stop="toggleTagPanel()"
					>
						<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5,7A1.5,1.5 0 0,1 4,5.5A1.5,1.5 0 0,1 5.5,4A1.5,1.5 0 0,1 7,5.5A1.5,1.5 0 0,1 5.5,7M21.41,11.58L12.41,2.58C12.05,2.22 11.55,2 11,2H4C2.89,2 2,2.89 2,4V11C2,11.55 2.22,12.05 2.59,12.41L11.58,21.41C11.95,21.77 12.45,22 13,22C13.55,22 14.05,21.77 14.41,21.41L21.41,14.41C21.78,14.05 22,13.55 22,13C22,12.44 21.77,11.94 21.41,11.58Z" /></svg>
					</button>
					<div v-if="canManageStack" class="ic-lb-stack-menu-wrap" @click.stop>
						<button
							type="button"
							class="ic-lb-btn"
							:class="{ 'ic-lb-btn--active': showStackMenu, 'ic-lb-btn--loading': managingStack }"
							:title="t('integration_immich', 'Stack actions')"
							:aria-label="t('integration_immich', 'Stack actions')"
							:aria-expanded="showStackMenu ? 'true' : 'false'"
							aria-haspopup="menu"
							:disabled="managingStack"
							@click.stop="toggleStackMenu"
						>
							<NcLoadingIcon v-if="managingStack" :size="20" />
							<svg v-else viewBox="0 0 24 24" aria-hidden="true">
								<path d="M12,16L19.36,10.27L21,9L12,2L3,9L4.63,10.27M12,18.54L4.62,12.81L3,14.07L12,21.07L21,14.07L19.37,12.8L12,18.54Z" />
							</svg>
						</button>
						<div v-if="showStackMenu" class="ic-lb-stack-menu" role="menu">
							<button
								v-if="!isActiveStackPrimary"
								type="button"
								class="ic-lb-stack-menu__item"
								role="menuitem"
								:disabled="managingStack"
								@click.stop="setActiveAsStackCover"
							>
								{{ t('integration_immich', 'Set as cover') }}
							</button>
							<button
								v-if="!isActiveStackPrimary"
								type="button"
								class="ic-lb-stack-menu__item"
								role="menuitem"
								:disabled="managingStack"
								@click.stop="removeActiveFromStack"
							>
								{{ t('integration_immich', 'Remove from stack') }}
							</button>
							<button
								type="button"
								class="ic-lb-stack-menu__item ic-lb-stack-menu__item--danger"
								role="menuitem"
								:disabled="managingStack"
								@click.stop="unstackCurrent"
							>
								{{ t('integration_immich', 'Unstack') }}
							</button>
						</div>
					</div>
					<button
						v-if="isTrashed"
						class="ic-lb-btn"
						:class="{ 'ic-lb-btn--loading': restoringAsset }"
						:title="t('integration_immich', 'Restore')"
						:disabled="restoringAsset"
						@click.stop="restoreCurrent"
					>
						<NcLoadingIcon v-if="restoringAsset" :size="20" />
						<svg v-else viewBox="0 0 24 24" aria-hidden="true"><path d="M14,14H16L12,10L8,14H10V18H14V14M6,7H18V19C18,19.5 17.8,20 17.39,20.39C17,20.8 16.5,21 16,21H8C7.5,21 7,20.8 6.61,20.39C6.2,20 6,19.5 6,19V7M19,4V6H5V4H8.5L9.5,3H14.5L15.5,4H19Z" /></svg>
					</button>
					<button
						v-if="isOwnedAsset && !isTrashed"
						class="ic-lb-btn"
						:class="{ 'ic-lb-btn--loading': deletingAsset }"
						:title="t('integration_immich', 'Delete')"
						:disabled="deletingAsset"
						@click.stop="deleteCurrent"
					>
						<NcLoadingIcon v-if="deletingAsset" :size="20" />
						<svg v-else viewBox="0 0 24 24" aria-hidden="true"><path d="M19 4h-3.5l-1-1h-5l-1 1H5v2h14M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6z" /></svg>
					</button>
					<button
						v-if="activeAsset && !isLocked && !isTrashed"
						class="ic-lb-btn"
						:title="t('integration_immich', 'Find similar')"
						@click.stop="findSimilar"
					>
						<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.5,2C18,2 20,4 20,6.5C20,7.38 19.75,8.21 19.31,8.9L22.39,12L21,13.39L17.88,10.32C17.19,10.75 16.37,11 15.5,11C13,11 11,9 11,6.5C11,4 13,2 15.5,2M15.5,4A2.5,2.5 0 0,0 13,6.5A2.5,2.5 0 0,0 15.5,9A2.5,2.5 0 0,0 18,6.5A2.5,2.5 0 0,0 15.5,4M7.5,14.5L4,19H18L13.5,13L10,17.5L7.5,14.5M20,20A2,2 0 0,1 18,22H4A2,2 0 0,1 2,20V6A2,2 0 0,1 4,4H9.5C9.18,4.77 9,5.61 9,6.5A6.5,6.5 0 0,0 15.5,13C16.18,13 16.84,12.89 17.46,12.7L20,15.24V20Z" /></svg>
					</button>
					<button
						class="ic-lb-btn"
						:class="{ 'ic-lb-btn--active': showInfo }"
						:title="t('integration_immich', 'Info')"
						@click.stop="showStackMenu = false; showAlbumPanel = false; showTagPanel = false; showInfo = !showInfo"
					>
						<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 9h-2V7h2m0 10h-2v-6h2m-1-9A10 10 0 0 0 2 12a10 10 0 0 0 10 10 10 10 0 0 0 10-10A10 10 0 0 0 12 2z" /></svg>
					</button>
					<button class="ic-lb-btn" :title="t('integration_immich', 'Close')" @click.stop="close">
						<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" /></svg>
					</button>
				</div>
			</div>

			<!-- Prev arrow -->
			<button
				v-if="currentIndex > 0"
				class="ic-lb-arrow ic-lb-arrow--prev"
				:title="t('integration_immich', 'Previous')"
				@click.stop="navigate(-1)"
			>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<path d="M15.41 16.59L10.83 12l4.58-4.59L14 6l-6 6 6 6z" />
				</svg>
			</button>

			<!-- Media -->
			<div
				class="ic-lb-stage"
				@click.stop="showStackMenu = false"
				@dblclick.stop="onDoubleTap"
				@wheel.prevent="onWheel"
				@touchstart.passive="onTouchStart"
				@touchmove.passive="onTouchMove"
				@touchend.passive="onTouchEnd"
			>
				<!-- Preload neighbours -->
				<link v-if="prevAsset && prevAsset.isImage !== false" rel="prefetch" :href="getPreviewUrl(prevAsset.id, isLockedAsset(prevAsset))" as="image">
				<link v-if="nextAsset && nextAsset.isImage !== false" rel="prefetch" :href="getPreviewUrl(nextAsset.id, isLockedAsset(nextAsset))" as="image">

				<img
					v-if="activeAsset && activeAsset.isImage !== false"
					:src="previewSrc"
					:alt="activeAsset.originalFileName || ''"
					class="ic-lb-img"
					:style="zoomStyle"
					draggable="false"
					@mousedown.prevent="onImgMouseDown"
					@error="onMediaError"
				/>
				<video
					v-else-if="activeAsset"
					:src="videoSrc"
					controls
					autoplay
					class="ic-lb-video"
					@error="onMediaError"
				/>
			</div>

			<!-- Next arrow -->
			<button
				v-if="currentIndex < assets.length - 1"
				class="ic-lb-arrow ic-lb-arrow--next"
				:title="t('integration_immich', 'Next')"
				@click.stop="navigate(1)"
			>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					<path d="M8.59 16.59L13.17 12 8.59 7.41 10 6l6 6-6 6z" />
				</svg>
			</button>

			<!-- Caption -->
			<div v-if="activeAsset" class="ic-lb-caption">
				<span v-if="activeAsset.originalFileName" class="ic-lb-caption__name">{{ activeAsset.originalFileName }}</span>
				<span v-if="captionDate" class="ic-lb-caption__date">{{ captionDate }}</span>
			</div>

			<!-- Stack thumbnail strip -->
			<div
				v-if="hasStackStrip"
				class="ic-lb-stack-strip"
				role="listbox"
				:aria-label="t('integration_immich', 'Stack items')"
				@click.stop
			>
				<button
					v-for="member in stackMembers"
					:key="member.id"
					type="button"
					class="ic-lb-stack-thumb"
					:class="{
						'ic-lb-stack-thumb--active': member.id === activeAsset?.id,
						'ic-lb-stack-thumb--primary': member.id === stackPrimaryId,
					}"
					:aria-selected="member.id === activeAsset?.id ? 'true' : 'false'"
					:title="member.id === stackPrimaryId ? `${member.originalFileName || ''} (${t('integration_immich', 'Primary')})`.trim() : (member.originalFileName || '')"
					@click.stop="selectStackAsset(member.id)"
				>
					<img
						:src="getThumbnailUrl(member.id, isLockedAsset(member))"
						:alt="member.originalFileName || ''"
						class="ic-lb-stack-thumb__img"
						draggable="false"
					/>
					<span
						v-if="member.id === stackPrimaryId"
						class="ic-lb-stack-thumb__primary"
						:title="t('integration_immich', 'Primary')"
						:aria-label="t('integration_immich', 'Primary')"
					>
						<svg viewBox="0 0 24 24" aria-hidden="true">
							<path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z" />
						</svg>
					</span>
				</button>
			</div>

			<!-- Non-blocking stack 403 notice -->
			<div
				v-else-if="stackForbidden"
				class="ic-lb-stack-notice"
				role="status"
				@click.stop
			>
				<span class="ic-lb-stack-notice__text">
					{{ t('integration_immich', 'Stack items could not be loaded because the API key lacks the stack.read permission.') }}
				</span>
				<button
					type="button"
					class="ic-lb-stack-notice__close"
					:title="t('integration_immich', 'Close')"
					:aria-label="t('integration_immich', 'Close')"
					@click.stop="stackForbidden = false"
				>
					<svg viewBox="0 0 24 24" aria-hidden="true">
						<path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
					</svg>
				</button>
			</div>

			<!-- Info panel -->
			<Transition name="ic-lb-slide">
				<div v-if="showInfo" class="ic-lb-info" @click.stop>
					<button class="ic-lb-panel-close" :title="t('integration_immich', 'Close')" @click.stop="showInfo = false">
						<svg viewBox="0 0 24 24" aria-hidden="true">
							<path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
						</svg>
					</button>
					<!-- Loading spinner while EXIF is being fetched -->
					<div v-if="fetchingInfo" class="ic-lb-album-panel__loading">
						<NcLoadingIcon :size="24" />
					</div>
					<template v-else>
						<div v-if="assetTags.length" class="ic-lb-info__row ic-lb-info__tags">
							<span class="ic-lb-info__label">{{ t('integration_immich', 'Tags') }}</span>
							<div class="ic-lb-tag-chips">
								<span
									v-for="tag in assetTags"
									:key="tag.id"
									class="ic-lb-tag-chip"
								>
									<button
										type="button"
										class="ic-lb-tag-chip__link"
										:title="tag.value || tag.name"
										@click.stop="openTagFromLightbox(tag.id)"
									>
										<span
											class="ic-lb-tag-chip__dot"
											:class="{ 'ic-lb-tag-chip__dot--neutral': !tag.color }"
											:style="tag.color ? { backgroundColor: tag.color } : null"
											aria-hidden="true"
										/>
										<span class="ic-lb-tag-chip__label">{{ tag.value || tag.name }}</span>
									</button>
									<button
										v-if="canTagActiveAsset"
										type="button"
										class="ic-lb-tag-chip__remove"
										:title="t('integration_immich', 'Remove tag {name}', { name: tag.value || tag.name })"
										:aria-label="t('integration_immich', 'Remove tag {name}', { name: tag.value || tag.name })"
										:disabled="mutatingTagIds.has(tag.id)"
										@click.stop="removeTagFromActiveAsset(tag)"
									>
										<svg viewBox="0 0 24 24" aria-hidden="true">
											<path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
										</svg>
									</button>
								</span>
							</div>
						</div>
						<div v-for="[label, val] in infoRows" :key="label" class="ic-lb-info__row">
							<span class="ic-lb-info__label">{{ label }}</span>
							<span class="ic-lb-info__val">{{ val }}</span>
						</div>
						<p v-if="!infoRows.length && !assetTags.length" class="ic-lb-info__empty">{{ t('integration_immich', 'No metadata available') }}</p>
					</template>
				</div>
			</Transition>

			<!-- Album picker panel -->
			<Transition name="ic-lb-slide">
				<div v-if="showAlbumPanel" class="ic-lb-info ic-lb-album-panel" @click.stop>
					<button class="ic-lb-panel-close" :title="t('integration_immich', 'Close')" @click.stop="showAlbumPanel = false">
						<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" /></svg>
					</button>
					<p class="ic-lb-album-panel__title">{{ t('integration_immich', 'Add to album') }}</p>
					<div v-if="loadingAlbums" class="ic-lb-album-panel__loading">
						<NcLoadingIcon :size="24" />
					</div>
					<template v-else>
						<!-- Neues Album erstellen -->
						<div v-if="!creatingAlbum"
							class="ic-lb-album-panel__item ic-lb-album-panel__item--new"
							@click.stop="creatingAlbum = true">
							<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6z" /></svg>
							{{ t('integration_immich', 'New album') }}
						</div>
						<div v-else class="ic-lb-album-panel__new-form">
							<NcTextField
								ref="newAlbumInputEl"
								v-model="newAlbumName"
								:label="t('integration_immich', 'Album name')"
								:placeholder="t('integration_immich', 'Album name …')"
								:show-trailing-button="!!newAlbumName.trim() && !creatingNewAlbum"
								trailing-button-icon="arrowEnd"
								:trailing-button-label="t('integration_immich', 'Create album')"
								@keyup.enter="createAndAdd"
								@keyup.escape="creatingAlbum = false"
								@trailing-button-click="createAndAdd" />
						</div>
						<p v-if="albums.length === 0" class="ic-lb-info__empty">{{ t('integration_immich', 'No albums available') }}</p>
						<NcListItem v-for="album in albums"
							:key="album.id"
							:name="album.albumName"
							:active="currentAssetAlbumIds.has(album.id)"
							:aria-label="currentAssetAlbumIds.has(album.id) ? t('integration_immich', 'Already in this album') : album.albumName"
							compact
							@click.stop="currentAssetAlbumIds.has(album.id) ? null : addCurrentToAlbum(album.id)" />
					</template>
				</div>
			</Transition>

			<!-- Tag picker panel -->
			<Transition name="ic-lb-slide">
				<div v-if="showTagPanel" class="ic-lb-info ic-lb-tag-panel" @click.stop>
					<button class="ic-lb-panel-close" :title="t('integration_immich', 'Close')" @click.stop="closeTagPanel">
						<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" /></svg>
					</button>
					<p class="ic-lb-album-panel__title">{{ t('integration_immich', 'Tags') }}</p>
					<div v-if="(tagsStore.loading && !tagsStore.loaded) || (!activeAssetTagsHydrated && fetchingAssetTags)" class="ic-lb-album-panel__loading">
						<NcLoadingIcon :size="24" />
					</div>
					<div v-else-if="tagsStore.error" class="ic-lb-tag-panel__error">
						<p class="ic-lb-info__empty">{{ tagsStore.error }}</p>
						<NcButton variant="secondary" @click="tagsStore.fetchTags({ force: true })">
							{{ t('integration_immich', 'Try again') }}
						</NcButton>
					</div>
					<div v-else-if="!activeAssetTagsHydrated" class="ic-lb-tag-panel__error">
						<p class="ic-lb-info__empty">{{ t('integration_immich', 'Could not load photo tags') }}</p>
						<NcButton variant="secondary" @click="ensureExifInfo">
							{{ t('integration_immich', 'Try again') }}
						</NcButton>
					</div>
					<template v-else>
						<div class="ic-lb-tag-panel__search">
							<NcTextField
								v-model="tagSearchQuery"
								:label="t('integration_immich', 'Filter tags')"
								:placeholder="t('integration_immich', 'Filter tags …')"
								@keyup.escape.stop="tagSearchQuery = ''"
							/>
						</div>
						<template v-if="canCreateTags">
							<button
								v-if="!creatingTag"
								type="button"
								class="ic-lb-album-panel__item ic-lb-album-panel__item--new ic-lb-tag-panel__new-trigger"
								@click.stop="creatingTag = true"
							>
								<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6z" /></svg>
								{{ t('integration_immich', 'New tag') }}
							</button>
							<div v-else class="ic-lb-album-panel__new-form ic-lb-tag-panel__new-form">
								<NcTextField
									ref="newTagInputEl"
									v-model="newTagPath"
									:label="t('integration_immich', 'Tag name or path')"
									:placeholder="t('integration_immich', 'e.g. Travel/2025/Japan')"
									:show-trailing-button="!!newTagPath.trim() && !creatingNewTag"
									trailing-button-icon="arrowEnd"
									:trailing-button-label="t('integration_immich', 'Create tag')"
									@keyup.enter="createAndAssignTag"
									@keyup.escape.stop="cancelCreateTag"
									@trailing-button-click="createAndAssignTag"
								/>
							</div>
						</template>
						<p v-if="tagsStore.tags.length === 0" class="ic-lb-info__empty">
							{{ t('integration_immich', 'No tags') }}
						</p>
						<p v-else-if="visibleTagRows.length === 0" class="ic-lb-info__empty">
							{{ t('integration_immich', 'No matching tags') }}
						</p>
						<div v-else class="ic-lb-tag-panel__list" role="tree" :aria-label="t('integration_immich', 'Tags')">
							<div
								v-for="row in visibleTagRows"
								:key="row.node.id"
								class="ic-lb-tag-panel__row"
								:style="{ paddingLeft: `${12 + row.depth * 16}px` }"
							>
								<button
									v-if="row.hasChildren"
									type="button"
									class="ic-lb-tag-panel__chevron"
									:aria-expanded="row.isExpanded ? 'true' : 'false'"
									:aria-label="row.isExpanded
										? t('integration_immich', 'Collapse {name}', { name: row.node.name })
										: t('integration_immich', 'Expand {name}', { name: row.node.name })"
									@click.stop="toggleTagExpanded(row.node.id)"
								>
									<svg viewBox="0 0 24 24" aria-hidden="true">
										<path v-if="row.isExpanded" d="M7.41,8.58L12,13.17L16.59,8.58L18,10L12,16L6,10L7.41,8.58Z" />
										<path v-else d="M8.59,16.58L13.17,12L8.59,7.41L10,6L16,12L10,18L8.59,16.58Z" />
									</svg>
								</button>
								<span v-else class="ic-lb-tag-panel__chevron-spacer" aria-hidden="true" />
								<button
									type="button"
									class="ic-lb-tag-panel__row-btn"
									:class="{ 'ic-lb-tag-panel__row-btn--assigned': activeAssetTagIds.has(row.node.id) }"
									:title="row.node.value || row.node.name"
									:aria-pressed="activeAssetTagIds.has(row.node.id) ? 'true' : 'false'"
									:disabled="!activeAssetTagsHydrated || mutatingTagIds.has(row.node.id)"
									@click.stop="toggleTagForActiveAsset(row.node)"
								>
									<span
										class="ic-lb-tag-chip__dot"
										:class="{ 'ic-lb-tag-chip__dot--neutral': !row.node.color }"
										:style="row.node.color ? { backgroundColor: row.node.color } : null"
										aria-hidden="true"
									/>
									<span class="ic-lb-tag-panel__name">{{ row.node.name }}</span>
									<svg
										v-if="activeAssetTagIds.has(row.node.id)"
										class="ic-lb-tag-panel__check"
										viewBox="0 0 24 24"
										aria-hidden="true"
									>
										<path d="M21,7L9,19L3.5,13.5L4.91,12.09L9,16.17L19.59,5.59L21,7Z" />
									</svg>
								</button>
							</div>
						</div>
					</template>
				</div>
			</Transition>

		<!-- Delete confirmation dialog -->
		<NcDialog v-if="showDeleteConfirm"
			:name="t('integration_immich', 'Delete file')"
			@closing="onLbDeleteDialogAction(false)">
			<p style="padding: 8px 0">
				{{ t('integration_immich', 'Are you sure you want to delete this file? If trash is enabled in Immich, it will be moved to trash, otherwise it will be permanently deleted.') }}
			</p>
			<template #actions>
				<NcButton variant="tertiary" @click="onLbDeleteDialogAction(false)">
					{{ t('integration_immich', 'Cancel') }}
				</NcButton>
				<NcButton variant="error" @click="onLbDeleteDialogAction(true)">
					{{ t('integration_immich', 'Delete') }}
				</NcButton>
			</template>
		</NcDialog>

		<!-- Unstack confirmation dialog -->
		<NcDialog v-if="showUnstackConfirm"
			:name="t('integration_immich', 'Unstack')"
			@closing="onUnstackDialogAction(false)">
			<p style="padding: 8px 0">
				{{ t('integration_immich', 'Are you sure you want to dissolve this stack? All photos and videos will remain in your library as individual items.') }}
			</p>
			<template #actions>
				<NcButton variant="tertiary" @click="onUnstackDialogAction(false)">
					{{ t('integration_immich', 'Cancel') }}
				</NcButton>
				<NcButton variant="primary" @click="onUnstackDialogAction(true)">
					{{ t('integration_immich', 'Unstack') }}
				</NcButton>
			</template>
		</NcDialog>

		<!-- Share dialog -->
		<SharedLinkDialog v-if="showShareDialog && activeAsset"
			type="INDIVIDUAL"
			:asset-ids="[activeAsset.id]"
			@close="showShareDialog = false" />
		</div>
	</Teleport>
</template>

<script setup>
import { ref, computed, watch, nextTick, onBeforeUnmount } from 'vue'
import { useImmichStore } from '../store/immich.js'
import { useTagsStore } from '../store/tags.js'
import { useRoute, useRouter } from 'vue-router'
import { getThumbnailUrl, getPreviewUrl, getVideoUrl, getAssetInfo, getStack, updateStack, removeStackAsset, deleteStack, downloadAssets, saveAssetsToNextcloud, getAlbums, addAssetsToAlbum, updateAsset, createAlbum, deleteAssets, restoreAssets, isLockedAsset, tagAssets, untagAssets } from '../services/api.js'
import { getAssetStack, orderStackAssets } from '../services/stacks.js'
import { findTagByPath, normalizeTagPath } from '../services/tagTree.js'
import { useTagTree } from '../composables/useTagTree.js'
import SharedLinkDialog from './SharedLinkDialog.vue'
import { showSuccess, showError, getFilePickerBuilder, FilePickerClosed } from '@nextcloud/dialogs'
import { translate as t, getCanonicalLocale } from '@nextcloud/l10n'
import { NcButton, NcDialog, NcLoadingIcon, NcListItem, NcTextField } from '@nextcloud/vue'
import { useFormatTime } from '@nextcloud/vue/composables/useFormatDateTime'
import { useHotKey } from '@nextcloud/vue/composables/useHotKey'
import { logger } from '../services/logger.js'

const store = useImmichStore()
const tagsStore = useTagsStore()
const route = useRoute()
const overlayEl = ref(null)
const showInfo = ref(false)
const fetchingInfo = ref(false)
const downloadingAsset = ref(false)
const deletingAsset = ref(false)
const restoringAsset = ref(false)
const showDeleteConfirm = ref(false)
let pendingLbDeleteResolve = null
const showUnstackConfirm = ref(false)
let pendingUnstackResolve = null
const showShareDialog = ref(false)

function openShareDialog() {
	if (!canOrganize.value || !activeAsset.value) return
	showInfo.value = false
	showAlbumPanel.value = false
	showTagPanel.value = false
	showStackMenu.value = false
	showShareDialog.value = true
}
const savingToNc = ref(false)
const pickerOpen = ref(false)
const showAlbumPanel = ref(false)
const showTagPanel = ref(false)
const { searchQuery: tagSearchQuery, visibleRows: visibleTagRows, toggleExpand: toggleTagExpanded } = useTagTree(() => tagsStore.tree)
const creatingTag = ref(false)
const newTagPath = ref('')
const newTagInputEl = ref(null)
const creatingNewTag = ref(false)
const albums = ref([])
const loadingAlbums = ref(false)
const addingToAlbum = ref(false)
const togglingFavorite = ref(false)

// New album creation inside panel
const creatingAlbum = ref(false)
const newAlbumName = ref('')
const newAlbumInputEl = ref(null)
const creatingNewAlbum = ref(false)

// IDs of albums the current asset is already in (populated when panel opens)
const currentAssetAlbumIds = ref(new Set())

// --- Zoom/Pan state ---
const zoomLevel = ref(1)
const panX = ref(0)
const panY = ref(0)
const isPanning = ref(false)
let panStart = { x: 0, y: 0, px: 0, py: 0 }

const zoomStyle = computed(() => {
	if (zoomLevel.value === 1) return {}
	return {
		transform: `scale(${zoomLevel.value}) translate(${panX.value / zoomLevel.value}px, ${panY.value / zoomLevel.value}px)`,
		cursor: isPanning.value ? 'grabbing' : 'grab',
		transition: isPanning.value ? 'none' : 'transform 0.2s ease',
	}
})

function resetZoom() {
	zoomLevel.value = 1
	panX.value = 0
	panY.value = 0
}

function onDoubleTap(e) {
	if (activeAsset.value?.isImage === false) return
	if (zoomLevel.value > 1) {
		resetZoom()
	} else {
		zoomLevel.value = 2.5
	}
}

function onWheel(e) {
	if (activeAsset.value?.isImage === false) return
	const delta = e.deltaY > 0 ? -0.2 : 0.2
	zoomLevel.value = Math.max(1, Math.min(5, zoomLevel.value + delta))
	if (zoomLevel.value === 1) { panX.value = 0; panY.value = 0 }
}


// Mouse pan
function onImgMouseDown(e) {
	if (zoomLevel.value <= 1) return
	isPanning.value = true
	panStart = { x: e.clientX, y: e.clientY, px: panX.value, py: panY.value }
	window.addEventListener('mousemove', onImgMouseMove)
	window.addEventListener('mouseup', onImgMouseUp)
}
function onImgMouseMove(e) {
	if (!isPanning.value) return
	panX.value = panStart.px + (e.clientX - panStart.x)
	panY.value = panStart.py + (e.clientY - panStart.y)
}
function onImgMouseUp() {
	isPanning.value = false
	window.removeEventListener('mousemove', onImgMouseMove)
	window.removeEventListener('mouseup', onImgMouseUp)
}

// --- Touch / Swipe ---
let touchStartX = 0
let touchStartY = 0
let touchStartDist = 0
let touchZoomBase = 1

function onTouchStart(e) {
	if (e.touches.length === 1) {
		touchStartX = e.touches[0].clientX
		touchStartY = e.touches[0].clientY
	} else if (e.touches.length === 2) {
		touchStartDist = Math.hypot(
			e.touches[0].clientX - e.touches[1].clientX,
			e.touches[0].clientY - e.touches[1].clientY
		)
		touchZoomBase = zoomLevel.value
	}
}

function onTouchMove(e) {
	if (e.touches.length === 2) {
		const dist = Math.hypot(
			e.touches[0].clientX - e.touches[1].clientX,
			e.touches[0].clientY - e.touches[1].clientY
		)
		zoomLevel.value = Math.max(1, Math.min(5, touchZoomBase * (dist / touchStartDist)))
	}
}

function onTouchEnd(e) {
	if (e.changedTouches.length === 1 && zoomLevel.value <= 1) {
		const dx = e.changedTouches[0].clientX - touchStartX
		const dy = e.changedTouches[0].clientY - touchStartY
		if (Math.abs(dx) > 40 && Math.abs(dy) < 60) {
			if (dx < 0) navigate(1)
			else navigate(-1)
		}
	}
	if (zoomLevel.value <= 1) { panX.value = 0; panY.value = 0 }
}

// --- Navigation ---
function navigate(dir) {
	resetZoom()
	if (dir < 0) store.lightboxPrev()
	else store.lightboxNext()
}

const assets = computed(() => store.lightbox.assets ?? [])
const currentIndex = computed(() => store.lightbox.currentIndex ?? 0)
const currentAsset = computed(() => assets.value[currentIndex.value] ?? null)

// --- Stack state ---
const stackIdLoaded = ref(null)
const stackMembers = ref([])
const stackPrimaryId = ref(null)
const activeStackAssetId = ref(null)
const loadingStack = ref(false)
const stackForbidden = ref(false)
const showStackMenu = ref(false)
const managingStack = ref(false)
let stackLoadSeq = 0
let stackAbortController = null
let loadedForOuterKey = null

const currentStackMeta = computed(() => getAssetStack(currentAsset.value))
const currentStackId = computed(() => stackIdLoaded.value || currentStackMeta.value?.id || null)
const hasStackStrip = computed(() => stackMembers.value.length > 1)
const activeStackIndex = computed(() => stackMembers.value.findIndex(a => a.id === activeStackAssetId.value))
const isActiveStackPrimary = computed(() => Boolean(stackPrimaryId.value && activeAsset.value?.id === stackPrimaryId.value))

const activeAsset = computed(() => {
	if (stackMembers.value.length > 0 && activeStackAssetId.value) {
		const member = stackMembers.value.find(a => a.id === activeStackAssetId.value)
		if (member) {
			if (!member.ownerId && currentAsset.value?.ownerId) {
				return { ...member, ownerId: currentAsset.value.ownerId }
			}
			return member
		}
	}
	return currentAsset.value
})

function abortStackLoad() {
	if (stackAbortController) {
		stackAbortController.abort()
		stackAbortController = null
	}
}

function resetStackState() {
	stackLoadSeq++
	abortStackLoad()
	stackIdLoaded.value = null
	stackMembers.value = []
	stackPrimaryId.value = null
	activeStackAssetId.value = null
	loadingStack.value = false
	stackForbidden.value = false
	showStackMenu.value = false
}

async function loadStack(stackId) {
	const seq = ++stackLoadSeq
	abortStackLoad()
	const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
	stackAbortController = controller
	loadingStack.value = true
	stackForbidden.value = false

	try {
		const response = await getStack(stackId, controller?.signal ?? null)
		if (seq !== stackLoadSeq || !store.lightbox.visible) return

		const data = response.data || {}
		const primaryId = data.primaryAssetId || currentStackMeta.value?.primaryAssetId || currentAsset.value?.id || null
		const ordered = orderStackAssets(data.assets, primaryId)
		if (ordered.length > 1) {
			stackIdLoaded.value = data.id || stackId
			stackMembers.value = ordered
			stackPrimaryId.value = primaryId || ordered[0].id
			const openedAssetId = currentAsset.value?.id
			activeStackAssetId.value = (openedAssetId && ordered.some(m => m.id === openedAssetId))
				? openedAssetId
				: ordered[0].id
		} else {
			stackIdLoaded.value = null
			stackMembers.value = []
			stackPrimaryId.value = null
			activeStackAssetId.value = null
		}
	} catch (e) {
		if (seq !== stackLoadSeq || e?.name === 'CanceledError' || e?.code === 'ERR_CANCELED') return
		if (e?.response?.status === 403) {
			stackForbidden.value = true
		} else {
			logger.error('Failed to load stack ' + stackId, { error: e })
		}
	} finally {
		if (seq === stackLoadSeq) {
			loadingStack.value = false
			if (stackAbortController === controller) {
				stackAbortController = null
			}
		}
	}
}

function selectStackAsset(assetId) {
	if (!stackMembers.value.some(a => a.id === assetId)) return
	showStackMenu.value = false
	activeStackAssetId.value = assetId
}

function navigateStack(dir) {
	if (!hasStackStrip.value) return
	const idx = activeStackIndex.value
	if (idx === -1) return
	const nextIdx = idx + dir
	if (nextIdx >= 0 && nextIdx < stackMembers.value.length) {
		selectStackAsset(stackMembers.value[nextIdx].id)
	}
}

const isFavorite = computed(() => activeAsset.value?.isFavorite === true)
const isOwnedAsset = computed(() => {
	if (route.name === 'partner-detail') return false
	const ownerId = activeAsset.value?.ownerId ?? currentAsset.value?.ownerId
	return !ownerId || Boolean(store.currentUserId && ownerId === store.currentUserId)
})
// The Locked Folder's assets are read with its session; they belong to no album or favorites.
const isLocked = computed(() => isLockedAsset(activeAsset.value))
const isTrashed = computed(() => activeAsset.value?.isTrashed === true)
const canOrganize = computed(() => isOwnedAsset.value && !isLocked.value && !isTrashed.value)
const canTagActiveAsset = computed(() => canOrganize.value && tagsStore.capabilities.canTagAssets)
const canCreateTags = computed(() => canTagActiveAsset.value && tagsStore.capabilities.canCreate)
const canManageStack = computed(() => hasStackStrip.value && canOrganize.value && Boolean(currentStackId.value))

function toggleStackMenu() {
	if (!canManageStack.value || managingStack.value) return
	showStackMenu.value = !showStackMenu.value
}

function onUnstackDialogAction(confirmed) {
	showUnstackConfirm.value = false
	pendingUnstackResolve?.(confirmed)
	pendingUnstackResolve = null
}

async function setActiveAsStackCover() {
	const stackId = currentStackId.value
	const asset = activeAsset.value
	if (!canManageStack.value || !stackId || !asset || isActiveStackPrimary.value || managingStack.value) return

	showStackMenu.value = false
	managingStack.value = true
	try {
		await updateStack(stackId, asset.id)
		stackPrimaryId.value = asset.id
		const ordered = orderStackAssets(stackMembers.value, asset.id)
		stackMembers.value = ordered
		const updatedOuter = {
			...asset,
			stack: { id: stackId, assetCount: ordered.length, primaryAssetId: asset.id },
		}
		loadedForOuterKey = `${currentIndex.value}:${updatedOuter.id}`
		store.patchLightboxAsset(currentIndex.value, updatedOuter)
		store.notifyStacksChanged()
		showSuccess(t('integration_immich', 'Cover photo updated'))
	} catch (e) {
		showError(t('integration_immich', 'Error updating stack: {msg}', { msg: e.response?.data?.error || e.message }))
	} finally {
		managingStack.value = false
	}
}

function reconcileRemovedStackMember(assetId) {
	const stackId = currentStackId.value
	const removedIdx = stackMembers.value.findIndex(m => m.id === assetId)
	const remaining = stackMembers.value.filter(m => m.id !== assetId)
	const nextMember = remaining[Math.min(removedIdx, remaining.length - 1)] ?? null

	if (remaining.length <= 1) {
		stackIdLoaded.value = null
		stackMembers.value = []
		stackPrimaryId.value = null
		activeStackAssetId.value = null
		if (remaining[0]) {
			const updatedOuter = { ...remaining[0], stack: null }
			loadedForOuterKey = `${currentIndex.value}:${updatedOuter.id}`
			store.patchLightboxAsset(currentIndex.value, updatedOuter)
		}
		return
	}

	const newPrimaryId = stackPrimaryId.value === assetId ? remaining[0].id : stackPrimaryId.value
	const ordered = orderStackAssets(remaining, newPrimaryId)
	stackMembers.value = ordered
	stackPrimaryId.value = newPrimaryId
	activeStackAssetId.value = nextMember?.id ?? ordered[0].id
	const newPrimary = ordered[0]
	const updatedOuter = {
		...newPrimary,
		stack: stackId ? { id: stackId, assetCount: ordered.length, primaryAssetId: newPrimary.id } : null,
	}
	loadedForOuterKey = `${currentIndex.value}:${updatedOuter.id}`
	store.patchLightboxAsset(currentIndex.value, updatedOuter)
}

async function removeActiveFromStack() {
	const stackId = currentStackId.value
	const asset = activeAsset.value
	if (!canManageStack.value || !stackId || !asset || isActiveStackPrimary.value || managingStack.value) return

	showStackMenu.value = false
	managingStack.value = true
	try {
		await removeStackAsset(stackId, asset.id)
		reconcileRemovedStackMember(asset.id)
		store.notifyStacksChanged()
		showSuccess(t('integration_immich', 'Removed from stack'))
	} catch (e) {
		showError(t('integration_immich', 'Error removing from stack: {msg}', { msg: e.response?.data?.error || e.message }))
	} finally {
		managingStack.value = false
	}
}

async function unstackCurrent() {
	const stackId = currentStackId.value
	const asset = activeAsset.value
	if (!canManageStack.value || !stackId || !asset || managingStack.value) return

	showStackMenu.value = false
	const confirmed = await new Promise((resolve) => {
		pendingUnstackResolve = resolve
		showUnstackConfirm.value = true
	})
	if (!confirmed) return

	managingStack.value = true
	try {
		await deleteStack(stackId)
		const dissolvedMembers = stackMembers.value.length > 0
			? stackMembers.value.map(m => ({ ...m, stack: null }))
			: [{ ...asset, stack: null }]
		const activeOffset = Math.max(0, dissolvedMembers.findIndex(m => m.id === asset.id))
		const nextOuterIndex = currentIndex.value + activeOffset
		stackIdLoaded.value = null
		stackMembers.value = []
		stackPrimaryId.value = null
		activeStackAssetId.value = null
		loadedForOuterKey = `${nextOuterIndex}:${asset.id}`
		store.replaceLightboxAssetWithList(currentIndex.value, dissolvedMembers, nextOuterIndex)
		store.notifyStacksChanged()
		showSuccess(t('integration_immich', 'Stack dissolved'))
	} catch (e) {
		showError(t('integration_immich', 'Error unstacking: {msg}', { msg: e.response?.data?.error || e.message }))
	} finally {
		managingStack.value = false
	}
}
const prevAsset = computed(() => currentIndex.value > 0 ? assets.value[currentIndex.value - 1] : null)
const nextAsset = computed(() => currentIndex.value < assets.value.length - 1 ? assets.value[currentIndex.value + 1] : null)
const previewSrc = computed(() => activeAsset.value ? getPreviewUrl(activeAsset.value.id, isLocked.value) : '')
const videoSrc = computed(() => activeAsset.value ? getVideoUrl(activeAsset.value.id, isLocked.value) : '')

function formatDate(asset) {
	const raw = asset?.localDateTime || asset?.fileCreatedAt || asset?.exifInfo?.dateTimeOriginal
	if (!raw) return ''
	try {
		return new Intl.DateTimeFormat(getCanonicalLocale(), {
			year: 'numeric', month: 'long', day: 'numeric',
			hour: '2-digit', minute: '2-digit',
		}).format(new Date(raw))
	} catch { return '' }
}

// Reactive formatted date for the lightbox caption using NC locale
const _captionTimestamp = computed(() => {
	const asset = activeAsset.value
	const raw = asset?.localDateTime || asset?.fileCreatedAt || asset?.exifInfo?.dateTimeOriginal
	return raw ? new Date(raw) : new Date(0)
})
const _captionDateFormatted = useFormatTime(_captionTimestamp, {
	format: { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' },
})
const captionDate = computed(() => {
	const asset = activeAsset.value
	const raw = asset?.localDateTime || asset?.fileCreatedAt || asset?.exifInfo?.dateTimeOriginal
	return raw ? _captionDateFormatted.value : ''
})

const infoRows = computed(() => {
	const asset = activeAsset.value
	if (!asset) return []
	const e = asset.exifInfo || {}
	const rows = []
	const date = formatDate(asset)
	if (date) rows.push([t('integration_immich', 'Date'), date])
	const camera = [e.make, e.model].filter(Boolean).join(' ')
	if (camera) rows.push([t('integration_immich', 'Camera'), camera])
	if (e.lensModel) rows.push([t('integration_immich', 'Lens'), e.lensModel])
	const exposure = [
		e.fNumber ? `f/${e.fNumber}` : null,
		e.exposureTime ? `${e.exposureTime}s` : null,
		e.iso ? `ISO\u00a0${e.iso}` : null,
		e.focalLength ? `${e.focalLength}\u00a0mm` : null,
	].filter(Boolean)
	if (exposure.length) rows.push([t('integration_immich', 'Exposure'), exposure.join('  ·  ')])
	const location = [e.city, e.state, e.country].filter(Boolean).join(', ')
	if (location) rows.push([t('integration_immich', 'Location'), location])
	if (e.fileSizeInByte) rows.push([t('integration_immich', 'Size'), (e.fileSizeInByte / 1024 / 1024).toFixed(1) + '\u00a0MB'])
	if (asset.originalFileName) rows.push([t('integration_immich', 'Filename'), asset.originalFileName])
	return rows
})

const assetTags = computed(() => {
	const raw = activeAsset.value?.tags
	if (!Array.isArray(raw) || raw.length === 0) return []
	const seen = new Set()
	const list = []
	for (const tag of raw) {
		if (!tag || typeof tag.id !== 'string' || !tag.id || seen.has(tag.id)) continue
		seen.add(tag.id)
		const fromStore = tagsStore.byId[tag.id]
		const value = fromStore?.value || tag.value || tag.name || ''
		const name = fromStore?.name || tag.name || value
		const color = fromStore?.color ?? (typeof tag.color === 'string' && tag.color.trim() ? tag.color.trim() : null)
		list.push({
			id: tag.id,
			name,
			value,
			color,
			parentId: fromStore?.parentId ?? tag.parentId ?? null,
		})
	}
	return list.sort((a, b) => (a.value || a.name).localeCompare(b.value || b.name, undefined, { sensitivity: 'base' }))
})

const mutatingTagIds = ref(new Set())
const fetchingAssetTags = ref(false)
const activeAssetTagsHydrated = computed(() => Array.isArray(activeAsset.value?.tags))
const assetTagMutationSeq = new Map()

function setTagMutating(tagId, busy) {
	const next = new Set(mutatingTagIds.value)
	if (busy) next.add(tagId)
	else next.delete(tagId)
	mutatingTagIds.value = next
}

function patchActiveAssetTags(assetId, nextTags, { mode = null, tag = null } = {}) {
	assetTagMutationSeq.set(assetId, (assetTagMutationSeq.get(assetId) || 0) + 1)
	const memberIdx = stackMembers.value.findIndex(m => m.id === assetId)
	if (memberIdx !== -1) {
		stackMembers.value = stackMembers.value.map((m, idx) => idx === memberIdx ? { ...m, tags: nextTags } : m)
	}
	if (currentAsset.value?.id === assetId) {
		store.patchLightboxAsset(currentIndex.value, { ...currentAsset.value, tags: nextTags })
	}
	if (mode === 'add' && tag) {
		store.patchAssetsTags([assetId], [tag], 'add')
	} else if (mode === 'remove' && tag?.id) {
		store.patchAssetsTags([assetId], [tag.id], 'remove')
		store.removeAssetsFromTagView(tag.id, [assetId])
	}
}

async function removeTagFromActiveAsset(tag) {
	const asset = activeAsset.value
	if (!canTagActiveAsset.value || !asset || !tag?.id || mutatingTagIds.value.has(tag.id)) return
	setTagMutating(tag.id, true)
	try {
		await untagAssets(tag.id, [asset.id])
		const nextTags = assetTags.value.filter(t => t.id !== tag.id)
		patchActiveAssetTags(asset.id, nextTags, { mode: 'remove', tag })
		showSuccess(t('integration_immich', 'Tag removed'))
	} catch (e) {
		showError(t('integration_immich', 'Error removing tag: {msg}', { msg: e.response?.data?.error || e.message }))
	} finally {
		setTagMutating(tag.id, false)
	}
}

const activeAssetTagIds = computed(() => new Set(assetTags.value.map(t => t.id)))

function closeTagPanel() {
	showTagPanel.value = false
	tagSearchQuery.value = ''
	creatingTag.value = false
	newTagPath.value = ''
}

function cancelCreateTag() {
	creatingTag.value = false
	newTagPath.value = ''
}

async function createAndAssignTag() {
	const asset = activeAsset.value
	const normalized = normalizeTagPath(newTagPath.value)
	if (!canCreateTags.value || !asset || !activeAssetTagsHydrated.value || !normalized || creatingNewTag.value) return
	creatingNewTag.value = true
	try {
		const created = await tagsStore.createTag(normalized)
		const targetTag = findTagByPath(normalized, created, tagsStore.tags)
		if (targetTag?.id) {
			if (!activeAssetTagIds.value.has(targetTag.id)) {
				await tagAssets([targetTag.id], [asset.id])
				const addedTag = {
					id: targetTag.id,
					name: targetTag.name || targetTag.value || normalized,
					value: targetTag.value || targetTag.name || normalized,
					color: targetTag.color || null,
					parentId: targetTag.parentId || null,
				}
				patchActiveAssetTags(asset.id, [...assetTags.value, addedTag], { mode: 'add', tag: addedTag })
			}
			showSuccess(t('integration_immich', 'Tag created and added'))
		} else {
			showSuccess(t('integration_immich', 'Tag created'))
		}
		creatingTag.value = false
		newTagPath.value = ''
	} catch (e) {
		showError(t('integration_immich', 'Error creating tag: {msg}', { msg: e.response?.data?.error || e.message }))
	} finally {
		creatingNewTag.value = false
	}
}

function toggleTagPanel() {
	if (!canTagActiveAsset.value) return
	if (showTagPanel.value) {
		closeTagPanel()
		return
	}
	showInfo.value = false
	showAlbumPanel.value = false
	showStackMenu.value = false
	showTagPanel.value = true
	if (!tagsStore.loaded && !tagsStore.loading) {
		tagsStore.fetchTags()
	}
	if (!activeAssetTagsHydrated.value && !fetchingAssetTags.value) {
		ensureExifInfo()
	}
}

async function toggleTagForActiveAsset(node) {
	const asset = activeAsset.value
	if (!canTagActiveAsset.value || !asset || !activeAssetTagsHydrated.value || !node?.id || mutatingTagIds.value.has(node.id)) return
	if (activeAssetTagIds.value.has(node.id)) {
		await removeTagFromActiveAsset(node)
		return
	}
	setTagMutating(node.id, true)
	try {
		await tagAssets([node.id], [asset.id])
		const addedTag = {
			id: node.id,
			name: node.name,
			value: node.value || node.name,
			color: node.color || null,
			parentId: node.parentId || null,
		}
		patchActiveAssetTags(asset.id, [...assetTags.value, addedTag], { mode: 'add', tag: addedTag })
		showSuccess(t('integration_immich', 'Tag added'))
	} catch (e) {
		showError(t('integration_immich', 'Error adding tag: {msg}', { msg: e.response?.data?.error || e.message }))
	} finally {
		setTagMutating(node.id, false)
	}
}

function openTagFromLightbox(tagId) {
	if (!tagId) return
	close()
	router.push({ name: 'tag-detail', params: { id: tagId } })
}

let exifFetchSeq = 0
async function ensureExifInfo() {
	const asset = activeAsset.value
	if (!asset) return
	const needsExif = !asset.exifInfo
	const needsTags = !Array.isArray(asset.tags)
	if (!needsExif && !needsTags) return
	const seq = ++exifFetchSeq
	const targetIndex = currentIndex.value
	const startTagMutSeq = assetTagMutationSeq.get(asset.id) || 0
	if (needsExif) {
		fetchingInfo.value = true
	}
	if (needsTags) {
		fetchingAssetTags.value = true
	}
	try {
		const response = await getAssetInfo(asset.id, isLockedAsset(asset))
		if (seq !== exifFetchSeq || activeAsset.value?.id !== asset.id) return
		const full = response?.data
		if (full && typeof full === 'object') {
			const tagsMutatedDuringFetch = (assetTagMutationSeq.get(asset.id) || 0) !== startTagMutSeq
			const latestAsset = activeAsset.value
			const mergedTags = tagsMutatedDuringFetch
				? (Array.isArray(latestAsset?.tags) ? latestAsset.tags : [])
				: (Array.isArray(full.tags) ? full.tags : (Array.isArray(latestAsset?.tags) ? latestAsset.tags : []))
			const merged = {
				...latestAsset,
				...full,
				tags: mergedTags,
				isImage: latestAsset?.isImage !== undefined ? latestAsset.isImage : full.type !== 'VIDEO',
			}
			const memberIdx = stackMembers.value.findIndex(m => m.id === asset.id)
			if (memberIdx !== -1) {
				stackMembers.value = stackMembers.value.map((m, idx) => idx === memberIdx ? merged : m)
			}
			if (currentAsset.value?.id === asset.id) {
				store.patchLightboxAsset(targetIndex, { ...currentAsset.value, ...full, tags: mergedTags })
			}
		}
	} catch (e) {
		if (seq !== exifFetchSeq) return
		// Log technical details; info panel shows "No metadata available" to the user
		logger.error('Failed to fetch EXIF info for asset ' + asset.id, { error: e })
	} finally {
		if (seq === exifFetchSeq) {
			fetchingInfo.value = false
			fetchingAssetTags.value = false
		}
	}
}

async function downloadCurrent() {
	const asset = activeAsset.value
	if (!asset || downloadingAsset.value) return
	downloadingAsset.value = true
	try {
		const response = await downloadAssets([asset.id], isLocked.value)
		const disposition = response.headers?.['content-disposition'] ?? ''
		let fileName = asset.originalFileName || 'immich-download.bin'
		const match = disposition.match(/filename="?([^";\n]+)"?/)
		if (match) fileName = match[1]
		const url = URL.createObjectURL(response.data)
		const a = document.createElement('a')
		a.href = url
		a.download = fileName
		document.body.appendChild(a)
		a.click()
		document.body.removeChild(a)
		URL.revokeObjectURL(url)
	} catch (e) {
		showError(t('integration_immich', 'Error downloading: {msg}', { msg: e.message }))
	} finally {
		downloadingAsset.value = false
	}
}

async function saveCurrentToNextcloud() {
	const asset = activeAsset.value
	if (!asset || savingToNc.value) return

	const picker = getFilePickerBuilder(t('integration_immich', 'Choose save location in Nextcloud'))
		.setMultiSelect(false)
		.allowDirectories(true)
		.addButton({
			label: t('integration_immich', 'Save here'),
			type: 'primary',
			callback: () => {},
		})
		.build()

	let path
	pickerOpen.value = true
	try {
		path = await picker.pick()
	} catch (e) {
		pickerOpen.value = false
		if (!(e instanceof FilePickerClosed)) {
			showError(t('integration_immich', 'Error opening folder dialog'))
		}
		return
	}
	pickerOpen.value = false

	if (!path) return

	savingToNc.value = true
	try {
		const response = await saveAssetsToNextcloud([asset.id], path, isLocked.value)
		const { saved, failed } = response.data
		if (failed === 0) {
			showSuccess(t('integration_immich', 'File saved to Nextcloud'))
		} else {
			showError(t('integration_immich', 'Save failed'))
		}
	} catch (e) {
		if (store.lockedSaveAnswer(e) === null) {
			showError(t('integration_immich', 'Error saving: {msg}', { msg: e.message }))
		} else {
			showError(t('integration_immich', 'The Locked Folder locked itself. Enter your PIN and save again.'))
		}
	} finally {
		savingToNc.value = false
	}
}

// A Locked Folder photo or video that fails to load may mean a lapsed PIN (423): its view asks.
function onMediaError() {
	if (isLocked.value) store.checkLockedFolder()
}

async function toggleFavorite() {
	const asset = activeAsset.value
	if (!canOrganize.value || !asset || togglingFavorite.value) return
	togglingFavorite.value = true
	const newVal = !asset.isFavorite
	try {
		await updateAsset(asset.id, { isFavorite: newVal })
		if (stackMembers.value.some(m => m.id === asset.id)) {
			stackMembers.value = stackMembers.value.map(m => m.id === asset.id ? { ...m, isFavorite: newVal } : m)
		}
		store.patchAssetFavorite([asset.id], newVal)
		showSuccess(newVal
			? t('integration_immich', 'Added to favorites')
			: t('integration_immich', 'Removed from favorites'))
	} catch (e) {
		showError(t('integration_immich', 'Error: {msg}', { msg: e.message }))
	} finally {
		togglingFavorite.value = false
	}
}

function onLbDeleteDialogAction(confirmed) {
	showDeleteConfirm.value = false
	pendingLbDeleteResolve?.(confirmed)
	pendingLbDeleteResolve = null
}

async function restoreCurrent() {
	const asset = activeAsset.value
	if (!isTrashed.value || !asset || restoringAsset.value) return
	restoringAsset.value = true
	const assetId = asset.id
	try {
		await restoreAssets([assetId])
		store.removeAssetFromLightbox(assetId)
		store.trashRestored()
		showSuccess(t('integration_immich', '{count} file(s) restored', { count: 1 }))
		if (assets.value.length === 0) close()
	} catch (e) {
		showError(t('integration_immich', 'Error restoring files: {msg}', { msg: e.response?.data?.error || e.message }))
	} finally {
		restoringAsset.value = false
	}
}

async function deleteCurrent() {
	const asset = activeAsset.value
	if (!isOwnedAsset.value || !asset || deletingAsset.value) return

	const confirmed = await new Promise((resolve) => {
		pendingLbDeleteResolve = resolve
		showDeleteConfirm.value = true
	})

	if (!confirmed) return

	deletingAsset.value = true
	const assetId = asset.id
	const isStackMemberDeletion = stackMembers.value.length > 1 && stackMembers.value.some(m => m.id === assetId)
	const wasLastAsset = assets.value.length === 1

	try {
		// Immich soft-delete (trash) does not reassign stack.primaryAssetId on the server,
		// so withStacked timelines can hide remaining members unless we promote a new cover first.
		if (isStackMemberDeletion && stackPrimaryId.value === assetId && currentStackId.value) {
			const nextPrimary = stackMembers.value.find(m => m.id !== assetId)
			if (nextPrimary) {
				try {
					await updateStack(currentStackId.value, nextPrimary.id)
				} catch (promoteErr) {
					if (promoteErr?.response?.status === 403) {
						logger.warn('Could not promote new stack cover before deleting primary (missing stack.update)', { error: promoteErr })
					} else {
						throw promoteErr
					}
				}
			}
		}

		await deleteAssets([assetId], isLocked.value)

		if (isStackMemberDeletion) {
			reconcileRemovedStackMember(assetId)
			store.notifyStacksChanged()
			showSuccess(t('integration_immich', 'File deleted'))
			return
		}

		store.removeAssetFromLightbox(assetId)
		showSuccess(t('integration_immich', 'File deleted'))

		// If this was the last asset, close the lightbox
		if (wasLastAsset) {
			close()
		}
	} catch (e) {
		showError(t('integration_immich', 'Error deleting file: {msg}', { msg: e.response?.data?.error || e.message }))
	} finally {
		deletingAsset.value = false
	}
}

function toggleAlbumPanel() {
	if (!canOrganize.value) return
	if (showAlbumPanel.value) {
		showAlbumPanel.value = false
		creatingAlbum.value = false
		newAlbumName.value = ''
	} else {
		openAlbumPanel()
	}
}

async function refreshAssetAlbumIds() {
	const assetId = activeAsset.value?.id
	if (!assetId) { currentAssetAlbumIds.value = new Set(); return }
	try {
		const response = await getAlbums({ assetId })
		currentAssetAlbumIds.value = new Set((response.data ?? []).map(a => a.id))
	} catch {
		currentAssetAlbumIds.value = new Set()
	}
}

async function openAlbumPanel() {
	showInfo.value = false
	showTagPanel.value = false
	showStackMenu.value = false
	showAlbumPanel.value = true
	creatingAlbum.value = false
	newAlbumName.value = ''
	loadingAlbums.value = true
	try {
		const [allRes] = await Promise.all([getAlbums(), refreshAssetAlbumIds()])
		albums.value = allRes.data ?? []
	} catch (e) {
		showError(t('integration_immich', 'Could not load albums'))
		showAlbumPanel.value = false
	} finally {
		loadingAlbums.value = false
	}
}

async function addCurrentToAlbum(albumId) {
	const asset = activeAsset.value
	if (!asset || addingToAlbum.value) return
	addingToAlbum.value = true
	showAlbumPanel.value = false
	try {
		const response = await addAssetsToAlbum(albumId, [asset.id])
		const results = response.data ?? []
		const failed = results.filter(r => !r.success).length
		if (failed === 0) {
			showSuccess(t('integration_immich', 'Added to album'))
		} else {
			showError(t('integration_immich', 'Error adding to album'))
		}
	} catch (e) {
		showError(t('integration_immich', 'Error adding: {msg}', { msg: e.message }))
	} finally {
		addingToAlbum.value = false
	}
}

async function createAndAdd() {
	const name = newAlbumName.value.trim()
	if (!name || creatingNewAlbum.value) return
	creatingNewAlbum.value = true
	try {
		const res = await createAlbum(name)
		const albumId = res.data?.id
		if (albumId && activeAsset.value) {
			const addRes = await addAssetsToAlbum(albumId, [activeAsset.value.id])
			const failed = (addRes.data ?? []).filter(r => !r.success).length
			if (failed === 0) {
				showSuccess(t('integration_immich', 'Album created and photo added'))
			} else {
				showError(t('integration_immich', 'Album created, but error adding photo'))
			}
		} else {
			showSuccess(t('integration_immich', 'Album created'))
		}
		showAlbumPanel.value = false
		creatingAlbum.value = false
		newAlbumName.value = ''
	} catch (e) {
		showError(t('integration_immich', 'Error creating: {msg}', { msg: e.message }))
	} finally {
		creatingNewAlbum.value = false
	}
}

// Auto-focus new album input when form opens
watch(creatingAlbum, (val) => {
	if (val) nextTick(() => newAlbumInputEl.value?.focus())
})

watch(creatingTag, (val) => {
	if (val) nextTick(() => newTagInputEl.value?.focus())
})

watch(canTagActiveAsset, (allowed) => {
	if (!allowed && showTagPanel.value) {
		closeTagPanel()
	}
})

function close() {
	showInfo.value = false
	showAlbumPanel.value = false
	closeTagPanel()
	showShareDialog.value = false
	resetZoom()
	resetStackState()
	loadedForOuterKey = null
	store.closeLightbox()
}

// "Find similar": open the search with this photo as the query.
const router = useRouter()
function findSimilar() {
	const id = activeAsset.value?.id
	if (!id) return
	close()
	router.push({ name: 'search', query: { similar: id } })
}

// Keyboard navigation via NC useHotKey (respects accessibility opt-out)
useHotKey('Escape', () => {
	if (!store.lightbox.visible) return
	if (showUnstackConfirm.value) { onUnstackDialogAction(false); return }
	if (showStackMenu.value) { showStackMenu.value = false; return }
	if (showShareDialog.value) { showShareDialog.value = false; return }
	if (creatingAlbum.value) { creatingAlbum.value = false; return }
	if (creatingTag.value) { cancelCreateTag(); return }
	if (zoomLevel.value > 1) { resetZoom(); return }
	close()
}, { prevent: true, allowInModal: true })

useHotKey('ArrowLeft', () => {
	if (!store.lightbox.visible || showShareDialog.value || showUnstackConfirm.value) return
	navigate(-1)
}, { prevent: true, allowInModal: true, shift: false })

useHotKey('ArrowRight', () => {
	if (!store.lightbox.visible || showShareDialog.value || showUnstackConfirm.value) return
	navigate(1)
}, { prevent: true, allowInModal: true, shift: false })

useHotKey('ArrowLeft', () => {
	if (!store.lightbox.visible || showShareDialog.value || showUnstackConfirm.value) return
	navigateStack(-1)
}, { prevent: true, allowInModal: true, shift: true })

useHotKey('ArrowRight', () => {
	if (!store.lightbox.visible || showShareDialog.value || showUnstackConfirm.value) return
	navigateStack(1)
}, { prevent: true, allowInModal: true, shift: true })

watch(() => store.lightbox.visible, (visible) => {
	if (visible) {
		showInfo.value = false
		showAlbumPanel.value = false
		closeTagPanel()
		resetZoom()
		if (!tagsStore.loaded && !tagsStore.loading) {
			tagsStore.fetchTags()
		}
		nextTick(() => overlayEl.value?.focus())
	} else {
		resetStackState()
		loadedForOuterKey = null
	}
}, { immediate: true })

// Load stack members on demand whenever the outer lightbox asset changes
watch(
	[() => store.lightbox.visible, currentIndex, () => currentAsset.value?.id],
	([visible, idx, outerId]) => {
		if (!visible || !outerId) {
			resetStackState()
			loadedForOuterKey = null
			return
		}
		const outerKey = `${idx}:${outerId}`
		if (outerKey === loadedForOuterKey) return
		loadedForOuterKey = outerKey
		resetStackState()
		const stackMeta = currentStackMeta.value
		if (stackMeta?.id) {
			loadStack(stackMeta.id)
		}
	},
	{ immediate: true }
)

// Fetch EXIF, reset zoom, and refresh album membership whenever the active asset changes
watch(
	[() => store.lightbox.visible, () => activeAsset.value?.id],
	([visible, assetId]) => {
		if (visible && assetId) {
			resetZoom()
			ensureExifInfo()
			if (showAlbumPanel.value) refreshAssetAlbumIds()
		}
	},
	{ immediate: true }
)

onBeforeUnmount(() => {
	abortStackLoad()
	window.removeEventListener('mousemove', onImgMouseMove)
	window.removeEventListener('mouseup', onImgMouseUp)
})
</script>

<!-- Kein scoped: das Overlay liegt via Teleport direkt im <body>,
     außerhalb jedes Nextcloud-Stacking-Contexts.
     all:unset auf Buttons löscht NC-Globalstyles komplett. -->
<style>
/* ============================================================
   LIGHTBOX — Modern Dark Glass UI
   ============================================================ */

/* ---- Base overlay ---- */
.ic-lb {
	position: fixed;
	inset: 0;
	z-index: 2000;
	background: #080808;
	display: flex;
	align-items: center;
	justify-content: center;
	outline: none;
}

.ic-lb--hidden {
	visibility: hidden;
}

/* ---- Top bar ---- */
.ic-lb-bar {
	position: absolute;
	top: 0;
	left: 0;
	right: 0;
	height: 56px;
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: 0 12px 0 20px;
	background: linear-gradient(180deg, rgba(0,0,0,0.72) 0%, transparent 100%);
	z-index: 10;
}

.ic-lb-counter {
	color: rgba(255,255,255,0.5);
	font-size: 12px;
	font-weight: 500;
	letter-spacing: 0.08em;
	font-variant-numeric: tabular-nums;
}

.ic-lb-bar-end {
	display: flex;
	gap: 2px;
}

/* ---- Icon buttons ---- */
.ic-lb-btn {
	all: unset;
	box-sizing: border-box;
	cursor: pointer;
	width: 40px;
	height: 40px;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 8px;
	color: #fff;
	background: transparent !important;
	transition: opacity 0.15s;
}

/* NcIconSvgWrapper renders a <span class="icon-vue"> — override its min-size and fix centering */
.ic-lb-btn :deep(.icon-vue) {
	display: flex;
	align-items: center;
	justify-content: center;
	min-width: unset;
	min-height: unset;
	line-height: 0;
}

/* Ensure SVG inherits the button's white color and stays at 20px */
.ic-lb-btn :deep(.icon-vue svg) {
	fill: #fff !important;
	width: 20px;
	height: 20px;
	max-width: 20px;
	max-height: 20px;
	flex-shrink: 0;
}

.ic-lb-btn svg {
	fill: #fff !important;
	width: 20px;
	height: 20px;
	flex-shrink: 0;
	pointer-events: none;
	display: block;
}

.ic-lb-btn:hover {
	opacity: 0.65;
}

.ic-lb-btn--active {
	opacity: 1;
}

.ic-lb-btn:disabled {
	opacity: 0.3;
	cursor: default;
}

/* ---- Nav arrows ---- */
.ic-lb-arrow {
	all: unset;
	box-sizing: border-box;
	cursor: pointer;
	position: absolute;
	top: 50%;
	transform: translateY(-50%);
	width: 44px;
	height: 80px;
	display: flex;
	align-items: center;
	justify-content: center;
	background: transparent !important;
	border: none;
	border-radius: 12px;
	color: #fff;
	z-index: 10;
	transition: opacity 0.2s, right 0.28s cubic-bezier(.4,0,.2,1), left 0.28s cubic-bezier(.4,0,.2,1);
}

.ic-lb-arrow svg {
	width: 24px;
	height: 24px;
	fill: #fff !important;
	pointer-events: none;
	display: block;
}

.ic-lb-arrow:hover {
	opacity: 0.65;
}

.ic-lb-arrow--prev { left: 16px; }
.ic-lb-arrow--next { right: 16px; }

.ic-lb--info .ic-lb-arrow--next {
	right: calc(16px + 300px);
}

/* ---- Media stage ---- */
.ic-lb-stage {
	width: 100%;
	height: 100%;
	display: flex;
	align-items: center;
	justify-content: center;
	box-sizing: border-box;
}

.ic-lb--info .ic-lb-stage {
	padding-right: calc(300px);
	transition: padding-right 0.28s cubic-bezier(.4,0,.2,1);
}

.ic-lb-img {
	max-width: 100%;
	max-height: 100%;
	object-fit: contain;
	user-select: none;
	display: block;
	will-change: transform;
}

.ic-lb-video {
	max-width: 100%;
	max-height: 100%;
	outline: none;
	border-radius: 6px;
	display: block;
}

/* ---- Caption ---- */
.ic-lb-caption {
	position: absolute;
	bottom: 0;
	left: 0;
	right: 0;
	padding: 48px 80px 22px 24px;
	background: linear-gradient(transparent, rgba(0,0,0,0.7));
	color: #fff;
	display: flex;
	flex-direction: column;
	gap: 4px;
	pointer-events: none;
	z-index: 5;
}

.ic-lb-caption__name {
	font-size: 13px;
	font-weight: 600;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
	letter-spacing: 0.01em;
}

.ic-lb-caption__date {
	font-size: 11px;
	color: rgba(255,255,255,0.5);
	letter-spacing: 0.02em;
}

/* ---- Side panels (info + album) ---- */
.ic-lb-info {
	position: absolute;
	top: 0;
	right: 0;
	bottom: 0;
	width: 300px;
	background: rgba(12,12,14,0.92);
	backdrop-filter: blur(24px) saturate(160%);
	-webkit-backdrop-filter: blur(24px) saturate(160%);
	color: #fff;
	padding: 72px 0 0;
	overflow-y: auto;
	z-index: 10;
	border-left: 1px solid rgba(255,255,255,0.06);
	scrollbar-width: thin;
	scrollbar-color: rgba(255,255,255,0.15) transparent;
}

.ic-lb-info::-webkit-scrollbar { width: 4px; }
.ic-lb-info::-webkit-scrollbar-track { background: transparent; }
.ic-lb-info::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.15); border-radius: 2px; }

.ic-lb-panel-close {
	all: unset;
	box-sizing: border-box;
	cursor: pointer;
	position: absolute;
	top: 10px;
	right: 10px;
	width: 36px;
	height: 36px;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 8px;
	background: transparent !important;
	transition: opacity 0.15s;
}

.ic-lb-panel-close:hover {
	opacity: 0.65;
}

.ic-lb-panel-close svg {
	width: 18px;
	height: 18px;
	fill: #fff !important;
	pointer-events: none;
	display: block;
}

/* slide animation */
.ic-lb-slide-enter-active,
.ic-lb-slide-leave-active {
	transition: transform 0.28s cubic-bezier(.4,0,.2,1), opacity 0.28s ease;
}

.ic-lb-slide-enter-from,
.ic-lb-slide-leave-to {
	transform: translateX(100%);
	opacity: 0;
}

/* ---- Info rows ---- */
.ic-lb-info__empty {
	font-size: 12px;
	color: rgba(255,255,255,0.35);
	margin: 0;
	padding: 0 20px;
}

.ic-lb-info__row {
	display: flex;
	flex-direction: column;
	gap: 2px;
	padding: 0 20px 18px;
}

.ic-lb-info__label {
	font-size: 9px;
	font-weight: 700;
	text-transform: uppercase;
	letter-spacing: 0.1em;
	color: rgba(255,255,255,0.3);
}

.ic-lb-info__val {
	font-size: 13px;
	line-height: 1.5;
	word-break: break-word;
	color: rgba(255,255,255,0.88);
}

/* ---- Album panel extras ---- */
.ic-lb-album-panel__title {
	font-size: 9px;
	font-weight: 700;
	text-transform: uppercase;
	letter-spacing: 0.1em;
	color: rgba(255,255,255,0.3);
	margin: 0 0 8px;
	padding: 0 20px;
}

.ic-lb-album-panel__loading {
	display: flex;
	justify-content: center;
	padding: 32px 0;
}

.ic-lb-album-panel__item {
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 10px 20px;
	cursor: pointer;
	font-size: 13px;
	line-height: 1.4;
	color: rgba(255,255,255,0.82);
	transition: background 0.15s, color 0.15s;
	border-radius: 0;
}

.ic-lb-album-panel__item:hover {
	background: rgba(255,255,255,0.07);
	color: #fff;
}

.ic-lb-album-panel__item--new {
	color: rgba(120,180,255,0.9);
	font-weight: 600;
	border-bottom: 1px solid rgba(255,255,255,0.06);
	margin-bottom: 4px;
	padding-bottom: 12px;
}

.ic-lb-album-panel__item--new:hover {
	background: rgba(120,180,255,0.06);
	color: rgba(160,210,255,1);
}

.ic-lb-album-panel__new-form {
	padding: 4px 20px 14px;
}

/* ---- Lightbox info-panel tag chips ---- */
.ic-lb-tag-chips {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
	margin-top: 6px;
}

.ic-lb-tag-chip {
	display: inline-flex;
	align-items: center;
	max-width: 100%;
	border-radius: var(--border-radius-pill, 999px);
	border: 1px solid rgba(255, 255, 255, 0.16);
	background: rgba(255, 255, 255, 0.08);
	color: rgba(255, 255, 255, 0.9);
	transition: background 0.15s ease, border-color 0.15s ease;
}

.ic-lb-tag-chip:hover {
	background: rgba(255, 255, 255, 0.14);
	border-color: rgba(255, 255, 255, 0.26);
}

.ic-lb-tag-chip__link {
	all: unset;
	box-sizing: border-box;
	display: inline-flex;
	align-items: center;
	gap: 6px;
	min-width: 0;
	padding: 4px 10px;
	font-size: 12px;
	line-height: 1.35;
	color: inherit;
	cursor: pointer;
}

.ic-lb-tag-chip__dot {
	width: 8px;
	height: 8px;
	border-radius: 50%;
	flex-shrink: 0;
	border: 1px solid rgba(255, 255, 255, 0.25);
}

.ic-lb-tag-chip__dot--neutral {
	background-color: rgba(255, 255, 255, 0.45);
	border-color: transparent;
}

.ic-lb-tag-chip__label {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.ic-lb-tag-chip__remove {
	all: unset;
	box-sizing: border-box;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 22px;
	height: 22px;
	margin-right: 3px;
	border-radius: 50%;
	cursor: pointer;
	opacity: 0.7;
	transition: opacity 0.15s ease, background 0.15s ease;
}

.ic-lb-tag-chip__remove:hover {
	opacity: 1;
	background: rgba(255, 255, 255, 0.16);
}

.ic-lb-tag-chip__remove:disabled {
	opacity: 0.35;
	cursor: default;
}

.ic-lb-tag-chip__remove svg {
	width: 14px;
	height: 14px;
	fill: currentColor;
	display: block;
}

/* ---- Lightbox slide-out tag picker panel ---- */
.ic-lb-tag-panel__search {
	padding: 4px 20px 10px;
}

.ic-lb-tag-panel__error {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 10px;
	padding: 8px 20px;
}

.ic-lb-tag-panel__new-trigger {
	all: unset;
	box-sizing: border-box;
	width: 100%;
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 10px 20px 12px;
	cursor: pointer;
	font-size: 13px;
	line-height: 1.4;
	color: rgba(120, 180, 255, 0.9);
	font-weight: 600;
	border-bottom: 1px solid rgba(255, 255, 255, 0.06);
	margin-bottom: 6px;
	transition: background 0.15s, color 0.15s;
}

.ic-lb-tag-panel__new-trigger:hover {
	background: rgba(120, 180, 255, 0.06);
	color: rgba(160, 210, 255, 1);
}

.ic-lb-tag-panel__new-trigger svg {
	fill: currentColor;
	flex-shrink: 0;
}

.ic-lb-tag-panel__list {
	display: flex;
	flex-direction: column;
	padding-bottom: 16px;
}

.ic-lb-tag-panel__row {
	display: flex;
	align-items: center;
	gap: 2px;
	padding-right: 12px;
}

.ic-lb-tag-panel__chevron,
.ic-lb-tag-panel__chevron-spacer {
	width: 24px;
	height: 24px;
	flex-shrink: 0;
}

.ic-lb-tag-panel__chevron {
	all: unset;
	box-sizing: border-box;
	width: 24px;
	height: 24px;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	border-radius: 6px;
	cursor: pointer;
	color: rgba(255, 255, 255, 0.6);
	transition: background 0.15s ease, color 0.15s ease;
}

.ic-lb-tag-panel__chevron:hover {
	background: rgba(255, 255, 255, 0.1);
	color: #fff;
}

.ic-lb-tag-panel__chevron svg {
	width: 16px;
	height: 16px;
	fill: currentColor;
	display: block;
}

.ic-lb-tag-panel__row-btn {
	all: unset;
	box-sizing: border-box;
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 7px 10px;
	border-radius: 8px;
	cursor: pointer;
	font-size: 13px;
	line-height: 1.35;
	color: rgba(255, 255, 255, 0.85);
	transition: background 0.15s ease, color 0.15s ease;
}

.ic-lb-tag-panel__row-btn:hover {
	background: rgba(255, 255, 255, 0.08);
	color: #fff;
}

.ic-lb-tag-panel__row-btn--assigned {
	background: rgba(255, 255, 255, 0.12);
	color: #fff;
	font-weight: 600;
}

.ic-lb-tag-panel__row-btn:disabled {
	opacity: 0.5;
	cursor: default;
}

.ic-lb-tag-panel__name {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.ic-lb-tag-panel__check {
	width: 16px;
	height: 16px;
	fill: var(--color-primary-element, #0082c9);
	flex-shrink: 0;
}

/* ---- Stack thumbnail strip & 403 notice ---- */
.ic-lb--has-stack-strip .ic-lb-caption {
	bottom: 76px;
}

.ic-lb-stack-strip {
	position: absolute;
	bottom: 16px;
	left: 50%;
	transform: translateX(-50%);
	z-index: 12;
	display: flex;
	align-items: center;
	gap: 6px;
	padding: 6px 8px;
	max-width: calc(100% - 48px);
	overflow-x: auto;
	background: rgba(16, 16, 18, 0.78);
	backdrop-filter: blur(12px) saturate(140%);
	-webkit-backdrop-filter: blur(12px) saturate(140%);
	border: 1px solid rgba(255, 255, 255, 0.12);
	border-radius: 12px;
	scrollbar-width: none;
	transition: left 0.28s cubic-bezier(.4,0,.2,1);
}

.ic-lb-stack-strip::-webkit-scrollbar {
	display: none;
}

.ic-lb--info .ic-lb-stack-strip,
.ic-lb--info .ic-lb-stack-notice {
	left: calc(50% - 150px);
	max-width: calc(100% - 348px);
}

.ic-lb-stack-thumb {
	all: unset;
	box-sizing: border-box;
	position: relative;
	flex: 0 0 auto;
	width: 52px;
	height: 52px;
	border-radius: 8px;
	overflow: hidden;
	cursor: pointer;
	border: 2px solid transparent;
	opacity: 0.65;
	transition: opacity 0.15s ease, border-color 0.15s ease, transform 0.15s ease;
}

.ic-lb-stack-thumb:hover {
	opacity: 0.92;
}

.ic-lb-stack-thumb--active {
	opacity: 1;
	border-color: #fff;
}

.ic-lb-stack-thumb__img {
	width: 100%;
	height: 100%;
	object-fit: cover;
	display: block;
	pointer-events: none;
}

.ic-lb-stack-thumb__primary {
	position: absolute;
	top: 3px;
	right: 3px;
	width: 16px;
	height: 16px;
	border-radius: 50%;
	background: rgba(0, 0, 0, 0.72);
	display: flex;
	align-items: center;
	justify-content: center;
	pointer-events: none;
}

.ic-lb-stack-thumb__primary svg {
	width: 11px;
	height: 11px;
	fill: #ffd54f;
	display: block;
}

.ic-lb-stack-notice {
	position: absolute;
	bottom: 16px;
	left: 50%;
	transform: translateX(-50%);
	z-index: 12;
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 8px 12px 8px 14px;
	max-width: calc(100% - 48px);
	background: rgba(24, 24, 28, 0.88);
	backdrop-filter: blur(12px);
	-webkit-backdrop-filter: blur(12px);
	border: 1px solid rgba(255, 255, 255, 0.16);
	border-radius: 10px;
	color: rgba(255, 255, 255, 0.9);
	font-size: 12px;
	line-height: 1.4;
	transition: left 0.28s cubic-bezier(.4,0,.2,1);
}

.ic-lb-stack-notice__close {
	all: unset;
	box-sizing: border-box;
	cursor: pointer;
	width: 24px;
	height: 24px;
	border-radius: 6px;
	display: flex;
	align-items: center;
	justify-content: center;
	flex-shrink: 0;
	opacity: 0.7;
	transition: opacity 0.15s;
}

.ic-lb-stack-notice__close:hover {
	opacity: 1;
}

.ic-lb-stack-notice__close svg {
	width: 16px;
	height: 16px;
	fill: #fff !important;
	display: block;
}

/* ---- Stack action dropdown menu ---- */
.ic-lb-stack-menu-wrap {
	position: relative;
	display: flex;
	align-items: center;
}

.ic-lb-stack-menu {
	position: absolute;
	top: calc(100% + 6px);
	right: 0;
	min-width: 190px;
	padding: 6px;
	background: rgba(20, 20, 24, 0.96);
	backdrop-filter: blur(18px) saturate(160%);
	-webkit-backdrop-filter: blur(18px) saturate(160%);
	border: 1px solid rgba(255, 255, 255, 0.14);
	border-radius: 10px;
	box-shadow: 0 12px 32px rgba(0, 0, 0, 0.55);
	display: flex;
	flex-direction: column;
	gap: 2px;
	z-index: 20;
}

.ic-lb-stack-menu__item {
	all: unset;
	box-sizing: border-box;
	cursor: pointer;
	width: 100%;
	padding: 9px 12px;
	border-radius: 6px;
	font-size: 13px;
	line-height: 1.35;
	color: rgba(255, 255, 255, 0.9);
	white-space: nowrap;
	transition: background 0.15s, color 0.15s;
}

.ic-lb-stack-menu__item:hover {
	background: rgba(255, 255, 255, 0.1);
	color: #fff;
}

.ic-lb-stack-menu__item--danger {
	color: #ff8a80;
}

.ic-lb-stack-menu__item--danger:hover {
	background: rgba(255, 82, 82, 0.16);
	color: #ffab91;
}

.ic-lb-stack-menu__item:disabled {
	opacity: 0.4;
	cursor: default;
}
</style>
