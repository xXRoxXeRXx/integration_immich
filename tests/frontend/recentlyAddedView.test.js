/** @vitest-environment jsdom */
/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiMocks = vi.hoisted(() => ({
	getRecentlyAdded: vi.fn(),
	getThumbnailUrl: id => `/thumb/${id}`,
	isLockedAsset: () => false,
}))
const routerPush = vi.hoisted(() => vi.fn())

vi.mock('../../src/services/api.js', () => apiMocks)
vi.mock('vue-router', () => ({
	useRouter: () => ({ push: routerPush }),
}))
vi.mock('@nextcloud/initial-state', () => ({ loadState: () => ({}) }))
vi.mock('@nextcloud/l10n', () => {
	const fill = (text, vars = {}) => text.replace(/\{(\w+)\}/g, (_, key) => vars[key])
	return {
		translate: (_app, text, vars) => fill(text, vars),
		translatePlural: (_app, one, many, count, vars) => fill(count === 1 ? one : many, vars),
	}
})
vi.mock('../../src/services/storage.js', () => ({
	appStorage: { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() },
}))
vi.mock('@nextcloud/vue', () => ({
	NcButton: {
		props: ['variant'],
		emits: ['click'],
		template: '<button type="button" @click="$emit(\'click\', $event)"><slot /></button>',
	},
	NcEmptyContent: {
		props: ['name', 'description'],
		template: '<div class="empty">{{ name }}|{{ description }}</div>',
	},
	NcLoadingIcon: { template: '<i class="loading" />' },
	NcBreadcrumbs: { template: '<nav class="breadcrumbs"><slot /></nav>' },
	NcBreadcrumb: {
		props: ['name'],
		emits: ['click'],
		template: '<button type="button" class="breadcrumb" @click="$emit(\'click\')">{{ name }}</button>',
	},
}))

import RecentlyAddedView from '../../src/components/RecentlyAddedView.vue'
import { useImmichStore } from '../../src/store/immich.js'
import { canShowSelectButton, resolveCurrentViewSelection } from '../../src/services/viewSelection.js'

const PhotoGridStub = {
	name: 'PhotoGrid',
	props: ['assets', 'selectable', 'layout'],
	emits: ['click'],
	template: `
		<div class="photo-grid-stub" :data-layout="layout" :data-selectable="String(selectable)">
			<button
				v-for="(asset, idx) in assets"
				:key="asset.id"
				type="button"
				class="grid-asset"
				@click="$emit('click', asset, idx)">
				{{ asset.id }}
			</button>
		</div>
	`,
}

let store

async function mountView(responseData = { items: [], nextPage: null }) {
	apiMocks.getRecentlyAdded.mockResolvedValueOnce({ data: responseData })
	const wrapper = mount(RecentlyAddedView, {
		global: {
			stubs: { PhotoGrid: PhotoGridStub },
		},
	})
	await flushPromises()
	return wrapper
}

beforeEach(() => {
	setActivePinia(createPinia())
	store = useImmichStore()
	apiMocks.getRecentlyAdded.mockReset()
	routerPush.mockReset()
})

describe('RecentlyAddedView', () => {
	it('loads page 1 on mount, normalizes video isImage, and renders assets in PhotoGrid', async () => {
		const wrapper = await mountView({
			items: [
				{ id: 'a1', type: 'IMAGE' },
				{ id: 'a2', type: 'VIDEO' },
			],
			nextPage: null,
		})

		expect(apiMocks.getRecentlyAdded).toHaveBeenCalledWith(1)
		expect(wrapper.findAll('.grid-asset').map(el => el.text())).toEqual(['a1', 'a2'])
		expect(store.recentlyAddedAssets.map(a => a.isImage)).toEqual([true, false])
		expect(wrapper.text()).toContain('2 photos')
		expect(wrapper.text()).not.toContain('Load more')
	})

	it('shows an empty state when no assets are returned', async () => {
		const wrapper = await mountView({ items: [], nextPage: null })

		expect(wrapper.find('.empty').text()).toContain('No photos')
		expect(wrapper.find('.photo-grid-stub').exists()).toBe(false)
	})

	it('shows an error state when the initial fetch fails', async () => {
		apiMocks.getRecentlyAdded.mockRejectedValueOnce({
			response: { data: { error: 'Immich unavailable' } },
		})
		const wrapper = mount(RecentlyAddedView, {
			global: { stubs: { PhotoGrid: PhotoGridStub } },
		})
		await flushPromises()

		expect(wrapper.find('.empty').text()).toContain('Error')
		expect(wrapper.find('.empty').text()).toContain('Immich unavailable')
	})

	it('loads more pages on button click, deduplicates assets, and retries after a load-more error', async () => {
		const wrapper = await mountView({
			items: [{ id: 'a1', type: 'IMAGE' }, { id: 'a2', type: 'IMAGE' }],
			nextPage: 'c:page2',
		})

		const loadMoreButton = () => wrapper.findAll('button').find(b => b.text() === 'Load more')
		expect(loadMoreButton()).toBeTruthy()

		// First load-more fails: keeps loaded items and offers Try again
		apiMocks.getRecentlyAdded.mockRejectedValueOnce({
			response: { data: { error: 'Temporary timeout' } },
		})
		await loadMoreButton().trigger('click')
		await flushPromises()

		expect(apiMocks.getRecentlyAdded).toHaveBeenLastCalledWith('c:page2')
		expect(wrapper.findAll('.grid-asset').map(el => el.text())).toEqual(['a1', 'a2'])
		expect(wrapper.find('[role="alert"]').text()).toContain('Temporary timeout')

		// Retry succeeds with an overlapping item and a new item, ending pagination
		apiMocks.getRecentlyAdded.mockResolvedValueOnce({
			data: {
				items: [{ id: 'a2', type: 'IMAGE' }, { id: 'a3', type: 'VIDEO' }],
				nextPage: null,
			},
		})
		const retryButton = wrapper.findAll('button').find(b => b.text() === 'Try again')
		await retryButton.trigger('click')
		await flushPromises()

		expect(wrapper.findAll('.grid-asset').map(el => el.text())).toEqual(['a1', 'a2', 'a3'])
		expect(store.recentlyAddedAssets[2].isImage).toBe(false)
		expect(wrapper.text()).not.toContain('Load more')
	})

	it('toggles between square grid and masonry layout', async () => {
		const wrapper = await mountView({
			items: [{ id: 'a1', type: 'IMAGE' }],
			nextPage: null,
		})

		expect(wrapper.find('.photo-grid-stub').attributes('data-layout')).toBe('grid')

		await wrapper.find('button[aria-label="Masonry grid"]').trigger('click')
		expect(store.gridLayout).toBe('masonry')
		expect(wrapper.find('.photo-grid-stub').attributes('data-layout')).toBe('masonry')

		await wrapper.find('button[aria-label="Square grid"]').trigger('click')
		expect(store.gridLayout).toBe('grid')
		expect(wrapper.find('.photo-grid-stub').attributes('data-layout')).toBe('grid')
	})

	it('opens the Lightbox with loaded assets at the clicked index', async () => {
		const wrapper = await mountView({
			items: [{ id: 'a1', type: 'IMAGE' }, { id: 'a2', type: 'IMAGE' }],
			nextPage: null,
		})

		await wrapper.findAll('.grid-asset')[1].trigger('click')

		expect(store.lightbox.visible).toBe(true)
		expect(store.lightbox.currentIndex).toBe(1)
		expect(store.lightbox.assets.map(a => a.id)).toEqual(['a1', 'a2'])
	})

	it('integrates with selection mode, favorite patching, cache removal, and viewSelection', async () => {
		const wrapper = await mountView({
			items: [{ id: 'a1', type: 'IMAGE', isFavorite: false }, { id: 'a2', type: 'IMAGE', isFavorite: false }],
			nextPage: null,
		})

		const route = { name: 'recently-added', params: {} }
		expect(canShowSelectButton(route, store)).toBe(true)
		expect(resolveCurrentViewSelection(route, store).loadedAssetIds).toEqual(['a1', 'a2'])

		await wrapper.find('button[aria-label="Select all photos"]').trigger('click')
		expect(store.isSelectionMode).toBe(true)
		expect([...store.selectedAssetIds]).toEqual(['a1', 'a2'])

		store.patchAssetFavorite(['a1'], true)
		expect(store.allLoadedAssetsMap.a1.isFavorite).toBe(true)

		store.removeAssetFromAllCaches('a1')
		expect(store.recentlyAddedAssets.map(a => a.id)).toEqual(['a2'])
	})

	it('navigates back to Explore when clicking the Explore breadcrumb', async () => {
		const wrapper = await mountView({ items: [], nextPage: null })

		await wrapper.findAll('.breadcrumb')[0].trigger('click')
		expect(routerPush).toHaveBeenCalledWith({ name: 'explore' })
	})
})
