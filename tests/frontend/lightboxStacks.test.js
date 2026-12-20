/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * @vitest-environment jsdom
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { setActivePinia, createPinia } from 'pinia'
import { reactive } from 'vue'

// Mock route / router
const mockRoute = reactive({ name: 'timeline', params: {}, query: {} })
const mockRouterPush = vi.fn()
vi.mock('vue-router', () => ({
	useRoute: () => mockRoute,
	useRouter: () => ({ push: mockRouterPush }),
}))

// Capture registered hotkeys so tests can fire real keyboard combinations through the seam
const registeredHotKeys = []
vi.mock('@nextcloud/vue/composables/useHotKey', () => ({
	useHotKey: (key, callback, options = {}) => {
		registeredHotKeys.push({ key, callback, options })
		return () => {}
	},
}))

vi.mock('@nextcloud/vue/composables/useFormatDateTime', () => ({
	useFormatTime: () => ({ value: 'Jan 1, 2026' }),
}))

vi.mock('@nextcloud/l10n', () => ({
	translate: (_app, text, vars) => {
		if (!vars) return text
		return Object.entries(vars).reduce((acc, [k, v]) => acc.replace(`{${k}}`, String(v)), text)
	},
	getCanonicalLocale: () => 'en-US',
}))

const mockShowSuccess = vi.fn()
const mockShowError = vi.fn()
const mockPickerPick = vi.fn()
vi.mock('@nextcloud/dialogs', () => ({
	showSuccess: (...args) => mockShowSuccess(...args),
	showError: (...args) => mockShowError(...args),
	FilePickerClosed: class FilePickerClosed extends Error {},
	getFilePickerBuilder: () => ({
		setMultiSelect() { return this },
		allowDirectories() { return this },
		addButton() { return this },
		build: () => ({ pick: mockPickerPick }),
	}),
}))

vi.mock('@nextcloud/vue', () => ({
	NcButton: {
		props: ['variant'],
		template: '<button type="button" @click="$emit(\'click\', $event)"><slot /></button>',
	},
	NcDialog: {
		props: ['name'],
		template: '<div class="nc-dialog-stub"><slot /><div class="nc-dialog-actions"><slot name="actions" /></div></div>',
	},
	NcLoadingIcon: { template: '<span class="nc-loading-stub" />' },
	NcListItem: {
		props: ['name', 'active'],
		template: '<button type="button" class="nc-list-item-stub" :data-name="name" @click="$emit(\'click\', $event)">{{ name }}</button>',
	},
	NcTextField: {
		props: ['modelValue'],
		template: '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
	},
}))

vi.mock('@nextcloud/initial-state', () => ({
	loadState: () => ({}),
}))

vi.mock('../../src/services/storage.js', () => ({
	appStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
}))

// Mock API client boundary
const mockGetStack = vi.fn()
const mockUpdateStack = vi.fn()
const mockRemoveStackAsset = vi.fn()
const mockDeleteStack = vi.fn()
const mockGetAssetInfo = vi.fn()
const mockDownloadAssets = vi.fn()
const mockSaveAssetsToNextcloud = vi.fn()
const mockUpdateAsset = vi.fn()
const mockGetAlbums = vi.fn()
const mockAddAssetsToAlbum = vi.fn()
const mockDeleteAssets = vi.fn()

vi.mock('../../src/services/api.js', () => ({
	getStack: (...args) => mockGetStack(...args),
	updateStack: (...args) => mockUpdateStack(...args),
	removeStackAsset: (...args) => mockRemoveStackAsset(...args),
	deleteStack: (...args) => mockDeleteStack(...args),
	getAssetInfo: (...args) => mockGetAssetInfo(...args),
	downloadAssets: (...args) => mockDownloadAssets(...args),
	saveAssetsToNextcloud: (...args) => mockSaveAssetsToNextcloud(...args),
	updateAsset: (...args) => mockUpdateAsset(...args),
	getAlbums: (...args) => mockGetAlbums(...args),
	addAssetsToAlbum: (...args) => mockAddAssetsToAlbum(...args),
	createAlbum: vi.fn(),
	deleteAssets: (...args) => mockDeleteAssets(...args),
	restoreAssets: vi.fn(),
	getTags: vi.fn().mockResolvedValue({ data: { tags: [], capabilities: {} } }),
	upsertTags: vi.fn(),
	updateTag: vi.fn(),
	deleteTag: vi.fn(),
	tagAssets: vi.fn(),
	untagAssets: vi.fn(),
	getThumbnailUrl: (id) => `/thumb/${id}`,
	getPreviewUrl: (id) => `/preview/${id}`,
	getVideoUrl: (id) => `/video/${id}`,
	isLockedAsset: (asset) => asset?.visibility === 'locked',
}))

vi.mock('../../src/components/SharedLinkDialog.vue', () => ({
	default: { props: ['type', 'assetIds'], template: '<div class="shared-link-dialog-stub" />' },
}))

import LightboxView from '../../src/components/LightboxView.vue'
import { useImmichStore } from '../../src/store/immich.js'

function fireHotKey(key, { shift = false } = {}) {
	for (const entry of registeredHotKeys) {
		if (entry.key !== key) continue
		if (entry.options.shift !== undefined && Boolean(entry.options.shift) !== shift) continue
		entry.callback({ key, shiftKey: shift })
	}
}

function makeStackResponse(stackId = 'stack-1') {
	return {
		data: {
			id: stackId,
			primaryAssetId: 'a1',
			assets: [
				{
					id: 'a2',
					type: 'IMAGE',
					originalFileName: 'burst-2.raw',
					ownerId: 'u-me',
					isFavorite: false,
					visibility: 'timeline',
					exifInfo: { make: 'Sony', model: 'A7IV', fileSizeInByte: 25 * 1024 * 1024 },
				},
				{
					id: 'a1',
					type: 'IMAGE',
					originalFileName: 'burst-1.jpg',
					ownerId: 'u-me',
					isFavorite: false,
					visibility: 'timeline',
					exifInfo: { make: 'Sony', model: 'A7IV', fileSizeInByte: 5 * 1024 * 1024 },
				},
				{
					id: 'a3',
					type: 'IMAGE',
					originalFileName: 'burst-3.jpg',
					ownerId: 'u-me',
					isFavorite: true,
					visibility: 'timeline',
					exifInfo: { make: 'Sony', model: 'A7IV', fileSizeInByte: 4 * 1024 * 1024 },
				},
			],
		},
	}
}

describe('LightboxView stack browsing and actions (#264)', () => {
	const mountLightbox = () => mount(LightboxView, {
		global: { stubs: { Teleport: true, Transition: false } },
	})

	beforeEach(() => {
		setActivePinia(createPinia())
		registeredHotKeys.length = 0
		mockRoute.name = 'timeline'
		mockRouterPush.mockReset()
		mockShowSuccess.mockReset()
		mockShowError.mockReset()
		mockPickerPick.mockReset()
		mockGetStack.mockReset()
		mockUpdateStack.mockReset()
		mockRemoveStackAsset.mockReset()
		mockDeleteStack.mockReset()
		mockGetAssetInfo.mockReset()
		mockDownloadAssets.mockReset()
		mockSaveAssetsToNextcloud.mockReset()
		mockUpdateAsset.mockReset()
		mockGetAlbums.mockReset()
		mockAddAssetsToAlbum.mockReset()
		mockDeleteAssets.mockReset()

		mockGetAssetInfo.mockResolvedValue({ data: {} })
		global.URL.createObjectURL = vi.fn(() => 'blob:mock')
		global.URL.revokeObjectURL = vi.fn()
	})

	it('loads stack on demand and renders bottom thumbnail strip with primary asset first and marked', async () => {
		mockGetStack.mockResolvedValue(makeStackResponse('stack-1'))
		const store = useImmichStore()
		store.currentUserId = 'u-me'
		store.openLightbox([
			{ id: 'a1', ownerId: 'u-me', isImage: true, originalFileName: 'burst-1.jpg', stack: ['stack-1', 3] },
		], 0)

		const wrapper = mountLightbox()
		await flushPromises()

		expect(mockGetStack).toHaveBeenCalledTimes(1)
		expect(mockGetStack.mock.calls[0][0]).toBe('stack-1')

		const thumbs = wrapper.findAll('.ic-lb-stack-thumb')
		expect(thumbs).toHaveLength(3)
		// Primary asset a1 is ordered first even though Immich returned a2 first
		expect(thumbs[0].find('img').attributes('src')).toBe('/thumb/a1')
		expect(thumbs[0].classes()).toContain('ic-lb-stack-thumb--primary')
		expect(thumbs[0].classes()).toContain('ic-lb-stack-thumb--active')
		expect(thumbs[0].find('.ic-lb-stack-thumb__primary').exists()).toBe(true)
		expect(thumbs[1].find('img').attributes('src')).toBe('/thumb/a2')
		expect(thumbs[1].find('.ic-lb-stack-thumb__primary').exists()).toBe(false)
		expect(thumbs[2].find('img').attributes('src')).toBe('/thumb/a3')
	})

	it('does not fetch stack or render strip for non-stacked assets', async () => {
		const store = useImmichStore()
		store.currentUserId = 'u-me'
		store.openLightbox([
			{ id: 'solo-1', ownerId: 'u-me', isImage: true, originalFileName: 'solo.jpg', stack: null },
		], 0)

		const wrapper = mountLightbox()
		await flushPromises()

		expect(mockGetStack).not.toHaveBeenCalled()
		expect(wrapper.find('.ic-lb-stack-strip').exists()).toBe(false)
	})

	it('ignores stale in-flight stack responses on rapid outer navigation', async () => {
		let resolveFirst
		mockGetStack.mockImplementationOnce(() => new Promise(resolve => { resolveFirst = resolve }))

		const store = useImmichStore()
		store.currentUserId = 'u-me'
		store.openLightbox([
			{ id: 'a1', ownerId: 'u-me', isImage: true, originalFileName: 'burst-1.jpg', stack: ['stack-1', 3] },
			{ id: 'solo-2', ownerId: 'u-me', isImage: true, originalFileName: 'solo-2.jpg', stack: null },
		], 0)

		const wrapper = mountLightbox()
		await flushPromises()

		// Navigate to outer asset 2 before stack-1 resolves
		store.lightboxNext()
		await flushPromises()

		// Now resolve stale stack-1 response
		resolveFirst(makeStackResponse('stack-1'))
		await flushPromises()

		expect(wrapper.find('.ic-lb-stack-strip').exists()).toBe(false)
		expect(wrapper.find('.ic-lb-img').attributes('src')).toBe('/preview/solo-2')
	})

	it('switches stack members via click and Shift+Arrows while plain Arrows and prev/next navigate outer list', async () => {
		mockGetStack.mockResolvedValue(makeStackResponse('stack-1'))
		const store = useImmichStore()
		store.currentUserId = 'u-me'
		store.openLightbox([
			{ id: 'a1', ownerId: 'u-me', isImage: true, originalFileName: 'burst-1.jpg', stack: ['stack-1', 3] },
			{ id: 'outer-2', ownerId: 'u-me', isImage: true, originalFileName: 'outer-2.jpg', stack: null },
		], 0)

		const wrapper = mountLightbox()
		await flushPromises()

		// Click second thumbnail (a2)
		await wrapper.findAll('.ic-lb-stack-thumb')[1].trigger('click')
		expect(wrapper.find('.ic-lb-img').attributes('src')).toBe('/preview/a2')
		expect(wrapper.find('.ic-lb-caption__name').text()).toBe('burst-2.raw')

		// Shift+ArrowRight moves to a3
		fireHotKey('ArrowRight', { shift: true })
		await flushPromises()
		expect(wrapper.find('.ic-lb-img').attributes('src')).toBe('/preview/a3')
		expect(store.lightbox.currentIndex).toBe(0)

		// Shift+ArrowLeft moves back to a2
		fireHotKey('ArrowLeft', { shift: true })
		await flushPromises()
		expect(wrapper.find('.ic-lb-img').attributes('src')).toBe('/preview/a2')
		expect(store.lightbox.currentIndex).toBe(0)

		// Plain ArrowRight navigates outer list to outer-2
		fireHotKey('ArrowRight', { shift: false })
		await flushPromises()
		expect(store.lightbox.currentIndex).toBe(1)
		expect(wrapper.find('.ic-lb-img').attributes('src')).toBe('/preview/outer-2')

		// Prev arrow button navigates outer list back to index 0
		await wrapper.find('.ic-lb-arrow--prev').trigger('click')
		await flushPromises()
		expect(store.lightbox.currentIndex).toBe(0)
	})

	it('binds EXIF info panel and all regular lightbox actions to the active stack member', async () => {
		mockGetStack.mockResolvedValue(makeStackResponse('stack-1'))
		mockDownloadAssets.mockResolvedValue({ data: new Blob(['x']), headers: {} })
		mockPickerPick.mockResolvedValue('/Photos')
		mockSaveAssetsToNextcloud.mockResolvedValue({ data: { saved: 1, failed: 0 } })
		mockUpdateAsset.mockResolvedValue({ data: {} })
		mockGetAlbums.mockImplementation((params) => Promise.resolve({
			data: params?.assetId ? [] : [{ id: 'alb-1', albumName: 'Vacation' }],
		}))
		mockAddAssetsToAlbum.mockResolvedValue({ data: [{ success: true }] })

		const store = useImmichStore()
		store.currentUserId = 'u-me'
		store.openLightbox([
			{ id: 'a1', ownerId: 'u-me', isImage: true, originalFileName: 'burst-1.jpg', stack: ['stack-1', 3] },
		], 0)

		const wrapper = mountLightbox()
		await flushPromises()

		// Switch to non-primary member a2
		await wrapper.findAll('.ic-lb-stack-thumb')[1].trigger('click')
		await flushPromises()

		// Info panel shows a2's filename & size (25.0 MB)
		await wrapper.find('button[title="Info"]').trigger('click')
		expect(wrapper.find('.ic-lb-info').text()).toContain('burst-2.raw')
		expect(wrapper.find('.ic-lb-info').text()).toContain('25.0')

		// Download targets a2
		await wrapper.find('button[title="Download"]').trigger('click')
		await flushPromises()
		expect(mockDownloadAssets).toHaveBeenCalledWith(['a2'], false)

		// Save to Nextcloud targets a2
		await wrapper.find('button[title="Save to Nextcloud"]').trigger('click')
		await flushPromises()
		expect(mockSaveAssetsToNextcloud).toHaveBeenCalledWith(['a2'], '/Photos', false)

		// Favorite targets a2
		await wrapper.find('button[title="Add to favorites"]').trigger('click')
		await flushPromises()
		expect(mockUpdateAsset).toHaveBeenCalledWith('a2', { isFavorite: true })

		// Add to album targets a2
		await wrapper.find('button[title="Add to album"]').trigger('click')
		await flushPromises()
		await wrapper.find('.nc-list-item-stub[data-name="Vacation"]').trigger('click')
		await flushPromises()
		expect(mockAddAssetsToAlbum).toHaveBeenCalledWith('alb-1', ['a2'])

		// Find similar targets a2
		await wrapper.find('button[title="Find similar"]').trigger('click')
		expect(mockRouterPush).toHaveBeenCalledWith({ name: 'search', query: { similar: 'a2' } })
	})

	it('deletes only the active stack member, updates strip immediately, and hides strip when <= 1 remains', async () => {
		mockGetStack.mockResolvedValue(makeStackResponse('stack-1'))
		mockDeleteAssets.mockResolvedValue({ data: {} })

		const store = useImmichStore()
		store.currentUserId = 'u-me'
		store.openLightbox([
			{ id: 'a1', ownerId: 'u-me', isImage: true, originalFileName: 'burst-1.jpg', stack: ['stack-1', 3] },
		], 0)

		const wrapper = mountLightbox()
		await flushPromises()

		// Select a2 and delete it
		await wrapper.findAll('.ic-lb-stack-thumb')[1].trigger('click')
		await wrapper.find('button[title="Delete"]').trigger('click')
		await flushPromises()
		// Confirm delete dialog
		const deleteButtons = wrapper.findAll('.nc-dialog-actions button')
		await deleteButtons[1].trigger('click')
		await flushPromises()

		expect(mockDeleteAssets).toHaveBeenCalledWith(['a2'], false)
		// Lightbox stays open, strip now has 2 items (a1, a3), active switched to remaining member
		expect(store.lightbox.visible).toBe(true)
		expect(wrapper.findAll('.ic-lb-stack-thumb')).toHaveLength(2)
		expect(wrapper.find('.ic-lb-img').attributes('src')).toBe('/preview/a3')

		// Delete a3 -> only 1 item (a1) remains -> strip hides automatically, a1 stays visible
		await wrapper.find('button[title="Delete"]').trigger('click')
		await flushPromises()
		const deleteButtons2 = wrapper.findAll('.nc-dialog-actions button')
		await deleteButtons2[1].trigger('click')
		await flushPromises()

		expect(mockDeleteAssets).toHaveBeenCalledWith(['a3'], false)
		expect(store.lightbox.visible).toBe(true)
		expect(wrapper.find('.ic-lb-stack-strip').exists()).toBe(false)
		expect(wrapper.find('.ic-lb-img').attributes('src')).toBe('/preview/a1')
	})

	it('shows a non-blocking notice and keeps primary photo usable on 403 when loading stack', async () => {
		mockGetStack.mockRejectedValue({ response: { status: 403 } })
		mockDownloadAssets.mockResolvedValue({ data: new Blob(['x']), headers: {} })

		const store = useImmichStore()
		store.currentUserId = 'u-me'
		store.openLightbox([
			{ id: 'a1', ownerId: 'u-me', isImage: true, originalFileName: 'burst-1.jpg', stack: ['stack-1', 3] },
		], 0)

		const wrapper = mountLightbox()
		await flushPromises()

		expect(wrapper.find('.ic-lb-stack-strip').exists()).toBe(false)
		const notice = wrapper.find('.ic-lb-stack-notice')
		expect(notice.exists()).toBe(true)
		expect(notice.text()).toContain('stack.read')
		// Primary asset stays displayed and usable
		expect(wrapper.find('.ic-lb-img').attributes('src')).toBe('/preview/a1')
		await wrapper.find('button[title="Download"]').trigger('click')
		await flushPromises()
		expect(mockDownloadAssets).toHaveBeenCalledWith(['a1'], false)
	})

	it('allows read-only stack browsing for partner assets while hiding edit/delete actions', async () => {
		mockRoute.name = 'partner-detail'
		mockGetStack.mockResolvedValue({
			data: {
				id: 'stack-p',
				primaryAssetId: 'p1',
				assets: [
					{ id: 'p1', type: 'IMAGE', originalFileName: 'partner-1.jpg', ownerId: 'u-partner' },
					{ id: 'p2', type: 'IMAGE', originalFileName: 'partner-2.jpg', ownerId: 'u-partner' },
				],
			},
		})

		const store = useImmichStore()
		store.currentUserId = 'u-me'
		store.openLightbox([
			{ id: 'p1', ownerId: 'u-partner', isImage: true, originalFileName: 'partner-1.jpg', stack: ['stack-p', 2] },
		], 0)

		const wrapper = mountLightbox()
		await flushPromises()

		const thumbs = wrapper.findAll('.ic-lb-stack-thumb')
		expect(thumbs).toHaveLength(2)

		// Can switch between partner stack members
		await thumbs[1].trigger('click')
		expect(wrapper.find('.ic-lb-img').attributes('src')).toBe('/preview/p2')

		// Edit/delete actions remain hidden
		expect(wrapper.find('button[title="Delete"]').exists()).toBe(false)
		expect(wrapper.find('button[title="Add to favorites"]').exists()).toBe(false)
		expect(wrapper.find('button[title="Add to album"]').exists()).toBe(false)
		expect(wrapper.find('button[aria-label="Share"]').exists()).toBe(false)
		expect(wrapper.find('button[title="Stack actions"]').exists()).toBe(false)
		// Read-only actions stay available
		expect(wrapper.find('button[title="Download"]').exists()).toBe(true)
	})
})

describe('LightboxView stack management (#265)', () => {
	const mountLightbox = () => mount(LightboxView, {
		global: { stubs: { Teleport: true, Transition: false } },
	})

	beforeEach(() => {
		setActivePinia(createPinia())
		registeredHotKeys.length = 0
		mockRoute.name = 'timeline'
		mockRouterPush.mockReset()
		mockShowSuccess.mockReset()
		mockShowError.mockReset()
		mockGetStack.mockReset()
		mockUpdateStack.mockReset()
		mockRemoveStackAsset.mockReset()
		mockDeleteStack.mockReset()
		mockGetAssetInfo.mockReset()
		mockDeleteAssets.mockReset()
		mockGetAssetInfo.mockResolvedValue({ data: {} })
	})

	it('hides stack actions menu for non-stacked, trashed, and locked assets', async () => {
		const store = useImmichStore()
		store.currentUserId = 'u-me'

		// Non-stacked
		store.openLightbox([
			{ id: 'solo', ownerId: 'u-me', isImage: true, stack: null },
		], 0)
		const wrapper = mountLightbox()
		await flushPromises()
		expect(wrapper.find('button[title="Stack actions"]').exists()).toBe(false)

		// Trashed
		mockGetStack.mockResolvedValue({
			data: {
				id: 'stack-t',
				primaryAssetId: 't1',
				assets: [
					{ id: 't1', type: 'IMAGE', ownerId: 'u-me', isTrashed: true },
					{ id: 't2', type: 'IMAGE', ownerId: 'u-me', isTrashed: true },
				],
			},
		})
		store.openLightbox([
			{ id: 't1', ownerId: 'u-me', isImage: true, isTrashed: true, stack: ['stack-t', 2] },
		], 0)
		await flushPromises()
		expect(wrapper.find('button[title="Stack actions"]').exists()).toBe(false)

		// Locked Folder
		mockGetStack.mockResolvedValue({
			data: {
				id: 'stack-l',
				primaryAssetId: 'l1',
				assets: [
					{ id: 'l1', type: 'IMAGE', ownerId: 'u-me', visibility: 'locked' },
					{ id: 'l2', type: 'IMAGE', ownerId: 'u-me', visibility: 'locked' },
				],
			},
		})
		store.openLightbox([
			{ id: 'l1', ownerId: 'u-me', isImage: true, visibility: 'locked', stack: ['stack-l', 2] },
		], 0)
		await flushPromises()
		expect(wrapper.find('button[title="Stack actions"]').exists()).toBe(false)
	})

	it('hides "Set as cover" on primary asset and promotes non-primary asset on click with view refresh', async () => {
		mockGetStack.mockResolvedValue(makeStackResponse('stack-1'))
		mockUpdateStack.mockResolvedValue({ data: { id: 'stack-1', primaryAssetId: 'a2' } })

		const store = useImmichStore()
		store.currentUserId = 'u-me'
		store.openLightbox([
			{ id: 'a1', ownerId: 'u-me', isImage: true, originalFileName: 'burst-1.jpg', stack: ['stack-1', 3] },
		], 0)

		const wrapper = mountLightbox()
		await flushPromises()

		// Open stack menu while viewing primary asset a1 -> "Set as cover" is hidden
		await wrapper.find('button[title="Stack actions"]').trigger('click')
		expect(wrapper.find('.ic-lb-stack-menu').exists()).toBe(true)
		expect(wrapper.find('.ic-lb-stack-menu').text()).not.toContain('Set as cover')

		// Switch to non-primary asset a2 and open stack menu
		await wrapper.findAll('.ic-lb-stack-thumb')[1].trigger('click')
		await wrapper.find('button[title="Stack actions"]').trigger('click')
		const setCoverBtn = wrapper.findAll('.ic-lb-stack-menu__item').find(b => b.text().includes('Set as cover'))
		expect(setCoverBtn).toBeTruthy()

		const prevStacksGen = store.stacksGeneration
		const prevMovedGen = store.assetsMovedGeneration

		await setCoverBtn.trigger('click')
		await flushPromises()

		expect(mockUpdateStack).toHaveBeenCalledWith('stack-1', 'a2')
		// Strip reorders with a2 first and marked primary
		const thumbs = wrapper.findAll('.ic-lb-stack-thumb')
		expect(thumbs[0].find('img').attributes('src')).toBe('/thumb/a2')
		expect(thumbs[0].classes()).toContain('ic-lb-stack-thumb--primary')
		expect(store.stacksGeneration).toBe(prevStacksGen + 1)
		expect(store.assetsMovedGeneration).toBe(prevMovedGen + 1)
		expect(mockShowSuccess).toHaveBeenCalled()
	})

	it('removes active asset from stack, hides strip when <= 1 remains, and refreshes active view', async () => {
		mockGetStack.mockResolvedValue(makeStackResponse('stack-1'))
		mockRemoveStackAsset.mockResolvedValue({ data: { success: true } })

		const store = useImmichStore()
		store.currentUserId = 'u-me'
		store.openLightbox([
			{ id: 'a1', ownerId: 'u-me', isImage: true, originalFileName: 'burst-1.jpg', stack: ['stack-1', 3] },
		], 0)

		const wrapper = mountLightbox()
		await flushPromises()

		// Select a2 and click "Remove from stack"
		await wrapper.findAll('.ic-lb-stack-thumb')[1].trigger('click')
		await wrapper.find('button[title="Stack actions"]').trigger('click')
		const removeBtn = wrapper.findAll('.ic-lb-stack-menu__item').find(b => b.text().includes('Remove from stack'))
		expect(removeBtn).toBeTruthy()

		const prevStacksGen = store.stacksGeneration
		await removeBtn.trigger('click')
		await flushPromises()

		expect(mockRemoveStackAsset).toHaveBeenCalledWith('stack-1', 'a2')
		expect(wrapper.findAll('.ic-lb-stack-thumb')).toHaveLength(2)
		expect(wrapper.find('.ic-lb-img').attributes('src')).toBe('/preview/a3')
		expect(store.stacksGeneration).toBe(prevStacksGen + 1)
		expect(mockShowSuccess).toHaveBeenCalled()

		// Remove a3 -> only a1 remains -> strip auto-hides, a1 stays open
		await wrapper.find('button[title="Stack actions"]').trigger('click')
		const removeBtn2 = wrapper.findAll('.ic-lb-stack-menu__item').find(b => b.text().includes('Remove from stack'))
		await removeBtn2.trigger('click')
		await flushPromises()

		expect(mockRemoveStackAsset).toHaveBeenCalledWith('stack-1', 'a3')
		expect(wrapper.find('.ic-lb-stack-strip').exists()).toBe(false)
		expect(wrapper.find('.ic-lb-img').attributes('src')).toBe('/preview/a1')
		expect(store.lightbox.visible).toBe(true)
	})

	it('confirms before unstacking, dissolves stack while keeping active photo open, and refreshes active view', async () => {
		mockGetStack.mockResolvedValue(makeStackResponse('stack-1'))
		mockDeleteStack.mockResolvedValue({ data: { success: true } })

		const store = useImmichStore()
		store.currentUserId = 'u-me'
		store.openLightbox([
			{ id: 'a1', ownerId: 'u-me', isImage: true, originalFileName: 'burst-1.jpg', stack: ['stack-1', 3] },
		], 0)

		const wrapper = mountLightbox()
		await flushPromises()

		// Switch to a2 so we verify active photo stays open after unstack
		await wrapper.findAll('.ic-lb-stack-thumb')[1].trigger('click')
		await wrapper.find('button[title="Stack actions"]').trigger('click')
		const unstackBtn = wrapper.findAll('.ic-lb-stack-menu__item').find(b => b.text().includes('Unstack'))
		expect(unstackBtn).toBeTruthy()
		await unstackBtn.trigger('click')
		await flushPromises()

		// Confirmation dialog appears; API not called yet
		expect(mockDeleteStack).not.toHaveBeenCalled()
		expect(wrapper.find('.nc-dialog-stub').exists()).toBe(true)

		// Cancel keeps stack intact
		await wrapper.findAll('.nc-dialog-actions button')[0].trigger('click')
		await flushPromises()
		expect(mockDeleteStack).not.toHaveBeenCalled()
		expect(wrapper.findAll('.ic-lb-stack-thumb')).toHaveLength(3)

		// Open again and confirm
		await wrapper.find('button[title="Stack actions"]').trigger('click')
		const unstackBtn2 = wrapper.findAll('.ic-lb-stack-menu__item').find(b => b.text().includes('Unstack'))
		await unstackBtn2.trigger('click')
		await flushPromises()

		const prevStacksGen = store.stacksGeneration
		await wrapper.findAll('.nc-dialog-actions button')[1].trigger('click')
		await flushPromises()

		expect(mockDeleteStack).toHaveBeenCalledWith('stack-1')
		expect(wrapper.find('.ic-lb-stack-strip').exists()).toBe(false)
		expect(wrapper.find('.ic-lb-img').attributes('src')).toBe('/preview/a2')
		expect(store.lightbox.visible).toBe(true)
		expect(store.stacksGeneration).toBe(prevStacksGen + 1)
		expect(mockShowSuccess).toHaveBeenCalled()
	})

	it('triggers view refresh after deleting a stack member in the lightbox', async () => {
		mockGetStack.mockResolvedValue(makeStackResponse('stack-1'))
		mockDeleteAssets.mockResolvedValue({ data: {} })

		const store = useImmichStore()
		store.currentUserId = 'u-me'
		store.openLightbox([
			{ id: 'a1', ownerId: 'u-me', isImage: true, originalFileName: 'burst-1.jpg', stack: ['stack-1', 3] },
		], 0)

		const wrapper = mountLightbox()
		await flushPromises()

		const prevStacksGen = store.stacksGeneration
		const prevMovedGen = store.assetsMovedGeneration

		await wrapper.findAll('.ic-lb-stack-thumb')[1].trigger('click')
		await wrapper.find('button[title="Delete"]').trigger('click')
		await flushPromises()
		await wrapper.findAll('.nc-dialog-actions button')[1].trigger('click')
		await flushPromises()

		expect(store.stacksGeneration).toBe(prevStacksGen + 1)
		expect(store.assetsMovedGeneration).toBe(prevMovedGen + 1)
	})

	it('blocks arrow hotkeys and closes only the unstack confirmation dialog on Escape', async () => {
		mockGetStack.mockResolvedValue(makeStackResponse('stack-1'))

		const store = useImmichStore()
		store.currentUserId = 'u-me'
		store.openLightbox([
			{ id: 'outer-0', ownerId: 'u-me', isImage: true, originalFileName: 'outer-0.jpg', stack: null },
			{ id: 'a1', ownerId: 'u-me', isImage: true, originalFileName: 'burst-1.jpg', stack: ['stack-1', 3] },
			{ id: 'outer-2', ownerId: 'u-me', isImage: true, originalFileName: 'outer-2.jpg', stack: null },
		], 1)

		const wrapper = mountLightbox()
		await flushPromises()

		// Select middle stack member a2 so all 4 arrow directions would otherwise navigate
		await wrapper.findAll('.ic-lb-stack-thumb')[1].trigger('click')
		await wrapper.find('button[title="Stack actions"]').trigger('click')
		const unstackBtn = wrapper.findAll('.ic-lb-stack-menu__item').find(b => b.text().includes('Unstack'))
		await unstackBtn.trigger('click')
		await flushPromises()

		expect(wrapper.find('.nc-dialog-stub').exists()).toBe(true)

		// ArrowLeft, ArrowRight, Shift+ArrowLeft, Shift+ArrowRight must all be blocked
		fireHotKey('ArrowLeft', { shift: false })
		await flushPromises()
		expect(store.lightbox.currentIndex).toBe(1)

		fireHotKey('ArrowRight', { shift: false })
		await flushPromises()
		expect(store.lightbox.currentIndex).toBe(1)

		fireHotKey('ArrowLeft', { shift: true })
		await flushPromises()
		expect(wrapper.find('.ic-lb-img').attributes('src')).toBe('/preview/a2')

		fireHotKey('ArrowRight', { shift: true })
		await flushPromises()
		expect(wrapper.find('.ic-lb-img').attributes('src')).toBe('/preview/a2')

		// Escape closes only the unstack confirmation dialog, not the lightbox
		fireHotKey('Escape')
		await flushPromises()

		expect(wrapper.find('.nc-dialog-stub').exists()).toBe(false)
		expect(store.lightbox.visible).toBe(true)
		expect(mockDeleteStack).not.toHaveBeenCalled()
		expect(wrapper.findAll('.ic-lb-stack-thumb')).toHaveLength(3)
	})

	it('clears stale stack state and outer stack metadata when deleting stack members down to one', async () => {
		mockGetStack.mockResolvedValue(makeStackResponse('stack-1'))
		mockDeleteAssets.mockResolvedValue({ data: {} })

		const store = useImmichStore()
		store.currentUserId = 'u-me'
		store.openLightbox([
			{ id: 'a1', ownerId: 'u-me', isImage: true, originalFileName: 'burst-1.jpg', stack: ['stack-1', 3] },
		], 0)

		const wrapper = mountLightbox()
		await flushPromises()

		// Delete primary a1 -> a2 becomes primary, strip has 2 items with a2 first
		await wrapper.find('button[title="Delete"]').trigger('click')
		await flushPromises()
		await wrapper.findAll('.nc-dialog-actions button')[1].trigger('click')
		await flushPromises()

		expect(wrapper.findAll('.ic-lb-stack-thumb')).toHaveLength(2)
		expect(wrapper.findAll('.ic-lb-stack-thumb')[0].classes()).toContain('ic-lb-stack-thumb--primary')
		expect(wrapper.findAll('.ic-lb-stack-thumb')[0].find('img').attributes('src')).toBe('/thumb/a2')
		expect(store.lightbox.assets[0].id).toBe('a2')
		expect(store.lightbox.assets[0].stack).toEqual({ id: 'stack-1', assetCount: 2, primaryAssetId: 'a2' })

		// Delete a3 -> only a2 remains -> stack state fully cleared and outer asset has stack: null
		await wrapper.findAll('.ic-lb-stack-thumb')[1].trigger('click')
		await wrapper.find('button[title="Delete"]').trigger('click')
		await flushPromises()
		await wrapper.findAll('.nc-dialog-actions button')[1].trigger('click')
		await flushPromises()

		expect(wrapper.find('.ic-lb-stack-strip').exists()).toBe(false)
		expect(store.lightbox.assets[0].id).toBe('a2')
		expect(store.lightbox.assets[0].stack).toBeNull()

		// Active asset must now come from the outer lightbox asset (no stale stackMembers entry)
		store.patchAssetFavorite(['a2'], true)
		await flushPromises()
		expect(wrapper.find('button[title="Remove from favorites"]').exists()).toBe(true)
	})

	it('hides Remove from stack when viewing the stack primary asset', async () => {
		mockGetStack.mockResolvedValue(makeStackResponse('stack-1'))

		const store = useImmichStore()
		store.currentUserId = 'u-me'
		store.openLightbox([
			{ id: 'a1', ownerId: 'u-me', isImage: true, originalFileName: 'burst-1.jpg', stack: ['stack-1', 3] },
		], 0)

		const wrapper = mountLightbox()
		await flushPromises()

		await wrapper.find('button[title="Stack actions"]').trigger('click')
		let labels = wrapper.findAll('.ic-lb-stack-menu__item').map(b => b.text())
		expect(labels).not.toContain('Set as cover')
		expect(labels).not.toContain('Remove from stack')
		expect(labels).toContain('Unstack')

		// Switch to non-primary a2 -> Remove from stack and Set as cover are both shown
		await wrapper.findAll('.ic-lb-stack-thumb')[1].trigger('click')
		await wrapper.find('button[title="Stack actions"]').trigger('click')
		labels = wrapper.findAll('.ic-lb-stack-menu__item').map(b => b.text())
		expect(labels).toContain('Set as cover')
		expect(labels).toContain('Remove from stack')
		expect(labels).toContain('Unstack')
	})

	it('keeps the opened non-primary stack member active when loading stack details', async () => {
		mockGetStack.mockResolvedValue(makeStackResponse('stack-1'))

		const store = useImmichStore()
		store.currentUserId = 'u-me'
		store.openLightbox([
			{
				id: 'a2',
				ownerId: 'u-me',
				isImage: true,
				originalFileName: 'burst-2.jpg',
				stack: { id: 'stack-1', assetCount: 3, primaryAssetId: 'a1' },
			},
		], 0)

		const wrapper = mountLightbox()
		await flushPromises()

		expect(wrapper.find('.ic-lb-img').attributes('src')).toBe('/preview/a2')
		const thumbs = wrapper.findAll('.ic-lb-stack-thumb')
		expect(thumbs).toHaveLength(3)
		expect(thumbs[0].classes()).toContain('ic-lb-stack-thumb--primary')
		expect(thumbs[1].classes()).toContain('ic-lb-stack-thumb--active')
	})

	it('promotes the next stack member on Immich before deleting the stack cover', async () => {
		mockGetStack.mockResolvedValue(makeStackResponse('stack-1'))
		const callOrder = []
		mockUpdateStack.mockImplementation(async (stackId, primaryId) => {
			callOrder.push(`updateStack:${stackId}:${primaryId}`)
			return { data: { id: stackId, primaryAssetId: primaryId } }
		})
		mockDeleteAssets.mockImplementation(async (ids) => {
			callOrder.push(`deleteAssets:${ids.join(',')}`)
			return { data: {} }
		})

		const store = useImmichStore()
		store.currentUserId = 'u-me'
		store.openLightbox([
			{ id: 'a1', ownerId: 'u-me', isImage: true, originalFileName: 'burst-1.jpg', stack: ['stack-1', 3] },
		], 0)

		const wrapper = mountLightbox()
		await flushPromises()

		await wrapper.find('button[title="Delete"]').trigger('click')
		await flushPromises()
		await wrapper.findAll('.nc-dialog-actions button')[1].trigger('click')
		await flushPromises()

		expect(callOrder).toEqual(['updateStack:stack-1:a2', 'deleteAssets:a1'])
	})

	it('splices all dissolved stack members into the lightbox list on Unstack so arrow keys reach them', async () => {
		mockGetStack.mockResolvedValue(makeStackResponse('stack-1'))
		mockDeleteStack.mockResolvedValue({ data: { success: true } })

		const store = useImmichStore()
		store.currentUserId = 'u-me'
		store.openLightbox([
			{ id: 'outer-0', ownerId: 'u-me', isImage: true, originalFileName: 'outer-0.jpg', stack: null },
			{ id: 'a1', ownerId: 'u-me', isImage: true, originalFileName: 'burst-1.jpg', stack: ['stack-1', 3] },
			{ id: 'outer-2', ownerId: 'u-me', isImage: true, originalFileName: 'outer-2.jpg', stack: null },
		], 1)

		const wrapper = mountLightbox()
		await flushPromises()

		// Select 3rd member a3, then Unstack and confirm
		await wrapper.findAll('.ic-lb-stack-thumb')[2].trigger('click')
		await wrapper.find('button[title="Stack actions"]').trigger('click')
		const unstackBtn = wrapper.findAll('.ic-lb-stack-menu__item').find(b => b.text().includes('Unstack'))
		await unstackBtn.trigger('click')
		await flushPromises()
		await wrapper.findAll('.nc-dialog-actions button')[1].trigger('click')
		await flushPromises()

		// Outer list now contains all 3 dissolved members in place of the stack slot,
		// and currentIndex stays on a3 (index 3)
		expect(store.lightbox.assets.map(a => a.id)).toEqual(['outer-0', 'a1', 'a2', 'a3', 'outer-2'])
		expect(store.lightbox.currentIndex).toBe(3)
		expect(wrapper.find('.ic-lb-img').attributes('src')).toBe('/preview/a3')
		expect(wrapper.find('.ic-lb-stack-strip').exists()).toBe(false)

		// ArrowLeft navigates cleanly to a2 and then to the former cover a1
		fireHotKey('ArrowLeft', { shift: false })
		await flushPromises()
		expect(wrapper.find('.ic-lb-img').attributes('src')).toBe('/preview/a2')

		fireHotKey('ArrowLeft', { shift: false })
		await flushPromises()
		expect(wrapper.find('.ic-lb-img').attributes('src')).toBe('/preview/a1')
	})
})
