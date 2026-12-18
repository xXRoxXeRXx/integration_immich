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
	getMapMarkers: vi.fn(),
	searchByLocation: vi.fn(),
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

const dialogMocks = vi.hoisted(() => ({
	showSuccess: vi.fn(),
	showError: vi.fn(),
	FilePickerClosed: class extends Error {},
}))

vi.mock('../../src/services/api.js', () => apiMocks)
vi.mock('vue-router', () => ({ useRoute: () => route }))
vi.mock('../../src/components/Navigation.vue', () => ({ default: { template: '<div />' } }))
vi.mock('../../src/components/LightboxView.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@nextcloud/dialogs', () => ({
	showSuccess: dialogMocks.showSuccess,
	showError: dialogMocks.showError,
	getFilePickerBuilder: vi.fn(),
	FilePickerClosed: dialogMocks.FilePickerClosed,
}))
vi.mock('@nextcloud/initial-state', () => ({ loadState: () => ({}) }))
vi.mock('@nextcloud/l10n', () => ({
	translate: (_app, text, vars = {}) =>
		text.replace(/\{(\w+)\}/g, (_, key) => (key in vars ? String(vars[key]) : `{${key}}`)),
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
		template: '<button :disabled="disabled" @click="$emit(\'click\', $event)"><slot name="icon" /><slot /></button>',
	},
	NcDialog: { template: '<div><slot /><slot name="actions" /></div>' },
	NcActions: {
		props: ['ariaLabel', 'forceMenu'],
		template: '<div class="nc-actions-stub" :aria-label="ariaLabel"><slot /></div>',
	},
	NcActionButton: {
		props: ['disabled', 'type'],
		emits: ['click'],
		template: '<button class="nc-action-button-stub" :disabled="disabled" @click="$emit(\'click\', $event)"><slot name="icon" /><slot /></button>',
	},
	NcListItem: { template: '<div />' },
	NcLoadingIcon: { template: '<span class="loading-icon" />' },
	NcProgressBar: {
		props: ['value', 'size'],
		template: '<div class="nc-progress-bar" :data-value="value" />',
	},
}))

import App from '../../src/App.vue'
import { useImmichStore } from '../../src/store/immich.js'

function createDeferred() {
	let resolve
	let reject
	const promise = new Promise((res, rej) => {
		resolve = res
		reject = rej
	})
	return { promise, resolve, reject }
}

let route
let wrapper

function mountApp(routeName = 'timeline', params = {}, fullPath = `/${routeName}`) {
	route = reactive({ name: routeName, params, fullPath })
	wrapper = mount(App, { global: { stubs: { RouterView: true } } })
	return wrapper
}

function findSelectAllButton() {
	return wrapper.findAll('.nc-action-button-stub').find(b =>
		b.text().includes('Select all') || b.text().includes('Deselect all'),
	)
}

beforeEach(() => {
	setActivePinia(createPinia())
	vi.clearAllMocks()
	apiMocks.getMe.mockResolvedValue({ data: { id: 'me' } })
})

afterEach(() => {
	wrapper?.unmount()
	wrapper = null
})

describe('Throttled bucket loading for Select all', () => {
	it('fetches unloaded buckets with bounded concurrency, reuses cached buckets, selects all assets, and toggles to Deselect all', async () => {
		const store = useImmichStore()
		store.currentUserId = 'me'
		store.timelineBuckets = [
			{ timeBucket: '2026-06-01T00:00:00.000Z', count: 1 },
			{ timeBucket: '2026-05-01T00:00:00.000Z', count: 1 },
			{ timeBucket: '2026-04-01T00:00:00.000Z', count: 1 },
			{ timeBucket: '2026-03-01T00:00:00.000Z', count: 1 },
			{ timeBucket: '2026-02-01T00:00:00.000Z', count: 1 },
			{ timeBucket: '2026-01-01T00:00:00.000Z', count: 1 },
		]
		// 2026-06 is already cached
		store.timelineAssets = {
			'2026-06-01T00:00:00.000Z': [{ id: 'a-06', ownerId: 'me' }],
		}
		store.enterSelectionMode()
		mountApp('timeline', {}, '/')

		let inFlight = 0
		let maxInFlight = 0
		const deferreds = new Map()
		apiMocks.getTimeline.mockImplementation((params) => {
			inFlight += 1
			maxInFlight = Math.max(maxInFlight, inFlight)
			const d = createDeferred()
			deferreds.set(params.timeBucket, d)
			return d.promise.finally(() => {
				inFlight -= 1
			})
		})

		await findSelectAllButton().trigger('click')
		await flushPromises()

		// Already-loaded bucket is selected immediately and never re-fetched
		expect([...store.selectedAssetIds]).toEqual(['a-06'])
		expect(deferreds.has('2026-06-01T00:00:00.000Z')).toBe(false)
		// Concurrency is bounded (at most 3 concurrent bucket requests for 5 unloaded buckets)
		expect(inFlight).toBeGreaterThan(0)
		expect(inFlight).toBeLessThanOrEqual(3)
		expect(apiMocks.getTimeline).toHaveBeenCalledTimes(inFlight)

		// Resolve buckets as they become active
		const bucketAssets = {
			'2026-05-01T00:00:00.000Z': [{ id: 'a-05', ownerId: 'me' }],
			'2026-04-01T00:00:00.000Z': [{ id: 'a-04', ownerId: 'me' }],
			'2026-03-01T00:00:00.000Z': [{ id: 'a-03', ownerId: 'me' }],
			'2026-02-01T00:00:00.000Z': [{ id: 'a-02', ownerId: 'me' }],
			'2026-01-01T00:00:00.000Z': [{ id: 'a-01', ownerId: 'me' }],
		}
		for (const tb of Object.keys(bucketAssets)) {
			while (!deferreds.has(tb)) {
				await flushPromises()
			}
			deferreds.get(tb).resolve({ data: bucketAssets[tb] })
			await flushPromises()
		}

		expect(maxInFlight).toBeLessThanOrEqual(3)
		expect(apiMocks.getTimeline).toHaveBeenCalledTimes(5)
		expect([...store.selectedAssetIds].sort()).toEqual(['a-01', 'a-02', 'a-03', 'a-04', 'a-05', 'a-06'])
		expect(findSelectAllButton().text().trim()).toBe('Deselect all')
	})

	it('shows a cancellable progress overlay with loaded/total months and removes it on completion', async () => {
		const store = useImmichStore()
		store.currentUserId = 'me'
		store.timelineBuckets = [
			{ timeBucket: '2026-03-01T00:00:00.000Z', count: 1 },
			{ timeBucket: '2026-02-01T00:00:00.000Z', count: 1 },
			{ timeBucket: '2026-01-01T00:00:00.000Z', count: 1 },
		]
		// 1 of 3 months already cached
		store.timelineAssets = {
			'2026-03-01T00:00:00.000Z': [{ id: 'a-03', ownerId: 'me' }],
		}
		store.enterSelectionMode()
		mountApp('timeline', {}, '/')

		const deferreds = new Map()
		apiMocks.getTimeline.mockImplementation((params) => {
			const d = createDeferred()
			deferreds.set(params.timeBucket, d)
			return d.promise
		})

		expect(wrapper.find('.batch-progress-overlay').exists()).toBe(false)

		await findSelectAllButton().trigger('click')
		await flushPromises()

		const overlay = wrapper.find('.batch-progress-overlay')
		expect(overlay.exists()).toBe(true)
		expect(overlay.text()).toContain('Loading months (1/3)')
		expect(overlay.find('.nc-progress-bar').attributes('data-value')).toBe('33')
		expect(overlay.find('.batch-progress-overlay__cancel').exists()).toBe(true)

		deferreds.get('2026-02-01T00:00:00.000Z').resolve({ data: [{ id: 'a-02', ownerId: 'me' }] })
		await flushPromises()

		expect(overlay.text()).toContain('Loading months (2/3)')
		expect(overlay.find('.nc-progress-bar').attributes('data-value')).toBe('67')

		deferreds.get('2026-01-01T00:00:00.000Z').resolve({ data: [{ id: 'a-01', ownerId: 'me' }] })
		await flushPromises()

		expect(wrapper.find('.batch-progress-overlay').exists()).toBe(false)
	})

	it('aborts pending requests on Cancel, closes the overlay, and keeps already-loaded buckets selected', async () => {
		const store = useImmichStore()
		store.currentUserId = 'me'
		store.timelineBuckets = [
			{ timeBucket: '2026-05-01T00:00:00.000Z', count: 1 },
			{ timeBucket: '2026-04-01T00:00:00.000Z', count: 1 },
			{ timeBucket: '2026-03-01T00:00:00.000Z', count: 1 },
			{ timeBucket: '2026-02-01T00:00:00.000Z', count: 1 },
			{ timeBucket: '2026-01-01T00:00:00.000Z', count: 1 },
		]
		store.timelineAssets = {
			'2026-05-01T00:00:00.000Z': [{ id: 'a-05', ownerId: 'me' }],
		}
		store.enterSelectionMode()
		mountApp('timeline', {}, '/')

		const signals = []
		const deferreds = new Map()
		apiMocks.getTimeline.mockImplementation((params, signal) => {
			signals.push(signal)
			const d = createDeferred()
			deferreds.set(params.timeBucket, d)
			signal?.addEventListener('abort', () => {
				const err = new Error('Canceled')
				err.name = 'AbortError'
				d.reject(err)
			})
			return d.promise
		})

		await findSelectAllButton().trigger('click')
		await flushPromises()

		// Resolve one unloaded bucket before cancelling
		deferreds.get('2026-04-01T00:00:00.000Z').resolve({ data: [{ id: 'a-04', ownerId: 'me' }] })
		await flushPromises()

		expect([...store.selectedAssetIds].sort()).toEqual(['a-04', 'a-05'])
		expect(wrapper.find('.batch-progress-overlay').text()).toContain('Loading months (2/5)')

		// Click Cancel while remaining buckets are in flight / queued
		await wrapper.find('.batch-progress-overlay__cancel').trigger('click')
		await flushPromises()

		expect(signals.length).toBeGreaterThan(0)
		expect(signals.every(s => s?.aborted === true)).toBe(true)
		expect(wrapper.find('.batch-progress-overlay').exists()).toBe(false)
		// Already-loaded months stay selected, and no error toast is shown on user cancel
		expect([...store.selectedAssetIds].sort()).toEqual(['a-04', 'a-05'])
		expect(store.isSelectionMode).toBe(true)
		expect(dialogMocks.showError).not.toHaveBeenCalled()
		expect(findSelectAllButton().text().trim()).toBe('Select all')
	})

	it('keeps succeeded buckets selected and reports failure count when individual buckets fail', async () => {
		const store = useImmichStore()
		store.currentUserId = 'me'
		store.timelineBuckets = [
			{ timeBucket: '2026-04-01T00:00:00.000Z', count: 1 },
			{ timeBucket: '2026-03-01T00:00:00.000Z', count: 1 },
			{ timeBucket: '2026-02-01T00:00:00.000Z', count: 1 },
			{ timeBucket: '2026-01-01T00:00:00.000Z', count: 1 },
		]
		store.timelineAssets = {
			'2026-04-01T00:00:00.000Z': [{ id: 'a-04', ownerId: 'me' }],
		}
		store.enterSelectionMode()
		mountApp('timeline', {}, '/')

		apiMocks.getTimeline.mockImplementation((params) => {
			if (params.timeBucket === '2026-03-01T00:00:00.000Z' || params.timeBucket === '2026-01-01T00:00:00.000Z') {
				return Promise.reject(new Error('502 Bad Gateway'))
			}
			return Promise.resolve({ data: [{ id: 'a-02', ownerId: 'me' }] })
		})

		await findSelectAllButton().trigger('click')
		await flushPromises()

		expect(apiMocks.getTimeline).toHaveBeenCalledTimes(3)
		expect([...store.selectedAssetIds].sort()).toEqual(['a-02', 'a-04'])
		expect(store.error).toBeNull()
		expect(wrapper.find('.batch-progress-overlay').exists()).toBe(false)
		expect(dialogMocks.showError).toHaveBeenCalledWith(
			'Could not load 2 month(s). Loaded months remain selected.',
		)
		expect(findSelectAllButton().text().trim()).toBe('Select all')
	})

	it('aborts in-flight bucket loading and removes the progress overlay on route change', async () => {
		const store = useImmichStore()
		store.currentUserId = 'me'
		store.timelineBuckets = [
			{ timeBucket: '2026-02-01T00:00:00.000Z', count: 1 },
			{ timeBucket: '2026-01-01T00:00:00.000Z', count: 1 },
		]
		store.timelineAssets = {}
		store.enterSelectionMode()
		mountApp('timeline', {}, '/')

		const signals = []
		const deferreds = new Map()
		apiMocks.getTimeline.mockImplementation((params, signal) => {
			signals.push(signal)
			const d = createDeferred()
			deferreds.set(params.timeBucket, d)
			return d.promise
		})

		await findSelectAllButton().trigger('click')
		await flushPromises()

		expect(wrapper.find('.batch-progress-overlay').exists()).toBe(true)
		expect(signals.length).toBe(2)
		expect(signals.every(s => s?.aborted === false)).toBe(true)

		// Navigate away to another view
		route.name = 'albums'
		route.fullPath = '/albums'
		await flushPromises()

		expect(signals.every(s => s?.aborted === true)).toBe(true)
		expect(wrapper.find('.batch-progress-overlay').exists()).toBe(false)
		expect(store.selectedAssetIds.size).toBe(0)
		expect(store.isSelectionMode).toBe(false)

		// Even if an old request resolves or rejects late, it must not mutate selection or show errors
		deferreds.get('2026-02-01T00:00:00.000Z').resolve({ data: [{ id: 'late-1', ownerId: 'me' }] })
		deferreds.get('2026-01-01T00:00:00.000Z').reject(new Error('late error'))
		await flushPromises()

		expect(store.selectedAssetIds.size).toBe(0)
		expect(dialogMocks.showError).not.toHaveBeenCalled()
	})

	it('aborts in-flight bucket loading and cleans up on unmount', async () => {
		const store = useImmichStore()
		store.currentUserId = 'me'
		store.timelineBuckets = [
			{ timeBucket: '2026-02-01T00:00:00.000Z', count: 1 },
		]
		store.timelineAssets = {}
		store.enterSelectionMode()
		mountApp('timeline', {}, '/')

		let capturedSignal = null
		const d = createDeferred()
		apiMocks.getTimeline.mockImplementation((_params, signal) => {
			capturedSignal = signal
			return d.promise
		})

		await findSelectAllButton().trigger('click')
		await flushPromises()

		expect(capturedSignal?.aborted).toBe(false)
		expect(wrapper.find('.batch-progress-overlay').exists()).toBe(true)

		wrapper.unmount()
		wrapper = null

		expect(capturedSignal?.aborted).toBe(true)

		d.reject(new Error('late failure after unmount'))
		await flushPromises()
		expect(dialogMocks.showError).not.toHaveBeenCalled()
	})

	it.each([
		{
			name: 'timeline',
			routeName: 'timeline',
			params: {},
			fullPath: '/',
			setup: (store) => {
				store.timelineBuckets = [
					{ timeBucket: '2026-02-01T00:00:00.000Z', count: 1 },
					{ timeBucket: '2026-01-01T00:00:00.000Z', count: 1 },
				]
				store.timelineAssets = {
					'2026-02-01T00:00:00.000Z': [{ id: 'tl-cached', ownerId: 'me' }],
				}
			},
			expectedParams: { timeBucket: '2026-01-01T00:00:00.000Z', withPartners: true },
			fetchedAsset: { id: 'tl-fetched', ownerId: 'me' },
			expectedSelected: ['tl-cached', 'tl-fetched'],
		},
		{
			name: 'favorites',
			routeName: 'favorites',
			params: {},
			fullPath: '/favorites',
			setup: (store) => {
				store.favoriteBuckets = [
					{ timeBucket: '2026-02-01T00:00:00.000Z', count: 1 },
					{ timeBucket: '2026-01-01T00:00:00.000Z', count: 1 },
				]
				store.favoriteAssets = {
					'2026-02-01T00:00:00.000Z': [{ id: 'fav-cached', ownerId: 'me', isFavorite: true }],
				}
			},
			expectedParams: { isFavorite: true, timeBucket: '2026-01-01T00:00:00.000Z' },
			fetchedAsset: { id: 'fav-fetched', ownerId: 'me', isFavorite: true },
			expectedSelected: ['fav-cached', 'fav-fetched'],
		},
		{
			name: 'archive',
			routeName: 'archive',
			params: {},
			fullPath: '/archive',
			setup: (store) => {
				store.visibilityBuckets.archive = [
					{ timeBucket: '2026-02-01T00:00:00.000Z', count: 1 },
					{ timeBucket: '2026-01-01T00:00:00.000Z', count: 1 },
				]
				store.visibilityAssets.archive = {
					'2026-02-01T00:00:00.000Z': [{ id: 'arc-cached', ownerId: 'me', visibility: 'archive' }],
				}
			},
			expectedParams: { visibility: 'archive', timeBucket: '2026-01-01T00:00:00.000Z' },
			fetchedAsset: { id: 'arc-fetched', ownerId: 'me', visibility: 'archive' },
			expectedSelected: ['arc-cached', 'arc-fetched'],
		},
		{
			name: 'locked',
			routeName: 'locked',
			params: {},
			fullPath: '/locked',
			setup: (store) => {
				store.visibilityBuckets.locked = [
					{ timeBucket: '2026-02-01T00:00:00.000Z', count: 1 },
					{ timeBucket: '2026-01-01T00:00:00.000Z', count: 1 },
				]
				store.visibilityAssets.locked = {
					'2026-02-01T00:00:00.000Z': [{ id: 'loc-cached', ownerId: 'me', visibility: 'locked' }],
				}
			},
			expectedParams: { visibility: 'locked', locked: '1', timeBucket: '2026-01-01T00:00:00.000Z' },
			fetchedAsset: { id: 'loc-fetched', ownerId: 'me' },
			expectedSelected: ['loc-cached', 'loc-fetched'],
		},
		{
			name: 'trash',
			routeName: 'trash',
			params: {},
			fullPath: '/trash',
			setup: (store) => {
				store.visibilityBuckets.trash = [
					{ timeBucket: '2026-02-01T00:00:00.000Z', count: 1 },
					{ timeBucket: '2026-01-01T00:00:00.000Z', count: 1 },
				]
				store.visibilityAssets.trash = {
					'2026-02-01T00:00:00.000Z': [{ id: 'tr-cached', ownerId: 'me', isTrashed: true }],
				}
			},
			expectedParams: { isTrashed: 'true', timeBucket: '2026-01-01T00:00:00.000Z' },
			fetchedAsset: { id: 'tr-fetched', ownerId: 'me' },
			expectedSelected: ['tr-cached', 'tr-fetched'],
		},
		{
			name: 'album-detail',
			routeName: 'album-detail',
			params: { id: 'alb-1' },
			fullPath: '/albums/alb-1',
			setup: (store) => {
				store.currentAlbumId = 'alb-1'
				store.albumBuckets = [
					{ timeBucket: '2026-02-01T00:00:00.000Z', count: 1 },
					{ timeBucket: '2026-01-01T00:00:00.000Z', count: 1 },
				]
				store.albumBucketAssets = {
					'2026-02-01T00:00:00.000Z': [{ id: 'alb-cached', ownerId: 'me' }],
				}
			},
			expectedParams: { albumId: 'alb-1', timeBucket: '2026-01-01T00:00:00.000Z' },
			fetchedAsset: { id: 'alb-fetched', ownerId: 'me' },
			expectedSelected: ['alb-cached', 'alb-fetched'],
		},
		{
			name: 'person-detail',
			routeName: 'person-detail',
			params: { id: 'per-1' },
			fullPath: '/people/per-1',
			setup: (store) => {
				store.currentPersonId = 'per-1'
				store.personBuckets = [
					{ timeBucket: '2026-02-01T00:00:00.000Z', count: 1 },
					{ timeBucket: '2026-01-01T00:00:00.000Z', count: 1 },
				]
				store.personBucketAssets = {
					'2026-02-01T00:00:00.000Z': [{ id: 'per-cached', ownerId: 'me' }],
				}
			},
			expectedParams: { personId: 'per-1', timeBucket: '2026-01-01T00:00:00.000Z' },
			fetchedAsset: { id: 'per-fetched', ownerId: 'me' },
			expectedSelected: ['per-cached', 'per-fetched'],
		},
		{
			name: 'partner-detail',
			routeName: 'partner-detail',
			params: { id: 'partner-1' },
			fullPath: '/partners/partner-1',
			setup: (store) => {
				store.currentPartnerId = 'partner-1'
				store.partnerBuckets = {
					'partner-1': [
						{ timeBucket: '2026-02-01T00:00:00.000Z', count: 1 },
						{ timeBucket: '2026-01-01T00:00:00.000Z', count: 1 },
					],
				}
				store.partnerAssets = {
					'partner-1': {
						'2026-02-01T00:00:00.000Z': [{ id: 'part-cached', ownerId: 'partner-1' }],
					},
				}
			},
			expectedParams: { userId: 'partner-1', timeBucket: '2026-01-01T00:00:00.000Z' },
			fetchedAsset: { id: 'part-fetched', ownerId: 'partner-1' },
			expectedSelected: ['part-cached', 'part-fetched'],
		},
	])('fetches unloaded buckets and toggles to Deselect all in $name view', async ({
		routeName,
		params,
		fullPath,
		setup,
		expectedParams,
		fetchedAsset,
		expectedSelected,
	}) => {
		const store = useImmichStore()
		store.currentUserId = 'me'
		setup(store)
		store.enterSelectionMode()
		mountApp(routeName, params, fullPath)

		apiMocks.getTimeline.mockResolvedValueOnce({ data: [fetchedAsset] })

		await findSelectAllButton().trigger('click')
		await flushPromises()

		expect(apiMocks.getTimeline).toHaveBeenCalledTimes(1)
		expect(apiMocks.getTimeline).toHaveBeenCalledWith(expectedParams, expect.any(AbortSignal))
		expect([...store.selectedAssetIds].sort()).toEqual(expectedSelected.sort())
		expect(findSelectAllButton().text().trim()).toBe('Deselect all')
		expect(wrapper.find('.batch-progress-overlay').exists()).toBe(false)
	})

	it('stops cleanly without generic error when Locked Folder session expires (HTTP 423)', async () => {
		const store = useImmichStore()
		store.currentUserId = 'me'
		store.visibilityBuckets.locked = [
			{ timeBucket: '2026-02-01T00:00:00.000Z', count: 1 },
			{ timeBucket: '2026-01-01T00:00:00.000Z', count: 1 },
		]
		store.visibilityAssets.locked = {}
		store.enterSelectionMode()
		mountApp('locked', {}, '/locked')

		const err423 = new Error('Locked')
		err423.response = { status: 423, data: { error: 'Locked' } }
		apiMocks.getTimeline.mockRejectedValue(err423)

		await findSelectAllButton().trigger('click')
		await flushPromises()

		expect(store.lockedFolderNeedsUnlock).toBe(true)
		expect(wrapper.find('.batch-progress-overlay').exists()).toBe(false)
		expect(dialogMocks.showError).not.toHaveBeenCalled()
	})

	it('keeps Deselect all after distant buckets are evicted from store cache and switches back to Select all if one asset is deselected', async () => {
		const store = useImmichStore()
		store.currentUserId = 'me'
		store.timelineBuckets = [
			{ timeBucket: '2026-03-01T00:00:00.000Z', count: 1 },
			{ timeBucket: '2026-02-01T00:00:00.000Z', count: 1 },
			{ timeBucket: '2026-01-01T00:00:00.000Z', count: 1 },
		]
		store.timelineAssets = {
			'2026-03-01T00:00:00.000Z': [{ id: 'a-03', ownerId: 'me' }],
		}
		store.enterSelectionMode()
		mountApp('timeline', {}, '/')

		apiMocks.getTimeline.mockImplementation((params) => {
			if (params.timeBucket === '2026-02-01T00:00:00.000Z') {
				return Promise.resolve({ data: [{ id: 'a-02', ownerId: 'me' }] })
			}
			return Promise.resolve({ data: [{ id: 'a-01', ownerId: 'me' }] })
		})

		await findSelectAllButton().trigger('click')
		await flushPromises()

		expect([...store.selectedAssetIds].sort()).toEqual(['a-01', 'a-02', 'a-03'])
		expect(findSelectAllButton().text().trim()).toBe('Deselect all')

		// Simulate evictDistantBuckets evicting an off-screen bucket after scrolling
		delete store.timelineAssets['2026-01-01T00:00:00.000Z']
		await flushPromises()

		// All assets in the view are still selected, so the menu must stay "Deselect all"
		expect(findSelectAllButton().text().trim()).toBe('Deselect all')

		// Deselecting a single asset flips the menu back to "Select all"
		store.deselectAsset('a-02')
		await flushPromises()

		expect(findSelectAllButton().text().trim()).toBe('Select all')

		// Re-selecting that asset restores "Deselect all", and clicking Deselect all clears even evicted bucket IDs
		store.selectAssets(['a-02'])
		await flushPromises()
		expect(findSelectAllButton().text().trim()).toBe('Deselect all')

		await findSelectAllButton().trigger('click')
		await flushPromises()
		expect(store.selectedAssetIds.size).toBe(0)
		expect(findSelectAllButton().text().trim()).toBe('Select all')
	})
})
