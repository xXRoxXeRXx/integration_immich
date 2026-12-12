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

export function restoreTrash(ids = null) {
	return axios.post(`${baseUrl}/trash/restore`, ids ? { ids } : {})
}

export function createStack(assetIds) {
	return axios.post(`${baseUrl}/stacks/create`, { assetIds })
}
export function getStacks() {
	return axios.get(`${baseUrl}/stacks`)
}
export function removeStack(id) {
	return axios.post(`${baseUrl}/stacks/${id}/remove`, {})
}
export function setStackPrimary(id, primaryAssetId) {
	return axios.post(`${baseUrl}/stacks/${id}/primary`, { primaryAssetId })
}

export function getDuplicates() {
	return axios.get(`${baseUrl}/duplicates`)
}
export function resolveDuplicates(groups) {
	return axios.post(`${baseUrl}/duplicates/resolve`, { groups })
}
export function dismissDuplicate(id) {
	return axios.post(`${baseUrl}/duplicates/${id}/dismiss`, {})
}

export function getLibraries() {
	return axios.get(`${baseUrl}/libraries`)
}
export function createLibrary(data) {
	return axios.post(`${baseUrl}/libraries/create`, data)
}
export function scanLibrary(id) {
	return axios.post(`${baseUrl}/libraries/${id}/scan`, {})
}
export function deleteLibrary(id) {
	return axios.post(`${baseUrl}/libraries/${id}/remove`, {})
}

export function getJobQueues() {
	return axios.get(`${baseUrl}/jobs`)
}
export function createManualJob(name) {
	return axios.post(`${baseUrl}/jobs/create`, { name })
}
export function getManualJobNames() {
	return axios.get(`${baseUrl}/jobs/names`)
}

export function getMemories(params = {}) {
	return axios.get(`${baseUrl}/memories`, { params })
}

export function getPartners() {
	return axios.get(`${baseUrl}/partners`)
}
export function getSharedPartners() {
	return axios.get(`${baseUrl}/partners/shared-by`)
}
export function createPartner(sharedWithId) {
	return axios.post(`${baseUrl}/partners/create`, { sharedWithId })
}
export function updatePartner(id, inTimeline) {
	return axios.post(`${baseUrl}/partners/${id}/update`, { inTimeline })
}
export function removePartner(id) {
	return axios.post(`${baseUrl}/partners/${id}/remove`, {})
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

export function renamePerson(personId, name) {
	return axios.post(`${baseUrl}/people/${personId}/rename`, { name })
}

export function mergePeople(personId, ids) {
	return axios.post(`${baseUrl}/people/${personId}/merge`, { ids })
}

export function reassignFaces(fromPersonId, assetId, toPersonId) {
	return axios.post(`${baseUrl}/people/${fromPersonId}/reassign`, { assetId, toPersonId })
}

export function getPersonThumbnailUrl(personId) {
	return generateUrl(`/apps/integration_immich/api/v1/people/${personId}/thumbnail`)
}

export function createAlbumSharedLink(albumId, options = {}) {
	return axios.post(`${baseUrl}/albums/${albumId}/shared-link/create`, options)
}
export function getAlbumSharedLinks(albumId) {
	return axios.get(`${baseUrl}/albums/${albumId}/shared-links`)
}
export function addUsersToAlbum(albumId, users) {
	return axios.post(`${baseUrl}/albums/${albumId}/users/add`, { users })
}
export function removeUserFromAlbum(albumId, userId) {
	return axios.post(`${baseUrl}/albums/${albumId}/users/remove`, { userId })
}
export function getUsers() {
	return axios.get(`${baseUrl}/users`)
}

export function getMapMarkers() {
	return axios.get(`${baseUrl}/map/markers`)
}

export function searchByLocation(field, value) {
	return axios.get(`${baseUrl}/search/location`, { params: { field, value } })
}

/**
 * @param {string} query free-text description ('' = filters only)
 * @param {number|string} page
 * @param {object} filters see SEARCH_FILTER_KEYS in store/immich.js
 */
export function searchSmart(query, page = 1, filters = {}) {
	const params = { query, page }
	if (filters.personIds?.length > 0) params.personIds = filters.personIds.join(',')
	for (const key of ['takenAfter', 'takenBefore', 'albumId', 'tagId', 'folder', 'ocr', 'make', 'model', 'type', 'country', 'state', 'city']) {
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
	for (const key of ['takenAfter', 'takenBefore', 'albumId', 'tagId', 'folder', 'ocr', 'make', 'model', 'type', 'country', 'state', 'city']) {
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
 * The user's own tags.
 *
 * @return {Promise} [{ id, value }], value = full name, e.g. "People/Ruut"
 */
export function createTag(name) {
	return axios.post(`${baseUrl}/tags/create`, { name })
}
export function tagAssets(tagIds, assetIds, remove = false) {
	return axios.post(`${baseUrl}/tags/assets`, { tagIds, assetIds, remove })
}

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

export function getExplore() {
	return axios.get(`${baseUrl}/explore`)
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
