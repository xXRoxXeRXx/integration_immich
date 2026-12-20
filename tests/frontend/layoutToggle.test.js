/** @vitest-environment jsdom */
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const storageMocks = vi.hoisted(() => ({
	getItem: vi.fn(() => null),
	setItem: vi.fn(),
	removeItem: vi.fn(),
}))

vi.mock('../../src/services/api.js', () => ({}))
vi.mock('@nextcloud/initial-state', () => ({ loadState: () => ({}) }))
vi.mock('@nextcloud/l10n', () => ({ translate: (_app, text) => text }))
vi.mock('../../src/services/storage.js', () => ({ appStorage: storageMocks }))

import { useImmichStore } from '../../src/store/immich.js'
import LayoutToggle from '../../src/components/LayoutToggle.vue'

beforeEach(() => {
	storageMocks.getItem.mockReset().mockReturnValue(null)
	storageMocks.setItem.mockReset()
	storageMocks.removeItem.mockReset()
	setActivePinia(createPinia())
})

describe('LayoutToggle', () => {
	it('marks the active layout from the store with accessible labels and tooltips', () => {
		const wrapper = mount(LayoutToggle)
		const gridBtn = wrapper.find('button[aria-label="Square grid"]')
		const masonryBtn = wrapper.find('button[aria-label="Masonry grid"]')

		expect(gridBtn.exists()).toBe(true)
		expect(masonryBtn.exists()).toBe(true)
		expect(gridBtn.attributes('title')).toBe('Square grid')
		expect(masonryBtn.attributes('title')).toBe('Masonry grid')
		expect(gridBtn.attributes('aria-pressed')).toBe('true')
		expect(masonryBtn.attributes('aria-pressed')).toBe('false')
		expect(gridBtn.classes()).toContain('layout-toggle__btn--active')
		expect(masonryBtn.classes()).not.toContain('layout-toggle__btn--active')
	})

	it('reflects a persisted masonry layout on initial mount', () => {
		storageMocks.getItem.mockReturnValue('masonry')
		setActivePinia(createPinia())
		const wrapper = mount(LayoutToggle)
		const gridBtn = wrapper.find('button[aria-label="Square grid"]')
		const masonryBtn = wrapper.find('button[aria-label="Masonry grid"]')

		expect(gridBtn.attributes('aria-pressed')).toBe('false')
		expect(masonryBtn.attributes('aria-pressed')).toBe('true')
		expect(masonryBtn.classes()).toContain('layout-toggle__btn--active')
	})

	it('switches layout in the store and persists the choice when clicked', async () => {
		const store = useImmichStore()
		const wrapper = mount(LayoutToggle)
		const gridBtn = wrapper.find('button[aria-label="Square grid"]')
		const masonryBtn = wrapper.find('button[aria-label="Masonry grid"]')

		await masonryBtn.trigger('click')
		expect(store.gridLayout).toBe('masonry')
		expect(storageMocks.setItem).toHaveBeenCalledWith('grid_layout', 'masonry')
		expect(masonryBtn.attributes('aria-pressed')).toBe('true')
		expect(gridBtn.attributes('aria-pressed')).toBe('false')

		await gridBtn.trigger('click')
		expect(store.gridLayout).toBe('grid')
		expect(storageMocks.setItem).toHaveBeenCalledWith('grid_layout', 'grid')
		expect(gridBtn.attributes('aria-pressed')).toBe('true')
		expect(masonryBtn.attributes('aria-pressed')).toBe('false')
	})
})
