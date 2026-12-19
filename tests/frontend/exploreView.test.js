/** @vitest-environment jsdom */
/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const apiMocks = vi.hoisted(() => ({
	getExplore: vi.fn(),
	getPeople: vi.fn(),
	getMemories: vi.fn(),
	getRecentlyAdded: vi.fn(),
	getThumbnailUrl: id => `/thumb/${id}`,
	getPersonThumbnailUrl: id => `/person-thumb/${id}`,
}))

vi.mock('../../src/services/api.js', () => apiMocks)
vi.mock('@nextcloud/initial-state', () => ({ loadState: () => ({}) }))
vi.mock('@nextcloud/l10n', () => ({
	getCanonicalLocale: () => 'en-US',
	translate: (_app, text) => text,
	translatePlural: (_app, one, many, count, vars) => (count === 1 ? one : many).replace('{count}', String(vars?.count ?? count)),
}))
vi.mock('../../src/services/storage.js', () => ({
	appStorage: {
		getItem: () => null,
		setItem: () => {},
		removeItem: () => {},
	},
}))
vi.mock('@nextcloud/vue', () => ({
	NcButton: {
		props: ['to', 'variant'],
		template: '<router-link v-if="to" :to="to" class="nc-button"><slot /></router-link><button v-else type="button" class="nc-button"><slot /></button>',
	},
	NcEmptyContent: {
		props: ['name', 'description'],
		template: '<div class="nc-empty">{{ name }}|{{ description }}</div>',
	},
	NcLoadingIcon: { template: '<div class="nc-loading" />' },
}))

import ExploreView from '../../src/components/ExploreView.vue'
import { useImmichStore } from '../../src/store/immich.js'

let wrapper

function makeRouter() {
	return createRouter({
		history: createMemoryHistory(),
		routes: [
			{ path: '/explore', name: 'explore', component: ExploreView },
			{ path: '/people', name: 'people', component: { template: '<div />' } },
			{ path: '/people/:id', name: 'person-detail', component: { template: '<div />' } },
			{ path: '/places', name: 'places', component: { template: '<div />' } },
			{ path: '/memories', name: 'memories', component: { template: '<div />' } },
			{ path: '/recently-added', name: 'recently-added', component: { template: '<div />' } },
			{ path: '/search', name: 'search', component: { template: '<div />' } },
		],
	})
}

async function mountExploreView() {
	const pinia = createPinia()
	setActivePinia(pinia)
	const router = makeRouter()
	await router.push('/explore')
	await router.isReady()
	wrapper = mount(ExploreView, {
		global: { plugins: [pinia, router] },
	})
	await flushPromises()
	return { wrapper, router, store: useImmichStore() }
}

beforeEach(() => {
	apiMocks.getExplore.mockReset()
	apiMocks.getPeople.mockReset()
	apiMocks.getMemories.mockReset()
	apiMocks.getRecentlyAdded.mockReset()
	apiMocks.getRecentlyAdded.mockResolvedValue({ data: { items: [], nextPage: null } })
})

afterEach(() => {
	wrapper?.unmount()
	wrapper = null
})

describe('ExploreView', () => {
	it('renders People, Places, Memories, and Recently added in Immich order with View all links and newest-first recents', async () => {
		apiMocks.getPeople.mockResolvedValue({
			data: [
				{ id: 'p1', name: 'Alice', isHidden: false },
				{ id: 'p2', name: 'Hidden Person', isHidden: true },
				{ id: 'p3', name: '', isHidden: false },
			],
		})
		apiMocks.getExplore.mockResolvedValue({
			data: [
				{
					fieldName: 'createdAt',
					items: [
						{ value: '2026-12-10T10:00:00.000Z', data: { id: 'r-old', type: 'IMAGE', createdAt: '2026-12-10T10:00:00.000Z' } },
						{ value: '2026-12-19T12:00:00.000Z', data: { id: 'r-new', type: 'VIDEO', createdAt: '2026-12-19T12:00:00.000Z' } },
						{ value: '2026-12-15T08:00:00.000Z', data: { id: 'r-mid', type: 'IMAGE', createdAt: '2026-12-15T08:00:00.000Z' } },
					],
				},
				{
					fieldName: 'exifInfo.city',
					items: [
						{ value: 'Berlin', data: { id: 'c1' } },
						{ value: 'Tokyo', data: { id: 'c2' } },
					],
				},
			],
		})
		apiMocks.getMemories.mockResolvedValue({
			data: [
				{
					id: 'm1',
					type: 'on_this_day',
					memoryAt: '2021-12-19T00:00:00.000Z',
					data: { year: 2021 },
					assets: [{ id: 'ma1', type: 'IMAGE' }, { id: 'ma2', type: 'VIDEO' }],
				},
			],
		})

		const { wrapper } = await mountExploreView()

		const sections = wrapper.findAll('section')
		expect(sections.map(s => s.find('h2').text())).toEqual([
			'People',
			'Places',
			'Memories',
			'Recently added',
		])

		// View all links point to the 4 dedicated views
		expect(sections.map(s => s.find('a').attributes('href'))).toEqual([
			'/people',
			'/places',
			'/memories',
			'/recently-added',
		])

		// People excludes hidden faces and shows fallback name
		const personButtons = sections[0].findAll('button')
		expect(personButtons.map(b => b.text())).toEqual(['Alice', 'Unknown'])
		expect(personButtons[0].find('img').attributes('src')).toBe('/person-thumb/p1')

		// Places shows cities with thumbnail
		const placeButtons = sections[1].findAll('button')
		expect(placeButtons.map(b => b.text())).toEqual(['Berlin', 'Tokyo'])
		expect(placeButtons[0].find('img').attributes('src')).toBe('/thumb/c1')

		// Memories shows cover thumbnail
		const memoryButtons = sections[2].findAll('button')
		expect(memoryButtons).toHaveLength(1)
		expect(memoryButtons[0].find('img').attributes('src')).toBe('/thumb/ma1')

		// Recently added sorted newest first
		const recentImages = sections[3].findAll('button img').map(img => img.attributes('src'))
		expect(recentImages).toEqual(['/thumb/r-new', '/thumb/r-mid', '/thumb/r-old'])
	})

	it('hides empty sections and renders an empty state only when all four sections are empty', async () => {
		// Only Places and Recently added have items
		apiMocks.getPeople.mockResolvedValue({ data: [{ id: 'p-hidden', name: 'Hidden', isHidden: true }] })
		apiMocks.getMemories.mockResolvedValue({ data: [] })
		apiMocks.getExplore.mockResolvedValue({
			data: [
				{ fieldName: 'exifInfo.city', items: [{ value: 'Paris', data: { id: 'c1' } }] },
			],
		})

		let mounted = await mountExploreView()
		expect(mounted.wrapper.findAll('section').map(s => s.find('h2').text())).toEqual(['Places'])
		expect(mounted.wrapper.find('.nc-empty').exists()).toBe(false)
		mounted.wrapper.unmount()

		// All four empty
		apiMocks.getPeople.mockResolvedValue({ data: [] })
		apiMocks.getMemories.mockResolvedValue({ data: [] })
		apiMocks.getExplore.mockResolvedValue({ data: [] })

		mounted = await mountExploreView()
		expect(mounted.wrapper.findAll('section')).toHaveLength(0)
		expect(mounted.wrapper.find('.nc-empty').text()).toContain('Nothing to explore')
	})

	it('renders remaining sections when one request fails and shows error only when all fail', async () => {
		// Memories fails with 403, People and Explore succeed
		apiMocks.getPeople.mockResolvedValue({ data: [{ id: 'p1', name: 'Alice', isHidden: false }] })
		apiMocks.getExplore.mockResolvedValue({
			data: [
				{ fieldName: 'exifInfo.city', items: [{ value: 'Berlin', data: { id: 'c1' } }] },
			],
		})
		apiMocks.getMemories.mockRejectedValue(Object.assign(new Error('Forbidden'), { response: { status: 403 } }))

		let mounted = await mountExploreView()
		expect(mounted.wrapper.findAll('section').map(s => s.find('h2').text())).toEqual(['People', 'Places'])
		expect(mounted.wrapper.find('.nc-empty').exists()).toBe(false)
		mounted.wrapper.unmount()

		// Explore fails, People and Memories still render
		apiMocks.getExplore.mockRejectedValue(new Error('Explore unavailable'))
		apiMocks.getPeople.mockResolvedValue({ data: [{ id: 'p1', name: 'Alice', isHidden: false }] })
		apiMocks.getMemories.mockResolvedValue({
			data: [{ id: 'm1', type: 'on_this_day', memoryAt: '2022-12-19T00:00:00.000Z', data: { year: 2022 }, assets: [{ id: 'ma1', type: 'IMAGE' }] }],
		})

		mounted = await mountExploreView()
		expect(mounted.wrapper.findAll('section').map(s => s.find('h2').text())).toEqual(['People', 'Memories'])
		expect(mounted.wrapper.find('.nc-empty').exists()).toBe(false)
		mounted.wrapper.unmount()

		// All three fail -> error state
		apiMocks.getExplore.mockRejectedValue({ response: { data: { error: 'Server unreachable' } } })
		apiMocks.getPeople.mockRejectedValue(new Error('People failed'))
		apiMocks.getMemories.mockRejectedValue(new Error('Memories failed'))

		mounted = await mountExploreView()
		expect(mounted.wrapper.find('.nc-empty').text()).toContain('Error|Server unreachable')
	})

	it('navigates on person/place clicks and opens Lightbox on memory/recent clicks', async () => {
		apiMocks.getPeople.mockResolvedValue({
			data: [{ id: 'person-42', name: 'Bob', isHidden: false }],
		})
		apiMocks.getExplore.mockResolvedValue({
			data: [
				{ fieldName: 'exifInfo.city', items: [{ value: 'Hamburg', data: { id: 'city-1', exifInfo: { country: 'Germany', state: 'Hamburg' } } }] },
				{
					fieldName: 'createdAt',
					items: [
						{ value: '2026-12-01T10:00:00.000Z', data: { id: 'a-old', type: 'IMAGE', createdAt: '2026-12-01T10:00:00.000Z' } },
						{ value: '2026-12-19T10:00:00.000Z', data: { id: 'a-new', type: 'VIDEO', createdAt: '2026-12-19T10:00:00.000Z' } },
						{ value: '2026-12-10T10:00:00.000Z', data: { id: 'a-mid', type: 'IMAGE', createdAt: '2026-12-10T10:00:00.000Z' } },
					],
				},
			],
		})
		apiMocks.getMemories.mockResolvedValue({
			data: [
				{
					id: 'mem-1',
					type: 'on_this_day',
					memoryAt: '2020-12-19T00:00:00.000Z',
					data: { year: 2020 },
					assets: [{ id: 'ma1', type: 'IMAGE' }, { id: 'ma2', type: 'IMAGE' }],
				},
			],
		})

		const { wrapper, router, store } = await mountExploreView()
		const sections = wrapper.findAll('section')

		// Click person -> /people/:id
		await sections[0].find('button').trigger('click')
		await flushPromises()
		expect(router.currentRoute.value.name).toBe('person-detail')
		expect(router.currentRoute.value.params).toEqual({ id: 'person-42' })

		// Click place -> /search?city=Hamburg&country=Germany&state=Hamburg
		await sections[1].find('button').trigger('click')
		await flushPromises()
		expect(router.currentRoute.value.name).toBe('search')
		expect(router.currentRoute.value.query).toEqual({ city: 'Hamburg', country: 'Germany', state: 'Hamburg' })

		// Click memory -> Lightbox with memory assets at index 0
		await sections[2].find('button').trigger('click')
		expect(store.lightbox.visible).toBe(true)
		expect(store.lightbox.currentIndex).toBe(0)
		expect(store.lightbox.assets.map(a => a.id)).toEqual(['ma1', 'ma2'])

		// Click second recently added thumbnail (index 1 in sorted list: a-mid) -> Lightbox with all sorted recent assets
		const recentButtons = sections[3].findAll('button')
		await recentButtons[1].trigger('click')
		expect(store.lightbox.visible).toBe(true)
		expect(store.lightbox.currentIndex).toBe(1)
		expect(store.lightbox.assets.map(a => a.id)).toEqual(['a-new', 'a-mid', 'a-old'])
		expect(store.lightbox.assets[0].isImage).toBe(false)
		expect(store.lightbox.assets[1].isImage).toBe(true)
	})

	it('adapts single-row item counts to container width via ResizeObserver while passing all recents to Lightbox', async () => {
		let observerCallback = null
		const disconnect = vi.fn()
		const originalResizeObserver = globalThis.ResizeObserver
		globalThis.ResizeObserver = class {
			constructor(cb) {
				observerCallback = cb
			}
			observe() {}
			disconnect() {
				disconnect()
			}
		}

		try {
			apiMocks.getPeople.mockResolvedValue({
				data: Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, name: `Person ${i}`, isHidden: false })),
			})
			apiMocks.getExplore.mockResolvedValue({
				data: [
					{
						fieldName: 'exifInfo.city',
						items: Array.from({ length: 10 }, (_, i) => ({ value: `City ${i}`, data: { id: `c${i}` } })),
					},
					{
						fieldName: 'createdAt',
						items: Array.from({ length: 12 }, (_, i) => ({
							value: `2026-12-${String(i + 1).padStart(2, '0')}T10:00:00.000Z`,
							data: { id: `r${i}`, type: 'IMAGE', createdAt: `2026-12-${String(i + 1).padStart(2, '0')}T10:00:00.000Z` },
						})),
					},
				],
			})
			apiMocks.getMemories.mockResolvedValue({ data: [] })

			const { wrapper, store } = await mountExploreView()

			// Simulate a narrow 400px container
			observerCallback([{ contentRect: { width: 400 } }])
			await flushPromises()

			const sections = wrapper.findAll('section')
			expect(sections[0].findAll('button').length).toBeLessThan(12)
			expect(sections[1].findAll('button').length).toBeLessThan(10)
			expect(sections[2].findAll('button').length).toBeLessThan(12)

			// Clicking a visible recent item still passes all 12 loaded recents to Lightbox
			await sections[2].findAll('button')[0].trigger('click')
			expect(store.lightbox.assets).toHaveLength(12)
			expect(store.lightbox.currentIndex).toBe(0)

			wrapper.unmount()
			expect(disconnect).toHaveBeenCalled()
		} finally {
			globalThis.ResizeObserver = originalResizeObserver
		}
	})

	it('renders fast sections progressively while slower requests are still pending', async () => {
		let resolveExplore
		let resolvePeople
		let resolveMemories
		apiMocks.getExplore.mockReturnValue(new Promise(resolve => { resolveExplore = resolve }))
		apiMocks.getPeople.mockReturnValue(new Promise(resolve => { resolvePeople = resolve }))
		apiMocks.getMemories.mockReturnValue(new Promise(resolve => { resolveMemories = resolve }))

		const pinia = createPinia()
		setActivePinia(pinia)
		const router = makeRouter()
		await router.push('/explore')
		await router.isReady()
		wrapper = mount(ExploreView, {
			global: { plugins: [pinia, router] },
		})

		// Initially all three are pending -> loading spinner, no empty/error state
		expect(wrapper.find('.nc-loading').exists()).toBe(true)
		expect(wrapper.find('.nc-empty').exists()).toBe(false)

		// People resolves first -> spinner clears and People renders immediately while Explore & Memories are still pending
		resolvePeople({ data: [{ id: 'p1', name: 'Alice', isHidden: false }] })
		await flushPromises()

		expect(wrapper.find('.nc-loading').exists()).toBe(false)
		expect(wrapper.find('.nc-empty').exists()).toBe(false)
		expect(wrapper.findAll('section').map(s => s.find('h2').text())).toEqual(['People'])

		// Explore resolves next -> Places appears alongside People while Memories is still pending
		resolveExplore({
			data: [{ fieldName: 'exifInfo.city', items: [{ value: 'Berlin', data: { id: 'c1' } }] }],
		})
		await flushPromises()

		expect(wrapper.findAll('section').map(s => s.find('h2').text())).toEqual(['People', 'Places'])

		// Memories finally resolves
		resolveMemories({
			data: [{ id: 'm1', type: 'on_this_day', memoryAt: '2021-12-19T00:00:00.000Z', data: { year: 2021 }, assets: [{ id: 'ma1', type: 'IMAGE' }] }],
		})
		await flushPromises()

		expect(wrapper.findAll('section').map(s => s.find('h2').text())).toEqual(['People', 'Places', 'Memories'])
	})

	it('falls back to getRecentlyAdded when /search/explore omits the createdAt section', async () => {
		apiMocks.getPeople.mockResolvedValue({ data: [] })
		apiMocks.getMemories.mockResolvedValue({ data: [] })
		apiMocks.getExplore.mockResolvedValue({
			data: [
				{ fieldName: 'exifInfo.city', items: [{ value: 'Berlin', data: { id: 'c1' } }] },
			],
		})
		apiMocks.getRecentlyAdded.mockResolvedValue({
			data: {
				items: [
					{ id: 'rec-1', type: 'IMAGE', originalFileName: 'one.jpg' },
					{ id: 'rec-2', type: 'VIDEO', originalFileName: 'two.mp4' },
				],
				nextPage: '2',
			},
		})

		const { wrapper, store } = await mountExploreView()

		expect(apiMocks.getRecentlyAdded).toHaveBeenCalledWith(1, 24)
		const sections = wrapper.findAll('section')
		expect(sections.map(s => s.find('h2').text())).toEqual(['Places', 'Recently added'])
		expect(sections[1].findAll('button img').map(img => img.attributes('src'))).toEqual(['/thumb/rec-1', '/thumb/rec-2'])

		await sections[1].findAll('button')[1].trigger('click')
		expect(store.lightbox.visible).toBe(true)
		expect(store.lightbox.currentIndex).toBe(1)
		expect(store.lightbox.assets.map(a => a.id)).toEqual(['rec-1', 'rec-2'])
		expect(store.lightbox.assets[1].isImage).toBe(false)
	})

	it('shows the explore error instead of Nothing to explore when explore fails and other sections are empty', async () => {
		apiMocks.getExplore.mockRejectedValue({ response: { data: { error: 'Explore 500' } } })
		apiMocks.getPeople.mockResolvedValue({ data: [] })
		apiMocks.getMemories.mockResolvedValue({ data: [] })

		const { wrapper } = await mountExploreView()

		expect(wrapper.findAll('section')).toHaveLength(0)
		expect(wrapper.find('.nc-empty').text()).toContain('Error|Explore 500')
	})

	it('resets memoriesDay on fetchMemories failure so ensureMemories retries later', async () => {
		const pinia = createPinia()
		setActivePinia(pinia)
		const store = useImmichStore()

		apiMocks.getMemories.mockResolvedValueOnce({
			data: [{ id: 'm1', assets: [{ id: 'a1', type: 'IMAGE' }] }],
		})
		await store.ensureMemories('2026-12-20')
		expect(store.memoriesDay).toBe('2026-12-20')
		expect(store.memories).toHaveLength(1)

		// Transient failure during Explore visit
		apiMocks.getMemories.mockRejectedValueOnce(new Error('Network blip'))
		await expect(store.fetchMemories('2026-12-20')).rejects.toThrow('Network blip')
		expect(store.memories).toEqual([])
		expect(store.memoriesDay).toBeNull()

		// Returning to timeline: ensureMemories retries and restores memories
		apiMocks.getMemories.mockResolvedValueOnce({
			data: [{ id: 'm1', assets: [{ id: 'a1', type: 'IMAGE' }] }],
		})
		await store.ensureMemories('2026-12-20')
		expect(store.memories).toHaveLength(1)
		expect(store.memoriesDay).toBe('2026-12-20')
	})
})
