/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'

const mockRemoveItem = vi.fn()
vi.mock('@nextcloud/initial-state', () => ({
	loadState: () => ({}),
}))

vi.mock('../../src/services/storage.js', () => ({
	appStorage: {
		getItem: () => null,
		setItem: () => {},
		removeItem: (...args) => mockRemoveItem(...args),
	},
}))

vi.mock('../../src/services/api.js', () => ({
	getTimeline: vi.fn(),
	getMemories: vi.fn(),
	getPartners: vi.fn(),
	getAlbums: vi.fn(),
	getAlbum: vi.fn(),
	getMe: vi.fn(),
	getPeople: vi.fn(),
	getMapMarkers: vi.fn(),
	searchSmart: vi.fn(),
	getExplore: vi.fn(),
	getRecentlyAdded: vi.fn(),
	getFolderContent: vi.fn(),
	getLockedStatus: vi.fn(),
	lockedLock: vi.fn(),
	lockedSignOut: vi.fn(),
}))

import { useImmichStore } from '../../src/store/immich.js'

describe('immich store stack invalidation (#265)', () => {
	beforeEach(() => {
		setActivePinia(createPinia())
		mockRemoveItem.mockReset()
	})

	it('notifyStacksChanged invalidates timeline, album, person, favorite, visibility, and memories caches and bumps generations', () => {
		const store = useImmichStore()
		store.timelineBuckets = [{ timeBucket: '2026-01-01T00:00:00.000Z', count: 2 }]
		store.timelineAssets = { '2026-01-01T00:00:00.000Z': [{ id: 'a1' }] }
		store.favoriteBuckets = [{ timeBucket: '2026-01-01T00:00:00.000Z', count: 1 }]
		store.favoriteAssets = { '2026-01-01T00:00:00.000Z': [{ id: 'a1' }] }
		store.visibilityBuckets.archive = [{ timeBucket: '2026-01-01T00:00:00.000Z', count: 1 }]
		store.visibilityAssets.archive = { '2026-01-01T00:00:00.000Z': [{ id: 'a2' }] }
		store.albumBuckets = [{ timeBucket: '2026-01-01T00:00:00.000Z', count: 1 }]
		store.albumBucketAssets = { '2026-01-01T00:00:00.000Z': [{ id: 'a1' }] }
		store.personBuckets = [{ timeBucket: '2026-01-01T00:00:00.000Z', count: 1 }]
		store.personBucketAssets = { '2026-01-01T00:00:00.000Z': [{ id: 'a1' }] }
		store.memoriesDay = '2026-01-01'

		const prevMoved = store.assetsMovedGeneration
		const prevStacks = store.stacksGeneration
		const prevAlbumGen = store.albumBucketsGeneration
		const prevPersonGen = store.personBucketsGeneration

		store.notifyStacksChanged()

		expect(store.timelineBuckets).toEqual([])
		expect(store.timelineAssets).toEqual({})
		expect(store.favoriteBuckets).toEqual([])
		expect(store.favoriteAssets).toEqual({})
		expect(store.visibilityBuckets.archive).toEqual([])
		expect(store.visibilityAssets.archive).toEqual({})
		expect(store.albumBuckets).toEqual([])
		expect(store.albumBucketAssets).toEqual({})
		expect(store.personBuckets).toEqual([])
		expect(store.personBucketAssets).toEqual({})
		expect(store.memoriesDay).toBeNull()
		expect(store.assetsMovedGeneration).toBe(prevMoved + 1)
		expect(store.stacksGeneration).toBe(prevStacks + 1)
		expect(store.albumBucketsGeneration).toBe(prevAlbumGen + 1)
		expect(store.personBucketsGeneration).toBe(prevPersonGen + 1)
		expect(mockRemoveItem).toHaveBeenCalledTimes(2)
	})
})
