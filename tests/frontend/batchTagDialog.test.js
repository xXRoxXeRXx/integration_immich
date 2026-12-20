/** @vitest-environment jsdom */
import { createPinia, setActivePinia } from 'pinia'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const apiMocks = vi.hoisted(() => ({
	getTags: vi.fn(),
	upsertTags: vi.fn(),
	updateTag: vi.fn(),
	deleteTag: vi.fn(),
	tagAssets: vi.fn(),
	untagAssets: vi.fn(),
	getAssetInfo: vi.fn(),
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
	isLockedAsset: vi.fn(() => false),
}))

const dialogMocks = vi.hoisted(() => ({
	showSuccess: vi.fn(),
	showError: vi.fn(),
}))

vi.mock('../../src/services/api.js', () => apiMocks)
vi.mock('@nextcloud/dialogs', () => dialogMocks)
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
	NcDialog: {
		props: ['name'],
		emits: ['closing'],
		template: '<div class="nc-dialog" :data-name="name"><slot /><div class="nc-dialog__actions"><slot name="actions" /></div></div>',
	},
	NcButton: {
		props: ['disabled', 'variant'],
		emits: ['click'],
		template: '<button type="button" v-bind="$attrs" :disabled="disabled" :data-variant="variant" @click="$emit(\'click\')"><slot name="icon" /><slot /></button>',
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
	NcLoadingIcon: { template: '<span class="nc-loading" />' },
	NcNoteCard: {
		props: ['type', 'text', 'showAlert'],
		template: '<div class="nc-note-card" :data-type="type">{{ text }}<slot /><slot name="actions" /></div>',
	},
	NcRadioGroup: {
		props: ['modelValue', 'label', 'hideLabel'],
		emits: ['update:modelValue'],
		provide() {
			return {
				ncRadioSelect: (val) => this.$emit('update:modelValue', val),
			}
		},
		template: '<fieldset class="nc-radio-group" :aria-label="label"><slot /></fieldset>',
	},
	NcRadioGroupButton: {
		props: ['value', 'label', 'ariaLabel', 'disabled'],
		inject: { ncRadioSelect: { default: () => () => {} } },
		template: '<button type="button" :data-mode="value" :disabled="disabled" @click="ncRadioSelect(value)">{{ label }}</button>',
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
			<button
				v-if="showTrailingButton"
				type="button"
				class="nc-text-field__trailing"
				:aria-label="trailingButtonLabel"
				@click="$emit('trailing-button-click')"
			>{{ trailingButtonLabel }}</button>
		</div>`,
	},
}))

import BatchTagDialog from '../../src/components/BatchTagDialog.vue'
import { useTagsStore } from '../../src/store/tags.js'
import { useImmichStore } from '../../src/store/immich.js'

const TAG_TRAVEL = { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', name: 'Travel', value: 'Travel', color: '#0082c9', parentId: null }
const TAG_JAPAN = { id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', name: 'Japan', value: 'Travel/Japan', color: '#dc2626', parentId: TAG_TRAVEL.id }
const TAG_FOOD = { id: 'cccccccc-cccc-cccc-cccc-cccccccccccc', name: 'Food', value: 'Food', color: null, parentId: null }
const ASSET_1 = '11111111-1111-1111-1111-111111111111'
const ASSET_2 = '22222222-2222-2222-2222-222222222222'

let wrapper

beforeEach(() => {
	setActivePinia(createPinia())
	vi.clearAllMocks()
	apiMocks.getTags.mockResolvedValue({
		data: {
			tags: [TAG_TRAVEL, TAG_JAPAN, TAG_FOOD],
			capabilities: { canCreate: true, canUpdate: true, canDelete: true, canTagAssets: true },
		},
	})
	apiMocks.tagAssets.mockResolvedValue({ data: [{ id: ASSET_1, success: true }, { id: ASSET_2, success: true }] })
	apiMocks.untagAssets.mockResolvedValue({ data: [{ id: ASSET_1, success: true }, { id: ASSET_2, success: true }] })
})

afterEach(() => {
	wrapper?.unmount()
	wrapper = null
})

describe('BatchTagDialog', () => {
	it('filters collapsible tag tree, selects multiple tags, and assigns them in Add mode without per-asset GET calls', async () => {
		const store = useImmichStore()
		store.lightbox.assets = [{ id: ASSET_1, tags: [] }, { id: ASSET_2 }]

		wrapper = mount(BatchTagDialog, {
			props: { assetIds: [ASSET_1, ASSET_2] },
		})
		await flushPromises()

		// Tree starts collapsed: Travel and Food visible, Japan hidden until expanded or filtered
		expect(wrapper.text()).toContain('Travel')
		expect(wrapper.text()).toContain('Food')
		expect(wrapper.text()).not.toContain('Japan')

		// Filter narrows tree and auto-expands parent branch to show Japan
		const filterInput = wrapper.find('input[aria-label="Filter tags"]')
		await filterInput.setValue('jap')
		await flushPromises()
		expect(wrapper.text()).toContain('Travel')
		expect(wrapper.text()).toContain('Japan')
		expect(wrapper.text()).not.toContain('Food')

		// Check Japan
		const japanCheckbox = wrapper.find(`[data-tag-id="${TAG_JAPAN.id}"] input[type="checkbox"]`)
		await japanCheckbox.setValue(true)

		// Clear filter and also check Food (neutral dot when color is unset)
		await filterInput.setValue('')
		await flushPromises()
		const foodRow = wrapper.find(`[data-tag-id="${TAG_FOOD.id}"]`)
		expect(foodRow.find('.batch-tag-dialog__dot').classes()).toContain('batch-tag-dialog__dot--neutral')
		const foodCheckbox = foodRow.find('input[type="checkbox"]')
		await foodCheckbox.setValue(true)

		// Submit in Add tags mode
		const submitBtn = wrapper.find('.nc-dialog__actions button[data-variant="primary"]')
		expect(submitBtn.attributes('disabled')).toBeUndefined()
		await submitBtn.trigger('click')
		await flushPromises()

		// Bulk PUT /tags/assets called with both tag IDs and both asset IDs; no GET /assets/{id}
		expect(apiMocks.tagAssets).toHaveBeenCalledTimes(1)
		expect(apiMocks.tagAssets).toHaveBeenCalledWith(
			expect.arrayContaining([TAG_JAPAN.id, TAG_FOOD.id]),
			[ASSET_1, ASSET_2],
		)
		expect(apiMocks.getAssetInfo).not.toHaveBeenCalled()
		expect(dialogMocks.showSuccess).toHaveBeenCalled()
		expect(wrapper.emitted('applied')).toBeTruthy()
		expect(wrapper.emitted('applied')[0][0]).toMatchObject({
			mode: 'add',
			assetIds: [ASSET_1, ASSET_2],
		})
		// Hydrated lightbox asset updated, unhydrated asset left undefined
		expect(store.lightbox.assets[0].tags.map(t => t.id)).toEqual([TAG_JAPAN.id, TAG_FOOD.id])
		expect(store.lightbox.assets[1].tags).toBeUndefined()
	})

	it('switches to Remove tags mode, calls untagAssets for each checked tag, and updates tag-detail and lightbox caches', async () => {
		const store = useImmichStore()
		store.currentTagId = TAG_FOOD.id
		store.tagAssets = [{ id: ASSET_1 }, { id: ASSET_2 }, { id: '33333333-3333-3333-3333-333333333333' }]
		store.lightbox.assets = [{ id: ASSET_1, tags: [TAG_TRAVEL, TAG_FOOD] }]

		wrapper = mount(BatchTagDialog, {
			props: { assetIds: [ASSET_1, ASSET_2], currentTagId: TAG_FOOD.id },
		})
		await flushPromises()

		// Switch to Remove tags mode
		await wrapper.find('button[data-mode="remove"]').trigger('click')
		await flushPromises()

		// Select Travel and Food
		await wrapper.find(`[data-tag-id="${TAG_TRAVEL.id}"] input[type="checkbox"]`).setValue(true)
		await wrapper.find(`[data-tag-id="${TAG_FOOD.id}"] input[type="checkbox"]`).setValue(true)

		// Submit in Remove tags mode
		const submitBtn = wrapper.find('.nc-dialog__actions button[data-variant="error"]')
		expect(submitBtn.text().trim()).toBe('Remove tags')
		await submitBtn.trigger('click')
		await flushPromises()

		expect(apiMocks.tagAssets).not.toHaveBeenCalled()
		expect(apiMocks.untagAssets).toHaveBeenCalledTimes(2)
		expect(apiMocks.untagAssets).toHaveBeenCalledWith(TAG_TRAVEL.id, [ASSET_1, ASSET_2])
		expect(apiMocks.untagAssets).toHaveBeenCalledWith(TAG_FOOD.id, [ASSET_1, ASSET_2])
		expect(apiMocks.getAssetInfo).not.toHaveBeenCalled()
		expect(dialogMocks.showSuccess).toHaveBeenCalled()
		expect(wrapper.emitted('applied')[0][0]).toMatchObject({
			mode: 'remove',
			assetIds: [ASSET_1, ASSET_2],
		})
		// Removed from current tag detail view immediately
		expect(store.tagAssets.map(a => a.id)).toEqual(['33333333-3333-3333-3333-333333333333'])
		// Removed from hydrated lightbox asset
		expect(store.lightbox.assets[0].tags).toEqual([])
	})

	it('creates a new tag inline when canCreate is true, pre-selects it, and hides inline creation when canCreate is false', async () => {
		const TAG_KYOTO = {
			id: 'dddddddd-dddd-dddd-dddd-dddddddddddd',
			name: 'Kyoto',
			value: 'Travel/Kyoto',
			color: null,
			parentId: TAG_TRAVEL.id,
		}
		apiMocks.upsertTags.mockResolvedValueOnce({ data: { tags: [TAG_TRAVEL, TAG_KYOTO] } })
		apiMocks.getTags
			.mockResolvedValueOnce({
				data: {
					tags: [TAG_TRAVEL, TAG_JAPAN, TAG_FOOD],
					capabilities: { canCreate: true, canUpdate: true, canDelete: true, canTagAssets: true },
				},
			})
			.mockResolvedValueOnce({
				data: {
					tags: [TAG_TRAVEL, TAG_JAPAN, TAG_KYOTO, TAG_FOOD],
					capabilities: { canCreate: true, canUpdate: true, canDelete: true, canTagAssets: true },
				},
			})

		wrapper = mount(BatchTagDialog, {
			props: { assetIds: [ASSET_1] },
		})
		await flushPromises()

		const createInput = wrapper.find('input[aria-label="Create new tag"]')
		expect(createInput.exists()).toBe(true)
		await createInput.setValue('Travel/Kyoto')
		await wrapper.find('.batch-tag-dialog__create .nc-text-field__trailing').trigger('click')
		await flushPromises()

		expect(apiMocks.upsertTags).toHaveBeenCalledWith(['Travel/Kyoto'])
		// Newly created tag is visible (Travel auto-expanded) and pre-selected
		const kyotoCheckbox = wrapper.find(`[data-tag-id="${TAG_KYOTO.id}"] input[type="checkbox"]`)
		expect(kyotoCheckbox.exists()).toBe(true)
		expect(kyotoCheckbox.element.checked).toBe(true)

		// Now verify canCreate=false hides inline creation
		wrapper.unmount()
		const tagsStore = useTagsStore()
		tagsStore.reset()
		apiMocks.getTags.mockResolvedValueOnce({
			data: {
				tags: [TAG_TRAVEL, TAG_FOOD],
				capabilities: { canCreate: false, canUpdate: false, canDelete: false, canTagAssets: true },
			},
		})
		wrapper = mount(BatchTagDialog, {
			props: { assetIds: [ASSET_1] },
		})
		await flushPromises()

		expect(wrapper.find('input[aria-label="Create new tag"]').exists()).toBe(false)
	})

	it('handles per-item success: false responses in Add and Remove modes without claiming full success', async () => {
		const store = useImmichStore()
		store.lightbox.assets = [
			{ id: ASSET_1, tags: [] },
			{ id: ASSET_2, tags: [] },
		]
		apiMocks.tagAssets.mockResolvedValueOnce({
			data: [
				{ id: ASSET_1, success: true },
				{ id: ASSET_2, success: false, error: 'duplicate' },
			],
		})

		wrapper = mount(BatchTagDialog, {
			props: { assetIds: [ASSET_1, ASSET_2] },
		})
		await flushPromises()

		await wrapper.find(`[data-tag-id="${TAG_FOOD.id}"] input[type="checkbox"]`).setValue(true)
		await wrapper.find('.nc-dialog__actions button[data-variant="primary"]').trigger('click')
		await flushPromises()

		// Only ASSET_1 patched, ASSET_2 left untouched, partial-failure error toast shown
		expect(store.lightbox.assets[0].tags.map(t => t.id)).toEqual([TAG_FOOD.id])
		expect(store.lightbox.assets[1].tags).toEqual([])
		expect(dialogMocks.showSuccess).not.toHaveBeenCalled()
		expect(dialogMocks.showError).toHaveBeenCalledWith('1 updated, 1 failed')
		expect(wrapper.emitted('applied')[0][0]).toMatchObject({
			mode: 'add',
			assetIds: [ASSET_1],
		})

		// Now test total failure in Remove mode (real error, not 'not_found'): nothing patched, dialog stays open
		wrapper.unmount()
		vi.clearAllMocks()
		store.currentTagId = TAG_FOOD.id
		store.tagAssets = [{ id: ASSET_1, tags: [TAG_FOOD] }, { id: ASSET_2, tags: [TAG_FOOD] }]
		apiMocks.untagAssets.mockResolvedValueOnce({
			data: [
				{ id: ASSET_1, success: false, error: 'no_permission' },
				{ id: ASSET_2, success: false, error: 'no_permission' },
			],
		})

		wrapper = mount(BatchTagDialog, {
			props: { assetIds: [ASSET_1, ASSET_2], currentTagId: TAG_FOOD.id },
		})
		await flushPromises()

		await wrapper.find('button[data-mode="remove"]').trigger('click')
		await flushPromises()
		await wrapper.find(`[data-tag-id="${TAG_FOOD.id}"] input[type="checkbox"]`).setValue(true)
		await wrapper.find('.nc-dialog__actions button[data-variant="error"]').trigger('click')
		await flushPromises()

		expect(store.tagAssets.map(a => a.id)).toEqual([ASSET_1, ASSET_2])
		expect(store.tagAssets[0].tags.map(t => t.id)).toEqual([TAG_FOOD.id])
		expect(dialogMocks.showSuccess).not.toHaveBeenCalled()
		expect(dialogMocks.showError).toHaveBeenCalledWith('Error updating tags')
		expect(wrapper.emitted('applied')).toBeFalsy()
		expect(wrapper.emitted('close')).toBeFalsy()
	})

	it('treats not_found as a no-op success when removing tags from a mixed selection', async () => {
		const store = useImmichStore()
		store.currentTagId = TAG_TRAVEL.id
		store.tagAssets = [
			{ id: ASSET_1, tags: [TAG_TRAVEL] },
			{ id: ASSET_2, tags: [TAG_JAPAN] },
		]
		apiMocks.untagAssets.mockResolvedValueOnce({
			data: [
				{ id: ASSET_1, success: true },
				{ id: ASSET_2, success: false, error: 'not_found' },
			],
		})

		wrapper = mount(BatchTagDialog, {
			props: { assetIds: [ASSET_1, ASSET_2], currentTagId: TAG_TRAVEL.id },
		})
		await flushPromises()

		await wrapper.find('button[data-mode="remove"]').trigger('click')
		await flushPromises()
		await wrapper.find(`[data-tag-id="${TAG_TRAVEL.id}"] input[type="checkbox"]`).setValue(true)
		await wrapper.find('.nc-dialog__actions button[data-variant="error"]').trigger('click')
		await flushPromises()

		// ASSET_1 removed; ASSET_2 (descendant-only, not_found) stays in parent grid, and zero failures reported
		expect(store.tagAssets.map(a => a.id)).toEqual([ASSET_2])
		expect(dialogMocks.showError).not.toHaveBeenCalled()
		expect(dialogMocks.showSuccess).toHaveBeenCalledWith('Tags removed from 2 photo(s)')
		expect(wrapper.emitted('close')).toBeTruthy()
	})

	it('patches store after each successful tag/chunk in Remove mode when a later request throws', async () => {
		const store = useImmichStore()
		store.currentTagId = TAG_TRAVEL.id
		store.tagAssets = [{ id: ASSET_1, tags: [TAG_TRAVEL, TAG_FOOD] }]
		apiMocks.untagAssets
			.mockResolvedValueOnce({ data: [{ id: ASSET_1, success: true }] })
			.mockRejectedValueOnce(new Error('Network timeout'))

		wrapper = mount(BatchTagDialog, {
			props: { assetIds: [ASSET_1], currentTagId: TAG_TRAVEL.id },
		})
		await flushPromises()

		await wrapper.find('button[data-mode="remove"]').trigger('click')
		await flushPromises()
		await wrapper.find(`[data-tag-id="${TAG_TRAVEL.id}"] input[type="checkbox"]`).setValue(true)
		await wrapper.find(`[data-tag-id="${TAG_FOOD.id}"] input[type="checkbox"]`).setValue(true)
		await wrapper.find('.nc-dialog__actions button[data-variant="error"]').trigger('click')
		await flushPromises()

		// First tag (TAG_TRAVEL) was already patched into the store before the second tag failed
		expect(store.tagAssets).toEqual([])
		expect(dialogMocks.showError).toHaveBeenCalledWith('1 updated before error: Network timeout')
		expect(wrapper.emitted('applied')?.[0]?.[0]).toMatchObject({
			mode: 'remove',
			assetIds: [ASSET_1],
		})
	})
})
