/** @vitest-environment node */
import { beforeEach, describe, expect, it, vi } from 'vitest'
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
}))
const storage = vi.hoisted(() => ({ getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() }))

vi.mock('../../src/services/api.js', () => apiMocks)
vi.mock('@nextcloud/initial-state', () => ({ loadState: () => ({}) }))
vi.mock('@nextcloud/l10n', () => ({ translate: (_app, text) => text }))
vi.mock('../../src/services/storage.js', () => ({ appStorage: storage }))

import { useImmichStore } from '../../src/store/immich.js'

beforeEach(() => {
	setActivePinia(createPinia())
	for (const mock of Object.values(apiMocks)) mock.mockReset()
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

	it('does not share its error with the other views', async () => {
		const store = useImmichStore()
		store.error = 'error of another view'
		apiMocks.searchSmart.mockRejectedValueOnce({ message: 'Request failed', response: { data: { error: 'Immich is down' } } })

		await store.fetchSearchAssets('beach', {})

		expect(store.searchError).toBe('Immich is down')
		expect(store.error).toBe('error of another view')
	})
})
