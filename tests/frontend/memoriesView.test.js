/** @vitest-environment jsdom */
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const apiMocks = vi.hoisted(() => ({ getMemories: vi.fn(), getThumbnailUrl: id => `/thumb/${id}` }))

vi.mock('../../src/services/api.js', () => apiMocks)
vi.mock('@nextcloud/initial-state', () => ({ loadState: () => ({}) }))
vi.mock('@nextcloud/l10n', () => {
	const fill = (text, vars = {}) => text.replace(/\{(\w+)\}/g, (_, key) => vars[key])
	return {
		getCanonicalLocale: () => 'en-US',
		translate: (_app, text, vars) => fill(text, vars),
		translatePlural: (_app, one, many, count, vars) => fill(count === 1 ? one : many, vars),
	}
})
vi.mock('../../src/services/storage.js', () => ({ appStorage: { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() } }))
vi.mock('@nextcloud/vue', () => ({
	NcButton: { template: '<button><slot /></button>' },
	NcEmptyContent: { props: ['name', 'description'], template: '<div class="empty">{{ name }}|{{ description }}</div>' },
	NcLoadingIcon: { template: '<i />' },
}))

import MemoriesStrip from '../../src/components/MemoriesStrip.vue'
import MemoriesView from '../../src/components/MemoriesView.vue'
import { useImmichStore } from '../../src/store/immich.js'

const memory = (id, year, assets, more = {}) => ({
	id, type: 'on_this_day', data: { year }, memoryAt: `${year}-12-17T00:00:00.000Z`, assets, ...more,
})

let store
async function mountView(data) {
	apiMocks.getMemories.mockResolvedValue({ data })
	const wrapper = mount(MemoriesView, { global: { stubs: { PhotoGrid: true } } })
	await flushPromises()
	return wrapper
}

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 17, 0, 30) })
	setActivePinia(createPinia())
	store = useImmichStore()
	apiMocks.getMemories.mockReset()
})
afterEach(() => vi.useRealTimers())

describe('Memories view', () => {
	it('asks for the local day, also shortly after midnight', async () => {
		await mountView([])
		expect(apiMocks.getMemories).toHaveBeenCalledWith('2026-12-17')
	})

	it('counts the years from the calendar year Immich sends', async () => {
		const wrapper = await mountView([memory('m1', 2025, [{ id: 'a' }]), memory('m2', 2021, [{ id: 'b' }])])
		expect(wrapper.findAll('h3').map(h => h.text())).toEqual(['1 year ago', '5 years ago'])
		expect(wrapper.find('.memories-view__day').text()).toBe('December 17, 2025')
	})

	it('names the person of a birthday, with the day it is on', async () => {
		const wrapper = await mountView([memory('m1', 1990, [{ id: 'a' }], {
			type: 'birthday', data: { year: 1990, personName: 'Anna' }, memoryAt: '2026-12-19T00:00:00.000Z',
		})])
		expect(wrapper.find('h3').text()).toBe("Anna's birthday")
		expect(wrapper.find('.memories-view__day').text()).toBe('December 19, 2026')
	})

	it('tells which permission is missing', async () => {
		apiMocks.getMemories.mockRejectedValue({ response: { status: 403 } })
		const wrapper = mount(MemoriesView)
		await flushPromises()
		expect(wrapper.find('.empty').text()).toContain('memory.read')
	})

	it('shows an empty state without memories', async () => {
		expect((await mountView([memory('m1', 2021, [])])).find('.empty').text()).toContain('No memories today')
	})
})

describe('memories in the store', () => {
	it('marks videos, patches favorites and knows the assets for the selection', async () => {
		await mountView([memory('m1', 2021, [{ id: 'a', type: 'VIDEO' }, { id: 'b', type: 'IMAGE' }])])
		expect(store.memories[0].assets.map(a => a.isImage)).toEqual([false, true])
		store.patchAssetFavorite(['a'], true)
		expect(store.allLoadedAssetsMap.a.isFavorite).toBe(true)
	})

	it('drops a deleted asset, and the memory once it is empty', async () => {
		await mountView([memory('m1', 2021, [{ id: 'a' }, { id: 'b' }])])
		store.removeAssetFromAllCaches('a')
		expect(store.memories[0].assets.map(a => a.id)).toEqual(['b'])
		store.removeAssetFromAllCaches('b')
		expect(store.memories).toEqual([])
	})
})

describe('memories strip above the timeline', () => {
	const mountStrip = async () => {
		const wrapper = mount(MemoriesStrip)
		await flushPromises()
		return wrapper
	}

	it('shows a card per memory that opens its photos', async () => {
		apiMocks.getMemories.mockResolvedValue({ data: [memory('m1', 2025, [{ id: 'a' }, { id: 'b' }]), memory('m2', 2021, [{ id: 'c' }])] })
		const cards = (await mountStrip()).findAll('button')
		expect(cards.map(card => card.text())).toEqual(['1 year ago', '5 years ago'])
		await cards[0].trigger('click')
		expect(store.lightbox.assets.map(a => a.id)).toEqual(['a', 'b'])
	})

	it('loads once per day, and again after assets moved', async () => {
		apiMocks.getMemories.mockResolvedValue({ data: [] })
		await mountStrip()
		const wrapper = await mountStrip()
		expect(apiMocks.getMemories).toHaveBeenCalledOnce()
		wrapper.unmount()

		store.trashRestored()
		await mountStrip()
		expect(apiMocks.getMemories.mock.calls.length).toBeGreaterThan(1)

		vi.setSystemTime(new Date(2026, 11, 18))
		await mountStrip()
		expect(apiMocks.getMemories).toHaveBeenLastCalledWith('2026-12-18')
	})

	it('stays away on errors, asking again unless the permission is missing', async () => {
		apiMocks.getMemories.mockRejectedValueOnce(new Error('offline'))
		expect((await mountStrip()).find('section').exists()).toBe(false)
		apiMocks.getMemories.mockRejectedValueOnce({ response: { status: 403 } })
		await mountStrip()
		await mountStrip()
		expect(apiMocks.getMemories).toHaveBeenCalledTimes(2)
		expect(store.error).toBeNull()
	})
})
