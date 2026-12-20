/** @vitest-environment jsdom */
/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const apiMocks = vi.hoisted(() => ({
	getTags: vi.fn(),
	searchSmart: vi.fn(),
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
	const fill = (text, vars = {}) => text.replace(/\{(\w+)\}/g, (_, key) => vars[key] ?? `{${key}}`)
	return {
		translate: (_app, text, vars) => fill(text, vars),
		translatePlural: (_app, one, many, count, vars) => fill(count === 1 ? one : many, vars),
	}
})
vi.mock('../../src/services/storage.js', () => ({
	appStorage: { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() },
}))
vi.mock('@nextcloud/vue', () => ({
	NcActions: {
		props: ['ariaLabel'],
		template: '<div class="nc-actions" :aria-label="ariaLabel"><slot /></div>',
	},
	NcActionButton: {
		emits: ['click'],
		template: '<button type="button" class="nc-action-button" @click="$emit(\'click\', $event)"><slot name="icon" /><slot /></button>',
	},
	NcBreadcrumb: {
		props: ['name', 'title'],
		emits: ['click'],
		template: '<button type="button" class="breadcrumb" :title="title" @click="$emit(\'click\')">{{ name }}</button>',
	},
	NcBreadcrumbs: { template: '<nav class="breadcrumbs"><slot /></nav>' },
	NcButton: {
		props: ['variant'],
		emits: ['click'],
		template: '<button type="button" @click="$emit(\'click\', $event)"><slot name="icon" /><slot /></button>',
	},
	NcEmptyContent: {
		props: ['name', 'description'],
		template: '<div class="empty">{{ name }}|{{ description }}<slot name="action" /></div>',
	},
	NcLoadingIcon: { template: '<i class="loading" />' },
}))

import TagDetailView from '../../src/components/TagDetailView.vue'
import { useImmichStore } from '../../src/store/immich.js'
import { useTagsStore } from '../../src/store/tags.js'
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

const sampleTags = [
	{ id: 't-travel', name: 'Travel', value: 'Travel', color: '#3b82f6', parentId: null },
	{ id: 't-2025', name: '2025', value: 'Travel/2025', color: null, parentId: 't-travel' },
	{ id: 't-japan', name: 'Japan', value: 'Travel/2025/Japan', color: '#ef4444', parentId: 't-2025' },
	{ id: 't-italy', name: 'Italy', value: 'Travel/2025/Italy', color: null, parentId: 't-2025' },
]

let store
let tagsStore
let wrapper

async function mountTagDetail(id = 't-2025', searchResponse = { items: [], nextPage: null }) {
	apiMocks.getTags.mockResolvedValueOnce({
		data: {
			tags: sampleTags,
			capabilities: { canCreate: false, canUpdate: false, canDelete: false, canTagAssets: false },
		},
	})
	apiMocks.searchSmart.mockResolvedValueOnce({ data: searchResponse })
	wrapper = mount(TagDetailView, {
		props: { id },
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
	tagsStore = useTagsStore()
	tagsStore.reset()
	apiMocks.getTags.mockReset()
	apiMocks.searchSmart.mockReset()
	routerPush.mockReset()
})

afterEach(() => {
	wrapper?.unmount()
	wrapper = null
})

describe('Tag detail store and viewSelection integration', () => {
	it('fetches paginated tag assets via metadata search, normalizes isImage, and integrates with viewSelection and caches', async () => {
		apiMocks.searchSmart.mockResolvedValueOnce({
			data: {
				items: [
					{ id: 'a1', type: 'IMAGE', isFavorite: false, ownerId: 'me' },
					{ id: 'a2', type: 'VIDEO', isFavorite: false, ownerId: 'me' },
				],
				nextPage: 'cursor:abc',
			},
		})

		await store.fetchTagAssets('t-japan')

		expect(apiMocks.searchSmart).toHaveBeenCalledWith('', 1, { tagId: 't-japan' })
		expect(store.currentTagId).toBe('t-japan')
		expect(store.tagAssets.map(a => ({ id: a.id, isImage: a.isImage }))).toEqual([
			{ id: 'a1', isImage: true },
			{ id: 'a2', isImage: false },
		])
		expect(store.tagNextPage).toBe('cursor:abc')

		const matchingRoute = { name: 'tag-detail', params: { id: 't-japan' } }
		const otherRoute = { name: 'tag-detail', params: { id: 't-other' } }
		expect(canShowSelectButton(matchingRoute, store)).toBe(true)
		expect(resolveCurrentViewSelection(matchingRoute, store).loadedAssetIds).toEqual(['a1', 'a2'])
		expect(resolveCurrentViewSelection(otherRoute, store).loadedAssetIds).toEqual([])

		// Ownership & cache sync
		store.currentUserId = 'me'
		store.selectAssets(['a1', 'a2'])
		expect(store.selectedAssetsCanEdit).toBe(true)

		store.patchAssetFavorite(['a1'], true)
		expect(store.allLoadedAssetsMap.a1.isFavorite).toBe(true)

		store.removeAssetFromAllCaches('a1')
		expect(store.tagAssets.map(a => a.id)).toEqual(['a2'])

		// Load more with cursor token + deduplication
		apiMocks.searchSmart.mockResolvedValueOnce({
			data: {
				items: [
					{ id: 'a2', type: 'VIDEO', ownerId: 'me' },
					{ id: 'a3', type: 'IMAGE', ownerId: 'me' },
				],
				nextPage: null,
			},
		})
		await store.fetchMoreTagAssets()
		expect(apiMocks.searchSmart).toHaveBeenLastCalledWith('', 'cursor:abc', { tagId: 't-japan' })
		expect(store.tagAssets.map(a => a.id)).toEqual(['a2', 'a3'])
		expect(store.tagNextPage).toBeNull()
	})
})

describe('TagDetailView', () => {
	it('renders hierarchical breadcrumbs (Tags > Parent > Child) with clickable ancestors', async () => {
		await mountTagDetail('t-japan', { items: [{ id: 'a1', type: 'IMAGE' }], nextPage: null })

		const crumbs = wrapper.findAll('.breadcrumb')
		expect(crumbs.map(c => c.text())).toEqual(['Tags', 'Travel', '2025', 'Japan'])

		// Click root "Tags" crumb -> navigates to tags overview
		await crumbs[0].trigger('click')
		expect(routerPush).toHaveBeenCalledWith({ name: 'tags' })

		// Click ancestor "Travel" crumb -> navigates to /tags/t-travel
		await crumbs[1].trigger('click')
		expect(routerPush).toHaveBeenCalledWith({ name: 'tag-detail', params: { id: 't-travel' } })

		// Click ancestor "2025" crumb -> navigates to /tags/t-2025
		await crumbs[2].trigger('click')
		expect(routerPush).toHaveBeenCalledWith({ name: 'tag-detail', params: { id: 't-2025' } })
	})

	it('renders direct child tags as clickable chips with optional subtle color dots', async () => {
		await mountTagDetail('t-2025', { items: [{ id: 'a1', type: 'IMAGE' }], nextPage: null })

		const chips = wrapper.findAll('.tag-detail__chip')
		// Sorted alphabetically: Italy (no color), Japan (#ef4444)
		expect(chips.map(c => c.text().trim())).toEqual(['Italy', 'Japan'])

		expect(chips[0].find('.tag-detail__chip-dot').exists()).toBe(false)
		expect(chips[1].find('.tag-detail__chip-dot').exists()).toBe(true)
		expect(chips[1].find('.tag-detail__chip-dot').attributes('style')).toContain('background-color')

		await chips[1].trigger('click')
		expect(routerPush).toHaveBeenCalledWith({ name: 'tag-detail', params: { id: 't-japan' } })
	})

	it('includes Open in Search in the header actions menu navigating to /search?tag=<id>', async () => {
		await mountTagDetail('t-2025', { items: [{ id: 'a1', type: 'IMAGE' }], nextPage: null })

		const searchBtn = wrapper.findAll('.nc-action-button').find(b => b.text().includes('Open in Search'))
		expect(searchBtn).toBeTruthy()
		await searchBtn.trigger('click')

		expect(routerPush).toHaveBeenCalledWith({ name: 'search', query: { tag: 't-2025' } })
	})

	it('paginates via Load more, handles load-more errors with retry, and opens the lightbox over loaded tag assets', async () => {
		await mountTagDetail('t-travel', {
			items: [{ id: 'a1', type: 'IMAGE' }, { id: 'a2', type: 'VIDEO' }],
			nextPage: '2',
		})

		expect(apiMocks.searchSmart).toHaveBeenCalledWith('', 1, { tagId: 't-travel' })
		expect(wrapper.findAll('.grid-asset').map(el => el.text())).toEqual(['a1', 'a2'])
		expect(wrapper.text()).toContain('2 photos')

		// First load-more fails: keeps loaded items and offers Try again
		apiMocks.searchSmart.mockRejectedValueOnce({
			response: { data: { error: 'Temporary timeout' } },
		})
		const loadMoreBtn = () => wrapper.findAll('button').find(b => b.text() === 'Load more')
		expect(loadMoreBtn()).toBeTruthy()
		await loadMoreBtn().trigger('click')
		await flushPromises()

		expect(apiMocks.searchSmart).toHaveBeenLastCalledWith('', '2', { tagId: 't-travel' })
		expect(wrapper.findAll('.grid-asset').map(el => el.text())).toEqual(['a1', 'a2'])
		expect(wrapper.find('[role="alert"]').text()).toContain('Temporary timeout')

		// Retry succeeds with overlapping + new item, ending pagination
		apiMocks.searchSmart.mockResolvedValueOnce({
			data: {
				items: [{ id: 'a2', type: 'VIDEO' }, { id: 'a3', type: 'IMAGE' }],
				nextPage: null,
			},
		})
		const retryBtn = wrapper.findAll('button').find(b => b.text() === 'Try again')
		await retryBtn.trigger('click')
		await flushPromises()

		expect(wrapper.findAll('.grid-asset').map(el => el.text())).toEqual(['a1', 'a2', 'a3'])
		expect(wrapper.text()).not.toContain('Load more')

		// Clicking a tile launches Lightbox over the loaded tag assets
		await wrapper.findAll('.grid-asset')[2].trigger('click')
		expect(store.lightbox.visible).toBe(true)
		expect(store.lightbox.currentIndex).toBe(2)
		expect(store.lightbox.assets.map(a => a.id)).toEqual(['a1', 'a2', 'a3'])
	})

	it('supports Select all, grid layout toggling, and reloading when the tag id prop changes', async () => {
		await mountTagDetail('t-travel', {
			items: [{ id: 'a1', type: 'IMAGE' }, { id: 'a2', type: 'IMAGE' }],
			nextPage: null,
		})

		await wrapper.find('button[aria-label="Select all photos"]').trigger('click')
		expect(store.isSelectionMode).toBe(true)
		expect([...store.selectedAssetIds]).toEqual(['a1', 'a2'])

		await wrapper.find('button[aria-label="Masonry grid"]').trigger('click')
		expect(store.gridLayout).toBe('masonry')
		expect(wrapper.find('.photo-grid-stub').attributes('data-layout')).toBe('masonry')

		// Switching to another tag reloads assets and updates breadcrumbs
		apiMocks.searchSmart.mockResolvedValueOnce({
			data: { items: [{ id: 'a9', type: 'IMAGE' }], nextPage: null },
		})
		await wrapper.setProps({ id: 't-japan' })
		await flushPromises()

		expect(apiMocks.searchSmart).toHaveBeenLastCalledWith('', 1, { tagId: 't-japan' })
		expect(wrapper.findAll('.breadcrumb').map(c => c.text())).toEqual(['Tags', 'Travel', '2025', 'Japan'])
		expect(wrapper.findAll('.grid-asset').map(el => el.text())).toEqual(['a9'])
	})

	it('renders empty states when a tag has no photos or does not exist', async () => {
		await mountTagDetail('t-italy', { items: [], nextPage: null })
		expect(wrapper.find('.empty').text()).toContain('No photos')
		expect(wrapper.find('.photo-grid-stub').exists()).toBe(false)

		apiMocks.searchSmart.mockResolvedValueOnce({ data: { items: [], nextPage: null } })
		await wrapper.setProps({ id: 't-missing' })
		await flushPromises()

		expect(wrapper.find('.empty').text()).toContain('Tag not found')
		const backBtn = wrapper.findAll('button').find(b => b.text().includes('Back to Tags'))
		await backBtn.trigger('click')
		expect(routerPush).toHaveBeenCalledWith({ name: 'tags' })
	})
})
