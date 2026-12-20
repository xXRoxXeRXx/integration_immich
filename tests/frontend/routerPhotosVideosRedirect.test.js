/** @vitest-environment jsdom */
/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { describe, it, expect, vi } from 'vitest'

// The views are not needed to resolve routes
vi.mock('../../src/components/TimelineView.vue', () => ({ default: {} }))
vi.mock('../../src/components/YearsView.vue', () => ({ default: {} }))
vi.mock('../../src/components/YearMonthsView.vue', () => ({ default: {} }))
vi.mock('../../src/components/YearMonthView.vue', () => ({ default: {} }))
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
vi.mock('../../src/components/TagsView.vue', () => ({ default: {} }))
vi.mock('../../src/components/TagDetailView.vue', () => ({ default: {} }))
vi.mock('../../src/components/PartnersView.vue', () => ({ default: {} }))
vi.mock('../../src/components/LockedFolderView.vue', () => ({ default: {} }))
vi.mock('../../src/components/MemoriesView.vue', () => ({ default: {} }))
vi.mock('../../src/components/TrashView.vue', () => ({ default: {} }))
vi.mock('../../src/components/SharedLinksView.vue', () => ({ default: {} }))

const { default: router } = await import('../../src/router/index.js')

describe('former Photos and Videos pages', () => {
	it.each([
		['/photos', 'IMAGE'],
		['/videos', 'VIDEO'],
	])('%s opens the search filtered by media type %s', async (path, type) => {
		await router.push(path)
		expect(router.currentRoute.value.name).toBe('search')
		expect(router.currentRoute.value.query).toEqual({ type })
	})
})
