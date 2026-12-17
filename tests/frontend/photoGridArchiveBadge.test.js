/** @vitest-environment jsdom */
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/services/api.js', () => ({ getThumbnailUrl: id => `/thumb/${id}`, isLockedAsset: () => false }))
vi.mock('@nextcloud/initial-state', () => ({ loadState: () => ({}) }))
vi.mock('@nextcloud/l10n', () => ({ translate: (_app, text) => text, getCanonicalLocale: () => 'en' }))
vi.mock('../../src/services/storage.js', () => ({ appStorage: { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() } }))
vi.mock('@nextcloud/vue', () => ({ NcCheckboxRadioSwitch: { template: '<div />' } }))

import PhotoGrid from '../../src/components/PhotoGrid.vue'

const assets = [{ id: 'a1', visibility: 'archive' }, { id: 'a2', visibility: 'timeline' }]

beforeEach(() => setActivePinia(createPinia()))

describe('archive badge', () => {
	it('marks only the archived assets', () => {
		const items = mount(PhotoGrid, { props: { assets, showArchived: true } }).findAll('.photo-grid__item')
		expect(items.map(item => item.find('.photo-grid__archive-badge').exists())).toEqual([true, false])
	})

	it('is off by default, e.g. in the archive itself', () => {
		expect(mount(PhotoGrid, { props: { assets } }).find('.photo-grid__archive-badge').exists()).toBe(false)
	})
})
