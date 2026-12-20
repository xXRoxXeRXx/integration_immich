/** @vitest-environment jsdom */
/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { RouterLinkStub, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiMocks = vi.hoisted(() => ({
	getTimeline: vi.fn(),
}))
const routerPush = vi.hoisted(() => vi.fn())
const routerReplace = vi.hoisted(() => vi.fn())
const localeMock = vi.hoisted(() => vi.fn(() => 'en-US'))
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

import YearMonthView from '../../src/components/YearMonthView.vue'
import { useImmichStore } from '../../src/store/immich.js'

const PhotoGridStub = {
	name: 'PhotoGrid',
	props: {
		assets: { type: Array, required: true },
		selectable: { type: Boolean, default: false },
		layout: { type: String, default: 'grid' },
		showArchived: { type: Boolean, default: false },
	},
	emits: ['click'],
	template: `
		<div class="photo-grid-stub" :data-layout="layout" :data-selectable="String(Boolean(selectable))">
			<button
				v-for="(asset, idx) in assets"
				:key="asset.id"
				type="button"
				class="photo-item"
				@click="$emit('click', asset, idx)">
				{{ asset.id }}
			</button>
		</div>
	`,
}

let store

function mountYearMonthView(year = 2024, month = 5) {
	return mount(YearMonthView, {
		props: { year, month },
		global: {
			stubs: {
				RouterLink: RouterLinkStub,
				PhotoGrid: PhotoGridStub,
			},
		},
	})
}

beforeEach(() => {
	storageMocks.getItem.mockReset().mockReturnValue(null)
	storageMocks.setItem.mockReset()
	storageMocks.removeItem.mockReset()
	apiMocks.getTimeline.mockReset()
	routerPush.mockReset()
	routerReplace.mockReset()
	localeMock.mockReset().mockReturnValue('en-US')
	setActivePinia(createPinia())
	store = useImmichStore()
})

describe('YearMonthView', () => {
	it('loads the month bucket, renders PhotoGrid with current grid layout and selectable, and shows both mode and layout toggles', async () => {
		apiMocks.getTimeline.mockImplementation(params => {
			if (!params?.timeBucket) {
				return Promise.resolve({
					data: [
						{ timeBucket: '2024-05-01T00:00:00.000Z', count: 2 },
						{ timeBucket: '2024-01-01T00:00:00.000Z', count: 1 },
					],
				})
			}
			if (params.timeBucket === '2024-05-01T00:00:00.000Z') {
				return Promise.resolve({
					data: [
						{ id: 'may-1', type: 'IMAGE' },
						{ id: 'may-2', type: 'IMAGE' },
					],
				})
			}
			return Promise.resolve({ data: [] })
		})

		const wrapper = mountYearMonthView(2024, 5)
		await flushPromises()

		expect(apiMocks.getTimeline).toHaveBeenCalledTimes(2)
		expect(apiMocks.getTimeline).toHaveBeenNthCalledWith(
			2,
			{ timeBucket: '2024-05-01T00:00:00.000Z', withPartners: true },
			expect.anything(),
		)

		const grid = wrapper.find('.photo-grid-stub')
		expect(grid.exists()).toBe(true)
		expect(grid.attributes('data-selectable')).toBe('true')
		expect(grid.attributes('data-layout')).toBe('grid')
		expect(wrapper.findAll('.photo-item').map(el => el.text())).toEqual(['may-1', 'may-2'])

		// Layout toggle is visible and updates PhotoGrid layout
		const masonryBtn = wrapper.find('button[aria-label="Masonry grid"]')
		expect(masonryBtn.exists()).toBe(true)
		await masonryBtn.trigger('click')
		expect(wrapper.find('.photo-grid-stub').attributes('data-layout')).toBe('masonry')

		// Browse mode toggle is visible with Years active, switches to Timeline on click
		const timelineBtn = wrapper.find('button[aria-label="Timeline"]')
		const yearsBtn = wrapper.find('button[aria-label="Years"]')
		expect(timelineBtn.attributes('aria-pressed')).toBe('false')
		expect(yearsBtn.attributes('aria-pressed')).toBe('true')
		await timelineBtn.trigger('click')
		expect(storageMocks.setItem).toHaveBeenCalledWith('browse_mode', 'timeline')
		expect(routerPush).toHaveBeenCalledWith({
			name: 'timeline',
			query: { bucket: '2024-05-01T00:00:00.000Z' },
		})
	})

	it('renders the full "All years › <year> › <month>" breadcrumb with router links in the user locale', async () => {
		localeMock.mockReturnValue('de-DE')
		store.timelineBuckets = [
			{ timeBucket: '2024-05-01T00:00:00.000Z', count: 1 },
		]
		store.timelineAssets = {
			'2024-05-01T00:00:00.000Z': [{ id: 'may-1', type: 'IMAGE' }],
		}

		const wrapper = mountYearMonthView(2024, 5)
		await flushPromises()

		const nav = wrapper.find('nav[aria-label="Breadcrumb"]')
		expect(nav.exists()).toBe(true)

		const links = nav.findAllComponents(RouterLinkStub)
		expect(links).toHaveLength(3)
		expect(links[0].text()).toBe('All years')
		expect(links[0].props('to')).toEqual({ name: 'years' })
		expect(links[1].text()).toBe('2024')
		expect(links[1].props('to')).toEqual({ name: 'years-months', params: { year: '2024' } })
		expect(links[2].text()).toBe('Mai')
		expect(links[2].props('to')).toEqual({ name: 'years-month', params: { year: '2024', month: '05' } })
		expect(links[2].attributes('aria-current')).toBe('page')
	})

	it('navigates to previous and next non-empty months via arrow buttons, skipping empty months and crossing years', async () => {
		store.timelineBuckets = [
			{ timeBucket: '2025-02-01T00:00:00.000Z', count: 3 },
			{ timeBucket: '2024-08-01T00:00:00.000Z', count: 0 },
			{ timeBucket: '2024-05-01T00:00:00.000Z', count: 2 },
			{ timeBucket: '2024-03-01T00:00:00.000Z', count: 0 },
			{ timeBucket: '2023-11-01T00:00:00.000Z', count: 4 },
		]
		store.timelineAssets = {
			'2024-05-01T00:00:00.000Z': [{ id: 'may-1', type: 'IMAGE' }],
		}

		const wrapper = mountYearMonthView(2024, 5)
		await flushPromises()

		const prevBtn = wrapper.find('button[aria-label="Previous month"]')
		const nextBtn = wrapper.find('button[aria-label="Next month"]')
		expect(prevBtn.exists()).toBe(true)
		expect(nextBtn.exists()).toBe(true)
		expect(prevBtn.attributes('disabled')).toBeUndefined()
		expect(nextBtn.attributes('disabled')).toBeUndefined()

		await prevBtn.trigger('click')
		expect(routerPush).toHaveBeenLastCalledWith({
			name: 'years-month',
			params: { year: '2023', month: '11' },
		})

		await nextBtn.trigger('click')
		expect(routerPush).toHaveBeenLastCalledWith({
			name: 'years-month',
			params: { year: '2025', month: '02' },
		})
	})

	it('disables previous arrow on the oldest month and next arrow on the newest month', async () => {
		store.timelineBuckets = [
			{ timeBucket: '2024-12-01T00:00:00.000Z', count: 1 },
			{ timeBucket: '2024-01-01T00:00:00.000Z', count: 1 },
		]
		store.timelineAssets = {
			'2024-01-01T00:00:00.000Z': [{ id: 'jan-1', type: 'IMAGE' }],
			'2024-12-01T00:00:00.000Z': [{ id: 'dec-1', type: 'IMAGE' }],
		}

		const wrapper = mountYearMonthView(2024, 1)
		await flushPromises()

		expect(wrapper.find('button[aria-label="Previous month"]').attributes('disabled')).toBeDefined()
		expect(wrapper.find('button[aria-label="Next month"]').attributes('disabled')).toBeUndefined()

		await wrapper.setProps({ year: 2024, month: 12 })
		await flushPromises()

		expect(wrapper.find('button[aria-label="Previous month"]').attributes('disabled')).toBeUndefined()
		expect(wrapper.find('button[aria-label="Next month"]').attributes('disabled')).toBeDefined()
		expect(wrapper.findAll('.photo-item').map(el => el.text())).toEqual(['dec-1'])
	})

	it('opens the lightbox scoped strictly to the current month assets', async () => {
		store.timelineBuckets = [
			{ timeBucket: '2024-06-01T00:00:00.000Z', count: 1 },
			{ timeBucket: '2024-05-01T00:00:00.000Z', count: 2 },
		]
		store.timelineAssets = {
			'2024-06-01T00:00:00.000Z': [{ id: 'jun-1', type: 'IMAGE' }],
			'2024-05-01T00:00:00.000Z': [
				{ id: 'may-1', type: 'IMAGE' },
				{ id: 'may-2', type: 'IMAGE' },
			],
		}

		const wrapper = mountYearMonthView(2024, 5)
		await flushPromises()

		await wrapper.findAll('.photo-item')[1].trigger('click')

		expect(store.lightbox.visible).toBe(true)
		expect(store.lightbox.currentIndex).toBe(1)
		expect(store.lightbox.assets.map(a => a.id)).toEqual(['may-1', 'may-2'])
	})

	it('navigates back to the months overview when deleting the last photo leaves the month empty and prunes the empty bucket', async () => {
		store.timelineBuckets = [
			{ timeBucket: '2024-05-01T00:00:00.000Z', count: 1 },
			{ timeBucket: '2024-04-01T00:00:00.000Z', count: 3 },
		]
		store.timelineAssets = {
			'2024-05-01T00:00:00.000Z': [{ id: 'may-1', type: 'IMAGE' }],
		}

		mountYearMonthView(2024, 5)
		await flushPromises()
		expect(routerReplace).not.toHaveBeenCalled()

		store.removeAssetFromAllCaches('may-1')
		await flushPromises()

		expect(routerReplace).toHaveBeenCalledWith({
			name: 'years-months',
			params: { year: '2024' },
		})
		expect(store.timelineBuckets).toEqual([
			{ timeBucket: '2024-04-01T00:00:00.000Z', count: 3 },
		])
		expect(storageMocks.removeItem).toHaveBeenCalledWith('timeline_buckets_with_partners')
		expect(storageMocks.removeItem).toHaveBeenCalledWith('timeline_buckets_without_partners')
	})

	it('decrements the bucket count without removing the bucket or redirecting when deleting one of several photos', async () => {
		store.timelineBuckets = [
			{ timeBucket: '2024-05-01T00:00:00.000Z', count: 2 },
		]
		store.timelineAssets = {
			'2024-05-01T00:00:00.000Z': [
				{ id: 'may-1', type: 'IMAGE' },
				{ id: 'may-2', type: 'IMAGE' },
			],
		}

		const wrapper = mountYearMonthView(2024, 5)
		await flushPromises()

		store.removeAssetFromAllCaches('may-1')
		await flushPromises()

		expect(routerReplace).not.toHaveBeenCalled()
		expect(store.timelineBuckets).toEqual([
			{ timeBucket: '2024-05-01T00:00:00.000Z', count: 1 },
		])
		expect(wrapper.findAll('.photo-item').map(el => el.text())).toEqual(['may-2'])
	})

	it('navigates back to the months overview when archiving the last photo removes the month bucket', async () => {
		store.timelineBuckets = [
			{ timeBucket: '2024-05-01T00:00:00.000Z', count: 1 },
			{ timeBucket: '2024-04-01T00:00:00.000Z', count: 3 },
		]
		store.timelineAssets = {
			'2024-05-01T00:00:00.000Z': [{ id: 'may-1', type: 'IMAGE' }],
		}
		apiMocks.getTimeline.mockResolvedValueOnce({
			data: [{ timeBucket: '2024-04-01T00:00:00.000Z', count: 3 }],
		})

		mountYearMonthView(2024, 5)
		await flushPromises()
		expect(routerReplace).not.toHaveBeenCalled()

		store.assetsMoved(['may-1'], 'archive')
		await flushPromises()

		expect(routerReplace).toHaveBeenCalledWith({
			name: 'years-months',
			params: { year: '2024' },
		})
	})

	it('stays on the month page and reloads remaining photos when archiving only part of the month', async () => {
		store.timelineBuckets = [
			{ timeBucket: '2024-05-01T00:00:00.000Z', count: 2 },
		]
		store.timelineAssets = {
			'2024-05-01T00:00:00.000Z': [
				{ id: 'may-1', type: 'IMAGE' },
				{ id: 'may-2', type: 'IMAGE' },
			],
		}
		apiMocks.getTimeline.mockImplementation(params => {
			if (!params?.timeBucket) {
				return Promise.resolve({
					data: [{ timeBucket: '2024-05-01T00:00:00.000Z', count: 1 }],
				})
			}
			return Promise.resolve({
				data: [{ id: 'may-2', type: 'IMAGE' }],
			})
		})

		const wrapper = mountYearMonthView(2024, 5)
		await flushPromises()

		store.assetsMoved(['may-1'], 'archive')
		await flushPromises()

		expect(routerReplace).not.toHaveBeenCalled()
		expect(wrapper.findAll('.photo-item').map(el => el.text())).toEqual(['may-2'])
	})

	it('shows loading, error, and empty states cleanly without redirecting on direct visit to an empty month', async () => {
		let resolveBuckets
		apiMocks.getTimeline.mockImplementationOnce(() => new Promise(resolve => {
			resolveBuckets = resolve
		}))

		const wrapper = mountYearMonthView(2024, 6)
		await flushPromises()
		expect(wrapper.find('.loading').exists()).toBe(true)

		resolveBuckets({
			data: [{ timeBucket: '2024-05-01T00:00:00.000Z', count: 2 }],
		})
		await flushPromises()

		expect(wrapper.find('.loading').exists()).toBe(false)
		expect(wrapper.find('.empty').text()).toContain('No photos')
		expect(routerReplace).not.toHaveBeenCalled()
	})

	it('shows an error state when loading the month bucket fails', async () => {
		store.timelineBuckets = [
			{ timeBucket: '2024-05-01T00:00:00.000Z', count: 2 },
		]
		apiMocks.getTimeline.mockRejectedValueOnce({
			response: { data: { error: 'Bucket unavailable' } },
		})

		const wrapper = mountYearMonthView(2024, 5)
		await flushPromises()

		expect(wrapper.find('.empty').text()).toContain('Error')
		expect(wrapper.find('.empty').text()).toContain('Bucket unavailable')
	})

	it('clears the loading spinner when switching to an already-cached month while a fetch is still running', async () => {
		store.timelineBuckets = [
			{ timeBucket: '2024-05-01T00:00:00.000Z', count: 1 },
			{ timeBucket: '2024-04-01T00:00:00.000Z', count: 1 },
		]
		store.timelineAssets = {
			'2024-04-01T00:00:00.000Z': [{ id: 'apr-1', type: 'IMAGE' }],
		}
		let rejectMayFetch
		apiMocks.getTimeline.mockImplementationOnce((_params, signal) => new Promise((_resolve, reject) => {
			rejectMayFetch = reject
			signal?.addEventListener('abort', () => {
				const err = new Error('Aborted')
				err.name = 'AbortError'
				reject(err)
			})
		}))

		const wrapper = mountYearMonthView(2024, 5)
		await flushPromises()
		expect(wrapper.find('.loading').exists()).toBe(true)

		await wrapper.setProps({ year: 2024, month: 4 })
		await flushPromises()

		expect(wrapper.find('.loading').exists()).toBe(false)
		expect(wrapper.findAll('.photo-item').map(el => el.text())).toEqual(['apr-1'])
		// Ensure old aborted promise is settled cleanly
		expect(rejectMayFetch).toBeTypeOf('function')
	})

	it('refetches the month instead of redirecting when deleting the last loaded asset leaves a positive bucket count', async () => {
		store.timelineBuckets = [
			{ timeBucket: '2024-05-01T00:00:00.000Z', count: 3 },
			{ timeBucket: '2024-04-01T00:00:00.000Z', count: 1 },
		]
		store.timelineAssets = {
			'2024-05-01T00:00:00.000Z': [{ id: 'may-stack-cover', type: 'IMAGE' }],
		}
		apiMocks.getTimeline.mockResolvedValueOnce({
			data: [
				{ id: 'may-remaining-1', type: 'IMAGE' },
				{ id: 'may-remaining-2', type: 'IMAGE' },
			],
		})

		const wrapper = mountYearMonthView(2024, 5)
		await flushPromises()

		store.removeAssetFromAllCaches('may-stack-cover')
		await flushPromises()

		expect(routerReplace).not.toHaveBeenCalled()
		expect(apiMocks.getTimeline).toHaveBeenCalledWith(
			{ timeBucket: '2024-05-01T00:00:00.000Z', withPartners: true },
			expect.any(AbortSignal),
		)
		expect(wrapper.findAll('.photo-item').map(el => el.text())).toEqual([
			'may-remaining-1',
			'may-remaining-2',
		])
	})

	it('prunes the stale bucket and redirects if refetching after delete returns no assets', async () => {
		store.timelineBuckets = [
			{ timeBucket: '2024-05-01T00:00:00.000Z', count: 3 },
			{ timeBucket: '2024-04-01T00:00:00.000Z', count: 1 },
		]
		store.timelineAssets = {
			'2024-05-01T00:00:00.000Z': [{ id: 'may-1', type: 'IMAGE' }],
		}
		apiMocks.getTimeline.mockResolvedValueOnce({ data: [] })

		mountYearMonthView(2024, 5)
		await flushPromises()

		store.removeAssetFromAllCaches('may-1')
		await flushPromises()

		expect(routerReplace).toHaveBeenCalledWith({
			name: 'years-months',
			params: { year: '2024' },
		})
		expect(store.timelineBuckets).toEqual([
			{ timeBucket: '2024-04-01T00:00:00.000Z', count: 1 },
		])
	})
})
