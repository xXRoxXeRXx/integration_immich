/** @vitest-environment jsdom */
/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@nextcloud/initial-state', () => ({ loadState: () => ({}) }))
vi.mock('@nextcloud/l10n', () => ({ translate: (_app, text) => text }))
vi.mock('@nextcloud/vue', () => ({
	NcAppNavigation: { template: '<nav><slot /><slot name="footer" /></nav>' },
	NcAppNavigationList: { template: '<ul><slot /></ul>' },
	NcAppNavigationSpacer: { template: '<li class="spacer" />' },
	NcAppNavigationItem: {
		props: ['name', 'to', 'active', 'href'],
		template: '<li :data-name="name" :data-active="String(Boolean(active))"><slot name="icon" />{{ name }}</li>',
	},
}))

import Navigation from '../../src/components/Navigation.vue'

function mountNavigation(route) {
	return mount(Navigation, {
		global: {
			mocks: {
				$route: route,
			},
		},
	})
}

describe('Navigation All media active state', () => {
	it.each([
		['timeline', { name: 'timeline', path: '/' }],
		['years overview', { name: 'years', path: '/years' }],
		['months overview', { name: 'years-months', path: '/years/2026' }],
		['month page', { name: 'years-month', path: '/years/2026/05' }],
	])('highlights All media on %s', (_label, route) => {
		const wrapper = mountNavigation(route)
		const allMediaItem = wrapper.find('[data-name="All media"]')
		expect(allMediaItem.attributes('data-active')).toBe('true')
	})

	it.each([
		['favorites', { name: 'favorites', path: '/favorites' }],
		['archive', { name: 'archive', path: '/archive' }],
		['albums', { name: 'albums', path: '/albums' }],
		['search', { name: 'search', path: '/search' }],
	])('does not highlight All media on %s', (_label, route) => {
		const wrapper = mountNavigation(route)
		const allMediaItem = wrapper.find('[data-name="All media"]')
		expect(allMediaItem.attributes('data-active')).toBe('false')
	})
})
