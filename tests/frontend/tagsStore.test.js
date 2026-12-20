import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiMocks = vi.hoisted(() => ({
	getTags: vi.fn(),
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
})
