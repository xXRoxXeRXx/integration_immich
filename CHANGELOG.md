# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.14.1] - 2027-01-02

### Changed

- **Search on phones**: the date, place, album, tag and media type filters close once a value is picked, like the folder and camera already did, so the results can be seen. The people filter and a custom date range stay open and have a **Show results** button, which stays in view on small screens. With the arrow keys, the date and media type can be changed step by step; Enter or Space then closes the filter
- Updated `@nextcloud/l10n` to 4.0.0, which also corrects the French photo count ("2 photos" instead of "2 photo(s)"), and the development tools (#301, #314, #316)

## [1.14.0] - 2026-12-31

### Changed

- **Search**: the search field always searches by content. **Text in the photo**, **File name** and **Description** are now separate fields under **More filters** instead of a search type, so they can be combined with the search text, "Find similar", the other filters and each other. Combining a file name or description with a search text or "Find similar" needs Immich 3.2 or newer; bookmarked searches with a search type keep working (#312)

### Fixed

- **Leave album** works on Immich 4, which no longer accepts `me` in place of the user ID. An API key with limited permissions needs `user.read` for it there
- **Search**: a text filter of just `0` (e.g. as folder) is no longer ignored, and "up to 500" is no longer shown on Immich 4, where all matches can be loaded

## [1.13.2] - 2026-12-28

### Changed

- Updated the bundled frontend libraries, including Vue Router 5.7.7 and the WebDAV client used by the file picker, and the build tools (#309, #310)

## [1.13.1] - 2026-12-24

### Changed

- Updated the bundled frontend libraries, including axios 1.23.0, Vue, Vue Router, Pinia and the Nextcloud packages (#288, #298, #299)

## [1.13.0] - 2026-12-20

### Added

- **Tags** browsing, photo tagging, and tag management in native Nextcloud look & feel with automatic API key capability detection (`tag.*`) and read-only fallback (#267, #268, #269, #270, #271, #272):
  - **Tags overview** (`/#/tags`) in the navigation sidebar between Folders and Archive with a collapsible hierarchical tag tree, search/filter with automatic ancestor expansion, subtle color dots, and create/edit/delete tag management dialogs (#268, #270)
  - **Tag detail view** (`/#/tags/:id`) with full tag hierarchy breadcrumbs, clickable direct sub-tag chips, paginated photo grid across Immich v2–v4, **Open in Search** action, and selection support (#269)
  - **Lightbox tagging** with automatic tag hydration, clickable tag chips with removal in the info panel, and a slide-out hierarchical tag picker with search and inline tag creation (#271)
  - **Batch tagging** via **Edit tags…** in the multi-select overflow menu (Add/Remove modes, searchable collapsible tree, inline tag creation) and direct **Remove from this tag** in `/#/tags/:id` (#272)
- **Years** browsing mode in **All media** with a **Timeline | Years** mode toggle in the header, persisted across sessions (redirecting `/` to `/#/years` when Years mode was last active) while keeping the **All media** navigation entry highlighted on all levels (#277, #279, #283):
  - **Years overview** (`/#/years`) grouping cached monthly buckets by year with photo counts newest first, lazy-loaded cover photos, and the Memories strip (#277, #279, #282)
  - **Months overview** (`/#/years/:year`) showing localized month tiles with photo counts newest first, lazy-loaded cover photos, **All years › &lt;year&gt;** breadcrumb navigation, and redirect to `/#/years` for invalid year URLs (#277, #280, #282)
  - **Month page** (`/#/years/:year/:month`) showing that month's photos in the chosen square grid or masonry layout with full **All years › &lt;year&gt; › &lt;month&gt;** breadcrumb, previous/next month arrows skipping empty months, month-scoped lightbox, selection and bulk actions, and automatic return to the months overview when deleting or archiving the last photos of a month (#277, #281)
  - **Two-way position keeping** when switching modes: Timeline → Years opens the months overview of the year currently at the top of the timeline, and Month page → Timeline scrolls directly to that month using its bucket offset geometry (#277, #284, #285)

### Fixed

- Include `albumUser.*`, `sharedLink.*`, and `user.read` in API key permission validation (`ImmichService::REQUIRED_PERMISSIONS`) and document all required permissions (`stack.*`, `sharedLink.*`, `albumUser.*`, `user.read`) in `README.md`

## [1.12.0] - 2026-12-20

### Added

- Photo stacks support: stack count badges on grid tiles, on-demand lightbox stack thumbnail strip with `Shift+Arrow` member navigation, lightbox stack management menu (**Set as cover**, **Remove from stack**, **Unstack**), multi-select **Create stack** and **Unstack** actions, and API key `stack.*` permission validation (#262)
- Sharing for photos and albums: create, copy, edit, and revoke public Immich share links (with description, expiration presets, password protection, custom URL slug, metadata, download, and upload toggles, resolved against Immich's `externalDomain` when configured) from the lightbox, selection toolbar, and album detail view (#256)
- Internal album sharing with other Immich users (search and invite as Viewer or Editor, change member roles, remove members) plus a **Leave album** action for non-owners and a shared status indicator in the album header (#256)
- Dedicated **Shared links** navigation view to inspect, copy, open, edit, and revoke all active and expired public share links (#256)
- Dedicated **Places** overview (`/#/places`) grouping all recognized cities by country with client-side city/country search, backed by Immich's `GET /search/cities` with automatic fallback to `GET /map/markers` (#251, #253)
- Dedicated **Recently added** view (`/#/recently-added`) showing paginated media ordered by `createdAt` descending with square/masonry toggle, Lightbox, and toolbar selection mode across Immich v2–v4 (#251, #254)

### Changed

- Redesigned **Explore** (`/#/explore`) to match Immich's four-section discovery hub (**People → Places → Memories → Recently added**) using `GET /search/explore` directly, with responsive single-row previews, **View all** links, parallel loading with partial-failure resilience, direct Lightbox previews for Memories and Recently added, and automatic redirect of legacy `/#/explore/:field/:value` links to filtered Search (#251, #252, #255)

### Security

- Changing the Immich server URL in settings without entering a new API key now removes the previously saved API key so it is never sent to the new server
- Uploading a Nextcloud file to Immich now rejects shared files where downloading is disabled (`hide_download` or `permissions.download = false`)
- Server-side batch size limits are now enforced on download (250) and bulk mutation/save/album endpoints (500)
- Input validation hardened in asset update (`isFavorite`/`isArchived` booleans, `description` string up to 5,000 characters) and settings (`server_url`/`api_key` strings)
- Connection validation responses no longer expose raw transport exception messages to the browser
- Immich HTTP error logs no longer record raw upstream response bodies or any error body from authentication/session endpoints

## [1.11.0] - 2026-12-18

### Added

- Unified **Select** toolbar button across Search (when results are loaded) and Folders (when direct files are present), Trash overflow menu, and **Select all / Deselect all** in the selection overflow menu with throttled loading of unloaded time buckets, progress overlay, and cancellation (#245, #247, #249)

### Changed

- **Save to Nextcloud** now transfers one asset per request with a cancellable progress overlay, tab-close warning, immediate deselection of each saved file, per-asset error resilience, and Locked Folder expiry recovery (#245, #246)
- Bulk selection guardrails: ZIP downloads are capped at 250 files with a hint toward **Save to Nextcloud**, favorite toggling runs with bounded concurrency, and bulk mutations (delete, archive/unarchive, Locked Folder move, restore, album add/remove) are chunked into batches of 500 IDs (#245, #248)

### Security

- **Test connection** with a changed server URL asks for the API key of the new server instead of sending the saved key to it; a sign-in on another server never sends the saved API key
- Server URLs with credentials, a query or a fragment are refused, also when only testing the connection
- The single sign-on address from Immich is opened only when it is an http(s) address
- **Save to Nextcloud** and the timeline accept only valid asset, person and album IDs
- Videos are served inline only with a video content type; map thumbnails no longer build HTML from Immich data

## [1.10.0] - 2026-12-18

### Changed

- The search works like Immich's: below the search field, one button per filter (people, date, place, album, tag, media type, more filters) shows its value and opens the filter in a popover. People are picked from their faces. The filters in use show as chips above the results; closing a chip removes just that filter
- The search has search types, as in Immich: the text is looked for by content (as before), in the file names, in the descriptions or as text in the photo. File name, description and text in the photo find all matches, newest first; the last choice is kept in your browser. Text in the photo moved from "More filters" to the search types
- The search field offers your recent searches, as Immich does: the last five, kept in your browser, searched again with a click or the arrow keys, and removable one by one or all at once
- The "Photos" and "Videos" pages are gone from the navigation: the search filters by media type. Old links to them open the search with that filter
- The gaps between the groups of entries in the navigation are half as high
- Ready for Immich v5: favourites, descriptions and moves to the archive or the Locked Folder are sent as PATCH on Immich 3 and later, as Immich v5 no longer takes PUT for them; Immich 2 still gets PUT
- Ready for Immich v5: on Immich 3.2 and later the sign-in options (password, OAuth and its button label) are read in one request from Immich's public configuration instead of the two deprecated ones; older servers are asked as before
- Ready for Immich v5: on Immich 4 and later the search, the place pages, the filter counts and the folder list use Immich's new search requests and page through the results with its cursor, as Immich deprecates the old request fields and page numbers and will drop them; older servers are asked as before. On Immich 4 a content search limited to a folder now also loads more results when you scroll

### Fixed

- Changing a search filter, e.g. to only videos, no longer makes the page flash white: the previous results stay, dimmed, until the new ones and the thumbnails of the first of them are loaded (two seconds at most), and those thumbnails then show at once instead of fading in over empty tiles
- The folder view is titled "Folders" instead of "Immich"

## [1.9.3] - 2026-12-18

### Fixed

- The masonry layout shows the photos and videos newest first from left to right, row by row, as the grid does. It filled columns from top to bottom, so the order jumped across a row. The rows now keep each photo's shape and fill the full width
- The extra sorting of 1.9.2 is undone again: Immich already returns the photos of a month in order

## [1.9.2] - 2026-12-18

### Fixed

- The photos and videos of a month show newest first again. Immich sorts them but does not guarantee that order in its answer, so they could come out mixed up

## [1.9.1] - 2026-12-18

### Added

- Before Immich is set up, the Immich page shows how to connect instead of an error: a link to the settings and, when the administrator's `default_server_url` offers single sign-on, a button that signs in with it and opens the timeline straight away (#243)
- An administrator can allow trusted Immich servers on a private or local address with `occ config:system:set integration_immich httpclient.allowlocal 0 --value="https://photos.example.lan"` (or `true` for the `default_server_url`), and keep Nextcloud's `allow_local_remote_servers` off. Unlike that setting, Nextcloud All-in-One keeps it on a restart

## [1.9.0] - 2026-12-17

### Added

- Trash view: browse the photos and videos in Immich's trash, including archived ones, and restore a selection, a single one from the lightbox, or everything. Thanks to @SchBenedikt (#226)
- Memories view: photos and videos taken on this day in earlier years and, with Immich 3.3 or newer, birthdays of recognized people. They also show as a strip above *All media*. An API key with limited permissions needs `memory.read` in addition. Thanks to @SchBenedikt (#224)

### Changed

- The single sign-on button shows the text set in Immich (e.g. "Login with Authentik"), in the personal settings and for the Locked Folder (#240)
- Navigation in a new order and in three groups: search, browsing the library, and own collections such as favorites, albums and the trash

### Fixed

- Archived photos and videos were missing from albums, and an album with only archived ones looked empty. Albums now show them with an archive badge, as in Immich's own web app, and they can be unarchived there; they stay hidden from the timeline (#242)
- After changing the Immich server, the folder list could show the folders of the previous server for up to five minutes
- West of UTC, e.g. in America, month headers showed the previous month (#241)

### Security / Dependencies

- `@nextcloud/eslint-config` 9.0.1 → 9.1.0
- `@nextcloud/files` 4.1.1 → 4.2.0
- `jsdom` 31.0.1 → 31.2.0
- `sass` 1.108.2 → 1.109.0
- `vite` 8.4.1 → 8.4.2
- `vue-router` 5.6.1 → 5.7.0
- `webpack-cli` 7.3.1 → 7.3.3
- `webpack-dev-server` 6.1.0 → 6.2.1

### Thanks

- Thank you to [@SchBenedikt](https://github.com/xXRoxXeRXx/integration_immich/commits?author=SchBenedikt) for the trash and the memories

## [1.8.0] - 2026-12-11

### Added

- Optional defaults for an instance, set by an administrator with `occ config:app:set integration_immich default_server_url` and `default_auth_method`: people who have saved no connection yet find the server URL filled in and the sign-in preselected in their settings, and can change both. Existing settings keep their values
- Search view: find photos and videos by describing them in your own words (Immich's smart search), ranked by best match, with more results loading on scroll
- Search by people: pick one or more people (most photographed first, as in Immich) to see only photos that show all of them, on their own or together with a description. Unnamed people are listed after the named ones; typing e.g. "unnamed" or "unknown" lists them
- More search filters: date (this year, last year, last 30 days or a custom range, in your own time zone), album, tag, place, folder, text in the photo, camera, and photos or videos; they combine with the description and people and are kept in the address, so a search can be bookmarked
- With filters set, the people picker and the filter lists show first what is in the matching photos, each with the number of those photos; the folder filter is a searchable list of all folders with photos, including those of partners
- *Find similar* in the lightbox: shows the photos most similar to the one being viewed, combinable with people and filters

### Fixed

- Person pages showed only the user's own photos of that person; photos from partners who share their library with them (e.g. a family library) were missing. They are now included, as in Immich's own web app
- Missing translations added: a few texts (grid view, photo selection, upload progress, API key permissions, timeouts) in German, Spanish, French and Dutch, and the search view in Portuguese

### Removed

- Support for Nextcloud 27–32, which are end of life: the app now needs Nextcloud 33 to 36. The separate file action for Nextcloud 32 and older is gone
- An API key saved before 1.0.2 and never saved since is no longer read as plaintext: such a key counts as not set and has to be entered once more in the personal settings. The same applies when a key can no longer be decrypted, e.g. after the instance's secret changed

### Security / Dependencies

- `@babel/core` 8.1.0 → 8.1.5
- `@nextcloud/vue` 9.14.1 → 9.15.0
- `@vitejs/plugin-vue` 6.0.10 → 6.1.1
- `@vue/test-utils` 2.5.1 → 2.6.0
- `cross-spawn` 7.0.6 → 7.1.2
- `dompurify` 3.4.17 → 3.5.1
- `fast-xml-parser` 5.11.2 → 5.12.1
- `http-proxy-middleware` 4.2.0 → 4.2.2
- `jsdom` 30.1.3 → 31.0.1
- `phpunit/phpunit` 10.5.63 → 10.5.67
- `sass` 1.107.1 → 1.108.2
- `sass-loader` 17.1.0 → 17.1.1
- `terser` 5.51.2 → 5.51.4
- `vite` 8.3.5 → 8.4.1
- `vitest` 5.0.5 → 5.1.2
- `vue` 3.5.44 → 3.5.47
- `vue-router` 5.4.0 → 5.6.1
- `webpack` 5.112.2 → 5.113.0
- `webpack-cli` 7.2.3 → 7.3.1
- `@nextcloud/files-v3` removed

### Thanks

- Thank you to [@mumpiz](https://github.com/xXRoxXeRXx/integration_immich/commits?author=mumpiz) for the search view, its filters and the fix for partner photos on person pages
- Thank you to [@binGhzal](https://github.com/xXRoxXeRXx/integration_immich/commits?author=binGhzal) for the instance defaults

## [1.7.0] - 2026-11-07

### Added

- Archive view with the photos and videos hidden from the timeline; a selection can be archived or unarchived
- Move a selection into Immich's Locked Folder, and upload into it from Nextcloud Files (*Add to Immich Locked Folder*); putting files in needs no PIN
- Locked Folder view: sign in to Immich once (password or single sign-on), then the PIN opens the folder; its photos and videos can be viewed, downloaded, saved to Nextcloud, deleted or moved out. The session stays in the Nextcloud session only and is signed out of Immich with *Sign out of Immich* or the Nextcloud sign-out. When Immich locks the folder again (the PIN's time is up), the view hides its photos and videos and asks for the PIN; an interrupted save into Nextcloud keeps what it saved
- Polish (`pl`) translation
- Sign-in with the Immich account (password or single sign-on) as an alternative to the API key: Nextcloud keeps the session, encrypted, never the password, and the Locked Folder then asks only for the PIN, in a session of its own for each browser made from the account's

### Security / Dependencies

- `@babel/core` 8.0.7 → 8.1.0
- `@nextcloud/dialogs` 7.5.0 → 8.0.0
- `@nextcloud/files` 4.1.0 → 4.1.1
- `@nextcloud/vue` 9.13.1 → 9.14.1
- `fast-uri` 3.1.7 → 3.1.9
- `fast-xml-parser` 5.10.1 → 5.11.2
- `follow-redirects` 1.16.1 → 1.16.2
- `qs` 6.15.3 → 6.17.1
- `sass` 1.105.2 → 1.107.1
- `sass-loader` 17.0.1 → 17.1.0
- `webpack` 5.112.0 → 5.112.2
- `webpack-dev-server` 6.0.0 → 6.1.0

### Thanks

- Thank you to [@sarumaj](https://github.com/xXRoxXeRXx/integration_immich/commits?author=sarumaj) for the Archive, Locked Folder and Immich-account sign-in features

## [1.6.0] - 2026-10-24

### Added

- Partners view for browsing libraries shared by Immich partners (requires the `partner.read` API-key permission)
- Asset selection in the partner timeline

### Improved

- Unified virtual scrolling and bucket request handling across timeline, album and person views

### Fixed

- Partner-asset selection no longer depends on resolving the current Immich user; mutation actions remain limited to editable assets

## [1.5.2] - 2026-10-23

### Fixed

- Make upload-controller user-folder test mocks compatible with Nextcloud 35 and earlier supported versions

### Security / Dependencies

- `@babel/core` 8.0.5 → 8.0.7
- `@nextcloud/files` 4.0.0 → 4.1.0
- `@nextcloud/router` 3.1.0 → 3.2.0
- `@nextcloud/vue` 9.11.0 → 9.13.1
- `@nextcloud/webpack-vue-config` 7.0.4 → 7.1.0
- `axios` 1.18.1 → 1.20.0
- `brace-expansion` 5.0.9 → 5.0.12 / 2.1.4 → 2.1.7
- `compression` 1.8.1 → 1.8.2
- `dompurify` 3.4.14 → 3.4.17
- `follow-redirects` 1.16.0 → 1.16.1
- `launch-editor` 2.14.1 → 2.14.2
- `pinia` 4.0.3 → 4.1.0
- `postcss` 8.5.25 → 8.5.31
- `postcss-selector-parser` 7.1.4 → 7.1.6
- `proxy-addr` 2.0.7 → 2.0.8
- `sass` 1.104.1 → 1.105.2
- `shell-quote` 1.9.0 → 1.12.0
- `source-map-js` 1.2.1 → 1.2.2
- `vue` 3.5.42 → 3.5.44
- `vue-material-design-icons` 5.3.1 → 5.4.0
- `vue-router` 5.3.1 → 5.4.0
- `webpack` 5.110.3 → 5.112.0
- `webpack-dev-middleware` 8.1.1 → 8.3.0

---

## [1.5.1] - 2026-09-17

### Fixed

- Add support for Nextcloud 35

### Security / Dependencies

- `vue-router` 5.3.0 → 5.3.1
- `@babel/core` 8.0.1 → 8.0.5
- `css-loader` 7.1.1 → 7.1.5
- `sass` 1.103.1 → 1.104.1
- `sass-loader` 17.0.0 → 17.0.1
- `webpack` 5.110.2 → 5.110.3

---

## [1.5.0] - 2026-09-03

### Added

- Bulk asset selection toggles — "Select all photos in this month" action added to the Timeline, Album, Person and Place views, in addition to the existing single-photo selection

### Fixed

- Mobile selection toolbar layout no longer overlaps content on small screens

### Security / Dependencies

- `@nextcloud/dialogs` 7.4.1 → 7.5.0
- `@nextcloud/vue` 9.9.0 → 9.11.0
- `@nextcloud/webpack-vue-config` 7.0.0 → 7.0.4
- `pinia` 4.0.2 → 4.0.3
- `vue` 3.5.40 → 3.5.42
- `vue-router` 5.2.0 → 5.3.0
- `sass` 1.102.0 → 1.103.1
- `webpack` 5.109.2 → 5.110.2
- `webpack-cli` 7.1.0 → 7.2.3
- `browserslist` 4.28.4 → 4.28.8
- `fast-uri` 3.1.5 → 3.1.7

---

## [1.4.0] - 2026-08-05

### Added

- **Folders view** — browse your Immich library by original file-system folder structure ([#75](https://github.com/xXRoxXeRXx/integration_immich/issues/75))
  - Automatically skips to the real content root (e.g. `/upload/library/<user>`) instead of starting at `/`
  - Breadcrumb navigation, subfolder grid, photo grid with grid/masonry layout toggle and lightbox support
  - Keyboard-accessible subfolder tiles (`role="button"`, Enter/Space navigation)
  - `folder.read` permission added to the required API-key permissions list
  - Translations: de, fr, es-ES, nl, pt

---

## [1.3.2] - 2026-08-05

### Security / Dependencies

- `fast-uri` 3.1.3 → 3.1.5 (GHSA-v2hh-gcrm-f6hx, GHSA-7p8r-x3mc-p8w7)
- `brace-expansion` 2.1.1 → 2.1.4 / 5.0.7 → 5.0.9 (CVE-2026-13149 / GHSA-mh99-v99m-4gvg)
- `postcss` 8.5.16 → 8.5.25
- `dompurify` 3.4.11 → 3.4.13
- `fast-xml-parser` 5.9.3 → 5.10.1
- `pinia` 3.0.4 → 4.0.2
- `vue` 3.5.39 → 3.5.40
- `vue-router` 5.1.0 → 5.2.0
- `@nextcloud/vue` 9.8.2 → 9.9.0
- `@nextcloud/dialogs` 7.4.0 → 7.4.1
- `@nextcloud/eslint-config` 9.0.0 → 9.0.1
- `sass` 1.101.0 → 1.102.0
- `webpack` 5.108.4 → 5.109.2
- `webpack-dev-server` 5.2.6 → 6.0.0
- `actions/setup-node` v6 → v7

---

## [1.3.1] - 2026-07-06

### Fixed

- AlbumDetailView: 'Add photos' button now correctly hidden for album viewers (was visible regardless of role)
- AlbumsView: suppress 'Shared (Owner)' badge on own albums when using Immich v3 (owner now appears in `albumUsers` with `role: 'owner'`)
- AlbumDetailView: `existingAssetIds` falls back to already-loaded bucket assets on Immich v3 (where `album.assets` was removed), so the photo picker can still grey-out duplicates
- `ImmichService::getAlbums()`: send both v2 (`shared`) and v3 (`isOwned`/`isShared`) filter params so owned and shared albums are fetched correctly on both Immich versions
- `ImmichService::searchByLocation()`: explicitly set `visibility: 'timeline'` to exclude archived/locked assets on Immich v3 (v3 changed the default from `'timeline'` to `'all'`)
- `ImmichService::uploadAsset()`: add `http_errors: false` + explicit HTTP status check with response body logging; transport errors are now caught and logged with full context

### Security / Dependencies

- `webpack` 5.107.2 → 5.108.1
- `webpack-cli` 7.0.3 → 7.1.0
- `@nextcloud/eslint-config` 8.4.2 → 9.0.0

---

## [1.3.0] - 2026-06-24

### Added

- AlbumsView: role badge for shared albums — albums shared with you show a "Shared (Editor)" or "Shared (Viewer)" badge next to the photo count
- AlbumDetailView: role-based buttons — Rename and Add photos buttons are hidden for viewers; Delete album button is hidden for non-owners
- App: "Remove from album" action hidden for viewers; "Add to album" action hidden inside album detail view for viewers
- Translations (de, fr, nl, es-ES, pt): added "Shared with me", "Shared ({role})", "Editor", "Viewer" and plural forms for photo-count strings

### Fixed

- Albums shared with the current user (editor / viewer role) were not shown — only owned albums were displayed (fixes #20)
- `ImmichService::getAlbums()` now fetches owned and shared albums in two separate API calls and merges/deduplicates by ID

---

## [1.2.0] - 2026-06-24

### Added

- TimelineView: masonry grid layout toggle — photos are displayed in a balanced column-based mosaic, preserving aspect ratios
- TimelineView, AlbumDetailView, PersonDetailView, PlaceDetailView: layout toggle button with `aria-label` and `:focus-visible` outline for full keyboard/screen-reader accessibility
- AlbumDetailView: timeline bucket lazy-loading — album photos are now fetched in time-based batches (same virtual-scroll pattern as the main timeline)
- AlbumDetailView: desktop "Add photos" button now shown as long as the album has photos (uses total count from buckets, not the eagerly loaded `assets` array)
- PlaceDetailView: place/location asset search results view

### Fixed

- Store: race condition in `fetchAlbumBuckets` / `fetchAlbumBucketAssets` — stale responses from a previous album can no longer overwrite the cache of the currently viewed album
- AlbumDetailView: scroll state (`scrollTop`, `pendingQueue`, `activeRequests`) is now fully reset when navigating to a different album, preventing wrong virtual-scroll window indices
- TimelineView, AlbumDetailView, PersonDetailView: `estimateBucketHeightMasonry` — replaced O(n²) `indexOf(Math.min(...spread))` with a simple O(n) `for`-loop for minimum-column lookup

### Security / Dependencies

- `vue` 3.5.37 → 3.5.38
- `sass` 1.100.0 → 1.101.0
- `form-data` 4.0.5 → 4.0.6 (fixes field-name/filename injection via CR/LF)
- `launch-editor` 2.13.2 → 2.14.1
- `dompurify` 3.4.9 → 3.4.11 (fixes leaky config for hooks via `setConfig`)
- `ts-loader` 9.6.0 → 9.6.2
- `@babel/core` 7.29.7 → 8.0.1 (major — removed unused `useBuiltIns`, no breaking impact on this project)
- `actions/checkout` GitHub Action v6 → v7

### Tests

- `AssetsController`: added 7 PHPUnit tests covering all code paths of the new `searchLocation()` endpoint (field validation, value validation, allowed-field whitelist, service exception propagation)

---

## [1.1.6] - 2026-06-18

### Fixed

- App: removed undefined `mobileMenuOpen` ref in route-change watcher — prevented `ReferenceError` on navigation
- App: restored responsive CSS for `selection-actions-desktop` — secondary action buttons now hidden on mobile (≤ 680 px) so the overflow menu is correctly prioritised
- PhotoGrid: fixed selection double-toggle on checkbox click — `handleClick` now ignores clicks originating from the checkbox element to prevent simultaneous firing of both handlers
- PhotoGrid: replaced `box-shadow: inset` selection border with `::after` pseudo-element for reliable rendering across all browsers and virtual-scroll contexts
- Store: `toggleAssetSelection` now mutates the `Set` in-place (`add`/`delete`) instead of replacing it — ensures Vue 3 reactive tracking fires correctly for all consumers including virtualised grids
- LightboxView: replaced `NcIconSvgWrapper` with inline SVGs in all toolbar buttons and nav arrows — fixes icon colour (`fill: #fff`) and centering (`NcIconSvgWrapper` imposed 44 px min-size overriding button layout)
- LightboxView: toolbar buttons, nav arrows and panel close button now have `background: transparent` — removes unintended hover/focus box drawn by Nextcloud button styles
- DetailViews (Album, Explore, People): removed redundant `<h2>` title duplicating the breadcrumb label; photo count is now placed directly below the breadcrumb with consistent spacing
- PersonDetailView: face avatar repositioned to the right end of the breadcrumb row

## [1.1.5] - 2026-06-11

### Security

- `axios` 1.15.2 → 1.17.0 via `overrides` — fixes GHSA-pjwm-pj3p-43mv, GHSA-898c-q2cr-xwhg, GHSA-654m-c8p4-x5fp and others
- `shell-quote` 1.8.3 → 1.8.4 via `overrides` — fixes GHSA-w7jw-789q-3m8p (critical: newline injection)
- `ws` updated — fixes GHSA-58qx-3vcg-4xpx (uninitialized memory disclosure)

### Dependencies

- `@nextcloud/vue` 9.7.0 → 9.8.1
- `vue` 3.5.33 → 3.5.35
- `vue-router` 5.0.7 → 5.1.0
- `@babel/core` 7.22.9 → 7.29.7 (dev)
- `node-polyfill-webpack-plugin` 4.0.0 → 4.1.0 (dev)
- `sass` 1.64.2 → 1.100.0 (dev)
- `sass-loader` 16.0.2 → 17.0.0 (dev)
- `ts-loader` 9.4.4 → 9.6.0 (dev)
- `webpack` 5.88.2 → 5.107.2 (dev)
- `webpack-cli` 6.0.1 → 7.0.3 (dev)

### Build

- `webpack.config.js`: add `fullySpecified: false` rule for `.mjs`/`.js` to resolve Node polyfills (`buffer`, `process`) in ESM context introduced by `webpack 5.107` + `axios 1.17`

## [1.1.4] - 2026-05-25

### Fixed

- Timeline & People view: normalize `timeBucket` to ISO-8601 (`YYYY-MM-DDTHH:MM:SS.000Z`) for Immich v2 API compatibility — fixes empty All Media and Faces views (#53, closes #46)

### Dependencies

- `@nextcloud/dialogs` 7.3.0 → 7.4.0
- `vue-router` 5.0.6 → 5.0.7
- `webpack-dev-server` 5.2.3 → 5.2.4 (dev)
- `qs` 6.15.1 → 6.15.2
- `express` 4.22.1 → 4.22.2

## [1.1.3] - 2026-05-11

### Fixed

- Lightbox: panel close button was hidden behind toolbar due to incorrect z-index — reverted z-index hack, panels now naturally overlay the toolbar while the close button (✕) handles dismissal

## [1.1.2] - 2026-05-11

### Added

- **Permission warnings** — Admin settings now detect and display missing API-key permissions with a remediation hint
- **Timeout error feedback** — Timeline/bucket fetches now show a user-friendly message instead of a raw Axios error on timeout

### Fixed

- Lightbox: info/album panel overlapped the toolbar, making all buttons (Close, Download, Info, …) inaccessible (#49)
- Lightbox: added close button (✕) to info panel and album panel so they can be dismissed without pressing Escape
- HTTP: added 60 s timeout to all Guzzle requests to prevent PHP workers from hanging on slow/unresponsive Immich instances
- HTTP: 403 responses from Immich now return `[]` with a warning log instead of throwing HTTP 500

### Changed

- Debug logging: bucket fetches now log asset count per bucket (enable with `occ log:manage --level debug`)

### Dependencies

- `@nextcloud/axios` 2.5.2 → 2.6.0
- `@nextcloud/vue` 9.6.0 → 9.7.0
- `vue` 3.5.32 → 3.5.33
- `vue-router` 5.0.4 → 5.0.6
- `eslint-webpack-plugin` 5.0.3 → 6.0.0 (dev)
- `fast-xml-builder` 1.1.5 → 1.2.0
- `fast-uri` 3.1.0 → 3.1.2 (dev)

## [1.1.1] - 2026-04-27

### Fixed

- Restored corrupted app icon `<img>` tag in README header

### Security

- `postcss` 8.5.8 → 8.5.12
- `axios` 1.13.5 → 1.15.2
- `dompurify` 3.3.3 → 3.4.1
- `follow-redirects` 1.15.11 → 1.16.0
- `fast-xml-parser` (transitive via `webdav`) updated to patched version

### CI

- Added PHP 8.4 to test matrix; excluded unsupported PHP 8.4 + NC stable30 combination (refs #39)

## [1.1.0] - 2026-04-07

### Added

- **Delete assets** — Delete files from Immich via lightbox or selection toolbar (moved to trash if enabled in Immich) (#18)
- `asset.delete` API permission required for delete functionality

### Changed

- Optimized selection toolbar on desktop: Download button + overflow menu (moved Album/Favorites/Delete to kebab menu to reduce clutter)

### Dependencies

- `vue` 3.5.31 → 3.5.32
- `lodash` 4.17.23 → 4.18.1 (dev dependency, security update)
- `brace-expansion` 1.1.12 → 1.1.13 (dev dependency)
- `eslint-webpack-plugin` 5.0.3 → 6.0.0 (dev dependency)
- `yaml` 2.8.2 → 2.8.3

## [1.0.9] - 2026-03-27

### Fixed

- Map view: OpenStreetMap tiles were blocked because Nextcloud sets `Referrer-Policy: no-referrer` page-wide, stripping the `Referer` header OSM requires — added `referrerPolicy: no-referrer-when-downgrade` directly on the tile layer so the browser sends the origin as referer for tile requests (fixes #26)

### Dependencies

- `vue` 3.5.30 → 3.5.31
- `vue-router` 5.0.3 → 5.0.4
- `@nextcloud/vue` 9.5.0 → 9.6.0
- `flatted` 3.3.3 → 3.4.2 (security: prototype pollution fix)
- `picomatch` 4.0.3 → 4.0.4 (security: ReDoS fix)
- `yaml` 2.8.2 → 2.8.3 (security: stack overflow fix)

## [1.0.8] - 2026-03-13

### Fixed

- Map view: OpenStreetMap tile images were blocked by Nextcloud's Content Security Policy — added a `CspListener` that extends `img-src` to allow `https://*.tile.openstreetmap.org` (fixes #18)
- Photo hover date tooltip was displayed in German (`de-DE`) regardless of user language — now uses browser locale

## [1.0.7] - 2026-03-10

### Added

- French (`fr`), Spanish (`es-ES`), Dutch (`nl`) and Portuguese (`pt`) translations via [l10n.dev](https://l10n.dev) (closes #19)
- `build-l10n.mjs` — automatically generates `l10n/*.js` from `l10n/*.json` at build time; adding a new language only requires a single JSON file

## [1.0.6] - 2026-03-10

### Fixed

- When the Immich server URL points to a private/local IP and Nextcloud's SSRF protection blocks the request, the settings page now shows the exact cause and the `occ` command to resolve it, instead of a generic "Connection failed" message (refs #12)
- Connection test errors now show the actual error detail from the server instead of a generic message

## [1.0.5] - 2026-03-10

### Fixed

- All hardcoded German UI strings in `LightboxView.vue` and `TimelineView.vue` replaced with `t()` i18n calls — tooltips and labels now follow the Nextcloud user language setting instead of always displaying in German (fixes #15)
- Date formatting in lightbox now uses browser locale instead of hardcoded `de-DE`
- Added missing German (`de`) translations for all newly i18n-wrapped strings

## [1.0.4] - 2026-03-09

### Fixed

- Missing `use OCP\AppFramework\Http\Attribute\NoAdminRequired;` import in `ConfigController` — the attribute was present but PHP silently ignored it without the import, causing Nextcloud to treat both config endpoints as admin-only and returning `403 Forbidden` for regular users
- Added `#[NoAdminRequired]` to `getConfig()` so regular users can also read their own saved settings

### Documentation

- Added required Immich API key permissions table to README

### Dependencies

- `vue` 3.5.29 → 3.5.30 (bug fixes: reactivity, SSR, custom elements)

## [1.0.3] - 2026-03-05

### Fixed

- File upload to Immich now streams the file content instead of loading it fully into PHP memory — prevents OOM crashes for large files
- `userId` null-guard added in upload and save-to-Nextcloud flows to return `401` instead of crashing
- `setConfig()` now correctly ignores `validate=false` strings (PHP truthy-check bug)
- `#[NoAdminRequired]` added to `setConfig()` so regular users can save their own settings

### Refactored

- UUID validation regex extracted to `ImmichService::UUID_PATTERN` — eliminates 18 duplicated inline patterns across all controllers
- `getUniqueFileName()` loop replaced with bounded `for`-loop and `uniqid()` fallback to prevent infinite loops
- `getPersonAssets()` capped at 24 monthly buckets (~2 years) to prevent unbounded sequential HTTP requests
- `uploadAsset()` response null-guard: invalid JSON from Immich no longer returns `null` to the frontend
- API key decrypt failures now logged as `warning` with hint to re-save the key

### Security

- `dompurify` updated to 3.3.2 — fixes XSS bypass and prototype pollution
- `immutable` updated to 5.1.5 — fixes prototype pollution in `mergeDeep`/`toJS`
- `minimatch` updated to 3.1.5 — fixes ReDoS vulnerability

### Dependencies

- `pinia` 2 → 3
- `vue` → 3.5.29, `vue-router` 4 → 5
- `eslint-webpack-plugin` 4 → 5
- `actions/checkout` v4 → v6, `actions/setup-node` v4 → v6
- `terser-webpack-plugin` → 5.3.17, `fast-xml-parser` → 4.5.4

## [1.0.2] - 2026-03-04

### Fixed

- **NC26–32 compatibility**: "Add to Immich" file action was not visible on Nextcloud 26–32
  due to a registry scoping change in `@nextcloud/files` v4 (only compatible with NC33+).
  A separate webpack bundle using `@nextcloud/files` v3 is now built and loaded automatically
  for Nextcloud versions below 33. Minimum supported version is now NC27.

### Security

- **API key encryption**: The Immich API key is now encrypted at rest using Nextcloud's
  `OCP\Security\ICrypto` before being written to `oc_preferences`. On read, the value is
  transparently decrypted; a plaintext fallback handles keys stored by older versions.
- **Input validation**: All controllers now validate and sanitize incoming parameters
  (album IDs, asset IDs, paths, URLs) and return proper HTTP error codes (`400`, `500`)
  instead of leaking raw error messages to the client.
- **Error handling**: `ImmichService` catches exceptions internally and surfaces structured
  error responses, preventing stack traces from reaching the frontend.

### Changed

- **Bootstrap**: Migrated from `boot()` + `addListener()` to `register()` +
  `registerEventListener()` for proper lazy-loading of the file-action event listener
  (recommended pattern since NC26).

## [1.0.1] - 2026-03-02

### Fixed

- Release ZIP now sets correct Unix permissions (755 for directories, 644 for files)
  so that `lib/` is traversable after unzip on Linux without a manual `chmod`
- Fixed autoloader not being executed due to a UTF-8 BOM in `composer/autoload.php`
  that caused a PHP fatal error (`strict_types` must be the first statement)
- Timeline: fast scrollbar jumps no longer leave the view blank — in-flight HTTP
  requests for buckets that are no longer visible are now cancelled via `AbortController`
  and stale entries are purged from the load queue immediately

## [1.0.0] - 2026-02-27

### Added

- Timeline view with lazy-loaded photos and videos grouped by date
- Albums view — browse, create, rename and delete Immich albums
- People view — explore your library by recognized person (face recognition)
- Map view — interactive map of all geotagged photos with cluster markers
- Explore view — browse by city, country, state, object or tag
- Lightbox — full-screen viewer with keyboard navigation, pinch-to-zoom and EXIF metadata panel
- Favorites — mark and unmark assets as favorites from any view
- Save to Nextcloud — save Immich originals directly to your Nextcloud Files via folder picker
- Upload to Immich — send photos and videos from Nextcloud Files to Immich via file action menu
- Multi-select mode — select multiple assets for batch save, download, favorite and album operations
- Album management in Lightbox — add current photo to existing or new album
- German (de) translation
- Personal settings — configure Immich server URL and API key per user
- Admin settings — set instance-wide defaults for server URL and API key
