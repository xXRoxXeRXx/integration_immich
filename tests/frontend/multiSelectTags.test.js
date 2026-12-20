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
	getTags: vi.fn(),
	upsertTags: vi.fn(),
	updateTag: vi.fn(),
	deleteTag: vi.fn(),
	tagAssets: vi.fn(),
	untagAssets: vi.fn(),
	getAssetInfo: vi.fn(),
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
		props: ['disabled', 'variant'],
		emits: ['click'],
		template: '<button type="button" :disabled="disabled" :data-variant="variant" @click="$emit(\'click\')"><slot /></button>',
	},
	NcDialog: {
		props: ['name'],
		emits: ['closing'],
		template: '<div class="nc-dialog" :data-name="name"><slot /><div class="nc-dialog__actions"><slot name="actions" /></div></div>',
	},
	NcActions: { template: '<div><slot /></div>' },
	NcActionButton: {
		props: ['disabled', 'type'],
		emits: ['click'],
		template: '<button type="button" :disabled="disabled" :data-type="type" @click="$emit(\'click\')"><slot /></button>',
	},
	NcListItem: { template: '<div />' },
	NcEmptyContent: { template: '<div><slot /></div>' },
	NcLoadingIcon: { template: '<span />' },
	NcNoteCard: {
		props: ['type', 'text', 'showAlert'],
		template: '<div class="nc-note-card">{{ text }}<slot /><slot name="actions" /></div>',
	},
	NcRadioGroup: {
		props: ['modelValue', 'label', 'hideLabel'],
		emits: ['update:modelValue'],
		provide() {
			return {
				ncRadioSelect: (val) => this.$emit('update:modelValue', val),
			}
		},
		template: '<fieldset class="nc-radio-group"><slot /></fieldset>',
	},
	NcRadioGroupButton: {
		props: ['value', 'label', 'ariaLabel', 'disabled'],
		inject: { ncRadioSelect: { default: () => () => {} } },
		template: '<button type="button" :data-mode="value" :disabled="disabled" @click="ncRadioSelect(value)">{{ label }}</button>',
	},
	NcCheckboxRadioSwitch: {
		props: ['modelValue', 'disabled'],
		emits: ['update:modelValue'],
		template: `<label class="nc-checkbox-radio-switch">
			<input
				type="checkbox"
				:checked="modelValue"
				:disabled="disabled"
				@change="$emit('update:modelValue', $event.target.checked)"
			/>
			<slot />
		</label>`,
	},
	NcTextField: {
		props: ['modelValue', 'label', 'placeholder', 'disabled', 'showTrailingButton', 'trailingButtonLabel'],
		emits: ['update:modelValue', 'keyup', 'trailing-button-click'],
		template: `<div class="nc-text-field">
			<input
				:aria-label="label"
				:placeholder="placeholder"
				:value="modelValue"
				:disabled="disabled"
				@input="$emit('update:modelValue', $event.target.value)"
				@keyup="$emit('keyup', $event)"
			/>
		</div>`,
	},
}))

import App from '../../src/App.vue'
import { useImmichStore } from '../../src/store/immich.js'
import { useTagsStore } from '../../src/store/tags.js'

const BUCKET = '2026-10-01T00:00:00.000Z'
const TAG_TRAVEL = { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', name: 'Travel', value: 'Travel', color: '#0082c9', parentId: null }
const ownA = { id: '11111111-1111-1111-1111-111111111111', ownerId: 'me' }
const ownB = { id: '22222222-2222-2222-2222-222222222222', ownerId: 'me' }
const partnerAsset = { id: '33333333-3333-3333-3333-333333333333', ownerId: 'other' }

let route
let wrapper

function findButton(text) {
	return wrapper.findAll('button').find(btn => btn.text().trim() === text)
}

beforeEach(() => {
	setActivePinia(createPinia())
	vi.clearAllMocks()
	apiMocks.getMe.mockResolvedValue({ data: { id: 'me' } })
	apiMocks.getTags.mockResolvedValue({
		data: {
			tags: [TAG_TRAVEL],
			capabilities: { canCreate: true, canUpdate: true, canDelete: true, canTagAssets: true },
		},
	})
	apiMocks.tagAssets.mockResolvedValue({ data: [{ id: ownA.id, success: true }] })
	apiMocks.untagAssets.mockResolvedValue({ data: [{ id: ownA.id, success: true }, { id: ownB.id, success: true }] })
	route = reactive({ name: 'timeline', params: {}, fullPath: '/' })
})

afterEach(() => {
	wrapper?.unmount()
	wrapper = null
})

describe('multi-select tag actions in App toolbar', () => {
	it('shows Edit tags… only when canTagAssets is true and all selected assets are editable own photos, and clears selection on apply', async () => {
		const store = useImmichStore()
		store.currentUserId = 'me'
		store.timelineAssets[BUCKET] = [ownA, partnerAsset]
		store.enterSelectionMode()
		store.toggleAssetSelection(ownA.id)

		wrapper = mount(App, { global: { stubs: { RouterView: true } } })
		await flushPromises()

		expect(findButton('Edit tags…')).toBeDefined()

		// Including a partner asset hides Edit tags…
		store.toggleAssetSelection(partnerAsset.id)
		await flushPromises()
		expect(findButton('Edit tags…')).toBeUndefined()

		// Deselecting partner asset restores Edit tags…
		store.toggleAssetSelection(partnerAsset.id)
		await flushPromises()
		expect(findButton('Edit tags…')).toBeDefined()

		// Clicking Edit tags… opens BatchTagDialog; applying clears selection
		await findButton('Edit tags…').trigger('click')
		await flushPromises()
		expect(wrapper.find('.nc-dialog[data-name="Edit tags"]').exists()).toBe(true)

		await wrapper.find(`[data-tag-id="${TAG_TRAVEL.id}"] input[type="checkbox"]`).setValue(true)
		await wrapper.find('.nc-dialog__actions button[data-variant="primary"]').trigger('click')
		await flushPromises()

		expect(apiMocks.tagAssets).toHaveBeenCalledWith([TAG_TRAVEL.id], [ownA.id])
		expect(store.selectedAssetIds.size).toBe(0)
		expect(store.isSelectionMode).toBe(false)
	})

	it('hides Edit tags… when canTagAssets is false (read-only mode)', async () => {
		apiMocks.getTags.mockResolvedValueOnce({
			data: {
				tags: [TAG_TRAVEL],
				capabilities: { canCreate: false, canUpdate: false, canDelete: false, canTagAssets: false },
			},
		})
		const store = useImmichStore()
		store.currentUserId = 'me'
		store.timelineAssets[BUCKET] = [ownA]
		store.enterSelectionMode()
		store.toggleAssetSelection(ownA.id)

		wrapper = mount(App, { global: { stubs: { RouterView: true } } })
		await flushPromises()

		expect(findButton('Edit tags…')).toBeUndefined()
		expect(useTagsStore().capabilities.canTagAssets).toBe(false)
	})

	it('exposes Remove from this tag inside /tags/:id, untags selected photos, updates tagAssets immediately, and clears selection', async () => {
		const ownC = { id: '44444444-4444-4444-4444-444444444444', ownerId: 'me' }
		route.name = 'tag-detail'
		route.params = { id: TAG_TRAVEL.id }
		route.fullPath = `/tags/${TAG_TRAVEL.id}`

		const store = useImmichStore()
		store.currentUserId = 'me'
		store.currentTagId = TAG_TRAVEL.id
		store.tagAssets = [ownA, ownB, ownC]
		store.lightbox.assets = [{ id: ownA.id, tags: [TAG_TRAVEL] }]
		store.enterSelectionMode()
		store.toggleAssetSelection(ownA.id)
		store.toggleAssetSelection(ownB.id)

		wrapper = mount(App, { global: { stubs: { RouterView: true } } })
		await flushPromises()

		const removeBtn = findButton('Remove from this tag')
		expect(removeBtn).toBeDefined()
		expect(findButton('Edit tags…')).toBeDefined()

		await removeBtn.trigger('click')
		await flushPromises()

		expect(apiMocks.untagAssets).toHaveBeenCalledTimes(1)
		expect(apiMocks.untagAssets).toHaveBeenCalledWith(TAG_TRAVEL.id, [ownA.id, ownB.id])
		expect(store.tagAssets.map(a => a.id)).toEqual([ownC.id])
		expect(store.lightbox.assets[0].tags).toEqual([])
		expect(store.selectedAssetIds.size).toBe(0)
		expect(store.isSelectionMode).toBe(false)
		expect(dialogMocks.showSuccess).toHaveBeenCalled()
	})

	it('hides Remove from this tag outside /tags/:id or when canTagAssets is false', async () => {
		const store = useImmichStore()
		store.currentUserId = 'me'
		store.timelineAssets[BUCKET] = [ownA]
		store.enterSelectionMode()
		store.toggleAssetSelection(ownA.id)

		wrapper = mount(App, { global: { stubs: { RouterView: true } } })
		await flushPromises()

		// On timeline route, Remove from this tag must not appear
		expect(findButton('Remove from this tag')).toBeUndefined()
	})

	it('treats not_found as no-op in Remove from this tag and patches earlier chunks when a later chunk fails', async () => {
		route.name = 'tag-detail'
		route.params = { id: TAG_TRAVEL.id }
		route.fullPath = `/tags/${TAG_TRAVEL.id}`

		const store = useImmichStore()
		store.currentUserId = 'me'
		store.currentTagId = TAG_TRAVEL.id
		store.tagAssets = [ownA, ownB]
		store.enterSelectionMode()
		store.toggleAssetSelection(ownA.id)
		store.toggleAssetSelection(ownB.id)

		apiMocks.untagAssets.mockResolvedValueOnce({
			data: [
				{ id: ownA.id, success: true },
				{ id: ownB.id, success: false, error: 'not_found' },
			],
		})

		wrapper = mount(App, { global: { stubs: { RouterView: true } } })
		await flushPromises()

		await findButton('Remove from this tag').trigger('click')
		await flushPromises()

		expect(store.tagAssets.map(a => a.id)).toEqual([ownB.id])
		expect(dialogMocks.showError).not.toHaveBeenCalled()
		expect(dialogMocks.showSuccess).toHaveBeenCalled()

		// Now test chunked partial failure (>500 assets): chunk 1 succeeds, chunk 2 throws
		vi.clearAllMocks()
		const manyAssets = Array.from({ length: 502 }, (_, i) => ({
			id: `11111111-1111-1111-1111-${String(i + 1).padStart(12, '0')}`,
			ownerId: 'me',
		}))
		store.tagAssets = [...manyAssets]
		store.enterSelectionMode()
		manyAssets.forEach(a => store.toggleAssetSelection(a.id))
		await flushPromises()

		apiMocks.untagAssets
			.mockResolvedValueOnce({
				data: manyAssets.slice(0, 500).map(a => ({ id: a.id, success: true })),
			})
			.mockRejectedValueOnce(new Error('Timeout'))

		await findButton('Remove from this tag').trigger('click')
		await flushPromises()

		// First 500 assets were removed from the grid even though chunk 2 failed
		expect(store.tagAssets).toHaveLength(2)
		expect(dialogMocks.showError).toHaveBeenCalledWith('500 removed before error: Timeout')
		expect(store.isSelectionMode).toBe(false)
	})
})
