/** @vitest-environment jsdom */
/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { beforeEach, describe, it, expect, vi } from 'vitest'
import { createMemoryHistory } from 'vue-router'

const storageMocks = vi.hoisted(() => ({
	getItem: vi.fn(() => null),
	setItem: vi.fn(),
	removeItem: vi.fn(),
}))

vi.mock('../../src/services/storage.js', () => ({ appStorage: storageMocks }))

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

const { default: router, createAppRouter } = await import('../../src/router/index.js')

beforeEach(async () => {
	storageMocks.getItem.mockReset().mockReturnValue(null)
	storageMocks.setItem.mockReset()
	await router.push('/albums')
})

describe('Years routes and browse mode redirect', () => {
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

	it('resolves /years/:year/:month with valid 4-digit year and 2-digit month to years-month', async () => {
		await router.push('/years/2024/05')
		expect(router.currentRoute.value.name).toBe('years-month')
		expect(router.currentRoute.value.path).toBe('/years/2024/05')
		expect(router.currentRoute.value.params.year).toBe('2024')
		expect(router.currentRoute.value.params.month).toBe('05')
	})

	it.each([
		'/years/2024/00',
		'/years/2024/13',
		'/years/2024/5',
		'/years/2024/abc',
		'/years/abc/05',
		'/years/0000/05',
		'/years/20245/05',
	])('redirects invalid year/month URL %s to the years overview', async (path) => {
		await router.push(path)
		expect(router.currentRoute.value.name).toBe('years')
		expect(router.currentRoute.value.path).toBe('/years')
	})

	it('returns to the months overview on history back from a month page', async () => {
		await router.push('/years/2024')
		await router.push('/years/2024/05')
		expect(router.currentRoute.value.name).toBe('years-month')

		const navigated = new Promise(resolve => {
			const removeAfterEach = router.afterEach(() => {
				removeAfterEach()
				resolve()
			})
		})
		router.back()
		await navigated

		expect(router.currentRoute.value.name).toBe('years-months')
		expect(router.currentRoute.value.path).toBe('/years/2024')
	})

	it('redirects / to the years overview on initial app load when the stored browse mode is years', async () => {
		storageMocks.getItem.mockImplementation(key => (key === 'browse_mode' ? 'years' : null))
		const freshRouter = createAppRouter(createMemoryHistory())
		await freshRouter.push('/')
		await freshRouter.isReady()
		expect(freshRouter.currentRoute.value.name).toBe('years')
		expect(freshRouter.currentRoute.value.path).toBe('/years')
	})

	it('does not redirect / to years on initial load when a bucket query is present', async () => {
		storageMocks.getItem.mockImplementation(key => (key === 'browse_mode' ? 'years' : null))
		const freshRouter = createAppRouter(createMemoryHistory())
		await freshRouter.push('/?bucket=2024-05-01T00:00:00.000Z')
		await freshRouter.isReady()
		expect(freshRouter.currentRoute.value.name).toBe('timeline')
	})

	it('allows browser Back from /years/2024 to / without redirecting back to /years and syncs saved browse mode', async () => {
		let storedMode = 'timeline'
		storageMocks.getItem.mockImplementation(key => (key === 'browse_mode' ? storedMode : null))
		storageMocks.setItem.mockImplementation((key, value) => {
			if (key === 'browse_mode') storedMode = value
		})

		const freshRouter = createAppRouter(createMemoryHistory())
		await freshRouter.push('/')
		await freshRouter.isReady()
		expect(freshRouter.currentRoute.value.name).toBe('timeline')

		await freshRouter.push('/years/2024')
		expect(freshRouter.currentRoute.value.name).toBe('years-months')
		expect(storedMode).toBe('years')

		const navigatedBack = new Promise(resolve => {
			const removeAfterEach = freshRouter.afterEach(() => {
				removeAfterEach()
				resolve()
			})
		})
		freshRouter.back()
		await navigatedBack

		expect(freshRouter.currentRoute.value.name).toBe('timeline')
		expect(freshRouter.currentRoute.value.path).toBe('/')
		expect(storedMode).toBe('timeline')
	})

	it('updates saved browse mode to years when going Back from timeline to a Years page', async () => {
		let storedMode = 'years'
		storageMocks.getItem.mockImplementation(key => (key === 'browse_mode' ? storedMode : null))
		storageMocks.setItem.mockImplementation((key, value) => {
			if (key === 'browse_mode') storedMode = value
		})

		const freshRouter = createAppRouter(createMemoryHistory())
		await freshRouter.push('/years/2024')
		await freshRouter.isReady()
		expect(freshRouter.currentRoute.value.name).toBe('years-months')

		await freshRouter.push('/')
		expect(freshRouter.currentRoute.value.name).toBe('timeline')
		expect(storedMode).toBe('timeline')

		const navigatedBack = new Promise(resolve => {
			const removeAfterEach = freshRouter.afterEach(() => {
				removeAfterEach()
				resolve()
			})
		})
		freshRouter.back()
		await navigatedBack

		expect(freshRouter.currentRoute.value.name).toBe('years-months')
		expect(storedMode).toBe('years')
	})

	it.each([
		['timeline', 'timeline'],
		['unset', null],
	])('opens timeline at / on initial load when the stored browse mode is %s', async (_label, stored) => {
		storageMocks.getItem.mockImplementation(key => (key === 'browse_mode' ? stored : null))
		const freshRouter = createAppRouter(createMemoryHistory())
		await freshRouter.push('/')
		await freshRouter.isReady()
		expect(freshRouter.currentRoute.value.name).toBe('timeline')
		expect(freshRouter.currentRoute.value.path).toBe('/')
	})

	it('passes the bucket query parameter to TimelineView as scrollToBucket prop', async () => {
		await router.push({ name: 'timeline', query: { bucket: '2024-05-01T00:00:00.000Z' } })
		const route = router.currentRoute.value
		expect(route.name).toBe('timeline')
		const propsFn = route.matched[0].props.default
		expect(typeof propsFn).toBe('function')
		expect(propsFn(route)).toEqual({ scrollToBucket: '2024-05-01T00:00:00.000Z' })

		await router.push({ name: 'timeline' })
		expect(propsFn(router.currentRoute.value)).toEqual({ scrollToBucket: null })
	})
})
