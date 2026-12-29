/** @vitest-environment node */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

const apiMocks = vi.hoisted(() => ({
	getTimeline: vi.fn(),
	getPartners: vi.fn(),
	getAlbums: vi.fn(),
	getAlbum: vi.fn(),
	getPeople: vi.fn(),
	getMapMarkers: vi.fn(),
	searchByLocation: vi.fn(),
	searchSmart: vi.fn(),
	getExplore: vi.fn(),
	getMe: vi.fn(),
	getFolderContent: vi.fn(),
	getThumbnailUrl: (id, locked) => `/thumb/${id}${locked ? '?locked=1' : ''}`,
	isLockedAsset: asset => asset?.visibility === 'locked',
}))
const storage = vi.hoisted(() => ({ getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() }))

vi.mock('../../src/services/api.js', () => apiMocks)
vi.mock('@nextcloud/initial-state', () => ({ loadState: () => ({}) }))
vi.mock('@nextcloud/l10n', () => ({ translate: (_app, text) => text }))
vi.mock('../../src/services/storage.js', () => ({ appStorage: storage }))

import { useImmichStore } from '../../src/store/immich.js'

beforeEach(() => {
	setActivePinia(createPinia())
	for (const mock of Object.values(apiMocks)) mock.mockReset?.()
	storage.removeItem.mockReset()
})

describe('search errors', () => {
	it('keeps the loaded results when loading more fails, and can try again', async () => {
		const store = useImmichStore()
		apiMocks.searchSmart
			.mockResolvedValueOnce({ data: { items: [{ id: 'a1' }, { id: 'a2' }], nextPage: '2' } })
			.mockRejectedValueOnce(new Error('Network Error'))
			.mockResolvedValueOnce({ data: { items: [{ id: 'a3' }], nextPage: null } })

		await store.fetchSearchAssets('beach', {})
		await store.fetchMoreSearchAssets()

		expect(store.searchAssets.map(a => a.id)).toEqual(['a1', 'a2'])
		expect(store.searchMoreError).toBe('Network Error')
		expect(store.searchError).toBeNull()
		expect(store.error).toBeNull()
		expect(store.searchNextPage).toBe('2')

		await store.fetchMoreSearchAssets()

		expect(store.searchAssets.map(a => a.id)).toEqual(['a1', 'a2', 'a3'])
		expect(store.searchMoreError).toBeNull()
		expect(apiMocks.searchSmart).toHaveBeenLastCalledWith('beach', '2', { personIds: [] })
	})

	it('says which Immich version a file name or description needs next to a search by content', async () => {
		const store = useImmichStore()
		apiMocks.searchSmart.mockRejectedValueOnce({ message: 'Request failed', response: { status: 409, data: { error: 'filters_need_newer_immich' } } })

		await store.fetchSearchAssets('cake', { fileName: 'IMG' })

		expect(store.searchAssets).toEqual([])
		expect(store.searchError).toContain('on Immich 3.2 or newer')
	})

	it('does not share its error with the other views', async () => {
		const store = useImmichStore()
		store.error = 'error of another view'
		apiMocks.searchSmart.mockRejectedValueOnce({ message: 'Request failed', response: { data: { error: 'Immich is down' } } })

		await store.fetchSearchAssets('beach', {})

		expect(store.searchError).toBe('Immich is down')
		expect(store.error).toBe('error of another view')
	})
})

describe('search loading', () => {
	it('has its own loading flag and leaves the shared one to the other views', async () => {
		const store = useImmichStore()
		store.loading = true // another view is fetching
		let resolve
		apiMocks.searchSmart.mockReturnValueOnce(new Promise(r => { resolve = r }))

		const pending = store.fetchSearchAssets('beach', {})
		expect(store.searchLoading).toBe(true)
		resolve({ data: { items: [{ id: 'a1' }], nextPage: null } })
		await pending

		expect(store.searchLoading).toBe(false)
		expect(store.loading).toBe(true)
	})

	it('does not touch the shared flag for an empty search', async () => {
		const store = useImmichStore()
		store.loading = true

		await store.fetchSearchAssets('', {})

		expect(store.searchLoading).toBe(false)
		expect(store.loading).toBe(true)
		expect(apiMocks.searchSmart).not.toHaveBeenCalled()
	})
})

describe('search results', () => {
	it('mark videos for the grid and the lightbox', async () => {
		const store = useImmichStore()
		apiMocks.searchSmart
			.mockResolvedValueOnce({ data: { items: [{ id: 'p', type: 'IMAGE' }, { id: 'v', type: 'VIDEO' }], nextPage: '2' } })
			.mockResolvedValueOnce({ data: { items: [{ id: 'v2', type: 'VIDEO' }], nextPage: null } })

		await store.fetchSearchAssets('beach', {})
		await store.fetchMoreSearchAssets()

		expect(store.searchAssets.map(a => [a.id, a.isImage])).toEqual([['p', true], ['v', false], ['v2', false]])
	})
})

describe('changing the search', () => {
	it('keeps the previous results on screen until the new ones are there', async () => {
		const store = useImmichStore()
		let answer
		apiMocks.searchSmart
			.mockResolvedValueOnce({ data: { items: [{ id: 'a1' }, { id: 'a2' }], nextPage: '2' } })
			.mockReturnValueOnce(new Promise(resolve => { answer = resolve }))
		await store.fetchSearchAssets('beach', {})

		const loading = store.fetchSearchAssets('beach', { type: 'VIDEO' })

		// no empty page while the new search loads, and no "load more" for the old one
		expect(store.searchLoading).toBe(true)
		expect(store.searchAssets.map(a => a.id)).toEqual(['a1', 'a2'])
		expect(store.searchNextPage).toBeNull()

		answer({ data: { items: [{ id: 'v1' }], nextPage: null } })
		await loading
		expect(store.searchAssets.map(a => a.id)).toEqual(['v1'])
		expect(store.searchLoading).toBe(false)
	})

	it('empties the results when the new search fails or there is nothing to search', async () => {
		const store = useImmichStore()
		apiMocks.searchSmart
			.mockResolvedValueOnce({ data: { items: [{ id: 'a1' }], nextPage: null } })
			.mockRejectedValueOnce(new Error('Network Error'))
		await store.fetchSearchAssets('beach', {})

		await store.fetchSearchAssets('beach', { type: 'VIDEO' })
		expect(store.searchAssets).toEqual([])
		expect(store.searchError).toBe('Network Error')

		apiMocks.searchSmart.mockResolvedValueOnce({ data: { items: [{ id: 'a1' }], nextPage: null } })
		await store.fetchSearchAssets('beach', {})
		await store.fetchSearchAssets('', {})
		expect(store.searchAssets).toEqual([])
	})
})

describe('new search results', () => {
	afterEach(() => vi.unstubAllGlobals())

	it('show once the thumbnails of the first ones are loaded, not as a page of empty tiles', async () => {
		const images = []
		vi.stubGlobal('Image', class {
			constructor() { images.push(this) }
		})
		const store = useImmichStore()
		apiMocks.searchSmart.mockResolvedValueOnce({ data: { items: [{ id: 'v1' }, { id: 'v2', visibility: 'locked' }], nextPage: null } })

		const loading = store.fetchSearchAssets('beach', { type: 'VIDEO' })
		await vi.waitFor(() => expect(images).toHaveLength(2))

		expect(images.map(image => image.src)).toEqual(['/thumb/v1', '/thumb/v2?locked=1'])
		expect(store.searchAssets).toEqual([])
		expect(store.searchLoading).toBe(true)

		images.forEach(image => image.onload())
		await loading
		expect(store.searchAssets.map(a => a.id)).toEqual(['v1', 'v2'])
		expect(store.searchLoading).toBe(false)
	})
})
