import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiMocks = vi.hoisted(() => ({
	getTags: vi.fn(),
	upsertTags: vi.fn(),
	updateTag: vi.fn(),
	deleteTag: vi.fn(),
}))

vi.mock('../../src/services/api.js', () => apiMocks)

import { useTagsStore } from '../../src/store/tags.js'

const sampleResponse = {
	data: {
		tags: [
			{ id: 't-travel', name: 'Travel', value: 'Travel', color: '#3b82f6', parentId: null },
			{ id: 't-japan', name: 'Japan', value: 'Travel/Japan', color: '#ef4444', parentId: 't-travel' },
			{ id: 't-family', name: 'Family', value: 'Family', color: null, parentId: null },
		],
		capabilities: {
			canCreate: true,
			canUpdate: true,
			canDelete: false,
			canTagAssets: true,
		},
	},
}

describe('useTagsStore', () => {
	beforeEach(() => {
		setActivePinia(createPinia())
		apiMocks.getTags.mockReset()
		apiMocks.upsertTags.mockReset()
		apiMocks.updateTag.mockReset()
		apiMocks.deleteTag.mockReset()
	})

	it('fetches tags, builds tree and lookup map, and stores capabilities', async () => {
		apiMocks.getTags.mockResolvedValueOnce(sampleResponse)
		const store = useTagsStore()

		await store.fetchTags()

		expect(apiMocks.getTags).toHaveBeenCalledTimes(1)
		expect(store.loaded).toBe(true)
		expect(store.tags).toHaveLength(3)
		expect(store.byId['t-japan'].value).toBe('Travel/Japan')
		expect(store.tree.map(n => n.id)).toEqual(['t-family', 't-travel'])
		expect(store.tree[1].children.map(n => n.id)).toEqual(['t-japan'])
		expect(store.sortedFlatTags.map(t => t.value)).toEqual(['Family', 'Travel', 'Travel/Japan'])
		expect(store.capabilities).toEqual({
			canCreate: true,
			canUpdate: true,
			canDelete: false,
			canTagAssets: true,
		})
	})

	it('caches loaded tags until invalidated or forced', async () => {
		apiMocks.getTags.mockResolvedValue(sampleResponse)
		const store = useTagsStore()

		await store.fetchTags()
		await store.fetchTags()
		expect(apiMocks.getTags).toHaveBeenCalledTimes(1)

		store.invalidate()
		await store.fetchTags()
		expect(apiMocks.getTags).toHaveBeenCalledTimes(2)

		await store.fetchTags({ force: true })
		expect(apiMocks.getTags).toHaveBeenCalledTimes(3)
	})

	it('deduplicates concurrent fetchTags calls', async () => {
		let resolveRequest
		apiMocks.getTags.mockReturnValueOnce(new Promise(resolve => {
			resolveRequest = resolve
		}))
		const store = useTagsStore()

		const p1 = store.fetchTags()
		const p2 = store.fetchTags()
		expect(apiMocks.getTags).toHaveBeenCalledTimes(1)

		resolveRequest(sampleResponse)
		await Promise.all([p1, p2])
		expect(store.tags).toHaveLength(3)
	})

	it('captures missingPermission and error on 403 responses', async () => {
		apiMocks.getTags.mockRejectedValueOnce({
			response: {
				status: 403,
				data: {
					error: 'The API key lacks the permission tag.read',
					missingPermission: 'tag.read',
				},
			},
		})
		const store = useTagsStore()

		await store.fetchTags()

		expect(store.loaded).toBe(false)
		expect(store.missingPermission).toBe('tag.read')
		expect(store.error).toBe('The API key lacks the permission tag.read')
		expect(store.capabilities).toEqual({
			canCreate: false,
			canUpdate: false,
			canDelete: false,
			canTagAssets: false,
		})
	})

	it('creates a tag by path via upsertTags and refreshes the shared tag list', async () => {
		apiMocks.getTags
			.mockResolvedValueOnce(sampleResponse)
			.mockResolvedValueOnce({
				data: {
					tags: [
						...sampleResponse.data.tags,
						{ id: 't-2025', name: '2025', value: 'Travel/2025', color: null, parentId: 't-travel' },
						{ id: 't-kyoto', name: 'Kyoto', value: 'Travel/2025/Kyoto', color: null, parentId: 't-2025' },
					],
					capabilities: sampleResponse.data.capabilities,
				},
			})
		apiMocks.upsertTags.mockResolvedValueOnce({
			data: {
				tags: [
					{ id: 't-2025', name: '2025', value: 'Travel/2025', color: null, parentId: 't-travel' },
					{ id: 't-kyoto', name: 'Kyoto', value: 'Travel/2025/Kyoto', color: null, parentId: 't-2025' },
				],
			},
		})

		const store = useTagsStore()
		await store.fetchTags()

		const created = await store.createTag(' Travel / 2025 / Kyoto ')

		expect(apiMocks.upsertTags).toHaveBeenCalledWith(['Travel/2025/Kyoto'])
		expect(apiMocks.getTags).toHaveBeenCalledTimes(2)
		expect(created).toHaveLength(2)
		expect(store.byId['t-kyoto'].value).toBe('Travel/2025/Kyoto')
		expect(store.byId['t-2025'].parentId).toBe('t-travel')
	})

	it('updates a tag color and refreshes the shared tag list', async () => {
		apiMocks.getTags
			.mockResolvedValueOnce(sampleResponse)
			.mockResolvedValueOnce({
				data: {
					tags: [
						{ id: 't-travel', name: 'Travel', value: 'Travel', color: '#10b981', parentId: null },
						{ id: 't-japan', name: 'Japan', value: 'Travel/Japan', color: '#ef4444', parentId: 't-travel' },
						{ id: 't-family', name: 'Family', value: 'Family', color: null, parentId: null },
					],
					capabilities: sampleResponse.data.capabilities,
				},
			})
		apiMocks.updateTag.mockResolvedValueOnce({
			data: { id: 't-travel', name: 'Travel', value: 'Travel', color: '#10b981', parentId: null },
		})

		const store = useTagsStore()
		await store.fetchTags()

		await store.updateTag('t-travel', { color: '#10b981' })

		expect(apiMocks.updateTag).toHaveBeenCalledWith('t-travel', { color: '#10b981' })
		expect(apiMocks.getTags).toHaveBeenCalledTimes(2)
		expect(store.byId['t-travel'].color).toBe('#10b981')
	})

	it('deletes a tag and refreshes the shared tag list so descendants are removed too', async () => {
		apiMocks.getTags
			.mockResolvedValueOnce(sampleResponse)
			.mockResolvedValueOnce({
				data: {
					tags: [
						{ id: 't-family', name: 'Family', value: 'Family', color: null, parentId: null },
					],
					capabilities: sampleResponse.data.capabilities,
				},
			})
		apiMocks.deleteTag.mockResolvedValueOnce({ data: { deleted: true, id: 't-travel' } })

		const store = useTagsStore()
		await store.fetchTags()

		await store.deleteTag('t-travel')

		expect(apiMocks.deleteTag).toHaveBeenCalledWith('t-travel')
		expect(apiMocks.getTags).toHaveBeenCalledTimes(2)
		expect(store.byId['t-travel']).toBeUndefined()
		expect(store.byId['t-japan']).toBeUndefined()
		expect(store.tags.map(t => t.id)).toEqual(['t-family'])
	})

	it('fetchTags({ force: true }) starts a fresh request even when an older fetch is in flight and ignores stale responses', async () => {
		let resolveSlowInitial
		const slowInitial = new Promise((resolve) => {
			resolveSlowInitial = resolve
		})

		const freshTag = { id: 't-ab', name: 'B', value: 'A/B', color: null, parentId: 't-a' }
		const parentTag = { id: 't-a', name: 'A', value: 'A', color: null, parentId: null }

		apiMocks.getTags
			.mockReturnValueOnce(slowInitial)
			.mockResolvedValueOnce({
				data: {
					tags: [...sampleResponse.data.tags, parentTag, freshTag],
					capabilities: sampleResponse.data.capabilities,
				},
			})
		apiMocks.upsertTags.mockResolvedValueOnce({ data: { tags: [parentTag, freshTag] } })

		const store = useTagsStore()
		const initialPromise = store.fetchTags()

		// Create a tag while the initial GET /tags is still in flight
		await store.createTag('A/B')
		expect(apiMocks.getTags).toHaveBeenCalledTimes(2)
		expect(store.byId['t-ab']?.value).toBe('A/B')

		// When the older slow initial response finally arrives, it must not overwrite the newer list
		resolveSlowInitial(sampleResponse)
		await initialPromise
		expect(store.byId['t-ab']?.value).toBe('A/B')
	})
})
