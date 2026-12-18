/** @vitest-environment jsdom */
import { reactive } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const apiMocks = vi.hoisted(() => ({
	getTimeline: vi.fn(),
	getMemories: vi.fn(),
	getThumbnailUrl: vi.fn(() => '/thumbnail'),
	getPartners: vi.fn(),
	getAlbums: vi.fn(),
	getAlbum: vi.fn(),
	getPeople: vi.fn(),
	getPersonThumbnailUrl: vi.fn(() => '/person-thumb'),
	getMapMarkers: vi.fn(),
	searchByLocation: vi.fn(),
	searchSmart: vi.fn(),
	searchFacets: vi.fn(),
	getSearchCameras: vi.fn(),
	getSearchFolders: vi.fn(),
	getSearchPlaces: vi.fn(),
	getSearchTags: vi.fn(),
	getExplore: vi.fn(),
	getMe: vi.fn(() => Promise.resolve({ data: { id: 'me' } })),
	getFolderContent: vi.fn(),
	saveAssetsToNextcloud: vi.fn(),
	downloadAssets: vi.fn(),
	addAssetsToAlbum: vi.fn(),
	removeAssetsFromAlbum: vi.fn(),
	updateAsset: vi.fn(),
	deleteAssets: vi.fn(),
	restoreAssets: vi.fn(),
	setAssetsVisibility: vi.fn(),
	isLockedAsset: vi.fn(() => false),
}))

vi.mock('../../src/services/api.js', () => apiMocks)
vi.mock('vue-router', () => ({
	useRoute: () => route,
	useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}))
vi.mock('../../src/components/Navigation.vue', () => ({ default: { template: '<div />' } }))
vi.mock('../../src/components/LightboxView.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@nextcloud/dialogs', () => ({
	showSuccess: vi.fn(),
	showError: vi.fn(),
	getFilePickerBuilder: vi.fn(),
	FilePickerClosed: class extends Error {},
}))
vi.mock('@nextcloud/initial-state', () => ({ loadState: () => ({}) }))
vi.mock('@nextcloud/l10n', () => ({
	translate: (_app, text, vars) => {
		if (!vars) return text
		return Object.entries(vars).reduce((acc, [key, value]) => acc.replaceAll(`{${key}}`, String(value)), text)
	},
	translatePlural: (_app, singular, plural, count) => (count === 1 ? singular : plural),
	getCanonicalLocale: () => 'en',
}))
vi.mock('../../src/services/storage.js', () => ({
	appStorage: { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() },
}))
vi.mock('@nextcloud/vue', () => ({
	NcContent: { template: '<div><slot /></div>' },
	NcAppContent: { template: '<div><slot /></div>' },
	NcButton: {
		props: ['disabled', 'variant'],
		emits: ['click'],
		template: '<button :disabled="disabled" @click="$emit(\'click\', $event)"><slot /></button>',
	},
	NcDialog: { template: '<div><slot /><slot name="actions" /></div>' },
	NcActions: {
		props: ['ariaLabel', 'forceMenu'],
		template: '<div class="nc-actions-stub" :aria-label="ariaLabel"><slot /></div>',
	},
	NcActionButton: {
		props: ['disabled', 'type'],
		emits: ['click'],
		template: '<button class="nc-action-button-stub" :disabled="disabled" @click="$emit(\'click\', $event)"><slot /></button>',
	},
	NcListItem: { template: '<div />' },
	NcEmptyContent: { template: '<div><slot /></div>' },
	NcLoadingIcon: { template: '<span />' },
	NcProgressBar: {
		props: ['value', 'size'],
		template: '<div class="nc-progress-bar" :data-value="value" />',
	},
	NcTextField: { template: '<input />' },
	NcPopover: { template: '<div><slot name="trigger" /><slot /></div>' },
	NcSelect: { template: '<div />' },
	NcChip: { template: '<span><slot /></span>' },
	NcDateTimePickerNative: { template: '<input />' },
	NcCheckboxRadioSwitch: {
		props: ['modelValue'],
		emits: ['update:modelValue'],
		template: '<input type="checkbox" :checked="modelValue" @change="$emit(\'update:modelValue\', $event.target.checked)">',
	},
}))

import App from '../../src/App.vue'
import SearchView from '../../src/components/SearchView.vue'
import { useImmichStore } from '../../src/store/immich.js'

let route
let wrapper

function mountApp() {
	wrapper = mount(App, {
		global: {
			stubs: { RouterView: true },
		},
	})
	return wrapper
}

beforeEach(() => {
	setActivePinia(createPinia())
	vi.clearAllMocks()
	apiMocks.getMe.mockResolvedValue({ data: { id: 'me' } })
	route = reactive({ name: 'timeline', params: {}, query: {}, fullPath: '/' })
})

afterEach(() => {
	wrapper?.unmount()
	wrapper = null
})

describe('toolbar Select entry button visibility', () => {
	it('shows Select in Search only when search results are loaded', async () => {
		const store = useImmichStore()
		route.name = 'search'
		route.fullPath = '/search'
		mountApp()

		expect(wrapper.find('.view-toolbar__select-btn').exists()).toBe(false)

		store.searchAssets = [{ id: 's1', ownerId: 'me' }]
		await wrapper.vm.$nextTick()

		expect(wrapper.find('.view-toolbar__select-btn').exists()).toBe(true)

		store.searchAssets = []
		await wrapper.vm.$nextTick()

		expect(wrapper.find('.view-toolbar__select-btn').exists()).toBe(false)
	})

	it('shows Select in Folders only when direct files exist in the open folder', async () => {
		const store = useImmichStore()
		route.name = 'folders'
		route.fullPath = '/folders'
		mountApp()

		expect(wrapper.find('.view-toolbar__select-btn').exists()).toBe(false)

		// Subfolders alone must not enable Select
		store.folderSubdirs = [{ id: 'dir1', name: 'Vacation' }]
		await wrapper.vm.$nextTick()
		expect(wrapper.find('.view-toolbar__select-btn').exists()).toBe(false)

		store.folderAssets = [{ id: 'f1', ownerId: 'me' }]
		await wrapper.vm.$nextTick()
		expect(wrapper.find('.view-toolbar__select-btn').exists()).toBe(true)

		store.folderAssets = []
		await wrapper.vm.$nextTick()
		expect(wrapper.find('.view-toolbar__select-btn').exists()).toBe(false)
	})

	it.each(['timeline', 'favorites', 'archive', 'locked', 'trash', 'album-detail', 'person-detail', 'place-detail', 'partner-detail', 'memories'])(
		'shows Select in %s view',
		(routeName) => {
			route.name = routeName
			route.fullPath = `/${routeName}`
			mountApp()

			expect(wrapper.find('.view-toolbar__select-btn').exists()).toBe(true)
		},
	)

	it.each(['albums', 'people', 'map', 'explore', 'partners'])(
		'hides Select in non-photo %s view',
		(routeName) => {
			route.name = routeName
			route.fullPath = `/${routeName}`
			mountApp()

			expect(wrapper.find('.view-toolbar__select-btn').exists()).toBe(false)
		},
	)
})

describe('SearchView duplicate select-all removal', () => {
	it('does not render a local select-all button in SearchView meta row', async () => {
		const store = useImmichStore()
		apiMocks.searchSmart.mockReturnValue(new Promise(() => {}))
		wrapper = mount(SearchView, {
			props: { query: 'beach' },
			global: { stubs: { PhotoGrid: true } },
		})
		store.searchAssets = [{ id: 's1', ownerId: 'me', type: 'IMAGE' }]
		await wrapper.vm.$nextTick()

		expect(wrapper.find('.search-view__meta-row').exists()).toBe(true)
		expect(wrapper.find('.search-view__select-all').exists()).toBe(false)
	})
})

describe('Trash selection overflow menu', () => {
	it('renders overflow menu in Trash with Select all / Deselect all only', async () => {
		const store = useImmichStore()
		route.name = 'trash'
		route.fullPath = '/trash'
		store.currentUserId = 'me'
		// Put an asset in timeline too to prove Trash Select all stays scoped to Trash
		store.timelineBuckets = [{ timeBucket: '2026-01-01T00:00:00.000Z', count: 1 }]
		store.timelineAssets = { '2026-01-01T00:00:00.000Z': [{ id: 'tl-1', ownerId: 'me' }] }
		store.visibilityBuckets.trash = [{ timeBucket: '2026-02-01T00:00:00.000Z', count: 2 }]
		store.visibilityAssets.trash = {
			'2026-02-01T00:00:00.000Z': [
				{ id: 'tr-1', ownerId: 'me', isTrashed: true },
				{ id: 'tr-2', ownerId: 'me', isTrashed: true },
			],
		}
		store.enterSelectionMode()
		mountApp()

		const actionsMenu = wrapper.find('.nc-actions-stub')
		expect(actionsMenu.exists()).toBe(true)

		const actionButtons = actionsMenu.findAll('.nc-action-button-stub')
		expect(actionButtons.map(b => b.text().trim())).toEqual(['Select all'])

		await actionButtons[0].trigger('click')
		expect([...store.selectedAssetIds]).toEqual(['tr-1', 'tr-2'])
		expect(actionsMenu.findAll('.nc-action-button-stub').map(b => b.text().trim())).toEqual(['Deselect all'])

		await actionsMenu.find('.nc-action-button-stub').trigger('click')
		expect(store.selectedAssetIds.size).toBe(0)
		expect(store.isSelectionMode).toBe(true)
		expect(actionsMenu.findAll('.nc-action-button-stub').map(b => b.text().trim())).toEqual(['Select all'])
	})
})

describe('Select all / Deselect all across non-bucketed views', () => {
	function findSelectAllButton() {
		return wrapper.findAll('.nc-actions-stub .nc-action-button-stub')[0]
	}

	it('selects currently loaded Search results without auto-paginating further pages', async () => {
		const store = useImmichStore()
		route.name = 'search'
		route.fullPath = '/search?q=cat'
		store.currentUserId = 'me'
		store.searchAssets = [
			{ id: 's1', ownerId: 'me' },
			{ id: 's2', ownerId: 'me' },
		]
		store.searchNextPage = '2'
		store.enterSelectionMode()
		mountApp()

		expect(findSelectAllButton().text().trim()).toBe('Select all')

		await findSelectAllButton().trigger('click')
		expect([...store.selectedAssetIds]).toEqual(['s1', 's2'])
		expect(apiMocks.searchSmart).not.toHaveBeenCalled()
		expect(findSelectAllButton().text().trim()).toBe('Deselect all')

		await findSelectAllButton().trigger('click')
		expect(store.selectedAssetIds.size).toBe(0)
		expect(findSelectAllButton().text().trim()).toBe('Select all')
	})

	it('selects only direct files in Folders (not subfolders) and keeps edit permissions working', async () => {
		const store = useImmichStore()
		route.name = 'folders'
		route.fullPath = '/folders?path=/trips'
		store.currentUserId = 'me'
		store.folderSubdirs = [
			{ id: 'dir-1', name: '2025' },
			{ id: 'dir-2', name: '2026' },
		]
		store.folderAssets = [
			{ id: 'f1', ownerId: 'me' },
			{ id: 'f2', ownerId: 'me' },
		]
		store.enterSelectionMode()
		mountApp()

		await findSelectAllButton().trigger('click')
		expect([...store.selectedAssetIds]).toEqual(['f1', 'f2'])
		expect(store.selectedAssetsCanEdit).toBe(true)
		expect(findSelectAllButton().text().trim()).toBe('Deselect all')

		await findSelectAllButton().trigger('click')
		expect(store.selectedAssetIds.size).toBe(0)
		expect(findSelectAllButton().text().trim()).toBe('Select all')
	})

	it('selects all assets across Memories and toggles to Deselect all', async () => {
		const store = useImmichStore()
		route.name = 'memories'
		route.fullPath = '/memories'
		store.currentUserId = 'me'
		store.memories = [
			{ id: 'm1', assets: [{ id: 'a1', ownerId: 'me' }, { id: 'a2', ownerId: 'me' }] },
			{ id: 'm2', assets: [{ id: 'a2', ownerId: 'me' }, { id: 'a3', ownerId: 'me' }] },
		]
		store.enterSelectionMode()
		mountApp()

		await findSelectAllButton().trigger('click')
		expect([...store.selectedAssetIds]).toEqual(['a1', 'a2', 'a3'])
		expect(findSelectAllButton().text().trim()).toBe('Deselect all')

		await findSelectAllButton().trigger('click')
		expect(store.selectedAssetIds.size).toBe(0)
		expect(findSelectAllButton().text().trim()).toBe('Select all')
	})

	it('selects all assets in Place detail and toggles to Deselect all', async () => {
		const store = useImmichStore()
		route.name = 'place-detail'
		route.params = { field: 'city', value: 'Berlin' }
		route.fullPath = '/explore/city/Berlin'
		store.currentUserId = 'me'
		store.placeAssets = [
			{ id: 'p1', ownerId: 'me' },
			{ id: 'p2', ownerId: 'me' },
		]
		store.enterSelectionMode()
		mountApp()

		await findSelectAllButton().trigger('click')
		expect([...store.selectedAssetIds]).toEqual(['p1', 'p2'])
		expect(findSelectAllButton().text().trim()).toBe('Deselect all')

		await findSelectAllButton().trigger('click')
		expect(store.selectedAssetIds.size).toBe(0)
		expect(findSelectAllButton().text().trim()).toBe('Select all')
	})
})

describe('Select all / Deselect all across time-bucketed views', () => {
	function findSelectAllButton() {
		return wrapper.findAll('.nc-actions-stub .nc-action-button-stub')[0]
	}

	it('scopes Select all strictly to the active bucketed view and completes partial selections', async () => {
		const store = useImmichStore()
		route.name = 'favorites'
		route.fullPath = '/favorites'
		store.currentUserId = 'me'
		store.timelineBuckets = [{ timeBucket: '2026-01-01T00:00:00.000Z', count: 1 }]
		store.timelineAssets = { '2026-01-01T00:00:00.000Z': [{ id: 'tl-1', ownerId: 'me' }] }
		store.favoriteBuckets = [{ timeBucket: '2026-02-01T00:00:00.000Z', count: 2 }]
		store.favoriteAssets = {
			'2026-02-01T00:00:00.000Z': [
				{ id: 'fav-1', ownerId: 'me', isFavorite: true },
				{ id: 'fav-2', ownerId: 'me', isFavorite: true },
			],
		}
		store.enterSelectionMode()
		store.toggleAssetSelection('fav-1')
		mountApp()

		expect(findSelectAllButton().text().trim()).toBe('Select all')

		await findSelectAllButton().trigger('click')
		expect([...store.selectedAssetIds]).toEqual(['fav-1', 'fav-2'])
		expect(findSelectAllButton().text().trim()).toBe('Deselect all')

		await findSelectAllButton().trigger('click')
		expect(store.selectedAssetIds.size).toBe(0)
		expect(findSelectAllButton().text().trim()).toBe('Select all')
	})

	it('keeps label as Select all when unloaded buckets remain in a bucketed view', async () => {
		const store = useImmichStore()
		route.name = 'timeline'
		route.fullPath = '/'
		store.currentUserId = 'me'
		store.timelineBuckets = [
			{ timeBucket: '2026-02-01T00:00:00.000Z', count: 2 },
			{ timeBucket: '2026-01-01T00:00:00.000Z', count: 3 },
		]
		store.timelineAssets = {
			'2026-02-01T00:00:00.000Z': [
				{ id: 't1', ownerId: 'me' },
				{ id: 't2', ownerId: 'me' },
			],
		}
		store.enterSelectionMode()
		mountApp()

		await findSelectAllButton().trigger('click')
		expect([...store.selectedAssetIds]).toEqual(['t1', 't2'])
		// Bucket 2026-01 is still unloaded, so NOT all assets in the current view are selected yet
		expect(findSelectAllButton().text().trim()).toBe('Select all')
	})

	it('scopes partner-detail Select all strictly to the active partner', async () => {
		const store = useImmichStore()
		route.name = 'partner-detail'
		route.params = { id: 'partner-a' }
		route.fullPath = '/partners/partner-a'
		store.partnerBuckets = {
			'partner-a': [{ timeBucket: '2026-02-01T00:00:00.000Z', count: 1 }],
			'partner-b': [{ timeBucket: '2026-02-01T00:00:00.000Z', count: 1 }],
		}
		store.partnerAssets = {
			'partner-a': { '2026-02-01T00:00:00.000Z': [{ id: 'pa-1', ownerId: 'partner-a' }] },
			'partner-b': { '2026-02-01T00:00:00.000Z': [{ id: 'pb-1', ownerId: 'partner-b' }] },
		}
		store.enterSelectionMode()
		mountApp()

		await findSelectAllButton().trigger('click')
		expect([...store.selectedAssetIds]).toEqual(['pa-1'])
		expect(findSelectAllButton().text().trim()).toBe('Deselect all')
	})

	it('disables Select all when the current view has no selectable assets', () => {
		const store = useImmichStore()
		route.name = 'archive'
		route.fullPath = '/archive'
		store.visibilityBuckets.archive = []
		store.visibilityAssets.archive = {}
		store.enterSelectionMode()
		mountApp()

		expect(findSelectAllButton().attributes('disabled')).toBeDefined()
	})

	it.each([
		{
			name: 'archive',
			setup: (store) => {
				route.name = 'archive'
				route.fullPath = '/archive'
				store.visibilityBuckets.archive = [{ timeBucket: '2026-03-01T00:00:00.000Z', count: 1 }]
				store.visibilityAssets.archive = { '2026-03-01T00:00:00.000Z': [{ id: 'arc-1', ownerId: 'me', visibility: 'archive' }] }
			},
			expected: ['arc-1'],
		},
		{
			name: 'locked',
			setup: (store) => {
				route.name = 'locked'
				route.fullPath = '/locked'
				store.visibilityBuckets.locked = [{ timeBucket: '2026-03-01T00:00:00.000Z', count: 1 }]
				store.visibilityAssets.locked = { '2026-03-01T00:00:00.000Z': [{ id: 'loc-1', ownerId: 'me', visibility: 'locked' }] }
			},
			expected: ['loc-1'],
		},
		{
			name: 'album-detail',
			setup: (store) => {
				route.name = 'album-detail'
				route.params = { id: 'alb-1' }
				route.fullPath = '/albums/alb-1'
				store.currentAlbumId = 'alb-1'
				store.albumBuckets = [{ timeBucket: '2026-03-01T00:00:00.000Z', count: 1 }]
				store.albumBucketAssets = { '2026-03-01T00:00:00.000Z': [{ id: 'alb-a1', ownerId: 'me' }] }
			},
			expected: ['alb-a1'],
		},
		{
			name: 'person-detail',
			setup: (store) => {
				route.name = 'person-detail'
				route.params = { id: 'per-1' }
				route.fullPath = '/people/per-1'
				store.currentPersonId = 'per-1'
				store.personBuckets = [{ timeBucket: '2026-03-01T00:00:00.000Z', count: 1 }]
				store.personBucketAssets = { '2026-03-01T00:00:00.000Z': [{ id: 'per-a1', ownerId: 'me' }] }
			},
			expected: ['per-a1'],
		},
	])('selects and deselects loaded assets in $name view', async ({ setup, expected }) => {
		const store = useImmichStore()
		store.currentUserId = 'me'
		setup(store)
		store.enterSelectionMode()
		mountApp()

		await findSelectAllButton().trigger('click')
		expect([...store.selectedAssetIds]).toEqual(expected)
		expect(findSelectAllButton().text().trim()).toBe('Deselect all')

		await findSelectAllButton().trigger('click')
		expect(store.selectedAssetIds.size).toBe(0)
		expect(findSelectAllButton().text().trim()).toBe('Select all')
	})
})
