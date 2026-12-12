<?php

/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */


declare(strict_types=1);

namespace OCA\IntegrationImmich\Service;

use OCA\IntegrationImmich\AppInfo\Application;
use OCP\Http\Client\IClientService;
use OCP\ICacheFactory;
use OCP\IConfig;
use OCP\IUserSession;
use OCP\Security\ICrypto;
use Psr\Log\LoggerInterface;

class ImmichService {
    private const CONFIG_SERVER_URL = 'server_url';
    private const CONFIG_API_KEY = 'api_key';
    /** The account's sign-in: {server, email, token (encrypted)}, used instead of the API key. */
    private const CONFIG_ACCOUNT = 'account_session';
    private const CONFIG_INCLUDE_PARTNERS = 'include_partner_assets';
    /** App values an administrator sets with occ: suggested to people who have saved no connection yet. */
    private const CONFIG_DEFAULT_SERVER_URL = 'default_server_url';
    private const CONFIG_DEFAULT_AUTH_METHOD = 'default_auth_method';

    /** Regex for a canonical UUID v4 string. */
    public const UUID_PATTERN = '/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i';

    /** Where an asset is shown: the timeline, the archive, or the Locked Folder (PIN). */
    public const VISIBILITIES = ['timeline', 'archive', 'locked'];

    /** Max monthly buckets fetched in a single bulk person-assets request (~2 years). */
    private const MAX_PERSON_BUCKETS = 24;

    /** Results per page for the free-text (smart) search. */
    public const SMART_SEARCH_PAGE_SIZE = 100;

    /** Max people that can be combined in one search. */
    public const SMART_SEARCH_MAX_PEOPLE = 10;

    /** Shown in Immich's list of the person's devices for the Locked Folder's session. */
    private const SESSION_DEVICE = ['devicemodel' => 'Nextcloud', 'devicetype' => 'integration_immich', 'User-Agent' => 'Nextcloud integration_immich'];

    /** An Immich session token used instead of the API key (the Locked Folder), or null. */
    private ?string $sessionToken = null;

    /** The server to talk to instead of the configured one (a sign-in before it is saved), or null. */
    private ?string $serverUrlOverride = null;

    /** Whether an invalid default_server_url was already logged in this request. */
    private bool $defaultServerUrlWarned = false;

    /**
     * Per-instance caches of the configured credentials. authHeaders() is called for every
     * Immich request and the service is used in loops (person buckets, search facets,
     * folder collection), so without these each call would re-read the user config and
     * re-decrypt the stored key/token. Invalidated in the mutators below; a clone made
     * by withSession()/withServerUrl() starts from the cached values and its own writes
     * do not leak back into the original instance (PHP copies the arrays/strings).
     */
    private ?string $cachedServerUrl = null;
    private ?string $cachedApiKey = null;
    private ?string $cachedAccountToken = null;
    private ?array $cachedStoredAccount = null;
    private bool $accountCacheLoaded = false;

    /** TTL (seconds) for caching /view/folder/unique-paths per user. */
    private const UNIQUE_PATHS_CACHE_TTL = 300;

    public function __construct(
        private IClientService $clientService,
        private IConfig $config,
        private IUserSession $userSession,
        private LoggerInterface $logger,
        private ICrypto $crypto,
        private ICacheFactory $cacheFactory,
    ) {
    }

    private function getUserId(): string {
        $uid = $this->userSession->getUser()?->getUID();
        if ($uid === null) {
            throw new \RuntimeException('No authenticated user session available');
        }
        return $uid;
    }

    public function getServerUrl(): string {
        if ($this->serverUrlOverride !== null) {
            return $this->serverUrlOverride;
        }
        if ($this->cachedServerUrl === null) {
            $this->cachedServerUrl = rtrim(
                $this->config->getUserValue($this->getUserId(), Application::APP_ID, self::CONFIG_SERVER_URL, ''),
                '/'
            );
        }
        return $this->cachedServerUrl;
    }

    public function getApiKey(): string {
        if ($this->cachedApiKey !== null) {
            return $this->cachedApiKey;
        }
        $stored = $this->config->getUserValue($this->getUserId(), Application::APP_ID, self::CONFIG_API_KEY, '');
        if ($stored === '') {
            return $this->cachedApiKey = '';
        }
        try {
            return $this->cachedApiKey = $this->crypto->decrypt($stored);
        } catch (\Exception $e) {
            // A key saved before 1.0.2 (plaintext) or encrypted with another instance secret:
            // treat it as not set, so the user is asked to enter it again.
            $this->logger->warning('The Immich API key could not be decrypted and is treated as not set. Save the key again in the personal settings.', [
                'app' => Application::APP_ID,
                'exception' => $e,
            ]);
            return $this->cachedApiKey = '';
        }
    }

    /**
     * The same service, authenticated with an Immich session instead of the API key: the only
     * way to read the Locked Folder, once the session is unlocked with the PIN.
     */
    public function withSession(string $token): static {
        $service = clone $this;
        $service->sessionToken = $token;
        return $service;
    }

    /** The same service, talking to another server than the configured one (a sign-in before it is saved). */
    public function withServerUrl(string $url): static {
        $this->checkServerUrl($url);
        $service = clone $this;
        $service->serverUrlOverride = rtrim($url, '/');
        return $service;
    }

    /** @return array<string, string> */
    private function authHeaders(): array {
        $token = $this->sessionToken ?? $this->getAccountToken();
        if ($token !== '') {
            return ['Authorization' => 'Bearer ' . $token];
        }
        return ['x-api-key' => $this->getApiKey()];
    }

    /** The account's sign-in as stored: ['server' => ..., 'email' => ..., 'token' => (encrypted)], or null. Cached per instance. */
    private function storedAccount(): ?array {
        if (!$this->accountCacheLoaded) {
            $this->accountCacheLoaded = true;
            $stored = json_decode(
                $this->config->getUserValue($this->getUserId(), Application::APP_ID, self::CONFIG_ACCOUNT, ''),
                true
            );
            $this->cachedStoredAccount = is_array($stored) && is_string($stored['token'] ?? null) ? $stored : null;
        }
        return $this->cachedStoredAccount;
    }

    /**
     * The session token of the person's Immich account, used instead of the API key; '' when they
     * have not signed in, or signed in to another server than the configured one.
     */
    public function getAccountToken(): string {
        if ($this->cachedAccountToken !== null) {
            return $this->cachedAccountToken;
        }
        $stored = $this->storedAccount();
        if ($stored === null || ($stored['server'] ?? null) !== $this->getServerUrl()) {
            return $this->cachedAccountToken = '';
        }
        try {
            return $this->cachedAccountToken = $this->crypto->decrypt($stored['token']);
        } catch (\Exception $e) {
            return $this->cachedAccountToken = '';
        }
    }

    /** Whether requests go with the account's sign-in (rather than the API key). */
    public function usesAccount(): bool {
        return $this->getAccountToken() !== '';
    }

    /** The e-mail address of the signed-in account, or '' when requests go with the API key. */
    public function getAccountEmail(): string {
        return $this->usesAccount() ? (string)($this->storedAccount()['email'] ?? '') : '';
    }

    /**
     * Keeps a session as the account's sign-in, for the server it was made on (which becomes the
     * configured server): it is stored encrypted, never the password. An earlier sign-in is
     * signed out of Immich.
     */
    public function storeAccount(string $serverUrl, string $token): void {
        $serverUrl = rtrim($serverUrl, '/');
        $me = $this->withServerUrl($serverUrl)->withSession($token)->getMe();
        $this->signOutAccount();
        $this->setServerUrl($serverUrl);
        $account = [
            'server' => $serverUrl,
            'email' => (string)($me['email'] ?? ''),
            'token' => $this->crypto->encrypt($token),
        ];
        $this->config->setUserValue($this->getUserId(), Application::APP_ID, self::CONFIG_ACCOUNT, json_encode($account));
        $this->cachedStoredAccount = $account;
        $this->cachedAccountToken = $token;
        $this->accountCacheLoaded = true;
    }

    /**
     * Signs the account's sign-in out of Immich, and with it the Locked Folder's sessions made
     * from it; requests go with the API key again, if there is one.
     */
    public function signOutAccount(): void {
        $stored = $this->storedAccount();
        if ($stored === null) {
            return;
        }
        $this->config->deleteUserValue($this->getUserId(), Application::APP_ID, self::CONFIG_ACCOUNT);
        $this->cachedStoredAccount = null;
        $this->cachedAccountToken = '';
        $this->accountCacheLoaded = true;
        try {
            $token = $this->crypto->decrypt($stored['token']);
            $this->withServerUrl((string)($stored['server'] ?? ''))->withSession($token)->logout();
        } catch (\Exception $e) {
            $this->logger->warning('Immich sign-out of the account failed: ' . $e->getMessage(), [
                'app' => Application::APP_ID,
            ]);
        }
    }

    private function checkServerUrl(string $url): void {
        $parsed = parse_url(rtrim($url, '/'));
        if (!$parsed || !in_array($parsed['scheme'] ?? '', ['http', 'https'], true)) {
            throw new \InvalidArgumentException('Invalid server URL: must use http or https scheme');
        }
        if (empty($parsed['host'])) {
            throw new \InvalidArgumentException('Invalid server URL: missing host');
        }
    }

    public function setServerUrl(string $url): void {
        $url = rtrim($url, '/');
        $this->checkServerUrl($url);
        $this->config->setUserValue($this->getUserId(), Application::APP_ID, self::CONFIG_SERVER_URL, $url);
        $this->cachedServerUrl = $url;
        // The account token is bound to the server it was made on: forget the cached
        // token, so the next read re-checks (and rejects) it against the new server.
        $this->cachedAccountToken = null;
    }

    public function setApiKey(string $key): void {
        $encrypted = $this->crypto->encrypt($key);
        $this->config->setUserValue($this->getUserId(), Application::APP_ID, self::CONFIG_API_KEY, $encrypted);
        $this->cachedApiKey = $key;
    }

    public function isConfigured(): bool {
        return $this->getServerUrl() !== '' && ($this->getApiKey() !== '' || $this->usesAccount());
    }

    /**
     * The server an administrator suggests to people who have saved none (the app value
     * default_server_url), or '' when there is none or it is not a valid URL. It only fills the
     * settings form: nothing is saved until the person signs in or saves. With default_auth_method
     * set to account, opening the form asks this server which sign-ins it offers.
     */
    public function getDefaultServerUrl(): string {
        $url = rtrim(trim($this->config->getAppValue(Application::APP_ID, self::CONFIG_DEFAULT_SERVER_URL, '')), '/');
        if ($url === '') {
            return '';
        }
        try {
            $this->checkServerUrl($url);
        } catch (\InvalidArgumentException $e) {
            // Read on every settings page and config request: logged once per request, not each time.
            if (!$this->defaultServerUrlWarned) {
                $this->defaultServerUrlWarned = true;
                $this->logger->warning('Ignoring the app value default_server_url: ' . $e->getMessage(), [
                    'app' => Application::APP_ID,
                ]);
            }
            return '';
        }
        return $url;
    }

    /**
     * The sign-in the settings form starts with for people who have saved none: 'account' when an
     * administrator set the app value default_auth_method to it, else 'api_key'.
     */
    public function getDefaultAuthMethod(): string {
        $method = trim($this->config->getAppValue(Application::APP_ID, self::CONFIG_DEFAULT_AUTH_METHOD, 'api_key'));
        return $method === 'account' ? 'account' : 'api_key';
    }

    public function includePartnerAssetsInTimeline(): bool {
        return $this->config->getUserValue(
            $this->getUserId(),
            Application::APP_ID,
            self::CONFIG_INCLUDE_PARTNERS,
            '1'
        ) === '1';
    }

    public function setIncludePartnerAssetsInTimeline(bool $include): void {
        $this->config->setUserValue(
            $this->getUserId(),
            Application::APP_ID,
            self::CONFIG_INCLUDE_PARTNERS,
            $include ? '1' : '0'
        );
    }

    /**
     * Permissions the integration requires to work correctly.
     * These map to Immich's permission strings (as shown in the API key editor).
     */
    private const REQUIRED_PERMISSIONS = [
        'asset.view',
        'asset.read',
        'asset.update',
        'asset.upload',
        'asset.download',
        'asset.delete',
        'album.read',
        'album.create',
        'album.update',
        'album.delete',
        'albumAsset.create',
        'albumAsset.delete',
        'person.read',
        'partner.read',
        'map.read',
        'folder.read',
        'tag.read',
    ];

    public function validateConnection(): array {
        try {
            $response = $this->request('POST', '/auth/validateToken');

            // Check that the API key has all required permissions.
            // Immich returns the granted permissions in the token validation response.
            $missingPermissions = $this->detectMissingPermissions($response);

            return [
                'success' => true,
                'data' => $response,
                'missing_permissions' => $missingPermissions,
            ];
        } catch (\Exception $e) {
            return ['success' => false, 'error' => $e->getMessage()];
        }
    }

    /**
     * Validate the given credentials without reading from or writing to config.
     * Used by ConfigController to test new credentials before persisting them,
     * so a failed validation never overwrites a previously-working configuration.
     */
    public function validateConnectionWithCredentials(string $serverUrl, string $apiKey): array {
        $client = $this->clientService->newClient();
        $url = rtrim($serverUrl, '/') . '/api/auth/validateToken';

        try {
            $response = $client->post($url, [
                'headers' => [
                    'x-api-key' => $apiKey,
                    'Accept'    => 'application/json',
                ],
                'http_errors' => false,
                'timeout'     => 60,
            ]);

            $statusCode = $response->getStatusCode();
            if ($statusCode < 200 || $statusCode >= 300) {
                return ['success' => false, 'error' => 'HTTP ' . $statusCode];
            }

            $decoded = json_decode($response->getBody(), true) ?? [];
            $missingPermissions = $this->detectMissingPermissions($decoded);

            return [
                'success'             => true,
                'data'                => $decoded,
                'missing_permissions' => $missingPermissions,
            ];
        } catch (\Exception $e) {
            return ['success' => false, 'error' => $e->getMessage()];
        }
    }

    /**
     * Compare the permissions granted to the API key against those required
     * by the integration. Returns a (possibly empty) list of missing permission strings.
     */
    private function detectMissingPermissions(array $tokenResponse): array {
        // Immich returns granted permissions under different keys depending on version.
        // v2.x: $tokenResponse['permissions'] is an array of permission strings,
        // or the key may be absent for "all permissions" keys created before v1.98.
        $granted = $tokenResponse['permissions'] ?? null;

        // If the key predates scoped permissions, 'permissions' will be absent — treat as all-granted.
        if ($granted === null) {
            return [];
        }

        // 'all' is a special wildcard that grants everything.
        if (in_array('all', (array) $granted, true)) {
            return [];
        }

        $granted = array_flip((array) $granted);
        $missing = [];
        foreach (self::REQUIRED_PERMISSIONS as $required) {
            if (!isset($granted[$required])) {
                $missing[] = $required;
            }
        }
        return $missing;
    }

    public function getPartners(): array {
        return $this->request('GET', '/partners', ['query' => ['direction' => 'shared-with']]);
    }

    public function getSharedWithPartners(): array {
        return $this->request('GET', '/partners', ['query' => ['direction' => 'shared-by']]);
    }

    public function createPartner(string $sharedWithId): array {
        return $this->request('POST', '/partners', ['body' => ['sharedWithId' => $sharedWithId]]);
    }

    public function updatePartner(string $id, bool $inTimeline): array {
        return $this->request('PUT', '/partners/' . $id, ['body' => ['inTimeline' => $inTimeline]]);
    }

    public function removePartner(string $id): array {
        return $this->request('DELETE', '/partners/' . $id, []);
    }

    private function buildTimelineQuery(?string $personId, ?string $albumId, bool $isFavorite, ?string $userId, bool $withPartners, string $visibility, ?string $timeBucket = null, bool $isTrashed = false): array {
        // Immich's current timeline API infers bucket grouping and rejects the legacy `size` query parameter.
        $query = [];
        if ($timeBucket !== null) {
            $query['timeBucket'] = $timeBucket;
        }
        $query['visibility'] = $visibility;
        if ($isTrashed) {
            $query['isTrashed'] = 'true';
        }
        $query['withStacked'] = 'true';

        if ($personId !== null && $personId !== '') {
            $query['personId'] = $personId;
            // Immich returns only the caller's own assets for a person unless
            // withPartners is set, so photos shared by a partner (e.g. a family
            // library) were missing from person pages. Immich rejects
            // withPartners for favorites/archive/locked, and userId scopes to
            // a single user, so only add it for unfiltered timeline queries.
            if (
                ($albumId === null || $albumId === '')
                && ($userId === null || $userId === '')
                && !$isFavorite
                && $visibility === 'timeline'
            ) {
                $withPartners = true;
            }
        }
        if ($albumId !== null && $albumId !== '') {
            $query['albumId'] = $albumId;
        }
        if ($isFavorite) {
            $query['isFavorite'] = 'true';
        }
        if ($userId !== null && $userId !== '') {
            $query['userId'] = $userId;
        }
        if ($withPartners) {
            $query['withPartners'] = 'true';
        }
        return $query;
    }

    public function getTimelineBuckets(string $size = 'MONTH', ?string $personId = null, ?string $albumId = null, ?string $assetType = null, bool $isFavorite = false, ?string $userId = null, bool $withPartners = false, string $visibility = 'timeline', bool $isTrashed = false): array {
        $query = $this->buildTimelineQuery($personId, $albumId, $isFavorite, $userId, $withPartners, $visibility, null, $isTrashed);
        return $this->request('GET', '/timeline/buckets', ['query' => $query]);
    }

    public function getTimelineBucket(string $timeBucket, string $size = 'MONTH', ?string $personId = null, ?string $albumId = null, ?string $assetType = null, bool $isFavorite = false, ?string $userId = null, bool $withPartners = false, string $visibility = 'timeline', bool $isTrashed = false): array {
        // Immich v2 requires ISO-8601 format (YYYY-MM-DDTHH:MM:SS.000Z) for timeBucket.
        // Older API responses returned short dates (YYYY-MM-DD); normalize them here.
        if (strlen($timeBucket) === 10) {
            $timeBucket .= 'T00:00:00.000Z';
        }
        $query = $this->buildTimelineQuery($personId, $albumId, $isFavorite, $userId, $withPartners, $visibility, $timeBucket, $isTrashed);
        $raw = $this->request('GET', '/timeline/bucket', ['query' => $query]);

        // Debug: log the asset count returned by Immich so we can diagnose empty-bucket issues.
        $assetCount = isset($raw['id']) && is_array($raw['id']) ? count($raw['id']) : count($raw);
        $this->logger->debug('Immich /timeline/bucket returned ' . $assetCount . ' assets', [
            'app'        => Application::APP_ID,
            'timeBucket' => $timeBucket,
            'size'       => $size,
            'query'      => $query,
            'rawKeys'    => array_keys($raw),
        ]);

        return $this->transformBucketAssets($raw);
    }

    private function transformBucketAssets(array $raw): array {
        if (!isset($raw['id']) || !is_array($raw['id'])) {
            return $raw;
        }
        $count = count($raw['id']);
        $keys = array_keys($raw);
        $assets = [];
        for ($i = 0; $i < $count; $i++) {
            $asset = [];
            foreach ($keys as $key) {
                $asset[$key] = is_array($raw[$key]) ? ($raw[$key][$i] ?? null) : $raw[$key];
            }
            $assets[] = $asset;
        }
        return $assets;
    }

    public function getAsset(string $id): array {
        return $this->request('GET', '/assets/' . $id);
    }

    public function getAssetThumbnail(string $id, string $size = 'thumbnail'): array {
        return $this->requestBinary('/assets/' . $id . '/thumbnail?size=' . urlencode($size));
    }

    public function getAssetOriginal(string $id): array {
        return $this->requestBinary('/assets/' . $id . '/original');
    }

    public function downloadArchive(array $assetIds): array {
        return $this->requestBinaryPost('/download/archive', ['assetIds' => $assetIds]);
    }

    public function getVideoStream(string $id, string $rangeHeader = ''): array {
        $client = $this->clientService->newClient();
        $url = $this->getServerUrl() . '/api/assets/' . $id . '/video/playback';

        $headers = $this->authHeaders();
        if ($rangeHeader !== '') {
            $headers['Range'] = $rangeHeader;
        }

        try {
            $response = $client->get($url, [
                'headers' => $headers,
                'http_errors' => false,
            ]);
            return [
                'body'          => $response->getBody(),
                'statusCode'    => $response->getStatusCode(),
                'contentType'   => $response->getHeader('Content-Type') ?: 'video/mp4',
                'contentLength' => $response->getHeader('Content-Length') ?: '',
                'contentRange'  => $response->getHeader('Content-Range') ?: '',
                'acceptRanges'  => $response->getHeader('Accept-Ranges') ?: 'bytes',
            ];
        } catch (\Exception $e) {
            $this->logger->error('Immich video stream request failed: ' . $e->getMessage(), [
                'app'      => Application::APP_ID,
                'endpoint' => '/assets/' . $id . '/video/playback',
            ]);
            throw $e;
        }
    }

    public function getAlbums(string $assetId = ''): array {
        // When filtering by asset, a single call is sufficient.
        if ($assetId !== '') {
            return $this->request('GET', '/albums', ['query' => ['assetId' => $assetId]]);
        }

        // Fetch albums owned by the user.
        // v3 added `isOwned` as a dedicated boolean filter; v2 had `shared`/`isShared`.
        // Sending all three params is safe: each version reads what it knows and ignores the rest.
        //   v2: reads `shared=false` to get owned-only albums
        //   v3: reads `isOwned=true`  to get owned-only albums
        $owned = $this->request('GET', '/albums', ['query' => ['shared' => 'false', 'isOwned' => 'true']]);

        // Fetch albums shared with the user (owned by someone else).
        //   v2 reads `shared=true`   and silently ignores `isShared`
        //   v3 reads `isShared=true` and silently ignores `shared`
        $shared = $this->request('GET', '/albums', ['query' => ['shared' => 'true', 'isShared' => 'true']]);

        // Merge and deduplicate by album id using a hash set (associative array)
        // to avoid O(n*m) cost of in_array() and handle missing 'id' gracefully.
        $merged = $owned;
        $seenIds = array_fill_keys(array_filter(array_column($owned, 'id')), true);
        foreach ($shared as $album) {
            $albumId = $album['id'] ?? null;
            if ($albumId !== null && !isset($seenIds[$albumId])) {
                $merged[] = $album;
                $seenIds[$albumId] = true;
            }
        }

        return $merged;
    }

    public function getAlbum(string $id): array {
        return $this->request('GET', '/albums/' . $id);
    }

    /**
     * Returns the Immich user profile of the currently authenticated API key owner.
     */
    public function getMe(): array {
        return $this->request('GET', '/users/me');
    }

    public function createAlbum(string $albumName, array $assetIds = []): array {
        $body = ['albumName' => $albumName];
        if (!empty($assetIds)) {
            $body['assetIds'] = $assetIds;
        }
        return $this->request('POST', '/albums', ['body' => $body]);
    }

    public function addAssetsToAlbum(string $albumId, array $assetIds): array {
        return $this->request('PUT', '/albums/' . $albumId . '/assets', ['body' => ['ids' => $assetIds]]);
    }

    public function removeAssetsFromAlbum(string $albumId, array $assetIds): array {
        return $this->request('DELETE', '/albums/' . $albumId . '/assets', ['body' => ['ids' => $assetIds]]);
    }

    public function deleteAlbum(string $albumId): void {
        $this->request('DELETE', '/albums/' . $albumId);
    }

    public function renameAlbum(string $albumId, string $albumName): array {
        return $this->request('PATCH', '/albums/' . $albumId, ['body' => ['albumName' => $albumName]]);
    }

    public function updateAsset(string $id, array $data): array {
        return $this->request('PUT', '/assets/' . $id, ['body' => $data]);
    }

    /**
     * Moves assets to the timeline, the archive or the Locked Folder (Immich v2+).
     * Moving into the Locked Folder needs no PIN; only reading it or moving out does.
     */
    public function setAssetsVisibility(array $assetIds, string $visibility): void {
        $this->request('PUT', '/assets', ['body' => ['ids' => $assetIds, 'visibility' => $visibility]]);
    }

    public function deleteAssets(array $assetIds): void {
        $this->request('DELETE', '/assets', ['body' => ['ids' => $assetIds]]);
    }

    // ---- People ----

    public function getPeople(): array {
        $result = $this->request('GET', '/people');
        return $result['people'] ?? (array) $result;
    }

    public function getPersonAssets(string $id): array {
        // Immich v2.x does not expose /people/{id}/assets.
        // Fetch all timeline buckets filtered by personId, then load each bucket.
        $buckets = $this->request('GET', '/timeline/buckets', [
            'query' => ['personId' => $id, 'visibility' => 'timeline', 'withPartners' => 'true'],
        ]);

        if (!is_array($buckets)) {
            return [];
        }

        // Cap bucket fetches to avoid holding the worker for too long.
        // The frontend can implement pagination if more are needed.
        $assets = [];
        foreach (array_slice($buckets, 0, self::MAX_PERSON_BUCKETS) as $bucket) {
            $timeBucket = $bucket['timeBucket'] ?? null;
            if (!$timeBucket) {
                continue;
            }
            $raw = $this->request('GET', '/timeline/bucket', [
                'query' => [
                    'timeBucket' => (strlen($timeBucket) === 10 ? $timeBucket . 'T00:00:00.000Z' : $timeBucket),
                    'personId' => $id,
                    'visibility' => 'timeline',
                    'withPartners' => 'true',
                ],
            ]);
            foreach ($this->transformBucketAssets($raw) as $asset) {
                $assets[] = $asset;
            }
        }

        return $assets;
    }

    /**
     * Reassign faces of one asset (Immich: PUT /people/{id}/reassign,
     * AssetFaceUpdateDto {data:[{assetId, personId}]}). $fromPersonId is the
     * person the faces currently belong to (path param), $toPersonId the new one.
     */
    public function reassignFaces(string $fromPersonId, string $assetId, string $toPersonId): array {
        return $this->request('PUT', '/people/' . $fromPersonId . '/reassign', [
            'body' => ['data' => [['assetId' => $assetId, 'personId' => $toPersonId]]],
        ]);
    }

    // ---- Memories ----

    /** Immich GET /memories (optional 'for' date YYYY-MM-DD, 'type' on_this_day/birthday). */
    public function getMemories(?string $for = null, ?string $type = null): array {
        $query = [];
        if ($for !== null && $for !== '') { $query['for'] = $for; }
        if ($type !== null && $type !== '') { $query['type'] = $type; }
        $result = $this->request('GET', '/memories', ['query' => $query]);
        return is_array($result) ? array_values($result) : [];
    }

    public function getPersonThumbnail(string $id): array {
        return $this->requestBinary('/people/' . $id . '/thumbnail');
    }

    /** Rename a person (Immich: PATCH /people/{id} with PersonUpdateDto.name). */
    public function renamePerson(string $id, string $name): array {
        return $this->request('PATCH', '/people/' . $id, ['body' => ['name' => $name]]);
    }

    /**
     * Merge people into one (Immich: POST /people/merge with MergePersonDto.ids).
     * The order matters: the first defined name/birthDate (in list order) wins.
     * $keepId is placed first so the person the user opened survives with its name.
     */
    public function mergePeople(array $ids, string $keepId): array {
        $ids = array_values(array_unique(array_map('strval', $ids)));
        $ids = array_values(array_filter($ids, static fn (string $v): bool => $v !== ''));
        if (!in_array($keepId, $ids, true)) {
            array_unshift($ids, $keepId);
        } else {
            $ids = array_values(array_diff($ids, [$keepId]));
            array_unshift($ids, $keepId);
        }
        return $this->request('POST', '/people/merge', ['body' => ['ids' => $ids]]);
    }

    // ---- Shared links (album) ----

    public function createAlbumSharedLink(string $albumId, bool $allowDownload = true, bool $allowUpload = false, bool $showMetadata = true): array {
        return $this->request('POST', '/shared-links', ['body' => [
            'type' => 'ALBUM', 'albumId' => $albumId,
            'allowDownload' => $allowDownload, 'allowUpload' => $allowUpload, 'showMetadata' => $showMetadata,
        ]]);
    }

    public function getAlbumSharedLinks(string $albumId): array {
        $result = $this->request('GET', '/shared-links', ['query' => ['albumId' => $albumId]]);
        return is_array($result) ? $result : [];
    }

    // ---- Album sharing ----

    public function addAlbumUsers(string $albumId, array $albumUsers): array {
        return $this->request('PUT', '/albums/' . $albumId . '/users', ['body' => ['albumUsers' => $albumUsers]]);
    }

    public function removeAlbumUser(string $albumId, string $userId): void {
        $this->request('DELETE', '/albums/' . $albumId . '/user/' . $userId);
    }

    public function getUsers(): array {
        $result = $this->request('GET', '/users');
        return is_array($result) ? $result : [];
    }

    // ---- Trash ----

    public function restoreAssets(array $ids): array {
        return $this->request('POST', '/trash/restore/assets', ['body' => ['ids' => $ids]]);
    }

    public function restoreAllTrash(): array {
        return $this->request('POST', '/trash/restore', []);
    }

    // ---- Tags (create/assign) ----

    public function createTag(string $name, ?string $color = null, ?string $parentId = null): array {
        $body = ['name' => $name];
        if ($color !== null && $color !== '') { $body['color'] = $color; }
        if ($parentId !== null && $parentId !== '') { $body['parentId'] = $parentId; }
        return $this->request('POST', '/tags', ['body' => $body]);
    }

    public function tagAssets(array $tagIds, array $assetIds): array {
        return $this->request('PUT', '/tags/assets', ['body' => ['tagIds' => $tagIds, 'assetIds' => $assetIds]]);
    }

    public function untagAssets(array $tagIds, array $assetIds): array {
        return $this->request('DELETE', '/tags/assets', ['body' => ['tagIds' => $tagIds, 'assetIds' => $assetIds]]);
    }

    // ---- Stacks ----

    public function createStack(array $assetIds): array {
        return $this->request('POST', '/stacks', ['body' => ['assetIds' => $assetIds]]);
    }

    public function getStacks(): array {
        return $this->request('GET', '/stacks', []);
    }

    public function deleteStack(string $id): array {
        return $this->request('DELETE', '/stacks/' . $id, []);
    }

    public function updateStackPrimary(string $id, string $primaryAssetId): array {
        return $this->request('PATCH', '/stacks/' . $id, ['body' => ['primaryAssetId' => $primaryAssetId]]);
    }

    // ---- Duplicates ----

    /**
     * Duplicate groups with slim assets (id, file name, date, size, type).
     * The full response can exceed the PHP memory limit on large libraries:
     * decoding the whole JSON at once needs many times its size in RAM.
     * So the body is read in chunks and, per asset object, only the few
     * fields the duplicates view needs are extracted. Everything else is
     * discarded while streaming, which keeps memory use low.
     */
    public function getDuplicates(): array {
        $client = $this->clientService->newClient();
        $url = $this->getServerUrl() . '/api/duplicates';
        try {
            $response = $client->get($url, [
                'headers' => $this->authHeaders() + ['Accept' => 'application/json'],
                'timeout' => 120,
                'http_errors' => false,
                'stream' => true,
            ]);
            $statusCode = $response->getStatusCode();
            if ($statusCode === 403) {
                $this->logger->warning('Immich API returned 403 for /duplicates — API key may be missing required permissions.', [
                    'app' => Application::APP_ID,
                    'endpoint' => '/duplicates',
                    'method' => 'GET',
                ]);
                return [];
            }
            if ($statusCode < 200 || $statusCode >= 300) {
                $body = (string)$response->getBody();
                $this->logger->error('Immich API returned HTTP ' . $statusCode . ' for /duplicates', [
                    'app' => Application::APP_ID,
                    'endpoint' => '/duplicates',
                    'responseBody' => substr($body, 0, 2000),
                ]);
                throw new ImmichHttpException($statusCode, '');
            }
            return $this->parseDuplicatesStream($response->getBody());
        } catch (ImmichHttpException $e) {
            throw $e;
        } catch (\Exception $e) {
            $this->logger->error('Immich API request failed: ' . $e->getMessage(), [
                'app' => Application::APP_ID,
                'endpoint' => '/duplicates',
                'method' => 'GET',
                'url' => $url,
            ]);
            throw $e;
        }
    }

    /**
     * Streaming parser for `GET /duplicates`:
     * `[{"duplicateId":"…","assets":[{…}],"suggestedKeepAssetIds":["…"]}, …]`
     *
     * A tiny JSON tokenizer emits events (object/array open/close, key,
     * scalar). A frame stack interprets them and keeps, per asset, only
     * the fields the view uses. Everything else is discarded while
     * streaming, so memory stays low no matter how large the response is.
     */
    private function parseDuplicatesStream($stream): array {
        $keepFields = ['id' => true, 'originalFileName' => true, 'originalMimeType' => true, 'type' => true,
            'fileCreatedAt' => true, 'localDateTime' => true, 'width' => true, 'height' => true,
            'isFavorite' => true, 'isArchived' => true, 'isTrashed' => true, 'visibility' => true];

        $groups = [];
        // Frame stack. Each frame: ['kind' => root|group|assets|asset|keep|generic,
        //                            'key' => ?string (object only),
        //                            'data' => array (group/asset payload)]
        $stack = [];

        $onScalar = function ($value) use (&$stack, &$groups, $keepFields) {
            if ($stack === []) {
                return;
            }
            $top = count($stack) - 1;
            $kind = $stack[$top]['kind'];
            if ($kind === 'keep') {
                // value belongs to the group frame below the keep frame
                if (is_string($value)) {
                    $stack[$top - 1]['data']['suggestedKeepAssetIds'][] = $value;
                }
            } elseif ($kind === 'asset') {
                $k = $stack[$top]['key'] ?? null;
                if ($k !== null && isset($keepFields[$k]) && $value !== null) {
                    $stack[$top]['data'][$k] = $value;
                }
            } elseif ($kind === 'group') {
                $k = $stack[$top]['key'] ?? null;
                if ($k === 'duplicateId' && is_string($value)) {
                    $stack[$top]['data']['duplicateId'] = $value;
                }
            }
            if (($kind === 'asset' || $kind === 'group') && isset($stack[$top]['key'])) {
                $stack[$top]['key'] = null;
            }
        };

        $onKey = function (string $key) use (&$stack) {
            if ($stack !== []) {
                $top = count($stack) - 1;
                if ($stack[$top]['kind'] === 'asset' || $stack[$top]['kind'] === 'group') {
                    $stack[$top]['key'] = $key;
                }
            }
        };

        $onOpen = function (bool $isObject) use (&$stack, &$groups) {
            $parentKind = $stack === [] ? null : $stack[count($stack) - 1]['kind'];
            $parentKey = $parentKind === 'group' ? ($stack[count($stack) - 1]['key'] ?? null) : null;
            if ($isObject) {
                if ($parentKind === 'root') {
                    $stack[] = ['kind' => 'group', 'key' => null,
                        'data' => ['duplicateId' => '', 'assets' => [], 'suggestedKeepAssetIds' => []]];
                } elseif ($parentKind === 'assets') {
                    $stack[] = ['kind' => 'asset', 'key' => null, 'data' => []];
                } else {
                    if ($parentKind === 'group') {
                        $stack[count($stack) - 1]['key'] = null;
                    }
                    $stack[] = ['kind' => 'generic', 'key' => null, 'data' => []];
                }
            } else {
                if ($parentKind === null) {
                    $stack[] = ['kind' => 'root', 'key' => null, 'data' => []];
                } elseif ($parentKind === 'root') {
                    $stack[] = ['kind' => 'generic', 'key' => null, 'data' => []];
                } elseif ($parentKind === 'group' && $parentKey === 'assets') {
                    $stack[] = ['kind' => 'assets', 'key' => null, 'data' => []];
                    $stack[count($stack) - 2]['key'] = null;
                } elseif ($parentKind === 'group' && $parentKey === 'suggestedKeepAssetIds') {
                    $stack[] = ['kind' => 'keep', 'key' => null, 'data' => []];
                    $stack[count($stack) - 2]['key'] = null;
                } else {
                    $stack[] = ['kind' => 'generic', 'key' => null, 'data' => []];
                }
            }
        };

        $onClose = function (bool $isObject) use (&$stack, &$groups) {
            if ($stack === []) {
                return;
            }
            $frame = array_pop($stack);
            if ($frame['kind'] === 'asset') {
                if (isset($frame['data']['id'])) {
                    // the assets array frame sits above the group frame
                    for ($i = count($stack) - 1; $i >= 0; $i--) {
                        if ($stack[$i]['kind'] === 'group') {
                            $stack[$i]['data']['assets'][] = $frame['data'];
                            break;
                        }
                    }
                }
            } elseif ($frame['kind'] === 'group') {
                if (($frame['data']['duplicateId'] ?? '') !== '') {
                    $groups[] = $frame['data'];
                }
            }
            unset($isObject);
        };

        // ---- tokenizer state (persists across chunks) ----
        $inString = false;
        $escaped = false;
        $unicode = null;
        $highSurrogate = null;
        $stringBuf = '';
        $stringIsKey = false; // next string starts in "expecting key" position
        $scalarBuf = '';
        $expectKeyStack = []; // bool per open frame: true = next string is a key

        $flushScalar = function () use (&$scalarBuf, $onScalar) {
            if ($scalarBuf === '') {
                return;
            }
            $raw = $scalarBuf;
            $scalarBuf = '';
            if ($raw === 'null') {
                $onScalar(null);
            } elseif ($raw === 'true') {
                $onScalar(true);
            } elseif ($raw === 'false') {
                $onScalar(false);
            } elseif (is_numeric($raw)) {
                $onScalar((strpos($raw, '.') !== false || stripos($raw, 'e') !== false) ? (float)$raw : (int)$raw);
            } else {
                $onScalar($raw);
            }
        };

        while (!$stream->eof()) {
            $chunk = $stream->read(65536);
            if ($chunk === '' || $chunk === false) {
                break;
            }
            $len = strlen($chunk);
            for ($i = 0; $i < $len; $i++) {
                $c = $chunk[$i];
                if ($inString) {
                    if ($unicode !== null) {
                        $unicode .= $c;
                        if (strlen($unicode) === 4) {
                            $cp = hexdec($unicode);
                            $unicode = null;
                            if ($cp >= 0xD800 && $cp <= 0xDBFF) {
                                $highSurrogate = $cp;
                            } elseif ($cp >= 0xDC00 && $cp <= 0xDFFF && $highSurrogate !== null) {
                                $full = 0x10000 + (($highSurrogate - 0xD800) << 10) + ($cp - 0xDC00);
                                $highSurrogate = null;
                                $stringBuf .= mb_chr($full, 'UTF-8');
                            } else {
                                $highSurrogate = null;
                                $stringBuf .= ($cp < 128) ? chr($cp) : mb_chr($cp, 'UTF-8');
                            }
                        }
                        continue;
                    }
                    if ($escaped) {
                        $escaped = false;
                        if ($c === 'u') {
                            $unicode = '';
                            continue;
                        }
                        $map = ['n' => "\n", 't' => "\t", 'r' => "\r", 'b' => "\x08", 'f' => "\x0c", '/' => '/', '\\' => '\\', '"' => '"'];
                        $stringBuf .= $map[$c] ?? $c;
                        continue;
                    }
                    if ($c === '\\') {
                        $escaped = true;
                        continue;
                    }
                    if ($c === '"') {
                        $inString = false;
                        $str = $stringBuf;
                        $stringBuf = '';
                        if ($stringIsKey) {
                            $onKey($str);
                            $stringIsKey = false;
                        } else {
                            $onScalar($str);
                        }
                        continue;
                    }
                    $stringBuf .= $c;
                    continue;
                }

                // outside strings
                if ($c === '"') {
                    $flushScalar();
                    $inString = true;
                    $escaped = false;
                    $stringBuf = '';
                    // key position: innermost open frame expects a key
                    $depth = count($expectKeyStack);
                    $stringIsKey = $depth > 0 && $expectKeyStack[$depth - 1];
                    if ($stringIsKey) {
                        $expectKeyStack[$depth - 1] = false;
                    }
                    continue;
                }
                if ($c === '{' || $c === '[') {
                    $flushScalar();
                    $onOpen($c === '{');
                    $expectKeyStack[] = ($c === '{');
                    $stringIsKey = false;
                    continue;
                }
                if ($c === '}' || $c === ']') {
                    $flushScalar();
                    $onClose($c === '}');
                    array_pop($expectKeyStack);
                    // after a nested value ends, parent object expects next key
                    $depth = count($expectKeyStack);
                    if ($depth > 0) {
                        // value completed in parent: next string (after comma) is a key.
                        // Mark expecting-key; commas also set it, see below.
                        $expectKeyStack[$depth - 1] = ($c === '}') ? $expectKeyStack[$depth - 1] : $expectKeyStack[$depth - 1];
                    }
                    continue;
                }
                if ($c === ':') {
                    continue;
                }
                if ($c === ',') {
                    $flushScalar();
                    $depth = count($expectKeyStack);
                    if ($depth > 0 && $expectKeyStack[$depth - 1] === false) {
                        // could be next key (in object) or next element (in array);
                        // only objects have keys, decided by frame kind in $onKey consumers.
                        // We set expecting-key only when innermost frame is an object:
                        // tracked by a parallel marker below via stack kind check.
                        $expectKeyStack[$depth - 1] = true;
                    }
                    continue;
                }
                if ($c === ' ' || $c === "\t" || $c === "\n" || $c === "\r") {
                    continue;
                }
                $scalarBuf .= $c;
            }
        }
        $flushScalar();
        return $groups;
    }

    public function resolveDuplicates(array $groups): array {
        return $this->request('POST', '/duplicates/resolve', ['body' => ['groups' => $groups]]);
    }

    public function dismissDuplicate(string $id): array {
        return $this->request('DELETE', '/duplicates/' . $id, []);
    }

    // ---- Libraries ----

    public function getLibraries(): array {
        return $this->request('GET', '/libraries', []);
    }

    public function createLibrary(string $ownerId, ?string $name, array $importPaths, array $exclusionPatterns): array {
        $body = ['ownerId' => $ownerId];
        if ($name !== null && $name !== '') { $body['name'] = $name; }
        if ($importPaths !== []) { $body['importPaths'] = $importPaths; }
        if ($exclusionPatterns !== []) { $body['exclusionPatterns'] = $exclusionPatterns; }
        return $this->request('POST', '/libraries', ['body' => $body]);
    }

    public function scanLibrary(string $id): array {
        return $this->request('POST', '/libraries/' . $id . '/scan', []);
    }

    public function deleteLibrary(string $id): array {
        return $this->request('DELETE', '/libraries/' . $id, []);
    }

    // ---- Jobs / queues ----

    public function getJobQueues(): array {
        return $this->request('GET', '/jobs', []);
    }

    public function createManualJob(string $name): array {
        return $this->request('POST', '/jobs', ['body' => ['name' => $name]]);
    }

    // ---- Map ----

    public function getMapMarkers(): array {
        return $this->request('GET', '/map/markers', [
            'query' => ['isArchived' => 'false'],
        ]);
    }

    /**
     * Search assets by location field (city / country / state).
     * Uses Immich's POST /search/metadata to return AssetResponseDto objects
     * with width + height — which getItemRatio() in the frontend can use for masonry.
     */
    public function searchByLocation(string $field, string $value): array {
        // Map frontend field paths (e.g. "exifInfo.city") to MetadataSearchDto keys.
        $fieldMap = [
            'exifInfo.city'    => 'city',
            'exifInfo.country' => 'country',
            'exifInfo.state'   => 'state',
            'city'             => 'city',
            'country'          => 'country',
            'state'            => 'state',
        ];
        $key = $fieldMap[$field] ?? null;
        if ($key === null) {
            throw new \InvalidArgumentException('Invalid location field: ' . $field);
        }

        $body = [
            $key         => $value,
            'isArchived' => false,
            'size'       => 1000,
            // v3 changed the default for omitted `visibility` from 'timeline' to 'all'.
            // Explicitly set 'timeline' here so archived/locked assets are excluded on both
            // v2 and v3. v2 ignores unknown POST-body fields (Zod strips them silently),
            // so sending this on v2 is safe — no version detection needed.
            'visibility' => 'timeline',
        ];

        $result = $this->request('POST', '/search/metadata', ['body' => $body]);
        return $result['assets']['items'] ?? [];
    }

    /** Max results for a description search combined with a folder filter (no paging there). */
    public const SMART_SEARCH_FILTERED_SIZE = 500;

    /** How long the Immich server version and the camera list are cached (seconds). */
    private const SERVER_VERSION_CACHE_TTL = 3600;
    private const CAMERAS_CACHE_TTL = 3600;
    /** How long an unknown server version or an incomplete camera list is cached (seconds). */
    private const INCOMPLETE_CACHE_TTL = 300;
    /** Timeout of the small lookups for the search (version, camera models), in seconds. */
    private const LOOKUP_TIMEOUT = 10;
    /** The camera list asks for at most this many makes, and stops after this many seconds. */
    private const MAX_CAMERA_MAKES = 100;
    private const CAMERAS_TIME_BUDGET = 20;

    /**
     * Search assets by a free-text description ("smart search", CLIP) via
     * Immich's POST /search/smart, optionally narrowed by filters. Results are
     * ranked by similarity, so there is always a "next page"; the frontend
     * loads further pages on demand. Without text, POST /search/metadata is
     * used instead (newest first), because smart search needs a text.
     * Both include partner-shared assets that are shown in the timeline.
     *
     * Filters (all optional): personIds (photo shows all of them), takenAfter /
     * takenBefore (ISO-8601 instants, after inclusive, before exclusive), albumId,
     * tagId (also finds the photos of its sub-tags),
     * folder (part of the file path), ocr (text in the photo), make, model (camera),
     * type (IMAGE|VIDEO), country, state, city (place), similarAssetId ("find similar": ranks by that photo's
     * embedding instead of a text).
     *
     * A folder filter together with a description (or "find similar") is not part
     * of the classic smart search request. Immich 3.2+ takes it in the newer
     * `filter` request shape; older servers would silently drop that object (and
     * with it every other filter), so there the classic request is sent and the
     * folder is matched here instead. Neither has paging: up to
     * SMART_SEARCH_FILTERED_SIZE best matches are returned in one go.
     *
     * @return array{items: array, nextPage: ?string}
     */
    public function searchSmart(string $query, int $page = 1, int $size = self::SMART_SEARCH_PAGE_SIZE, array $filters = []): array {
        $similar = (string)($filters['similarAssetId'] ?? '');
        // What the results are ranked by: a photo ("find similar") or the text.
        $ranking = $similar !== '' ? ['queryAssetId' => $similar] : ($query !== '' ? ['query' => $query] : []);
        $folder = (string)($filters['folder'] ?? '');

        if ($ranking !== [] && $folder !== '') {
            if ($this->serverSupportsSearchFilter()) {
                $result = $this->request('POST', '/search/smart', ['body' => $ranking + [
                    'size'   => self::SMART_SEARCH_FILTERED_SIZE,
                    'filter' => $this->buildSearchFilter($filters),
                ]]);
                return ['items' => $result['assets']['items'] ?? [], 'nextPage' => null];
            }
            $flatFilters = $filters;
            unset($flatFilters['folder']);
            $result = $this->request('POST', '/search/smart', ['body' => $ranking + [
                'page'       => 1,
                'size'       => self::SMART_SEARCH_FILTERED_SIZE,
                'visibility' => 'timeline',
            ] + $this->buildFlatSearchFilters($flatFilters)]);
            $items = array_values(array_filter(
                (array)($result['assets']['items'] ?? []),
                static fn($asset): bool => is_array($asset) && self::pathContains((string)($asset['originalPath'] ?? ''), $folder)
            ));
            return ['items' => $items, 'nextPage' => null];
        }

        $body = [
            'page'       => max(1, $page),
            'size'       => $size,
            // Same reasoning as searchByLocation(): exclude archived/locked assets on v2 and v3.
            'visibility' => 'timeline',
        ] + $this->buildFlatSearchFilters($filters);

        if ($ranking !== []) {
            $result = $this->request('POST', '/search/smart', ['body' => $ranking + $body]);
        } else {
            $body['order'] = 'desc';
            $result = $this->request('POST', '/search/metadata', ['body' => $body]);
        }
        $nextPage = $result['assets']['nextPage'] ?? null;
        return [
            'items'    => $result['assets']['items'] ?? [],
            'nextPage' => $nextPage === null ? null : (string)$nextPage,
        ];
    }

    /** Photos per request when counting the matches of a search, and how many requests at most. */
    public const MATCHES_PAGE_SIZE = 1000;
    public const MATCHES_MAX_PAGES = 5;
    /** Albums and tags counted at most (one count request each). */
    public const FACET_MAX_ALBUMS = 50;
    public const FACET_MAX_TAGS = 50;

    /** The lists of the search that can show what is in the matching photos. */
    public const SEARCH_FACETS = ['people', 'cameras', 'folders', 'types', 'albums', 'tags', 'places'];

    /**
     * The filters a list leaves out when it is counted ("which cameras would
     * give results with the other filters"). People are counted with the
     * chosen people included: picking more people narrows the photos down.
     */
    private const FACET_OWN_FILTERS = [
        'people'  => [],
        'cameras' => ['make', 'model'],
        'folders' => ['folder'],
        'types'   => ['type'],
        'albums'  => ['albumId'],
        'tags'    => ['tagId'],
        'places'  => ['country', 'state', 'city'],
    ];

    /**
     * What is in the photos matching the filters, for the lists of the search:
     * per list the values with the number of matching photos, most frequent first.
     * The description and "find similar" are left out: they rank photos but do not
     * limit them. A list is null if no other filter is set (then everything is
     * possible). Lists without their own filter share one scan of the matches.
     *
     * - people:  [{id, name, count}] (hidden people left out)
     * - cameras: [{make, model, count}]
     * - folders: [{path, count}], the full folder path
     * - types:   [{type, count}]
     * - albums:  [{id, count}] (Immich 3.2+, up to FACET_MAX_ALBUMS albums)
     * - places:  [{country, state, city, count}], each photo counted for its country,
     *            its region and its town ('' for the levels below)
     * - tags:    [{id, count}] (Immich 3.2+, up to FACET_MAX_TAGS tags; a tag counts its sub-tags)
     *
     * Each list also has `complete`: whether all matching photos were counted
     * (scans stop after MATCHES_MAX_PAGES * MATCHES_PAGE_SIZE photos).
     *
     * @param list<string> $facets which lists (see SEARCH_FACETS)
     * @return array<string, ?array{items: list<array>, complete: bool, photos?: int}>
     */
    public function getSearchFacets(array $filters, array $facets): array {
        unset($filters['similarAssetId']);
        $result = [];
        $scans = [];
        foreach (array_intersect(self::SEARCH_FACETS, $facets) as $facet) {
            $own = array_diff_key($filters, array_flip(self::FACET_OWN_FILTERS[$facet]));
            if (!self::hasSearchFilter($own)) {
                $result[$facet] = null;
                continue;
            }
            if ($facet === 'albums') {
                $result[$facet] = $this->countPerId('albumId', fn() => $this->getAlbums(), self::FACET_MAX_ALBUMS, $own);
                continue;
            }
            if ($facet === 'tags') {
                $result[$facet] = $this->countPerId('tagId', fn() => $this->getTags(), self::FACET_MAX_TAGS, $own);
                continue;
            }
            $key = json_encode($own);
            $scans[$key] ??= $this->scanMatches($own);
            $scan = $scans[$key];
            $result[$facet] = ['items' => $scan[$facet], 'complete' => $scan['complete'], 'photos' => $scan['photos']];
        }
        return $result;
    }

    private static function hasSearchFilter(array $filters): bool {
        foreach ($filters as $value) {
            if ($value !== [] && $value !== null && $value !== '') {
                return true;
            }
        }
        return false;
    }

    /**
     * Goes through the photos matching the filters (newest first, with people and
     * camera) and counts people, cameras, folders, types and places.
     * Measured on a Raspberry Pi 5: about 50 ms per 1000 photos.
     */
    private function scanMatches(array $filters): array {
        $people = $cameras = $folders = $types = $places = [];
        $photos = 0;
        $complete = false;
        for ($page = 1; $page <= self::MATCHES_MAX_PAGES; $page++) {
            $result = $this->request('POST', '/search/metadata', ['body' => [
                'page'       => $page,
                'size'       => self::MATCHES_PAGE_SIZE,
                'visibility' => 'timeline',
                'order'      => 'desc',
                'withPeople' => true,
                'withExif'   => true,
            ] + $this->buildFlatSearchFilters($filters)]);
            if (!is_array($result['assets']['items'] ?? null)) {
                break; // e.g. a 403, answered with []: counts so far, not complete
            }
            foreach ($result['assets']['items'] as $asset) {
                if (!is_array($asset)) {
                    continue;
                }
                $photos++;
                $seen = [];
                foreach ((array)($asset['people'] ?? []) as $person) {
                    $id = is_array($person) ? ($person['id'] ?? null) : null;
                    if (!is_string($id) || isset($seen[$id]) || !empty($person['isHidden'])) {
                        continue;
                    }
                    $seen[$id] = true;
                    $people[$id] ??= ['id' => $id, 'name' => (string)($person['name'] ?? ''), 'count' => 0];
                    $people[$id]['count']++;
                }
                $make = (string)($asset['exifInfo']['make'] ?? '');
                $model = (string)($asset['exifInfo']['model'] ?? '');
                if ($make !== '' || $model !== '') {
                    $key = $make . "\0" . $model;
                    $cameras[$key] ??= ['make' => $make, 'model' => $model, 'count' => 0];
                    $cameras[$key]['count']++;
                }
                $path = (string)($asset['originalPath'] ?? '');
                if ($path !== '') {
                    $folder = dirname($path);
                    $folders[$folder] ??= ['path' => $folder, 'count' => 0];
                    $folders[$folder]['count']++;
                }
                $country = (string)($asset['exifInfo']['country'] ?? '');
                if ($country !== '') {
                    $state = (string)($asset['exifInfo']['state'] ?? '');
                    $city = (string)($asset['exifInfo']['city'] ?? '');
                    $levels = [[$country, '', '']];
                    if ($state !== '') {
                        $levels[] = [$country, $state, ''];
                    }
                    if ($city !== '') {
                        $levels[] = [$country, $state, $city];
                    }
                    foreach ($levels as [$c, $s, $t]) {
                        $key = $c . "\0" . $s . "\0" . $t;
                        $places[$key] ??= ['country' => $c, 'state' => $s, 'city' => $t, 'count' => 0];
                        $places[$key]['count']++;
                    }
                }
                $type = (string)($asset['type'] ?? '');
                if ($type !== '') {
                    $types[$type] ??= ['type' => $type, 'count' => 0];
                    $types[$type]['count']++;
                }
            }
            if (($result['assets']['nextPage'] ?? null) === null) {
                $complete = true;
                break;
            }
        }
        $byCount = static function (array $list): array {
            $list = array_values($list);
            usort($list, static fn(array $a, array $b): int => $b['count'] <=> $a['count']);
            return $list;
        };
        return [
            'people'   => $byCount($people),
            'cameras'  => $byCount($cameras),
            'folders'  => $byCount($folders),
            'types'    => $byCount($types),
            'places'   => $byCount($places),
            'complete' => $complete,
            'photos'   => $photos,
        ];
    }

    /**
     * Matching photos per album or tag: one count request (POST /search/statistics,
     * `filter` shape, Immich 3.2+) for each. Null on older servers, with more than
     * $max of them or if a count fails.
     *
     * @param string $filterKey albumId or tagId
     * @param callable(): array $list the albums or tags ({id, ...})
     */
    private function countPerId(string $filterKey, callable $list, int $max, array $filters): ?array {
        if (!$this->serverSupportsSearchFilter()) {
            return null;
        }
        $items = [];
        try {
            $entries = array_values(array_filter($list(), static fn($e): bool => is_array($e) && is_string($e['id'] ?? null)));
            if (count($entries) > $max) {
                return null;
            }
            foreach ($entries as $entry) {
                $result = $this->request('POST', '/search/statistics', ['body' => [
                    'filter' => $this->buildSearchFilter([$filterKey => $entry['id']] + $filters),
                ]]);
                if (!isset($result['total'])) {
                    return null;
                }
                if ((int)$result['total'] > 0) {
                    $items[] = ['id' => $entry['id'], 'count' => (int)$result['total']];
                }
            }
        } catch (\Exception $e) {
            return null;
        }
        usort($items, static fn(array $a, array $b): int => $b['count'] <=> $a['count']);
        return ['items' => $items, 'complete' => true];
    }

    /**
     * The user's own tags (Immich tags belong to one user and only mark that
     * user's photos), for the tag filter of the search: [{id, value}], value
     * being the full name ("People/Ruut"). Empty if the API key lacks tag.read.
     *
     * @return list<array{id: string, value: string}>
     */
    public function getTags(): array {
        $tags = [];
        foreach ($this->request('GET', '/tags') as $tag) {
            if (is_array($tag) && is_string($tag['id'] ?? null) && preg_match(self::UUID_PATTERN, $tag['id'])) {
                $tags[] = ['id' => $tag['id'], 'value' => (string)($tag['value'] ?? $tag['name'] ?? '')];
            }
        }
        return $tags;
    }

    /** Requests at most when collecting the folders of all photos (1000 photos each). */
    private const SEARCH_FOLDERS_MAX_PAGES = 300;
    /** Seconds one request spends collecting folders; the next one goes on from there. */
    private const SEARCH_FOLDERS_TIME_BUDGET = 20;
    /** Timeout of one page of photos while collecting folders, in seconds. */
    private const SEARCH_FOLDERS_PAGE_TIMEOUT = 30;

    /**
     * The folder list of the search: the given folders (of all timeline photos,
     * see collectTimelineFolders(), kept by SearchFolderStore) plus the user's
     * own folders, fresh from Immich, and the deepest folder all of them are in
     * (`base`, for shorter labels).
     *
     * @param list<string> $timelineFolders
     * @return array{base: string, folders: list<string>}
     */
    public function getFolderSuggestions(array $timelineFolders): array {
        $all = array_values(array_filter($timelineFolders, 'is_string'));
        try {
            $own = $this->getUniqueFolderPaths();
        } catch (\Exception $e) {
            // e.g. the folder view is turned off in Immich: the timeline folders are enough
            $this->logger->info('Immich folder list not available: ' . $e->getMessage(), ['app' => Application::APP_ID]);
            $own = [];
        }
        foreach ($own as $path) {
            if (is_string($path) && trim($path, '/') !== '') {
                $all[] = '/' . trim($path, '/');
            }
        }
        $folders = array_values(array_unique($all));
        sort($folders, SORT_NATURAL | SORT_FLAG_CASE);
        return ['base' => self::commonBasePath($folders), 'folders' => $folders];
    }

    /**
     * The folders of all photos the user sees in the timeline, own and shared by
     * partners. Immich lists only the user's own folders (/view/folder/unique-paths),
     * so this goes through all timeline photos: about 10 s for 87,000 photos on a
     * Raspberry Pi 5.
     *
     * One call stops after SEARCH_FOLDERS_TIME_BUDGET seconds (or when a page
     * fails after the first) and says where to go on (`nextPage`); the next call
     * passes that and the folders so far, so a large library is collected over
     * several requests instead of running into the PHP or proxy time limit.
     *
     * @param list<string> $known folders collected so far (when going on)
     * @return ?array{folders: list<string>, nextPage: ?int} null if Immich refused the first page
     */
    public function collectTimelineFolders(int $startPage = 1, array $known = []): ?array {
        $folders = array_fill_keys(array_filter($known, 'is_string'), true);
        $deadline = microtime(true) + self::SEARCH_FOLDERS_TIME_BUDGET;
        $startPage = max(1, $startPage);
        for ($page = $startPage; $page <= self::SEARCH_FOLDERS_MAX_PAGES; $page++) {
            if ($page > $startPage && microtime(true) > $deadline) {
                return ['folders' => array_keys($folders), 'nextPage' => $page];
            }
            try {
                $result = $this->request('POST', '/search/metadata', [
                    'body' => [
                        'page'       => $page,
                        'size'       => self::MATCHES_PAGE_SIZE,
                        'visibility' => 'timeline',
                    ],
                    'timeout' => self::SEARCH_FOLDERS_PAGE_TIMEOUT,
                ]);
            } catch (\Exception $e) {
                if ($page === $startPage) {
                    throw $e;
                }
                return ['folders' => array_keys($folders), 'nextPage' => $page];
            }
            if (!is_array($result['assets']['items'] ?? null)) {
                return null; // e.g. a 403, answered with []
            }
            foreach ($result['assets']['items'] as $asset) {
                $path = is_array($asset) ? (string)($asset['originalPath'] ?? '') : '';
                if ($path !== '') {
                    $folders[dirname($path)] = true;
                }
            }
            if (($result['assets']['nextPage'] ?? null) === null) {
                break;
            }
        }
        return ['folders' => array_keys($folders), 'nextPage' => null];
    }

    /**
     * The deepest folder all paths are in, e.g. "/usr/src/app/upload/library/admin".
     *
     * @param list<string> $paths
     */
    public static function commonBasePath(array $paths): string {
        $paths = array_values(array_filter($paths, fn($p) => is_string($p) && $p !== ''));
        if (empty($paths)) {
            return '/';
        }
        $segmentArrays = array_map(
            static fn(string $p): array => array_values(array_filter(explode('/', $p), fn($s) => $s !== '')),
            $paths
        );
        $reference = $segmentArrays[0];
        $commonLen = count($reference);
        foreach ($segmentArrays as $segs) {
            $commonLen = min($commonLen, count($segs));
            for ($i = 0; $i < $commonLen; $i++) {
                if ($reference[$i] !== $segs[$i]) {
                    $commonLen = $i;
                    break;
                }
            }
        }
        return $commonLen === 0 ? '/' : '/' . implode('/', array_slice($reference, 0, $commonLen));
    }

    /** Case-insensitive "path contains", like Immich's own originalPath match. */
    private static function pathContains(string $path, string $needle): bool {
        return mb_stripos($path, $needle) !== false;
    }

    /**
     * Immich matches originalPath with ILIKE '%' || value || '%', so `%` and `_`
     * typed by the user would act as wildcards. Escape them (and the escape char).
     */
    private static function escapeLike(string $value): string {
        return strtr($value, ['\\' => '\\\\', '%' => '\\%', '_' => '\\_']);
    }

    /**
     * Whether the Immich server understands the `filter` request shape of
     * /search/smart (added in 3.2). Uses the public GET /server/version and
     * caches it per server URL; if the version cannot be read, the classic
     * request is used, which every supported version understands.
     */
    private function serverSupportsSearchFilter(): bool {
        $cache = $this->cacheFactory->createLocal(Application::APP_ID);
        $cacheKey = 'server_version_' . md5($this->getServerUrl());
        $version = $cache->get($cacheKey);
        if (!is_array($version)) {
            try {
                $answer = $this->request('GET', '/server/version', ['anonymous' => true, 'timeout' => self::LOOKUP_TIMEOUT]);
            } catch (\Exception $e) {
                $answer = [];
            }
            if (isset($answer['major'], $answer['minor'])) {
                $version = ['major' => (int)$answer['major'], 'minor' => (int)$answer['minor']];
                $cache->set($cacheKey, $version, self::SERVER_VERSION_CACHE_TTL);
            } else {
                // Unknown (blocked, failing or too old to say): remember that for a
                // while, so each search does not wait for the version again.
                $version = ['unknown' => true];
                $cache->set($cacheKey, $version, self::INCOMPLETE_CACHE_TTL);
            }
        }
        if (!isset($version['major'], $version['minor'])) {
            return false;
        }
        return $version['major'] > 3 || ($version['major'] === 3 && $version['minor'] >= 2);
    }

    /** Filters in the classic (flat) request shape, understood by Immich v2 and v3. */
    private function buildFlatSearchFilters(array $f): array {
        $body = [];
        if (!empty($f['personIds'])) {
            $body['personIds'] = array_values($f['personIds']);
        }
        if (!empty($f['takenAfter'])) {
            $body['takenAfter'] = $f['takenAfter'];
        }
        if (!empty($f['takenBefore'])) {
            // takenBefore is exclusive here, but Immich's flat field compares with <=,
            // so a photo taken exactly at the end (e.g. a scan dated midnight) would match.
            $body['takenBefore'] = self::oneMillisecondBefore((string)$f['takenBefore']);
        }
        if (!empty($f['albumId'])) {
            $body['albumIds'] = [$f['albumId']];
        }
        if (!empty($f['tagId'])) {
            $body['tagIds'] = [$f['tagId']];
        }
        if (!empty($f['folder'])) {
            // only /search/metadata knows this flat field
            $body['originalPath'] = self::escapeLike($f['folder']);
        }
        foreach (['ocr', 'make', 'model', 'type', 'country', 'state', 'city'] as $key) {
            if (!empty($f[$key])) {
                $body[$key] = $f[$key];
            }
        }
        return $body;
    }

    /** The instant 1 ms before an ISO-8601 instant, in UTC; unparsable values are kept. */
    private static function oneMillisecondBefore(string $instant): string {
        try {
            $date = new \DateTimeImmutable($instant);
        } catch (\Exception $e) {
            return $instant;
        }
        return $date->setTimezone(new \DateTimeZone('UTC'))->modify('-1 millisecond')->format('Y-m-d\\TH:i:s.v\\Z');
    }

    /** Filters in Immich's newer `filter` request shape (v3.2+). */
    private function buildSearchFilter(array $f): array {
        $filter = ['visibility' => ['eq' => 'timeline']];
        if (!empty($f['personIds'])) {
            $filter['personIds'] = ['all' => array_values($f['personIds'])];
        }
        $takenAt = [];
        if (!empty($f['takenAfter'])) {
            $takenAt['gte'] = $f['takenAfter'];
        }
        if (!empty($f['takenBefore'])) {
            $takenAt['lt'] = $f['takenBefore'];
        }
        if ($takenAt !== []) {
            $filter['takenAt'] = $takenAt;
        }
        if (!empty($f['albumId'])) {
            $filter['albumIds'] = ['any' => [$f['albumId']]];
        }
        if (!empty($f['tagId'])) {
            $filter['tagIds'] = ['any' => [$f['tagId']]];
        }
        if (!empty($f['folder'])) {
            $filter['originalPath'] = ['like' => self::escapeLike($f['folder'])];
        }
        if (!empty($f['ocr'])) {
            $filter['ocr'] = ['matches' => $f['ocr']];
        }
        foreach (['make', 'model', 'type', 'country', 'state', 'city'] as $key) {
            if (!empty($f[$key])) {
                $filter[$key] = ['eq' => $f[$key]];
            }
        }
        return $filter;
    }

    /**
     * Camera make/model pairs of the photos the user can see (own and partner-shared),
     * for the camera filter of the search. Cached per user; a make whose models
     * cannot be loaded is skipped instead of failing the whole list.
     *
     * Immich has one request per make, so the lookups are bounded: each has a short
     * timeout, and after MAX_CAMERA_MAKES makes or CAMERAS_TIME_BUDGET seconds the
     * rest is skipped. An incomplete list is cached for a few minutes, so opening
     * the filters again does not repeat the whole chain.
     *
     * @return list<array{make: string, model: string}>
     */
    public function getCameras(): array {
        $cache = $this->cacheFactory->createLocal(Application::APP_ID);
        $cacheKey = 'cameras_' . $this->getUserId() . '_' . md5($this->getServerUrl());
        $cached = $cache->get($cacheKey);
        if (is_array($cached)) {
            return $cached;
        }
        $cameras = [];
        $complete = true;
        $makes = $this->request('GET', '/search/suggestions', ['query' => ['type' => 'camera-make']]);
        $makes = array_values(array_filter((array)$makes, 'is_string'));
        if (count($makes) > self::MAX_CAMERA_MAKES) {
            $makes = array_slice($makes, 0, self::MAX_CAMERA_MAKES);
            $complete = false;
        }
        $deadline = microtime(true) + self::CAMERAS_TIME_BUDGET;
        foreach ($makes as $make) {
            if (microtime(true) > $deadline) {
                $complete = false;
                break;
            }
            try {
                $models = $this->request('GET', '/search/suggestions', [
                    'query'   => ['type' => 'camera-model', 'make' => $make],
                    'timeout' => self::LOOKUP_TIMEOUT,
                ]);
            } catch (\Exception $e) {
                $complete = false;
                continue;
            }
            foreach (array_filter((array)$models, 'is_string') as $model) {
                $cameras[] = ['make' => $make, 'model' => $model];
            }
        }
        usort($cameras, static fn(array $a, array $b): int => strcasecmp($a['make'] . ' ' . $a['model'], $b['make'] . ' ' . $b['model']));
        $cache->set($cacheKey, $cameras, $complete ? self::CAMERAS_CACHE_TTL : self::INCOMPLETE_CACHE_TTL);
        return $cameras;
    }

    /**
     * The places of the photos the user can see (own and partner-shared), for the
     * place filter of the search: each country, each region in it and each town
     * ({country, state, city}, '' for the levels below; a town without a region
     * has state ''). Built from Immich's suggestions (one request per country and
     * per region) and bounded and cached like the cameras: each lookup has a short
     * timeout, after CAMERAS_TIME_BUDGET seconds the rest is skipped, and an
     * incomplete list is cached for a few minutes.
     *
     * @return list<array{country: string, state: string, city: string}>
     */
    public function getPlaces(): array {
        $cache = $this->cacheFactory->createLocal(Application::APP_ID);
        $cacheKey = 'places_' . $this->getUserId() . '_' . md5($this->getServerUrl());
        $cached = $cache->get($cacheKey);
        if (is_array($cached)) {
            return $cached;
        }
        $suggest = fn(array $query): array => array_values(array_filter(
            (array)$this->request('GET', '/search/suggestions', ['query' => $query, 'timeout' => self::LOOKUP_TIMEOUT]),
            static fn($v): bool => is_string($v) && $v !== ''
        ));
        $places = [];
        $complete = true;
        $deadline = microtime(true) + self::CAMERAS_TIME_BUDGET;
        foreach ($suggest(['type' => 'country']) as $country) {
            $places[] = ['country' => $country, 'state' => '', 'city' => ''];
            if (microtime(true) > $deadline) {
                $complete = false; // the countries are all there, their regions and towns not
                continue;
            }
            try {
                $inRegions = [];
                foreach ($suggest(['type' => 'state', 'country' => $country]) as $state) {
                    $places[] = ['country' => $country, 'state' => $state, 'city' => ''];
                    if (microtime(true) > $deadline) {
                        $complete = false;
                        continue;
                    }
                    foreach ($suggest(['type' => 'city', 'country' => $country, 'state' => $state]) as $city) {
                        $places[] = ['country' => $country, 'state' => $state, 'city' => $city];
                        $inRegions[$city] = true;
                    }
                }
                // towns without a region
                foreach ($suggest(['type' => 'city', 'country' => $country]) as $city) {
                    if (!isset($inRegions[$city])) {
                        $places[] = ['country' => $country, 'state' => '', 'city' => $city];
                    }
                }
            } catch (\Exception $e) {
                $complete = false;
            }
        }
        $cache->set($cacheKey, $places, $complete ? self::CAMERAS_CACHE_TTL : self::INCOMPLETE_CACHE_TTL);
        return $places;
    }

    // ---- Explore ----

    public function getExplore(): array {
        // GET /map/markers is stable in both v2 and v3 (history: added v1, stable v2).
        // Response shape: [{id, lat, lon, city, state, country}, …] – unchanged in v3.
        //
        // GET /search/explore was considered but only returns `exifInfo.city` and
        // `createdAt` sections. The `createdAt` items are not geographic and break
        // the place-detail routing in ExploreView.vue, so we keep the map-markers
        // approach which provides proper city + country sections.
        try {
            $markers = $this->request('GET', '/map/markers', [
                'query' => ['isArchived' => 'false'],
            ]);

            if (!is_array($markers) || empty($markers)) {
                return [];
            }

            $cities    = [];
            $countries = [];

            foreach ($markers as $marker) {
                $id      = $marker['id']      ?? null;
                $city    = $marker['city']    ?? null;
                $country = $marker['country'] ?? null;

                if (!$id) {
                    continue;
                }

                if ($city !== null && $city !== '' && !isset($cities[$city])) {
                    $cities[$city] = ['value' => $city, 'data' => ['id' => $id]];
                }
                if ($country !== null && $country !== '' && !isset($countries[$country])) {
                    $countries[$country] = ['value' => $country, 'data' => ['id' => $id]];
                }
            }

            $result = [];
            if (!empty($cities)) {
                $result[] = ['fieldName' => 'exifInfo.city', 'items' => array_values($cities)];
            }
            if (!empty($countries)) {
                $result[] = ['fieldName' => 'exifInfo.country', 'items' => array_values($countries)];
            }

            return $result;
        } catch (\Exception $e) {
            $this->logger->warning('Immich /map/markers request failed: ' . $e->getMessage(), [
                'app' => Application::APP_ID,
            ]);
            return [];
        }
    }

    // ---- Folders ----

    /**
     * Returns all unique folder paths that contain at least one asset.
     * Result is cached per user for UNIQUE_PATHS_CACHE_TTL seconds to avoid
     * fetching potentially large lists on every folder navigation request.
     * Example result: ["/DCIM/Camera", "/DCIM/WhatsApp", "/Photos/2024"]
     */
    public function getUniqueFolderPaths(): array {
        $cache    = $this->cacheFactory->createLocal(Application::APP_ID);
        $cacheKey = 'unique_paths_' . $this->getUserId() . '_' . md5($this->getServerUrl());
        $cached   = $cache->get($cacheKey);
        if (is_array($cached)) {
            return $cached;
        }
        $result = $this->request('GET', '/view/folder/unique-paths');
        $paths  = is_array($result) ? $result : [];
        $cache->set($cacheKey, $paths, self::UNIQUE_PATHS_CACHE_TTL);
        return $paths;
    }

    /**
     * Returns all assets whose original path matches $path exactly.
     */
    public function getFolderAssets(string $path): array {
        $result = $this->request('GET', '/view/folder', ['query' => ['path' => $path]]);
        return is_array($result) ? $result : [];
    }

    // ---- Locked Folder ----

    /** Which sign-ins the Immich server offers: ['passwordLogin' => bool, 'oauth' => bool, ...]. */
    public function getServerFeatures(): array {
        return $this->request('GET', '/server/features', ['anonymous' => true]);
    }

    /** Signs in with e-mail and password; the new session's token. */
    public function login(string $email, string $password): string {
        $result = $this->request('POST', '/auth/login', [
            'anonymous' => true,
            'body' => ['email' => $email, 'password' => $password],
        ]);
        return $this->accessToken($result);
    }

    /** The identity provider's URL that starts an OAuth sign-in (PKCE). */
    public function oauthAuthorize(string $redirectUri, string $state, string $codeChallenge): string {
        $result = $this->request('POST', '/oauth/authorize', [
            'anonymous' => true,
            'body' => ['redirectUri' => $redirectUri, 'state' => $state, 'codeChallenge' => $codeChallenge],
        ]);
        if (!is_string($result['url'] ?? null) || $result['url'] === '') {
            throw new \RuntimeException('Immich did not return an OAuth URL');
        }
        return $result['url'];
    }

    /** Completes an OAuth sign-in from the URL the identity provider redirected to; the session's token. */
    public function oauthCallback(string $url, string $state, string $codeVerifier): string {
        $result = $this->request('POST', '/oauth/callback', [
            'anonymous' => true,
            'body' => ['url' => $url, 'state' => $state, 'codeVerifier' => $codeVerifier],
        ]);
        return $this->accessToken($result);
    }

    private function accessToken(array $loginResponse): string {
        $token = $loginResponse['accessToken'] ?? null;
        if (!is_string($token) || $token === '') {
            throw new \RuntimeException('Immich did not return a session');
        }
        return $token;
    }

    /** The API key's own entry (its id); needs no permission, unlike /users/me. */
    public function getApiKeyInfo(): array {
        return $this->request('GET', '/api-keys/me');
    }

    /** The account's API keys (a session may list them). */
    public function getApiKeys(): array {
        return $this->request('GET', '/api-keys');
    }

    /** The session's state: ['pinCode' => bool, 'isElevated' => bool, 'pinExpiresAt' => ?string, ...]. */
    public function getAuthStatus(): array {
        return $this->request('GET', '/auth/status');
    }

    /** Opens the Locked Folder for this session (15 minutes, extended while used). */
    public function unlockSession(string $pinCode): void {
        $this->request('POST', '/auth/session/unlock', ['body' => ['pinCode' => $pinCode]]);
    }

    public function lockSession(): void {
        $this->request('POST', '/auth/session/lock');
    }

    /**
     * A new session of the same account, made from this one without credentials (Immich deletes it
     * with its parent): the Locked Folder's for one browser, from the account's sign-in.
     */
    public function createChildSession(): string {
        // Listed in Immich's devices as the sign-in it is made from (SESSION_DEVICE) shows.
        $result = $this->request('POST', '/sessions', [
            'body' => ['deviceOS' => 'integration_immich', 'deviceType' => 'Nextcloud'],
        ]);
        $token = $result['token'] ?? null;
        if (!is_string($token) || $token === '') {
            throw new \RuntimeException('Immich did not return a session');
        }
        return $token;
    }

    /** Ends this session in Immich (it leaves the person's list of devices). */
    public function logout(): void {
        $this->request('POST', '/auth/logout');
    }

    // ---- Upload ----

    public function uploadAsset(
        mixed $fileContent,
        string $fileName,
        string $mimeType,
        string $createdAt,
        string $modifiedAt,
        string $visibility = 'timeline',
    ): array {
        $client = $this->clientService->newClient();
        $url = $this->getServerUrl() . '/api/assets';

        $multipart = [
            ['name' => 'assetData', 'contents' => $fileContent, 'filename' => $fileName, 'headers' => ['Content-Type' => $mimeType]],
            ['name' => 'fileCreatedAt', 'contents' => $createdAt],
            ['name' => 'fileModifiedAt', 'contents' => $modifiedAt],
            // v2 required deviceAssetId and deviceId; v3 removed them from its DTO but
            // uses Zod without `.strict()`, so unknown multipart fields are silently
            // stripped rather than rejected. Sending them is therefore safe on v3 too —
            // no version detection needed.
            ['name' => 'deviceAssetId', 'contents' => $fileName . '-' . bin2hex(random_bytes(8))],
            ['name' => 'deviceId',      'contents' => 'nextcloud-integration'],
        ];
        // Straight into the archive or the Locked Folder; the latter needs no PIN to upload.
        if ($visibility !== 'timeline') {
            $multipart[] = ['name' => 'visibility', 'contents' => $visibility];
        }

        try {
            $response = $client->post($url, [
                'headers' => $this->authHeaders() + [
                    'Accept'    => 'application/json',
                ],
                'multipart'   => $multipart,
                'http_errors' => false,
                'timeout'     => 60,
            ]);
        } catch (\Exception $e) {
            $this->logger->error('Immich upload transport error: ' . $e->getMessage(), [
                'app'       => Application::APP_ID,
                'exception' => $e,
            ]);
            throw $e;
        }

        $statusCode = $response->getStatusCode();
        if ($statusCode < 200 || $statusCode >= 300) {
            $body = (string) $response->getBody();
            $this->logger->error('Immich upload returned HTTP ' . $statusCode, [
                'app'          => Application::APP_ID,
                'responseBody' => $body,
            ]);
            throw new \RuntimeException('Immich upload failed: HTTP ' . $statusCode);
        }

        $decoded = json_decode($response->getBody(), true);
        return is_array($decoded) ? $decoded : ['status' => 'unknown', 'raw' => (string)$response->getBody()];
    }

    // ---- HTTP helpers ----

    private function request(string $method, string $endpoint, array $options = []): array {
        $client = $this->clientService->newClient();
        $url = $this->getServerUrl() . '/api' . $endpoint;
        if (isset($options['query']) && !empty($options['query'])) {
            $url .= '?' . http_build_query($options['query']);
        }

        $requestOptions = [
            // Sign-in calls (login, OAuth) go without any credentials.
            'headers' => (empty($options['anonymous']) ? $this->authHeaders() : self::SESSION_DEVICE) + [
                'Accept' => 'application/json',
            ],
            // Prevent the worker from hanging indefinitely if Immich is slow or
            // unresponsive. 60 s should be generous even for large timeline buckets.
            'timeout' => (int)($options['timeout'] ?? 60),
            // Do not throw exceptions for 4xx/5xx — we handle status codes ourselves.
            'http_errors' => false,
        ];

        if (isset($options['body'])) {
            $requestOptions['body'] = json_encode($options['body']);
            $requestOptions['headers']['Content-Type'] = 'application/json';
        }

        try {
            $response = match (strtoupper($method)) {
                'GET' => $client->get($url, $requestOptions),
                'POST' => $client->post($url, $requestOptions),
                'PUT' => $client->put($url, $requestOptions),
                'PATCH' => $client->patch($url, $requestOptions),
                'DELETE' => $client->delete($url, $requestOptions),
                default => throw new \InvalidArgumentException('Unsupported HTTP method: ' . $method),
            };

            $statusCode = $response->getStatusCode();

            // 403 means the API key lacks the required permission for this endpoint.
            // Return an empty result instead of throwing so the UI shows empty content
            // rather than a generic 500 error. A warning is logged to help with debugging.
            if ($statusCode === 403) {
                $this->logger->warning('Immich API returned 403 for ' . $endpoint . ' — API key may be missing required permissions.', [
                    'app'      => Application::APP_ID,
                    'endpoint' => $endpoint,
                    'method'   => $method,
                ]);
                return [];
            }

            // For other non-2xx responses, log and throw so callers can handle them.
            if ($statusCode < 200 || $statusCode >= 300) {
                $responseBody = (string)$response->getBody();
                $this->logger->error('Immich API returned HTTP ' . $statusCode . ' for ' . $endpoint, [
                    'app'      => Application::APP_ID,
                    'endpoint' => $endpoint,
                    'method'   => $method,
                    'query'    => $options['query'] ?? [],
                    'responseBody' => substr($responseBody, 0, 2000),
                ]);
                $message = json_decode($responseBody, true)['message'] ?? '';
                throw new ImmichHttpException($statusCode, is_string($message) ? $message : '');
            }

            $body = $response->getBody();
            $decoded = json_decode($body, true);
            return $decoded ?? [];
        } catch (\Exception $e) {
            $this->logger->error('Immich API request failed: ' . $e->getMessage(), [
                'app'      => Application::APP_ID,
                'endpoint' => $endpoint,
                'method'   => $method,
                'url'      => $url,
            ]);
            throw $e;
        }
    }

    private function requestBinary(string $endpoint): array {
        $client = $this->clientService->newClient();
        $url = $this->getServerUrl() . '/api' . $endpoint;

        try {
            $response = $client->get($url, [
                'headers'     => $this->authHeaders(),
                'timeout'     => 60,
                'http_errors' => false,
            ]);
        } catch (\Exception $e) {
            $this->logger->error('Immich binary request failed: ' . $e->getMessage(), [
                'app'      => Application::APP_ID,
                'endpoint' => $endpoint,
            ]);
            throw $e;
        }

        $statusCode = $response->getStatusCode();
        if ($statusCode < 200 || $statusCode >= 300) {
            $this->logger->error('Immich binary request returned HTTP ' . $statusCode . ' for ' . $endpoint, [
                'app'      => Application::APP_ID,
                'endpoint' => $endpoint,
            ]);
            throw new ImmichHttpException($statusCode);
        }

        return [
            'body'        => $response->getBody(),
            'contentType' => $response->getHeader('Content-Type'),
        ];
    }

    private function requestBinaryPost(string $endpoint, array $body): array {
        $client = $this->clientService->newClient();
        $url = $this->getServerUrl() . '/api' . $endpoint;

        try {
            $response = $client->post($url, [
                'headers' => $this->authHeaders() + [
                    'Content-Type' => 'application/json',
                    'Accept'       => 'application/octet-stream',
                ],
                'body'        => json_encode($body),
                'http_errors' => false,
            ]);
        } catch (\Exception $e) {
            $this->logger->error('Immich binary POST request failed: ' . $e->getMessage(), [
                'app'      => Application::APP_ID,
                'endpoint' => $endpoint,
            ]);
            throw $e;
        }

        $statusCode = $response->getStatusCode();
        if ($statusCode < 200 || $statusCode >= 300) {
            $this->logger->error('Immich binary POST request returned HTTP ' . $statusCode . ' for ' . $endpoint, [
                'app'      => Application::APP_ID,
                'endpoint' => $endpoint,
            ]);
            throw new ImmichHttpException($statusCode);
        }

        return [
            'body'        => $response->getBody(),
            'contentType' => $response->getHeader('Content-Type') ?: 'application/zip',
        ];
    }
}
