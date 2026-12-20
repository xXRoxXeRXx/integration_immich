/** @vitest-environment jsdom */
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const apiMocks = vi.hoisted(() => ({
	getAlbums: vi.fn(),
	getPeople: vi.fn(),
	getPersonThumbnailUrl: id => `/face/${id}`,
	getSearchCameras: vi.fn(),
	getSearchFolders: vi.fn(),
	getSearchPlaces: vi.fn(),
	getSearchTags: vi.fn(),
	getTags: vi.fn(),
	upsertTags: vi.fn(),
	updateTag: vi.fn(),
	deleteTag: vi.fn(),
	getThumbnailUrl: id => `/thumb/${id}`,
	searchFacets: vi.fn(),
	searchSmart: vi.fn(),
}))
const storage = vi.hoisted(() => new Map())
const push = vi.hoisted(() => vi.fn())

vi.mock('../../src/services/api.js', () => apiMocks)
vi.mock('vue-router', () => ({ useRouter: () => ({ push, currentRoute: { value: { query: {} } } }) }))
vi.mock('@nextcloud/initial-state', () => ({ loadState: () => ({}) }))
vi.mock('@nextcloud/l10n', () => {
	const fill = (text, vars = {}) => text.replace(/{(\w+)}/g, (_, key) => vars[key] ?? `{${key}}`)
	return {
		translate: (_app, text, vars) => fill(text, vars),
		translatePlural: (_app, one, many, count, vars) => fill(count === 1 ? one : many, vars),
		getCanonicalLocale: () => 'en-US',
	}
})
vi.mock('@nextcloud/router', () => ({ generateUrl: path => `/index.php${path}` }))
vi.mock('../../src/services/storage.js', () => ({
	appStorage: {
		getItem: key => storage.get(key) ?? null,
		setItem: (key, value) => storage.set(key, value),
		removeItem: key => storage.delete(key),
	},
}))
vi.mock('@nextcloud/vue', () => {
	const Stub = { template: '<div><slot name="icon" /><slot /></div>' }
	return {
		NcButton: { template: '<button v-bind="$attrs"><slot name="icon" /><slot /></button>' },
		NcCheckboxRadioSwitch: {
			// same prop types as the real component (Vue turns '' into true for a Boolean prop)
			props: { value: { type: String, default: null }, modelValue: { type: [Boolean, Array, String], default: false } },
			emits: ['update:modelValue'],
			template: '<label class="radio" :data-checked="value === modelValue" @click="$emit(\'update:modelValue\', value)"><slot /></label>',
		},
		NcChip: {
			props: ['text'],
			emits: ['close'],
			template: '<span class="chip">{{ text }}<button class="chip-close" @click="$emit(\'close\')" /></span>',
		},
		NcDateTimePickerNative: Stub,
		NcEmptyContent: { props: ['name'], template: '<div class="empty">{{ name }}</div>' },
		NcLoadingIcon: Stub,
		// Popovers show their content right away, so it can be found.
		NcPopover: { template: '<div class="popover"><slot name="trigger" /><slot /></div>' },
		NcSelect: {
			props: ['options', 'inputLabel'],
			template: '<div class="nc-select" :data-label="inputLabel"><div v-for="opt in (options || [])" :key="opt.id" class="nc-select-option"><slot name="option" v-bind="opt" /></div></div>',
		},
		NcTextField: {
			props: ['modelValue', 'label'],
			emits: ['update:modelValue'],
			template: '<input class="text-field" :aria-label="label" :value="modelValue" v-bind="$attrs" @input="$emit(\'update:modelValue\', $event.target.value)">',
		},
	}
})

import SearchView from '../../src/components/SearchView.vue'
import { useImmichStore } from '../../src/store/immich.js'
import { useTagsStore } from '../../src/store/tags.js'

let wrapper

async function mountView(props = {}) {
	wrapper = mount(SearchView, { props, global: { stubs: { PhotoGrid: true } } })
	await flushPromises()
}

const searchField = () => wrapper.find('input.text-field')

beforeEach(() => {
	setActivePinia(createPinia())
	storage.clear()
	push.mockReset()
	for (const mock of Object.values(apiMocks)) mock.mockReset?.()
	apiMocks.getPeople.mockResolvedValue({ data: [{ id: 'anna', name: 'Anna' }, { id: 'ben', name: 'Ben' }] })
	apiMocks.getAlbums.mockResolvedValue({ data: [{ id: 'album-1', albumName: 'Holidays' }] })
	apiMocks.getSearchTags.mockResolvedValue({ data: [] })
	apiMocks.getTags.mockResolvedValue({ data: { tags: [], capabilities: {} } })
	apiMocks.getSearchFolders.mockResolvedValue({ data: { folders: [] } })
	apiMocks.searchFacets.mockResolvedValue({ data: {} })
	apiMocks.searchSmart.mockResolvedValue({ data: { items: [], nextPage: null } })
})

afterEach(() => {
	wrapper?.unmount()
	wrapper = null
})

describe('Search view', () => {
	it('searches the typed text and remembers it', async () => {
		await mountView()
		await searchField().setValue('snow')
		await wrapper.find('form[role="search"]').trigger('submit')

		expect(push).toHaveBeenCalledWith({ name: 'search', query: { q: 'snow' } })
		expect(JSON.parse(storage.get('recent_searches'))).toEqual(['snow'])
	})

	it('offers recent searches matching the text and searches one when picked', async () => {
		storage.set('recent_searches', JSON.stringify(['beach', 'snowman', 'dog']))
		await mountView()
		await searchField().trigger('focus')
		expect(wrapper.findAll('[role="option"]').map(o => o.text())).toEqual(['beach', 'snowman', 'dog'])

		await searchField().setValue('sno')
		const options = wrapper.findAll('[role="option"]')
		expect(options.map(o => o.text())).toEqual(['snowman'])

		await options[0].trigger('click')
		expect(push).toHaveBeenCalledWith({ name: 'search', query: { q: 'snowman' } })
		expect(JSON.parse(storage.get('recent_searches'))[0]).toBe('snowman')
	})

	it('picks a recent search with the arrow keys', async () => {
		storage.set('recent_searches', JSON.stringify(['beach', 'dog']))
		await mountView()
		await searchField().trigger('focus')
		await searchField().trigger('keydown', { key: 'ArrowDown' })
		await searchField().trigger('keydown', { key: 'ArrowDown' })
		expect(searchField().attributes('aria-activedescendant')).toMatch(/-1$/)

		await searchField().trigger('keydown', { key: 'Enter' })
		expect(push).toHaveBeenCalledWith({ name: 'search', query: { q: 'dog' } })
	})

	it('shows the filters in use as chips, with names', async () => {
		await mountView({ query: 'snow', people: ['anna'], filters: { album: 'album-1', type: 'VIDEO' } })

		expect(wrapper.findAll('.chip').map(c => c.text())).toEqual(['Anna', 'Holidays', 'Only videos'])
		expect(apiMocks.searchSmart).toHaveBeenCalledWith('snow', 1, expect.objectContaining({ personIds: ['anna'], albumId: 'album-1', type: 'VIDEO' }))
	})

	it('removes only the filter of a closed chip and keeps the rest', async () => {
		await mountView({ query: 'snow', people: ['anna', 'ben'], filters: { album: 'album-1' } })
		// an edit that was not applied is not searched along
		await searchField().setValue('something else')

		await wrapper.findAll('.chip')[0].find('.chip-close').trigger('click')

		expect(push).toHaveBeenCalledWith({ name: 'search', query: { q: 'snow', p: 'ben', album: 'album-1' } })
	})

	it('adds a person from the faces right away', async () => {
		await mountView({ query: 'snow' })
		const ben = wrapper.findAll('.search-view__face').find(face => face.text().includes('Ben'))

		await ben.trigger('click')

		expect(push).toHaveBeenCalledWith({ name: 'search', query: { q: 'snow', p: 'ben' } })
	})

	it('searches the text in file names as a filter, newest first', async () => {
		await mountView({ query: 'IMG_12', filters: { mode: 'filename' } })

		expect(apiMocks.searchSmart).toHaveBeenCalledWith('', 1, expect.objectContaining({ fileName: 'IMG_12', description: '' }))
		expect(wrapper.text()).toContain('File name')
	})

	it('searches the text in the photo instead of an older text-in-the-photo filter', async () => {
		await mountView({ query: 'Hotel', filters: { mode: 'ocr', ocr: 'Welcome' } })

		expect(apiMocks.searchSmart).toHaveBeenCalledWith('', 1, expect.objectContaining({ ocr: 'Hotel' }))
	})

	it('searches the typed text again when the search type changes, and keeps the choice', async () => {
		await mountView({ query: 'party' })
		await searchField().setValue('birthday')

		const description = wrapper.findAll('.popover')[0].findAll('.radio').find(radio => radio.text() === 'Description')
		await description.trigger('click')

		expect(push).toHaveBeenCalledWith({ name: 'search', query: { q: 'birthday', mode: 'description' } })
		expect(storage.get('search_mode')).toBe('description')
	})

	it('uses the last search type on an empty search page', async () => {
		storage.set('search_mode', 'filename')
		await mountView()

		expect(searchField().attributes('aria-label')).toBe('Search in file names')
	})

	it('has "Photos and videos" and "Any date" selected when there is no such filter', async () => {
		await mountView({ query: 'snow' })
		const checked = wrapper.findAll('.radio').filter(radio => radio.attributes('data-checked') === 'true').map(radio => radio.text())

		expect(checked).toEqual(['Content', 'Any date', 'Photos and videos'])
	})

	it('removes the media type filter when "Photos and videos" is picked', async () => {
		await mountView({ query: 'snow', filters: { type: 'VIDEO' } })
		await wrapper.findAll('.radio').find(radio => radio.text() === 'Photos and videos').trigger('click')

		expect(push).toHaveBeenCalledWith({ name: 'search', query: { q: 'snow' } })
	})

	it('labels the people filter with the first name and how many more', async () => {
		await mountView({ people: ['anna', 'ben'] })

		expect(wrapper.text()).toContain('Anna +1')
	})

	it('searches and shows an active place chip when filtered by city without country', async () => {
		await mountView({ filters: { city: 'Berlin' } })

		expect(apiMocks.searchSmart).toHaveBeenCalledWith('', 1, expect.objectContaining({ city: 'Berlin' }))
		expect(wrapper.findAll('.chip').map(c => c.text())).toContain('Berlin')

		await searchField().setValue('sunset')
		await wrapper.find('form[role="search"]').trigger('submit')
		expect(push).toHaveBeenCalledWith({ name: 'search', query: { q: 'sunset', city: 'Berlin' } })
	})

	it('searches and removes the active place chip when filtered by state without country', async () => {
		await mountView({ filters: { state: 'Bavaria' } })

		expect(apiMocks.searchSmart).toHaveBeenCalledWith('', 1, expect.objectContaining({ state: 'Bavaria' }))
		const chip = wrapper.findAll('.chip').find(c => c.text() === 'Bavaria')
		expect(chip).toBeDefined()

		await chip.find('.chip-close').trigger('click')
		expect(push).toHaveBeenCalledWith({ name: 'search' })
	})

	it('refreshes search results on stacksGeneration without resetting unsaved input', async () => {
		await mountView({ query: 'beach' })
		const store = useImmichStore()
		store.searchAssets = [{ id: 'a1', isImage: true, stack: ['s1', 2] }]
		apiMocks.searchSmart.mockClear()

		// User starts typing a new query without submitting
		await searchField().setValue('mountains')
		expect(searchField().element.value).toBe('mountains')

		// Stack mutation triggers stacksGeneration
		store.notifyStacksChanged()
		await flushPromises()

		// Unsubmitted input is preserved AND search results are re-fetched for the active search
		expect(searchField().element.value).toBe('mountains')
		expect(apiMocks.searchSmart).toHaveBeenCalledWith('beach', 1, expect.any(Object))
	})

	it('loads tags from the shared tag store and renders tag color dots in the tag filter', async () => {
		apiMocks.getTags.mockResolvedValue({
			data: {
				tags: [
					{ id: 't-travel', name: 'Travel', value: 'Travel', color: '#3b82f6', parentId: null },
					{ id: 't-family', name: 'Family', value: 'Family', color: null, parentId: null },
				],
				capabilities: { canCreate: true, canUpdate: true, canDelete: true, canTagAssets: true },
			},
		})

		await mountView()

		expect(apiMocks.getTags).toHaveBeenCalledTimes(1)
		expect(apiMocks.getSearchTags).not.toHaveBeenCalled()

		const tagSelect = wrapper.find('.nc-select[data-label="Tag"]')
		expect(tagSelect.exists()).toBe(true)

		const dots = tagSelect.findAll('.search-view__tag-dot')
		expect(dots).toHaveLength(2)
		// Alphabetical order: Family (neutral), Travel (#3b82f6)
		expect(dots[0].classes()).toContain('search-view__tag-dot--neutral')
		expect(dots[1].classes()).not.toContain('search-view__tag-dot--neutral')
		expect(dots[1].attributes('style')).toContain('background-color')
	})

	it('updates Search tag filter options and color dots immediately after store mutations', async () => {
		apiMocks.getTags.mockResolvedValueOnce({
			data: {
				tags: [
					{ id: 't-travel', name: 'Travel', value: 'Travel', color: null, parentId: null },
				],
				capabilities: { canCreate: true, canUpdate: true, canDelete: true, canTagAssets: true },
			},
		})

		await mountView()
		const tagsStore = useTagsStore()

		// Create a new tag -> appears immediately in Search tag filter
		apiMocks.upsertTags.mockResolvedValueOnce({ data: { tags: [] } })
		apiMocks.getTags.mockResolvedValueOnce({
			data: {
				tags: [
					{ id: 't-travel', name: 'Travel', value: 'Travel', color: null, parentId: null },
					{ id: 't-japan', name: 'Japan', value: 'Travel/Japan', color: '#ef4444', parentId: 't-travel' },
				],
				capabilities: { canCreate: true, canUpdate: true, canDelete: true, canTagAssets: true },
			},
		})
		await tagsStore.createTag('Travel/Japan')
		await flushPromises()

		let options = wrapper.find('.nc-select[data-label="Tag"]').findAll('.nc-select-option')
		expect(options.map(o => o.text())).toEqual(['Travel', 'Travel/Japan'])
		expect(options[1].find('.search-view__tag-dot').attributes('style')).toContain('background-color')

		// Update Travel color & name -> updates immediately in Search
		apiMocks.updateTag.mockResolvedValueOnce({ data: {} })
		apiMocks.getTags.mockResolvedValueOnce({
			data: {
				tags: [
					{ id: 't-travel', name: 'Trips', value: 'Trips', color: '#10b981', parentId: null },
					{ id: 't-japan', name: 'Japan', value: 'Trips/Japan', color: '#ef4444', parentId: 't-travel' },
				],
				capabilities: { canCreate: true, canUpdate: true, canDelete: true, canTagAssets: true },
			},
		})
		await tagsStore.updateTag('t-travel', { name: 'Trips', color: '#10b981' })
		await flushPromises()

		options = wrapper.find('.nc-select[data-label="Tag"]').findAll('.nc-select-option')
		expect(options.map(o => o.text())).toEqual(['Trips', 'Trips/Japan'])
		expect(options[0].find('.search-view__tag-dot').classes()).not.toContain('search-view__tag-dot--neutral')

		// Delete Trips -> disappears immediately from Search
		apiMocks.deleteTag.mockResolvedValueOnce({ data: { deleted: true, id: 't-travel' } })
		apiMocks.getTags.mockResolvedValueOnce({
			data: {
				tags: [],
				capabilities: { canCreate: true, canUpdate: true, canDelete: true, canTagAssets: true },
			},
		})
		await tagsStore.deleteTag('t-travel')
		await flushPromises()

		expect(wrapper.find('.nc-select[data-label="Tag"]').exists()).toBe(false)
	})
})
