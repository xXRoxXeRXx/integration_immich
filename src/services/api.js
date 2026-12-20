/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import axios from '@nextcloud/axios'
import { generateUrl } from '@nextcloud/router'

const baseUrl = generateUrl('/apps/integration_immich/api/v1')

// Assets in the Locked Folder are fetched with its unlocked Immich session (locked=1).
export function isLockedAsset(asset) {
	return asset?.visibility === 'locked'
}

function lockedQuery(locked, separator = '?') {
	return locked ? `${separator}locked=1` : ''
}

export function getTimeline(params = {}, signal = null) {
	return axios.get(`${baseUrl}/timeline`, { params, signal, timeout: 65000 })
}

/** @param {string} date the local date, YYYY-MM-DD */
export function getMemories(date) {
	return axios.get(`${baseUrl}/memories`, { params: { date }, timeout: 65000 })
}

export function getPartners() {
	return axios.get(`${baseUrl}/partners`)
}

export function getAlbums(params = {}) {
	return axios.get(`${baseUrl}/albums`, { params })
}

export function getMe() {
	return axios.get(`${baseUrl}/me`)
}

export function getAlbum(id) {
	return axios.get(`${baseUrl}/albums/${id}/show`)
}

export function createAlbum(albumName, assetIds = []) {
	return axios.post(`${baseUrl}/albums/create`, { albumName, assetIds })
}

export function addAssetsToAlbum(albumId, assetIds) {
	return axios.post(`${baseUrl}/albums/${albumId}/assets/add`, { assetIds })
}

export function deleteAlbum(albumId) {
	return axios.post(`${baseUrl}/albums/${albumId}/delete`)
}

export function renameAlbum(albumId, albumName) {
	return axios.post(`${baseUrl}/albums/${albumId}/rename`, { albumName })
}

export function removeAssetsFromAlbum(albumId, assetIds) {
	return axios.post(`${baseUrl}/albums/${albumId}/assets/remove`, { assetIds })
}

// ---- Sharing (public shared links & internal album users) ----

export function getSharedLinks(albumId = '') {
	const params = albumId ? { albumId } : {}
	return axios.get(`${baseUrl}/shared-links`, { params })
}

export function createSharedLink(payload) {
	return axios.post(`${baseUrl}/shared-links`, payload)
}

export function updateSharedLink(id, payload) {
	return axios.patch(`${baseUrl}/shared-links/${id}`, payload)
}

export function deleteSharedLink(id) {
	return axios.delete(`${baseUrl}/shared-links/${id}`)
}

// ---- Stacks ----

export function createStack(assetIds) {
	return axios.post(`${baseUrl}/stacks`, { assetIds })
}

export function getStack(id, signal = null) {
	return axios.get(`${baseUrl}/stacks/${id}`, signal ? { signal } : {})
}

export function updateStack(id, primaryAssetId) {
	return axios.put(`${baseUrl}/stacks/${id}`, { primaryAssetId })
}

export function removeStackAsset(id, assetId) {
	return axios.delete(`${baseUrl}/stacks/${id}/assets/${assetId}`)
}

export function deleteStack(id) {
	return axios.delete(`${baseUrl}/stacks/${id}`)
}

export function getUsers() {
	return axios.get(`${baseUrl}/users`)
}

export function addAlbumUsers(albumId, albumUsers) {
	return axios.put(`${baseUrl}/albums/${albumId}/users`, { albumUsers })
}

export function updateAlbumUserRole(albumId, userId, role) {
	return axios.put(`${baseUrl}/albums/${albumId}/users/${userId}`, { role })
}

export function removeAlbumUser(albumId, userId) {
	return axios.delete(`${baseUrl}/albums/${albumId}/users/${userId}`)
}

export function getAssetInfo(assetId, locked = false) {
	return axios.get(`${baseUrl}/assets/${assetId}/info${lockedQuery(locked)}`)
}

export function updateAsset(assetId, data) {
	return axios.post(`${baseUrl}/assets/${assetId}/update`, data)
}

export function getThumbnailUrl(assetId, locked = false) {
	return generateUrl(`/apps/integration_immich/api/v1/assets/${assetId}/thumbnail`) + lockedQuery(locked)
}

export function getPreviewUrl(assetId, locked = false) {
	return generateUrl(`/apps/integration_immich/api/v1/assets/${assetId}/thumbnail`) + '?size=preview' + lockedQuery(locked, '&')
}

export function getOriginalUrl(assetId, locked = false) {
	return generateUrl(`/apps/integration_immich/api/v1/assets/${assetId}/original`) + lockedQuery(locked)
}

export function getVideoUrl(assetId, locked = false) {
	return generateUrl(`/apps/integration_immich/api/v1/assets/${assetId}/video`) + lockedQuery(locked)
}

export function getAlbumThumbnailUrl(albumId) {
	return generateUrl(`/apps/integration_immich/api/v1/albums/${albumId}/thumbnail`)
}

export function getPeople() {
	return axios.get(`${baseUrl}/people`)
}

export function getPersonAssets(personId) {
	return axios.get(`${baseUrl}/people/${personId}/assets`)
}

export function getPersonThumbnailUrl(personId) {
	return generateUrl(`/apps/integration_immich/api/v1/people/${personId}/thumbnail`)
}

export function getMapMarkers() {
	return axios.get(`${baseUrl}/map/markers`)
}

/**
 * @param {string} query free-text description ('' = filters only)
 * @param {number|string} page
 * @param {object} filters see SEARCH_FILTER_KEYS in store/immich.js
 */
export function searchSmart(query, page = 1, filters = {}) {
	const params = { query, page }
	if (filters.personIds?.length > 0) params.personIds = filters.personIds.join(',')
	for (const key of ['takenAfter', 'takenBefore', 'albumId', 'tagId', 'folder', 'ocr', 'fileName', 'description', 'make', 'model', 'type', 'country', 'state', 'city']) {
		if (filters[key]) params[key] = filters[key]
	}
	if (filters.similarAssetId) params.similar = filters.similarAssetId
	return axios.get(`${baseUrl}/search/smart`, { params })
}

/**
 * What is in the photos matching the filters (not the description), with counts.
 *
 * @param {string[]} facets lists to count: people, cameras, folders, types, albums, tags, places
 * @param {object} filters same as for searchSmart (similarAssetId is ignored)
 * @return {Promise} per list { items, complete, photos } or null
 */
export function searchFacets(facets, filters = {}) {
	const params = { facets: facets.join(',') }
	if (filters.personIds?.length > 0) params.personIds = filters.personIds.join(',')
	for (const key of ['takenAfter', 'takenBefore', 'albumId', 'tagId', 'folder', 'ocr', 'fileName', 'description', 'make', 'model', 'type', 'country', 'state', 'city']) {
		if (filters[key]) params[key] = filters[key]
	}
	return axios.get(`${baseUrl}/search/facets`, { params })
}

/**
 * All folders with photos the user sees (own and shared).
 *
 * @param {boolean} refresh collect the list anew (takes seconds)
 * @return {Promise} { base, folders: full paths, stale: whether a refresh is due,
 *   complete: false while the server is still collecting (ask again for more) }
 */
export function getSearchFolders(refresh = false) {
	return axios.get(`${baseUrl}/search/folders`, { params: refresh ? { refresh: 1 } : {} })
}

export function getSearchCameras() {
	return axios.get(`${baseUrl}/search/cameras`)
}

/**
 * The user's own tags (full metadata + per-user write capabilities).
 *
 * @return {Promise} { tags: [{ id, name, value, color, parentId }], capabilities: { canCreate, canUpdate, canDelete, canTagAssets } }
 */
export function getTags() {
	return axios.get(`${baseUrl}/tags`)
}

/**
 * Create/upsert tags by hierarchical path (e.g. ['Travel/2025/Japan']).
 *
 * @param {string[]} tags
 */
export function upsertTags(tags) {
	return axios.put(`${baseUrl}/tags`, { tags })
}

/**
 * Update a tag's own segment name and/or color.
 *
 * @param {string} id
 * @param {{ name?: string, color?: string|null }} data
 */
export function updateTag(id, data) {
	return axios.put(`${baseUrl}/tags/${id}`, data)
}

/**
 * Delete a tag (and any descendant sub-tags in Immich). Photos are not deleted.
 *
 * @param {string} id
 */
export function deleteTag(id) {
	return axios.delete(`${baseUrl}/tags/${id}`)
}

/**
 * Assign one or more tags to one or more assets.
 *
 * @param {string[]} tagIds
 * @param {string[]} assetIds
 */
export function tagAssets(tagIds, assetIds) {
	return axios.put(`${baseUrl}/tags/assets`, { tagIds, assetIds })
}

/**
 * Remove one or more assets from a tag.
 *
 * @param {string} tagId
 * @param {string[]} assetIds
 */
export function untagAssets(tagId, assetIds) {
	return axios.delete(`${baseUrl}/tags/${tagId}/assets`, { data: { assetIds } })
}

/**
 * The user's own tags.
 *
 * @return {Promise} [{ id, value }], value = full name, e.g. "People/Ruut"
 */
export function getSearchTags() {
	return axios.get(`${baseUrl}/search/tags`)
}

/**
 * The places of the photos the user sees: countries, regions and towns.
 *
 * @return {Promise} [{ country, state, city }], '' for the levels below
 */
export function getSearchPlaces() {
	return axios.get(`${baseUrl}/search/places`)
}

export function getPlaces() {
	return axios.get(`${baseUrl}/places`)
}

export function getExplore() {
	return axios.get(`${baseUrl}/explore`)
}

export function getRecentlyAdded(page = 1) {
	return axios.get(`${baseUrl}/recently-added`, { params: { page } })
}

export function uploadFile(fileId) {
	return axios.post(`${baseUrl}/upload`, { fileId })
}

export function getFolderContent(path = '/') {
	return axios.get(`${baseUrl}/folders/content`, { params: { path } })
}

export function saveAssetsToNextcloud(assetIds, path, locked = false) {
	return axios.post(`${baseUrl}/assets/save${lockedQuery(locked)}`, { assetIds, path })
}

export function downloadAssets(assetIds, locked = false) {
	return axios.post(`${baseUrl}/download${lockedQuery(locked)}`, { assetIds }, { responseType: 'blob' })
}

// visibility: 'timeline' | 'archive' | 'locked' (into the Locked Folder needs no PIN, out of it
// the unlocked session: locked = true)
export function setAssetsVisibility(assetIds, visibility, locked = false) {
	return axios.post(`${baseUrl}/assets/visibility${lockedQuery(locked)}`, { assetIds, visibility })
}

export function deleteAssets(assetIds, locked = false) {
	return axios.post(`${baseUrl}/assets/delete${lockedQuery(locked)}`, { assetIds })
}

export function restoreAssets(assetIds) {
	return axios.post(`${baseUrl}/trash/restore`, { assetIds })
}

export function restoreAllTrash() {
	return axios.post(`${baseUrl}/trash/restore`, { all: true })
}

// ---- Locked Folder: sign in to Immich, unlock with the PIN, lock again ----

export function getLockedStatus() {
	return axios.get(`${baseUrl}/locked/status`)
}

export function lockedLogin(email, password) {
	return axios.post(`${baseUrl}/locked/login`, { email, password })
}

export function lockedOAuthStart() {
	return axios.post(`${baseUrl}/locked/oauth`)
}

export function lockedUnlock(pinCode) {
	return axios.post(`${baseUrl}/locked/unlock`, { pinCode })
}

export function lockedLock() {
	return axios.post(`${baseUrl}/locked/lock`)
}

export function lockedSignOut() {
	return axios.post(`${baseUrl}/locked/signout`)
}

export function getConfig() {
	return axios.get(`${baseUrl}/config`)
}

export function setConfig(config) {
	return axios.put(`${baseUrl}/config`, config)
}

// ---- Sign-in with the Immich account instead of an API key (settings) ----

// serverUrl: the address in the form, which the sign-in saves when it succeeds
export function getAccountFeatures(serverUrl) {
	return axios.get(`${baseUrl}/account/features`, { params: { server_url: serverUrl } })
}

export function accountLogin(serverUrl, email, password) {
	return axios.post(`${baseUrl}/account/login`, { server_url: serverUrl, email, password })
}

export function accountOAuthStart(serverUrl) {
	return axios.post(`${baseUrl}/account/oauth`, { server_url: serverUrl })
}

export function accountSignOut() {
	return axios.post(`${baseUrl}/account/signout`)
}
