/** @vitest-environment jsdom */
/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { describe, it, expect, vi } from 'vitest'

// The views are not needed to resolve routes
vi.mock('../../src/components/TimelineView.vue', () => ({ default: {} }))
vi.mock('../../src/components/YearsView.vue', () => ({ default: {} }))
vi.mock('../../src/components/YearMonthsView.vue', () => ({ default: {} }))
vi.mock('../../src/components/YearMonthView.vue', () => ({ default: {} }))
vi.mock('../../src/components/AlbumsView.vue', () => ({ default: {} }))
vi.mock('../../src/components/AlbumDetailView.vue', () => ({ default: {} }))
vi.mock('../../src/components/PeopleView.vue', () => ({ default: {} }))
vi.mock('../../src/components/PersonDetailView.vue', () => ({ default: {} }))
vi.mock('../../src/components/MapView.vue', () => ({ default: {} }))
vi.mock('../../src/components/ExploreView.vue', () => ({ default: {} }))
vi.mock('../../src/components/PlacesView.vue', () => ({ default: {} }))
vi.mock('../../src/components/RecentlyAddedView.vue', () => ({ default: {} }))
vi.mock('../../src/components/SearchView.vue', () => ({ default: {} }))
vi.mock('../../src/components/FoldersView.vue', () => ({ default: {} }))
vi.mock('../../src/components/TagsView.vue', () => ({ default: {} }))
vi.mock('../../src/components/TagDetailView.vue', () => ({ default: {} }))
vi.mock('../../src/components/PartnersView.vue', () => ({ default: {} }))
vi.mock('../../src/components/LockedFolderView.vue', () => ({ default: {} }))
vi.mock('../../src/components/MemoriesView.vue', () => ({ default: {} }))
vi.mock('../../src/components/TrashView.vue', () => ({ default: {} }))
vi.mock('../../src/components/SharedLinksView.vue', () => ({ default: {} }))

const { default: router } = await import('../../src/router/index.js')

function searchProps(path) {
	const { matched, ...route } = router.resolve(path)
	return matched.at(-1).props.default(route)
}

describe('search address', () => {
	it('reads the text filters next to the search text', () => {
		expect(searchProps('/search?q=cake&p=a,b&ocr=Happy%2050&filename=IMG&description=party&foo=1')).toEqual({
			query: 'cake',
			people: ['a', 'b'],
			filters: { ocr: 'Happy 50', filename: 'IMG', description: 'party' },
		})
	})

	it.each(['filename', 'description', 'ocr'])('turns the text of an older address with mode=%s into that filter', mode => {
		expect(searchProps(`/search?q=IMG_12&mode=${mode}&type=IMAGE`)).toEqual({ query: '', people: [], filters: { type: 'IMAGE', [mode]: 'IMG_12' } })
	})

	it('prefers the text over an ocr filter in an older address with mode=ocr, as before', () => {
		expect(searchProps('/search?q=Hotel&mode=ocr&ocr=Welcome').filters).toEqual({ ocr: 'Hotel' })
	})

	it.each(['q=beach&mode=smart', 'q=beach&mode=other', 'q=beach'])('searches by content with %s', query => {
		expect(searchProps(`/search?${query}`)).toEqual({ query: 'beach', people: [], filters: {} })
	})
})
