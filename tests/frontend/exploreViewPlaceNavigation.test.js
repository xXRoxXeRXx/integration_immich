/** @vitest-environment jsdom */
/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const apiMocks = vi.hoisted(() => ({
	getExplore: vi.fn(),
	getThumbnailUrl: id => `/thumb/${id}`,
}))
const push = vi.hoisted(() => vi.fn())

vi.mock('../../src/services/api.js', () => apiMocks)
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))
vi.mock('@nextcloud/initial-state', () => ({ loadState: () => ({}) }))
vi.mock('@nextcloud/l10n', () => ({
	translate: (_app, text) => text,
	translatePlural: (_app, one, many, count) => (count === 1 ? one : many),
}))
vi.mock('../../src/services/storage.js', () => ({
	appStorage: {
		getItem: () => null,
		setItem: () => {},
		removeItem: () => {},
	},
}))
vi.mock('@nextcloud/vue', () => ({
	NcEmptyContent: { props: ['name', 'description'], template: '<div class="empty">{{ name }}</div>' },
	NcLoadingIcon: { template: '<div class="loading" />' },
}))

import ExploreView from '../../src/components/ExploreView.vue'

let wrapper

beforeEach(() => {
	setActivePinia(createPinia())
	push.mockReset()
	apiMocks.getExplore.mockReset()
	apiMocks.getExplore.mockResolvedValue({
		data: [
			{ fieldName: 'exifInfo.country', items: [{ value: 'Germany', data: { id: 'a1' } }] },
			{ fieldName: 'exifInfo.state', items: [{ value: 'Bavaria', data: { id: 'a2' } }] },
			{ fieldName: 'exifInfo.city', items: [{ value: 'Berlin', data: { id: 'a3' } }] },
		],
	})
})

afterEach(() => {
	wrapper?.unmount()
	wrapper = null
})

describe('ExploreView place navigation', () => {
	it.each([
		['Germany', { country: 'Germany' }],
		['Bavaria', { state: 'Bavaria' }],
		['Berlin', { city: 'Berlin' }],
	])('clicking %s navigates directly to Search with query %o', async (label, expectedQuery) => {
		wrapper = mount(ExploreView)
		await flushPromises()

		const card = wrapper.findAll('.explore-view__item').find(el => el.text().includes(label))
		expect(card).toBeDefined()

		await card.trigger('click')
		expect(push).toHaveBeenCalledWith({ name: 'search', query: expectedQuery })
	})
})
