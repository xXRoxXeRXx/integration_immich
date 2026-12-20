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

describe('Years routes', () => {
	it('resolves /years to the named years route', async () => {
		await router.push('/years')
		expect(router.currentRoute.value.name).toBe('years')
		expect(router.currentRoute.value.path).toBe('/years')
	})

	it('resolves /years/:year with a valid 4-digit year to the named years-months route', async () => {
		await router.push('/years/2024')
		expect(router.currentRoute.value.name).toBe('years-months')
		expect(router.currentRoute.value.path).toBe('/years/2024')
		expect(router.currentRoute.value.params.year).toBe('2024')
	})

	it.each([
		'/years/abc',
		'/years/24',
		'/years/20245',
		'/years/0000',
		'/years/-2024',
	])('redirects invalid year URL %s to the years overview', async (path) => {
		await router.push(path)
		expect(router.currentRoute.value.name).toBe('years')
		expect(router.currentRoute.value.path).toBe('/years')
	})

	it('redirects to the years overview when navigating from a valid year to an invalid year', async () => {
		await router.push('/years/2024')
		expect(router.currentRoute.value.name).toBe('years-months')

		await router.push('/years/not-a-year')
		expect(router.currentRoute.value.name).toBe('years')
		expect(router.currentRoute.value.path).toBe('/years')
	})

	it('returns to the years overview on history back from a months overview', async () => {
		await router.push('/years')
		await router.push('/years/2024')
		expect(router.currentRoute.value.name).toBe('years-months')

		const navigated = new Promise(resolve => {
			const removeAfterEach = router.afterEach(() => {
				removeAfterEach()
				resolve()
			})
		})
		router.back()
		await navigated

		expect(router.currentRoute.value.name).toBe('years')
		expect(router.currentRoute.value.path).toBe('/years')
	})
})
