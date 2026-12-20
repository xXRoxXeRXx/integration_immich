/** @vitest-environment jsdom */
/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { RouterLinkStub, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const apiMocks = vi.hoisted(() => ({
	getTimeline: vi.fn(),
	getMemories: vi.fn(),
	getThumbnailUrl: vi.fn(id => `/thumb/${id}`),
}))
const routerPush = vi.hoisted(() => vi.fn())
const routerReplace = vi.hoisted(() => vi.fn())
const storageMocks = vi.hoisted(() => ({
	getItem: vi.fn(() => null),
	setItem: vi.fn(),
	removeItem: vi.fn(),
}))

vi.mock('../../src/services/api.js', () => apiMocks)
vi.mock('vue-router', () => ({
	useRouter: () => ({ push: routerPush, replace: routerReplace }),
}))
vi.mock('@nextcloud/initial-state', () => ({ loadState: () => ({}) }))
vi.mock('@nextcloud/l10n', () => {
	const fill = (text, vars = {}) => text.replace(/\{(\w+)\}/g, (_, key) => vars[key])
	return {
		translate: (_app, text, vars) => fill(text, vars),
		translatePlural: (_app, one, many, count, vars) => fill(count === 1 ? one : many, vars),
	}
})
vi.mock('../../src/services/storage.js', () => ({ appStorage: storageMocks }))
vi.mock('@nextcloud/vue', () => ({
	NcEmptyContent: {
		props: ['name', 'description'],
		template: '<div class="empty">{{ name }}|{{ description }}</div>',
	},
	NcLoadingIcon: { template: '<i class="loading" />' },
}))

import YearsView from '../../src/components/YearsView.vue'
import TimelineView from '../../src/components/TimelineView.vue'
import { useImmichStore } from '../../src/store/immich.js'

const MemoriesStripStub = {
	name: 'MemoriesStrip',
	template: '<div class="memories-strip-stub" />',
}

let store
const originalIntersectionObserver = globalThis.IntersectionObserver
const originalResizeObserver = globalThis.ResizeObserver

function installMockResizeObserver() {
	const instances = []
	class MockResizeObserver {
		constructor(callback) {
			this.callback = callback
			this.observe = vi.fn()
			this.disconnect = vi.fn()
			instances.push(this)
		}

		resize(target, width, height) {
			this.callback([{ target, contentRect: { width, height } }])
		}
	}
	globalThis.ResizeObserver = MockResizeObserver
	return instances
}

function installMockIntersectionObserver() {
	const instances = []
	class MockIntersectionObserver {
		constructor(callback) {
			this.callback = callback
			this.observed = new Set()
			this.observe = vi.fn(el => this.observed.add(el))
			this.unobserve = vi.fn(el => this.observed.delete(el))
			this.disconnect = vi.fn(() => this.observed.clear())
			instances.push(this)
		}

		trigger(entries) {
			this.callback(entries, this)
		}
	}
	globalThis.IntersectionObserver = MockIntersectionObserver
	return instances
}

afterEach(() => {
	globalThis.IntersectionObserver = originalIntersectionObserver
	globalThis.ResizeObserver = originalResizeObserver
})

function mountYearsView() {
	return mount(YearsView, {
		global: {
			stubs: {
				MemoriesStrip: MemoriesStripStub,
				RouterLink: RouterLinkStub,
			},
		},
	})
}

beforeEach(() => {
	storageMocks.getItem.mockReset().mockReturnValue(null)
	storageMocks.setItem.mockReset()
	storageMocks.removeItem.mockReset()
	apiMocks.getTimeline.mockReset()
	apiMocks.getMemories.mockReset().mockResolvedValue({ data: [] })
	apiMocks.getThumbnailUrl.mockClear()
	routerPush.mockReset()
	routerReplace.mockReset()
	setActivePinia(createPinia())
	store = useImmichStore()
})

describe('YearsView', () => {
	it('renders one tile per non-empty year sorted newest first with photo counts and memories strip', async () => {
		apiMocks.getTimeline.mockResolvedValueOnce({
			data: [
				{ timeBucket: '2024-03-01T00:00:00.000Z', count: 1 },
				{ timeBucket: '2025-05-01T00:00:00.000Z', count: 0 },
				{ timeBucket: '2026-12-01T00:00:00.000Z', count: 10 },
				{ timeBucket: '2026-01-01T00:00:00.000Z', count: 5 },
			],
		})

		const wrapper = mountYearsView()
		await flushPromises()

		expect(apiMocks.getTimeline).toHaveBeenCalledTimes(1)
		const tiles = wrapper.findAll('.years-view__tile')
		expect(tiles).toHaveLength(2)
		expect(tiles[0].text()).toContain('2026')
		expect(tiles[0].text()).toContain('15 photos')
		expect(tiles[1].text()).toContain('2024')
		expect(tiles[1].text()).toContain('1 photo')
		expect(wrapper.text()).not.toContain('2025')
		expect(wrapper.find('.memories-strip-stub').exists()).toBe(true)
		expect(wrapper.find('button[aria-label="Square grid"]').exists()).toBe(false)
		expect(wrapper.find('button[aria-label="Masonry grid"]').exists()).toBe(false)
	})

	it('reuses cached monthly buckets from the store without making a new Immich request', async () => {
		store.timelineBuckets = [
			{ timeBucket: '2026-06-01T00:00:00.000Z', count: 4 },
			{ timeBucket: '2023-09-01T00:00:00.000Z', count: 9 },
		]

		const wrapper = mountYearsView()
		await flushPromises()

		expect(apiMocks.getTimeline).not.toHaveBeenCalled()
		const tiles = wrapper.findAll('.years-view__tile')
		expect(tiles).toHaveLength(2)
		expect(tiles[0].text()).toContain('2026')
		expect(tiles[0].text()).toContain('4 photos')
		expect(tiles[1].text()).toContain('2023')
		expect(tiles[1].text()).toContain('9 photos')
	})

	it('shows a loading indicator while buckets are being fetched', async () => {
		let resolveRequest
		apiMocks.getTimeline.mockImplementationOnce(() => new Promise(resolve => {
			resolveRequest = resolve
		}))

		const wrapper = mountYearsView()
		await flushPromises()

		expect(wrapper.find('.loading').exists()).toBe(true)

		resolveRequest({ data: [{ timeBucket: '2026-01-01T00:00:00.000Z', count: 3 }] })
		await flushPromises()

		expect(wrapper.find('.loading').exists()).toBe(false)
		expect(wrapper.findAll('.years-view__tile')).toHaveLength(1)
	})

	it('shows an empty state when the library has no photos', async () => {
		apiMocks.getTimeline.mockResolvedValueOnce({ data: [] })

		const wrapper = mountYearsView()
		await flushPromises()

		expect(wrapper.find('.empty').text()).toContain('No photos')
		expect(wrapper.findAll('.years-view__tile')).toHaveLength(0)
	})

	it('shows an error state when loading buckets fails', async () => {
		apiMocks.getTimeline.mockRejectedValueOnce({
			response: { data: { error: 'Immich unavailable' } },
		})

		const wrapper = mountYearsView()
		await flushPromises()

		expect(wrapper.find('.empty').text()).toContain('Error')
		expect(wrapper.find('.empty').text()).toContain('Immich unavailable')
	})

	it('shows the Timeline / Years mode toggle with Years active and navigates to timeline on click', async () => {
		store.timelineBuckets = [{ timeBucket: '2026-01-01T00:00:00.000Z', count: 2 }]

		const wrapper = mountYearsView()
		await flushPromises()

		const timelineBtn = wrapper.find('button[aria-label="Timeline"]')
		const yearsBtn = wrapper.find('button[aria-label="Years"]')

		expect(timelineBtn.exists()).toBe(true)
		expect(yearsBtn.exists()).toBe(true)
		expect(timelineBtn.attributes('title')).toBe('Timeline')
		expect(yearsBtn.attributes('title')).toBe('Years')
		expect(timelineBtn.attributes('aria-pressed')).toBe('false')
		expect(yearsBtn.attributes('aria-pressed')).toBe('true')

		await timelineBtn.trigger('click')
		expect(store.browseMode).toBe('timeline')
		expect(storageMocks.setItem).toHaveBeenCalledWith('browse_mode', 'timeline')
		expect(routerPush).toHaveBeenCalledWith({ name: 'timeline' })
		expect(storageMocks.setItem.mock.invocationCallOrder[0])
			.toBeLessThan(routerPush.mock.invocationCallOrder[0])
	})

	it('reuses already cached bucket assets to show the newest asset of the newest month as cover without a new request', async () => {
		store.timelineBuckets = [
			{ timeBucket: '2026-12-01T00:00:00.000Z', count: 2 },
			{ timeBucket: '2026-03-01T00:00:00.000Z', count: 3 },
			{ timeBucket: '2024-05-01T00:00:00.000Z', count: 1 },
		]
		store.timelineAssets = {
			'2026-12-01T00:00:00.000Z': [
				{ id: 'asset-2026-newest' },
				{ id: 'asset-2026-older' },
			],
			'2026-03-01T00:00:00.000Z': [
				{ id: 'asset-2026-march' },
			],
		}

		const wrapper = mountYearsView()
		await flushPromises()

		expect(apiMocks.getTimeline).not.toHaveBeenCalled()
		const tiles = wrapper.findAll('.years-view__tile')
		expect(tiles).toHaveLength(2)

		const cover2026 = tiles[0].find('img')
		expect(cover2026.exists()).toBe(true)
		expect(cover2026.attributes('src')).toBe('/thumb/asset-2026-newest')

		expect(tiles[1].find('img').exists()).toBe(false)
		expect(tiles[1].find('.cover-tile__placeholder').exists()).toBe(true)
	})

	it('lazily loads a year cover only when its tile intersects and disconnects the observer on unmount', async () => {
		const observers = installMockIntersectionObserver()
		store.timelineBuckets = [
			{ timeBucket: '2026-12-01T00:00:00.000Z', count: 2 },
			{ timeBucket: '2026-03-01T00:00:00.000Z', count: 3 },
			{ timeBucket: '2024-05-01T00:00:00.000Z', count: 1 },
		]
		apiMocks.getTimeline.mockResolvedValueOnce({
			data: [
				{ id: 'asset-2026-dec-newest' },
				{ id: 'asset-2026-dec-older' },
			],
		})

		const wrapper = mountYearsView()
		await flushPromises()

		expect(observers).toHaveLength(1)
		expect(apiMocks.getTimeline).not.toHaveBeenCalled()

		const tiles = wrapper.findAll('.years-view__tile')
		expect(tiles[0].find('.cover-tile__placeholder').exists()).toBe(true)
		expect(tiles[1].find('.cover-tile__placeholder').exists()).toBe(true)

		observers[0].trigger([
			{ target: tiles[0].element, isIntersecting: true },
		])
		await flushPromises()

		expect(apiMocks.getTimeline).toHaveBeenCalledTimes(1)
		expect(apiMocks.getTimeline).toHaveBeenCalledWith(
			{ timeBucket: '2026-12-01T00:00:00.000Z', withPartners: true },
			expect.any(AbortSignal),
		)
		expect(tiles[0].find('img').attributes('src')).toBe('/thumb/asset-2026-dec-newest')
		expect(tiles[1].find('img').exists()).toBe(false)
		expect(tiles[1].find('.cover-tile__placeholder').exists()).toBe(true)
		// Cover-only fetches must not accumulate full asset lists in store.timelineAssets
		expect(store.timelineAssets['2026-12-01T00:00:00.000Z']).toBeUndefined()

		wrapper.unmount()
		expect(observers[0].disconnect).toHaveBeenCalledTimes(1)
	})

	it('loads the new cover immediately when a visible year tile switches to a different newest month', async () => {
		const observers = installMockIntersectionObserver()
		store.timelineBuckets = [
			{ timeBucket: '2024-12-01T00:00:00.000Z', count: 1 },
			{ timeBucket: '2024-11-01T00:00:00.000Z', count: 2 },
		]
		apiMocks.getTimeline
			.mockResolvedValueOnce({ data: [{ id: 'asset-2024-dec' }] })
			.mockResolvedValueOnce({ data: [{ id: 'asset-2024-nov' }] })

		const wrapper = mountYearsView()
		await flushPromises()

		const tileEl = wrapper.find('.years-view__tile').element
		observers[0].trigger([{ target: tileEl, isIntersecting: true }])
		await flushPromises()

		expect(wrapper.find('.years-view__tile img').attributes('src')).toBe('/thumb/asset-2024-dec')

		// Removing 2024-12 makes the existing 2024 tile element point to 2024-11 without a new intersection entry
		store.timelineBuckets = [
			{ timeBucket: '2024-11-01T00:00:00.000Z', count: 2 },
		]
		await flushPromises()

		expect(apiMocks.getTimeline).toHaveBeenCalledTimes(2)
		expect(apiMocks.getTimeline).toHaveBeenLastCalledWith(
			{ timeBucket: '2024-11-01T00:00:00.000Z', withPartners: true },
			expect.any(AbortSignal),
		)
		expect(wrapper.find('.years-view__tile img').attributes('src')).toBe('/thumb/asset-2024-nov')
		expect(observers[0].unobserve).not.toHaveBeenCalledWith(tileEl)
	})

	it('does not fetch a bucket when an intersecting tile already has cached assets', async () => {
		const observers = installMockIntersectionObserver()
		store.timelineBuckets = [
			{ timeBucket: '2026-12-01T00:00:00.000Z', count: 2 },
		]
		store.timelineAssets = {
			'2026-12-01T00:00:00.000Z': [{ id: 'cached-asset-1' }],
		}

		const wrapper = mountYearsView()
		await flushPromises()

		const tile = wrapper.find('.years-view__tile')
		observers[0].trigger([{ target: tile.element, isIntersecting: true }])
		await flushPromises()

		expect(apiMocks.getTimeline).not.toHaveBeenCalled()
		expect(tile.find('img').attributes('src')).toBe('/thumb/cached-asset-1')
	})

	it('keeps a placeholder on cover bucket failure or image error without breaking the view', async () => {
		const observers = installMockIntersectionObserver()
		store.timelineBuckets = [
			{ timeBucket: '2026-12-01T00:00:00.000Z', count: 2 },
			{ timeBucket: '2024-05-01T00:00:00.000Z', count: 1 },
		]
		apiMocks.getTimeline
			.mockRejectedValueOnce(new Error('Network error'))
			.mockResolvedValueOnce({ data: [{ id: 'asset-2024-cover' }] })

		const wrapper = mountYearsView()
		await flushPromises()

		const tiles = wrapper.findAll('.years-view__tile')
		observers[0].trigger([
			{ target: tiles[0].element, isIntersecting: true },
			{ target: tiles[1].element, isIntersecting: true },
		])
		await flushPromises()

		expect(wrapper.find('.empty').exists()).toBe(false)
		expect(wrapper.findAll('.years-view__tile')).toHaveLength(2)
		expect(tiles[0].find('img').exists()).toBe(false)
		expect(tiles[0].find('.cover-tile__placeholder').exists()).toBe(true)
		expect(tiles[1].find('img').attributes('src')).toBe('/thumb/asset-2024-cover')

		await tiles[1].find('img').trigger('error')
		expect(tiles[1].find('img').exists()).toBe(false)
		expect(tiles[1].find('.cover-tile__placeholder').exists()).toBe(true)
	})
})

describe('browseMode persistence in store', () => {
	it('defaults to timeline, restores persisted years mode, and persists changes', () => {
		expect(store.browseMode).toBe('timeline')

		store.setBrowseMode('years')
		expect(store.browseMode).toBe('years')
		expect(storageMocks.setItem).toHaveBeenCalledWith('browse_mode', 'years')

		storageMocks.getItem.mockImplementation(key => (key === 'browse_mode' ? 'years' : null))
		setActivePinia(createPinia())
		const reloadedStore = useImmichStore()
		expect(reloadedStore.browseMode).toBe('years')

		storageMocks.getItem.mockImplementation(key => (key === 'browse_mode' ? 'invalid' : null))
		setActivePinia(createPinia())
		const fallbackStore = useImmichStore()
		expect(fallbackStore.browseMode).toBe('timeline')
	})

	it('links each year tile to its months overview route', async () => {
		store.timelineBuckets = [
			{ timeBucket: '2026-06-01T00:00:00.000Z', count: 4 },
			{ timeBucket: '2024-03-01T00:00:00.000Z', count: 2 },
		]

		const wrapper = mountYearsView()
		await flushPromises()

		const links = wrapper.findAllComponents(RouterLinkStub)
		expect(links).toHaveLength(2)
		expect(links[0].props('to')).toEqual({ name: 'years-months', params: { year: '2026' } })
		expect(links[1].props('to')).toEqual({ name: 'years-months', params: { year: '2024' } })
	})
})

describe('TimelineView browse mode toggle', () => {
	function mountTimeline(props = {}) {
		return mount(TimelineView, {
			props,
			global: {
				stubs: {
					MemoriesStrip: MemoriesStripStub,
					PhotoGrid: { template: '<div class="photo-grid-stub" />' },
				},
			},
		})
	}

	it('shows the Timeline / Years mode toggle next to the layout toggle on All media and navigates to the top bucket year', async () => {
		apiMocks.getTimeline.mockResolvedValue({
			data: [{ timeBucket: '2026-06-01T00:00:00.000Z', count: 3 }],
		})

		const wrapper = mountTimeline()
		await flushPromises()

		const timelineBtn = wrapper.find('button[aria-label="Timeline"]')
		const yearsBtn = wrapper.find('button[aria-label="Years"]')
		const gridBtn = wrapper.find('button[aria-label="Square grid"]')

		expect(timelineBtn.exists()).toBe(true)
		expect(yearsBtn.exists()).toBe(true)
		expect(gridBtn.exists()).toBe(true)
		expect(timelineBtn.attributes('aria-pressed')).toBe('true')
		expect(yearsBtn.attributes('aria-pressed')).toBe('false')

		await yearsBtn.trigger('click')
		expect(store.browseMode).toBe('years')
		expect(storageMocks.setItem).toHaveBeenCalledWith('browse_mode', 'years')
		expect(routerPush).toHaveBeenCalledWith({ name: 'years-months', params: { year: '2026' } })
	})

	it('navigates to the months overview of the year currently scrolled to the top of the timeline', async () => {
		const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => {
			cb(0)
			return 1
		})
		try {
			apiMocks.getTimeline.mockResolvedValue({
				data: [
					{ timeBucket: '2026-06-01T00:00:00.000Z', count: 20 },
					{ timeBucket: '2024-01-01T00:00:00.000Z', count: 10 },
				],
			})

			const wrapper = mountTimeline()
			await flushPromises()

			const scrollContainer = wrapper.find('.timeline-view__scroll')
			scrollContainer.element.scrollTop = 10000
			await scrollContainer.trigger('scroll')
			await flushPromises()

			expect(wrapper.find('.timeline-view__sticky-label').text()).toContain('2024')

			await wrapper.find('button[aria-label="Years"]').trigger('click')
			expect(store.browseMode).toBe('years')
			expect(storageMocks.setItem).toHaveBeenCalledWith('browse_mode', 'years')
			expect(routerPush).toHaveBeenCalledWith({ name: 'years-months', params: { year: '2024' } })
		} finally {
			rafSpy.mockRestore()
		}
	})

	it('falls back to the years overview when switching to Years on an empty timeline', async () => {
		apiMocks.getTimeline.mockResolvedValue({ data: [] })

		const wrapper = mountTimeline()
		await flushPromises()

		const yearsBtn = wrapper.find('button[aria-label="Years"]')
		expect(yearsBtn.exists()).toBe(true)

		await yearsBtn.trigger('click')
		expect(store.browseMode).toBe('years')
		expect(storageMocks.setItem).toHaveBeenCalledWith('browse_mode', 'years')
		expect(routerPush).toHaveBeenCalledWith({ name: 'years' })
	})

	it('falls back to the years overview when switching to Years while buckets are still loading', async () => {
		apiMocks.getTimeline.mockImplementation(() => new Promise(() => {}))

		const wrapper = mountTimeline()
		await flushPromises()

		const yearsBtn = wrapper.find('button[aria-label="Years"]')
		expect(yearsBtn.exists()).toBe(true)

		await yearsBtn.trigger('click')
		expect(store.browseMode).toBe('years')
		expect(storageMocks.setItem).toHaveBeenCalledWith('browse_mode', 'years')
		expect(routerPush).toHaveBeenCalledWith({ name: 'years' })
	})

	it.each([
		['Favorites', { isFavorite: true }],
		['Archive', { visibility: 'archive' }],
		['Partner timeline', { userId: 'partner-1' }],
		['Trash', { visibility: 'trash' }],
	])('hides the browse mode toggle on %s', async (_label, props) => {
		apiMocks.getTimeline.mockResolvedValue({
			data: [{ timeBucket: '2026-06-01T00:00:00.000Z', count: 3 }],
		})

		const wrapper = mountTimeline(props)
		await flushPromises()

		expect(wrapper.find('button[aria-label="Timeline"]').exists()).toBe(false)
		expect(wrapper.find('button[aria-label="Years"]').exists()).toBe(false)
		expect(wrapper.find('button[aria-label="Square grid"]').exists()).toBe(true)
	})

	it('scrolls to a target bucket whose assets are not loaded yet, loads it, and clears the query once', async () => {
		const resizeObservers = installMockResizeObserver()
		const buckets = [
			{ timeBucket: '2026-06-01T00:00:00.000Z', count: 24 },
			{ timeBucket: '2025-12-01T00:00:00.000Z', count: 24 },
			{ timeBucket: '2024-05-01T00:00:00.000Z', count: 6 },
			{ timeBucket: '2023-01-01T00:00:00.000Z', count: 12 },
		]
		apiMocks.getTimeline.mockImplementation(params => {
			if (!params?.timeBucket) return Promise.resolve({ data: buckets })
			return Promise.resolve({
				data: [{ id: `asset-${params.timeBucket}`, type: 'IMAGE' }],
			})
		})

		const wrapper = mountTimeline({ scrollToBucket: '2024-05-01T00:00:00.000Z' })
		await flushPromises()

		const scrollEl = wrapper.find('.timeline-view__scroll').element
		resizeObservers[0].resize(scrollEl, 900, 600)
		await flushPromises()

		expect(scrollEl.scrollTop).toBeGreaterThan(0)
		expect(wrapper.find('.timeline-view__sticky-label').text()).toContain('2024')
		expect(apiMocks.getTimeline).toHaveBeenCalledWith(
			{ timeBucket: '2024-05-01T00:00:00.000Z', withPartners: true },
			expect.anything(),
		)
		expect(routerReplace).toHaveBeenCalledTimes(1)
		expect(routerReplace).toHaveBeenCalledWith({ name: 'timeline' })

		// Clearing the prop (simulating router.replace completing) and scrolling back to top does not re-jump
		await wrapper.setProps({ scrollToBucket: null })
		scrollEl.scrollTop = 0
		resizeObservers[0].resize(scrollEl, 920, 600)
		await flushPromises()
		expect(scrollEl.scrollTop).toBe(0)
		expect(routerReplace).toHaveBeenCalledTimes(1)
	})

	it('clears an unknown scroll target once buckets finish loading without scrolling', async () => {
		const resizeObservers = installMockResizeObserver()
		let resolveBuckets
		apiMocks.getTimeline.mockImplementationOnce(() => new Promise(resolve => {
			resolveBuckets = resolve
		}))

		const wrapper = mountTimeline({ scrollToBucket: '1999-01-01T00:00:00.000Z' })
		await flushPromises()
		expect(routerReplace).not.toHaveBeenCalled()

		resolveBuckets({
			data: [{ timeBucket: '2026-06-01T00:00:00.000Z', count: 5 }],
		})
		await flushPromises()

		const scrollEl = wrapper.find('.timeline-view__scroll').element
		resizeObservers[0]?.resize(scrollEl, 900, 600)
		await flushPromises()

		expect(scrollEl.scrollTop).toBe(0)
		expect(routerReplace).toHaveBeenCalledTimes(1)
		expect(routerReplace).toHaveBeenCalledWith({ name: 'timeline' })
	})

	it('re-aligns scroll position when MemoriesStrip renders after the initial scroll', async () => {
		const resizeObservers = installMockResizeObserver()
		const buckets = [
			{ timeBucket: '2026-06-01T00:00:00.000Z', count: 24 },
			{ timeBucket: '2025-12-01T00:00:00.000Z', count: 24 },
			{ timeBucket: '2024-05-01T00:00:00.000Z', count: 6 },
		]
		apiMocks.getTimeline.mockImplementation(params => {
			if (!params?.timeBucket) return Promise.resolve({ data: buckets })
			return Promise.resolve({ data: [{ id: `asset-${params.timeBucket}`, type: 'IMAGE' }] })
		})

		const wrapper = mountTimeline({ scrollToBucket: '2024-05-01T00:00:00.000Z' })
		await flushPromises()

		const scrollEl = wrapper.find('.timeline-view__scroll').element
		const memoriesEl = wrapper.find('.memories-strip-stub').element.parentElement
		resizeObservers[0].resize(scrollEl, 900, 600)
		await flushPromises()

		const initialScrollTop = scrollEl.scrollTop
		expect(initialScrollTop).toBeGreaterThan(0)
		expect(routerReplace).toHaveBeenCalledTimes(1)

		// Simulate MemoriesStrip loading later and growing to 150px
		Object.defineProperty(memoriesEl, 'offsetHeight', { configurable: true, value: 150 })
		resizeObservers[0].resize(memoriesEl, 900, 150)
		await flushPromises()

		expect(scrollEl.scrollTop).toBe(initialScrollTop + 150)
		expect(wrapper.find('.timeline-view__sticky-label').text()).toContain('2024')
		// Query is still cleared only once
		expect(routerReplace).toHaveBeenCalledTimes(1)
	})

	it('re-aligns scroll position in masonry layout when buckets above change height after loading', async () => {
		const resizeObservers = installMockResizeObserver()
		store.gridLayout = 'masonry'
		const buckets = [
			{ timeBucket: '2026-06-01T00:00:00.000Z', count: 6 },
			{ timeBucket: '2024-05-01T00:00:00.000Z', count: 6 },
		]
		apiMocks.getTimeline.mockImplementation(params => {
			if (!params?.timeBucket) return Promise.resolve({ data: buckets })
			return Promise.resolve({ data: [{ id: `asset-${params.timeBucket}`, type: 'IMAGE' }] })
		})

		const wrapper = mountTimeline({ scrollToBucket: '2024-05-01T00:00:00.000Z' })
		await flushPromises()

		const scrollEl = wrapper.find('.timeline-view__scroll').element
		resizeObservers[0].resize(scrollEl, 900, 600)
		await flushPromises()

		const initialScrollTop = scrollEl.scrollTop
		expect(initialScrollTop).toBeGreaterThan(0)

		// Newer bucket above loads tall portrait photos, changing its masonry height
		store.timelineAssets['2026-06-01T00:00:00.000Z'] = Array.from({ length: 6 }, (_, i) => ({
			id: `tall-${i}`,
			type: 'IMAGE',
			exifInfo: { exifImageWidth: 600, exifImageHeight: 1800 },
		}))
		await flushPromises()

		expect(scrollEl.scrollTop).not.toBe(initialScrollTop)
		expect(wrapper.find('.timeline-view__sticky-label').text()).toContain('2024')
	})

	it('waits for runway height to commit before scrolling in masonry mode so the browser does not clamp scrollTop', async () => {
		store.gridLayout = 'masonry'
		const buckets = []
		for (let y = 2026; y >= 2020; y--) {
			for (let m = 12; m >= 1; m--) {
				buckets.push({
					timeBucket: `${y}-${String(m).padStart(2, '0')}-01T00:00:00.000Z`,
					count: 24,
				})
			}
		}
		store.timelineBuckets = buckets
		apiMocks.getTimeline.mockImplementation(params => {
			if (!params?.timeBucket) return Promise.resolve({ data: buckets })
			return Promise.resolve({
				data: [{ id: `asset-${params.timeBucket}`, type: 'IMAGE' }],
			})
		})

		const origClientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
		const origClientHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight')
		const origScrollTop = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop')
		const scrollTopMap = new WeakMap()

		Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
			configurable: true,
			get() { return this.classList?.contains('timeline-view__scroll') ? 1200 : 0 },
		})
		Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
			configurable: true,
			get() { return this.classList?.contains('timeline-view__scroll') ? 800 : 0 },
		})
		Object.defineProperty(Element.prototype, 'scrollTop', {
			configurable: true,
			get() { return scrollTopMap.get(this) ?? 0 },
			set(val) {
				if (this.classList?.contains('timeline-view__scroll')) {
					const runway = this.querySelector('.timeline-view__runway')
					const runwayHeight = parseFloat(runway?.style?.height || '0') || 0
					const maxScroll = Math.max(0, runwayHeight - 800)
					scrollTopMap.set(this, Math.max(0, Math.min(val, maxScroll)))
				} else {
					scrollTopMap.set(this, val)
				}
			},
		})

		try {
			const wrapper = mountTimeline({ scrollToBucket: '2020-05-01T00:00:00.000Z' })
			await flushPromises()

			const scrollEl = wrapper.find('.timeline-view__scroll').element
			scrollEl.dispatchEvent(new Event('scroll'))
			await new Promise(r => setTimeout(r, 30))
			await flushPromises()

			expect(wrapper.find('.timeline-view__sticky-label').text()).toContain('2020')
		} finally {
			if (origClientWidth) Object.defineProperty(HTMLElement.prototype, 'clientWidth', origClientWidth)
			if (origClientHeight) Object.defineProperty(HTMLElement.prototype, 'clientHeight', origClientHeight)
			if (origScrollTop) Object.defineProperty(Element.prototype, 'scrollTop', origScrollTop)
		}
	})
})
