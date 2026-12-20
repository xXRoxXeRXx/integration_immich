/** @vitest-environment jsdom */
import { ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiMocks = vi.hoisted(() => ({
	getAlbum: vi.fn(),
	getAlbums: vi.fn().mockResolvedValue({ data: [] }),
	getTimeline: vi.fn(),
	getPeople: vi.fn().mockResolvedValue({ data: { people: [] } }),
	getSharedLinks: vi.fn().mockResolvedValue({ data: [] }),
	getMe: vi.fn().mockResolvedValue({ data: { id: 'u-me' } }),
	getThumbnailUrl: vi.fn(id => `/thumb/${id}`),
	getPersonThumbnailUrl: vi.fn(id => `/person/${id}`),
	addAssetsToAlbum: vi.fn(),
	renameAlbum: vi.fn(),
	removeAlbumUser: vi.fn(),
	isLockedAsset: vi.fn(() => false),
}))

vi.mock('../../src/services/api.js', () => apiMocks)
vi.mock('vue-router', () => ({
	useRoute: () => ({ name: 'album-detail', params: { id: 'album-1' } }),
	useRouter: () => ({ push: vi.fn() }),
}))
vi.mock('@nextcloud/initial-state', () => ({ loadState: () => ({ configured: true }) }))
vi.mock('@nextcloud/l10n', () => ({
	translate: (_app, text, vars = {}) => text.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? `{${k}}`),
	translatePlural: (_app, s, p, count, vars = {}) => (count === 1 ? s : p).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? `{${k}}`),
	getCanonicalLocale: () => 'en',
}))
vi.mock('@nextcloud/dialogs', () => ({ showSuccess: vi.fn(), showError: vi.fn() }))
vi.mock('../../src/services/storage.js', () => ({ appStorage: { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() } }))
vi.mock('../../src/composables/useVirtualScroll.js', () => ({
	useVirtualScroll: () => ({
		containerRef: ref(null),
		scrollTop: ref(0),
		viewportHeight: ref(800),
		viewportWidth: ref(1024),
		containerWidth: ref(800),
		stickyOffset: ref(0),
		resetScroll: vi.fn(),
	}),
}))
vi.mock('@nextcloud/vue', () => ({
	NcButton: { props: ['disabled', 'title', 'ariaLabel'], template: '<button :disabled="disabled" :title="title" :aria-label="ariaLabel" @click="$emit(\'click\')"><slot /></button>' },
	NcBreadcrumbs: { template: '<div><slot /></div>' },
	NcBreadcrumb: { props: ['name'], template: '<span>{{ name }}</span>' },
	NcDialog: { template: '<div />' },
	NcEmptyContent: { template: '<div />' },
	NcLoadingIcon: { template: '<div />' },
	NcTextField: { template: '<input />' },
	NcActions: { template: '<div><slot /></div>' },
	NcActionButton: { template: '<button @click="$emit(\'click\')"><slot /></button>' },
	NcActionSeparator: { template: '<hr />' },
	NcAvatar: { template: '<div />' },
}))

import AlbumDetailView from '../../src/components/AlbumDetailView.vue'
import PersonDetailView from '../../src/components/PersonDetailView.vue'
import { useImmichStore } from '../../src/store/immich.js'

const BUCKET_KEY = '2026-04-01T00:00:00.000Z'

describe('bucket selection after stacksGeneration refresh', () => {
	beforeEach(() => {
		setActivePinia(createPinia())
		vi.clearAllMocks()
	})

	it('keeps bucket selection working in AlbumDetailView after store.notifyStacksChanged()', async () => {
		apiMocks.getAlbum.mockResolvedValue({
			data: { id: 'album-1', albumName: 'Trip', ownerId: 'u-me', assetCount: 2, albumUsers: [] },
		})
		apiMocks.getTimeline.mockImplementation((params) => {
			if (!params.timeBucket) {
				return Promise.resolve({ data: [{ timeBucket: BUCKET_KEY, count: 2 }] })
			}
			return Promise.resolve({
				data: [
					{ id: 'a1', ownerId: 'u-me', isImage: true, stack: null },
					{ id: 'a2', ownerId: 'u-me', isImage: true, stack: null },
				],
			})
		})

		const store = useImmichStore()
		store.currentUserId = 'u-me'
		const wrapper = mount(AlbumDetailView, {
			props: { id: 'album-1' },
			global: { stubs: { PhotoGrid: true, AssetPickerModal: true, AlbumShareDialog: true, SharedLinkDialog: true } },
		})
		await flushPromises()

		// Trigger a stack change (e.g. set cover / create stack / unstack)
		store.notifyStacksChanged()
		await flushPromises()

		const bucketCheckbox = wrapper.find('.album-detail__select-bucket')
		expect(bucketCheckbox.exists()).toBe(true)
		await bucketCheckbox.trigger('click')
		await flushPromises()

		expect([...store.selectedAssetIds]).toEqual(['a1', 'a2'])
		wrapper.unmount()
	})

	it('keeps bucket selection working in PersonDetailView after store.notifyStacksChanged()', async () => {
		apiMocks.getTimeline.mockImplementation((params) => {
			if (!params.timeBucket) {
				return Promise.resolve({ data: [{ timeBucket: BUCKET_KEY, count: 2 }] })
			}
			return Promise.resolve({
				data: [
					{ id: 'p1', ownerId: 'u-me', isImage: true, stack: null },
					{ id: 'p2', ownerId: 'u-me', isImage: true, stack: null },
				],
			})
		})

		const store = useImmichStore()
		store.currentUserId = 'u-me'
		store.people = [{ id: 'person-1', name: 'Alice' }]
		const wrapper = mount(PersonDetailView, {
			props: { id: 'person-1' },
			global: { stubs: { PhotoGrid: true } },
		})
		await flushPromises()

		store.notifyStacksChanged()
		await flushPromises()

		const bucketCheckbox = wrapper.find('.person-detail__select-bucket')
		expect(bucketCheckbox.exists()).toBe(true)
		await bucketCheckbox.trigger('click')
		await flushPromises()

		expect([...store.selectedAssetIds]).toEqual(['p1', 'p2'])
		wrapper.unmount()
	})
})
