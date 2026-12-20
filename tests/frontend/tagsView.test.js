/** @vitest-environment jsdom */
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const apiMocks = vi.hoisted(() => ({
	getTags: vi.fn(),
}))
const push = vi.hoisted(() => vi.fn())
const hasRoute = vi.hoisted(() => vi.fn(() => false))

vi.mock('../../src/services/api.js', () => apiMocks)
vi.mock('vue-router', () => ({
	useRouter: () => ({ push, hasRoute }),
}))
vi.mock('@nextcloud/initial-state', () => ({ loadState: () => ({}) }))
vi.mock('@nextcloud/l10n', () => {
	const fill = (text, vars = {}) => text.replace(/{(\w+)}/g, (_, key) => vars[key] ?? `{${key}}`)
	return {
		translate: (_app, text, vars) => fill(text, vars),
		translatePlural: (_app, one, many, count, vars) => fill(count === 1 ? one : many, vars),
	}
})
vi.mock('@nextcloud/vue', () => ({
	NcAppNavigation: { template: '<nav><slot /><slot name="footer" /></nav>' },
	NcAppNavigationList: { template: '<ul><slot /></ul>' },
	NcAppNavigationItem: {
		props: ['name', 'to', 'active', 'href'],
		template: '<li class="nav-item" :data-name="name" :data-active="String(Boolean(active))"><slot name="icon" />{{ name }}</li>',
	},
	NcAppNavigationSpacer: { template: '<li class="nav-spacer" />' },
	NcButton: { template: '<button v-bind="$attrs"><slot name="icon" /><slot /></button>' },
	NcEmptyContent: {
		props: ['name', 'description'],
		template: '<div class="empty-content"><span class="empty-name">{{ name }}</span><span class="empty-desc">{{ description }}</span><slot name="action" /></div>',
	},
	NcLoadingIcon: { template: '<div class="loading-icon" />' },
	NcTextField: {
		props: ['modelValue', 'label', 'placeholder'],
		emits: ['update:modelValue', 'trailing-button-click'],
		template: '<input class="tag-filter-input" :aria-label="label" :placeholder="placeholder" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
	},
}))

import Navigation from '../../src/components/Navigation.vue'
import TagsView from '../../src/components/TagsView.vue'

const hierarchicalTags = [
	{ id: 't-travel', name: 'Travel', value: 'Travel', color: '#3b82f6', parentId: null },
	{ id: 't-2025', name: '2025', value: 'Travel/2025', color: null, parentId: 't-travel' },
	{ id: 't-japan', name: 'Japan', value: 'Travel/2025/Japan', color: '#ef4444', parentId: 't-2025' },
	{ id: 't-family', name: 'Family', value: 'Family', color: null, parentId: null },
]

let wrapper

beforeEach(() => {
	setActivePinia(createPinia())
	apiMocks.getTags.mockReset()
	push.mockReset()
	hasRoute.mockReset()
	hasRoute.mockReturnValue(false)
})

afterEach(() => {
	wrapper?.unmount()
	wrapper = null
})

describe('Navigation sidebar Tags entry', () => {
	it('places Tags between Folders and Archive and highlights it on tags and tag-detail routes', () => {
		wrapper = mount(Navigation, {
			global: {
				mocks: {
					$route: { name: 'tags', path: '/tags' },
				},
			},
		})

		const names = wrapper.findAll('.nav-item').map(el => el.attributes('data-name'))
		const foldersIdx = names.indexOf('Folders')
		const tagsIdx = names.indexOf('Tags')
		const archiveIdx = names.indexOf('Archive')

		expect(foldersIdx).toBeGreaterThan(-1)
		expect(tagsIdx).toBe(foldersIdx + 1)
		expect(archiveIdx).toBe(tagsIdx + 1)
		expect(wrapper.find('.nav-item[data-name="Tags"]').attributes('data-active')).toBe('true')

		wrapper.unmount()
		wrapper = mount(Navigation, {
			global: {
				mocks: {
					$route: { name: 'tag-detail', path: '/tags/t-travel' },
				},
			},
		})
		expect(wrapper.find('.nav-item[data-name="Tags"]').attributes('data-active')).toBe('true')
	})
})

describe('TagsView', () => {
	it('loads tags in a single request and renders a collapsible hierarchy with color dots', async () => {
		apiMocks.getTags.mockResolvedValueOnce({
			data: {
				tags: hierarchicalTags,
				capabilities: { canCreate: false, canUpdate: false, canDelete: false, canTagAssets: false },
			},
		})

		wrapper = mount(TagsView)
		await flushPromises()

		expect(apiMocks.getTags).toHaveBeenCalledTimes(1)

		// Initially collapsed: only top-level tags visible
		const initialItems = wrapper.findAll('[role="treeitem"]')
		expect(initialItems.map(el => el.attributes('data-tag-id'))).toEqual(['t-family', 't-travel'])

		// Color dot vs neutral fallback
		const familyDot = initialItems[0].find('.tags-view__dot')
		const travelDot = initialItems[1].find('.tags-view__dot')
		expect(familyDot.classes()).toContain('tags-view__dot--neutral')
		expect(travelDot.classes()).not.toContain('tags-view__dot--neutral')
		expect(travelDot.attributes('style')).toContain('background-color')

		// Expand Travel -> reveals 2025
		await initialItems[1].find('.tags-view__toggle').trigger('click')
		const afterExpand = wrapper.findAll('[role="treeitem"]')
		expect(afterExpand.map(el => el.attributes('data-tag-id'))).toEqual(['t-family', 't-travel', 't-2025'])

		// Collapse Travel -> hides 2025
		await afterExpand[1].find('.tags-view__toggle').trigger('click')
		expect(wrapper.findAll('[role="treeitem"]').map(el => el.attributes('data-tag-id'))).toEqual(['t-family', 't-travel'])

		// Clicking a tag navigates to its detail view
		await wrapper.findAll('[role="treeitem"]')[1].find('.tags-view__row-button').trigger('click')
		expect(push).toHaveBeenCalledWith({ name: 'tag-detail', params: { id: 't-travel' } })
	})

	it('filters matching tags and automatically expands ancestor branches', async () => {
		apiMocks.getTags.mockResolvedValueOnce({
			data: {
				tags: hierarchicalTags,
				capabilities: { canCreate: true, canUpdate: true, canDelete: true, canTagAssets: true },
			},
		})

		wrapper = mount(TagsView)
		await flushPromises()

		await wrapper.find('.tag-filter-input').setValue('japan')
		const visibleIds = wrapper.findAll('[role="treeitem"]').map(el => el.attributes('data-tag-id'))
		expect(visibleIds).toEqual(['t-travel', 't-2025', 't-japan'])

		// Non-matching filter shows empty state
		await wrapper.find('.tag-filter-input').setValue('zzzzz')
		expect(wrapper.find('.empty-name').text()).toBe('No matching tags')
	})

	it('renders an empty state when the user has no tags', async () => {
		apiMocks.getTags.mockResolvedValueOnce({
			data: {
				tags: [],
				capabilities: { canCreate: false, canUpdate: false, canDelete: false, canTagAssets: false },
			},
		})

		wrapper = mount(TagsView)
		await flushPromises()

		expect(wrapper.find('.empty-name').text()).toBe('No tags')
	})

	it('renders a permission error state when tag.read is missing', async () => {
		apiMocks.getTags.mockRejectedValueOnce({
			response: {
				status: 403,
				data: {
					error: 'The API key lacks the permission tag.read',
					missingPermission: 'tag.read',
				},
			},
		})

		wrapper = mount(TagsView)
		await flushPromises()

		expect(wrapper.find('.empty-name').text()).toBe('Tags could not be loaded')
		expect(wrapper.find('.empty-desc').text()).toContain('tag.read')
	})
})
