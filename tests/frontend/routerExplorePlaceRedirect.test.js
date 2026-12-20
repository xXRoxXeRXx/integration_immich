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

describe('legacy /explore/:field/:value redirect', () => {
	it.each([
		['/explore/exifInfo.city/Berlin', { city: 'Berlin' }],
		['/explore/exifInfo.state/Bavaria', { state: 'Bavaria' }],
		['/explore/exifInfo.country/Germany', { country: 'Germany' }],
		['/explore/city/New%20York', { city: 'New York' }],
		['/explore/state/California', { state: 'California' }],
		['/explore/country/United%20States', { country: 'United States' }],
	])('%s redirects to Search with query %o', async (path, expectedQuery) => {
		await router.push(path)
		expect(router.currentRoute.value.name).toBe('search')
		expect(router.currentRoute.value.query).toEqual(expectedQuery)
	})

	it('falls back to Explore for unknown fields', async () => {
		await router.push('/explore/smartInfo.objects/cat')
		expect(router.currentRoute.value.name).toBe('explore')
	})
})
