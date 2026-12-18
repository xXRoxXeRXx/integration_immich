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
	getMe: vi.fn(),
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
	getFilePickerBuilder: vi.fn(),
	FilePickerClosed: class extends Error {},
}))

vi.mock('../../src/services/api.js', () => apiMocks)
vi.mock('vue-router', () => ({ useRoute: () => route }))
vi.mock('../../src/components/Navigation.vue', () => ({ default: { template: '<div />' } }))
vi.mock('../../src/components/LightboxView.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@nextcloud/dialogs', () => dialogMocks)
vi.mock('@nextcloud/initial-state', () => ({ loadState: () => ({}) }))
vi.mock('@nextcloud/l10n', () => ({
	translate: (_app, text, vars) => {
		if (!vars) return text
		return Object.entries(vars).reduce(
			(str, [key, value]) => str.replace(new RegExp(`\\{${key}\\}`, 'g'), String(value)),
			text,
		)
	},
	getCanonicalLocale: () => 'en',
}))
vi.mock('../../src/services/storage.js', () => ({
	appStorage: { getItem: () => null, setItem: vi.fn() },
}))
vi.mock('@nextcloud/vue', () => ({
	NcContent: { template: '<div><slot /></div>' },
	NcAppContent: { template: '<div><slot /></div>' },
	NcButton: {
		props: ['disabled', 'title', 'variant'],
		emits: ['click'],
		template: '<button :disabled="disabled" :title="title" @click="$emit(\'click\', $event)"><slot /></button>',
	},
	NcDialog: {
		props: ['name'],
		template: '<div class="nc-dialog" :data-name="name"><slot /><div class="nc-dialog__actions"><slot name="actions" /></div></div>',
	},
	NcActions: { template: '<div class="nc-actions"><slot /></div>' },
	NcActionButton: {
		props: ['disabled', 'title'],
		emits: ['click'],
		template: '<button class="nc-action-button" :disabled="disabled" :title="title" @click="$emit(\'click\', $event)"><slot /></button>',
	},
	NcListItem: {
		props: ['name'],
		emits: ['click'],
		template: '<button class="nc-list-item" @click="$emit(\'click\', $event)">{{ name }}</button>',
	},
	NcEmptyContent: { template: '<div><slot /></div>' },
	NcLoadingIcon: { template: '<span />' },
}))

import App from '../../src/App.vue'
import { useImmichStore } from '../../src/store/immich.js'

let route
let wrapper

function makeAssets(count, overrides = {}) {
	return Array.from({ length: count }, (_, i) => ({
		id: `asset-${i + 1}`,
		ownerId: 'me',
		isFavorite: false,
		visibility: 'timeline',
		...overrides,
	}))
}

function seedAndSelect(store, count, { bucket = '2026-01-01T00:00:00.000Z', overrides = {} } = {}) {
	const assets = makeAssets(count, overrides)
	store.currentUserId = 'me'
	store.timelineBuckets = [{ timeBucket: bucket, count: assets.length }]
	store.timelineAssets = { [bucket]: assets }
	store.selectedAssetIds = new Set(assets.map(a => a.id))
	store.isSelectionMode = true
	return assets
}

function mountApp() {
	return mount(App, {
		global: {
			stubs: { RouterView: true },
		},
	})
}

beforeEach(() => {
	setActivePinia(createPinia())
	vi.clearAllMocks()
	apiMocks.getMe.mockResolvedValue({ data: { id: 'me' } })
	route = reactive({ name: 'timeline', params: {}, fullPath: '/' })
})

afterEach(() => {
	wrapper?.unmount()
	wrapper = null
})

describe('Download (ZIP) 250-asset cap', () => {
	it('allows Download when 250 or fewer assets are selected', async () => {
		const store = useImmichStore()
		const assets = seedAndSelect(store, 250)
		apiMocks.downloadAssets.mockResolvedValue({
			data: new Blob(['zip']),
			headers: { 'content-disposition': 'attachment; filename="photos.zip"' },
		})
		const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock')
		const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
		const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

		wrapper = mountApp()
		await flushPromises()

		const desktopBtn = wrapper.find('.selection-actions-desktop button')
		const overflowBtn = wrapper.findAll('.nc-action-button').find(b => b.text().trim() === 'Download')

		expect(desktopBtn.attributes('disabled')).toBeUndefined()
		expect(overflowBtn.attributes('disabled')).toBeUndefined()
		expect(desktopBtn.attributes('title')).toBeUndefined()
		expect(overflowBtn.attributes('title')).toBeUndefined()

		await desktopBtn.trigger('click')
		await flushPromises()

		expect(apiMocks.downloadAssets).toHaveBeenCalledTimes(1)
		expect(apiMocks.downloadAssets).toHaveBeenCalledWith(assets.map(a => a.id), false)
		expect(store.selectedAssetIds.size).toBe(0)

		createObjectURL.mockRestore()
		revokeObjectURL.mockRestore()
		clickSpy.mockRestore()
	})

	it('disables both Download controls with a Save to Nextcloud hint when more than 250 assets are selected', async () => {
		const store = useImmichStore()
		seedAndSelect(store, 251)

		wrapper = mountApp()
		await flushPromises()

		const desktopBtn = wrapper.find('.selection-actions-desktop button')
		const overflowBtn = wrapper.findAll('.nc-action-button').find(b => b.text().trim() === 'Download')

		expect(desktopBtn.attributes('disabled')).toBeDefined()
		expect(overflowBtn.attributes('disabled')).toBeDefined()
		expect(desktopBtn.attributes('title')).toContain('250')
		expect(desktopBtn.attributes('title')).toContain('Save to Nextcloud')
		expect(overflowBtn.attributes('title')).toContain('250')
		expect(overflowBtn.attributes('title')).toContain('Save to Nextcloud')

		await desktopBtn.trigger('click')
		await overflowBtn.trigger('click')
		await flushPromises()

		expect(apiMocks.downloadAssets).not.toHaveBeenCalled()
	})
})

describe('Bounded concurrency for toggling favorites', () => {
	it('limits concurrent updateAsset requests and updates local store state when adding favorites', async () => {
		const store = useImmichStore()
		const assets = seedAndSelect(store, 12, { overrides: { isFavorite: false } })

		let inFlight = 0
		let maxInFlight = 0
		const pending = []

		apiMocks.updateAsset.mockImplementation((id, payload) => {
			inFlight++
			maxInFlight = Math.max(maxInFlight, inFlight)
			return new Promise((resolve) => {
				pending.push({ id, payload, resolve })
			}).finally(() => {
				inFlight--
			})
		})

		wrapper = mountApp()
		await flushPromises()

		const favBtn = wrapper.findAll('.nc-action-button').find(b => b.text().trim() === 'Add to favorites')
		expect(favBtn).toBeDefined()

		const clickPromise = favBtn.trigger('click')
		await flushPromises()

		// Must not fire all 12 concurrently; should be bounded to 4–5
		expect(maxInFlight).toBeGreaterThanOrEqual(4)
		expect(maxInFlight).toBeLessThanOrEqual(5)
		expect(pending.length).toBeLessThanOrEqual(5)

		// Drain the pool wave by wave
		while (pending.length > 0) {
			const batch = pending.splice(0, pending.length)
			batch.forEach(item => item.resolve({ data: { id: item.id, ...item.payload } }))
			await flushPromises()
		}
		await clickPromise
		await flushPromises()

		expect(maxInFlight).toBeLessThanOrEqual(5)
		expect(apiMocks.updateAsset).toHaveBeenCalledTimes(12)
		for (const asset of assets) {
			expect(apiMocks.updateAsset).toHaveBeenCalledWith(asset.id, { isFavorite: true })
			expect(store.allLoadedAssetsMap[asset.id].isFavorite).toBe(true)
		}
		expect(dialogMocks.showSuccess).toHaveBeenCalledWith('12 asset(s) added to favorites')
		expect(store.selectedAssetIds.size).toBe(0)
	})

	it('bounds concurrency when removing favorites and patches store state accurately', async () => {
		const store = useImmichStore()
		const assets = seedAndSelect(store, 10, { overrides: { isFavorite: true } })

		let inFlight = 0
		let maxInFlight = 0
		apiMocks.updateAsset.mockImplementation(async () => {
			inFlight++
			maxInFlight = Math.max(maxInFlight, inFlight)
			await Promise.resolve()
			inFlight--
			return { data: {} }
		})

		wrapper = mountApp()
		await flushPromises()

		const favBtn = wrapper.findAll('.nc-action-button').find(b => b.text().trim() === 'Remove from favorites')
		expect(favBtn).toBeDefined()

		await favBtn.trigger('click')
		await flushPromises()

		expect(maxInFlight).toBeLessThanOrEqual(5)
		expect(apiMocks.updateAsset).toHaveBeenCalledTimes(10)
		for (const asset of assets) {
			expect(apiMocks.updateAsset).toHaveBeenCalledWith(asset.id, { isFavorite: false })
			expect(store.allLoadedAssetsMap[asset.id].isFavorite).toBe(false)
		}
		expect(dialogMocks.showSuccess).toHaveBeenCalledWith('10 asset(s) removed from favorites')
		expect(store.selectedAssetIds.size).toBe(0)
	})
})

describe('Chunked bulk mutations (500 IDs per sequential request)', () => {
	it('chunks Delete into sequential 500-ID batches while showing exact total count in confirmation dialog', async () => {
		const store = useImmichStore()
		const assets = seedAndSelect(store, 1200)

		const deferreds = []
		let activeCalls = 0
		let maxActiveCalls = 0
		apiMocks.deleteAssets.mockImplementation(() => {
			activeCalls++
			maxActiveCalls = Math.max(maxActiveCalls, activeCalls)
			return new Promise((resolve) => {
				deferreds.push(() => {
					activeCalls--
					resolve({ data: {} })
				})
			})
		})

		wrapper = mountApp()
		await flushPromises()

		const deleteBtn = wrapper.findAll('.nc-action-button').find(b => b.text().trim() === 'Delete')
		await deleteBtn.trigger('click')
		await flushPromises()

		const dialog = wrapper.find('.nc-dialog[data-name="Delete files"]')
		expect(dialog.exists()).toBe(true)
		expect(dialog.text()).toContain('1200')

		const confirmBtn = dialog.findAll('.nc-dialog__actions button').find(b => b.text().trim() === 'Delete')
		await confirmBtn.trigger('click')
		await flushPromises()

		// Only the first chunk should have been sent so far (sequential)
		expect(apiMocks.deleteAssets).toHaveBeenCalledTimes(1)
		expect(apiMocks.deleteAssets.mock.calls[0][0]).toHaveLength(500)
		expect(apiMocks.deleteAssets.mock.calls[0][1]).toBe(false)

		deferreds.shift()()
		await flushPromises()
		expect(apiMocks.deleteAssets).toHaveBeenCalledTimes(2)
		expect(apiMocks.deleteAssets.mock.calls[1][0]).toHaveLength(500)

		deferreds.shift()()
		await flushPromises()
		expect(apiMocks.deleteAssets).toHaveBeenCalledTimes(3)
		expect(apiMocks.deleteAssets.mock.calls[2][0]).toHaveLength(200)

		deferreds.shift()()
		await flushPromises()

		expect(maxActiveCalls).toBe(1)
		const sentIds = apiMocks.deleteAssets.mock.calls.flatMap(call => call[0])
		expect(sentIds).toEqual(assets.map(a => a.id))
		expect(dialogMocks.showSuccess).toHaveBeenCalledWith('1200 file(s) deleted')
		expect(store.selectedAssetIds.size).toBe(0)
	})

	it('chunks Archive and Unarchive into sequential 500-ID batches', async () => {
		const store = useImmichStore()
		const assets = seedAndSelect(store, 1200, { overrides: { visibility: 'timeline' } })

		let activeCalls = 0
		let maxActiveCalls = 0
		apiMocks.setAssetsVisibility.mockImplementation(async () => {
			activeCalls++
			maxActiveCalls = Math.max(maxActiveCalls, activeCalls)
			await Promise.resolve()
			activeCalls--
			return { data: {} }
		})

		wrapper = mountApp()
		await flushPromises()

		const archiveBtn = wrapper.findAll('.nc-action-button').find(b => b.text().trim() === 'Archive')
		await archiveBtn.trigger('click')
		await flushPromises()

		expect(maxActiveCalls).toBe(1)
		expect(apiMocks.setAssetsVisibility).toHaveBeenCalledTimes(3)
		expect(apiMocks.setAssetsVisibility.mock.calls.map(c => [c[0].length, c[1], c[2]])).toEqual([
			[500, 'archive', false],
			[500, 'archive', false],
			[200, 'archive', false],
		])
		expect(apiMocks.setAssetsVisibility.mock.calls.flatMap(c => c[0])).toEqual(assets.map(a => a.id))
		expect(dialogMocks.showSuccess).toHaveBeenCalledWith('1200 file(s) archived')
		expect(store.selectedAssetIds.size).toBe(0)

		// Now test Unarchive on archive route
		apiMocks.setAssetsVisibility.mockClear()
		dialogMocks.showSuccess.mockClear()
		route.name = 'archive'
		route.fullPath = '/archive'
		await flushPromises()

		const archivedAssets = makeAssets(600, { visibility: 'archive' })
		store.visibilityBuckets.archive = [{ timeBucket: '2026-01-01T00:00:00.000Z', count: 600 }]
		store.visibilityAssets.archive = { '2026-01-01T00:00:00.000Z': archivedAssets }
		store.selectedAssetIds = new Set(archivedAssets.map(a => a.id))
		store.isSelectionMode = true
		await flushPromises()

		const unarchiveBtn = wrapper.findAll('.nc-action-button').find(b => b.text().trim() === 'Unarchive')
		await unarchiveBtn.trigger('click')
		await flushPromises()

		expect(apiMocks.setAssetsVisibility).toHaveBeenCalledTimes(2)
		expect(apiMocks.setAssetsVisibility.mock.calls.map(c => [c[0].length, c[1], c[2]])).toEqual([
			[500, 'timeline', false],
			[100, 'timeline', false],
		])
		expect(dialogMocks.showSuccess).toHaveBeenCalledWith('600 file(s) unarchived')
	})

	it('chunks Move to Locked Folder (preserving exact confirmation count) and Move out of Locked Folder', async () => {
		const store = useImmichStore()
		seedAndSelect(store, 1200)
		apiMocks.setAssetsVisibility.mockResolvedValue({ data: {} })

		wrapper = mountApp()
		await flushPromises()

		const lockBtn = wrapper.findAll('.nc-action-button').find(b => b.text().trim() === 'Move to Locked Folder')
		await lockBtn.trigger('click')
		await flushPromises()

		const dialog = wrapper.find('.nc-dialog[data-name="Move to Locked Folder"]')
		expect(dialog.exists()).toBe(true)
		expect(dialog.text()).toContain('1200')

		const confirmBtn = dialog.findAll('.nc-dialog__actions button').find(b => b.text().trim() === 'Move to Locked Folder')
		await confirmBtn.trigger('click')
		await flushPromises()

		expect(apiMocks.setAssetsVisibility).toHaveBeenCalledTimes(3)
		expect(apiMocks.setAssetsVisibility.mock.calls.map(c => [c[0].length, c[1], c[2]])).toEqual([
			[500, 'locked', false],
			[500, 'locked', false],
			[200, 'locked', false],
		])
		expect(dialogMocks.showSuccess).toHaveBeenCalledWith('1200 file(s) moved to the Locked Folder')

		// Move out of Locked Folder on locked route
		apiMocks.setAssetsVisibility.mockClear()
		dialogMocks.showSuccess.mockClear()
		route.name = 'locked'
		route.fullPath = '/locked'
		await flushPromises()

		const lockedAssets = makeAssets(550, { visibility: 'locked' })
		store.visibilityBuckets.locked = [{ timeBucket: '2026-01-01T00:00:00.000Z', count: 550 }]
		store.visibilityAssets.locked = { '2026-01-01T00:00:00.000Z': lockedAssets }
		store.selectedAssetIds = new Set(lockedAssets.map(a => a.id))
		store.isSelectionMode = true
		await flushPromises()

		const unlockBtn = wrapper.findAll('.nc-action-button').find(b => b.text().trim() === 'Move out of Locked Folder')
		await unlockBtn.trigger('click')
		await flushPromises()

		expect(apiMocks.setAssetsVisibility).toHaveBeenCalledTimes(2)
		expect(apiMocks.setAssetsVisibility.mock.calls.map(c => [c[0].length, c[1], c[2]])).toEqual([
			[500, 'timeline', true],
			[50, 'timeline', true],
		])
		expect(dialogMocks.showSuccess).toHaveBeenCalledWith('550 file(s) moved out of the Locked Folder')
	})

	it('chunks Restore from trash into sequential 500-ID batches', async () => {
		const store = useImmichStore()
		route.name = 'trash'
		route.fullPath = '/trash'
		const trashedAssets = makeAssets(1050, { isTrashed: true })
		store.currentUserId = 'me'
		store.visibilityBuckets.trash = [{ timeBucket: '2026-01-01T00:00:00.000Z', count: 1050 }]
		store.visibilityAssets.trash = { '2026-01-01T00:00:00.000Z': trashedAssets }
		store.selectedAssetIds = new Set(trashedAssets.map(a => a.id))
		store.isSelectionMode = true

		apiMocks.restoreAssets.mockResolvedValue({ data: {} })

		wrapper = mountApp()
		await flushPromises()

		const restoreBtn = wrapper.findAll('.view-toolbar__selection-actions button').find(b => b.text().trim() === 'Restore')
		expect(restoreBtn).toBeDefined()
		await restoreBtn.trigger('click')
		await flushPromises()

		expect(apiMocks.restoreAssets).toHaveBeenCalledTimes(3)
		expect(apiMocks.restoreAssets.mock.calls.map(c => c[0].length)).toEqual([500, 500, 50])
		expect(apiMocks.restoreAssets.mock.calls.flatMap(c => c[0])).toEqual(trashedAssets.map(a => a.id))
		expect(dialogMocks.showSuccess).toHaveBeenCalledWith('1050 file(s) restored')
		expect(store.selectedAssetIds.size).toBe(0)
	})

	it('chunks Add to album into sequential 500-ID batches and aggregates results', async () => {
		const store = useImmichStore()
		const assets = seedAndSelect(store, 1100)
		apiMocks.getAlbums.mockResolvedValue({ data: [{ id: 'album-1', albumName: 'Vacation' }] })
		apiMocks.addAssetsToAlbum.mockImplementation(async (_albumId, ids) => ({
			data: ids.map(id => ({ id, success: true })),
		}))

		wrapper = mountApp()
		await flushPromises()

		const addToAlbumBtn = wrapper.findAll('.nc-action-button').find(b => b.text().trim() === 'Add to album')
		await addToAlbumBtn.trigger('click')
		await flushPromises()

		const albumItem = wrapper.find('.nc-list-item')
		await albumItem.trigger('click')
		await flushPromises()

		expect(apiMocks.addAssetsToAlbum).toHaveBeenCalledTimes(3)
		expect(apiMocks.addAssetsToAlbum.mock.calls.map(c => [c[0], c[1].length])).toEqual([
			['album-1', 500],
			['album-1', 500],
			['album-1', 100],
		])
		expect(apiMocks.addAssetsToAlbum.mock.calls.flatMap(c => c[1])).toEqual(assets.map(a => a.id))
		expect(dialogMocks.showSuccess).toHaveBeenCalledWith('1100 asset(s) added to album')
		expect(store.selectedAssetIds.size).toBe(0)
	})

	it('chunks Remove from album into sequential 500-ID batches and refetches album', async () => {
		const store = useImmichStore()
		route.name = 'album-detail'
		route.params = { id: 'album-1' }
		route.fullPath = '/albums/album-1'
		const assets = makeAssets(1150)
		store.currentUserId = 'me'
		store.currentAlbumDetailId = 'album-1'
		store.currentAlbum = { id: 'album-1', ownerId: 'me', assets }
		store.selectedAssetIds = new Set(assets.map(a => a.id))
		store.isSelectionMode = true

		apiMocks.removeAssetsFromAlbum.mockImplementation(async (_albumId, ids) => ({
			data: ids.map(id => ({ id, success: true })),
		}))
		apiMocks.getAlbum.mockResolvedValue({ data: { id: 'album-1', ownerId: 'me', assets: [] } })

		wrapper = mountApp()
		await flushPromises()

		const removeBtn = wrapper.findAll('.nc-action-button').find(b => b.text().trim() === 'Remove from album')
		expect(removeBtn).toBeDefined()
		await removeBtn.trigger('click')
		await flushPromises()

		expect(apiMocks.removeAssetsFromAlbum).toHaveBeenCalledTimes(3)
		expect(apiMocks.removeAssetsFromAlbum.mock.calls.map(c => [c[0], c[1].length])).toEqual([
			['album-1', 500],
			['album-1', 500],
			['album-1', 150],
		])
		expect(apiMocks.removeAssetsFromAlbum.mock.calls.flatMap(c => c[1])).toEqual(assets.map(a => a.id))
		expect(dialogMocks.showSuccess).toHaveBeenCalledWith('1150 asset(s) removed from album')
		expect(store.selectedAssetIds.size).toBe(0)
		expect(apiMocks.getAlbum).toHaveBeenCalledWith('album-1')
	})
})
