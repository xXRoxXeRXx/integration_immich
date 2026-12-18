/** @vitest-environment jsdom */
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const apiMocks = vi.hoisted(() => ({
	getConfig: vi.fn(),
	getAccountFeatures: vi.fn(),
	accountOAuthStart: vi.fn(),
}))

vi.mock('../../src/services/api.js', () => apiMocks)
vi.mock('@nextcloud/router', () => ({ generateUrl: path => `/index.php${path}` }))
vi.mock('@nextcloud/l10n', () => ({
	translate: (_app, text, vars = {}) => text.replace(/{(\w+)}/g, (_, name) => vars[name] ?? `{${name}}`),
}))
vi.mock('@nextcloud/vue', () => ({
	NcEmptyContent: {
		props: ['name', 'description'],
		template: '<div><h2>{{ name }}</h2><p>{{ description }}</p><slot name="icon" /><slot name="action" /></div>',
	},
	NcButton: {
		props: ['href', 'variant', 'disabled'],
		emits: ['click'],
		template: '<a v-if="href" :href="href"><slot /></a><button v-else :class="variant" @click="$emit(\'click\')"><slot /></button>',
	},
	NcLoadingIcon: { template: '<span />' },
	NcNoteCard: { template: '<div class="note"><slot /></div>' },
}))

import SetupView from '../../src/components/SetupView.vue'

let popup

beforeEach(() => {
	for (const mock of Object.values(apiMocks)) mock.mockReset()
	popup = { closed: false, close: vi.fn(), location: { href: '' } }
	vi.spyOn(window, 'open').mockImplementation(() => popup)
})

afterEach(() => {
	vi.useRealTimers()
	vi.restoreAllMocks()
})

describe('Setup screen', () => {
	it('links to the settings when there is no default server', async () => {
		const wrapper = mount(SetupView)
		await flushPromises()

		expect(apiMocks.getAccountFeatures).not.toHaveBeenCalled()
		expect(wrapper.find('a').attributes('href')).toBe('/index.php/settings/user/integration_immich')
		expect(wrapper.find('button').exists()).toBe(false)
		expect(wrapper.text()).toContain('Connect your Immich account in the personal settings.')
	})

	it('links to the settings when the default server offers no single sign-on', async () => {
		apiMocks.getAccountFeatures.mockResolvedValue({ data: { passwordLogin: true, oauth: false } })
		const wrapper = mount(SetupView, { props: { defaultServerUrl: 'https://photos.example.com' } })
		await flushPromises()

		expect(apiMocks.getAccountFeatures).toHaveBeenCalledWith('https://photos.example.com')
		expect(wrapper.find('button').exists()).toBe(false)
	})

	it('keeps the settings link when the server cannot be asked', async () => {
		apiMocks.getAccountFeatures.mockRejectedValue(new Error('unreachable'))
		const wrapper = mount(SetupView, { props: { defaultServerUrl: 'https://photos.example.com' } })
		await flushPromises()

		expect(wrapper.find('button').exists()).toBe(false)
		expect(wrapper.find('a').exists()).toBe(true)
	})

	it.each([
		['the label of the Immich admin', 'Login with Nextcloud', 'Login with Nextcloud'],
		['a default label', '', 'Connect with single sign-on'],
	])('offers single sign-on with %s', async (_case, oauthButtonText, label) => {
		apiMocks.getAccountFeatures.mockResolvedValue({ data: { passwordLogin: false, oauth: true, oauthButtonText } })
		const wrapper = mount(SetupView, { props: { defaultServerUrl: 'https://photos.example.com' } })
		await flushPromises()

		expect(wrapper.find('button').text()).toBe(label)
		expect(wrapper.text()).toContain('Sign in with single sign-on')
	})

	it('signs in on the default server and tells the page once connected', async () => {
		vi.useFakeTimers()
		apiMocks.getAccountFeatures.mockResolvedValue({ data: { oauth: true, oauthButtonText: '' } })
		apiMocks.accountOAuthStart.mockResolvedValue({ data: { url: 'https://idp.example.com/auth' } })
		apiMocks.getConfig
			.mockResolvedValueOnce({ data: { uses_account: false } })
			.mockResolvedValueOnce({ data: { uses_account: true } })
		const wrapper = mount(SetupView, { props: { defaultServerUrl: 'https://photos.example.com' } })
		await flushPromises()

		await wrapper.find('button').trigger('click')
		await flushPromises()
		expect(apiMocks.accountOAuthStart).toHaveBeenCalledWith('https://photos.example.com')
		expect(popup.location.href).toBe('https://idp.example.com/auth')
		expect(wrapper.text()).toContain('Finish the sign-in in the window that opened.')

		await vi.advanceTimersByTimeAsync(3000)
		await flushPromises()
		expect(wrapper.emitted('connected')).toHaveLength(1)
		expect(popup.close).toHaveBeenCalled()
		expect(wrapper.text()).not.toContain('Finish the sign-in')
	})

	it('shows why the sign-in could not start', async () => {
		apiMocks.getAccountFeatures.mockResolvedValue({ data: { oauth: true } })
		apiMocks.accountOAuthStart.mockRejectedValue({ response: { data: { error: 'An internal error occurred' } } })
		const wrapper = mount(SetupView, { props: { defaultServerUrl: 'https://photos.example.com' } })
		await flushPromises()

		await wrapper.find('button').trigger('click')
		await flushPromises()
		expect(wrapper.find('.note').text()).toBe('An internal error occurred')
		expect(popup.close).toHaveBeenCalled()
		expect(wrapper.emitted('connected')).toBeUndefined()
	})
})
