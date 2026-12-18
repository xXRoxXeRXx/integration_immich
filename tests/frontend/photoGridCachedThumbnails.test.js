/** @vitest-environment jsdom */
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/services/api.js', () => ({ getThumbnailUrl: id => `/thumb/${id}`, isLockedAsset: () => false }))
vi.mock('@nextcloud/initial-state', () => ({ loadState: () => ({}) }))
vi.mock('@nextcloud/l10n', () => ({ translate: (_app, text) => text, getCanonicalLocale: () => 'en' }))
vi.mock('../../src/services/storage.js', () => ({ appStorage: { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() } }))
vi.mock('@nextcloud/vue', () => ({ NcCheckboxRadioSwitch: { template: '<div />' } }))

import PhotoGrid from '../../src/components/PhotoGrid.vue'

// Whether the browser has the thumbnails already (e.g. preloaded for new search results).
function thumbnailsCached(cached) {
	vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(cached)
	vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(cached ? 200 : 0)
}

beforeEach(() => setActivePinia(createPinia()))
afterEach(() => vi.restoreAllMocks())

describe('thumbnails', () => {
	it('show at once, without fading in over an empty tile, when the browser has them already', () => {
		thumbnailsCached(true)
		const wrapper = mount(PhotoGrid, { props: { assets: [{ id: 'a1' }] } })

		expect(wrapper.find('.photo-grid__image').classes()).toEqual(expect.arrayContaining(['photo-grid__image--loaded', 'photo-grid__image--instant']))
		expect(wrapper.find('.photo-grid__skeleton').element.style.display).toBe('none')
	})

	it('fade in once loaded when they still have to load', async () => {
		thumbnailsCached(false)
		const wrapper = mount(PhotoGrid, { props: { assets: [{ id: 'a1' }] } })
		const image = wrapper.find('.photo-grid__image')
		expect(image.classes()).not.toContain('photo-grid__image--loaded')

		await image.trigger('load')
		expect(image.classes()).toContain('photo-grid__image--loaded')
		expect(image.classes()).not.toContain('photo-grid__image--instant')
	})
})
