<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div class="search-view">
		<!-- Sticky header: search field, filter bar and the active filters -->
		<div class="search-view__header">
			<div v-if="props.filters.similar" class="search-view__similar">
				<img :src="getThumbnailUrl(props.filters.similar)" alt="" class="search-view__similar-thumb">
				<span>{{ t('integration_immich', 'Photos similar to this one') }}</span>
				<NcButton variant="tertiary"
					:aria-label="t('integration_immich', 'Stop searching for similar photos')"
					:title="t('integration_immich', 'Stop searching for similar photos')"
					@click="clearSimilar">
					<template #icon>
						<CloseIcon :size="20" />
					</template>
				</NcButton>
			</div>

			<form class="search-view__form"
				role="search"
				autocomplete="off"
				@submit.prevent="submitText">
				<div ref="fieldWrap" class="search-view__field" @focusout="onFieldFocusOut">
					<NcTextField ref="textField"
						v-model="input"
						:label="t('integration_immich', 'Search by content')"
						:placeholder="t('integration_immich', 'e.g. children playing in the snow')"
						:show-trailing-button="input !== ''"
						trailing-button-icon="close"
						role="combobox"
						aria-autocomplete="list"
						:aria-expanded="showRecent ? 'true' : 'false'"
						:aria-controls="recentListId"
						:aria-activedescendant="recentActive >= 0 ? recentOptionId(recentActive) : undefined"
						@trailing-button-click="clear"
						@focus="recentOpen = true"
						@input="onFieldInput"
						@keydown="onFieldKeydown" />
					<!-- Recent searches, as in Immich. mousedown keeps the focus in the field. -->
					<div v-if="showRecent" class="search-view__recent" @mousedown.prevent>
						<div class="search-view__recent-head">
							<span :id="recentListId + '-label'" class="search-view__recent-title">
								{{ t('integration_immich', 'Recent searches') }}
							</span>
							<NcButton v-if="input.trim() === ''"
								variant="tertiary"
								size="small"
								tabindex="-1"
								@click="clearRecentSearches">
								{{ t('integration_immich', 'Clear all') }}
							</NcButton>
						</div>
						<ul :id="recentListId"
							role="listbox"
							:aria-labelledby="recentListId + '-label'"
							class="search-view__recent-list">
							<li v-for="(term, index) in recentMatches"
								:id="recentOptionId(index)"
								:key="term"
								role="option"
								:aria-selected="index === recentActive ? 'true' : 'false'"
								class="search-view__recent-item"
								:class="{ 'search-view__recent-item--active': index === recentActive }"
								@click="pickRecentSearch(term)">
								<ClockOutlineIcon :size="20" class="search-view__recent-icon" />
								<span class="search-view__recent-text">{{ term }}</span>
								<NcButton variant="tertiary"
									size="small"
									tabindex="-1"
									:aria-label="t('integration_immich', 'Remove from recent searches')"
									:title="t('integration_immich', 'Remove from recent searches')"
									@click.stop="removeRecent(term)">
									<template #icon>
										<CloseIcon :size="16" />
									</template>
								</NcButton>
							</li>
						</ul>
					</div>
				</div>
				<NcButton type="submit"
					variant="primary"
					:disabled="input.trim() === '' && !hasDraftFilter && !props.filters.similar"
					:aria-label="t('integration_immich', 'Search')">
					<template #icon>
						<MagnifyIcon :size="20" />
					</template>
				</NcButton>
			</form>

			<!-- Filter by: one button per filter, showing its value; each opens its own popover -->
			<div class="search-view__filter-bar" role="group" :aria-label="t('integration_immich', 'Filter by')">
				<!-- Limited to the free space (a floating-vue option): the faces shrink, "Show results" stays in view -->
				<NcPopover v-model:shown="filterShown.people"
					auto-boundary-max-size
					popover-base-class="search-view__people-popover"
					popup-role="dialog"
					@update:shown="shown => shown && onFilterShown('people')">
					<template #trigger>
						<NcButton :variant="props.people.length > 0 ? 'secondary' : 'tertiary'">
							<template #icon>
								<AccountMultipleIcon :size="20" />
							</template>
							{{ peopleTitle }}
						</NcButton>
					</template>
					<div class="search-view__popover search-view__popover--wide search-view__popover--people">
						<p class="search-view__popover-hint">
							{{ t('integration_immich', 'Only photos that show all selected people.') }}
						</p>
						<NcTextField v-model="peopleFilter"
							:label="t('integration_immich', 'Filter people')"
							:show-trailing-button="peopleFilter !== ''"
							trailing-button-icon="close"
							@trailing-button-click="peopleFilter = ''" />
						<NcLoadingIcon v-if="peopleLoading && people.length === 0" :size="32" class="search-view__popover-loading" />
						<p v-else-if="visiblePeople.length === 0" class="search-view__popover-hint">
							{{ t('integration_immich', 'No people found') }}
						</p>
						<ul v-else class="search-view__faces">
							<li v-for="person in visiblePeople" :key="person.id">
								<button type="button"
									class="search-view__face"
									:class="{ 'search-view__face--absent': person.absent }"
									:aria-pressed="isPersonSelected(person.id) ? 'true' : 'false'"
									:disabled="!isPersonSelected(person.id) && selectedPeople.length >= MAX_PEOPLE"
									@click="togglePerson(person)">
									<span class="search-view__face-image">
										<img :src="getPersonThumbnailUrl(person.id)" alt="" loading="lazy">
										<span v-if="isPersonSelected(person.id)" class="search-view__face-check">
											<CheckIcon :size="28" />
										</span>
									</span>
									<span class="search-view__face-name" :class="{ 'search-view__face-name--unnamed': !person.name }">
										{{ person.label }}
									</span>
									<span v-if="person.count" class="search-view__note">
										{{ n('integration_immich', 'in {count} photo', 'in {count} photos', person.count, { count: person.count }) }}
									</span>
								</button>
							</li>
						</ul>
						<div v-if="hiddenPeopleCount > 0 || showAllPeople" class="search-view__popover-actions">
							<NcButton variant="tertiary" @click="showAllPeople = !showAllPeople">
								{{ showAllPeople
									? t('integration_immich', 'Show fewer people')
									: n('integration_immich', 'Show {count} more person', 'Show {count} more people', hiddenPeopleCount, { count: hiddenPeopleCount }) }}
							</NcButton>
						</div>
						<p v-if="facets.people && !facets.people.complete" class="search-view__note">
							{{ n('integration_immich', 'People sorted by the newest matching photo', 'People sorted by the {count} newest matching photos', facets.people.photos, { count: facets.people.photos }) }}
						</p>
						<!-- Several people can be picked, so this popover stays open; on a phone it covers the results. -->
						<NcButton v-if="isSmallMobile && hasSearch"
							variant="primary"
							wide
							@click="filterShown.people = false">
							{{ t('integration_immich', 'Show results') }}
						</NcButton>
					</div>
				</NcPopover>

				<NcPopover v-model:shown="filterShown.date"
					popover-base-class="search-view__filter-popover"
					popup-role="dialog"
					@update:shown="shown => shown && onFilterShown('date')">
					<template #trigger>
						<NcButton :variant="props.filters.date ? 'secondary' : 'tertiary'">
							<template #icon>
								<CalendarBlankIcon :size="20" />
							</template>
							{{ appliedDateTitle || t('integration_immich', 'Date') }}
						</NcButton>
					</template>
					<div class="search-view__popover"
						role="radiogroup"
						:aria-labelledby="`${recentListId}-date-title`"
						@keydown="onRadioKeydown('date', $event)"
						@keyup="arrowKeyDown = false"
						@pointerdown="arrowKeyDown = false">
						<p :id="`${recentListId}-date-title`" class="search-view__popover-hint">
							{{ t('integration_immich', 'When the photo was taken') }}
						</p>
						<NcCheckboxRadioSwitch v-for="option in dateChoices"
							:key="option.id"
							type="radio"
							name="search-date"
							:value="option.id"
							:model-value="draft.date?.id ?? ANY"
							@update:model-value="onDatePresetChanged">
							{{ option.label }}
						</NcCheckboxRadioSwitch>
						<div v-if="draft.date?.id === 'custom'" class="search-view__date-range">
							<NcDateTimePickerNative v-model="draft.from"
								type="date"
								:label="t('integration_immich', 'From')"
								@update:model-value="onDateRangeChanged" />
							<NcDateTimePickerNative v-model="draft.to"
								type="date"
								:label="t('integration_immich', 'To')"
								@update:model-value="onDateRangeChanged" />
						</div>
						<NcButton v-if="isSmallMobile && props.filters.date === 'custom' && draft.date?.id === 'custom'"
							variant="primary"
							wide
							@click="filterShown.date = false">
							{{ t('integration_immich', 'Show results') }}
						</NcButton>
					</div>
				</NcPopover>

				<NcPopover v-model:shown="filterShown.places"
					popover-base-class="search-view__filter-popover"
					popup-role="dialog"
					@update:shown="shown => shown && onFilterShown('places')">
					<template #trigger>
						<NcButton :variant="hasPlaceFilter ? 'secondary' : 'tertiary'">
							<template #icon>
								<MapMarkerIcon :size="20" />
							</template>
							{{ appliedPlaceTitle || t('integration_immich', 'Place') }}
						</NcButton>
					</template>
					<div class="search-view__popover search-view__popover--select">
						<NcSelect v-model="draft.place"
							:options="placeOptions"
							:loading="placesLoading"
							:append-to-body="false"
							label="label"
							:input-label="t('integration_immich', 'Place')"
							:placeholder="t('integration_immich', 'Any place')"
							@update:model-value="submitPick('places')">
							<template #option="option">
								<span class="search-view__option" :class="{ 'search-view__option--absent': option.absent }">
									<span class="search-view__option-label">{{ option.label }}</span>
									<span v-if="option.count" class="search-view__note">{{ option.count }}</span>
									<span v-else-if="option.absent" class="search-view__note">{{ t('integration_immich', 'not in these photos') }}</span>
								</span>
							</template>
						</NcSelect>
						<p v-if="facetNote('places')" class="search-view__note">
							{{ facetNote('places') }}
						</p>
					</div>
				</NcPopover>

				<NcPopover v-model:shown="filterShown.albums"
					popover-base-class="search-view__filter-popover"
					popup-role="dialog"
					@update:shown="shown => shown && onFilterShown('albums')">
					<template #trigger>
						<NcButton :variant="props.filters.album ? 'secondary' : 'tertiary'">
							<template #icon>
								<ImageAlbumIcon :size="20" />
							</template>
							{{ appliedAlbumTitle || t('integration_immich', 'Album') }}
						</NcButton>
					</template>
					<div class="search-view__popover search-view__popover--select">
						<NcSelect v-model="draft.album"
							:options="albumOptions"
							:loading="albumsLoading"
							:append-to-body="false"
							label="label"
							:input-label="t('integration_immich', 'Album')"
							:placeholder="t('integration_immich', 'Any album')"
							@update:model-value="submitPick('albums')">
							<template #option="option">
								<span class="search-view__option" :class="{ 'search-view__option--absent': option.absent }">
									<span class="search-view__option-label">{{ option.label }}</span>
									<span v-if="option.count" class="search-view__note">{{ option.count }}</span>
									<span v-else-if="option.absent" class="search-view__note">{{ t('integration_immich', 'not in these photos') }}</span>
								</span>
							</template>
						</NcSelect>
					</div>
				</NcPopover>

				<NcPopover v-if="tags.length > 0 || props.filters.tag"
					v-model:shown="filterShown.tags"
					popover-base-class="search-view__filter-popover"
					popup-role="dialog"
					@update:shown="shown => shown && onFilterShown('tags')">
					<template #trigger>
						<NcButton :variant="props.filters.tag ? 'secondary' : 'tertiary'">
							<template #icon>
								<TagMultipleIcon :size="20" />
							</template>
							{{ appliedTagTitle || t('integration_immich', 'Tag') }}
						</NcButton>
					</template>
					<div class="search-view__popover search-view__popover--select">
						<NcSelect v-model="draft.tag"
							:options="tagOptions"
							:loading="tagsLoading"
							:append-to-body="false"
							label="label"
							:input-label="t('integration_immich', 'Tag')"
							:placeholder="t('integration_immich', 'Any tag')"
							@update:model-value="submitPick('tags')">
							<template #option="option">
								<span class="search-view__option" :class="{ 'search-view__option--absent': option.absent }">
									<span class="search-view__tag-dot"
										:class="{ 'search-view__tag-dot--neutral': !option.color }"
										:style="option.color ? { backgroundColor: option.color } : null"
										aria-hidden="true" />
									<span class="search-view__option-label">{{ option.label }}</span>
									<span v-if="option.count" class="search-view__note">{{ option.count }}</span>
									<span v-else-if="option.absent" class="search-view__note">{{ t('integration_immich', 'not in these photos') }}</span>
								</span>
							</template>
						</NcSelect>
					</div>
				</NcPopover>

				<NcPopover v-model:shown="filterShown.media"
					popover-base-class="search-view__filter-popover"
					popup-role="dialog"
					@update:shown="shown => shown && onFilterShown('media')">
					<template #trigger>
						<NcButton :variant="props.filters.type ? 'secondary' : 'tertiary'">
							<template #icon>
								<ImageMultipleIcon :size="20" />
							</template>
							{{ appliedTypeTitle || t('integration_immich', 'Media type') }}
						</NcButton>
					</template>
					<div class="search-view__popover"
						role="radiogroup"
						:aria-labelledby="`${recentListId}-type-title`"
						@keydown="onRadioKeydown('media', $event)"
						@keyup="arrowKeyDown = false"
						@pointerdown="arrowKeyDown = false">
						<p :id="`${recentListId}-type-title`" class="search-view__popover-hint">
							{{ t('integration_immich', 'Photos, videos or both') }}
						</p>
						<NcCheckboxRadioSwitch v-for="option in typeChoices"
							:key="option.id"
							type="radio"
							name="search-type"
							:value="option.id"
							:model-value="draft.type?.id ?? ANY"
							@update:model-value="onTypeChanged">
							<span class="search-view__option" :class="{ 'search-view__option--absent': option.absent }">
								<span>{{ option.label }}</span>
								<span v-if="option.count" class="search-view__note">{{ option.count }}</span>
							</span>
						</NcCheckboxRadioSwitch>
					</div>
				</NcPopover>

				<NcPopover v-model:shown="filterShown.more"
					popover-base-class="search-view__filter-popover"
					popup-role="dialog"
					@update:shown="onMoreFiltersShown">
					<template #trigger>
						<NcButton :variant="moreFilterCount > 0 ? 'secondary' : 'tertiary'">
							<template #icon>
								<TuneIcon :size="20" />
							</template>
							{{ moreFilterCount > 0
								? t('integration_immich', 'More filters ({count})', { count: moreFilterCount })
								: t('integration_immich', 'More filters') }}
						</NcButton>
					</template>
					<div class="search-view__popover search-view__popover--wide search-view__popover--select">
						<NcSelect v-model="draft.folder"
							:options="folderOptions"
							:loading="foldersLoading"
							:taggable="true"
							:create-option="folderFromText"
							:limit="FOLDER_LIMIT"
							:append-to-body="false"
							label="label"
							:input-label="t('integration_immich', 'Folder')"
							:placeholder="t('integration_immich', 'Pick a folder or type part of its name, e.g. Holidays 2018')"
							@update:model-value="submitPick('more')">
							<template #option="option">
								<span class="search-view__option" :class="{ 'search-view__option--absent': option.absent }">
									<span class="search-view__option-label">{{ option.label }}</span>
									<span v-if="option.count" class="search-view__note">{{ option.count }}</span>
									<span v-else-if="option.absent" class="search-view__note">{{ t('integration_immich', 'not in these photos') }}</span>
								</span>
							</template>
						</NcSelect>
						<NcSelect v-model="draft.camera"
							:options="cameraOptions"
							:loading="camerasLoading"
							:append-to-body="false"
							label="label"
							:input-label="t('integration_immich', 'Camera')"
							:placeholder="t('integration_immich', 'Any camera')"
							@update:model-value="submitPick('more')">
							<template #option="option">
								<span class="search-view__option" :class="{ 'search-view__option--absent': option.absent }">
									<span class="search-view__option-label">{{ option.label }}</span>
									<span v-if="option.count" class="search-view__note">{{ option.count }}</span>
									<span v-else-if="option.absent" class="search-view__note">{{ t('integration_immich', 'not in these photos') }}</span>
								</span>
							</template>
						</NcSelect>
						<p v-if="facetNote('cameras') || facetNote('folders')" class="search-view__note">
							{{ facetNote('cameras') || facetNote('folders') }}
						</p>
						<!-- Typed filters: searched with Enter or the button, not while typing -->
						<form class="search-view__text-filters" autocomplete="off" @submit.prevent="submitTextFilters">
							<NcTextField v-for="field in textFilters"
								:key="field.key"
								v-model="draft[field.key]"
								:label="field.label"
								:placeholder="field.placeholder"
								:maxlength="field.maxLength"
								:show-trailing-button="draft[field.key] !== ''"
								trailing-button-icon="close"
								@trailing-button-click="clearTextFilter(field.key)" />
							<NcButton type="submit" variant="primary" :disabled="!textFiltersChanged">
								{{ t('integration_immich', 'Search') }}
							</NcButton>
						</form>
					</div>
				</NcPopover>
			</div>

			<!-- The filters in use, each removable -->
			<ul v-if="activeFilters.length > 0" class="search-view__chips" :aria-label="t('integration_immich', 'Active filters')">
				<li v-for="chip in activeFilters" :key="chip.key">
					<NcChip :text="chip.text"
						:aria-label-close="t('integration_immich', 'Remove filter {filter}', { filter: chip.text })"
						@close="chip.remove()">
						<template #icon>
							<img v-if="chip.personId"
								:src="getPersonThumbnailUrl(chip.personId)"
								alt=""
								class="search-view__chip-face">
							<component :is="chip.icon" v-else :size="20" />
						</template>
					</NcChip>
				</li>
				<li v-if="activeFilters.length > 1">
					<NcButton variant="tertiary" size="small" @click="clearFilters">
						{{ t('integration_immich', 'Clear filters') }}
					</NcButton>
				</li>
			</ul>

			<div v-if="hasSearch && store.searchAssets.length > 0" class="search-view__meta-row">
				<span class="search-view__count">
					{{ props.filters.similar
						? (store.searchLimited ? t('integration_immich', 'Most similar first (up to 500)') : t('integration_immich', 'Most similar first'))
						: !props.query.trim()
						? t('integration_immich', 'Newest first')
						: (store.searchLimited ? t('integration_immich', 'Best matches first (up to 500)') : t('integration_immich', 'Best matches first')) }}
				</span>
				<NcLoadingIcon v-if="store.searchLoading" :size="16" />
				<div class="search-view__layout-toggle">
					<button
						class="search-view__layout-btn"
						:class="{ 'search-view__layout-btn--active': store.gridLayout === 'grid' }"
						:title="t('integration_immich', 'Square grid')"
						:aria-label="t('integration_immich', 'Square grid')"
						@click="store.setGridLayout('grid')">
						<ViewGridIcon :size="16" />
					</button>
					<button
						class="search-view__layout-btn"
						:class="{ 'search-view__layout-btn--active': store.gridLayout === 'masonry' }"
						:title="t('integration_immich', 'Masonry grid')"
						:aria-label="t('integration_immich', 'Masonry grid')"
						@click="store.setGridLayout('masonry')">
						<ViewQuiltIcon :size="16" />
					</button>
				</div>
			</div>
		</div>

		<NcEmptyContent v-if="!hasSearch"
			class="search-view__start"
			:name="t('integration_immich', 'Search your photos')"
			:description="t('integration_immich', 'Describe what is in the photo, in your own words: Immich finds matching photos by their content. Narrow the search with the filters above, by people, date, place, album and more.')">
			<template #icon>
				<MagnifyIcon :size="64" />
			</template>
		</NcEmptyContent>

		<NcLoadingIcon v-else-if="store.searchLoading && store.searchAssets.length === 0"
			:size="64"
			class="search-view__loading" />

		<NcEmptyContent v-else-if="store.searchError"
			:name="t('integration_immich', 'Error')"
			:description="store.searchError">
			<template #icon>
				<AlertIcon :size="64" />
			</template>
		</NcEmptyContent>

		<NcEmptyContent v-else-if="store.searchAssets.length === 0 && !store.searchLoading"
			:name="t('integration_immich', 'No photos')"
			:description="activeFilters.length > 0
				? t('integration_immich', 'No photos found for this search. Try removing a filter.')
				: t('integration_immich', 'No photos found for this search.')">
			<template #icon>
				<ImageOffOutlineIcon :size="64" />
			</template>
		</NcEmptyContent>

		<!-- While a changed search loads, the previous results stay, dimmed. -->
		<div v-else
			ref="scroller"
			class="search-view__scroll"
			:class="{ 'search-view__scroll--loading': store.searchLoading }"
			:aria-busy="store.searchLoading ? 'true' : 'false'"
			@scroll.passive="onScroll">
			<PhotoGrid
				:assets="store.searchAssets"
				:selectable="true"
				:layout="store.gridLayout"
				@click="(_, idx) => store.openLightbox(store.searchAssets, idx)" />
			<div v-if="store.searchNextPage" class="search-view__more">
				<NcLoadingIcon v-if="store.searchLoadingMore" :size="32" />
				<template v-else-if="store.searchMoreError">
					<span class="search-view__more-error" role="alert">
						{{ t('integration_immich', 'More photos could not be loaded: {error}', { error: store.searchMoreError }) }}
					</span>
					<NcButton variant="secondary" @click="store.fetchMoreSearchAssets()">
						{{ t('integration_immich', 'Try again') }}
					</NcButton>
				</template>
				<NcButton v-else variant="secondary" @click="store.fetchMoreSearchAssets()">
					{{ t('integration_immich', 'Show more') }}
				</NcButton>
			</div>
		</div>
	</div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, useId, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
	NcButton,
	NcCheckboxRadioSwitch,
	NcChip,
	NcDateTimePickerNative,
	NcEmptyContent,
	NcLoadingIcon,
	NcPopover,
	NcSelect,
	NcTextField,
	useIsSmallMobile,
} from '@nextcloud/vue'
import { getCanonicalLocale, translate as t, translatePlural as n } from '@nextcloud/l10n'
import { useImmichStore } from '../store/immich.js'
import { useTagsStore } from '../store/tags.js'
import { getAlbums, getPeople, getPersonThumbnailUrl, getSearchCameras, getSearchFolders, getSearchPlaces, getThumbnailUrl, searchFacets } from '../services/api.js'
import { DATE_PRESETS, dateRange, formatDay, parseDay } from '../services/searchDates.js'
import { UNNAMED_TERMS, filterPeople, parseTerms, rankOptions, rankPeople, rollUpFolderCounts } from '../services/searchPeople.js'
import { addRecentSearch, loadRecentSearches, matchingRecentSearches, removeRecentSearch, saveRecentSearches } from '../services/searchHistory.js'
import { appStorage } from '../services/storage.js'
import PhotoGrid from './PhotoGrid.vue'
import AccountMultipleIcon from 'vue-material-design-icons/AccountMultiple.vue'
import AlertIcon from 'vue-material-design-icons/Alert.vue'
import CalendarBlankIcon from 'vue-material-design-icons/CalendarBlank.vue'
import CameraIcon from 'vue-material-design-icons/Camera.vue'
import CheckIcon from 'vue-material-design-icons/Check.vue'
import ClockOutlineIcon from 'vue-material-design-icons/ClockOutline.vue'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import FileImageOutlineIcon from 'vue-material-design-icons/FileImageOutline.vue'
import FolderOutlineIcon from 'vue-material-design-icons/FolderOutline.vue'
import FormatTextIcon from 'vue-material-design-icons/FormatText.vue'
import ImageAlbumIcon from 'vue-material-design-icons/ImageAlbum.vue'
import ImageMultipleIcon from 'vue-material-design-icons/ImageMultiple.vue'
import ImageOffOutlineIcon from 'vue-material-design-icons/ImageOffOutline.vue'
import MagnifyIcon from 'vue-material-design-icons/Magnify.vue'
import MapMarkerIcon from 'vue-material-design-icons/MapMarker.vue'
import TagMultipleIcon from 'vue-material-design-icons/TagMultiple.vue'
import TextLongIcon from 'vue-material-design-icons/TextLong.vue'
import TuneIcon from 'vue-material-design-icons/Tune.vue'
import ViewGridIcon from 'vue-material-design-icons/ViewGrid.vue'
import ViewQuiltIcon from 'vue-material-design-icons/ViewQuilt.vue'

const props = defineProps({
	query: { type: String, default: '' }, // from the route: #/search?q=...
	people: { type: Array, default: () => [] }, // from the route: #/search?p=<personId>,<personId>
	// from the route: date (preset), from, to (days of a custom range), album, tag, country, state, city, folder,
	// filename, description, ocr (text in the photo), make, model, type, similar (asset id)
	filters: { type: Object, default: () => ({}) },
})

const MAX_PEOPLE = 10 // same limit as the backend
const PEOPLE_SHOWN = 12 // faces shown before "Show more"
// Faces shown at most at once (typing a name finds the others): thousands would make the popover slow.
const PEOPLE_MAX_SHOWN = 300
// Folders shown at once (typing searches all of them): thousands of rows would make the list slow.
const FOLDER_LIMIT = 500

const store = useImmichStore()
const tagsStore = useTagsStore()
const router = useRouter()
const input = ref(props.query)
const scroller = ref(null)
const textField = ref(null)
const fieldWrap = ref(null)

// ---- Recent searches ----
const recentSearches = ref(loadRecentSearches())
const recentOpen = ref(false)
const recentActive = ref(-1) // index of the entry chosen with the arrow keys
const recentListId = `search-recent-${useId()}`
const recentMatches = computed(() => matchingRecentSearches(recentSearches.value, input.value))
const showRecent = computed(() => recentOpen.value && recentMatches.value.length > 0)

function recentOptionId(index) {
	return `${recentListId}-${index}`
}

function rememberSearch(term) {
	recentSearches.value = addRecentSearch(recentSearches.value, term)
	saveRecentSearches(recentSearches.value)
}

function removeRecent(term) {
	recentSearches.value = removeRecentSearch(recentSearches.value, term)
	saveRecentSearches(recentSearches.value)
	recentActive.value = Math.min(recentActive.value, recentMatches.value.length - 1)
}

function clearRecentSearches() {
	recentSearches.value = []
	saveRecentSearches([])
	recentActive.value = -1
}

function closeRecent() {
	recentOpen.value = false
	recentActive.value = -1
}

function pickRecentSearch(term) {
	input.value = term
	submitText()
}

function onFieldInput() {
	recentOpen.value = true
	recentActive.value = -1
}

function onFieldFocusOut(event) {
	if (!fieldWrap.value?.contains(event.relatedTarget)) closeRecent()
}

function onFieldKeydown(event) {
	const count = recentMatches.value.length
	if (event.key === 'Escape') {
		if (showRecent.value) {
			event.preventDefault()
			closeRecent()
		}
	} else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
		if (count === 0) return
		event.preventDefault()
		if (!recentOpen.value) {
			recentOpen.value = true
			return
		}
		const step = event.key === 'ArrowDown' ? 1 : -1
		// past the last or the first entry: back to the text field (-1)
		const next = recentActive.value + step
		recentActive.value = next < -1 ? count - 1 : (next >= count ? -1 : next)
	} else if (event.key === 'Enter' && showRecent.value && recentActive.value >= 0) {
		event.preventDefault()
		pickRecentSearch(recentMatches.value[recentActive.value])
	} else if (event.key === 'Delete' && showRecent.value && recentActive.value >= 0) {
		event.preventDefault()
		removeRecent(recentMatches.value[recentActive.value])
	}
}

// ---- People ----
// Visible people for the picker, named or not, in Immich's order (most photos first).
// Loaded directly (not via the store) so it does not toggle the shared loading flag of the result list.
const people = ref([])
const peopleLoading = ref(false)
const selectedPeople = ref([])
const peopleFilter = ref('')
const showAllPeople = ref(false)

// What is in the photos matching the filters (not the description), from the
// backend, per list: { items, complete, photos } or null (no other filter set).
// The people are always counted, the other lists once their filter was opened.
const facets = ref({})
const wantedFacets = reactive(new Set(['people']))
let facetsKey = ''
let facetsGeneration = 0

const peopleById = computed(() => Object.fromEntries([
	...people.value,
	...(facets.value.people?.items ?? []).map(personOption),
	...selectedPeople.value.filter(p => p.label !== '?'),
].map(p => [p.id, p])))

// Everyone, the selected people first; with filters, the people in the matching photos next.
const peopleChoices = computed(() => {
	const chosen = new Set(selectedPeople.value.map(p => p.id))
	const f = facets.value.people
	const all = f
		? rankPeople(people.value, f.items.map(p => ({ ...personOption(p), count: p.count })), f.complete)
		: people.value
	return [...selectedPeople.value.map(p => peopleById.value[p.id] ?? p), ...all.filter(p => !chosen.has(p.id))]
})
const matchingPeople = computed(() => filterPeople(peopleChoices.value, peopleFilter.value, unnamedTerms))
const visiblePeople = computed(() => {
	const shown = showAllPeople.value || peopleFilter.value.trim() !== '' ? PEOPLE_MAX_SHOWN : PEOPLE_SHOWN
	return matchingPeople.value.slice(0, Math.max(shown, selectedPeople.value.length))
})
const hiddenPeopleCount = computed(() => Math.min(matchingPeople.value.length, PEOPLE_MAX_SHOWN) - visiblePeople.value.length)

function isPersonSelected(id) {
	return selectedPeople.value.some(p => p.id === id)
}

// Adding or removing a person searches right away (with the text as currently typed).
function togglePerson(person) {
	if (isPersonSelected(person.id)) {
		selectedPeople.value = selectedPeople.value.filter(p => p.id !== person.id)
	} else if (selectedPeople.value.length < MAX_PEOPLE) {
		selectedPeople.value = [...selectedPeople.value, person]
	} else {
		return
	}
	submit()
}

async function loadFacets(filters) {
	const hard = { ...filters }
	delete hard.similarAssetId // "find similar" ranks photos, it does not limit them
	const wanted = [...wantedFacets]
	const key = JSON.stringify([hard, wanted])
	if (key === facetsKey) return
	facetsKey = key
	const generation = ++facetsGeneration
	const hasFilter = Object.values(hard).some(v => Array.isArray(v) ? v.length > 0 : !!v)
	if (!hasFilter) {
		facets.value = {}
		return
	}
	try {
		const response = await searchFacets(wanted, hard)
		if (generation !== facetsGeneration) return
		const data = response.data ?? {}
		facets.value = Object.fromEntries(wanted.map(name => {
			const facet = data[name]
			return [name, facet && Array.isArray(facet.items)
				? { items: facet.items, complete: facet.complete === true, photos: Number(facet.photos) || 0 }
				: null]
		}))
	} catch (e) {
		// Not essential: the lists then show everything in their usual order.
		// Forget the key, so the same filters are asked for again next time.
		if (generation === facetsGeneration) {
			facets.value = {}
			facetsKey = ''
		}
	}
}

// The note under a list whose suggestions are based on only part of the matching photos.
function facetNote(name) {
	const f = facets.value[name]
	if (!f || f.complete || !f.photos) return ''
	return n('integration_immich', 'Suggestions sorted by the newest matching photo', 'Suggestions sorted by the {count} newest matching photos', f.photos, { count: f.photos })
}

// Unnamed people show up when the list is short, or when the typed text asks for
// them: words like "unnamed" or "unknown", in English and the user's language.
const unnamedTerms = [...UNNAMED_TERMS, ...parseTerms(t('integration_immich', 'unnamed, unknown, no name, nameless, unidentified, anonymous'))]

// ---- Further filters ----
// `draft` is what the fields show; the route (props.filters) is what was searched.
const EMPTY_DRAFT = { date: null, from: null, to: null, album: null, tag: null, place: null, folder: null, filename: '', description: '', ocr: '', camera: null, type: null }
const draft = reactive({ ...EMPTY_DRAFT })
// Filters typed as text, each combined with the search by content and with each other.
// The keys are those of the address; the lengths are the limits of the backend.
const textFilters = [
	{
		key: 'ocr',
		label: t('integration_immich', 'Text in the photo'),
		placeholder: t('integration_immich', 'e.g. a word on a sign'),
		maxLength: 200,
		icon: FormatTextIcon,
	},
	{
		key: 'filename',
		label: t('integration_immich', 'File name'),
		placeholder: t('integration_immich', 'e.g. IMG_1234 or PXL_2024'),
		maxLength: 255,
		icon: FileImageOutlineIcon,
	},
	{
		key: 'description',
		label: t('integration_immich', 'Description'),
		placeholder: t('integration_immich', 'e.g. birthday party'),
		maxLength: 500,
		icon: TextLongIcon,
	},
]
const textFiltersChanged = computed(() => textFilters.some(({ key }) => draft[key].trim() !== (props.filters[key] ?? '').trim()))

// Which filter popovers are open.
const filterShown = reactive({ people: false, date: false, places: false, albums: false, tags: false, media: false, more: false })
const isSmallMobile = useIsSmallMobile()

// The text fields show what was searched.
function syncTextFilters() {
	for (const { key } of textFilters) draft[key] = props.filters[key] ?? ''
}

function onMoreFiltersShown(shown) {
	if (shown) onFilterShown('more')
	// Text typed but not searched is dropped, so the next search does not apply it unseen.
	else syncTextFilters()
}

// "More filters" closes once its text fields are searched, so the results can be seen.
function submitTextFilters() {
	filterShown.more = false
	submit()
}

// A picked value searches right away; only on a phone the popover covers the results, so it closes.
function submitPick(name) {
	if (isSmallMobile.value && !arrowKeyDown) filterShown[name] = false
	submit()
}

// Arrow keys pick every radio button they pass, so these picks leave the popover open;
// Enter or Space on the picked one then closes it.
let arrowKeyDown = false
function onRadioKeydown(name, event) {
	arrowKeyDown = event.key.startsWith('Arrow')
	if (!isSmallMobile.value || !['Enter', ' '].includes(event.key)) return
	// a custom range still needs its days
	if (event.target.type !== 'radio' || !event.target.checked || event.target.value === 'custom') return
	event.preventDefault()
	filterShown[name] = false
}

function clearTextFilter(key) {
	draft[key] = ''
	// only a filter in use changes the results
	if (props.filters[key]) submit()
}

const albums = ref([])
const tags = computed(() => tagsStore.sortedFlatTags
	.filter(tag => tag?.id && tag.value)
	.map(tag => ({ id: tag.id, label: tag.value, color: tag.color || null })))
const tagsLoading = computed(() => tagsStore.loading)
const places = ref([])
const cameras = ref([])

const dateLabels = {
	'this-year': t('integration_immich', 'This year'),
	'last-year': t('integration_immich', 'Last year'),
	'last-30-days': t('integration_immich', 'Last 30 days'),
	custom: t('integration_immich', 'Custom'),
}
const dateOptions = DATE_PRESETS.map(id => ({ id, label: dateLabels[id] }))
// Not '' for "any": NcCheckboxRadioSwitch's modelValue also takes a Boolean, and Vue
// turns '' into true for it, so that radio could never be selected.
const ANY = 'any'
const dateChoices = [{ id: ANY, label: t('integration_immich', 'Any date') }, ...dateOptions]
const typeOptions = [
	{ id: 'IMAGE', label: t('integration_immich', 'Only photos') },
	{ id: 'VIDEO', label: t('integration_immich', 'Only videos') },
]
// All folders with photos (own and shared), full paths; labels are shown relative to `folderBase`.
const folders = ref([])
const folderBase = ref('/')
const foldersLoading = ref(false)
let foldersLoaded = false

const albumOptions = computed(() => {
	const f = facets.value.albums
	return f ? rankOptions(albums.value, f.items.map(a => ({ id: a.id, label: '?', count: a.count })), f.complete) : albums.value
})
const tagOptions = computed(() => {
	const f = facets.value.tags
	return f ? rankOptions(tags.value, f.items.map(a => ({ id: a.id, label: '?', count: a.count })), f.complete) : tags.value
})
const placeOptions = computed(() => {
	const f = facets.value.places
	return f
		? rankOptions(places.value, f.items.map(p => ({ ...placeOption(p.country, p.state, p.city), count: p.count })), f.complete)
		: places.value
})
const cameraOptions = computed(() => {
	const f = facets.value.cameras
	return f
		? rankOptions(cameras.value, f.items.map(c => ({ ...cameraOption(c.make, c.model), count: c.count })), f.complete)
		: cameras.value
})
const folderOptions = computed(() => {
	const f = facets.value.folders
	if (!f) return folders.value
	const counted = rollUpFolderCounts(f.items.filter(x => x.path), new Set(folders.value.map(o => o.id)))
	return rankOptions(folders.value, counted.map(x => ({ ...folderOption(x.path), count: x.count })), f.complete)
})
const typeChoices = computed(() => {
	const f = facets.value.types
	const ranked = f
		? rankOptions(typeOptions, f.items.filter(x => typeOptions.some(o => o.id === x.type)).map(x => ({ id: x.type, count: x.count })), f.complete)
		: typeOptions
	// keep the order photos, videos (the counts are shown next to them)
	const byId = Object.fromEntries(ranked.map(o => [o.id, o]))
	return [{ id: ANY, label: t('integration_immich', 'Photos and videos') }, ...typeOptions.map(o => byId[o.id] ?? o)]
})

// A country, a region in it or a town ('' for the levels below).
function placeOption(country, state, city) {
	return {
		id: JSON.stringify([country, state, city]),
		country,
		state,
		city,
		label: [city, state, country].filter(Boolean).join(', '),
	}
}

function cameraOption(make, model) {
	return { id: JSON.stringify([make, model]), make, model, label: `${make} ${model}`.trim() }
}

// A picked folder matches that folder and its subfolders (its full path with a
// trailing "/"); typed text matches any part of the path.
function folderOption(path) {
	const full = '/' + String(path).replace(/^\/+|\/+$/g, '')
	const base = folderBase.value === '/' ? '' : folderBase.value
	const label = base && full.startsWith(base + '/') ? full.slice(base.length + 1) : full
	return { id: `${full}/`, label }
}

function folderFromText(text) {
	const value = String(text ?? '').trim()
	// a folder picked earlier (from the address)
	if (value.length > 1 && value.startsWith('/') && value.endsWith('/')) return folderOption(value)
	return { id: value, label: value }
}

// The list is kept on the server and comes at once; only the very first time it
// takes seconds (the server goes through all photos), so it is loaded as soon as
// the search opens. A list older than a few hours is refreshed in the background.
// In a large library the server collects the list over several requests: while
// it is not complete, the next part is asked for right away (`more`).
const MAX_FOLDER_ROUNDS = 30
let folderRounds = 0
async function loadFolders(refresh = false, more = false) {
	const first = !refresh && !more
	if (first && (foldersLoaded || foldersLoading.value)) return
	if (first) foldersLoading.value = true
	try {
		const response = await getSearchFolders(refresh)
		const data = response.data ?? {}
		folderBase.value = typeof data.base === 'string' && data.base ? data.base : '/'
		folders.value = (Array.isArray(data.folders) ? data.folders : []).filter(p => typeof p === 'string' && p).map(folderOption)
		foldersLoaded = true
		if (data.complete === false && folderRounds++ < MAX_FOLDER_ROUNDS) loadFolders(false, true)
		else if (first && data.stale === true) loadFolders(true)
	} catch (e) {
		if (first) folders.value = []
	} finally {
		if (first) foldersLoading.value = false
		// Keep a folder that was picked but not applied yet.
		resolveDraftOptions()
	}
}

// Album and tag lists are cheap and needed for the filter labels, so they load
// with the page; places and cameras take the server longer and load once their
// filter is opened. A list that failed to load is asked for again next time.
function optionList(fetch, toOptions) {
	const loading = ref(false)
	let loaded = false
	async function load() {
		if (loaded || loading.value) return
		loading.value = true
		try {
			const response = await fetch()
			if (Array.isArray(response?.data)) {
				toOptions(response.data)
				loaded = true
			}
		} catch (e) {
			// not essential: the filter then offers no choices
		} finally {
			loading.value = false
			resolveDraftOptions()
		}
	}
	return { loading, load }
}

const { loading: albumsLoading, load: loadAlbums } = optionList(getAlbums, data => {
	albums.value = data
		.map(a => ({ id: a.id, label: a.albumName || '?' }))
		.sort((a, b) => a.label.localeCompare(b.label))
})
async function loadTags() {
	await tagsStore.fetchTags()
	resolveDraftOptions()
}
watch(tags, resolveDraftOptions)
const { loading: placesLoading, load: loadPlaces } = optionList(getSearchPlaces, data => {
	// each country, then its regions and towns
	places.value = data
		.filter(p => p?.country)
		.map(p => placeOption(p.country, p.state ?? '', p.city ?? ''))
		.sort((a, b) => a.country.localeCompare(b.country) || a.state.localeCompare(b.state) || a.city.localeCompare(b.city))
})
const { loading: camerasLoading, load: loadCameras } = optionList(getSearchCameras, data => {
	cameras.value = data.map(c => cameraOption(c.make, c.model))
})

// What each filter needs once its popover opens: its choices and its counts.
const FILTER_NEEDS = {
	people: { facets: [], load: [] },
	date: { facets: [], load: [] },
	places: { facets: ['places'], load: [loadPlaces] },
	albums: { facets: ['albums'], load: [loadAlbums] },
	tags: { facets: ['tags'], load: [loadTags] },
	media: { facets: ['types'], load: [] },
	more: { facets: ['cameras', 'folders'], load: [loadCameras, loadFolders] },
}

function onFilterShown(name) {
	const needs = FILTER_NEEDS[name]
	needs.load.forEach(load => load())
	needs.facets.forEach(facet => wantedFacets.add(facet))
	if (needs.facets.length > 0) loadFacets(storeFilters())
}

const moreFilterCount = computed(() => {
	const f = props.filters
	return ['folder', 'filename', 'description', 'ocr'].filter(k => f[k]).length + (f.make || f.model ? 1 : 0)
})
const hasPlaceFilter = computed(() => Boolean(props.filters.country || props.filters.state || props.filters.city))
const activeExtraFilterCount = computed(() => {
	const f = props.filters
	return ['date', 'album', 'tag', 'folder', 'filename', 'description', 'ocr', 'type'].filter(k => f[k]).length + (f.make || f.model ? 1 : 0) + (hasPlaceFilter.value ? 1 : 0)
})
const hasSearch = computed(() => props.query !== '' || !!props.filters.similar || props.people.length > 0 || activeExtraFilterCount.value > 0)
const hasDraftFilter = computed(() => selectedPeople.value.length > 0
	|| !!(draft.date || draft.album || draft.tag || draft.place || draft.folder || textFilters.some(({ key }) => draft[key].trim()) || draft.camera || draft.type))

// ---- Labels of the applied filters (buttons and chips) ----
const dayFormat = new Intl.DateTimeFormat(getCanonicalLocale(), { dateStyle: 'medium' })

const peopleTitle = computed(() => {
	const count = props.people.length
	if (count === 0) return t('integration_immich', 'People')
	const first = props.people.map(id => peopleById.value[id]).find(p => p?.name)
	if (!first) return n('integration_immich', '{count} person', '{count} people', count, { count })
	return count === 1 ? first.label : t('integration_immich', '{name} +{count}', { name: first.label, count: count - 1 })
})
const appliedDateTitle = computed(() => {
	const f = props.filters
	if (!f.date) return ''
	if (f.date !== 'custom') return dateLabels[f.date] ?? ''
	const from = parseDay(f.from)
	const to = parseDay(f.to)
	return from && to ? `${dayFormat.format(from)} – ${dayFormat.format(to)}` : dateLabels.custom
})
const appliedPlaceTitle = computed(() => hasPlaceFilter.value
	? placeOption(props.filters.country ?? '', props.filters.state ?? '', props.filters.city ?? '').label
	: '')
const appliedAlbumTitle = computed(() => props.filters.album
	? (albums.value.find(a => a.id === props.filters.album)?.label ?? t('integration_immich', 'Album'))
	: '')
const appliedTagTitle = computed(() => props.filters.tag
	? (tags.value.find(tag => tag.id === props.filters.tag)?.label ?? t('integration_immich', 'Tag'))
	: '')
const appliedTypeTitle = computed(() => typeOptions.find(o => o.id === props.filters.type)?.label ?? '')

// One chip per filter in use (one per person), each removes its filter.
const activeFilters = computed(() => {
	const f = props.filters
	const chips = props.people.map(id => ({
		key: `person-${id}`,
		personId: id,
		text: peopleById.value[id]?.label ?? t('integration_immich', 'Unnamed person'),
		remove: () => removeFilter(() => { selectedPeople.value = selectedPeople.value.filter(p => p.id !== id) }),
	}))
	const add = (key, icon, text, clear) => chips.push({ key, icon, text, remove: () => removeFilter(clear) })
	if (f.date) {
		add('date', CalendarBlankIcon, appliedDateTitle.value, () => Object.assign(draft, { date: null, from: null, to: null }))
	}
	if (hasPlaceFilter.value) add('place', MapMarkerIcon, appliedPlaceTitle.value, () => { draft.place = null })
	if (f.album) add('album', ImageAlbumIcon, appliedAlbumTitle.value, () => { draft.album = null })
	if (f.tag) add('tag', TagMultipleIcon, appliedTagTitle.value, () => { draft.tag = null })
	if (f.type) add('type', ImageMultipleIcon, appliedTypeTitle.value, () => { draft.type = null })
	if (f.folder) add('folder', FolderOutlineIcon, folderFromText(f.folder).label, () => { draft.folder = null })
	for (const { key, label, icon } of textFilters) {
		if (f[key]) {
			add(key, icon, t('integration_immich', '{name}: “{text}”', { name: label, text: f[key] }, { escape: false, sanitize: false }), () => { draft[key] = '' })
		}
	}
	if (f.make || f.model) add('camera', CameraIcon, cameraOption(f.make ?? '', f.model ?? '').label, () => { draft.camera = null })
	return chips
})

// Removes one filter from what was searched (not from edits that are not applied yet).
function removeFilter(change) {
	input.value = props.query
	syncSelectedPeople()
	syncDraft()
	change()
	submit()
}

async function loadPeople() {
	peopleLoading.value = true
	try {
		const response = await getPeople()
		const list = Array.isArray(response.data) ? response.data : []
		// Immich lists named people first, then by number of photos.
		people.value = list
			.filter(p => p.id && !p.isHidden)
			.map(personOption)
	} catch (e) {
		people.value = []
	} finally {
		peopleLoading.value = false
		syncSelectedPeople()
	}
}

function personOption(person) {
	const name = person.name ?? ''
	return { id: person.id, name, label: name || t('integration_immich', 'Unnamed person') }
}

// Picker and field state follow the route (people may not be loaded yet).
function syncSelectedPeople() {
	selectedPeople.value = props.people.map(id => peopleById.value[id] ?? { id, name: '', label: '?' })
}

function syncDraft() {
	const f = props.filters
	draft.date = f.date ? (dateOptions.find(o => o.id === f.date) ?? null) : null
	draft.from = parseDay(f.from)
	draft.to = parseDay(f.to)
	draft.folder = f.folder ? folderFromText(f.folder) : null
	syncTextFilters()
	draft.album = f.album ? { id: f.album, label: '?' } : null
	draft.tag = f.tag ? { id: f.tag, label: '?' } : null
	draft.place = hasPlaceFilter.value ? placeOption(f.country ?? '', f.state ?? '', f.city ?? '') : null
	draft.camera = (f.make || f.model)
		? cameraOption(f.make ?? '', f.model ?? '')
		: null
	draft.type = f.type ? (typeOptions.find(o => o.id === f.type) ?? null) : null
	resolveDraftOptions()
}

// The chosen album, tag, place, camera and folder as the loaded options, once they are there.
function resolveDraftOptions() {
	if (draft.folder) {
		draft.folder = folders.value.find(o => o.id === draft.folder.id) ?? draft.folder
	}
	if (draft.album) {
		draft.album = albums.value.find(a => a.id === draft.album.id) ?? draft.album
	}
	if (draft.tag) {
		draft.tag = tags.value.find(tag => tag.id === draft.tag.id) ?? draft.tag
	}
	if (draft.place) {
		draft.place = places.value.find(p => p.id === draft.place.id) ?? draft.place
	}
	if (draft.camera) {
		draft.camera = cameras.value.find(c => c.make === draft.camera.make && c.model === draft.camera.model) ?? draft.camera
	}
}

// What the store/backend gets for the current route.
function storeFilters() {
	const f = props.filters
	// Presets are relative to today, in the user's time zone.
	const range = f.date ? dateRange(f.date, { from: f.from, to: f.to }) : {}
	return {
		personIds: [...props.people],
		takenAfter: range.takenAfter ?? '',
		takenBefore: range.takenBefore ?? '',
		albumId: f.album ?? '',
		tagId: f.tag ?? '',
		country: f.country ?? '',
		state: f.state ?? '',
		city: f.city ?? '',
		folder: f.folder ?? '',
		ocr: f.ocr ?? '',
		fileName: f.filename ?? '',
		description: f.description ?? '',
		make: f.make ?? '',
		model: f.model ?? '',
		type: f.type ?? '',
		similarAssetId: f.similar ?? '',
	}
}

function sameFilters(a, b) {
	return JSON.stringify(a) === JSON.stringify(b)
}

function load() {
	input.value = props.query
	syncSelectedPeople()
	syncDraft()
	const filters = storeFilters()
	loadFacets(filters)
	// Keep the previous results when coming back to the same search (e.g. from the lightbox).
	if (props.query.trim() === store.searchQuery && sameFilters(filters, store.searchFilters)
		&& (store.searchAssets.length > 0 || store.searchLoading)) {
		return
	}
	// the results of the new search start at the top
	if (scroller.value) scroller.value.scrollTop = 0
	store.fetchSearchAssets(props.query.trim(), filters)
}

onMounted(() => {
	load()
	loadPeople()
	loadFolders()
	loadAlbums()
	loadTags()
	// Focus the field on an empty search page, so typing can start right away.
	if (!hasSearch.value) textField.value?.focus?.()
})
watch(() => JSON.stringify([props.query, props.people, props.filters]), load)
watch(() => store.stacksGeneration, () => {
	if (hasSearch.value) {
		store.fetchSearchAssets(props.query.trim(), storeFilters())
	}
})

// Route query for the current text field, people and filter fields.
function currentRouteQuery() {
	const query = {}
	const q = input.value.trim()
	if (q !== '') {
		query.q = q
	} else if (props.filters.similar) {
		// "Find similar" stays until a text is searched instead (or it is removed).
		query.similar = props.filters.similar
	}
	if (selectedPeople.value.length > 0) query.p = selectedPeople.value.map(p => p.id).join(',')
	if (draft.date?.id === 'custom') {
		// A custom range only counts once both days are picked.
		if (draft.from && draft.to) {
			query.date = 'custom'
			query.from = formatDay(draft.from)
			query.to = formatDay(draft.to)
		}
	} else if (draft.date?.id) {
		query.date = draft.date.id
	}
	if (draft.album?.id) query.album = draft.album.id
	if (draft.tag?.id) query.tag = draft.tag.id
	if (draft.place?.country || draft.place?.state || draft.place?.city) {
		if (draft.place.country) query.country = draft.place.country
		if (draft.place.state) query.state = draft.place.state
		if (draft.place.city) query.city = draft.place.city
	}
	if (draft.folder?.id) query.folder = draft.folder.id
	for (const { key } of textFilters) {
		if (draft[key].trim()) query[key] = draft[key].trim()
	}
	if (draft.camera?.make) query.make = draft.camera.make
	if (draft.camera?.model) query.model = draft.camera.model
	if (draft.type?.id) query.type = draft.type.id
	return query
}

function go() {
	const query = currentRouteQuery()
	const current = { ...(props.query ? { q: props.query } : {}), ...(props.people.length ? { p: props.people.join(',') } : {}), ...props.filters }
	if (sameFilters(Object.entries(query).sort(), Object.entries(current).sort())) {
		if (Object.keys(query).length > 0) store.fetchSearchAssets(props.query.trim(), storeFilters())
	} else {
		router.push({ name: 'search', query })
	}
}

function submit() {
	if (input.value.trim() === '' && !hasDraftFilter.value && !props.filters.similar) {
		if (hasSearch.value) router.push({ name: 'search' })
		return
	}
	go()
}

// Searching from the text field also remembers the text.
function submitText() {
	closeRecent()
	rememberSearch(input.value)
	submit()
}

function onDatePresetChanged(id) {
	draft.date = dateOptions.find(o => o.id === id) ?? null
	if (id !== 'custom') {
		draft.from = null
		draft.to = null
		submitPick('date')
	} else if (draft.from && draft.to) {
		// A custom range searches once both days are picked.
		submit()
	}
}

function onDateRangeChanged() {
	if (draft.from && draft.to) submit()
}

function onTypeChanged(id) {
	draft.type = typeOptions.find(o => o.id === id) ?? null
	submitPick('media')
}

function clearFilters() {
	input.value = props.query
	Object.assign(draft, EMPTY_DRAFT)
	selectedPeople.value = []
	submit()
}

function clearSimilar() {
	const query = { ...router.currentRoute.value.query }
	delete query.similar
	router.push({ name: 'search', query })
}

function clear() {
	input.value = ''
	submit()
	textField.value?.focus?.()
}

function onScroll() {
	const el = scroller.value
	// After a failed "load more", wait for "Try again" instead of retrying on every scroll.
	if (!el || !store.searchNextPage || store.searchLoadingMore || store.searchMoreError) return
	if (el.scrollTop + el.clientHeight >= el.scrollHeight - 600) {
		store.fetchMoreSearchAssets()
	}
}
</script>

<style scoped>
.search-view {
	display: flex;
	flex-direction: column;
	height: 100%;
}

.search-view__loading {
	display: flex;
	justify-content: center;
	margin-top: 64px;
}

.search-view__header {
	display: flex;
	flex-direction: column;
	gap: 4px;
	padding: 8px 16px 6px;
	flex-shrink: 0;
	border-bottom: 1px solid var(--color-border);
}

.search-view__form {
	display: flex;
	align-items: flex-end;
	gap: 8px;
	max-width: 640px;
}

.search-view__field {
	position: relative;
	flex: 1;
	min-width: 0;
}

/* Recent searches below the field */
.search-view__recent {
	position: absolute;
	inset-inline: 0;
	top: calc(100% + 4px);
	z-index: 20;
	padding: 4px 0;
	background: var(--color-main-background);
	border-radius: var(--border-radius-large, 8px);
	box-shadow: 0 1px 10px var(--color-box-shadow);
}

.search-view__recent-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: 0 4px 0 12px;
	min-height: 34px;
}

.search-view__recent-title {
	font-weight: bold;
	color: var(--color-text-maxcontrast);
}

.search-view__recent-list {
	margin: 0;
	padding: 0;
	list-style: none;
}

.search-view__recent-item {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 2px 4px 2px 12px;
	cursor: pointer;
}

.search-view__recent-item:hover,
.search-view__recent-item--active {
	background: var(--color-background-hover);
}

.search-view__recent-icon {
	color: var(--color-text-maxcontrast);
}

.search-view__recent-text {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

/* Filter bar and the popovers it opens */
.search-view__filter-bar {
	display: flex;
	flex-wrap: wrap;
	gap: 4px;
}

.search-view__popover {
	display: flex;
	flex-direction: column;
	gap: 8px;
	width: min(360px, calc(100vw - 32px));
	padding: 12px;
	margin: 0;
	border: none;
}

/* A list's label sits on the top border of its field: room above it */
.search-view__popover--select {
	padding-top: 20px;
}

.search-view__popover--wide {
	width: min(480px, calc(100vw - 32px));
}

/* As high as the popover may be: only the faces give way, and scroll */
.search-view__popover--people {
	max-height: inherit;
}

.search-view__popover--people > * {
	flex-shrink: 0;
}

.search-view__popover--people > .search-view__faces {
	flex-shrink: 1;
	min-height: 120px;
}

.search-view__popover :deep(.v-select) {
	width: 100%;
}

.search-view__popover-hint {
	margin: 0;
	padding: 0;
	color: var(--color-text-maxcontrast);
}

.search-view__popover-loading {
	margin: 16px 0;
}

.search-view__popover-actions {
	display: flex;
	justify-content: center;
}

.search-view__text-filters {
	display: flex;
	flex-direction: column;
	gap: 12px;
	margin-top: 12px;
}

.search-view__text-filters > button {
	align-self: flex-end;
}

.search-view__date-range {
	display: grid;
	grid-template-columns: 1fr 1fr;
	gap: 8px;
}

/* People as faces, as in Immich */
.search-view__faces {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(80px, 1fr));
	gap: 8px;
	max-height: min(360px, 50vh);
	overflow-y: auto;
	margin: 0;
	padding: 2px;
	list-style: none;
}

.search-view__face {
	all: unset;
	box-sizing: border-box;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 2px;
	width: 100%;
	padding: 4px;
	border-radius: var(--border-radius-large, 8px);
	text-align: center;
	cursor: pointer;
}

.search-view__face:hover:not(:disabled) {
	background: var(--color-background-hover);
}

.search-view__face:focus-visible {
	outline: 2px solid var(--color-primary-element);
	outline-offset: -2px;
}

.search-view__face:disabled {
	cursor: default;
	opacity: 0.5;
}

.search-view__face--absent {
	opacity: 0.6;
}

.search-view__face-image {
	position: relative;
	width: 64px;
	height: 64px;
}

.search-view__face-image img {
	width: 100%;
	height: 100%;
	border-radius: 50%;
	object-fit: cover;
}

.search-view__face-check {
	position: absolute;
	inset: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	border-radius: 50%;
	background: color-mix(in srgb, var(--color-primary-element) 75%, transparent);
	color: var(--color-primary-element-text);
}

.search-view__face-name {
	display: -webkit-box;
	-webkit-line-clamp: 2;
	-webkit-box-orient: vertical;
	overflow: hidden;
	max-width: 100%;
	font-size: 13px;
	line-height: 1.3;
	overflow-wrap: anywhere;
}

.search-view__face-name--unnamed {
	font-style: italic;
	color: var(--color-text-maxcontrast);
}

/* Options with their counts */
.search-view__option {
	display: inline-flex;
	align-items: baseline;
	gap: 8px;
	min-width: 0;
}

.search-view__option--absent {
	opacity: 0.6;
}

.search-view__option-label {
	overflow: hidden;
	text-overflow: ellipsis;
}

.search-view__note {
	margin: 0;
	font-size: 12px;
	color: var(--color-text-maxcontrast);
}

/* Active filters */
.search-view__chips {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 4px 8px;
	margin: 0;
	padding: 2px 0;
	list-style: none;
}

.search-view__chips :deep(.nc-chip) {
	--chip-size: 32px;
}

.search-view__chips :deep(.nc-chip__text) {
	padding-inline: 4px;
}

.search-view__chip-face {
	width: var(--chip-size, 24px);
	height: var(--chip-size, 24px);
	border-radius: 50%;
	object-fit: cover;
}

.search-view__similar {
	display: flex;
	align-items: center;
	gap: 8px;
	font-weight: bold;
}

.search-view__similar-thumb {
	width: 48px;
	height: 48px;
	object-fit: cover;
	border-radius: var(--border-radius-large, 8px);
}

/* Results */
.search-view__count {
	font-size: 13px;
	color: var(--color-text-maxcontrast);
	padding-left: 4px;
	margin-top: 2px;
}

.search-view__meta-row {
	display: flex;
	align-items: center;
	gap: 8px;
}

.search-view__layout-toggle {
	margin-left: auto;
	display: flex;
	gap: 2px;
}

.search-view__layout-btn {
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

.search-view__layout-btn:hover {
	color: var(--color-main-text);
	background: var(--color-background-hover);
}

.search-view__layout-btn:focus-visible {
	outline: 2px solid var(--color-primary);
	outline-offset: 2px;
}

.search-view__layout-btn--active {
	color: var(--color-primary);
	background: var(--color-primary-element-light);
}

.search-view__scroll {
	flex: 1;
	overflow-y: auto;
	padding: 16px;
	box-sizing: border-box;
}

.search-view__scroll--loading {
	opacity: 0.5;
	pointer-events: none;
	transition: opacity 0.2s ease 0.15s;
}

.search-view__more {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: center;
	gap: 8px;
	padding: 16px 0 8px;
}

.search-view__more-error {
	color: var(--color-text-maxcontrast);
}

.search-view__tag-dot {
	width: 10px;
	height: 10px;
	border-radius: 50%;
	flex: 0 0 10px;
	border: 1px solid rgba(0, 0, 0, 0.12);
}

.search-view__tag-dot--neutral {
	background-color: var(--color-text-maxcontrast);
	opacity: 0.45;
	border-color: transparent;
}

@media (max-width: 480px) {
	.search-view__header {
		padding: 8px 8px 6px;
	}

	.search-view__scroll {
		padding: 8px;
	}
}
</style>

<style>
/*
 * The popovers are rendered at the end of the page, so this cannot be scoped.
 * A list (NcSelect) inside a popover opens within it (append-to-body off: else it
 * would open behind the popover, and picking from it would close the popover),
 * so the popover must not cut it off.
 */
.search-view__filter-popover .v-popper__inner {
	overflow: visible !important;
}

/* Has no such list: scrolls if even the shortest list of faces does not fit. */
.search-view__people-popover .v-popper__inner {
	overflow-y: auto !important;
}

/* Passes the height limit on to the content */
.search-view__people-popover .v-popper__inner > div {
	max-height: inherit;
}
</style>
