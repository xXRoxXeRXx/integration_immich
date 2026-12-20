/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { defineStore } from 'pinia'
import { loadState } from '@nextcloud/initial-state'
import { translate as t } from '@nextcloud/l10n'
import { getTimeline, getMemories, getPartners, getAlbums, getAlbum, getPeople, getMapMarkers, searchSmart, getExplore, getRecentlyAdded, getMe, getFolderContent, getThumbnailUrl, isLockedAsset } from '../services/api.js'
import { preloadImages } from '../services/preloadImages.js'
import { appStorage } from '../services/storage.js'
import { readBrowseMode, writeBrowseMode } from '../services/browseMode.js'
import { getAssetStack } from '../services/stacks.js'

const BUCKET_CACHE_KEY = includePartners => `timeline_buckets_${includePartners ? 'with_partners' : 'without_partners'}`
const BUCKET_CACHE_TTL_MS = 5 * 60 * 1000 // 5 minutes
const LAYOUT_STORAGE_KEY = 'grid_layout'
// New search results show once the thumbnails of the first ones (about a screenful)
// are loaded, but after this long at the latest.
const SEARCH_PRELOAD_THUMBNAILS = 40
const SEARCH_PRELOAD_TIMEOUT_MS = 2000

// The Locked Folder is read with its unlocked session (locked=1), the archive with the API key.
// The trash is no visibility in Immich, but a view of its own in the same way.
const visibilityParams = visibility => {
	if (visibility === 'trash') return { isTrashed: 'true' }
	return visibility === 'locked' ? { visibility, locked: '1' } : { visibility }
}

/**
 * The grid and the lightbox tell videos by `isImage`, which only Immich's timeline
 * buckets have. Search results are full assets with `type` ('IMAGE', 'VIDEO', …).
 *
 * @param {object} asset an asset from a search
 * @return {object}
 */
const withIsImage = asset => (asset && typeof asset.isImage !== 'boolean' && asset.type)
	? { ...asset, isImage: asset.type !== 'VIDEO' }
	: asset

export const useImmichStore = defineStore('immich', {
	state: () => ({
		// Timeline
		includePartnerAssets: loadState('integration_immich', 'user-config', {}).include_partner_assets !== false,
		timelineBuckets: [],
		timelineAssets: {},
		partnerBuckets: {},
		partnerAssets: {},
		partnerBucketGenerations: {},
		partners: [],
		currentPartnerId: null,
		// Favorites
		favoriteBuckets: [],
		favoriteAssets: {},
		// Hidden from the timeline (keyed by visibility: 'archive', 'locked', or 'trash')
		visibilityBuckets: { archive: [], locked: [], trash: [] },
		visibilityAssets: { archive: {}, locked: {}, trash: {} },
		// The Locked Folder answered 423 (it needs the Immich sign-in or the PIN again), or one of
		// its photos or videos failed to load: its view asks Immich whether it is still open
		lockedFolderNeedsUnlock: false,
		// Counts moves between the timeline, the archive and the Locked Folder: the open view reloads
		assetsMovedGeneration: 0,
		// Counts stack mutations (create, set cover, remove asset, unstack, delete member): active views reload
		stacksGeneration: 0,
		// Albums
		albums: [],
		currentAlbum: null,
		currentAlbumDetailId: null,
		albumDetailLoading: false,
		// People list
		people: [],
		// Person detail — lazy-loaded buckets (same pattern as timeline)
		currentPersonId: null,
		personBuckets: [],
		personBucketAssets: {},
		personBucketsGeneration: 0,
		personBucketsLoading: false,
		// Album detail — lazy-loaded buckets
		currentAlbumId: null,
		albumBuckets: [],
		albumBucketAssets: {},
		albumBucketsGeneration: 0,
		albumBucketsLoading: false,
		albumDetailRequestGeneration: 0,
		// Map
		mapMarkers: [],
		// Memories of the day, each with its assets
		memories: [],
		// The day they were loaded for (YYYY-MM-DD)
		memoriesDay: null,
		// Smart (free-text) search — full asset objects, ranked by similarity
		searchAssets: [],
		searchQuery: '',
		searchFilters: {},
		searchNextPage: null,
		searchLoading: false,
		searchLoadingMore: false,
		searchRequestGeneration: 0,
		// Errors of the search only, so they neither hide nor are hidden by other views
		searchError: null,
		searchMoreError: null,
		// Explore
		exploreData: [],
		// Recently added — full asset objects ordered by createdAt desc
		recentlyAddedAssets: [],
		recentlyAddedNextPage: null,
		recentlyAddedLoading: false,
		recentlyAddedLoadingMore: false,
		recentlyAddedRequestGeneration: 0,
		recentlyAddedError: null,
		recentlyAddedMoreError: null,
		// Tag detail — paginated metadata search for a tag (includes sub-tag media)
		currentTagId: null,
		tagAssets: [],
		tagNextPage: null,
		tagLoading: false,
		tagLoadingMore: false,
		tagRequestGeneration: 0,
		tagError: null,
		tagMoreError: null,
		// Folders
		currentFolderPath: '/',
		folderBasePath: '/',
		folderSubdirs: [],
		folderAssets: [],
		// UI
		loading: false,
		error: null,
		// Lightbox
		lightbox: {
			visible: false,
			assets: [],
			currentIndex: 0,
		},
		// Selection
		selectedAssetIds: new Set(),
		isSelectionMode: false,
		// Layout preference ('grid' | 'masonry') — persisted in localStorage
		gridLayout: appStorage.getItem(LAYOUT_STORAGE_KEY) ?? 'grid',
		// All media browse mode ('timeline' | 'years') — persisted in localStorage
		browseMode: readBrowseMode(),
		// Current Immich user — used to determine album ownership
		currentUserId: null,
	}),

	actions: {
		// ---- Layout ----

		setGridLayout(layout) {
			this.gridLayout = layout
			appStorage.setItem(LAYOUT_STORAGE_KEY, layout)
		},

		setBrowseMode(mode) {
			this.browseMode = writeBrowseMode(mode)
		},

		// ---- Timeline ----

		async fetchTimelineBuckets() {
			this.loading = true
			this.error = null
			const bucketCacheKey = BUCKET_CACHE_KEY(this.includePartnerAssets)

			// Populate from cache immediately for instant display (stale-while-revalidate)
			try {
				const cached = appStorage.getItem(bucketCacheKey)
				if (cached) {
					const { buckets, ts } = JSON.parse(cached)
					if (Date.now() - ts < BUCKET_CACHE_TTL_MS && Array.isArray(buckets) && buckets.length > 0) {
						this.timelineBuckets = buckets
						this.loading = false
					}
				}
			} catch { /* ignore malformed cache */ }

			try {
				const response = await getTimeline({ withPartners: this.includePartnerAssets })
				this.timelineBuckets = Array.isArray(response.data) ? response.data : []
				// Persist fresh bucket list for next load
				try {
					appStorage.setItem(bucketCacheKey, JSON.stringify({ buckets: this.timelineBuckets, ts: Date.now() }))
				} catch { /* storage full or unavailable — non-fatal */ }
			} catch (e) {
				const isTimeout = e.code === 'ECONNABORTED' || e.message?.includes('timeout')
				this.error = isTimeout
					? t('integration_immich', 'Request timed out — Immich may be slow or unreachable. Check your server connection.')
					: (e.response?.data?.error || e.message)
			} finally {
				this.loading = false
			}
		},

		async fetchTimelineBucket(timeBucket, signal = null, { silent = false } = {}) {
			if (this.timelineAssets[timeBucket]) {
				return true
			}
			try {
				const response = await getTimeline({ timeBucket, withPartners: this.includePartnerAssets }, signal)
				this.timelineAssets[timeBucket] = Array.isArray(response.data) ? response.data : []
				return true
			} catch (e) {
				if (e?.name === 'AbortError' || e?.code === 'ERR_CANCELED') return false
				if (!silent) {
					this.error = e.response?.data?.error || e.message
				}
				throw e
			}
		},

		unloadTimelineBucket(timeBucket) {
			delete this.timelineAssets[timeBucket]
		},

		async fetchPartners() {
			this.loading = true
			this.error = null
			try {
				const response = await getPartners()
				this.partners = Array.isArray(response.data) ? response.data : []
			} catch (e) {
				this.error = e.response?.data?.error || e.message
			} finally {
				this.loading = false
			}
		},

		async fetchPartnerBuckets(partnerId) {
			const requestGeneration = (this.partnerBucketGenerations[partnerId] || 0) + 1
			this.partnerBucketGenerations[partnerId] = requestGeneration
			this.loading = true
			this.error = null
			this.currentPartnerId = partnerId
			if (!this.partnerAssets[partnerId]) this.partnerAssets[partnerId] = {}
			try {
				const response = await getTimeline({ userId: partnerId })
				if (this.currentPartnerId === partnerId && this.partnerBucketGenerations[partnerId] === requestGeneration) {
					this.partnerBuckets[partnerId] = Array.isArray(response.data) ? response.data : []
				}
			} catch (e) {
				if (this.currentPartnerId === partnerId && this.partnerBucketGenerations[partnerId] === requestGeneration) {
					this.error = e.response?.data?.error || e.message
				}
			} finally {
				if (this.currentPartnerId === partnerId && this.partnerBucketGenerations[partnerId] === requestGeneration) {
					this.loading = false
				}
			}
		},

		async fetchPartnerBucket(partnerId, timeBucket, signal = null) {
			const requestGeneration = this.partnerBucketGenerations[partnerId] || 0
			if (!this.partnerAssets[partnerId]) this.partnerAssets[partnerId] = {}
			if (this.partnerAssets[partnerId][timeBucket]) return true
			try {
				const response = await getTimeline({ userId: partnerId, timeBucket }, signal)
				if (this.currentPartnerId !== partnerId
					|| (this.partnerBucketGenerations[partnerId] || 0) !== requestGeneration) return false
					this.partnerAssets[partnerId][timeBucket] = Array.isArray(response.data) ? response.data : []
					return true
			} catch (e) {
					if (e?.name === 'AbortError' || e?.code === 'ERR_CANCELED') return false
				if (this.currentPartnerId === partnerId
					&& (this.partnerBucketGenerations[partnerId] || 0) === requestGeneration) {
					this.error = e.response?.data?.error || e.message
				}
					throw e
			}
		},

		unloadPartnerBucket(partnerId, timeBucket) {
			if (this.partnerAssets[partnerId]) delete this.partnerAssets[partnerId][timeBucket]
		},

		// ---- Favorites ----

		async fetchFavoriteBuckets() {
			this.loading = true
			this.error = null
			try {
				const response = await getTimeline({ isFavorite: true })
				this.favoriteBuckets = Array.isArray(response.data) ? response.data : []
			} catch (e) {
				const isTimeout = e.code === 'ECONNABORTED' || e.message?.includes('timeout')
				this.error = isTimeout
					? t('integration_immich', 'Request timed out — Immich may be slow or unreachable. Check your server connection.')
					: (e.response?.data?.error || e.message)
			} finally {
				this.loading = false
			}
		},

		async fetchFavoriteBucket(timeBucket, signal = null) {
			if (this.favoriteAssets[timeBucket]) return true
			try {
				const response = await getTimeline({ isFavorite: true, timeBucket }, signal)
				this.favoriteAssets[timeBucket] = Array.isArray(response.data) ? response.data : []
				return true
			} catch (e) {
				if (e?.name === 'AbortError' || e?.code === 'ERR_CANCELED') return false
				this.error = e.response?.data?.error || e.message
				throw e
			}
		},

		unloadFavoriteBucket(timeBucket) {
			delete this.favoriteAssets[timeBucket]
		},

		// ---- Archive and Locked Folder ----

		async fetchVisibilityBuckets(visibility) {
			this.loading = true
			this.error = null
			try {
				const response = await getTimeline(visibilityParams(visibility))
				// Files deleted since the last visit are missing from the months loaded then.
				if (visibility === 'trash') this.visibilityAssets.trash = {}
				this.visibilityBuckets[visibility] = Array.isArray(response.data) ? response.data : []
			} catch (e) {
				if (this.lockedFolderAnswer(visibility, e)) return
				const isTimeout = e.code === 'ECONNABORTED' || e.message?.includes('timeout')
				this.error = isTimeout
					? t('integration_immich', 'Request timed out — Immich may be slow or unreachable. Check your server connection.')
					: (e.response?.data?.error || e.message)
			} finally {
				this.loading = false
			}
		},

		async fetchVisibilityBucket(visibility, timeBucket, signal = null) {
			if (this.visibilityAssets[visibility][timeBucket]) return true
			try {
				const response = await getTimeline({ ...visibilityParams(visibility), timeBucket }, signal)
				const assets = Array.isArray(response.data) ? response.data : []
				// Marked, so that thumbnails and the lightbox fetch them with the Locked Folder's session.
				// Trashed ones are marked for the lightbox, which offers to restore them.
				const mark = { locked: { visibility: 'locked' }, trash: { isTrashed: true } }[visibility]
				this.visibilityAssets[visibility][timeBucket] = mark
					? assets.map(asset => ({ ...asset, ...mark }))
					: assets
				return true
			} catch (e) {
				if (e?.name === 'AbortError' || e?.code === 'ERR_CANCELED') return false
				if (this.lockedFolderAnswer(visibility, e)) return false
				this.error = e.response?.data?.error || e.message
				throw e
			}
		},

		unloadVisibilityBucket(visibility, timeBucket) {
			delete this.visibilityAssets[visibility][timeBucket]
		},

		// True when the Locked Folder answered that it is locked (423): its view asks again.
		lockedFolderAnswer(visibility, e) {
			if (visibility !== 'locked' || e?.response?.status !== 423) return false
			this.forgetLockedFolder()
			this.lockedFolderNeedsUnlock = true
			return true
		},

		// A save into Nextcloud stopped because the Locked Folder locked itself (423): the files
		// it saved leave the selection, so that saving again after the PIN does not repeat them.
		// Returns how many were saved, or null when the answer was not the locked one.
		lockedSaveAnswer(e) {
			if (!this.lockedFolderAnswer('locked', e)) return null
			const savedIds = e.response.data?.savedIds ?? []
			const next = new Set(this.selectedAssetIds)
			savedIds.forEach(id => next.delete(id))
			this.selectedAssetIds = next
			return savedIds.length
		},

		// A photo or video of the Locked Folder failed to load. A media element does not tell the
		// status (a 423 for a lapsed PIN, or another error), so the view asks whether the folder
		// is still open, and asks for the PIN when it is not.
		checkLockedFolder() {
			this.lockedFolderNeedsUnlock = true
		},

		// Drops everything loaded from the Locked Folder (locked again, or signed out).
		forgetLockedFolder() {
			this.visibilityBuckets.locked = []
			this.visibilityAssets.locked = {}
			if (this.lightbox.visible && this.lightbox.assets.some(asset => asset.visibility === 'locked')) {
				this.lightbox = { visible: false, assets: [], currentIndex: 0 }
			}
		},

		// After assets moved between the timeline, the archive and the Locked Folder:
		// gone from every loaded view, and the views they may now appear in load afresh.
		// Albums show archived assets too, so only a move to the Locked Folder takes them out.
		assetsMoved(ids, visibility) {
			const keepInAlbum = visibility !== 'locked'
			ids.forEach(id => this.removeAssetFromAllCaches(id, { keepInAlbum, clearBucketCache: false }))
			if (keepInAlbum) this.patchAlbumAssetVisibility(ids, visibility)
			this.reloadTimelines()
		},

		// After files came back from the trash, which may be to the timeline or the archive.
		trashRestored() {
			this.reloadTimelines()
		},

		// After any stack mutation (set cover, remove asset, unstack, create stack, or deleting a stack member):
		// invalidates cached buckets across views so badges, covers, and standalone items update immediately.
		notifyStacksChanged() {
			this.albumBuckets = []
			this.albumBucketAssets = {}
			this.albumBucketsGeneration++
			this.personBuckets = []
			this.personBucketAssets = {}
			this.personBucketsGeneration++
			this.reloadTimelines()
			this.stacksGeneration++
		},

		// Drops the loaded timelines, so that each loads afresh, the open one at once.
		reloadTimelines() {
			this.timelineBuckets = []
			this.timelineAssets = {}
			this.memoriesDay = null
			this.invalidateFavoriteCache()
			for (const visibility of Object.keys(this.visibilityBuckets)) {
				this.visibilityBuckets[visibility] = []
				this.visibilityAssets[visibility] = {}
			}
			try {
				appStorage.removeItem(BUCKET_CACHE_KEY(true))
				appStorage.removeItem(BUCKET_CACHE_KEY(false))
			} catch { /* storage unavailable — non-fatal */ }
			this.assetsMovedGeneration++
		},

		// ---- Albums ----

		async fetchAlbums() {
			this.loading = true
			this.error = null
			try {
				const response = await getAlbums()
				this.albums = response.data
			} catch (e) {
				this.error = e.response?.data?.error || e.message
			} finally {
				this.loading = false
			}
		},

		async fetchAlbum(id, { silent = false } = {}) {
			const requestGeneration = ++this.albumDetailRequestGeneration
			if (!silent) {
				this.currentAlbumDetailId = null
				this.albumDetailLoading = true
				this.error = null
			}
			try {
				const response = await getAlbum(id)
				if (requestGeneration === this.albumDetailRequestGeneration) {
					this.currentAlbum = response.data
					this.currentAlbumDetailId = id
				}
			} catch (e) {
				if (!silent && requestGeneration === this.albumDetailRequestGeneration) {
					this.error = e.response?.data?.error || e.message
				}
			} finally {
				if (!silent && requestGeneration === this.albumDetailRequestGeneration) {
					this.albumDetailLoading = false
				}
			}
		},

		// ---- Current Immich user ----

		async fetchCurrentUser() {
			try {
				const response = await getMe()
				this.currentUserId = response.data?.id ?? null
			} catch {
				// Non-fatal — album ownership checks will simply not work
				this.currentUserId = null
			}
		},

		// ---- People list ----

		async fetchPeople({ silent = false } = {}) {
			if (!silent) {
				this.loading = true
				this.error = null
			}
			try {
				const response = await getPeople()
				this.people = Array.isArray(response.data) ? response.data : []
			} catch (e) {
				if (silent) {
					this.people = []
					throw e
				}
				this.error = e.response?.data?.error || e.message
			} finally {
				if (!silent) {
					this.loading = false
				}
			}
		},

		// ---- Person detail (lazy buckets) ----

		async fetchPersonBuckets(id) {
			const requestGeneration = ++this.personBucketsGeneration
			this.personBucketsLoading = true
			this.error = null
			this.currentPersonId = id
			this.personBuckets = []
			this.personBucketAssets = {}
			try {
				const response = await getTimeline({ personId: id })
				if (this.currentPersonId === id && this.personBucketsGeneration === requestGeneration) {
					this.personBuckets = Array.isArray(response.data) ? response.data : []
				}
			} catch (e) {
				if (this.currentPersonId !== id || this.personBucketsGeneration !== requestGeneration) return
				const isTimeout = e.code === 'ECONNABORTED' || e.message?.includes('timeout')
				this.error = isTimeout
					? t('integration_immich', 'Request timed out — Immich may be slow or unreachable. Check your server connection.')
					: (e.response?.data?.error || e.message)
			} finally {
				if (this.currentPersonId === id && this.personBucketsGeneration === requestGeneration) {
					this.personBucketsLoading = false
				}
			}
		},

		async fetchPersonBucketAsset(personId, timeBucket, signal = null) {
			const requestGeneration = this.personBucketsGeneration
			if (this.personBucketAssets[timeBucket]) {
				return true
			}
			try {
				const response = await getTimeline({ personId, timeBucket }, signal)
				if (this.currentPersonId === personId && this.personBucketsGeneration === requestGeneration) {
					this.personBucketAssets[timeBucket] = Array.isArray(response.data) ? response.data : []
					return true
				}
				return false
			} catch (e) {
				if (e?.name === 'AbortError' || e?.code === 'ERR_CANCELED') return false
				if (this.currentPersonId === personId && this.personBucketsGeneration === requestGeneration) {
					this.error = e.response?.data?.error || e.message
				}
				throw e
			}
		},

		unloadPersonBucketAsset(timeBucket) {
			delete this.personBucketAssets[timeBucket]
		},

		// ---- Album detail (lazy buckets) ----

		async fetchAlbumBuckets(albumId) {
			const requestGeneration = ++this.albumBucketsGeneration
			this.albumBucketsLoading = true
			this.error = null
			this.currentAlbumId = albumId
			this.albumBuckets = []
			this.albumBucketAssets = {}
			try {
				const response = await getTimeline({ albumId })
				if (this.currentAlbumId === albumId && this.albumBucketsGeneration === requestGeneration) {
					this.albumBuckets = Array.isArray(response.data) ? response.data : []
				}
			} catch (e) {
				if (this.currentAlbumId !== albumId || this.albumBucketsGeneration !== requestGeneration) return
				const isTimeout = e.code === 'ECONNABORTED' || e.message?.includes('timeout')
				this.error = isTimeout
					? t('integration_immich', 'Request timed out — Immich may be slow or unreachable. Check your server connection.')
					: (e.response?.data?.error || e.message)
			} finally {
				if (this.currentAlbumId === albumId && this.albumBucketsGeneration === requestGeneration) {
					this.albumBucketsLoading = false
				}
			}
		},

		async fetchAlbumBucketAssets(albumId, timeBucket, signal = null) {
			const requestGeneration = this.albumBucketsGeneration
			if (this.albumBucketAssets[timeBucket]) return true
			try {
				const response = await getTimeline({ albumId, timeBucket }, signal)
				if (this.currentAlbumId === albumId && this.albumBucketsGeneration === requestGeneration) {
					this.albumBucketAssets[timeBucket] = Array.isArray(response.data) ? response.data : []
					return true
				}
				return false
			} catch (e) {
				if (e?.name === 'AbortError' || e?.code === 'ERR_CANCELED') return false
				if (this.currentAlbumId === albumId && this.albumBucketsGeneration === requestGeneration) {
					this.error = e.response?.data?.error || e.message
				}
				throw e
			}
		},

		unloadAlbumBucketAsset(timeBucket) {
			delete this.albumBucketAssets[timeBucket]
		},

		// ---- Map ----

		async fetchMapMarkers() {
			this.loading = true
			this.error = null
			try {
				const response = await getMapMarkers()
				this.mapMarkers = Array.isArray(response.data) ? response.data : []
			} catch (e) {
				this.error = e.response?.data?.error || e.message
			} finally {
				this.loading = false
			}
		},

		// ---- Memories ----

		async fetchMemories(date) {
			try {
				const response = await getMemories(date)
				this.memories = (Array.isArray(response.data) ? response.data : [])
					.filter(memory => memory.assets?.length > 0)
					.map(memory => ({ ...memory, assets: memory.assets.map(withIsImage) }))
				this.memoriesDay = date
			} catch (e) {
				this.memories = []
				this.memoriesDay = null
				throw e
			}
		},

		// For the strip above the timeline: loads the memories once per day. A failure only
		// leaves the strip out; the memories view tells what is wrong.
		async ensureMemories(date) {
			if (this.memoriesDay === date) return
			try {
				await this.fetchMemories(date)
			} catch (e) {
				this.memories = []
				// Without the permission, asking again on each visit would not help
				if (e.response?.status === 403) this.memoriesDay = date
			}
		},

		// ---- Smart search ----

		/**
		 * @param {string} query free-text description
		 * @param {object} filters { personIds, takenAfter, takenBefore, albumId, tagId, folder, ocr, fileName, description, make, model, type, country, state, city, similarAssetId }
		 */
		async fetchSearchAssets(query, filters = {}) {
			const generation = ++this.searchRequestGeneration
			this.searchQuery = query
			this.searchFilters = { ...filters, personIds: [...(filters.personIds ?? [])] }
			// The previous results stay on screen until the new ones are there, so a
			// changed filter does not blank the page; they can no longer be extended.
			this.searchNextPage = null
			this.searchLoadingMore = false
			this.searchError = null
			this.searchMoreError = null
			const hasFilter = Object.values(this.searchFilters).some(v => Array.isArray(v) ? v.length > 0 : !!v)
			if (!query && !hasFilter) {
				this.searchAssets = []
				this.searchLoading = false
				return
			}
			// Own flag: the shared `loading` belongs to whichever other view is fetching.
			this.searchLoading = true
			try {
				const response = await searchSmart(query, 1, this.searchFilters)
				if (generation !== this.searchRequestGeneration) return
				const items = Array.isArray(response.data?.items) ? response.data.items.map(withIsImage) : []
				// Swapping in the results before their thumbnails are loaded turned the
				// whole grid into empty tiles for a moment; the previous results stay
				// until then instead.
				await preloadImages(
					items.slice(0, SEARCH_PRELOAD_THUMBNAILS).map(asset => getThumbnailUrl(asset.id, isLockedAsset(asset))),
					SEARCH_PRELOAD_TIMEOUT_MS,
				)
				if (generation !== this.searchRequestGeneration) return
				this.searchAssets = items
				this.searchNextPage = response.data?.nextPage ?? null
			} catch (e) {
				if (generation !== this.searchRequestGeneration) return
				this.searchAssets = []
				const isTimeout = e.code === 'ECONNABORTED' || e.message?.includes('timeout')
				if (e.response?.status === 409 && e.response?.data?.error === 'not_indexed') {
					this.searchError = t('integration_immich', 'This photo is not ready for "Find similar" yet. Try again once Immich has finished processing it.')
					return
				}
				this.searchError = isTimeout
					? t('integration_immich', 'Request timed out — Immich may be slow or unreachable. Check your server connection.')
					: (e.response?.data?.error || e.message)
			} finally {
				if (generation === this.searchRequestGeneration) this.searchLoading = false
			}
		},

		async fetchMoreSearchAssets() {
			if (!this.searchNextPage || this.searchLoadingMore) return
			const generation = this.searchRequestGeneration
			this.searchLoadingMore = true
			this.searchMoreError = null
			try {
				const response = await searchSmart(this.searchQuery, this.searchNextPage, this.searchFilters)
				if (generation !== this.searchRequestGeneration) return
				const known = new Set(this.searchAssets.map(a => a.id))
				const items = Array.isArray(response.data?.items) ? response.data.items.map(withIsImage) : []
				this.searchAssets = this.searchAssets.concat(items.filter(a => !known.has(a.id)))
				this.searchNextPage = response.data?.nextPage ?? null
			} catch (e) {
				if (generation !== this.searchRequestGeneration) return
				// Keep the results loaded so far; the view offers to try again.
				this.searchMoreError = e.response?.data?.error || e.message
			} finally {
				if (generation === this.searchRequestGeneration) this.searchLoadingMore = false
			}
		},

		// ---- Explore ----

		async fetchExplore() {
			try {
				const response = await getExplore()
				this.exploreData = Array.isArray(response.data) ? response.data : []
			} catch (e) {
				this.exploreData = []
				throw e
			}
		},

		// ---- Recently added ----

		async fetchRecentlyAdded() {
			const generation = ++this.recentlyAddedRequestGeneration
			this.recentlyAddedLoading = true
			this.recentlyAddedLoadingMore = false
			this.recentlyAddedError = null
			this.recentlyAddedMoreError = null
			this.recentlyAddedNextPage = null
			try {
				const response = await getRecentlyAdded(1)
				if (generation !== this.recentlyAddedRequestGeneration) return
				const items = Array.isArray(response.data?.items) ? response.data.items.map(withIsImage) : []
				this.recentlyAddedAssets = items
				this.recentlyAddedNextPage = response.data?.nextPage ?? null
			} catch (e) {
				if (generation !== this.recentlyAddedRequestGeneration) return
				this.recentlyAddedAssets = []
				this.recentlyAddedError = e.response?.data?.error || e.message
			} finally {
				if (generation === this.recentlyAddedRequestGeneration) this.recentlyAddedLoading = false
			}
		},

		async fetchMoreRecentlyAdded() {
			if (!this.recentlyAddedNextPage || this.recentlyAddedLoadingMore) return
			const generation = this.recentlyAddedRequestGeneration
			this.recentlyAddedLoadingMore = true
			this.recentlyAddedMoreError = null
			try {
				const response = await getRecentlyAdded(this.recentlyAddedNextPage)
				if (generation !== this.recentlyAddedRequestGeneration) return
				const known = new Set(this.recentlyAddedAssets.map(a => a.id))
				const items = Array.isArray(response.data?.items) ? response.data.items.map(withIsImage) : []
				this.recentlyAddedAssets = this.recentlyAddedAssets.concat(items.filter(a => !known.has(a.id)))
				this.recentlyAddedNextPage = response.data?.nextPage ?? null
			} catch (e) {
				if (generation !== this.recentlyAddedRequestGeneration) return
				this.recentlyAddedMoreError = e.response?.data?.error || e.message
			} finally {
				if (generation === this.recentlyAddedRequestGeneration) this.recentlyAddedLoadingMore = false
			}
		},

		// ---- Tag detail ----

		async fetchTagAssets(tagId) {
			const generation = ++this.tagRequestGeneration
			this.currentTagId = tagId || null
			this.tagAssets = []
			this.tagNextPage = null
			this.tagLoading = true
			this.tagLoadingMore = false
			this.tagError = null
			this.tagMoreError = null
			if (!tagId) {
				this.tagLoading = false
				return
			}
			try {
				const response = await searchSmart('', 1, { tagId })
				if (generation !== this.tagRequestGeneration) return
				const items = Array.isArray(response.data?.items) ? response.data.items.map(withIsImage) : []
				this.tagAssets = items
				this.tagNextPage = response.data?.nextPage ?? null
			} catch (e) {
				if (generation !== this.tagRequestGeneration) return
				this.tagAssets = []
				this.tagError = e.response?.data?.error || e.message
			} finally {
				if (generation === this.tagRequestGeneration) this.tagLoading = false
			}
		},

		async fetchMoreTagAssets() {
			if (!this.currentTagId || !this.tagNextPage || this.tagLoadingMore) return
			const generation = this.tagRequestGeneration
			const tagId = this.currentTagId
			this.tagLoadingMore = true
			this.tagMoreError = null
			try {
				const response = await searchSmart('', this.tagNextPage, { tagId })
				if (generation !== this.tagRequestGeneration) return
				const known = new Set(this.tagAssets.map(a => a.id))
				const items = Array.isArray(response.data?.items) ? response.data.items.map(withIsImage) : []
				this.tagAssets = this.tagAssets.concat(items.filter(a => !known.has(a.id)))
				this.tagNextPage = response.data?.nextPage ?? null
			} catch (e) {
				if (generation !== this.tagRequestGeneration) return
				this.tagMoreError = e.response?.data?.error || e.message
			} finally {
				if (generation === this.tagRequestGeneration) this.tagLoadingMore = false
			}
		},

		// ---- Folders ----

		async fetchFolderContent(path = '/') {
			this.loading = true
			this.error = null
			this.currentFolderPath = path
			this.folderSubdirs = []
			this.folderAssets = []
			try {
				const response = await getFolderContent(path)
				const data = response.data || {}
				this.folderSubdirs = Array.isArray(data.folders) ? data.folders : []
				this.folderAssets = Array.isArray(data.assets) ? data.assets : []
				// Controller may return the auto-detected base path and the effective
				// path it actually used (e.g. when the caller passed '/')
				if (data.basePath) this.folderBasePath = data.basePath
				if (data.currentPath) this.currentFolderPath = data.currentPath
			} catch (e) {
				this.error = e.response?.data?.error || e.message
			} finally {
				this.loading = false
			}
		},

		// ---- Lightbox ----

		openLightbox(assets, index = 0) {
			this.lightbox.assets = assets
			this.lightbox.currentIndex = index
			this.lightbox.visible = true
		},

		closeLightbox() {
			this.lightbox.visible = false
			this.lightbox.assets = []
			this.lightbox.currentIndex = 0
		},

		lightboxNext() {
			if (this.lightbox.currentIndex < this.lightbox.assets.length - 1) {
				this.lightbox.currentIndex++
			}
		},

		lightboxPrev() {
			if (this.lightbox.currentIndex > 0) {
				this.lightbox.currentIndex--
			}
		},

		patchLightboxAsset(index, assetData) {
			if (this.lightbox.assets && index >= 0 && index < this.lightbox.assets.length) {
				this.lightbox.assets[index] = assetData
			}
		},

		replaceLightboxAssetWithList(index, replacementAssets, nextIndex = index) {
			if (!this.lightbox.assets || index < 0 || index >= this.lightbox.assets.length) return
			if (!Array.isArray(replacementAssets) || replacementAssets.length === 0) return
			this.lightbox.assets.splice(index, 1, ...replacementAssets)
			this.lightbox.currentIndex = Math.max(0, Math.min(nextIndex, this.lightbox.assets.length - 1))
		},

		removeAssetFromLightbox(assetId) {
			const index = this.lightbox.assets.findIndex(a => a.id === assetId)
			if (index === -1) return

			// Remove from lightbox assets array
			this.lightbox.assets.splice(index, 1)

			// Also remove from all cached timeline/filtered/favorite data
			this.removeAssetFromAllCaches(assetId)

			// Adjust current index if needed
			if (this.lightbox.currentIndex >= this.lightbox.assets.length) {
				this.lightbox.currentIndex = Math.max(0, this.lightbox.assets.length - 1)
			}
		},

		removeAssetFromAllCaches(assetId, { keepInAlbum = false, clearBucketCache = true } = {}) {
			// Remove from timeline assets and keep bucket counts in sync
			let timelineChanged = false
			for (const bucket in this.timelineAssets) {
				const before = this.timelineAssets[bucket].length
				const filtered = this.timelineAssets[bucket].filter(a => a.id !== assetId)
				const removed = before - filtered.length
				if (removed > 0) {
					timelineChanged = true
					if (filtered.length === 0) {
						delete this.timelineAssets[bucket]
					} else {
						this.timelineAssets[bucket] = filtered
					}
					this.timelineBuckets = this.timelineBuckets
						.map(b => b.timeBucket === bucket ? { ...b, count: Math.max(0, b.count - removed) } : b)
						.filter(b => b.timeBucket !== bucket || b.count > 0)
				}
			}
			if (timelineChanged && clearBucketCache) {
				try {
					appStorage.removeItem(BUCKET_CACHE_KEY(true))
					appStorage.removeItem(BUCKET_CACHE_KEY(false))
				} catch { /* storage unavailable — non-fatal */ }
			}

			// Remove from favorite assets
			for (const bucket in this.favoriteAssets) {
				this.favoriteAssets[bucket] = this.favoriteAssets[bucket].filter(a => a.id !== assetId)
			}

			// Remove from the archive
			for (const cache of Object.values(this.visibilityAssets)) {
				for (const bucket in cache) {
					cache[bucket] = cache[bucket].filter(a => a.id !== assetId)
				}
			}

			// Remove from person bucket assets
			for (const bucket in this.personBucketAssets) {
				this.personBucketAssets[bucket] = this.personBucketAssets[bucket].filter(a => a.id !== assetId)
			}

			if (!keepInAlbum) {
				// Remove from album bucket assets
				for (const bucket in this.albumBucketAssets) {
					this.albumBucketAssets[bucket] = this.albumBucketAssets[bucket].filter(a => a.id !== assetId)
				}

				// Remove from currentAlbum flat assets (used by AssetPicker)
				if (this.currentAlbum && this.currentAlbum.assets) {
					this.currentAlbum.assets = this.currentAlbum.assets.filter(a => a.id !== assetId)
				}
			}

			// Remove from memories, and those left empty with it
			this.memories = this.memories
				.map(memory => ({ ...memory, assets: memory.assets.filter(a => a.id !== assetId) }))
				.filter(memory => memory.assets.length > 0)

			// Remove from search results
			this.searchAssets = this.searchAssets.filter(a => a.id !== assetId)

			// Remove from recently added
			this.recentlyAddedAssets = this.recentlyAddedAssets.filter(a => a.id !== assetId)

			// Remove from tag detail
			this.tagAssets = this.tagAssets.filter(a => a.id !== assetId)

			// Remove from open folder files
			this.folderAssets = this.folderAssets.filter(a => a.id !== assetId)

			// Remove from explore data
			this.exploreData.forEach(group => {
				if (group.assets) {
					group.assets = group.assets.filter(a => a.id !== assetId)
				}
				if (group.items) {
					group.items = group.items.filter(item => item.data?.id !== assetId)
				}
			})
		},

		// ---- Selection ----

		enterSelectionMode() {
			this.isSelectionMode = true
		},

		toggleAssetSelection(id) {
			if (this.selectedAssetIds.has(id)) {
				this.selectedAssetIds.delete(id)
			} else {
				this.selectedAssetIds.add(id)
			}
		},

		toggleAssetsSelection(ids) {
			if (ids.length === 0) return
			const next = new Set(this.selectedAssetIds)
		const deselect = ids.every(id => next.has(id))
		for (const id of ids) {
			if (deselect) next.delete(id)
			else next.add(id)
		}
		this.selectedAssetIds = next
			this.isSelectionMode = true
		},

		selectAssets(ids) {
			if (ids.length === 0) return
			const next = new Set(this.selectedAssetIds)
			for (const id of ids) {
				next.add(id)
			}
			this.selectedAssetIds = next
			this.isSelectionMode = true
		},

		deselectAssets(ids) {
			if (ids.length === 0) return
			const next = new Set(this.selectedAssetIds)
			for (const id of ids) {
				next.delete(id)
			}
			this.selectedAssetIds = next
		},

		deselectAsset(id) {
			if (!this.selectedAssetIds.has(id)) return
			const next = new Set(this.selectedAssetIds)
			next.delete(id)
			this.selectedAssetIds = next
		},

		clearSelection() {
			this.selectedAssetIds = new Set()
			this.isSelectionMode = false
		},

		// ---- Cache invalidation ----

		invalidateFavoriteCache() {
			this.favoriteBuckets = []
			this.favoriteAssets = {}
		},

		// ---- Asset patching ----

		// The open album keeps archived assets: update their badge and the archive action in place.
		patchAlbumAssetVisibility(ids, visibility) {
			const idSet = new Set(ids)
			const patched = list => list.map(a => idSet.has(a.id) ? { ...a, visibility } : a)
			for (const bucket of Object.keys(this.albumBucketAssets)) {
				this.albumBucketAssets[bucket] = patched(this.albumBucketAssets[bucket])
			}
			if (this.currentAlbum?.assets) {
				this.currentAlbum.assets = patched(this.currentAlbum.assets)
			}
		},

		// Update isFavorite in-place across ALL loaded caches so the UI reflects
		// the change immediately without a full reload.
		patchAssetFavorite(ids, isFavorite) {
			const idSet = new Set(ids)

			const patchList = (list) => {
				for (let i = 0; i < list.length; i++) {
					if (idSet.has(list[i].id)) {
						list[i] = { ...list[i], isFavorite }
					}
				}
			}

			// Timeline
			for (const key of Object.keys(this.timelineAssets)) {
				patchList(this.timelineAssets[key])
			}
			// Favorites
			for (const key of Object.keys(this.favoriteAssets)) {
				patchList(this.favoriteAssets[key])
			}
			// Archive
			for (const cache of Object.values(this.visibilityAssets)) {
				for (const key of Object.keys(cache)) {
					patchList(cache[key])
				}
			}
			// Person detail
			for (const key of Object.keys(this.personBucketAssets)) {
				patchList(this.personBucketAssets[key])
			}
			// Album bucket detail
			for (const key of Object.keys(this.albumBucketAssets)) {
				patchList(this.albumBucketAssets[key])
			}
			// Album flat assets (used by AssetPicker)
			if (this.currentAlbum?.assets) {
				patchList(this.currentAlbum.assets)
			}
			// Memories
			this.memories.forEach(memory => patchList(memory.assets))
			// Search results
			patchList(this.searchAssets)
			// Recently added
			patchList(this.recentlyAddedAssets)
			// Tag detail
			patchList(this.tagAssets)
			// Open folder files
			patchList(this.folderAssets)
			// Lightbox assets
			patchList(this.lightbox.assets)
		},

		removeAssetsFromTagView(tagId, assetIds) {
			if (!tagId || this.currentTagId !== tagId || !Array.isArray(assetIds) || assetIds.length === 0) return
			const idSet = new Set(assetIds)
			this.tagAssets = this.tagAssets.filter(asset => !idSet.has(asset.id))
		},

		// Update hydrated asset.tags arrays in-place across loaded caches; leave
		// unhydrated assets (tags === undefined) untouched so LightboxView still
		// fetches their full tag list on demand.
		patchAssetsTags(assetIds, tagsOrTagIds, mode = 'add') {
			if (!Array.isArray(assetIds) || assetIds.length === 0) return
			if (!Array.isArray(tagsOrTagIds) || tagsOrTagIds.length === 0) return
			const assetIdSet = new Set(assetIds)
			const removeIdSet = mode === 'remove'
				? new Set(tagsOrTagIds.map(t => typeof t === 'string' ? t : t?.id).filter(Boolean))
				: null
			const tagsToAdd = mode === 'add'
				? tagsOrTagIds
					.filter(t => t && typeof t.id === 'string' && t.id)
					.map(t => ({
						id: t.id,
						name: t.name || t.value || '',
						value: t.value || t.name || '',
						color: t.color || null,
						parentId: t.parentId || null,
					}))
				: null

			const patchList = (list) => {
				if (!Array.isArray(list)) return
				for (let i = 0; i < list.length; i++) {
					const asset = list[i]
					if (!asset || !assetIdSet.has(asset.id) || !Array.isArray(asset.tags)) continue
					if (mode === 'remove') {
						list[i] = {
							...asset,
							tags: asset.tags.filter(t => !removeIdSet.has(t.id)),
						}
					} else if (tagsToAdd.length > 0) {
						const existingIds = new Set(asset.tags.map(t => t.id))
						const merged = [...asset.tags]
						for (const tag of tagsToAdd) {
							if (!existingIds.has(tag.id)) {
								existingIds.add(tag.id)
								merged.push(tag)
							}
						}
						list[i] = { ...asset, tags: merged }
					}
				}
			}

			for (const key of Object.keys(this.timelineAssets)) patchList(this.timelineAssets[key])
			for (const key of Object.keys(this.favoriteAssets)) patchList(this.favoriteAssets[key])
			for (const cache of Object.values(this.visibilityAssets)) {
				for (const key of Object.keys(cache)) patchList(cache[key])
			}
			for (const key of Object.keys(this.personBucketAssets)) patchList(this.personBucketAssets[key])
			for (const key of Object.keys(this.albumBucketAssets)) patchList(this.albumBucketAssets[key])
			if (this.currentAlbum?.assets) patchList(this.currentAlbum.assets)
			this.memories.forEach(memory => patchList(memory.assets))
			patchList(this.searchAssets)
			patchList(this.recentlyAddedAssets)
			patchList(this.tagAssets)
			patchList(this.folderAssets)
			patchList(this.lightbox.assets)
		},
	},

	getters: {
		// Selection is allowed for readable partner assets. Mutations must still
		// fail closed when ownership is foreign, unresolved, or no longer cached.
		selectedAssetsCanEdit() {
			if (this.selectedAssetIds.size === 0) return false
			const assets = this.allLoadedAssetsMap
			return [...this.selectedAssetIds].every(id => {
				const asset = assets[id]
				return asset && (!asset.ownerId || asset.ownerId === this.currentUserId)
			})
		},

		selectedAllArchived() {
			if (this.selectedAssetIds.size === 0) return false
			const assets = this.allLoadedAssetsMap
			return [...this.selectedAssetIds].every(id => assets[id]?.visibility === 'archive')
		},

		// Editable selected asset IDs in insertion (selection) order:
		// excludes partner-owned, trashed, locked, and uncached assets.
		selectedEditableAssetIds() {
			if (this.selectedAssetIds.size === 0) return []
			const assets = this.allLoadedAssetsMap
			const ids = []
			for (const id of this.selectedAssetIds) {
				const asset = assets[id]
				if (
					asset
					&& (!asset.ownerId || asset.ownerId === this.currentUserId)
					&& asset.isTrashed !== true
					&& asset.visibility !== 'locked'
				) {
					ids.push(id)
				}
			}
			return ids
		},

		// True only when at least 2 assets are selected and EVERY selected ID
		// resolves to an editable asset (no partner, trashed, locked, or evicted IDs),
		// so Create stack never silently drops part of the user's selection.
		canCreateStackFromSelection() {
			return this.selectedAssetIds.size >= 2
				&& this.selectedEditableAssetIds.length === this.selectedAssetIds.size
		},

		// Unique stack IDs across selected editable assets (in selection order).
		selectedEditableStackIds() {
			const editableIds = this.selectedEditableAssetIds
			if (editableIds.length === 0) return []
			const assets = this.allLoadedAssetsMap
			const seen = new Set()
			const stackIds = []
			for (const id of editableIds) {
				const stack = getAssetStack(assets[id])
				if (stack && !seen.has(stack.id)) {
					seen.add(stack.id)
					stackIds.push(stack.id)
				}
			}
			return stackIds
		},

		// Flat map of all currently loaded assets (id → asset object) across all caches.
		// Used to check isFavorite status of selected assets without extra API calls.
		allLoadedAssetsMap(state) {
			const map = {}
			// Timeline
			for (const assets of Object.values(state.timelineAssets)) {
				for (const a of assets) map[a.id] = a
			}
			// Favorites
			for (const assets of Object.values(state.favoriteAssets)) {
				for (const a of assets) map[a.id] = a
			}
			// Archive
			for (const cache of Object.values(state.visibilityAssets)) {
				for (const assets of Object.values(cache)) {
					for (const a of assets) map[a.id] = a
				}
			}
			// Person detail
			for (const assets of Object.values(state.personBucketAssets)) {
				for (const a of assets) map[a.id] = a
			}
			// Album bucket detail
			for (const assets of Object.values(state.albumBucketAssets)) {
				for (const a of assets) map[a.id] = a
			}
			// Album flat assets (AssetPicker)
			if (state.currentAlbum?.assets) {
				for (const a of state.currentAlbum.assets) map[a.id] = a
			}
			// Memories
			for (const memory of state.memories) {
				for (const a of memory.assets) map[a.id] = a
			}
			// Search results
			for (const a of state.searchAssets) map[a.id] = a
			// Recently added
			for (const a of state.recentlyAddedAssets) map[a.id] = a
			// Tag detail
			for (const a of state.tagAssets) map[a.id] = a
			// Open folder files
			for (const a of state.folderAssets) map[a.id] = a
			// Partner buckets may omit ownerId; retain their known ownership even
			// when another cache also contains the asset without that metadata.
			for (const [partnerId, buckets] of Object.entries(state.partnerAssets)) {
				for (const assets of Object.values(buckets)) {
					for (const a of assets) map[a.id] = { ...a, ownerId: a.ownerId || partnerId }
				}
			}
			return map
		},
	},
})
