/** @vitest-environment jsdom */
/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { beforeEach, describe, it, expect, vi } from 'vitest'

const storageMocks = vi.hoisted(() => ({
	getItem: vi.fn(() => null),
	setItem: vi.fn(),
	removeItem: vi.fn(),
}))

vi.mock('../../src/services/storage.js', () => ({ appStorage: storageMocks }))

// The views are not needed to resolve routes
vi.mock('../../src/components/TimelineView.vue', () => ({ default: {} }))
vi.mock('../../src/components/YearsView.vue', () => ({ default: {} }))
vi.mock('../../src/components/AlbumsView.vue', () => ({ default: {} }))
vi.mock('../../src/components/AlbumDetailView.vue', () => ({ default: {} }))
vi.mock('../../src/components/PeopleView.vue', () => ({ default: {} }))
vi.mock('../../src/components/PersonDetailView.vue', () => ({ default: {} }))
vi.mock('../../src/components/MapView.vue', () => ({ default: {} }))
vi.mock('../../src/components/ExploreView.vue', () => ({ default: {} }))
vi.mock('../../src/components/PlacesView.vue', () => ({ default: {} }))
vi.mock('../../src/components/RecentlyAddedView.vue', () => ({ default: {} }))
vi.mock('../../src/components/SearchView.vue', () => ({ default: {} }))
vi.mock('../../src/components/FoldersView.vue', () => ({ default: {} }))
vi.mock('../../src/components/PartnersView.vue', () => ({ default: {} }))
vi.mock('../../src/components/LockedFolderView.vue', () => ({ default: {} }))
vi.mock('../../src/components/MemoriesView.vue', () => ({ default: {} }))
vi.mock('../../src/components/TrashView.vue', () => ({ default: {} }))
vi.mock('../../src/components/SharedLinksView.vue', () => ({ default: {} }))

const { default: router } = await import('../../src/router/index.js')

beforeEach(async () => {
	storageMocks.getItem.mockReset().mockReturnValue(null)
	await router.push('/albums')
})

describe('Years overview route and browse mode redirect', () => {
	it('resolves /years to the named years route', async () => {
		await router.push('/years')
		expect(router.currentRoute.value.name).toBe('years')
		expect(router.currentRoute.value.path).toBe('/years')
	})

	it('redirects / to the years overview when the stored browse mode is years', async () => {
		storageMocks.getItem.mockImplementation(key => (key === 'browse_mode' ? 'years' : null))
		await router.push('/')
		expect(router.currentRoute.value.name).toBe('years')
		expect(router.currentRoute.value.path).toBe('/years')
	})

	it.each([
		['timeline', 'timeline'],
		['unset', null],
	])('opens timeline at / when the stored browse mode is %s', async (_label, stored) => {
		storageMocks.getItem.mockImplementation(key => (key === 'browse_mode' ? stored : null))
		await router.push('/')
		expect(router.currentRoute.value.name).toBe('timeline')
		expect(router.currentRoute.value.path).toBe('/')
	})
})
