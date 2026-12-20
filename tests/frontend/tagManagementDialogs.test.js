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
	upsertTags: vi.fn(),
	updateTag: vi.fn(),
	deleteTag: vi.fn(),
}))
const dialogMocks = vi.hoisted(() => ({
	showSuccess: vi.fn(),
	showError: vi.fn(),
}))

vi.mock('../../src/services/api.js', () => apiMocks)
vi.mock('@nextcloud/dialogs', () => dialogMocks)
vi.mock('@nextcloud/l10n', () => {
	const fill = (text, vars = {}) => text.replace(/\{(\w+)\}/g, (_, key) => vars[key] ?? `{${key}}`)
	return {
		translate: (_app, text, vars) => fill(text, vars),
		translatePlural: (_app, one, many, count, vars) => fill(count === 1 ? one : many, vars),
	}
})
vi.mock('@nextcloud/vue', () => ({
	NcButton: {
		props: ['variant', 'disabled'],
		emits: ['click'],
		template: '<button type="button" v-bind="$attrs" :data-variant="variant" :disabled="disabled" @click="$emit(\'click\', $event)"><slot name="icon" /><slot /></button>',
	},
	NcColorPicker: {
		props: ['modelValue', 'palette', 'clearable', 'advancedFields'],
		emits: ['update:modelValue', 'submit'],
		template: '<div class="nc-color-picker"><slot /><div class="nc-color-picker__palette"><button v-for="hex in palette" :key="hex" type="button" :data-color="hex" @click="$emit(\'update:modelValue\', hex)">{{ hex }}</button></div></div>',
	},
	NcDialog: {
		props: ['name'],
		emits: ['closing'],
		template: '<div class="nc-dialog" :data-name="name"><h2>{{ name }}</h2><div class="nc-dialog__body"><slot /></div><div class="nc-dialog__actions"><slot name="actions" /></div></div>',
	},
	NcNoteCard: {
		props: ['type', 'text', 'showAlert'],
		template: '<div class="nc-note-card" :data-type="type" :role="showAlert ? \'alert\' : undefined">{{ text }}<slot /></div>',
	},
	NcTextField: {
		props: ['modelValue', 'label', 'placeholder', 'helperText', 'error'],
		emits: ['update:modelValue'],
		template: '<label class="nc-text-field"><span>{{ label }}</span><input :aria-label="label" :placeholder="placeholder" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" /><span v-if="helperText" class="helper-text">{{ helperText }}</span></label>',
	},
}))

import TagManagementDialogs from '../../src/components/TagManagementDialogs.vue'
import { useTagsStore } from '../../src/store/tags.js'

const sampleTags = [
	{ id: 't-travel', name: 'Travel', value: 'Travel', color: '#0082c9', parentId: null },
	{ id: 't-2025', name: '2025', value: 'Travel/2025', color: null, parentId: 't-travel' },
	{ id: 't-japan', name: 'Japan', value: 'Travel/2025/Japan', color: '#dc2626', parentId: 't-2025' },
	{ id: 't-italy', name: 'Italy', value: 'Travel/2025/Italy', color: null, parentId: 't-2025' },
]

let tagsStore
let wrapper

beforeEach(() => {
	setActivePinia(createPinia())
	tagsStore = useTagsStore()
	tagsStore.reset()
	tagsStore.tags = [...sampleTags]
	tagsStore.loaded = true
	tagsStore.capabilities = { canCreate: true, canUpdate: true, canDelete: true, canTagAssets: true }
	for (const fn of Object.values(apiMocks)) fn.mockReset()
	for (const fn of Object.values(dialogMocks)) fn.mockReset()
})

afterEach(() => {
	wrapper?.unmount()
	wrapper = null
})

describe('TagManagementDialogs', () => {
	it('creates a tag by hierarchical path and refreshes the store', async () => {
		apiMocks.upsertTags.mockResolvedValueOnce({ data: { tags: [] } })
		apiMocks.getTags.mockResolvedValueOnce({
			data: { tags: sampleTags, capabilities: tagsStore.capabilities },
		})

		wrapper = mount(TagManagementDialogs, {
			props: { mode: 'create', targetTag: null },
		})

		const input = wrapper.find('input[aria-label="Tag name or path"]')
		await input.setValue('Receipts/2026/Tax')

		const createBtn = wrapper.findAll('button').find(b => b.text().trim() === 'Create')
		await createBtn.trigger('click')
		await flushPromises()

		expect(apiMocks.upsertTags).toHaveBeenCalledWith(['Receipts/2026/Tax'])
		expect(dialogMocks.showSuccess).toHaveBeenCalled()
		expect(wrapper.emitted('created')).toBeTruthy()
		expect(wrapper.emitted('close')).toBeTruthy()
	})

	it('prefills parent path when creating a sub-tag', async () => {
		apiMocks.upsertTags.mockResolvedValueOnce({ data: { tags: [] } })
		apiMocks.getTags.mockResolvedValueOnce({
			data: { tags: sampleTags, capabilities: tagsStore.capabilities },
		})

		wrapper = mount(TagManagementDialogs, {
			props: { mode: 'create', targetTag: sampleTags[1] },
		})

		const input = wrapper.find('input[aria-label="Tag name or path"]')
		expect(input.element.value).toBe('Travel/2025/')

		await input.setValue('Travel/2025/Kyoto')
		const createBtn = wrapper.findAll('button').find(b => b.text().trim() === 'Create')
		await createBtn.trigger('click')
		await flushPromises()

		expect(apiMocks.upsertTags).toHaveBeenCalledWith(['Travel/2025/Kyoto'])
	})

	it('edits tag color via palette, No color, and custom hex input without sending name', async () => {
		apiMocks.updateTag.mockResolvedValue({ data: {} })
		apiMocks.getTags.mockResolvedValue({
			data: { tags: sampleTags, capabilities: tagsStore.capabilities },
		})

		wrapper = mount(TagManagementDialogs, {
			props: { mode: 'edit', targetTag: sampleTags[2] },
		})

		// Displays tag path read-only (Immich TagUpdateDto only accepts color)
		expect(wrapper.find('input[aria-label="Tag name"]').exists()).toBe(false)
		expect(wrapper.find('.tag-dialog__target-name').text()).toBe('Travel/2025/Japan')

		const hexInput = wrapper.find('input[aria-label="Custom hex color"]')
		expect(hexInput.element.value).toBe('#dc2626')

		// Invalid hex disables save
		let saveBtn = wrapper.findAll('button').find(b => b.text().trim() === 'Save')
		await hexInput.setValue('#123')
		expect(saveBtn.attributes('disabled')).toBeDefined()

		// Picking "No color" clears color and re-enables save
		const noColorBtn = wrapper.find('button[data-color="none"]')
		await noColorBtn.trigger('click')
		expect(hexInput.element.value).toBe('')
		expect(saveBtn.attributes('disabled')).toBeUndefined()

		// Picking a curated palette swatch updates color
		const swatch = wrapper.find('button[data-color="#16a34a"]')
		await swatch.trigger('click')
		expect(hexInput.element.value).toBe('#16a34a')

		await saveBtn.trigger('click')
		await flushPromises()

		expect(apiMocks.updateTag).toHaveBeenCalledWith('t-japan', { color: '#16a34a' })
		expect(dialogMocks.showSuccess).toHaveBeenCalled()
		expect(wrapper.emitted('updated')).toBeTruthy()
		expect(wrapper.emitted('close')).toBeTruthy()
	})

	it('shows photos-preserved message and exact descendant count when deleting a parent tag', async () => {
		apiMocks.deleteTag.mockResolvedValueOnce({ data: { deleted: true, id: 't-travel' } })
		apiMocks.getTags.mockResolvedValueOnce({
			data: { tags: [], capabilities: tagsStore.capabilities },
		})

		wrapper = mount(TagManagementDialogs, {
			props: { mode: 'delete', targetTag: sampleTags[0] },
		})

		const body = wrapper.find('.nc-dialog__body').text()
		expect(body).toContain('Travel')
		expect(body).toContain('Photos and videos will not be deleted.')
		// t-travel has 3 descendants: t-2025, t-japan, t-italy
		expect(body).toContain('This will also delete 3 sub-tags.')

		const deleteBtn = wrapper.findAll('button').find(b => b.text().trim() === 'Delete')
		await deleteBtn.trigger('click')
		await flushPromises()

		expect(apiMocks.deleteTag).toHaveBeenCalledWith('t-travel')
		expect(dialogMocks.showSuccess).toHaveBeenCalled()
		expect(wrapper.emitted('deleted')?.[0]?.[0]).toEqual(sampleTags[0])
		expect(wrapper.emitted('close')).toBeTruthy()
	})

	it('omits descendant warning when deleting a leaf tag', async () => {
		wrapper = mount(TagManagementDialogs, {
			props: { mode: 'delete', targetTag: sampleTags[2] },
		})

		const body = wrapper.find('.nc-dialog__body').text()
		expect(body).toContain('Japan')
		expect(body).toContain('Photos and videos will not be deleted.')
		expect(body).not.toContain('sub-tag')
	})
})
