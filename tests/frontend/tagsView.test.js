/** @vitest-environment jsdom */
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const apiMocks = vi.hoisted(() => ({
	getTags: vi.fn(),
	upsertTags: vi.fn(),
	updateTag: vi.fn(),
	deleteTag: vi.fn(),
}))
const dialogMocks = vi.hoisted(() => ({
	showSuccess: vi.fn(),
	showError: vi.fn(),
}))
const push = vi.hoisted(() => vi.fn())
const hasRoute = vi.hoisted(() => vi.fn(() => false))

vi.mock('../../src/services/api.js', () => apiMocks)
vi.mock('@nextcloud/dialogs', () => dialogMocks)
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
	NcActions: {
		props: ['ariaLabel'],
		template: '<div class="nc-actions" :aria-label="ariaLabel"><slot /></div>',
	},
	NcActionButton: {
		emits: ['click'],
		template: '<button type="button" class="nc-action-button" @click="$emit(\'click\', $event)"><slot name="icon" /><slot /></button>',
	},
	NcButton: {
		props: ['variant', 'disabled'],
		emits: ['click'],
		template: '<button type="button" v-bind="$attrs" :disabled="disabled" @click="$emit(\'click\', $event)"><slot name="icon" /><slot /></button>',
	},
	NcColorPicker: {
		props: ['modelValue', 'palette', 'clearable', 'advancedFields'],
		emits: ['update:modelValue', 'submit'],
		template: '<div class="nc-color-picker"><slot /></div>',
	},
	NcDialog: {
		props: ['name'],
		emits: ['closing'],
		template: '<div class="nc-dialog" :data-name="name"><h2>{{ name }}</h2><div class="nc-dialog__body"><slot /></div><div class="nc-dialog__actions"><slot name="actions" /></div></div>',
	},
	NcEmptyContent: {
		props: ['name', 'description'],
		template: '<div class="empty-content"><span class="empty-name">{{ name }}</span><span class="empty-desc">{{ description }}</span><slot name="action" /></div>',
	},
	NcListItem: {
		props: ['name', 'to', 'compact', 'forceMenu', 'actionsAriaLabel', 'active'],
		emits: ['click'],
		methods: {
			onRowClick(e) {
				this.$emit('click', e)
				if (this.to) push(this.to)
			},
		},
		template: '<div class="nc-list-item" :data-name="name"><button type="button" class="tags-view__row-button" @click="onRowClick"><slot name="icon" /><span class="tags-view__name">{{ name }}</span><slot name="subname" /></button><div class="nc-list-item__actions"><slot name="actions" /></div></div>',
	},
	NcLoadingIcon: { template: '<div class="loading-icon" />' },
	NcNoteCard: {
		props: ['type', 'text', 'showAlert'],
		template: '<div class="nc-note-card" :data-type="type">{{ text }}<slot /><slot name="actions" /></div>',
	},
	NcTextField: {
		props: ['modelValue', 'label', 'placeholder', 'helperText', 'error'],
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
		apiMocks.upsertTags.mockReset()
		apiMocks.updateTag.mockReset()
		apiMocks.deleteTag.mockReset()
		dialogMocks.showSuccess.mockReset()
		dialogMocks.showError.mockReset()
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

	it('hides create, edit, and delete controls when capabilities are false (read-only API key)', async () => {
		apiMocks.getTags.mockResolvedValueOnce({
			data: {
				tags: hierarchicalTags,
				capabilities: { canCreate: false, canUpdate: false, canDelete: false, canTagAssets: false },
			},
		})

		wrapper = mount(TagsView)
		await flushPromises()

		expect(wrapper.findAll('button').some(b => b.text().includes('New tag'))).toBe(false)
		expect(wrapper.findAll('.nc-actions')).toHaveLength(0)
	})

	it('shows empty-state New tag button when canCreate is true and hides it when false', async () => {
		apiMocks.getTags.mockResolvedValueOnce({
			data: {
				tags: [],
				capabilities: { canCreate: true, canUpdate: false, canDelete: false, canTagAssets: false },
			},
		})

		wrapper = mount(TagsView)
		await flushPromises()

		const newBtn = wrapper.findAll('button').find(b => b.text().includes('New tag'))
		expect(newBtn).toBeTruthy()
		await newBtn.trigger('click')
		expect(wrapper.find('.nc-dialog[data-name="Create tag"]').exists()).toBe(true)
	})

	it('wires toolbar New tag and per-row Create sub-tag, Edit, and Delete actions according to capabilities', async () => {
		apiMocks.getTags.mockResolvedValueOnce({
			data: {
				tags: hierarchicalTags,
				capabilities: { canCreate: true, canUpdate: true, canDelete: false, canTagAssets: false },
			},
		})

		wrapper = mount(TagsView)
		await flushPromises()

		// Partial capabilities: Create + Edit visible, Delete hidden
		const travelRow = wrapper.find('[data-tag-id="t-travel"]')
		const actionTexts = travelRow.findAll('.nc-action-button').map(b => b.text().trim())
		expect(actionTexts).toEqual(['Create sub-tag', 'Edit'])

		// Click Create sub-tag -> opens dialog prefilled with Travel/
		await travelRow.findAll('.nc-action-button')[0].trigger('click')
		expect(wrapper.find('.nc-dialog[data-name="Create sub-tag"]').exists()).toBe(true)
		expect(wrapper.find('input[aria-label="Tag name or path"]').element.value).toBe('Travel/')

		// Click Edit -> opens Edit tag color dialog for Travel
		await travelRow.findAll('.nc-action-button')[1].trigger('click')
		expect(wrapper.find('.nc-dialog[data-name="Edit tag color"]').exists()).toBe(true)
		expect(wrapper.find('.tag-dialog__target-name').text()).toBe('Travel')
	})
})
