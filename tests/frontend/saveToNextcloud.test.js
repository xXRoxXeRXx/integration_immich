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
	getMe: vi.fn().mockResolvedValue({ data: { id: 'me' } }),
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
	pick: vi.fn(),
	FilePickerClosed: class extends Error {},
}))

vi.mock('../../src/services/api.js', () => apiMocks)
vi.mock('vue-router', () => ({ useRoute: () => route }))
vi.mock('../../src/components/Navigation.vue', () => ({ default: { template: '<div />' } }))
vi.mock('../../src/components/LightboxView.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@nextcloud/dialogs', () => ({
	showSuccess: dialogMocks.showSuccess,
	showError: dialogMocks.showError,
	getFilePickerBuilder: vi.fn(() => ({
		setMultiSelect: vi.fn().mockReturnThis(),
		allowDirectories: vi.fn().mockReturnThis(),
		addButton: vi.fn().mockReturnThis(),
		build: vi.fn(() => ({ pick: dialogMocks.pick })),
	})),
	FilePickerClosed: dialogMocks.FilePickerClosed,
}))
vi.mock('@nextcloud/initial-state', () => ({ loadState: () => ({}) }))
vi.mock('@nextcloud/l10n', () => ({
	translate: (_app, text, vars = {}) =>
		text.replace(/\{(\w+)\}/g, (_, key) => (key in vars ? String(vars[key]) : `{${key}}`)),
	getCanonicalLocale: () => 'en',
}))
vi.mock('../../src/services/storage.js', () => ({
	appStorage: { getItem: () => null, setItem: vi.fn() },
}))
vi.mock('@nextcloud/vue', () => ({
	NcContent: { template: '<div><slot /></div>' },
	NcAppContent: { template: '<div><slot /></div>' },
	NcButton: {
		props: ['disabled', 'variant'],
		template: '<button :disabled="disabled"><slot name="icon" /><slot /></button>',
	},
	NcDialog: { template: '<div><slot /></div>' },
	NcActions: { template: '<div><slot /></div>' },
	NcActionButton: {
		props: ['disabled'],
		template: '<button :disabled="disabled"><slot name="icon" /><slot /></button>',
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

function mountApp(routeName = 'timeline') {
	route = reactive({ name: routeName, params: {}, fullPath: `/${routeName}` })
	wrapper = mount(App, { global: { stubs: { RouterView: true } } })
	return wrapper
}

function findSaveButton() {
	return wrapper.findAll('button').find(b => b.text().includes('Save to Nextcloud'))
}

beforeEach(() => {
	setActivePinia(createPinia())
	vi.clearAllMocks()
	apiMocks.getMe.mockResolvedValue({ data: { id: 'me' } })
	dialogMocks.pick.mockResolvedValue('/Photos/Export')
})

afterEach(() => {
	wrapper?.unmount()
	wrapper = null
})

describe('Chunked Save to Nextcloud', () => {
	it('sends one asset per request sequentially and removes each saved asset from selection immediately', async () => {
		const d1 = createDeferred()
		const d2 = createDeferred()
		const d3 = createDeferred()
		apiMocks.saveAssetsToNextcloud
			.mockReturnValueOnce(d1.promise)
			.mockReturnValueOnce(d2.promise)
			.mockReturnValueOnce(d3.promise)

		const store = useImmichStore()
		store.toggleAssetsSelection(['a1', 'a2', 'a3'])
		mountApp('timeline')

		await findSaveButton().trigger('click')
		await flushPromises()

		// Only the first asset should have been requested so far
		expect(apiMocks.saveAssetsToNextcloud).toHaveBeenCalledTimes(1)
		expect(apiMocks.saveAssetsToNextcloud).toHaveBeenNthCalledWith(1, ['a1'], '/Photos/Export', false)
		expect([...store.selectedAssetIds]).toEqual(['a1', 'a2', 'a3'])

		// Resolve first asset: immediately deselected and second asset starts
		d1.resolve({ data: { saved: 1, savedIds: ['a1'], failed: 0, errors: [] } })
		await flushPromises()

		expect([...store.selectedAssetIds]).toEqual(['a2', 'a3'])
		expect(apiMocks.saveAssetsToNextcloud).toHaveBeenCalledTimes(2)
		expect(apiMocks.saveAssetsToNextcloud).toHaveBeenNthCalledWith(2, ['a2'], '/Photos/Export', false)

		// Resolve second asset: immediately deselected and third asset starts
		d2.resolve({ data: { saved: 1, savedIds: ['a2'], failed: 0, errors: [] } })
		await flushPromises()

		expect([...store.selectedAssetIds]).toEqual(['a3'])
		expect(apiMocks.saveAssetsToNextcloud).toHaveBeenCalledTimes(3)
		expect(apiMocks.saveAssetsToNextcloud).toHaveBeenNthCalledWith(3, ['a3'], '/Photos/Export', false)

		// Resolve third asset: selection cleared and success notification shown
		d3.resolve({ data: { saved: 1, savedIds: ['a3'], failed: 0, errors: [] } })
		await flushPromises()

		expect(store.selectedAssetIds.size).toBe(0)
		expect(store.isSelectionMode).toBe(false)
		expect(dialogMocks.showSuccess).toHaveBeenCalledWith('3 file(s) saved to Nextcloud')
		expect(dialogMocks.showError).not.toHaveBeenCalled()
	})

	it('displays a cancellable progress overlay with completed/total count and removes it on completion', async () => {
		const d1 = createDeferred()
		const d2 = createDeferred()
		apiMocks.saveAssetsToNextcloud
			.mockReturnValueOnce(d1.promise)
			.mockReturnValueOnce(d2.promise)

		const store = useImmichStore()
		store.toggleAssetsSelection(['a1', 'a2'])
		mountApp('timeline')

		expect(wrapper.find('.batch-progress-overlay').exists()).toBe(false)

		await findSaveButton().trigger('click')
		await flushPromises()

		const overlay = wrapper.find('.batch-progress-overlay')
		expect(overlay.exists()).toBe(true)
		expect(overlay.text()).toContain('Saving to Nextcloud (0/2)')
		expect(overlay.text()).not.toContain('failed')
		expect(overlay.find('.nc-progress-bar').attributes('data-value')).toBe('0')
		expect(overlay.findAll('button').some(b => b.text().includes('Cancel'))).toBe(true)

		d1.resolve({ data: { saved: 1, savedIds: ['a1'], failed: 0, errors: [] } })
		await flushPromises()

		expect(overlay.text()).toContain('Saving to Nextcloud (1/2)')
		expect(overlay.find('.nc-progress-bar').attributes('data-value')).toBe('50')

		d2.resolve({ data: { saved: 1, savedIds: ['a2'], failed: 0, errors: [] } })
		await flushPromises()

		expect(wrapper.find('.batch-progress-overlay').exists()).toBe(false)
	})

	it('stops before the next asset when cancelled, removes the overlay, and leaves unsaved assets selected', async () => {
		const d1 = createDeferred()
		apiMocks.saveAssetsToNextcloud.mockReturnValueOnce(d1.promise)

		const store = useImmichStore()
		store.toggleAssetsSelection(['a1', 'a2', 'a3'])
		mountApp('timeline')

		await findSaveButton().trigger('click')
		await flushPromises()

		expect(apiMocks.saveAssetsToNextcloud).toHaveBeenCalledTimes(1)

		// Click Cancel on the progress overlay while asset 1 is in flight
		const cancelBtn = wrapper.find('.batch-progress-overlay__cancel')
		await cancelBtn.trigger('click')

		// Finish asset 1; loop must stop before requesting asset 2
		d1.resolve({ data: { saved: 1, savedIds: ['a1'], failed: 0, errors: [] } })
		await flushPromises()

		expect(apiMocks.saveAssetsToNextcloud).toHaveBeenCalledTimes(1)
		expect(wrapper.find('.batch-progress-overlay').exists()).toBe(false)
		expect([...store.selectedAssetIds]).toEqual(['a2', 'a3'])
		expect(store.isSelectionMode).toBe(true)
	})

	it('registers a beforeunload warning while saving and removes it on completion and unmount', async () => {
		function dispatchBeforeUnload() {
			const event = new Event('beforeunload', { cancelable: true })
			window.dispatchEvent(event)
			return event
		}

		// Completion lifecycle
		const d1 = createDeferred()
		apiMocks.saveAssetsToNextcloud.mockReturnValueOnce(d1.promise)

		const store = useImmichStore()
		store.toggleAssetsSelection(['a1'])
		mountApp('timeline')

		expect(dispatchBeforeUnload().defaultPrevented).toBe(false)

		await findSaveButton().trigger('click')
		await flushPromises()

		expect(dispatchBeforeUnload().defaultPrevented).toBe(true)

		d1.resolve({ data: { saved: 1, savedIds: ['a1'], failed: 0, errors: [] } })
		await flushPromises()

		expect(dispatchBeforeUnload().defaultPrevented).toBe(false)

		// Unmount lifecycle mid-save
		const d2 = createDeferred()
		apiMocks.saveAssetsToNextcloud.mockReturnValueOnce(d2.promise)
		store.toggleAssetsSelection(['a2', 'a3'])
		await flushPromises()

		await findSaveButton().trigger('click')
		await flushPromises()

		expect(dispatchBeforeUnload().defaultPrevented).toBe(true)

		wrapper.unmount()
		wrapper = null

		expect(dispatchBeforeUnload().defaultPrevented).toBe(false)

		// Resolving the in-flight request after unmount must not trigger asset a3
		d2.resolve({ data: { saved: 1, savedIds: ['a2'], failed: 0, errors: [] } })
		await flushPromises()

		expect(apiMocks.saveAssetsToNextcloud).toHaveBeenCalledTimes(2)
	})

	it('continues after individual asset failures (HTTP error or failed payload), shows failure count, and leaves failed assets selected', async () => {
		const d1 = createDeferred()
		const d2 = createDeferred()
		const d3 = createDeferred()
		const d4 = createDeferred()
		apiMocks.saveAssetsToNextcloud
			.mockReturnValueOnce(d1.promise)
			.mockReturnValueOnce(d2.promise)
			.mockReturnValueOnce(d3.promise)
			.mockReturnValueOnce(d4.promise)

		const store = useImmichStore()
		store.toggleAssetsSelection(['a1', 'a2', 'a3', 'a4'])
		mountApp('timeline')

		await findSaveButton().trigger('click')
		await flushPromises()

		// a1 succeeds
		d1.resolve({ data: { saved: 1, savedIds: ['a1'], failed: 0, errors: [] } })
		await flushPromises()
		expect([...store.selectedAssetIds]).toEqual(['a2', 'a3', 'a4'])

		// a2 fails via rejected HTTP 500 error (must NOT abort batch)
		d2.reject(Object.assign(new Error('Gateway Timeout'), { response: { status: 504 } }))
		await flushPromises()

		const overlay = wrapper.find('.batch-progress-overlay')
		expect(overlay.exists()).toBe(true)
		expect(overlay.text()).toContain('Saving to Nextcloud (2/4)')
		expect(overlay.text()).toContain('1 failed')
		expect([...store.selectedAssetIds]).toEqual(['a2', 'a3', 'a4'])
		expect(apiMocks.saveAssetsToNextcloud).toHaveBeenCalledTimes(3)
		expect(apiMocks.saveAssetsToNextcloud).toHaveBeenNthCalledWith(3, ['a3'], '/Photos/Export', false)

		// a3 fails via 200 OK with failed: 1
		d3.resolve({ data: { saved: 0, savedIds: [], failed: 1, errors: [{ id: 'a3', error: 'Failed to save asset' }] } })
		await flushPromises()

		expect(overlay.text()).toContain('Saving to Nextcloud (3/4)')
		expect(overlay.text()).toContain('2 failed')
		expect(apiMocks.saveAssetsToNextcloud).toHaveBeenCalledTimes(4)
		expect(apiMocks.saveAssetsToNextcloud).toHaveBeenNthCalledWith(4, ['a4'], '/Photos/Export', false)

		// a4 succeeds
		d4.resolve({ data: { saved: 1, savedIds: ['a4'], failed: 0, errors: [] } })
		await flushPromises()

		expect(wrapper.find('.batch-progress-overlay').exists()).toBe(false)
		expect([...store.selectedAssetIds]).toEqual(['a2', 'a3'])
		expect(store.isSelectionMode).toBe(true)
		expect(dialogMocks.showError).toHaveBeenCalledWith('2 saved, 2 failed')
		expect(dialogMocks.showSuccess).not.toHaveBeenCalled()
	})

	it('stops immediately on Locked Folder HTTP 423, keeps unsaved assets selected, cleans up, and shows unlock message', async () => {
		const err423 = Object.assign(new Error('Locked'), {
			response: { status: 423, data: { saved: 0, savedIds: [] } },
		})
		apiMocks.saveAssetsToNextcloud
			.mockResolvedValueOnce({ data: { saved: 1, savedIds: ['a1'], failed: 0, errors: [] } })
			.mockRejectedValueOnce(err423)

		const store = useImmichStore()
		store.toggleAssetsSelection(['a1', 'a2', 'a3'])
		mountApp('locked')

		await findSaveButton().trigger('click')
		await flushPromises()

		// Must stop immediately on 423 — a3 is never requested
		expect(apiMocks.saveAssetsToNextcloud).toHaveBeenCalledTimes(2)
		expect(apiMocks.saveAssetsToNextcloud).toHaveBeenNthCalledWith(1, ['a1'], '/Photos/Export', true)
		expect(apiMocks.saveAssetsToNextcloud).toHaveBeenNthCalledWith(2, ['a2'], '/Photos/Export', true)
		expect([...store.selectedAssetIds]).toEqual(['a2', 'a3'])
		expect(store.isSelectionMode).toBe(true)
		expect(store.lockedFolderNeedsUnlock).toBe(true)
		expect(wrapper.find('.batch-progress-overlay').exists()).toBe(false)

		const beforeUnload = new Event('beforeunload', { cancelable: true })
		window.dispatchEvent(beforeUnload)
		expect(beforeUnload.defaultPrevented).toBe(false)

		expect(dialogMocks.showError).toHaveBeenCalledWith(
			'1 file(s) saved, then the Locked Folder locked itself. Enter your PIN and save again to save the rest.',
		)
	})

	it('shows the immediate unlock message when Locked Folder returns 423 on the first asset', async () => {
		const err423 = Object.assign(new Error('Locked'), {
			response: { status: 423, data: {} },
		})
		apiMocks.saveAssetsToNextcloud.mockRejectedValueOnce(err423)

		const store = useImmichStore()
		store.toggleAssetsSelection(['a1', 'a2'])
		mountApp('locked')

		await findSaveButton().trigger('click')
		await flushPromises()

		expect(apiMocks.saveAssetsToNextcloud).toHaveBeenCalledTimes(1)
		expect([...store.selectedAssetIds]).toEqual(['a1', 'a2'])
		expect(store.lockedFolderNeedsUnlock).toBe(true)
		expect(dialogMocks.showError).toHaveBeenCalledWith(
			'The Locked Folder locked itself. Enter your PIN and save again.',
		)
	})

	it('immediately removes beforeunload listener and overlay on route change and suppresses stale toast when in-flight request settles', async () => {
		function dispatchBeforeUnload() {
			const event = new Event('beforeunload', { cancelable: true })
			window.dispatchEvent(event)
			return event
		}

		const d1 = createDeferred()
		apiMocks.saveAssetsToNextcloud.mockReturnValueOnce(d1.promise)

		const store = useImmichStore()
		store.toggleAssetsSelection(['a1', 'a2'])
		mountApp('timeline')

		await findSaveButton().trigger('click')
		await flushPromises()

		expect(wrapper.find('.batch-progress-overlay').exists()).toBe(true)
		expect(dispatchBeforeUnload().defaultPrevented).toBe(true)
		expect(apiMocks.saveAssetsToNextcloud).toHaveBeenCalledTimes(1)

		// Navigate away while the first save request is still in flight
		route.name = 'albums'
		route.fullPath = '/albums'
		await flushPromises()

		expect(dispatchBeforeUnload().defaultPrevented).toBe(false)
		expect(wrapper.find('.batch-progress-overlay').exists()).toBe(false)
		expect(store.selectedAssetIds.size).toBe(0)
		expect(store.isSelectionMode).toBe(false)

		// User starts a new selection on the new route before the old request settles
		store.toggleAssetsSelection(['a1'])

		// In-flight request from the previous route finally resolves
		d1.resolve({ data: { saved: 1, savedIds: ['a1'], failed: 0, errors: [] } })
		await flushPromises()

		expect(apiMocks.saveAssetsToNextcloud).toHaveBeenCalledTimes(1)
		expect(wrapper.find('.batch-progress-overlay').exists()).toBe(false)
		expect([...store.selectedAssetIds]).toEqual(['a1'])
		expect(dialogMocks.showSuccess).not.toHaveBeenCalled()
		expect(dialogMocks.showError).not.toHaveBeenCalled()
	})
})
