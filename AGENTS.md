# AGENTS.md – integration_immich

Guidance for AI assistants and contributors working on this repository.
Keep this file short and fundamental. Update it only when the project
structure, tooling, or conventions change.

## Project

**Immich Integration for Nextcloud** (app id `integration_immich`) — embeds
the Immich photo library (timeline, search, albums, people, map, explore,
lightbox, archive, Locked Folder, trash) as a native Nextcloud page.

- License: AGPL-3.0-or-later. Every PHP file starts with the SPDX header and
  `declare(strict_types=1);`.
- PHP `>=8.2`, Nextcloud `min-version="33"`, `max-version="36"`
  (see `appinfo/info.xml`). Bump the version in `package.json` and
  `appinfo/info.xml` together for a release.
- The installed app directory on a server is a release build (no `src/`,
  `tests/`, or `.git/`). Edit the Git source here, build a release, and
  deploy that — never hand-edit the deployed build.

## Layout

```
appinfo/        info.xml (manifest), routes.php (all /api/v1/... routes)
lib/
  AppInfo/      Application.php bootstrap (listeners)
  Controller/   Account, Albums, Assets, Config, Folders, Locked,
                Page, People, Upload controllers
  Service/      ImmichService.php (core Immich HTTP wrapper),
                LockedSession.php, SearchFolderStore.php, ImmichHttpException.php
  Listener/     CspListener, LoadAdditionalScriptsListener, LogoutListener
  Settings/     PersonalSection, PersonalSettings
src/
  main.js, adminSettings.js, fileAction.js   webpack entries
  components/   Vue 3 views (<script setup>, Composition API)
  services/     api.js (@nextcloud/axios client), logger.js, storage.js,
                BucketRequestScheduler.js, searchDates.js, searchPeople.js,
                timeBuckets.js, uploadProgress.js, virtualScrollGeometry.js, lockedExpiry.js
  composables/  useVirtualScroll.js
  store/        immich.js (Pinia store)
  router/       index.js (Vue Router 5)
tests/
  unit/         PHPUnit service/controller tests
  frontend/     Vitest JS tests
l10n/           *.json are source; *.js are GENERATED — never edit by hand
webpack.config.js  extends @nextcloud/webpack-vue-config, publicPath 'auto'
```

## Build & test

```bash
npm install                      # peer deps are handled by .npmrc (legacy-peer-deps)
npm run build                    # production build (runs build-l10n.mjs first)
npm run dev                      # unminified dev build
npm run test:unit                # Vitest frontend tests
composer install                 # PHP dev deps (phpunit ^10.5)
```

- `npm run build`/`dev` run `node build-l10n.mjs` before Webpack. The
  compiled `js/` output is gitignored and built by CI/release — do not
  commit it. Source maps are stripped from release tarballs.
- PHPUnit (`tests/phpunit.xml`) expects a Nextcloud server checkout two
  levels above the app (`../../../tests/bootstrap.php`), i.e. in CI layout
  `server/apps/integration_immich`. Locally run at least `php -l` on every
  changed PHP file and say honestly what you could not run.
- CI: `.github/workflows/phpunit.yml` (PHP 8.2–8.5 × SQLite/MySQL/PostgreSQL
  × NC stable33–35/master) and `release.yml` (build, sign, App Store upload).

## Conventions

- PHP namespace root `OCA\IntegrationImmich`. New routes go in
  `appinfo/routes.php` as `controllerName#methodName`; controllers extend
  `\OCP\AppFramework\Controller` and are DI-wired. API routes live under
  `/api/v1/...`.
- Validate user input at the controller boundary (UUIDs via
  `ImmichService::UUID_PATTERN`, whitelists for fields/enums). The service
  must not pass through unknown fields either — fail closed.
- Frontend: Vue 3 `<script setup>` only. All HTTP goes through
  `src/services/api.js`. Wrap user-visible strings with
  `t('integration_immich', '...')` (`@nextcloud/l10n`); after adding strings
  run `npm run l10n` and commit the generated `l10n/*.js` too. Prefer
  `@nextcloud/vue` components over raw HTML.
  Clean up listeners/timers in `onBeforeUnmount`.
- Credentials: API keys and account tokens are stored encrypted via
  `ICrypto`; never log or output credential values, passwords, or tokens.
  `authHeaders()` sends the account session token when present, else the
  API key. `withSession()`/`withServerUrl()` clone the service: a clone for
  another server must never send the credentials of the configured one, so do
  not cache decrypted credentials in the service.
- Performance: `ImmichService` is called in loops (person buckets, search
  facets, folder collection), so keep the number of Immich requests low.
  Cache keys for server-scoped data must include a hash of the server URL.
  Explicit Immich requests already use a 60s timeout; the Nextcloud HTTP
  client's own default is 30s (`IClient::DEFAULT_REQUEST_TIMEOUT`) — do not
  silently lower timeouts for uploads/downloads.
- Compatibility: the service supports Immich v2 and v3. Send only fields
  each version tolerates, and comment version quirks where they matter
  (e.g. `visibility`, `timeBucket` ISO format, `filter` search shape).

## Working rules for agents

- Prefer small, safe, focused changes over large refactors. Do not claim a
  fix or speedup you did not verify with a test, lint, or build you ran.
- Run the smallest check that covers the change (`php -l`, `npm run
  test:unit`, `npm run build`) and report exactly what passed and what you
  could not check (e.g. full PHPUnit needs a server checkout).
- Never print secrets in code, commits, PR text, logs, or chat. Redact
  credential values from any output you quote.
- Contribute one topic per branch and pull request, based on `master`, so that
  each can be reviewed and merged on its own.
- Add user-visible changes to `CHANGELOG.md` under "Unreleased".
