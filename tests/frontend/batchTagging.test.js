/** @vitest-environment jsdom */
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/services/api.js', () => ({
	getTimeline: vi.fn(),
	getMemories: vi.fn(),
	getThumbnailUrl: vi.fn(() => '/thumbnail'),
	getPartners: vi.fn(),
	getAlbums: vi.fn(),
	getAlbum: vi.fn(),
	getPeople: vi.fn(),
	getMapMarkers: vi.fn(),
	searchByLocation: vi.fn(),
	getExplore: vi.fn(),
	getMe: vi.fn(),
	getFolderContent: vi.fn(),
	isLockedAsset: vi.fn(() => false),
	getTags: vi.fn(),
	upsertTags: vi.fn(),
	updateTag: vi.fn(),
	deleteTag: vi.fn(),
	tagAssets: vi.fn(),
	untagAssets: vi.fn(),
	getAssetInfo: vi.fn(),
}))

vi.mock('../../src/services/storage.js', () => ({
	appStorage: { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() },
}))

import { useImmichStore } from '../../src/store/immich.js'

const TAG_A = { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', name: 'Japan', value: 'Travel/Japan', color: '#0082c9', parentId: null }
const TAG_B = { id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', name: 'Food', value: 'Food', color: '#16a34a', parentId: null }
const ASSET_1 = '11111111-1111-1111-1111-111111111111'
const ASSET_2 = '22222222-2222-2222-2222-222222222222'

describe('immich store tag cache helpers', () => {
	beforeEach(() => {
		setActivePinia(createPinia())
	})

	it('removes untagged assets from tagAssets only when viewing that tag', () => {
		const store = useImmichStore()
		store.currentTagId = TAG_A.id
		store.tagAssets = [{ id: ASSET_1 }, { id: ASSET_2 }]

		store.removeAssetsFromTagView(TAG_B.id, [ASSET_1])
		expect(store.tagAssets.map(a => a.id)).toEqual([ASSET_1, ASSET_2])

		store.removeAssetsFromTagView(TAG_A.id, [ASSET_1])
		expect(store.tagAssets.map(a => a.id)).toEqual([ASSET_2])
	})

	it('patches hydrated asset.tags on add/remove while leaving unhydrated assets untouched', () => {
		const store = useImmichStore()
		store.lightbox.assets = [
			{ id: ASSET_1, tags: [TAG_A] },
			{ id: ASSET_2 },
		]

		store.patchAssetsTags([ASSET_1, ASSET_2], [TAG_A, TAG_B], 'add')
		expect(store.lightbox.assets[0].tags.map(t => t.id)).toEqual([TAG_A.id, TAG_B.id])
		expect(store.lightbox.assets[1].tags).toBeUndefined()

		store.patchAssetsTags([ASSET_1, ASSET_2], [TAG_A.id], 'remove')
		expect(store.lightbox.assets[0].tags.map(t => t.id)).toEqual([TAG_B.id])
		expect(store.lightbox.assets[1].tags).toBeUndefined()
	})
})
