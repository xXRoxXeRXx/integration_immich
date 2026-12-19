/** @vitest-environment jsdom */
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiMocks = vi.hoisted(() => ({
	createSharedLink: vi.fn(),
	updateSharedLink: vi.fn(),
}))

vi.mock('../../src/services/api.js', () => apiMocks)
vi.mock('@nextcloud/l10n', () => ({
	translate: (_app, text, vars = {}) => text.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? `{${k}}`),
}))
vi.mock('@nextcloud/dialogs', () => ({ showSuccess: vi.fn(), showError: vi.fn() }))
vi.mock('@nextcloud/vue', () => ({
	NcDialog: { props: ['name'], template: '<div class="nc-dialog"><h3>{{ name }}</h3><slot /><div class="actions"><slot name="actions" /></div></div>' },
	NcButton: { props: ['disabled'], template: '<button :disabled="disabled" @click="$emit(\'click\')"><slot /></button>' },
	NcTextField: {
		props: ['modelValue', 'label', 'type', 'readonly', 'error', 'helperText', 'disabled'],
		emits: ['update:modelValue'],
		template: '<label class="nc-field"><span>{{ label }}</span><input :type="type || \'text\'" :value="modelValue" :readonly="readonly" :disabled="disabled" @input="$emit(\'update:modelValue\', $event.target.value)" /><small v-if="helperText">{{ helperText }}</small></label>',
	},
	NcCheckboxRadioSwitch: {
		props: ['modelValue', 'disabled'],
		emits: ['update:modelValue'],
		template: '<label class="nc-switch"><input type="checkbox" :checked="modelValue" :disabled="disabled" @change="$emit(\'update:modelValue\', $event.target.checked)" /><slot /></label>',
	},
	NcLoadingIcon: { template: '<i class="loading" />' },
	NcNoteCard: { props: ['type'], template: '<div class="nc-note-card" :data-type="type"><slot /></div>' },
	NcSelect: {
		props: ['modelValue', 'options', 'disabled'],
		emits: ['update:modelValue'],
		template: '<select class="nc-select" :value="modelValue?.value" :disabled="disabled" @change="$emit(\'update:modelValue\', options.find(o => o.value === $event.target.value))"><option v-for="o in options" :key="o.value" :value="o.value">{{ o.label }}</option></select>',
	},
}))

import { showSuccess, showError } from '@nextcloud/dialogs'
import SharedLinkDialog from '../../src/components/SharedLinkDialog.vue'

beforeEach(() => {
	apiMocks.createSharedLink.mockReset()
	apiMocks.updateSharedLink.mockReset()
	showSuccess.mockReset()
	showError.mockReset()
})

describe('SharedLinkDialog', () => {
	it('creates an INDIVIDUAL shared link and shows the resolved public URL with copy button', async () => {
		const writeText = vi.fn().mockResolvedValue(undefined)
		Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })

		apiMocks.createSharedLink.mockResolvedValue({
			data: {
				id: 'link-1',
				key: 'random-key',
				slug: 'holiday-2026',
				publicBaseUrl: 'https://share.example.org',
			},
		})

		const wrapper = mount(SharedLinkDialog, {
			props: {
				type: 'INDIVIDUAL',
				assetIds: ['asset-1', 'asset-2'],
			},
		})

		const inputs = wrapper.findAll('.nc-field input')
		await inputs[0].setValue('Holiday photos') // description
		await inputs[1].setValue('secret123') // password
		await inputs[2].setValue('holiday-2026') // slug
		await wrapper.find('select').setValue('7d')

		// Click "Create link"
		const createBtn = wrapper.findAll('.actions button')[1]
		await createBtn.trigger('click')
		await flushPromises()

		expect(apiMocks.createSharedLink).toHaveBeenCalledWith(expect.objectContaining({
			type: 'INDIVIDUAL',
			assetIds: ['asset-1', 'asset-2'],
			description: 'Holiday photos',
			password: 'secret123',
			slug: 'holiday-2026',
			showMetadata: true,
			allowDownload: true,
			allowUpload: false,
		}))
		expect(apiMocks.createSharedLink.mock.calls[0][0].expiresAt).toMatch(/^\d{4}-\d{2}-\d{2}T/)

		// Post-create view displays the resolved /s/<slug> URL
		const urlInput = wrapper.find('.shared-link-dialog__url-row input')
		expect(urlInput.element.value).toBe('https://share.example.org/s/holiday-2026')

		// Copy button copies URL
		await wrapper.find('.shared-link-dialog__url-row button').trigger('click')
		await flushPromises()
		expect(writeText).toHaveBeenCalledWith('https://share.example.org/s/holiday-2026')
		expect(showSuccess).toHaveBeenCalled()
	})

	it('updates an existing link and clears password when Remove password protection is toggled', async () => {
		apiMocks.updateSharedLink.mockResolvedValue({
			data: { id: 'link-1', key: 'abc', allowDownload: false },
		})

		const wrapper = mount(SharedLinkDialog, {
			props: {
				link: {
					id: 'link-1',
					key: 'abc',
					description: 'Old',
					hasPassword: true,
					showMetadata: true,
					allowDownload: true,
					allowUpload: false,
				},
			},
		})

		// First switch is "Remove password protection"
		const switches = wrapper.findAll('.nc-switch input[type="checkbox"]')
		await switches[0].setValue(true) // clearPassword
		await switches[2].setValue(false) // allowDownload

		const saveBtn = wrapper.findAll('.actions button')[1]
		await saveBtn.trigger('click')
		await flushPromises()

		expect(apiMocks.updateSharedLink).toHaveBeenCalledWith('link-1', expect.objectContaining({
			password: null,
			allowDownload: false,
		}))
		expect(wrapper.emitted('updated')).toBeTruthy()
	})

	it('displays actionable 403 permission guidance when Immich rejects with 403', async () => {
		apiMocks.createSharedLink.mockRejectedValue({
			response: { status: 403, data: { missingPermission: 'sharedLink.create' } },
		})

		const wrapper = mount(SharedLinkDialog, {
			props: { type: 'INDIVIDUAL', assetIds: ['asset-1'] },
		})

		await wrapper.findAll('.actions button')[1].trigger('click')
		await flushPromises()

		expect(wrapper.find('.nc-note-card').text()).toContain('sharedLink.create')
		expect(showError).toHaveBeenCalled()
	})
})
