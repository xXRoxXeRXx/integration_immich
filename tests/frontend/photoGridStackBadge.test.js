/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * @vitest-environment jsdom
 */
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/services/api.js', () => ({ getThumbnailUrl: id => `/thumb/${id}`, isLockedAsset: () => false }))
vi.mock('@nextcloud/initial-state', () => ({ loadState: () => ({}) }))
vi.mock('@nextcloud/l10n', () => ({
	translate: (_app, text, vars) => (vars ? text.replace(/\{(\w+)\}/g, (_, key) => String(vars[key] ?? '')) : text),
	getCanonicalLocale: () => 'en',
}))
vi.mock('../../src/services/storage.js', () => ({ appStorage: { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() } }))
vi.mock('@nextcloud/vue', () => ({ NcCheckboxRadioSwitch: { template: '<div />' } }))

import PhotoGrid from '../../src/components/PhotoGrid.vue'

beforeEach(() => setActivePinia(createPinia()))

describe('stack badge', () => {
	it('renders the stack badge with item count for timeline tuples and full asset objects, and omits it otherwise', () => {
		const assets = [
			{ id: 'a1', stack: ['stack-1', 3] },
			{ id: 'a2', stack: { id: 'stack-2', assetCount: 5, primaryAssetId: 'a2' } },
			{ id: 'a3', stack: null },
			{ id: 'a4' },
			{ id: 'a5', stack: ['stack-3', 1] },
		]

		const items = mount(PhotoGrid, { props: { assets } }).findAll('.photo-grid__item')

		expect(items.map(item => item.find('.photo-grid__stack-badge').exists())).toEqual([true, true, false, false, false])
		expect(items[0].find('.photo-grid__stack-badge').text()).toBe('3')
		expect(items[0].find('.photo-grid__stack-badge').attributes('aria-label')).toBe('Stack of 3 items')
		expect(items[1].find('.photo-grid__stack-badge').text()).toBe('5')
		expect(items[1].find('.photo-grid__stack-badge').attributes('aria-label')).toBe('Stack of 5 items')
	})

	it('renders both archive badge and stack badge side by side in the top-right badge group', () => {
		const assets = [
			{ id: 'a1', visibility: 'archive', stack: ['stack-1', 4] },
		]

		const wrapper = mount(PhotoGrid, { props: { assets, showArchived: true } })
		const topRight = wrapper.find('.photo-grid__top-right-badges')

		expect(topRight.exists()).toBe(true)
		expect(topRight.find('.photo-grid__archive-badge').exists()).toBe(true)
		expect(topRight.find('.photo-grid__stack-badge').exists()).toBe(true)
		expect(topRight.find('.photo-grid__stack-badge').text()).toBe('4')
	})
})
