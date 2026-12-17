/** @vitest-environment jsdom */
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiMocks = vi.hoisted(() => ({ restoreAllTrash: vi.fn() }))

vi.mock('../../src/services/api.js', () => apiMocks)
vi.mock('@nextcloud/initial-state', () => ({ loadState: () => ({}) }))
vi.mock('@nextcloud/l10n', () => ({ translate: (_app, text) => text }))
vi.mock('@nextcloud/dialogs', () => ({ showSuccess: vi.fn(), showError: vi.fn() }))
vi.mock('../../src/services/storage.js', () => ({ appStorage: { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() } }))
vi.mock('@nextcloud/vue', () => ({
	NcButton: { template: '<button><slot /></button>' },
	NcDialog: { template: '<div class="dialog"><slot /><slot name="actions" /></div>' },
	NcLoadingIcon: { template: '<i />' },
}))

import { showError } from '@nextcloud/dialogs'
import { useImmichStore } from '../../src/store/immich.js'
import TrashView from '../../src/components/TrashView.vue'

let store
const mountView = () => mount(TrashView, { global: { stubs: { TimelineView: true } } })

beforeEach(() => {
	setActivePinia(createPinia())
	store = useImmichStore()
	apiMocks.restoreAllTrash.mockReset()
	showError.mockReset()
})

describe('Trash view', () => {
	it('offers no restore for an empty trash', () => {
		expect(mountView().find('button').exists()).toBe(false)
	})

	it('restores everything only after confirming', async () => {
		store.visibilityBuckets.trash = [{ timeBucket: '2026-01-01', count: 2 }]
		apiMocks.restoreAllTrash.mockResolvedValue({ data: { count: 2 } })
		const wrapper = mountView()

		await wrapper.find('.trash-view__bar button').trigger('click')
		expect(apiMocks.restoreAllTrash).not.toHaveBeenCalled()

		await wrapper.findAll('.dialog button')[1].trigger('click')
		await flushPromises()
		expect(apiMocks.restoreAllTrash).toHaveBeenCalledOnce()
		expect(store.assetsMovedGeneration).toBe(1)
	})

	it('keeps the trash when restoring fails', async () => {
		store.visibilityBuckets.trash = [{ timeBucket: '2026-01-01', count: 2 }]
		apiMocks.restoreAllTrash.mockRejectedValue(new Error('offline'))
		const wrapper = mountView()

		await wrapper.find('.trash-view__bar button').trigger('click')
		await wrapper.findAll('.dialog button')[1].trigger('click')
		await flushPromises()
		expect(showError).toHaveBeenCalledOnce()
		expect(store.visibilityBuckets.trash).toHaveLength(1)
	})
})
