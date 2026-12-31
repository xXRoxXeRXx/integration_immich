/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { createRouter, createWebHashHistory, START_LOCATION } from 'vue-router'
import { readBrowseMode, writeBrowseMode } from '../services/browseMode.js'
import { isValidYearParam } from '../services/timeBuckets.js'
import TimelineView from '../components/TimelineView.vue'
import YearsView from '../components/YearsView.vue'
import YearMonthsView from '../components/YearMonthsView.vue'
import YearMonthView from '../components/YearMonthView.vue'
import AlbumsView from '../components/AlbumsView.vue'
import AlbumDetailView from '../components/AlbumDetailView.vue'
import PeopleView from '../components/PeopleView.vue'
import PersonDetailView from '../components/PersonDetailView.vue'
import MapView from '../components/MapView.vue'
import ExploreView from '../components/ExploreView.vue'
import PlacesView from '../components/PlacesView.vue'
import RecentlyAddedView from '../components/RecentlyAddedView.vue'
import SearchView from '../components/SearchView.vue'
import FoldersView from '../components/FoldersView.vue'
import TagsView from '../components/TagsView.vue'
import TagDetailView from '../components/TagDetailView.vue'
import PartnersView from '../components/PartnersView.vue'
import LockedFolderView from '../components/LockedFolderView.vue'
import MemoriesView from '../components/MemoriesView.vue'
import TrashView from '../components/TrashView.vue'
import SharedLinksView from '../components/SharedLinksView.vue'

const LEGACY_PLACE_FIELDS = {
	'exifInfo.city': 'city',
	'exifInfo.state': 'state',
	'exifInfo.country': 'country',
	'city': 'city',
	'state': 'state',
	'country': 'country',
}

const MONTH_PARAM_RE = /^(0[1-9]|1[0-2])$/

function isValidMonthParam(month) {
	return typeof month === 'string' && MONTH_PARAM_RE.test(month)
}

// Search filters in the address: date (this-year, last-year, last-30-days, custom), from, to
// (YYYY-MM-DD, custom range), album, tag, place, folder, filename, description, ocr (text in the
// photo), make, model, type; similar = "find similar" asset id.
const SEARCH_FILTERS = ['date', 'from', 'to', 'album', 'tag', 'country', 'state', 'city', 'folder', 'filename', 'description', 'ocr', 'make', 'model', 'type', 'similar']
// Up to 1.13 the text (q) was searched in one of these if the address had it as `mode`.
const LEGACY_SEARCH_MODES = ['filename', 'description', 'ocr']

function searchProps(route) {
	const query = typeof route.query.q === 'string' ? route.query.q : ''
	const filters = Object.fromEntries(SEARCH_FILTERS
		.filter(key => typeof route.query[key] === 'string' && route.query[key] !== '')
		.map(key => [key, route.query[key]]))
	const legacy = query.trim() !== '' && LEGACY_SEARCH_MODES.includes(route.query.mode)
	// The text of such an older address is now the filter of that name.
	if (legacy) filters[route.query.mode] = query.trim()
	return {
		query: legacy ? '' : query,
		people: typeof route.query.p === 'string' ? route.query.p.split(',').filter(Boolean) : [],
		filters,
	}
}

const routes = [
	{
		path: '/',
		name: 'timeline',
		component: TimelineView,
		props: route => ({
			scrollToBucket: typeof route.query.bucket === 'string' && route.query.bucket !== ''
				? route.query.bucket
				: null,
		}),
		beforeEnter: (to, from) => {
			if (from === START_LOCATION && !to.query.bucket && readBrowseMode() === 'years') {
				return { name: 'years' }
			}
		},
	},
	{ path: '/years', name: 'years', component: YearsView },
	{
		path: '/years/:year',
		name: 'years-months',
		component: YearMonthsView,
		props: route => ({ year: Number(route.params.year) }),
	},
	{
		path: '/years/:year/:month',
		name: 'years-month',
		component: YearMonthView,
		props: route => ({
			year: Number(route.params.year),
			month: Number(route.params.month),
		}),
	},
	// The former Photos and Videos pages: the search filters by media type now
	{ path: '/photos', redirect: { name: 'search', query: { type: 'IMAGE' } } },
	{ path: '/videos', redirect: { name: 'search', query: { type: 'VIDEO' } } },
	{ path: '/favorites', name: 'favorites', component: TimelineView, props: { isFavorite: true } },
	{ path: '/archive', name: 'archive', component: TimelineView, props: { visibility: 'archive' } },
	{ path: '/locked', name: 'locked', component: LockedFolderView },
	{ path: '/albums', name: 'albums', component: AlbumsView },
	{ path: '/albums/:id', name: 'album-detail', component: AlbumDetailView, props: true },
	{ path: '/people', name: 'people', component: PeopleView },
	{ path: '/people/:id', name: 'person-detail', component: PersonDetailView, props: true },
	{ path: '/map', name: 'map', component: MapView },
	{ path: '/memories', name: 'memories', component: MemoriesView },
	{ path: '/search', name: 'search', component: SearchView, props: searchProps },
	{ path: '/explore', name: 'explore', component: ExploreView },
	{ path: '/places', name: 'places', component: PlacesView },
	{ path: '/recently-added', name: 'recently-added', component: RecentlyAddedView },
	{
		path: '/explore/:field/:value',
		redirect: to => {
			const field = typeof to.params.field === 'string' ? LEGACY_PLACE_FIELDS[to.params.field] : null
			const value = typeof to.params.value === 'string' ? to.params.value : ''
			return field && value
				? { name: 'search', params: {}, query: { [field]: value } }
				: { name: 'explore', params: {} }
		},
	},
	{ path: '/folders', name: 'folders', component: FoldersView },
	{ path: '/tags', name: 'tags', component: TagsView },
	{ path: '/tags/:id', name: 'tag-detail', component: TagDetailView, props: true },
	{ path: '/partners', name: 'partners', component: PartnersView },
	{ path: '/shared-links', name: 'shared-links', component: SharedLinksView },
	{ path: '/trash', name: 'trash', component: TrashView },
	{ path: '/partners/:id', name: 'partner-detail', component: TimelineView, props: route => ({ userId: route.params.id }) },
]

const YEARS_ROUTE_NAMES = new Set(['years', 'years-months', 'years-month'])

export function createAppRouter(history = createWebHashHistory()) {
	const instance = createRouter({
		history,
		routes,
	})

	instance.beforeEach(to => {
		if (to.name === 'years-months' && !isValidYearParam(to.params.year)) {
			return { name: 'years' }
		}
		if (to.name === 'years-month' && (!isValidYearParam(to.params.year) || !isValidMonthParam(to.params.month))) {
			return { name: 'years' }
		}
		return true
	})

	instance.afterEach(to => {
		if (to.name === 'timeline') {
			writeBrowseMode('timeline')
		} else if (YEARS_ROUTE_NAMES.has(to.name)) {
			writeBrowseMode('years')
		}
	})

	return instance
}

const router = createAppRouter()

export default router
