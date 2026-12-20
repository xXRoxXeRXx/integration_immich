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
	getThumbnailUrl: vi.fn(id => `/thumb/${id}`),
}))
const routerPush = vi.hoisted(() => vi.fn())
const localeMock = vi.hoisted(() => vi.fn(() => 'en-US'))
const storageMocks = vi.hoisted(() => ({
	getItem: vi.fn(() => null),
	setItem: vi.fn(),
	removeItem: vi.fn(),
}))

vi.mock('../../src/services/api.js', () => apiMocks)
vi.mock('vue-router', () => ({
	useRouter: () => ({ push: routerPush }),
}))
vi.mock('@nextcloud/initial-state', () => ({ loadState: () => ({}) }))
vi.mock('@nextcloud/l10n', () => {
	const fill = (text, vars = {}) => text.replace(/\{(\w+)\}/g, (_, key) => vars[key])
	return {
		getCanonicalLocale: () => localeMock(),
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

import YearMonthsView from '../../src/components/YearMonthsView.vue'
import { useImmichStore } from '../../src/store/immich.js'

let store
const originalIntersectionObserver = globalThis.IntersectionObserver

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
})

function mountYearMonthsView(year = 2024) {
	return mount(YearMonthsView, {
		props: { year },
		global: {
			stubs: {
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
	apiMocks.getThumbnailUrl.mockClear()
	routerPush.mockReset()
	localeMock.mockReset().mockReturnValue('en-US')
	setActivePinia(createPinia())
	store = useImmichStore()
})

describe('YearMonthsView', () => {
	it('renders one tile per non-empty month of the year sorted newest first with localized names and counts, hiding the layout toggle', async () => {
		apiMocks.getTimeline.mockResolvedValueOnce({
			data: [
				{ timeBucket: '2025-02-01T00:00:00.000Z', count: 9 },
				{ timeBucket: '2024-01-01T00:00:00.000Z', count: 1 },
				{ timeBucket: '2024-06-01T00:00:00.000Z', count: 0 },
				{ timeBucket: '2024-12-01T00:00:00.000Z', count: 12 },
				{ timeBucket: '2024-05-01T00:00:00.000Z', count: 4 },
			],
		})

		const wrapper = mountYearMonthsView(2024)
		await flushPromises()

		expect(apiMocks.getTimeline).toHaveBeenCalledTimes(1)
		const tiles = wrapper.findAll('.year-months-view__tile')
		expect(tiles).toHaveLength(3)
		expect(tiles[0].text()).toContain('December')
		expect(tiles[0].text()).toContain('12 photos')
		expect(tiles[1].text()).toContain('May')
		expect(tiles[1].text()).toContain('4 photos')
		expect(tiles[2].text()).toContain('January')
		expect(tiles[2].text()).toContain('1 photo')
		expect(wrapper.text()).not.toContain('June')
		expect(wrapper.text()).not.toContain('February')
		expect(wrapper.find('button[aria-label="Square grid"]').exists()).toBe(false)
		expect(wrapper.find('button[aria-label="Masonry grid"]').exists()).toBe(false)
	})

	it('formats month names using the user locale', async () => {
		localeMock.mockReturnValue('de-DE')
		store.timelineBuckets = [
			{ timeBucket: '2024-12-01T00:00:00.000Z', count: 3 },
			{ timeBucket: '2024-05-01T00:00:00.000Z', count: 2 },
		]

		const wrapper = mountYearMonthsView(2024)
		await flushPromises()

		expect(apiMocks.getTimeline).not.toHaveBeenCalled()
		const tiles = wrapper.findAll('.year-months-view__tile')
		expect(tiles).toHaveLength(2)
		expect(tiles[0].text()).toContain('Dezember')
		expect(tiles[1].text()).toContain('Mai')
	})

	it('shows a loading indicator while buckets are being fetched', async () => {
		let resolveRequest
		apiMocks.getTimeline.mockImplementationOnce(() => new Promise(resolve => {
			resolveRequest = resolve
		}))

		const wrapper = mountYearMonthsView(2024)
		await flushPromises()

		expect(wrapper.find('.loading').exists()).toBe(true)

		resolveRequest({ data: [{ timeBucket: '2024-07-01T00:00:00.000Z', count: 2 }] })
		await flushPromises()

		expect(wrapper.find('.loading').exists()).toBe(false)
		expect(wrapper.findAll('.year-months-view__tile')).toHaveLength(1)
	})

	it('shows an empty state when the requested year has no photos', async () => {
		apiMocks.getTimeline.mockResolvedValueOnce({
			data: [{ timeBucket: '2026-01-01T00:00:00.000Z', count: 5 }],
		})

		const wrapper = mountYearMonthsView(2024)
		await flushPromises()

		expect(wrapper.find('.empty').text()).toContain('No photos')
		expect(wrapper.findAll('.year-months-view__tile')).toHaveLength(0)
	})

	it('shows an error state when loading buckets fails', async () => {
		apiMocks.getTimeline.mockRejectedValueOnce({
			response: { data: { error: 'Immich unavailable' } },
		})

		const wrapper = mountYearMonthsView(2024)
		await flushPromises()

		expect(wrapper.find('.empty').text()).toContain('Error')
		expect(wrapper.find('.empty').text()).toContain('Immich unavailable')
	})

	it('renders the "All years › <year>" breadcrumb with router links', async () => {
		store.timelineBuckets = [
			{ timeBucket: '2024-05-01T00:00:00.000Z', count: 3 },
		]

		const wrapper = mountYearMonthsView(2024)
		await flushPromises()

		const nav = wrapper.find('nav[aria-label="Breadcrumb"]')
		expect(nav.exists()).toBe(true)
		expect(nav.text()).toContain('›')

		const links = nav.findAllComponents(RouterLinkStub)
		expect(links).toHaveLength(2)
		expect(links[0].text()).toBe('All years')
		expect(links[0].props('to')).toEqual({ name: 'years' })
		expect(links[1].text()).toBe('2024')
		expect(links[1].props('to')).toEqual({ name: 'years-months', params: { year: '2024' } })
		expect(links[1].attributes('aria-current')).toBe('page')
	})

	it('shows the Timeline / Years mode toggle with Years active and navigates to timeline on click', async () => {
		store.timelineBuckets = [
			{ timeBucket: '2024-05-01T00:00:00.000Z', count: 3 },
		]

		const wrapper = mountYearMonthsView(2024)
		await flushPromises()

		const timelineBtn = wrapper.find('button[aria-label="Timeline"]')
		const yearsBtn = wrapper.find('button[aria-label="Years"]')

		expect(timelineBtn.exists()).toBe(true)
		expect(yearsBtn.exists()).toBe(true)
		expect(timelineBtn.attributes('aria-pressed')).toBe('false')
		expect(yearsBtn.attributes('aria-pressed')).toBe('true')

		await timelineBtn.trigger('click')
		expect(storageMocks.setItem).toHaveBeenCalledWith('browse_mode', 'timeline')
		expect(routerPush).toHaveBeenCalledWith({
			name: 'timeline',
			query: { bucket: '2024-05-01T00:00:00.000Z' },
		})
	})

	it('links each month tile to the month page route with two-digit month param', async () => {
		store.timelineBuckets = [
			{ timeBucket: '2024-12-01T00:00:00.000Z', count: 12 },
			{ timeBucket: '2024-05-01T00:00:00.000Z', count: 4 },
		]

		const wrapper = mountYearMonthsView(2024)
		await flushPromises()

		const grid = wrapper.find('.year-months-view__grid')
		const tileLinks = grid.findAllComponents(RouterLinkStub)
		expect(tileLinks).toHaveLength(2)
		expect(tileLinks[0].props('to')).toEqual({
			name: 'years-month',
			params: { year: '2024', month: '12' },
		})
		expect(tileLinks[1].props('to')).toEqual({
			name: 'years-month',
			params: { year: '2024', month: '05' },
		})
	})

	it('reuses cached month bucket assets to show the newest asset as cover without making a new request', async () => {
		const observers = installMockIntersectionObserver()
		store.timelineBuckets = [
			{ timeBucket: '2024-12-01T00:00:00.000Z', count: 3 },
			{ timeBucket: '2024-05-01T00:00:00.000Z', count: 2 },
		]
		store.timelineAssets = {
			'2024-12-01T00:00:00.000Z': [
				{ id: 'asset-dec-newest' },
				{ id: 'asset-dec-older' },
			],
		}

		const wrapper = mountYearMonthsView(2024)
		await flushPromises()

		const tiles = wrapper.findAll('.year-months-view__tile')
		observers[0].trigger([{ target: tiles[0].element, isIntersecting: true }])
		await flushPromises()

		expect(apiMocks.getTimeline).not.toHaveBeenCalled()
		expect(tiles[0].find('img').attributes('src')).toBe('/thumb/asset-dec-newest')
		expect(tiles[1].find('img').exists()).toBe(false)
		expect(tiles[1].find('.cover-tile__placeholder').exists()).toBe(true)
	})

	it('lazily loads a month cover only when its tile intersects and disconnects the observer on unmount', async () => {
		const observers = installMockIntersectionObserver()
		store.timelineBuckets = [
			{ timeBucket: '2024-12-01T00:00:00.000Z', count: 3 },
			{ timeBucket: '2024-05-01T00:00:00.000Z', count: 2 },
		]
		apiMocks.getTimeline.mockResolvedValueOnce({
			data: [
				{ id: 'asset-may-newest' },
				{ id: 'asset-may-older' },
			],
		})

		const wrapper = mountYearMonthsView(2024)
		await flushPromises()

		expect(observers).toHaveLength(1)
		expect(apiMocks.getTimeline).not.toHaveBeenCalled()

		const tiles = wrapper.findAll('.year-months-view__tile')
		observers[0].trigger([{ target: tiles[1].element, isIntersecting: true }])
		await flushPromises()

		expect(apiMocks.getTimeline).toHaveBeenCalledTimes(1)
		expect(apiMocks.getTimeline).toHaveBeenCalledWith(
			{ timeBucket: '2024-05-01T00:00:00.000Z', withPartners: true },
			expect.any(AbortSignal),
		)
		expect(tiles[0].find('img').exists()).toBe(false)
		expect(tiles[0].find('.cover-tile__placeholder').exists()).toBe(true)
		expect(tiles[1].find('img').attributes('src')).toBe('/thumb/asset-may-newest')

		wrapper.unmount()
		expect(observers[0].disconnect).toHaveBeenCalledTimes(1)
	})

	it('keeps a placeholder on cover bucket failure or image error without breaking the months view', async () => {
		const observers = installMockIntersectionObserver()
		store.timelineBuckets = [
			{ timeBucket: '2024-12-01T00:00:00.000Z', count: 3 },
			{ timeBucket: '2024-05-01T00:00:00.000Z', count: 2 },
		]
		apiMocks.getTimeline
			.mockRejectedValueOnce(new Error('Network error'))
			.mockResolvedValueOnce({ data: [{ id: 'asset-may-cover' }] })

		const wrapper = mountYearMonthsView(2024)
		await flushPromises()

		const tiles = wrapper.findAll('.year-months-view__tile')
		observers[0].trigger([
			{ target: tiles[0].element, isIntersecting: true },
			{ target: tiles[1].element, isIntersecting: true },
		])
		await flushPromises()

		expect(wrapper.find('.empty').exists()).toBe(false)
		expect(wrapper.findAll('.year-months-view__tile')).toHaveLength(2)
		expect(tiles[0].find('img').exists()).toBe(false)
		expect(tiles[0].find('.cover-tile__placeholder').exists()).toBe(true)
		expect(tiles[1].find('img').attributes('src')).toBe('/thumb/asset-may-cover')

		await tiles[1].find('img').trigger('error')
		expect(tiles[1].find('img').exists()).toBe(false)
		expect(tiles[1].find('.cover-tile__placeholder').exists()).toBe(true)
	})

	it('omits a month whose last photo was deleted in place and updates remaining month counts', async () => {
		store.timelineBuckets = [
			{ timeBucket: '2024-05-01T00:00:00.000Z', count: 1 },
			{ timeBucket: '2024-04-01T00:00:00.000Z', count: 2 },
		]
		store.timelineAssets = {
			'2024-05-01T00:00:00.000Z': [{ id: 'may-1', type: 'IMAGE' }],
			'2024-04-01T00:00:00.000Z': [
				{ id: 'apr-1', type: 'IMAGE' },
				{ id: 'apr-2', type: 'IMAGE' },
			],
		}

		store.removeAssetFromAllCaches('may-1')
		store.removeAssetFromAllCaches('apr-1')

		const wrapper = mountYearMonthsView(2024)
		await flushPromises()

		expect(apiMocks.getTimeline).not.toHaveBeenCalled()
		const tiles = wrapper.findAll('.year-months-view__tile')
		expect(tiles).toHaveLength(1)
		expect(tiles[0].text()).toContain('April')
		expect(tiles[0].text()).toContain('1 photo')
		expect(wrapper.text()).not.toContain('May')
	})
})
