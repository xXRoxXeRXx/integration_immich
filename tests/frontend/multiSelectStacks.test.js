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
	createStack: vi.fn(),
	deleteStack: vi.fn(),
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
vi.mock('@nextcloud/initial-state', () => ({ loadState: () => ({ configured: true }) }))
vi.mock('@nextcloud/l10n', () => ({
	translate: (_app, text, vars) => {
		if (!vars) return text
		return Object.entries(vars).reduce((acc, [k, v]) => acc.replace(`{${k}}`, String(v)), text)
	},
	getCanonicalLocale: () => 'en',
}))
vi.mock('../../src/services/storage.js', () => ({
	appStorage: { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() },
}))
vi.mock('@nextcloud/vue', () => ({
	NcContent: { template: '<div><slot /></div>' },
	NcAppContent: { template: '<div><slot /></div>' },
	NcButton: {
		props: ['disabled'],
		template: '<button :disabled="disabled"><slot /></button>',
	},
	NcDialog: { template: '<div><slot /><slot name="actions" /></div>' },
	NcActions: { template: '<div><slot /></div>' },
	NcActionButton: {
		props: ['disabled'],
		template: '<button :disabled="disabled"><slot /></button>',
	},
	NcListItem: { template: '<div />' },
	NcEmptyContent: { template: '<div><slot /></div>' },
	NcLoadingIcon: { template: '<span />' },
	NcCheckboxRadioSwitch: { template: '<input type="checkbox" />' },
}))

import App from '../../src/App.vue'
import { useImmichStore } from '../../src/store/immich.js'

const BUCKET = '2026-10-01T00:00:00.000Z'
const ownA = { id: '11111111-1111-1111-1111-111111111111', ownerId: 'me' }
const ownB = { id: '22222222-2222-2222-2222-222222222222', ownerId: 'me' }
const ownStackedTuple = {
	id: '33333333-3333-3333-3333-333333333333',
	ownerId: 'me',
	stack: ['aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 3],
}
const ownStackedObject = {
	id: '44444444-4444-4444-4444-444444444444',
	ownerId: 'me',
	stack: {
		id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
		assetCount: 2,
		primaryAssetId: '44444444-4444-4444-4444-444444444444',
	},
}
const ownSameStackAsTuple = {
	id: '55555555-5555-5555-5555-555555555555',
	ownerId: 'me',
	stack: ['aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 3],
}
const partnerStacked = {
	id: '66666666-6666-6666-6666-666666666666',
	ownerId: 'other',
	stack: ['cccccccc-cccc-cccc-cccc-cccccccccccc', 2],
}
const partnerPlain = { id: '77777777-7777-7777-7777-777777777777', ownerId: 'other' }

let route
let wrapper

function findButton(text) {
	return wrapper.findAll('button').find(btn => btn.text().trim() === text)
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

describe('multi-select stack actions', () => {
	it('enables Create stack for >= 2 editable assets, submits in selection order, clears selection, and refreshes views', async () => {
		const store = useImmichStore()
		store.currentUserId = 'me'
		store.timelineAssets[BUCKET] = [ownA, ownB]
		store.enterSelectionMode()
		store.toggleAssetSelection(ownB.id)

		apiMocks.createStack.mockResolvedValueOnce({
			data: { id: 'dddddddd-dddd-dddd-dddd-dddddddddddd', primaryAssetId: ownB.id, assets: [ownB, ownA] },
		})

		wrapper = mount(App, { global: { stubs: { RouterView: true } } })
		await flushPromises()

		// Only 1 editable asset selected -> Create stack disabled, Unstack hidden
		expect(findButton('Create stack').attributes('disabled')).toBeDefined()
		expect(findButton('Unstack')).toBeUndefined()

		// Select second editable asset (ownA after ownB)
		store.toggleAssetSelection(ownA.id)
		await flushPromises()

		expect(findButton('Create stack').attributes('disabled')).toBeUndefined()

		const prevStacksGen = store.stacksGeneration
		const prevMovedGen = store.assetsMovedGeneration

		await findButton('Create stack').trigger('click')
		await flushPromises()

		// Selection order preserved: ownB first (primary), then ownA
		expect(apiMocks.createStack).toHaveBeenCalledWith([ownB.id, ownA.id])
		expect(store.selectedAssetIds.size).toBe(0)
		expect(store.isSelectionMode).toBe(false)
		expect(store.stacksGeneration).toBe(prevStacksGen + 1)
		expect(store.assetsMovedGeneration).toBe(prevMovedGen + 1)
		expect(dialogMocks.showSuccess).toHaveBeenCalledWith('Stack created')
	})

	it('keeps Create stack disabled whenever any selected asset is non-editable or evicted', async () => {
		const store = useImmichStore()
		store.currentUserId = 'me'
		store.timelineAssets[BUCKET] = [ownA, ownB, partnerPlain, partnerStacked]
		store.enterSelectionMode()
		store.toggleAssetSelection(partnerPlain.id)
		store.toggleAssetSelection(partnerStacked.id)

		wrapper = mount(App, { global: { stubs: { RouterView: true } } })
		await flushPromises()

		// Partner-only selection: Create stack disabled, Unstack hidden
		expect(findButton('Create stack').attributes('disabled')).toBeDefined()
		expect(findButton('Unstack')).toBeUndefined()

		// Mixed selection (partner + 2 owned assets): Create stack MUST stay disabled
		// so partner assets are never silently dropped while clearing the selection
		store.toggleAssetSelection(ownA.id)
		store.toggleAssetSelection(ownB.id)
		await flushPromises()
		expect(findButton('Create stack').attributes('disabled')).toBeDefined()

		// Unselect partner assets -> only owned assets remain -> enabled
		store.toggleAssetSelection(partnerPlain.id)
		store.toggleAssetSelection(partnerStacked.id)
		await flushPromises()
		expect(findButton('Create stack').attributes('disabled')).toBeUndefined()

		// Add an evicted/uncached asset ID -> disabled again so it cannot be silently dropped
		store.toggleAssetSelection('evicted-asset-id')
		await flushPromises()
		expect(findButton('Create stack').attributes('disabled')).toBeDefined()

		// Remove evicted ID -> enabled again and submits exact selection in order
		store.toggleAssetSelection('evicted-asset-id')
		await flushPromises()
		expect(findButton('Create stack').attributes('disabled')).toBeUndefined()

		apiMocks.createStack.mockResolvedValueOnce({ data: { id: 'new-stack' } })
		await findButton('Create stack').trigger('click')
		await flushPromises()

		expect(apiMocks.createStack).toHaveBeenCalledWith([ownA.id, ownB.id])
	})

	it('shows Unstack when at least one selected editable asset is stacked and dissolves each unique stack ID once', async () => {
		const store = useImmichStore()
		store.currentUserId = 'me'
		store.timelineAssets[BUCKET] = [ownA, ownStackedTuple, ownSameStackAsTuple, ownStackedObject, partnerStacked]
		store.enterSelectionMode()
		store.toggleAssetSelection(ownStackedTuple.id)
		store.toggleAssetSelection(ownSameStackAsTuple.id)
		store.toggleAssetSelection(ownStackedObject.id)
		store.toggleAssetSelection(partnerStacked.id)

		apiMocks.deleteStack.mockResolvedValue({ data: { success: true } })

		wrapper = mount(App, { global: { stubs: { RouterView: true } } })
		await flushPromises()

		expect(findButton('Unstack')).toBeDefined()
		expect(findButton('Unstack').attributes('disabled')).toBeUndefined()

		const prevStacksGen = store.stacksGeneration
		await findButton('Unstack').trigger('click')
		await flushPromises()

		// Only the 2 unique editable stack IDs are dissolved (deduplicated, partner stack excluded)
		expect(apiMocks.deleteStack).toHaveBeenCalledTimes(2)
		expect(apiMocks.deleteStack).toHaveBeenNthCalledWith(1, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa')
		expect(apiMocks.deleteStack).toHaveBeenNthCalledWith(2, 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb')
		expect(store.selectedAssetIds.size).toBe(0)
		expect(store.isSelectionMode).toBe(false)
		expect(store.stacksGeneration).toBe(prevStacksGen + 1)
		expect(dialogMocks.showSuccess).toHaveBeenCalledWith('2 stacks dissolved')
	})

	it('hides Create stack and Unstack in Trash and Locked Folder views', async () => {
		const store = useImmichStore()
		store.currentUserId = 'me'
		store.timelineAssets[BUCKET] = [ownStackedTuple, ownStackedObject]
		store.enterSelectionMode()
		store.toggleAssetSelection(ownStackedTuple.id)
		store.toggleAssetSelection(ownStackedObject.id)

		route.name = 'trash'
		route.fullPath = '/trash'
		wrapper = mount(App, { global: { stubs: { RouterView: true } } })
		await flushPromises()

		expect(findButton('Create stack')).toBeUndefined()
		expect(findButton('Unstack')).toBeUndefined()

		route.name = 'locked'
		route.fullPath = '/locked'
		await flushPromises()

		expect(findButton('Create stack')).toBeUndefined()
		expect(findButton('Unstack')).toBeUndefined()
	})

	it('shows error feedback when creating or dissolving stacks fails', async () => {
		const store = useImmichStore()
		store.currentUserId = 'me'
		store.timelineAssets[BUCKET] = [ownStackedTuple, ownStackedObject]
		store.enterSelectionMode()
		store.toggleAssetSelection(ownStackedTuple.id)
		store.toggleAssetSelection(ownStackedObject.id)

		apiMocks.createStack.mockRejectedValueOnce({
			response: { data: { error: 'The API key lacks the permission stack.create' } },
			message: 'Request failed with status code 403',
		})

		wrapper = mount(App, { global: { stubs: { RouterView: true } } })
		await flushPromises()

		await findButton('Create stack').trigger('click')
		await flushPromises()

		expect(dialogMocks.showError).toHaveBeenCalledWith(
			'Error creating stack: The API key lacks the permission stack.create',
		)
		expect(store.selectedAssetIds.size).toBe(2)

		// Now test partial unstack failure: first succeeds, second fails
		apiMocks.deleteStack
			.mockResolvedValueOnce({ data: { success: true } })
			.mockRejectedValueOnce({
				response: { data: { error: 'The API key lacks the permission stack.delete' } },
				message: 'Request failed with status code 403',
			})

		const prevStacksGen = store.stacksGeneration
		await findButton('Unstack').trigger('click')
		await flushPromises()

		expect(dialogMocks.showError).toHaveBeenCalledWith(
			'Error dissolving stack: The API key lacks the permission stack.delete',
		)
		expect(store.stacksGeneration).toBe(prevStacksGen + 1)
	})

	it('keeps other bulk actions operating strictly on selected primary asset IDs', async () => {
		const store = useImmichStore()
		store.currentUserId = 'me'
		store.timelineAssets[BUCKET] = [ownStackedTuple]
		store.enterSelectionMode()
		store.toggleAssetSelection(ownStackedTuple.id)

		apiMocks.setAssetsVisibility.mockResolvedValueOnce({ data: { success: true } })

		wrapper = mount(App, { global: { stubs: { RouterView: true } } })
		await flushPromises()

		await findButton('Archive').trigger('click')
		await flushPromises()

		expect(apiMocks.setAssetsVisibility).toHaveBeenCalledWith([ownStackedTuple.id], 'archive', false)
	})
})
