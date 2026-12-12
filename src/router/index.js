/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { createRouter, createWebHashHistory } from 'vue-router'
import TimelineView from '../components/TimelineView.vue'
import AlbumsView from '../components/AlbumsView.vue'
import AlbumDetailView from '../components/AlbumDetailView.vue'
import PeopleView from '../components/PeopleView.vue'
import PersonDetailView from '../components/PersonDetailView.vue'
import MapView from '../components/MapView.vue'
import ExploreView from '../components/ExploreView.vue'
import SearchView from '../components/SearchView.vue'
import PlaceDetailView from '../components/PlaceDetailView.vue'
import FoldersView from '../components/FoldersView.vue'
import PartnersView from '../components/PartnersView.vue'
import LockedFolderView from '../components/LockedFolderView.vue'
import MemoriesView from '../components/MemoriesView.vue'
import TrashView from '../components/TrashView.vue'
import StacksView from '../components/StacksView.vue'
import DuplicatesView from '../components/DuplicatesView.vue'
import LibrariesView from '../components/LibrariesView.vue'
import JobsView from '../components/JobsView.vue'

const routes = [
	{ path: '/', name: 'timeline', component: TimelineView },
	{ path: '/photos', name: 'photos', component: TimelineView, props: { assetType: 'IMAGE' } },
	{ path: '/videos', name: 'videos', component: TimelineView, props: { assetType: 'VIDEO' } },
	{ path: '/favorites', name: 'favorites', component: TimelineView, props: { isFavorite: true } },
	{ path: '/archive', name: 'archive', component: TimelineView, props: { visibility: 'archive' } },
	{ path: '/locked', name: 'locked', component: LockedFolderView },
	{ path: '/albums', name: 'albums', component: AlbumsView },
	{ path: '/albums/:id', name: 'album-detail', component: AlbumDetailView, props: true },
	{ path: '/people', name: 'people', component: PeopleView },
	{ path: '/people/:id', name: 'person-detail', component: PersonDetailView, props: true },
	{ path: '/map', name: 'map', component: MapView },
	{ path: '/search', name: 'search', component: SearchView, props: route => ({
		query: typeof route.query.q === 'string' ? route.query.q : '',
		people: typeof route.query.p === 'string' ? route.query.p.split(',').filter(Boolean) : [],
		// Further filters: date (this-year, last-year, last-30-days, custom), from, to (YYYY-MM-DD, custom range),
		// album, folder, ocr, make, model, type; similar = "find similar" asset id
		filters: Object.fromEntries(['date', 'from', 'to', 'album', 'tag', 'country', 'state', 'city', 'folder', 'ocr', 'make', 'model', 'type', 'similar']
			.filter(key => typeof route.query[key] === 'string' && route.query[key] !== '')
			.map(key => [key, route.query[key]])),
	}) },
	{ path: '/explore', name: 'explore', component: ExploreView },
	{ path: '/explore/:field/:value', name: 'place-detail', component: PlaceDetailView, props: true },
	{ path: '/folders', name: 'folders', component: FoldersView },
	{ path: '/partners', name: 'partners', component: PartnersView },
	{ path: '/memories', name: 'memories', component: MemoriesView },
	{ path: '/trash', name: 'trash', component: TrashView },
	{ path: '/stacks', name: 'stacks', component: StacksView },
	{ path: '/duplicates', name: 'duplicates', component: DuplicatesView },
	{ path: '/libraries', name: 'libraries', component: LibrariesView },
	{ path: '/jobs', name: 'jobs', component: JobsView },
	{ path: '/partners/:id', name: 'partner-detail', component: TimelineView, props: route => ({ userId: route.params.id }) },
]

const router = createRouter({
	history: createWebHashHistory(),
	routes,
})

export default router
