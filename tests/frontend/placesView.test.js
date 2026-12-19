/** @vitest-environment jsdom */
/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiMocks = vi.hoisted(() => ({
	getPlaces: vi.fn(),
	getThumbnailUrl: id => `/thumb/${id}`,
}))

vi.mock('../../src/services/api.js', () => apiMocks)
vi.mock('@nextcloud/l10n', () => ({
	translate: (_app, text) => text,
}))
vi.mock('@nextcloud/vue', () => ({
	NcEmptyContent: {
		props: ['name', 'description'],
		template: '<div class="nc-empty">{{ name }}|{{ description }}</div>',
	},
	NcLoadingIcon: { template: '<div class="nc-loading" />' },
	NcTextField: {
		props: ['modelValue', 'label', 'placeholder', 'showTrailingButton'],
		emits: ['update:modelValue', 'trailing-button-click'],
		template: '<input class="nc-text-field" :value="modelValue" :placeholder="placeholder" @input="$emit(\'update:modelValue\', $event.target.value)" />',
	},
}))

import PlacesView from '../../src/components/PlacesView.vue'

function makeRouter() {
	return createRouter({
		history: createMemoryHistory(),
		routes: [
			{ path: '/places', name: 'places', component: PlacesView },
			{ path: '/search', name: 'search', component: { template: '<div />' } },
		],
	})
}

async function mountPlacesView(data) {
	apiMocks.getPlaces.mockResolvedValue({ data })
	const router = makeRouter()
	await router.push('/places')
	await router.isReady()
	const wrapper = mount(PlacesView, {
		global: { plugins: [router] },
	})
	await flushPromises()
	return { wrapper, router }
}

beforeEach(() => {
	apiMocks.getPlaces.mockReset()
})

describe('PlacesView', () => {
	it('groups recognized cities by country alphabetically with a fallback group for missing countries', async () => {
		const { wrapper } = await mountPlacesView([
			{ id: 'a1', city: 'Munich', country: 'Germany' },
			{ id: 'a2', city: 'Paris', country: 'France' },
			{ id: 'a3', city: 'Berlin', country: 'Germany' },
			{ id: 'a4', city: 'Reykjavik', country: null },
			{ id: 'a5', city: 'Nuuk', country: '' },
		])

		const sections = wrapper.findAll('section')
		expect(sections.map(s => s.find('h2').text())).toEqual(['France', 'Germany', 'Unknown'])
		expect(sections[0].findAll('button').map(b => b.text())).toEqual(['Paris'])
		expect(sections[1].findAll('button').map(b => b.text())).toEqual(['Berlin', 'Munich'])
		expect(sections[2].findAll('button').map(b => b.text())).toEqual(['Nuuk', 'Reykjavik'])
		expect(sections[0].find('img').attributes('src')).toBe('/thumb/a2')
	})

	it('filters places by city or country name and shows an empty state when nothing matches', async () => {
		const { wrapper } = await mountPlacesView([
			{ id: 'a1', city: 'Munich', country: 'Germany' },
			{ id: 'a2', city: 'Berlin', country: 'Germany' },
			{ id: 'a3', city: 'Paris', country: 'France' },
		])

		const input = wrapper.find('.nc-text-field')
		await input.setValue('ber')
		expect(wrapper.findAll('section').map(s => s.find('h2').text())).toEqual(['Germany'])
		expect(wrapper.findAll('section button').map(b => b.text())).toEqual(['Berlin'])

		await input.setValue('FRANCE')
		expect(wrapper.findAll('section').map(s => s.find('h2').text())).toEqual(['France'])
		expect(wrapper.findAll('section button').map(b => b.text())).toEqual(['Paris'])

		await input.setValue('Atlantis')
		expect(wrapper.findAll('section')).toHaveLength(0)
		expect(wrapper.find('.nc-empty').text()).toContain('No matching places')
		expect(wrapper.find('.nc-text-field').exists()).toBe(true)
	})

	it('navigates to /search with city, country, and state when clicking a city tile', async () => {
		const { wrapper, router } = await mountPlacesView([
			{ id: 'a1', city: 'Paris', country: 'France', state: null },
			{ id: 'a2', city: 'Paris', country: 'United States', state: 'Texas' },
		])

		const buttons = wrapper.findAll('section button')
		await buttons[0].trigger('click')
		await flushPromises()
		expect(router.currentRoute.value.name).toBe('search')
		expect(router.currentRoute.value.query).toEqual({ city: 'Paris', country: 'France' })

		await buttons[1].trigger('click')
		await flushPromises()
		expect(router.currentRoute.value.name).toBe('search')
		expect(router.currentRoute.value.query).toEqual({ city: 'Paris', country: 'United States', state: 'Texas' })
	})

	it('shows an empty state when no places are recognized', async () => {
		const { wrapper } = await mountPlacesView([])

		expect(wrapper.find('.nc-empty').text()).toContain('No places')
		expect(wrapper.find('.nc-text-field').exists()).toBe(false)
	})

	it('shows an error state when loading places fails', async () => {
		apiMocks.getPlaces.mockRejectedValue({ response: { data: { error: 'Immich unavailable' } } })
		const router = makeRouter()
		await router.push('/places')
		await router.isReady()
		const wrapper = mount(PlacesView, {
			global: { plugins: [router] },
		})
		await flushPromises()

		expect(wrapper.find('.nc-empty').text()).toContain('Error')
		expect(wrapper.find('.nc-empty').text()).toContain('Immich unavailable')
	})
})
