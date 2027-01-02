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
	isLockedAsset: () => false,
	searchFacets: vi.fn(),
	searchSmart: vi.fn(),
}))
const storage = vi.hoisted(() => new Map())
const push = vi.hoisted(() => vi.fn())
// a real ref, as the template unwraps it
const smallMobile = await vi.hoisted(async () => (await import('vue')).ref(false))

vi.mock('../../src/services/api.js', () => apiMocks)
// thumbnails never finish loading in jsdom
vi.mock('../../src/services/preloadImages.js', () => ({ preloadImages: async () => {} }))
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
		useIsSmallMobile: () => smallMobile,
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
		NcPopover: { name: 'NcPopover', props: ['shown'], emits: ['update:shown'], template: '<div class="popover"><slot name="trigger" /><slot /></div>' },
		NcSelect: {
			name: 'NcSelect',
			emits: ['update:modelValue'],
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
const textFilter = label => wrapper.find(`.search-view__text-filters input[aria-label="${label}"]`)

beforeEach(() => {
	setActivePinia(createPinia())
	storage.clear()
	push.mockReset()
	smallMobile.value = false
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

	it('combines the text filters with the search by content and shows them as chips', async () => {
		await mountView({ query: 'cake', filters: { ocr: 'Happy 50', filename: 'IMG_12', description: 'party' } })

		expect(apiMocks.searchSmart).toHaveBeenCalledWith('cake', 1, expect.objectContaining({ ocr: 'Happy 50', fileName: 'IMG_12', description: 'party' }))
		expect(wrapper.findAll('.chip').map(c => c.text())).toEqual(['Text in the photo: “Happy 50”', 'File name: “IMG_12”', 'Description: “party”'])
		expect(wrapper.text()).toContain('More filters (3)')
	})

	it('searches with only text filters, newest first', async () => {
		apiMocks.searchSmart.mockResolvedValue({ data: { items: [{ id: 'a1' }], nextPage: null } })
		await mountView({ filters: { filename: 'IMG_12' } })

		expect(apiMocks.searchSmart).toHaveBeenCalledWith('', 1, expect.objectContaining({ fileName: 'IMG_12' }))
		expect(wrapper.find('.search-view__count').text()).toBe('Newest first')
	})

	it('applies the typed text filters together, with the search text', async () => {
		await mountView({ query: 'cake', filters: { type: 'IMAGE' } })
		await textFilter('Text in the photo').setValue(' Happy 50 ')
		await textFilter('File name').setValue('IMG')
		await textFilter('Description').setValue('party')
		expect(push).not.toHaveBeenCalled()

		await wrapper.find('.search-view__text-filters').trigger('submit')

		expect(push).toHaveBeenCalledWith({ name: 'search', query: { q: 'cake', type: 'IMAGE', ocr: 'Happy 50', filename: 'IMG', description: 'party' } })
		// only the search text is remembered
		expect(storage.has('recent_searches')).toBe(false)
	})

	const morePopover = () => wrapper.findAllComponents({ name: 'NcPopover' }).find(p => p.text().includes('More filters'))

	it('closes "More filters" when its text fields are searched', async () => {
		await mountView({ query: 'cake' })
		await morePopover().vm.$emit('update:shown', true)
		expect(morePopover().props('shown')).toBe(true)

		await textFilter('File name').setValue('IMG')
		expect(morePopover().props('shown')).toBe(true)
		await wrapper.find('.search-view__text-filters').trigger('submit')

		expect(push).toHaveBeenCalledWith({ name: 'search', query: { q: 'cake', filename: 'IMG' } })
		expect(morePopover().props('shown')).toBe(false)
	})

	it.each([[true, false], [false, true]])('picking a folder on a phone (%s) leaves "More filters" open: %s', async (phone, open) => {
		smallMobile.value = phone
		await mountView({ query: 'cake' })
		await morePopover().vm.$emit('update:shown', true)
		const folder = wrapper.findAllComponents({ name: 'NcSelect' }).find(s => s.props('inputLabel') === 'Folder')

		await folder.vm.$emit('update:modelValue', { id: 'Holidays', label: 'Holidays' })

		expect(push).toHaveBeenCalled()
		expect(morePopover().props('shown')).toBe(open)
	})

	const popover = name => wrapper.findAllComponents({ name: 'NcPopover' }).find(p => p.find('button').text() === name)
	const showResults = name => popover(name).findAll('button').find(b => b.text() === 'Show results')

	describe.each([[true, false], [false, true]])('after a pick on a phone (%s)', (phone, open) => {
		beforeEach(() => {
			smallMobile.value = phone
			apiMocks.getTags.mockResolvedValue({ data: { tags: [{ id: 't1', name: 'Travel', value: 'Travel' }], capabilities: {} } })
		})

		it.each([
			['Place', { id: 'p1', label: 'Berlin', city: 'Berlin' }, { city: 'Berlin' }],
			['Album', { id: 'album-1', label: 'Holidays' }, { album: 'album-1' }],
			['Tag', { id: 't1', label: 'Travel' }, { tag: 't1' }],
		])(`leaves the "%s" filter open: ${open}`, async (name, option, query) => {
			await mountView({ query: 'cake' })
			await popover(name).vm.$emit('update:shown', true)
			expect(popover(name).props('shown')).toBe(true)

			await popover(name).findComponent({ name: 'NcSelect' }).vm.$emit('update:modelValue', option)

			expect(push).toHaveBeenCalledWith({ name: 'search', query: { q: 'cake', ...query } })
			expect(popover(name).props('shown')).toBe(open)
		})

		it.each([
			['Date', 'This year', { date: 'this-year' }],
			['Media type', 'Only videos', { type: 'VIDEO' }],
		])(`leaves the "%s" filter open: ${open}`, async (name, choice, query) => {
			await mountView({ query: 'cake' })
			await popover(name).vm.$emit('update:shown', true)

			await popover(name).findAll('.radio').find(r => r.text() === choice).trigger('click')

			expect(push).toHaveBeenCalledWith({ name: 'search', query: { q: 'cake', ...query } })
			expect(popover(name).props('shown')).toBe(open)
		})
	})

	it.each([
		['Date', 'This year', { date: 'this-year' }],
		['Media type', 'Only videos', { type: 'VIDEO' }],
	])('keeps the "%s" filter open on a phone while arrow keys pass its choices', async (name, choice, query) => {
		smallMobile.value = true
		await mountView({ query: 'cake' })
		await popover(name).vm.$emit('update:shown', true)
		const radio = popover(name).findAll('.radio').find(r => r.text() === choice)

		// the browser picks the next radio button between keydown and keyup
		await radio.trigger('keydown', { key: 'ArrowDown' })
		await radio.trigger('click')
		await radio.trigger('keyup', { key: 'ArrowDown' })
		expect(push).toHaveBeenCalledWith({ name: 'search', query: { q: 'cake', ...query } })
		expect(popover(name).props('shown')).toBe(true)

		await radio.trigger('click')
		expect(popover(name).props('shown')).toBe(false)
	})

	it.each([
		['Enter', 'this-year', false],
		[' ', 'this-year', false],
		['Enter', 'custom', true],
	])('"%s" on the picked date "%s" leaves the filter open on a phone: %s', async (key, value, open) => {
		smallMobile.value = true
		await mountView({ query: 'cake' })
		await popover('Date').vm.$emit('update:shown', true)
		const input = document.createElement('input')
		Object.assign(input, { type: 'radio', value, checked: true })
		popover('Date').find('[role="radiogroup"]').element.append(input)

		input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
		await flushPromises()
		expect(popover('Date').props('shown')).toBe(open)
	})

	it('keeps the people filter open on a phone until "Show results" is pressed', async () => {
		smallMobile.value = true
		await mountView({ query: 'cake' })
		await popover('People').vm.$emit('update:shown', true)
		await wrapper.findAll('.search-view__face')[0].trigger('click')
		expect(popover('People').props('shown')).toBe(true)

		await showResults('People').trigger('click')
		expect(popover('People').props('shown')).toBe(false)
	})

	it('has no "Show results" without a search or on a larger screen', async () => {
		smallMobile.value = true
		await mountView()
		expect(showResults('People')).toBeUndefined()
		wrapper.unmount()

		smallMobile.value = false
		await mountView({ query: 'cake' })
		expect(showResults('People')).toBeUndefined()
	})

	it('keeps the date filter open on a phone for a custom range, with "Show results" once it is searched', async () => {
		smallMobile.value = true
		await mountView({ query: 'cake' })
		await popover('Date').vm.$emit('update:shown', true)
		await popover('Date').findAll('.radio').find(r => r.text() === 'Custom').trigger('click')
		expect(popover('Date').props('shown')).toBe(true)
		expect(showResults('Date')).toBeUndefined()

		await wrapper.setProps({ filters: { date: 'custom', from: '2026-01-01', to: '2026-01-31' } })
		const datePopover = wrapper.findAllComponents({ name: 'NcPopover' })[1]
		await datePopover.findAll('button').find(b => b.text() === 'Show results').trigger('click')
		expect(datePopover.props('shown')).toBe(false)
	})

	it('drops text that was typed but not searched when "More filters" closes', async () => {
		await mountView({ query: 'cake', filters: { ocr: 'Happy 50' } })
		await morePopover().vm.$emit('update:shown', true)
		await textFilter('Text in the photo').setValue('Other')
		await textFilter('File name').setValue('IMG')
		await morePopover().vm.$emit('update:shown', false)

		expect(textFilter('Text in the photo').element.value).toBe('Happy 50')
		expect(textFilter('File name').element.value).toBe('')
	})

	it.each([[true, 'Best matches first (up to 500)'], [undefined, 'Best matches first']])('with limited=%s from the backend says "%s"', async (limited, text) => {
		apiMocks.searchSmart.mockResolvedValue({ data: { items: [{ id: 'a1' }], nextPage: null, limited } })
		await mountView({ query: 'cake', filters: { filename: 'IMG' } })

		expect(wrapper.find('.search-view__count').text()).toBe(text)
	})

	it('keeps "find similar" when a text filter is added', async () => {
		await mountView({ filters: { similar: 'photo-1' } })
		await textFilter('Description').setValue('party')
		await wrapper.find('.search-view__text-filters').trigger('submit')

		expect(push).toHaveBeenCalledWith({ name: 'search', query: { similar: 'photo-1', description: 'party' } })
	})

	it('removes one text filter with its chip and keeps the others', async () => {
		await mountView({ query: 'cake', filters: { ocr: 'Happy 50', filename: 'IMG' } })
		await wrapper.findAll('.chip').find(c => c.text().startsWith('File name')).find('.chip-close').trigger('click')

		expect(push).toHaveBeenCalledWith({ name: 'search', query: { q: 'cake', ocr: 'Happy 50' } })
	})

	it('always searches by content, whatever search type an earlier version remembered', async () => {
		storage.set('search_mode', 'filename')
		await mountView()
		expect(searchField().attributes('aria-label')).toBe('Search by content')

		await searchField().setValue('snow')
		await wrapper.find('form[role="search"]').trigger('submit')
		expect(push).toHaveBeenCalledWith({ name: 'search', query: { q: 'snow' } })
	})

	it('has "Photos and videos" and "Any date" selected when there is no such filter', async () => {
		await mountView({ query: 'snow' })
		const checked = wrapper.findAll('.radio').filter(radio => radio.attributes('data-checked') === 'true').map(radio => radio.text())

		expect(checked).toEqual(['Any date', 'Photos and videos'])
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
