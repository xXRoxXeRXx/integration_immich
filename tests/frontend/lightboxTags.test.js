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

const mockRoute = reactive({ name: 'timeline', params: {}, query: {} })
const mockRouterPush = vi.fn()
vi.mock('vue-router', () => ({
	useRoute: () => mockRoute,
	useRouter: () => ({ push: mockRouterPush }),
}))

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
vi.mock('@nextcloud/dialogs', () => ({
	showSuccess: (...args) => mockShowSuccess(...args),
	showError: (...args) => mockShowError(...args),
	FilePickerClosed: class FilePickerClosed extends Error {},
	getFilePickerBuilder: () => ({
		setMultiSelect() { return this },
		allowDirectories() { return this },
		addButton() { return this },
		build: () => ({ pick: vi.fn() }),
	}),
}))

vi.mock('@nextcloud/vue', () => ({
	NcButton: {
		props: ['variant', 'disabled'],
		emits: ['click'],
		template: '<button type="button" v-bind="$attrs" :disabled="disabled" @click="$emit(\'click\', $event)"><slot name="icon" /><slot /></button>',
	},
	NcChip: {
		props: ['text', 'noClose', 'variant', 'ariaLabelClose', 'title'],
		emits: ['click', 'close'],
		template: '<span v-bind="$attrs" :title="title"><button type="button" class="ic-lb-tag-chip__link" :title="title" @click="$emit(\'click\', $event)"><slot name="icon" /><span class="ic-lb-tag-chip__label">{{ text }}</span></button><button v-if="!noClose" type="button" class="ic-lb-tag-chip__remove" :aria-label="ariaLabelClose" @click.stop="$emit(\'close\')">×</button></span>',
	},
	NcDialog: {
		props: ['name'],
		template: '<div class="nc-dialog-stub"><slot /><div class="nc-dialog-actions"><slot name="actions" /></div></div>',
	},
	NcLoadingIcon: { template: '<span class="nc-loading-stub" />' },
	NcListItem: {
		props: ['name', 'active', 'compact', 'title'],
		emits: ['click'],
		template: '<button type="button" v-bind="$attrs" class="nc-list-item-stub" :data-name="name" :title="title" @click="$emit(\'click\', $event)"><slot name="icon" /><span>{{ name }}</span><slot name="details" /></button>',
	},
	NcNoteCard: {
		props: ['type', 'text', 'showAlert'],
		template: '<div class="nc-note-card" :data-type="type">{{ text }}<slot /><slot name="actions" /></div>',
	},
	NcTextField: {
		props: ['modelValue', 'label', 'placeholder', 'showTrailingButton', 'trailingButtonLabel'],
		emits: ['update:modelValue', 'trailing-button-click'],
		methods: {
			focus() {},
			onInput(e) {
				this.$emit('update:modelValue', e.target.value)
			},
		},
		template: `
			<div class="nc-text-field-stub">
				<input
					:value="modelValue"
					:aria-label="label"
					:placeholder="placeholder"
					@input="onInput"
				/>
				<button
					v-if="showTrailingButton"
					type="button"
					class="nc-text-field-trailing-btn"
					:aria-label="trailingButtonLabel"
					@click="$emit('trailing-button-click')"
				>Submit</button>
			</div>
		`,
	},
}))

vi.mock('@nextcloud/initial-state', () => ({
	loadState: () => ({}),
}))

vi.mock('../../src/services/storage.js', () => ({
	appStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
}))

const mockGetAssetInfo = vi.fn()
const mockGetTags = vi.fn()
const mockUpsertTags = vi.fn()
const mockUpdateTag = vi.fn()
const mockDeleteTag = vi.fn()
const mockTagAssets = vi.fn()
const mockUntagAssets = vi.fn()

vi.mock('../../src/services/api.js', () => ({
	getStack: vi.fn(),
	updateStack: vi.fn(),
	removeStackAsset: vi.fn(),
	deleteStack: vi.fn(),
	getAssetInfo: (...args) => mockGetAssetInfo(...args),
	downloadAssets: vi.fn(),
	saveAssetsToNextcloud: vi.fn(),
	updateAsset: vi.fn(),
	getAlbums: vi.fn().mockResolvedValue({ data: [] }),
	addAssetsToAlbum: vi.fn(),
	createAlbum: vi.fn(),
	deleteAssets: vi.fn(),
	restoreAssets: vi.fn(),
	getTags: (...args) => mockGetTags(...args),
	upsertTags: (...args) => mockUpsertTags(...args),
	updateTag: (...args) => mockUpdateTag(...args),
	deleteTag: (...args) => mockDeleteTag(...args),
	tagAssets: (...args) => mockTagAssets(...args),
	untagAssets: (...args) => mockUntagAssets(...args),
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
import { useTagsStore } from '../../src/store/tags.js'

const TAG_TRAVEL = {
	id: 'a1b2c3d4-e5f6-7890-abcd-000000000001',
	name: 'Travel',
	value: 'Travel',
	color: null,
	parentId: null,
}
const TAG_JAPAN = {
	id: 'a1b2c3d4-e5f6-7890-abcd-000000000002',
	name: 'Japan',
	value: 'Travel/Japan',
	color: '#0082c9',
	parentId: TAG_TRAVEL.id,
}
const TAG_FAMILY = {
	id: 'a1b2c3d4-e5f6-7890-abcd-000000000003',
	name: 'Family',
	value: 'Family',
	color: '#46ba61',
	parentId: null,
}

const ASSET_1 = '11111111-2222-3333-4444-555555555551'

function mountLightbox() {
	return mount(LightboxView, {
		global: {
			stubs: {
				Teleport: true,
			},
		},
	})
}

describe('LightboxView tags', () => {
	beforeEach(() => {
		setActivePinia(createPinia())
		registeredHotKeys.length = 0
		mockRoute.name = 'timeline'
		mockRoute.params = {}
		mockRoute.query = {}
		mockRouterPush.mockReset()
		mockShowSuccess.mockReset()
		mockShowError.mockReset()
		mockGetAssetInfo.mockReset()
		mockGetTags.mockReset()
		mockUpsertTags.mockReset()
		mockUpdateTag.mockReset()
		mockDeleteTag.mockReset()
		mockTagAssets.mockReset()
		mockUntagAssets.mockReset()

		mockGetTags.mockResolvedValue({
			data: {
				tags: [TAG_TRAVEL, TAG_JAPAN, TAG_FAMILY],
				capabilities: {
					canCreate: true,
					canUpdate: true,
					canDelete: true,
					canTagAssets: true,
				},
			},
		})
	})

	it('hydrates missing tags even when exifInfo is already present and renders chips with color dots and tooltips', async () => {
		mockGetAssetInfo.mockResolvedValue({
			data: {
				id: ASSET_1,
				exifInfo: { make: 'Fujifilm', model: 'X-T5' },
				tags: [TAG_JAPAN, TAG_TRAVEL],
			},
		})

		const store = useImmichStore()
		store.currentUserId = 'u-me'
		store.openLightbox([
			{
				id: ASSET_1,
				type: 'IMAGE',
				isImage: true,
				ownerId: 'u-me',
				visibility: 'timeline',
				originalFileName: 'kyoto.jpg',
				exifInfo: { make: 'Fujifilm', model: 'X-T5' },
			},
		], 0)

		const wrapper = mountLightbox()
		await flushPromises()

		expect(mockGetAssetInfo).toHaveBeenCalledWith(ASSET_1, false)
		expect(store.lightbox.assets[0].tags).toHaveLength(2)

		// Open info panel
		await wrapper.find('button[title="Info"]').trigger('click')
		await flushPromises()

		const chips = wrapper.findAll('.ic-lb-tag-chip')
		expect(chips).toHaveLength(2)

		const japanLink = chips.find(c => c.text().includes('Travel/Japan')).find('.ic-lb-tag-chip__link')
		expect(japanLink.attributes('title')).toBe('Travel/Japan')
		const dot = japanLink.find('.ic-lb-tag-chip__dot')
		expect(dot.exists()).toBe(true)
		expect(dot.attributes('style')).toContain('background-color')

		// Travel has no color -> renders neutral fallback dot
		const travelLink = chips.find(c => c.text().trim() === 'Travel' || c.find('.ic-lb-tag-chip__link').text() === 'Travel').find('.ic-lb-tag-chip__link')
		const travelDot = travelLink.find('.ic-lb-tag-chip__dot')
		expect(travelDot.exists()).toBe(true)
		expect(travelDot.classes()).toContain('ic-lb-tag-chip__dot--neutral')
	})

	it('closes lightbox and navigates to /tags/:id when clicking a tag chip', async () => {
		mockGetAssetInfo.mockResolvedValue({
			data: {
				id: ASSET_1,
				tags: [TAG_JAPAN],
			},
		})

		const store = useImmichStore()
		store.currentUserId = 'u-me'
		store.openLightbox([
			{
				id: ASSET_1,
				type: 'IMAGE',
				isImage: true,
				ownerId: 'u-me',
				visibility: 'timeline',
				exifInfo: { make: 'Sony' },
				tags: [TAG_JAPAN],
			},
		], 0)

		const wrapper = mountLightbox()
		await flushPromises()

		await wrapper.find('button[title="Info"]').trigger('click')
		await flushPromises()

		await wrapper.find('.ic-lb-tag-chip__link').trigger('click')
		await flushPromises()

		expect(store.lightbox.visible).toBe(false)
		expect(mockRouterPush).toHaveBeenCalledWith({
			name: 'tag-detail',
			params: { id: TAG_JAPAN.id },
		})
	})

	it('removes a tag directly from its info-panel chip when owned and canTagAssets is true', async () => {
		mockUntagAssets.mockResolvedValue({ data: [{ id: ASSET_1, success: true }] })

		const store = useImmichStore()
		store.currentUserId = 'u-me'
		store.openLightbox([
			{
				id: ASSET_1,
				type: 'IMAGE',
				isImage: true,
				ownerId: 'u-me',
				visibility: 'timeline',
				exifInfo: { make: 'Sony' },
				tags: [TAG_TRAVEL, TAG_JAPAN],
			},
		], 0)

		const wrapper = mountLightbox()
		await flushPromises()

		await wrapper.find('button[title="Info"]').trigger('click')
		await flushPromises()

		const japanChip = wrapper.findAll('.ic-lb-tag-chip').find(c => c.text().includes('Travel/Japan'))
		const removeBtn = japanChip.find('.ic-lb-tag-chip__remove')
		expect(removeBtn.exists()).toBe(true)

		await removeBtn.trigger('click')
		await flushPromises()

		expect(mockUntagAssets).toHaveBeenCalledWith(TAG_JAPAN.id, [ASSET_1])
		expect(wrapper.findAll('.ic-lb-tag-chip')).toHaveLength(1)
		expect(store.lightbox.assets[0].tags.map(t => t.id)).toEqual([TAG_TRAVEL.id])
		expect(mockShowSuccess).toHaveBeenCalled()
	})

	it('opens the slide-out tag picker panel, filters/expands tree, and toggles tag assignment', async () => {
		mockTagAssets.mockResolvedValue({ data: [{ id: ASSET_1, success: true }] })
		mockUntagAssets.mockResolvedValue({ data: [{ id: ASSET_1, success: true }] })

		const store = useImmichStore()
		store.currentUserId = 'u-me'
		store.openLightbox([
			{
				id: ASSET_1,
				type: 'IMAGE',
				isImage: true,
				ownerId: 'u-me',
				visibility: 'timeline',
				exifInfo: { make: 'Sony' },
				tags: [TAG_JAPAN],
			},
		], 0)

		const wrapper = mountLightbox()
		await flushPromises()

		const tagToolbarBtn = wrapper.find('button[title="Tags"]')
		expect(tagToolbarBtn.exists()).toBe(true)
		await tagToolbarBtn.trigger('click')
		await flushPromises()

		expect(wrapper.find('.ic-lb').classes()).toContain('ic-lb--info')
		const panel = wrapper.find('.ic-lb-tag-panel')
		expect(panel.exists()).toBe(true)

		// Initially roots (Family, Travel) are visible; Japan is collapsed under Travel
		expect(panel.findAll('.ic-lb-tag-panel__row')).toHaveLength(2)

		// Expand Travel
		await panel.find('.ic-lb-tag-panel__chevron').trigger('click')
		await flushPromises()
		expect(panel.findAll('.ic-lb-tag-panel__row')).toHaveLength(3)

		// Japan should be checked, Family should not
		const japanRowBtn = panel.findAll('.ic-lb-tag-panel__row-btn').find(b => b.text().includes('Japan'))
		const familyRowBtn = panel.findAll('.ic-lb-tag-panel__row-btn').find(b => b.text().includes('Family'))
		expect(japanRowBtn.attributes('aria-pressed')).toBe('true')
		expect(familyRowBtn.attributes('aria-pressed')).toBe('false')

		// Click Family to assign it
		await familyRowBtn.trigger('click')
		await flushPromises()
		expect(mockTagAssets).toHaveBeenCalledWith([TAG_FAMILY.id], [ASSET_1])
		expect(store.lightbox.assets[0].tags.map(t => t.id)).toContain(TAG_FAMILY.id)

		// Filter by "Japan" auto-expands Travel and shows Travel + Japan
		const filterInput = wrapper.find('input[aria-label="Filter tags"]')
		await filterInput.setValue('Japan')
		await flushPromises()
		expect(wrapper.findAll('.ic-lb-tag-panel__row').map(r => r.text().trim())).toEqual(['Travel', 'Japan'])

		// Click Japan to unassign it
		const filteredJapanBtn = wrapper.findAll('.ic-lb-tag-panel__row-btn').find(b => b.text().includes('Japan'))
		await filteredJapanBtn.trigger('click')
		await flushPromises()
		expect(mockUntagAssets).toHaveBeenCalledWith(TAG_JAPAN.id, [ASSET_1])
		expect(store.lightbox.assets[0].tags.map(t => t.id)).not.toContain(TAG_JAPAN.id)
	})

	it('supports inline tag creation and auto-assignment in the slide-out picker when canCreate is true', async () => {
		const TAG_KYOTO = {
			id: 'a1b2c3d4-e5f6-7890-abcd-000000000004',
			name: 'Kyoto',
			value: 'Travel/Kyoto',
			color: null,
			parentId: TAG_TRAVEL.id,
		}
		mockUpsertTags.mockResolvedValue({ data: { tags: [TAG_TRAVEL, TAG_KYOTO] } })
		mockGetTags
			.mockResolvedValueOnce({
				data: {
					tags: [TAG_TRAVEL, TAG_JAPAN, TAG_FAMILY],
					capabilities: { canCreate: true, canUpdate: true, canDelete: true, canTagAssets: true },
				},
			})
			.mockResolvedValueOnce({
				data: {
					tags: [TAG_TRAVEL, TAG_JAPAN, TAG_FAMILY, TAG_KYOTO],
					capabilities: { canCreate: true, canUpdate: true, canDelete: true, canTagAssets: true },
				},
			})
		mockTagAssets.mockResolvedValue({ data: [{ id: ASSET_1, success: true }] })

		const store = useImmichStore()
		store.currentUserId = 'u-me'
		store.openLightbox([
			{
				id: ASSET_1,
				type: 'IMAGE',
				isImage: true,
				ownerId: 'u-me',
				visibility: 'timeline',
				exifInfo: { make: 'Sony' },
				tags: [],
			},
		], 0)

		const wrapper = mountLightbox()
		await flushPromises()

		await wrapper.find('button[title="Tags"]').trigger('click')
		await flushPromises()

		const newTrigger = wrapper.find('.ic-lb-tag-panel__new-trigger')
		expect(newTrigger.exists()).toBe(true)
		await newTrigger.trigger('click')
		await flushPromises()

		const createInput = wrapper.find('input[aria-label="Tag name or path"]')
		expect(createInput.exists()).toBe(true)
		await createInput.setValue('Travel/Kyoto')
		await flushPromises()

		await wrapper.find('.ic-lb-tag-panel__new-form .nc-text-field-trailing-btn').trigger('click')
		await flushPromises()

		expect(mockUpsertTags).toHaveBeenCalledWith(['Travel/Kyoto'])
		expect(mockTagAssets).toHaveBeenCalledWith([TAG_KYOTO.id], [ASSET_1])
		expect(store.lightbox.assets[0].tags.map(t => t.id)).toContain(TAG_KYOTO.id)
		expect(mockShowSuccess).toHaveBeenCalled()
	})

	it('hides inline tag creation when canTagAssets is true but canCreate is false', async () => {
		mockGetTags.mockResolvedValue({
			data: {
				tags: [TAG_TRAVEL, TAG_JAPAN],
				capabilities: { canCreate: false, canUpdate: false, canDelete: false, canTagAssets: true },
			},
		})

		const store = useImmichStore()
		store.currentUserId = 'u-me'
		store.openLightbox([
			{
				id: ASSET_1,
				type: 'IMAGE',
				isImage: true,
				ownerId: 'u-me',
				visibility: 'timeline',
				exifInfo: { make: 'Sony' },
				tags: [TAG_JAPAN],
			},
		], 0)

		const wrapper = mountLightbox()
		await flushPromises()

		expect(wrapper.find('button[title="Tags"]').exists()).toBe(true)
		await wrapper.find('button[title="Tags"]').trigger('click')
		await flushPromises()

		expect(wrapper.find('.ic-lb-tag-panel').exists()).toBe(true)
		expect(wrapper.find('.ic-lb-tag-panel__new-trigger').exists()).toBe(false)
	})

	it.each([
		['partner-shared', { ownerId: 'u-partner', visibility: 'timeline', isTrashed: false }, true],
		['locked', { ownerId: 'u-me', visibility: 'locked', isTrashed: false }, true],
		['trashed', { ownerId: 'u-me', visibility: 'timeline', isTrashed: true }, true],
		['read-only (canTagAssets=false)', { ownerId: 'u-me', visibility: 'timeline', isTrashed: false }, false],
	])('hides all tag editing controls for %s assets', async (_label, overrides, canTagAssets) => {
		mockGetTags.mockResolvedValue({
			data: {
				tags: [TAG_TRAVEL, TAG_JAPAN],
				capabilities: { canCreate: canTagAssets, canUpdate: canTagAssets, canDelete: canTagAssets, canTagAssets },
			},
		})

		const store = useImmichStore()
		store.currentUserId = 'u-me'
		store.openLightbox([
			{
				id: ASSET_1,
				type: 'IMAGE',
				isImage: true,
				exifInfo: { make: 'Sony' },
				tags: [TAG_JAPAN],
				...overrides,
			},
		], 0)

		const wrapper = mountLightbox()
		await flushPromises()

		// Toolbar tag button must be hidden
		expect(wrapper.find('button[title="Tags"]').exists()).toBe(false)

		// Open info panel: chip still renders read-only, remove button must be hidden
		await wrapper.find('button[title="Info"]').trigger('click')
		await flushPromises()

		expect(wrapper.findAll('.ic-lb-tag-chip')).toHaveLength(1)
		expect(wrapper.find('.ic-lb-tag-chip__remove').exists()).toBe(false)
	})

	it('closes an open tag picker panel when navigating to a non-taggable asset', async () => {
		const ASSET_2 = '11111111-2222-3333-4444-555555555552'
		const store = useImmichStore()
		store.currentUserId = 'u-me'
		store.openLightbox([
			{
				id: ASSET_1,
				type: 'IMAGE',
				isImage: true,
				ownerId: 'u-me',
				visibility: 'timeline',
				exifInfo: { make: 'Sony' },
				tags: [TAG_JAPAN],
			},
			{
				id: ASSET_2,
				type: 'IMAGE',
				isImage: true,
				ownerId: 'u-partner',
				visibility: 'timeline',
				exifInfo: { make: 'Canon' },
				tags: [],
			},
		], 0)

		const wrapper = mountLightbox()
		await flushPromises()

		await wrapper.find('button[title="Tags"]').trigger('click')
		await flushPromises()
		expect(wrapper.find('.ic-lb-tag-panel').exists()).toBe(true)

		// Navigate to partner-shared asset
		await wrapper.find('button[title="Next"]').trigger('click')
		await flushPromises()
		expect(wrapper.find('.ic-lb-tag-panel').exists()).toBe(false)
		expect(wrapper.find('button[title="Tags"]').exists()).toBe(false)
	})

	it('syncs tag removal and addition in the lightbox with backing store caches and removes asset from active tagAssets view', async () => {
		const ASSET_2 = '11111111-2222-3333-4444-555555555552'
		mockUntagAssets.mockResolvedValue({ data: [{ id: ASSET_1, success: true }] })
		mockTagAssets.mockResolvedValue({ data: [{ id: ASSET_1, success: true }] })

		const store = useImmichStore()
		store.currentUserId = 'u-me'
		store.currentTagId = TAG_JAPAN.id
		store.tagAssets = [
			{ id: ASSET_1, type: 'IMAGE', isImage: true, ownerId: 'u-me', tags: [TAG_TRAVEL, TAG_JAPAN] },
			{ id: ASSET_2, type: 'IMAGE', isImage: true, ownerId: 'u-me', tags: [TAG_JAPAN] },
		]
		store.searchAssets = [
			{ id: ASSET_1, type: 'IMAGE', isImage: true, ownerId: 'u-me', tags: [TAG_TRAVEL, TAG_JAPAN] },
		]
		store.openLightbox([
			{
				id: ASSET_1,
				type: 'IMAGE',
				isImage: true,
				ownerId: 'u-me',
				visibility: 'timeline',
				exifInfo: { make: 'Sony' },
				tags: [TAG_TRAVEL, TAG_JAPAN],
			},
		], 0)

		const wrapper = mountLightbox()
		await flushPromises()

		// Open info panel and remove TAG_JAPAN
		await wrapper.find('button[title="Info"]').trigger('click')
		await flushPromises()

		const japanChip = wrapper.findAll('.ic-lb-tag-chip').find(c => c.text().includes('Travel/Japan'))
		await japanChip.find('.ic-lb-tag-chip__remove').trigger('click')
		await flushPromises()

		expect(store.searchAssets[0].tags.map(t => t.id)).toEqual([TAG_TRAVEL.id])
		expect(store.tagAssets.map(a => a.id)).toEqual([ASSET_2])

		// Open tag picker panel and add TAG_FAMILY -> synced to searchAssets too
		await wrapper.find('button[title="Tags"]').trigger('click')
		await flushPromises()
		const familyRowBtn = wrapper.findAll('.ic-lb-tag-panel__row-btn').find(b => b.text().includes('Family'))
		await familyRowBtn.trigger('click')
		await flushPromises()

		expect(store.searchAssets[0].tags.map(t => t.id)).toEqual([TAG_TRAVEL.id, TAG_FAMILY.id])
	})

	it('gates tag picker while asset tags are loading or failed to load, and retries on Try again', async () => {
		mockGetAssetInfo.mockRejectedValueOnce(new Error('Network blip'))

		const store = useImmichStore()
		store.currentUserId = 'u-me'
		store.openLightbox([
			{
				id: ASSET_1,
				type: 'IMAGE',
				isImage: true,
				ownerId: 'u-me',
				visibility: 'timeline',
				exifInfo: { make: 'Sony' },
				// tags intentionally undefined (unhydrated)
			},
		], 0)

		const wrapper = mountLightbox()
		await flushPromises()

		// Opening Tags panel retries getAssetInfo; simulate it failing again so panel shows retry state
		mockGetAssetInfo.mockRejectedValueOnce(new Error('Still offline'))
		await wrapper.find('button[title="Tags"]').trigger('click')
		await flushPromises()

		// Picker rows must NOT be rendered while tags are unhydrated
		expect(wrapper.find('.ic-lb-tag-panel__row-btn').exists()).toBe(false)
		expect(wrapper.find('.ic-lb-tag-panel').text()).toContain('Could not load photo tags')

		// Retry succeeds with existing tags -> picker becomes usable with accurate checkmarks
		mockGetAssetInfo.mockResolvedValueOnce({
			data: { id: ASSET_1, exifInfo: { make: 'Sony' }, tags: [TAG_TRAVEL, TAG_JAPAN] },
		})
		const retryBtn = wrapper.findAll('.ic-lb-tag-panel button').find(b => b.text().includes('Try again'))
		await retryBtn.trigger('click')
		await flushPromises()

		const rowBtns = wrapper.findAll('.ic-lb-tag-panel__row-btn')
		expect(rowBtns.length).toBeGreaterThan(0)
		expect(store.lightbox.assets[0].tags.map(t => t.id)).toEqual([TAG_TRAVEL.id, TAG_JAPAN.id])
	})

	it('does not overwrite an optimistic tag mutation when a slower /info response arrives', async () => {
		let resolveSlowInfo
		mockGetAssetInfo.mockReturnValueOnce(new Promise((resolve) => {
			resolveSlowInfo = resolve
		}))
		mockTagAssets.mockResolvedValueOnce({ data: [{ id: ASSET_1, success: true }] })

		const store = useImmichStore()
		store.currentUserId = 'u-me'
		// exifInfo missing (triggers ensureExifInfo), tags already hydrated as []
		store.openLightbox([
			{
				id: ASSET_1,
				type: 'IMAGE',
				isImage: true,
				ownerId: 'u-me',
				visibility: 'timeline',
				tags: [],
			},
		], 0)

		const wrapper = mountLightbox()
		await flushPromises()

		// Open Tags panel and add TAG_TRAVEL while slow /info is still pending
		await wrapper.find('button[title="Tags"]').trigger('click')
		await flushPromises()

		const travelRowBtn = wrapper.findAll('.ic-lb-tag-panel__row-btn').find(b => b.text().includes('Travel'))
		await travelRowBtn.trigger('click')
		await flushPromises()
		expect(store.lightbox.assets[0].tags.map(t => t.id)).toEqual([TAG_TRAVEL.id])

		// Pre-mutation /info response (with empty tags) now arrives -> must NOT clobber TAG_TRAVEL
		resolveSlowInfo({
			data: { id: ASSET_1, exifInfo: { make: 'Nikon' }, tags: [] },
		})
		await flushPromises()

		expect(store.lightbox.assets[0].exifInfo?.make).toBe('Nikon')
		expect(store.lightbox.assets[0].tags.map(t => t.id)).toEqual([TAG_TRAVEL.id])
	})
})
