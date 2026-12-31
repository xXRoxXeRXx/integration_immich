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
    /**
     * Key in the app's array in config.php (only an administrator can set it): Immich servers that
     * may be reached on a private or local address although allow_local_remote_servers is off.
     */
    private const SYSTEM_ALLOW_LOCAL = 'httpclient.allowlocal';

    /** Regex for a canonical UUID v4 string. */
    public const UUID_PATTERN = '/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i';

    /** Where an asset is shown: the timeline, the archive, or the Locked Folder (PIN). */
    public const VISIBILITIES = ['timeline', 'archive', 'locked'];

    /** Allowed Immich shared-link types. */
    public const SHARED_LINK_TYPES = ['ALBUM', 'INDIVIDUAL'];

    /** Allowed URL slug characters for Immich shared links (/s/<slug>). */
    public const SHARED_LINK_SLUG_PATTERN = '/^[a-zA-Z0-9_-]{1,100}$/';

    /** Allowed member roles when sharing an album with another Immich user. */
    public const ALBUM_USER_ROLES = ['viewer', 'editor'];

    /** Strict 6-digit hex color for Immich tags (e.g. #3b82f6). */
    public const TAG_HEX_COLOR_PATTERN = '/^#[0-9a-fA-F]{6}$/';

    /** Maximum length of a hierarchical tag path (e.g. Travel/2025/Japan). */
    public const MAX_TAG_PATH_LENGTH = 255;

    /** Maximum length of a single tag segment name. */
    public const MAX_TAG_NAME_LENGTH = 100;

    /** Maximum number of tag paths in a single upsert request. */
    public const MAX_UPSERT_TAGS = 100;

    /** TTL (seconds) for caching Immich's externalDomain per server URL. */
    private const EXTERNAL_DOMAIN_CACHE_TTL = 300;

    /** Max monthly buckets fetched in a single bulk person-assets request (~2 years). */
    private const MAX_PERSON_BUCKETS = 24;

    /** Results per page for the free-text (smart) search. */
    public const SMART_SEARCH_PAGE_SIZE = 100;

    /** Max people that can be combined in one search. */
    public const SMART_SEARCH_MAX_PEOPLE = 10;

    /** Max assets in a single ZIP download request (matches frontend bulkGuardrails.js). */
    public const MAX_DOWNLOAD_ASSETS = 250;

    /** Max assets in a single bulk mutation or save request (matches frontend bulkGuardrails.js). */
    public const MAX_BATCH_ASSETS = 500;

    /** Shown in Immich's list of the person's devices for the Locked Folder's session. */
    private const SESSION_DEVICE = ['devicemodel' => 'Nextcloud', 'devicetype' => 'integration_immich', 'User-Agent' => 'Nextcloud integration_immich'];

    /** An Immich session token used instead of the API key (the Locked Folder), or null. */
    private ?string $sessionToken = null;

    /** The server to talk to instead of the configured one (a sign-in before it is saved), or null. */
    private ?string $serverUrlOverride = null;

    /** Whether an invalid default_server_url was already logged in this request. */
    private bool $defaultServerUrlWarned = false;

    /** TTL (seconds) for caching /view/folder/unique-paths per user. */
    private const UNIQUE_PATHS_CACHE_TTL = 300;
    /** TTL (seconds) for caching per-user tag write capabilities. */
    private const TAG_CAPABILITIES_CACHE_TTL = 300;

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
        return rtrim(
            $this->config->getUserValue($this->getUserId(), Application::APP_ID, self::CONFIG_SERVER_URL, ''),
            '/'
        );
    }

    public function getApiKey(): string {
        $stored = $this->config->getUserValue($this->getUserId(), Application::APP_ID, self::CONFIG_API_KEY, '');
        if ($stored === '') {
            return '';
        }
        try {
            return $this->crypto->decrypt($stored);
        } catch (\Exception $e) {
            // A key saved before 1.0.2 (plaintext) or encrypted with another instance secret:
            // treat it as not set, so the user is asked to enter it again.
            $this->logger->warning('The Immich API key could not be decrypted and is treated as not set. Save the key again in the personal settings.', [
                'app' => Application::APP_ID,
                'exception' => $e,
            ]);
            return '';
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
        // The API key belongs to the configured server: a clone for another server never sends it.
        if ($this->serverUrlOverride !== null && $this->serverUrlOverride !== $this->storedServerUrl()) {
            return [];
        }
        return ['x-api-key' => $this->getApiKey()];
    }

    /** The configured server URL, also on a clone for another server. */
    private function storedServerUrl(): string {
        return rtrim(
            $this->config->getUserValue($this->getUserId(), Application::APP_ID, self::CONFIG_SERVER_URL, ''),
            '/'
        );
    }

    /** The account's sign-in as stored: ['server' => ..., 'email' => ..., 'token' => (encrypted)], or null. */
    private function storedAccount(): ?array {
        $stored = json_decode(
            $this->config->getUserValue($this->getUserId(), Application::APP_ID, self::CONFIG_ACCOUNT, ''),
            true
        );
        return is_array($stored) && is_string($stored['token'] ?? null) ? $stored : null;
    }

    /**
     * The session token of the person's Immich account, used instead of the API key; '' when they
     * have not signed in, or signed in to another server than the configured one.
     */
    public function getAccountToken(): string {
        $stored = $this->storedAccount();
        if ($stored === null || ($stored['server'] ?? null) !== $this->getServerUrl()) {
            return '';
        }
        try {
            return $this->crypto->decrypt($stored['token']);
        } catch (\Exception $e) {
            return '';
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
        $this->config->setUserValue($this->getUserId(), Application::APP_ID, self::CONFIG_ACCOUNT, json_encode([
            'server' => $serverUrl,
            'email' => (string)($me['email'] ?? ''),
            'token' => $this->crypto->encrypt($token),
        ]));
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
        // '/api/...' is appended to the URL: credentials, a query or a fragment in it would change the requests.
        if (isset($parsed['user']) || isset($parsed['pass']) || isset($parsed['query']) || isset($parsed['fragment'])) {
            throw new \InvalidArgumentException('Invalid server URL: must not contain credentials, a query or a fragment');
        }
    }

    public function setServerUrl(string $url): void {
        $url = rtrim($url, '/');
        $this->checkServerUrl($url);
        $this->config->setUserValue($this->getUserId(), Application::APP_ID, self::CONFIG_SERVER_URL, $url);
    }

    public function setApiKey(string $key): void {
        $encrypted = $this->crypto->encrypt($key);
        $this->config->setUserValue($this->getUserId(), Application::APP_ID, self::CONFIG_API_KEY, $encrypted);
    }

    public function clearApiKey(): void {
        $this->config->deleteUserValue($this->getUserId(), Application::APP_ID, self::CONFIG_API_KEY);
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
     * Whether an administrator allows requests to $url on a private or local address, without
     * turning off Nextcloud's protection for everything else (allow_local_remote_servers). Set in
     * config.php, under 'integration_immich' => ['httpclient.allowlocal' => ...]:
     * - true: for the server in the app value default_server_url only;
     * - a URL or a list of URLs: for those servers.
     * Matched by scheme, host and port. The server URL is each person's own setting, so a plain
     * true for every server would let anyone make Nextcloud request internal addresses.
     */
    public function isLocalAccessAllowed(string $url): bool {
        $appConfig = $this->config->getSystemValue(Application::APP_ID, []);
        $setting = is_array($appConfig) ? ($appConfig[self::SYSTEM_ALLOW_LOCAL] ?? false) : false;
        if ($setting === true || $setting === 'true' || $setting === '1' || $setting === 1) {
            $trusted = [$this->getDefaultServerUrl()];
        } elseif (is_string($setting)) {
            $trusted = [$setting];
        } elseif (is_array($setting)) {
            $trusted = array_filter($setting, 'is_string');
        } else {
            return false;
        }

        $origin = self::origin($url);
        if ($origin === null) {
            return false;
        }
        foreach ($trusted as $trustedUrl) {
            if (self::origin(trim($trustedUrl)) === $origin) {
                return true;
            }
        }
        return false;
    }

    /** 'scheme://host:port' of an http(s) URL, lower case and with the default port filled in; null if it is none. */
    private static function origin(string $url): ?string {
        $parsed = parse_url($url);
        $scheme = strtolower((string)($parsed['scheme'] ?? ''));
        $host = strtolower((string)($parsed['host'] ?? ''));
        if (!in_array($scheme, ['http', 'https'], true) || $host === '') {
            return null;
        }
        $port = (int)($parsed['port'] ?? ($scheme === 'https' ? 443 : 80));
        return $scheme . '://' . $host . ':' . $port;
    }

    /** $options for a request to $url, with the exception of isLocalAccessAllowed() where it applies. */
    private function clientOptions(string $url, array $options): array {
        if ($this->isLocalAccessAllowed($url)) {
            // Honored by Nextcloud's HTTP client for this request, including its DNS pinning.
            $options['nextcloud']['allow_local_address'] = true;
        }
        return $options;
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
        'albumUser.create',
        'albumUser.update',
        'albumUser.delete',
        'person.read',
        'partner.read',
        'map.read',
        'memory.read',
        'folder.read',
        'tag.read',
        'stack.read',
        'stack.create',
        'stack.update',
        'stack.delete',
        'sharedLink.read',
        'sharedLink.create',
        'sharedLink.update',
        'sharedLink.delete',
        'user.read',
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
        try {
            $this->checkServerUrl($serverUrl);
        } catch (\InvalidArgumentException $e) {
            return ['success' => false, 'error' => $e->getMessage()];
        }
        $client = $this->clientService->newClient();
        $url = rtrim($serverUrl, '/') . '/api/auth/validateToken';

        try {
            $response = $client->post($url, $this->clientOptions($url, [
                'headers' => [
                    'x-api-key' => $apiKey,
                    'Accept'    => 'application/json',
                ],
                'http_errors' => false,
                'timeout'     => 60,
            ]));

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

    /**
     * The memories Immich shows on a day ("on this day", since 3.3 also birthdays), with their assets.
     *
     * @param string $date YYYY-MM-DD
     * @throws ImmichHttpException with status 403 when the API key lacks memory.read
     */
    public function getMemories(string $date): array {
        // `for` is a plain date, except in 3.0.0 to 3.0.2, which accept only a date with a time
        $version = $this->serverVersion();
        if ($version !== null && $version['major'] === 3 && $version['minor'] === 0 && $version['patch'] <= 2) {
            $date .= 'T00:00:00.000Z';
        }
        return $this->request('GET', '/memories', ['query' => ['for' => $date], 'throw_forbidden' => true]);
    }

    private function buildTimelineQuery(?string $personId, ?string $albumId, bool $isFavorite, ?string $userId, bool $withPartners, ?string $visibility, ?string $timeBucket = null, bool $isTrashed = false): array {
        // Immich's current timeline API infers bucket grouping and rejects the legacy `size` query parameter.
        $query = [];
        if ($timeBucket !== null) {
            $query['timeBucket'] = $timeBucket;
        }
        // null: Immich's default, the timeline and the archive
        if ($visibility !== null) {
            $query['visibility'] = $visibility;
        }
        if ($isTrashed) {
            // Without withStacked, which hides all but the primary asset of a stack.
            $query['isTrashed'] = 'true';
        } else {
            $query['withStacked'] = 'true';
        }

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

    public function getTimelineBuckets(string $size = 'MONTH', ?string $personId = null, ?string $albumId = null, ?string $assetType = null, bool $isFavorite = false, ?string $userId = null, bool $withPartners = false, ?string $visibility = 'timeline', bool $isTrashed = false): array {
        $query = $this->buildTimelineQuery($personId, $albumId, $isFavorite, $userId, $withPartners, $visibility, null, $isTrashed);
        return $this->request('GET', '/timeline/buckets', ['query' => $query]);
    }

    public function getTimelineBucket(string $timeBucket, string $size = 'MONTH', ?string $personId = null, ?string $albumId = null, ?string $assetType = null, bool $isFavorite = false, ?string $userId = null, bool $withPartners = false, ?string $visibility = 'timeline', bool $isTrashed = false): array {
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

    /**
     * Fetch a single stack and its member assets by stack UUID.
     *
     * @throws ImmichHttpException with status 403 when the API key lacks stack.read
     */
    public function getStack(string $id): array {
        return $this->request('GET', '/stacks/' . $id, ['throw_forbidden' => true]);
    }

    /**
     * Create a stack from at least two asset UUIDs. The first asset becomes primary.
     *
     * @param list<string> $assetIds
     * @throws ImmichHttpException with status 403 when the API key lacks stack.create
     */
    public function createStack(array $assetIds): array {
        return $this->request('POST', '/stacks', [
            'body' => ['assetIds' => array_values($assetIds)],
            'throw_forbidden' => true,
        ]);
    }

    /**
     * Update a stack's primary (cover) asset.
     * Immich requires PUT /stacks/{id} (not PATCH).
     *
     * @throws ImmichHttpException with status 403 when the API key lacks stack.update
     */
    public function updateStack(string $id, string $primaryAssetId): array {
        return $this->request('PUT', '/stacks/' . $id, [
            'body' => ['primaryAssetId' => $primaryAssetId],
            'throw_forbidden' => true,
        ]);
    }

    /**
     * Detach a single asset from a stack without dissolving the remaining stack.
     *
     * @throws ImmichHttpException with status 403 when the API key lacks stack.update
     */
    public function removeStackAsset(string $id, string $assetId): array {
        return $this->request('DELETE', '/stacks/' . $id . '/assets/' . $assetId, [
            'throw_forbidden' => true,
        ]);
    }

    /**
     * Dissolve a stack while keeping all member assets intact.
     *
     * @throws ImmichHttpException with status 403 when the API key lacks stack.delete
     */
    public function deleteStack(string $id): array {
        return $this->request('DELETE', '/stacks/' . $id, [
            'throw_forbidden' => true,
        ]);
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
            $response = $client->get($url, $this->clientOptions($url, [
                'headers' => $headers,
                'http_errors' => false,
            ]));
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

    // ---- Sharing (public links & internal album users) ----

    /**
     * Resolves the public base URL used to build share links (/s/<slug> or /share/<key>).
     * Prefers Immich's configured externalDomain (cached per server URL) and falls back
     * to the configured server_url. Always validates http:// or https://.
     */
    public function getPublicBaseUrl(): string {
        $externalDomain = $this->getExternalDomain();
        if ($externalDomain !== '') {
            return $externalDomain;
        }
        $fallback = $this->getServerUrl();
        return self::isValidPublicBaseUrl($fallback) ? $fallback : '';
    }

    /**
     * Reads Immich's configured externalDomain from GET /public/config (Immich 3.2+)
     * with fallback to GET /server/config (Immich v2 and v3 < 3.2), cached per server URL.
     */
    private function getExternalDomain(): string {
        $serverUrl = $this->getServerUrl();
        if ($serverUrl === '') {
            return '';
        }

        $cache = $this->cacheFactory->createLocal(Application::APP_ID);
        $cacheKey = 'external_domain_' . md5($serverUrl);
        $cached = $cache->get($cacheKey);
        if (is_array($cached) && array_key_exists('url', $cached) && is_string($cached['url'])) {
            return $cached['url'];
        }

        $rawDomain = null;
        $fetched = false;

        if ($this->serverSupportsPublicConfig()) {
            try {
                $config = $this->request('GET', '/public/config', ['anonymous' => true, 'timeout' => self::LOOKUP_TIMEOUT]);
                $fetched = true;
                if (array_key_exists('externalDomain', $config) && is_string($config['externalDomain'])) {
                    $rawDomain = $config['externalDomain'];
                } elseif (isset($config['server']) && is_array($config['server'])
                    && array_key_exists('externalDomain', $config['server'])
                    && is_string($config['server']['externalDomain'])) {
                    $rawDomain = $config['server']['externalDomain'];
                }
            } catch (\Exception $e) {
                $this->logger->info('Immich public config could not be read for externalDomain, falling back to /server/config: ' . $e->getMessage(), [
                    'app' => Application::APP_ID,
                ]);
            }
        }

        if ($rawDomain === null) {
            try {
                $config = $this->request('GET', '/server/config', ['anonymous' => true, 'timeout' => self::LOOKUP_TIMEOUT]);
                $fetched = true;
                if (array_key_exists('externalDomain', $config) && is_string($config['externalDomain'])) {
                    $rawDomain = $config['externalDomain'];
                }
            } catch (\Exception $e) {
                $this->logger->info('Immich server config could not be read for externalDomain: ' . $e->getMessage(), [
                    'app' => Application::APP_ID,
                ]);
            }
        }

        $validUrl = '';
        if (is_string($rawDomain)) {
            $trimmed = rtrim(trim($rawDomain), '/');
            if ($trimmed !== '' && self::isValidPublicBaseUrl($trimmed)) {
                $validUrl = $trimmed;
            }
        }

        $cache->set(
            $cacheKey,
            ['url' => $validUrl],
            $fetched ? self::EXTERNAL_DOMAIN_CACHE_TTL : self::INCOMPLETE_CACHE_TTL
        );

        return $validUrl;
    }

    private static function isValidPublicBaseUrl(string $url): bool {
        if ($url === '') {
            return false;
        }
        $parsed = parse_url($url);
        if (!is_array($parsed)) {
            return false;
        }
        $scheme = strtolower((string)($parsed['scheme'] ?? ''));
        if (!in_array($scheme, ['http', 'https'], true) || empty($parsed['host'])) {
            return false;
        }
        if (isset($parsed['user']) || isset($parsed['pass']) || isset($parsed['query']) || isset($parsed['fragment'])) {
            return false;
        }
        return true;
    }

    /**
     * Lists all public shared links owned by the authenticated Immich user.
     *
     * @throws ImmichHttpException with status 403 when the API key lacks sharedLink.read
     */
    public function getSharedLinks(?string $albumId = null): array {
        $options = ['throw_forbidden' => true];
        if ($albumId !== null && $albumId !== '') {
            if (!preg_match(self::UUID_PATTERN, $albumId)) {
                throw new \InvalidArgumentException('Invalid album ID format');
            }
            $options['query'] = ['albumId' => $albumId];
        }
        return $this->request('GET', '/shared-links', $options);
    }

    /**
     * Creates a public Immich shared link (ALBUM or INDIVIDUAL).
     * Fail-closed: only whitelisted fields are forwarded to Immich.
     *
     * @throws ImmichHttpException with status 403 when the API key lacks sharedLink.create
     */
    public function createSharedLink(array $payload): array {
        $type = $payload['type'] ?? '';
        if (!is_string($type) || !in_array($type, self::SHARED_LINK_TYPES, true)) {
            throw new \InvalidArgumentException('Invalid shared link type');
        }

        $body = ['type' => $type];

        if ($type === 'ALBUM') {
            $albumId = $payload['albumId'] ?? '';
            if (!is_string($albumId) || !preg_match(self::UUID_PATTERN, $albumId)) {
                throw new \InvalidArgumentException('Invalid album ID format');
            }
            $body['albumId'] = $albumId;
        } else {
            $assetIds = $payload['assetIds'] ?? [];
            if (!is_array($assetIds) || empty($assetIds) || count($assetIds) > self::MAX_BATCH_ASSETS) {
                throw new \InvalidArgumentException('assetIds must be a non-empty array');
            }
            $validatedIds = [];
            foreach ($assetIds as $assetId) {
                if (!is_string($assetId) || !preg_match(self::UUID_PATTERN, $assetId)) {
                    throw new \InvalidArgumentException('Invalid asset ID format');
                }
                $validatedIds[] = $assetId;
            }
            $body['assetIds'] = $validatedIds;
        }

        if (array_key_exists('description', $payload) && is_string($payload['description'])) {
            $desc = trim($payload['description']);
            if ($desc !== '') {
                $body['description'] = $desc;
            }
        }
        if (array_key_exists('expiresAt', $payload)) {
            if ($payload['expiresAt'] === null || $payload['expiresAt'] === '') {
                $body['expiresAt'] = null;
            } elseif (is_string($payload['expiresAt'])) {
                $body['expiresAt'] = $payload['expiresAt'];
            } else {
                throw new \InvalidArgumentException('Invalid expiresAt value');
            }
        }
        if (array_key_exists('password', $payload) && is_string($payload['password']) && $payload['password'] !== '') {
            $body['password'] = $payload['password'];
        }
        if (array_key_exists('slug', $payload) && is_string($payload['slug'])) {
            $slug = trim($payload['slug']);
            if ($slug !== '') {
                if (!preg_match(self::SHARED_LINK_SLUG_PATTERN, $slug)) {
                    throw new \InvalidArgumentException('Invalid slug format');
                }
                $body['slug'] = $slug;
            }
        }
        if (array_key_exists('showMetadata', $payload)) {
            $body['showMetadata'] = (bool)$payload['showMetadata'];
        }
        if (array_key_exists('allowDownload', $payload)) {
            $body['allowDownload'] = (bool)$payload['allowDownload'];
        }
        if (array_key_exists('allowUpload', $payload)) {
            $body['allowUpload'] = (bool)$payload['allowUpload'];
        }

        return $this->request('POST', '/shared-links', ['body' => $body, 'throw_forbidden' => true]);
    }

    /**
     * Updates an existing public Immich shared link.
     * Fail-closed: only whitelisted mutable fields are forwarded to Immich.
     *
     * @throws ImmichHttpException with status 403 when the API key lacks sharedLink.update
     */
    public function updateSharedLink(string $id, array $payload): array {
        if (!preg_match(self::UUID_PATTERN, $id)) {
            throw new \InvalidArgumentException('Invalid shared link ID format');
        }

        $body = [];

        if (array_key_exists('description', $payload)) {
            if ($payload['description'] === null) {
                $body['description'] = '';
            } elseif (is_string($payload['description'])) {
                $body['description'] = trim($payload['description']);
            } else {
                throw new \InvalidArgumentException('Invalid description value');
            }
        }

        if (array_key_exists('expiresAt', $payload)) {
            if ($payload['expiresAt'] === null || $payload['expiresAt'] === '') {
                $body['expiresAt'] = null;
            } elseif (is_string($payload['expiresAt'])) {
                $body['expiresAt'] = $payload['expiresAt'];
            } else {
                throw new \InvalidArgumentException('Invalid expiresAt value');
            }
            // Immich v2 requires changeExpiryTime=true alongside expiresAt to modify or clear
            // expiration; v3 removed changeExpiryTime and always applies expiresAt directly.
            $version = $this->serverVersion();
            if ($version === null || $version['major'] < 3) {
                $body['changeExpiryTime'] = true;
            }
        }

        if (array_key_exists('password', $payload)) {
            if ($payload['password'] === null || $payload['password'] === '') {
                $body['password'] = null;
            } elseif (is_string($payload['password'])) {
                $body['password'] = $payload['password'];
            } else {
                throw new \InvalidArgumentException('Invalid password value');
            }
        }

        if (array_key_exists('slug', $payload)) {
            if ($payload['slug'] === null || $payload['slug'] === '') {
                $body['slug'] = null;
            } elseif (is_string($payload['slug'])) {
                $slug = trim($payload['slug']);
                if ($slug === '') {
                    $body['slug'] = null;
                } elseif (!preg_match(self::SHARED_LINK_SLUG_PATTERN, $slug)) {
                    throw new \InvalidArgumentException('Invalid slug format');
                } else {
                    $body['slug'] = $slug;
                }
            } else {
                throw new \InvalidArgumentException('Invalid slug value');
            }
        }

        if (array_key_exists('showMetadata', $payload)) {
            $body['showMetadata'] = (bool)$payload['showMetadata'];
        }
        if (array_key_exists('allowDownload', $payload)) {
            $body['allowDownload'] = (bool)$payload['allowDownload'];
        }
        if (array_key_exists('allowUpload', $payload)) {
            $body['allowUpload'] = (bool)$payload['allowUpload'];
        }

        return $this->request('PATCH', '/shared-links/' . $id, ['body' => $body, 'throw_forbidden' => true]);
    }

    /**
     * Deletes / revokes a public Immich shared link.
     *
     * @throws ImmichHttpException with status 403 when the API key lacks sharedLink.delete
     */
    public function deleteSharedLink(string $id): void {
        if (!preg_match(self::UUID_PATTERN, $id)) {
            throw new \InvalidArgumentException('Invalid shared link ID format');
        }
        $this->request('DELETE', '/shared-links/' . $id, ['throw_forbidden' => true]);
    }

    /**
     * Lists registered Immich users (non-admin endpoint) for internal album sharing.
     *
     * @throws ImmichHttpException with status 403 when the API key lacks user.read
     */
    public function getUsers(): array {
        return $this->request('GET', '/users', ['throw_forbidden' => true]);
    }

    /**
     * Shares an album with one or more Immich users.
     * Fail-closed: only validated userId + role pairs are sent.
     *
     * @throws ImmichHttpException with status 403 when the API key lacks albumUser.create
     */
    public function addAlbumUsers(string $albumId, array $albumUsers): array {
        if (!preg_match(self::UUID_PATTERN, $albumId)) {
            throw new \InvalidArgumentException('Invalid album ID format');
        }
        if (empty($albumUsers)) {
            throw new \InvalidArgumentException('albumUsers must be a non-empty array');
        }
        $sanitized = [];
        foreach ($albumUsers as $entry) {
            if (!is_array($entry)) {
                throw new \InvalidArgumentException('Invalid albumUser entry');
            }
            $userId = $entry['userId'] ?? '';
            $role = $entry['role'] ?? '';
            if (!is_string($userId) || !preg_match(self::UUID_PATTERN, $userId)) {
                throw new \InvalidArgumentException('Invalid user ID format');
            }
            if (!is_string($role) || !in_array($role, self::ALBUM_USER_ROLES, true)) {
                throw new \InvalidArgumentException('Invalid album user role');
            }
            $sanitized[] = [
                'userId' => $userId,
                'role' => $role,
            ];
        }
        return $this->request('PUT', '/albums/' . $albumId . '/users', [
            'body' => ['albumUsers' => $sanitized],
            'throw_forbidden' => true,
        ]);
    }

    /**
     * Updates an existing album member's role (viewer or editor).
     *
     * @throws ImmichHttpException with status 403 when the API key lacks albumUser.update
     */
    public function updateAlbumUserRole(string $albumId, string $userId, string $role): void {
        if (!preg_match(self::UUID_PATTERN, $albumId)) {
            throw new \InvalidArgumentException('Invalid album ID format');
        }
        if (!preg_match(self::UUID_PATTERN, $userId)) {
            throw new \InvalidArgumentException('Invalid user ID format');
        }
        if (!in_array($role, self::ALBUM_USER_ROLES, true)) {
            throw new \InvalidArgumentException('Invalid album user role');
        }
        $this->request('PUT', '/albums/' . $albumId . '/user/' . $userId, [
            'body' => ['role' => $role],
            'throw_forbidden' => true,
        ]);
    }

    /**
     * Removes a user from a shared album, or leaves the album when $userId === 'me'.
     *
     * @throws ImmichHttpException with status 403 when the API key lacks albumUser.delete,
     *                             or user.read to leave an album on Immich v4+
     */
    public function removeAlbumUser(string $albumId, string $userId): void {
        if (!preg_match(self::UUID_PATTERN, $albumId)) {
            throw new \InvalidArgumentException('Invalid album ID format');
        }
        if ($userId !== 'me' && !preg_match(self::UUID_PATTERN, $userId)) {
            throw new \InvalidArgumentException('Invalid user ID format');
        }
        if ($userId === 'me') {
            $userId = $this->ownAlbumUserId();
        }
        $this->request('DELETE', '/albums/' . $albumId . '/user/' . $userId, [
            'throw_forbidden' => true,
        ]);
    }

    /**
     * How the current user is named in DELETE /albums/{id}/user/{userId}. Immich
     * v4 no longer takes "me" there, only the user ID. v2 and v3 keep getting "me",
     * which needs no user.read permission. If the version cannot be read, the ID is
     * sent, which every version takes.
     */
    private function ownAlbumUserId(): string {
        $version = $this->serverVersion();
        if ($version !== null && $version['major'] < 4) {
            return 'me';
        }
        try {
            $id = $this->request('GET', '/users/me', ['throw_forbidden' => true])['id'] ?? null;
        } catch (ImmichHttpException $e) {
            if ($e->getStatus() === 403) {
                throw new ImmichHttpException(403, '', 'user.read');
            }
            throw $e;
        }
        if (!is_string($id) || !preg_match(self::UUID_PATTERN, $id)) {
            throw new \RuntimeException('Immich returned no valid ID for the current user');
        }
        return $id;
    }

    public function updateAsset(string $id, array $data): array {
        return $this->request($this->assetUpdateMethod(), '/assets/' . $id, ['body' => $data]);
    }

    /**
     * The method that updates assets (PUT/PATCH /assets and /assets/{id}). Immich
     * takes PATCH since v3.0, makes it the default in v4 and drops PUT in v5;
     * v2 knows only PUT. If the version cannot be read, PUT is sent, which every
     * version up to v4 takes.
     */
    private function assetUpdateMethod(): string {
        $version = $this->serverVersion();
        return $version !== null && $version['major'] >= 3 ? 'PATCH' : 'PUT';
    }

    /**
     * Moves assets to the timeline, the archive or the Locked Folder (Immich v2+).
     * Moving into the Locked Folder needs no PIN; only reading it or moving out does.
     */
    public function setAssetsVisibility(array $assetIds, string $visibility): void {
        $this->request($this->assetUpdateMethod(), '/assets', ['body' => ['ids' => $assetIds, 'visibility' => $visibility]]);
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
            $assets = array_merge($assets, $this->transformBucketAssets($raw));
        }

        return $assets;
    }

    public function getPersonThumbnail(string $id): array {
        return $this->requestBinary('/people/' . $id . '/thumbnail');
    }

    // ---- Trash (needs asset.delete, as deleting does) ----

    public function restoreAssets(array $ids): array {
        return $this->request('POST', '/trash/restore/assets', ['body' => ['ids' => $ids]]);
    }

    public function restoreAllTrash(): array {
        return $this->request('POST', '/trash/restore');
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
        $key = $fieldMap[$field] ?? $field;

        if (!in_array($key, ['city', 'country', 'state'], true)) {
            return [];
        }
        // Only the timeline's photos: searchPage() asks for visibility "timeline"
        // (v3 changed the default for an omitted `visibility` from 'timeline' to 'all').
        $result = $this->searchPage('/search/metadata', [$key => $value], ['size' => 1000, 'isArchived' => false]);
        return $result['items'] ?? [];
    }

    /** Max results for a description search combined with a folder filter (no paging there). */
    public const SMART_SEARCH_FILTERED_SIZE = 500;

    /**
     * Marks a search position (see searchPage()) that is an Immich cursor rather
     * than a page number: "c:" followed by the cursor.
     */
    public const SEARCH_CURSOR_PREFIX = 'c:';

    /**
     * Marks a cursor for getRecentlyAdded() after falling back from `createdAt`
     * to `fileCreatedAt` on page 1, so subsequent pages reuse `fileCreatedAt`
     * without retrying `createdAt` or mixing sort keys.
     */
    public const RECENT_FALLBACK_CURSOR_PREFIX = 'cf:';

    /** Fields searchPage() sends only in the flat shape (`order` becomes `orderBy` in the other). */
    private const FLAT_ONLY_SEARCH_FIELDS = ['order', 'isArchived'];

    /**
     * One page of POST /search/metadata or /search/smart.
     *
     * Immich v4 deprecates the flat request fields (personIds, visibility, page, …)
     * and is to drop them; the `filter` object, paged with `cursor`, replaces them.
     * So from v4 on the `filter` shape is sent. Before v4 the flat shape stays:
     * v2 to 3.1 do not know `filter`, and in 3.2 to 3.4 smart search cannot page
     * with it. The two shapes must not be mixed: v4 refuses such a request.
     *
     * The position says where to go on, and with it the shape, so a search keeps
     * its shape while it is paged (e.g. if Immich is upgraded meanwhile): null for
     * the first page, a page number (flat shape), or SEARCH_CURSOR_PREFIX followed
     * by Immich's cursor (`filter` shape).
     *
     * @param array $filters see searchSmart(); both shapes ask for the timeline's photos only
     * @param array $fields what both shapes share (size, withPeople, withExif, query or
     *                      queryAssetId), plus FLAT_ONLY_SEARCH_FIELDS
     * @param array $options further request options (e.g. timeout)
     * @return array{items: ?array, next: ?string} items: null if Immich did not answer
     *         with a list (e.g. a 403); next: the position of the next page, null on the last
     */
    private function searchPage(string $endpoint, array $filters, array $fields, ?string $position = null, array $options = []): array {
        $cursor = $position !== null && str_starts_with($position, self::SEARCH_CURSOR_PREFIX)
            ? substr($position, strlen(self::SEARCH_CURSOR_PREFIX))
            : null;
        $flatOnly = array_intersect_key($fields, array_flip(self::FLAT_ONLY_SEARCH_FIELDS));
        $fields = array_diff_key($fields, $flatOnly);

        if ($cursor !== null || ($position === null && $this->serverPrefersSearchFilter())) {
            $body = $fields + ['filter' => $this->buildSearchFilter($filters)];
            if (isset($flatOnly['order'])) {
                $body['orderBy'] = ['field' => 'fileCreatedAt', 'direction' => $flatOnly['order']];
            }
            if ($cursor !== null && $cursor !== '') {
                $body['cursor'] = $cursor;
            }
            $result = $this->request('POST', $endpoint, ['body' => $body] + $options);
            $next = $result['assets']['nextCursor'] ?? null;
            $next = is_string($next) && $next !== '' ? self::SEARCH_CURSOR_PREFIX . $next : null;
        } else {
            $body = $fields + [
                'page'       => $position === null ? 1 : max(1, (int)$position),
                // v3 changed the default for an omitted `visibility` from 'timeline' to
                // 'all'; v2 ignores unknown fields (Zod strips them), so it is safe there.
                'visibility' => 'timeline',
            ] + $this->buildFlatSearchFilters($filters) + $flatOnly;
            $result = $this->request('POST', $endpoint, ['body' => $body] + $options);
            $next = $result['assets']['nextPage'] ?? null;
            $next = $next === null ? null : (string)$next;
        }
        $items = $result['assets']['items'] ?? null;
        return ['items' => is_array($items) ? $items : null, 'next' => $next];
    }

    /** The position searchPage() takes for a page number or a cursor from searchSmart(). */
    private static function searchPosition(int|string $page): ?string {
        if (is_string($page) && str_starts_with($page, self::SEARCH_CURSOR_PREFIX)) {
            return $page !== self::SEARCH_CURSOR_PREFIX ? $page : null;
        }
        $number = (int)$page;
        return $number > 1 ? (string)$number : null;
    }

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
     * folder (part of the file path), ocr (text in the photo), fileName (part of
     * the file name), description (part of the description), make, model (camera),
     * type (IMAGE|VIDEO), country, state, city (place), similarAssetId ("find similar": ranks by that photo's
     * embedding instead of a text).
     *
     * Immich v4 and later get the `filter` request shape and are paged by cursor
     * (see searchPage()). Before v4, a folder, file name or description filter
     * together with a text (or "find similar") is not part of the classic smart
     * search request. Immich 3.2+ takes them in the `filter` shape; older servers
     * would silently drop that object (and with it every other filter). There the
     * classic request is sent and the folder is matched here instead, while a file
     * name or description is refused. Neither has paging: up to
     * SMART_SEARCH_FILTERED_SIZE best matches are returned in one go.
     *
     * @param int|string $page a page number, or the `nextPage` of the page before
     * @return array{items: array, nextPage: ?string, limited?: true} nextPage: what to pass as $page
     *         for the next page (a page number, or a cursor on Immich v4+); limited: only the
     *         best SMART_SEARCH_FILTERED_SIZE matches were asked for, there is no paging
     * @throws SearchNotSupportedException a file name or description together with a
     *         text or "find similar" before Immich 3.2 (or if its version is unknown)
     */
    public function searchSmart(string $query, int|string $page = 1, int $size = self::SMART_SEARCH_PAGE_SIZE, array $filters = []): array {
        $similar = (string)($filters['similarAssetId'] ?? '');
        // What the results are ranked by: a photo ("find similar") or the text.
        $ranking = $similar !== '' ? ['queryAssetId' => $similar] : ($query !== '' ? ['query' => $query] : []);
        $folder = (string)($filters['folder'] ?? '');
        $fileText = (string)($filters['fileName'] ?? '') . (string)($filters['description'] ?? '');

        $position = self::searchPosition($page);

        if ($ranking !== [] && ($folder !== '' || $fileText !== '') && !str_starts_with((string)$position, self::SEARCH_CURSOR_PREFIX)
            && !$this->serverPrefersSearchFilter()) {
            if ($this->serverSupportsSearchFilter()) {
                $result = $this->request('POST', '/search/smart', ['body' => $ranking + [
                    'size'   => self::SMART_SEARCH_FILTERED_SIZE,
                    'filter' => $this->buildSearchFilter($filters),
                ]]);
                return ['items' => $result['assets']['items'] ?? [], 'nextPage' => null, 'limited' => true];
            }
            if ($fileText !== '') {
                throw new SearchNotSupportedException('File name and description filters in smart search need Immich 3.2 or newer');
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
            return ['items' => $items, 'nextPage' => null, 'limited' => true];
        }

        $result = $ranking !== []
            ? $this->searchPage('/search/smart', $filters, $ranking + ['size' => $size], $position)
            : $this->searchPage('/search/metadata', $filters, ['size' => $size, 'order' => 'desc'], $position);
        return ['items' => $result['items'] ?? [], 'nextPage' => $result['next']];
    }

    /**
     * Paginated list of timeline assets ordered by upload/creation time
     * (`createdAt`) descending.
     *
     * Immich v4+ accepts the `filter` + `orderBy` shape on POST /search/metadata,
     * paged by cursor (matching searchPage()). Before v4 (v2–v3.x), the flat
     * shape with numeric paging stays because `filter` is not cursor-paged there.
     * If a v4+ server rejects `orderBy: createdAt` on page 1 with HTTP 400, we
     * fall back to `fileCreatedAt` and tag the returned cursor with
     * RECENT_FALLBACK_CURSOR_PREFIX so subsequent pages reuse `fileCreatedAt`
     * without switching `orderBy` mid-pagination.
     *
     * @param int|string $page a page number, or the `nextPage` cursor from the previous page
     * @return array{items: array, nextPage: ?string}
     */
    public function getRecentlyAdded(int|string $page = 1, int $size = self::SMART_SEARCH_PAGE_SIZE): array {
        $cursor = null;
        $orderByField = 'createdAt';
        if (is_string($page) && str_starts_with($page, self::RECENT_FALLBACK_CURSOR_PREFIX)) {
            $payload = substr($page, strlen(self::RECENT_FALLBACK_CURSOR_PREFIX));
            if ($payload !== '') {
                $cursor = $payload;
                $orderByField = 'fileCreatedAt';
            }
        } elseif (is_string($page) && str_starts_with($page, self::SEARCH_CURSOR_PREFIX)) {
            $payload = substr($page, strlen(self::SEARCH_CURSOR_PREFIX));
            if ($payload !== '') {
                $cursor = $payload;
            }
        }

        $position = $cursor !== null ? null : self::searchPosition($page);
        $useFilterShape = $cursor !== null || ($position === null && $this->serverPrefersSearchFilter());

        if ($useFilterShape) {
            $body = [
                'size'    => $size,
                'filter'  => $this->buildSearchFilter([]),
                'orderBy' => ['field' => $orderByField, 'direction' => 'desc'],
            ];
            if ($cursor !== null) {
                $body['cursor'] = $cursor;
            }
            $cursorPrefix = $orderByField === 'fileCreatedAt'
                ? self::RECENT_FALLBACK_CURSOR_PREFIX
                : self::SEARCH_CURSOR_PREFIX;
            try {
                return self::cursorSearchResponse(
                    $this->request('POST', '/search/metadata', ['body' => $body]),
                    $cursorPrefix
                );
            } catch (ImmichHttpException $e) {
                // Only fall back to `fileCreatedAt` on a page-1 HTTP 400 for `createdAt`.
                // Never switch `orderBy` when a cursor is set (it belongs to the original sort order).
                if ($e->getStatus() !== 400 || $cursor !== null || $orderByField !== 'createdAt') {
                    throw $e;
                }
                $body['orderBy'] = ['field' => 'fileCreatedAt', 'direction' => 'desc'];
                return self::cursorSearchResponse(
                    $this->request('POST', '/search/metadata', ['body' => $body]),
                    self::RECENT_FALLBACK_CURSOR_PREFIX
                );
            }
        }

        // Flat shape fallback (Immich v2–v3.x, unknown version, or numeric paging)
        $body = [
            'page'       => $position === null ? 1 : max(1, (int)$position),
            'size'       => $size,
            'visibility' => 'timeline',
            'order'      => 'desc',
        ];
        $result = $this->request('POST', '/search/metadata', ['body' => $body]);
        $next = $result['assets']['nextPage'] ?? null;
        return [
            'items'    => is_array($result['assets']['items'] ?? null) ? $result['assets']['items'] : [],
            'nextPage' => $next === null ? null : (string)$next,
        ];
    }

    /**
     * Normalize a cursor-paged `/search/metadata` response into the
     * `{items, nextPage}` shape returned by paginated search endpoints.
     *
     * @param array<string, mixed> $result
     * @return array{items: array, nextPage: ?string}
     */
    private static function cursorSearchResponse(array $result, string $prefix = self::SEARCH_CURSOR_PREFIX): array {
        $next = $result['assets']['nextCursor'] ?? null;
        return [
            'items'    => is_array($result['assets']['items'] ?? null) ? $result['assets']['items'] : [],
            'nextPage' => is_string($next) && $next !== '' ? $prefix . $next : null,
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
        $position = null;
        for ($page = 1; $page <= self::MATCHES_MAX_PAGES; $page++) {
            $result = $this->searchPage('/search/metadata', $filters, [
                'size'       => self::MATCHES_PAGE_SIZE,
                'order'      => 'desc',
                'withPeople' => true,
                'withExif'   => true,
            ], $position);
            if ($result['items'] === null) {
                break; // e.g. a 403, answered with []: counts so far, not complete
            }
            foreach ($result['items'] as $asset) {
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
            if ($result['next'] === null) {
                $complete = true;
                break;
            }
            $position = $result['next'];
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

    /**
     * Normalize and validate a hierarchical tag path (e.g. "Travel/2025/Japan").
     * Returns null if empty, too long, contains control characters, or has empty segments.
     */
    public static function normalizeTagPath(string $raw): ?string {
        $trimmed = trim($raw);
        if ($trimmed === '' || mb_strlen($trimmed) > self::MAX_TAG_PATH_LENGTH) {
            return null;
        }
        if (preg_match('/[\x00-\x1F\x7F]/', $trimmed) === 1) {
            return null;
        }
        $segments = explode('/', $trimmed);
        $cleanSegments = [];
        foreach ($segments as $segment) {
            $clean = trim($segment);
            if ($clean === '' || mb_strlen($clean) > self::MAX_TAG_NAME_LENGTH) {
                return null;
            }
            $cleanSegments[] = $clean;
        }
        $normalized = implode('/', $cleanSegments);
        if (mb_strlen($normalized) > self::MAX_TAG_PATH_LENGTH) {
            return null;
        }
        return $normalized;
    }

    /**
     * Validate a tag color: null/empty clears color; otherwise must be a 6-digit hex color (#rrggbb).
     *
     * @return array{valid: bool, value: ?string}
     */
    public static function normalizeTagColor(mixed $raw): array {
        if ($raw === null) {
            return ['valid' => true, 'value' => null];
        }
        if (!is_string($raw)) {
            return ['valid' => false, 'value' => null];
        }
        $trimmed = trim($raw);
        if ($trimmed === '') {
            return ['valid' => true, 'value' => null];
        }
        if (preg_match(self::TAG_HEX_COLOR_PATTERN, $trimmed) !== 1) {
            return ['valid' => false, 'value' => null];
        }
        return ['valid' => true, 'value' => strtolower($trimmed)];
    }

    /**
     * @return ?array{id: string, name: string, value: string, color: ?string, parentId: ?string}
     */
    private static function normalizeTag(mixed $tag): ?array {
        if (!is_array($tag) || !is_string($tag['id'] ?? null) || !preg_match(self::UUID_PATTERN, $tag['id'])) {
            return null;
        }
        $value = (string)($tag['value'] ?? $tag['name'] ?? '');
        $rawName = $tag['name'] ?? null;
        if (is_string($rawName) && $rawName !== '') {
            $name = $rawName;
        } else {
            $parts = explode('/', $value);
            $name = (string)end($parts);
        }
        $rawColor = $tag['color'] ?? null;
        $color = is_string($rawColor) && trim($rawColor) !== '' ? trim($rawColor) : null;
        $rawParentId = $tag['parentId'] ?? null;
        $parentId = is_string($rawParentId) && preg_match(self::UUID_PATTERN, $rawParentId) ? $rawParentId : null;
        return [
            'id' => $tag['id'],
            'name' => $name,
            'value' => $value,
            'color' => $color,
            'parentId' => $parentId,
        ];
    }

    /**
     * Full metadata for all user-owned tags, throwing on 403 when tag.read is missing.
     *
     * @return list<array{id: string, name: string, value: string, color: ?string, parentId: ?string}>
     * @throws ImmichHttpException with status 403 when the API key lacks tag.read
     */
    public function listTags(): array {
        $tags = [];
        foreach ($this->request('GET', '/tags', ['throw_forbidden' => true]) as $tag) {
            $normalized = self::normalizeTag($tag);
            if ($normalized !== null) {
                $tags[] = $normalized;
            }
        }
        return $tags;
    }

    /**
     * Upsert one or more tags by hierarchical path (PUT /tags).
     * Immich automatically creates any missing intermediate parent tags.
     *
     * @param list<string> $paths
     * @return list<array{id: string, name: string, value: string, color: ?string, parentId: ?string}>
     * @throws \InvalidArgumentException on invalid/empty paths
     * @throws ImmichHttpException with status 403 when the API key lacks tag.create
     */
    public function upsertTags(array $paths): array {
        if ($paths === [] || count($paths) > self::MAX_UPSERT_TAGS) {
            throw new \InvalidArgumentException('Invalid tags list');
        }
        $validated = [];
        $seen = [];
        foreach ($paths as $rawPath) {
            if (!is_string($rawPath)) {
                throw new \InvalidArgumentException('Each tag path must be a string');
            }
            $normalized = self::normalizeTagPath($rawPath);
            if ($normalized === null) {
                throw new \InvalidArgumentException('Invalid tag path');
            }
            if (!isset($seen[$normalized])) {
                $seen[$normalized] = true;
                $validated[] = $normalized;
            }
        }

        $result = $this->request('PUT', '/tags', [
            'body' => ['tags' => $validated],
            'throw_forbidden' => true,
        ]);

        $tags = [];
        foreach ($result as $tag) {
            $normalized = self::normalizeTag($tag);
            if ($normalized !== null) {
                $tags[] = $normalized;
            }
        }
        return $tags;
    }

    /**
     * Update a tag's color (PUT /tags/{id}).
     * Immich's TagUpdateDto only accepts `color` (hex string or null); renaming is not supported.
     *
     * @param array<string, mixed> $data Allowed keys: color
     * @return array{id: string, name: string, value: string, color: ?string, parentId: ?string}
     * @throws \InvalidArgumentException on invalid input
     * @throws ImmichHttpException with status 403 when the API key lacks tag.update
     */
    public function updateTag(string $id, array $data): array {
        if (!preg_match(self::UUID_PATTERN, $id)) {
            throw new \InvalidArgumentException('Invalid tag ID format');
        }

        $allowedKeys = ['color'];
        foreach (array_keys($data) as $key) {
            if (!in_array($key, $allowedKeys, true)) {
                throw new \InvalidArgumentException('Unknown tag update field');
            }
        }

        if (!array_key_exists('color', $data)) {
            throw new \InvalidArgumentException('Tag color must be provided');
        }

        $colorResult = self::normalizeTagColor($data['color']);
        if (!$colorResult['valid']) {
            throw new \InvalidArgumentException('Invalid tag color');
        }

        $payload = ['color' => $colorResult['value']];

        $result = $this->request('PUT', '/tags/' . $id, [
            'body' => $payload,
            'throw_forbidden' => true,
        ]);

        $normalized = self::normalizeTag($result);
        if ($normalized !== null) {
            return $normalized;
        }
        return [
            'id' => $id,
            'name' => '',
            'value' => '',
            'color' => $payload['color'],
            'parentId' => null,
        ];
    }

    /**
     * Delete a tag (and any descendant sub-tags in Immich) without deleting photos (DELETE /tags/{id}).
     *
     * @throws \InvalidArgumentException on invalid UUID
     * @throws ImmichHttpException with status 403 when the API key lacks tag.delete
     */
    public function deleteTag(string $id): void {
        if (!preg_match(self::UUID_PATTERN, $id)) {
            throw new \InvalidArgumentException('Invalid tag ID format');
        }
        $this->request('DELETE', '/tags/' . $id, [
            'throw_forbidden' => true,
        ]);
    }

    /**
     * Validate and deduplicate a non-empty list of UUIDs up to $maxCount.
     *
     * @param array<mixed> $ids
     * @return list<string>
     * @throws \InvalidArgumentException
     */
    private static function validateUuidList(array $ids, int $maxCount, string $label): array {
        if ($ids === [] || count($ids) > $maxCount) {
            throw new \InvalidArgumentException('Invalid ' . $label . ' list');
        }
        $validated = [];
        $seen = [];
        foreach ($ids as $id) {
            if (!is_string($id) || !preg_match(self::UUID_PATTERN, $id)) {
                throw new \InvalidArgumentException('Invalid ' . $label . ' ID format');
            }
            if (!isset($seen[$id])) {
                $seen[$id] = true;
                $validated[] = $id;
            }
        }
        return $validated;
    }

    /**
     * Assign one or more tags to one or more assets (PUT /tags/assets).
     *
     * @param list<string> $tagIds
     * @param list<string> $assetIds
     * @return array<mixed>
     * @throws \InvalidArgumentException on invalid UUIDs or batch limits
     * @throws ImmichHttpException with status 403 when the API key lacks tag.asset
     */
    public function tagAssets(array $tagIds, array $assetIds): array {
        $validatedTagIds = self::validateUuidList($tagIds, self::MAX_BATCH_ASSETS, 'tagIds');
        $validatedAssetIds = self::validateUuidList($assetIds, self::MAX_BATCH_ASSETS, 'assetIds');

        return $this->request('PUT', '/tags/assets', [
            'body' => [
                'tagIds' => $validatedTagIds,
                'assetIds' => $validatedAssetIds,
            ],
            'throw_forbidden' => true,
        ]);
    }

    /**
     * Remove one or more assets from a tag (DELETE /tags/{id}/assets).
     *
     * @param list<string> $assetIds
     * @return array<mixed>
     * @throws \InvalidArgumentException on invalid UUIDs or batch limits
     * @throws ImmichHttpException with status 403 when the API key lacks tag.asset
     */
    public function untagAssets(string $tagId, array $assetIds): array {
        if (!preg_match(self::UUID_PATTERN, $tagId)) {
            throw new \InvalidArgumentException('Invalid tag ID format');
        }
        $validatedAssetIds = self::validateUuidList($assetIds, self::MAX_BATCH_ASSETS, 'assetIds');

        return $this->request('DELETE', '/tags/' . $tagId . '/assets', [
            'body' => [
                'ids' => $validatedAssetIds,
            ],
            'throw_forbidden' => true,
        ]);
    }

    /**
     * Detect per-user tag write capabilities.
     * Account sessions have full user permissions. API keys are inspected via
     * GET /api-keys/me (`permissions` array); wildcard `all` grants everything,
     * and missing/invalid responses fail closed. Cached per user, server URL, and credential.
     *
     * @return array{canCreate: bool, canUpdate: bool, canDelete: bool, canTagAssets: bool}
     */
    public function getTagCapabilities(): array {
        $cache = $this->cacheFactory->createLocal(Application::APP_ID);
        $isAccount = $this->usesAccount();
        $authFingerprint = $isAccount ? 'account' : hash('sha256', $this->getApiKey());
        $cacheKey = 'tag_capabilities_' . $this->getUserId() . '_' . md5($this->getServerUrl()) . '_' . substr($authFingerprint, 0, 16);
        $cached = $cache->get($cacheKey);
        if (is_array($cached)
            && isset($cached['canCreate'], $cached['canUpdate'], $cached['canDelete'], $cached['canTagAssets'])
        ) {
            return [
                'canCreate' => (bool)$cached['canCreate'],
                'canUpdate' => (bool)$cached['canUpdate'],
                'canDelete' => (bool)$cached['canDelete'],
                'canTagAssets' => (bool)$cached['canTagAssets'],
            ];
        }

        if ($isAccount) {
            $capabilities = [
                'canCreate' => true,
                'canUpdate' => true,
                'canDelete' => true,
                'canTagAssets' => true,
            ];
            $cache->set($cacheKey, $capabilities, self::TAG_CAPABILITIES_CACHE_TTL);
            return $capabilities;
        }

        try {
            $keyInfo = $this->request('GET', '/api-keys/me', ['throw_forbidden' => true]);
        } catch (\Exception $e) {
            $this->logger->warning('Immich tag capability detection failed: ' . $e->getMessage(), [
                'app' => Application::APP_ID,
            ]);
            return [
                'canCreate' => false,
                'canUpdate' => false,
                'canDelete' => false,
                'canTagAssets' => false,
            ];
        }

        $granted = $keyInfo['permissions'] ?? null;
        if (!is_array($granted)) {
            return [
                'canCreate' => false,
                'canUpdate' => false,
                'canDelete' => false,
                'canTagAssets' => false,
            ];
        }

        if (in_array('all', $granted, true)) {
            $capabilities = [
                'canCreate' => true,
                'canUpdate' => true,
                'canDelete' => true,
                'canTagAssets' => true,
            ];
        } else {
            $grantedSet = array_flip(array_filter($granted, 'is_string'));
            $capabilities = [
                'canCreate' => isset($grantedSet['tag.create']),
                'canUpdate' => isset($grantedSet['tag.update']),
                'canDelete' => isset($grantedSet['tag.delete']),
                'canTagAssets' => isset($grantedSet['tag.asset']),
            ];
        }

        $cache->set($cacheKey, $capabilities, self::TAG_CAPABILITIES_CACHE_TTL);
        return $capabilities;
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
     * fails after the first) and says where to go on (`nextPage`, a position of
     * searchPage()) and how many pages it has done in all (`pages`); the next call
     * passes these and the folders so far, so a large library is collected over
     * several requests instead of running into the PHP or proxy time limit.
     *
     * @param ?string $from where to go on, null to start
     * @param list<string> $known folders collected so far (when going on)
     * @param int $pagesDone pages collected before; all count against SEARCH_FOLDERS_MAX_PAGES
     * @return ?array{folders: list<string>, nextPage: ?string, pages: int} null if Immich refused a page
     */
    public function collectTimelineFolders(?string $from = null, array $known = [], int $pagesDone = 0): ?array {
        $folders = array_fill_keys(array_filter($known, 'is_string'), true);
        $deadline = microtime(true) + self::SEARCH_FOLDERS_TIME_BUDGET;
        $position = $from;
        $pages = max(0, $pagesDone);
        $first = true;
        while ($pages < self::SEARCH_FOLDERS_MAX_PAGES) {
            if (!$first && microtime(true) > $deadline) {
                return ['folders' => array_keys($folders), 'nextPage' => $position, 'pages' => $pages];
            }
            try {
                $result = $this->searchPage('/search/metadata', [], ['size' => self::MATCHES_PAGE_SIZE], $position, [
                    'timeout' => self::SEARCH_FOLDERS_PAGE_TIMEOUT,
                ]);
            } catch (\Exception $e) {
                if ($first) {
                    throw $e;
                }
                return ['folders' => array_keys($folders), 'nextPage' => $position, 'pages' => $pages];
            }
            $first = false;
            if ($result['items'] === null) {
                return null; // e.g. a 403, answered with []
            }
            foreach ($result['items'] as $asset) {
                $path = is_array($asset) ? (string)($asset['originalPath'] ?? '') : '';
                if ($path !== '') {
                    $folders[dirname($path)] = true;
                }
            }
            $pages++;
            if ($result['next'] === null) {
                break;
            }
            $position = $result['next'];
        }
        return ['folders' => array_keys($folders), 'nextPage' => null, 'pages' => $pages];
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
     * Immich matches originalPath, originalFileName and description with ILIKE '%' || value || '%', so `%` and `_`
     * typed by the user would act as wildcards. Escape them (and the escape char).
     */
    private static function escapeLike(string $value): string {
        return strtr($value, ['\\' => '\\\\', '%' => '\\%', '_' => '\\_']);
    }

    /**
     * The version of the Immich server, or null if it cannot be read. Uses the
     * public GET /server/version and caches it per server URL.
     *
     * @return array{major: int, minor: int, patch: int}|null
     */
    private function serverVersion(): ?array {
        $cache = $this->cacheFactory->createLocal(Application::APP_ID);
        $cacheKey = 'server_version_' . md5($this->getServerUrl());
        $version = $cache->get($cacheKey);
        // An entry without the patch number was cached by an earlier app version
        if (!is_array($version) || (isset($version['major']) && !isset($version['patch']))) {
            try {
                $answer = $this->request('GET', '/server/version', ['anonymous' => true, 'timeout' => self::LOOKUP_TIMEOUT]);
            } catch (\Exception $e) {
                $answer = [];
            }
            if (isset($answer['major'], $answer['minor'])) {
                $version = ['major' => (int)$answer['major'], 'minor' => (int)$answer['minor'], 'patch' => (int)($answer['patch'] ?? 0)];
                $cache->set($cacheKey, $version, self::SERVER_VERSION_CACHE_TTL);
            } else {
                // Unknown (blocked, failing or too old to say): remember that for a
                // while, so each search does not wait for the version again.
                $version = ['unknown' => true];
                $cache->set($cacheKey, $version, self::INCOMPLETE_CACHE_TTL);
            }
        }
        return isset($version['major'], $version['minor'], $version['patch']) ? $version : null;
    }

    /**
     * Whether the Immich server understands the `filter` request shape of
     * /search/smart (added in 3.2). If the version cannot be read, the classic
     * request is used, which every supported version understands.
     */
    private function serverSupportsSearchFilter(): bool {
        $version = $this->serverVersion();
        return $version !== null
            && ($version['major'] > 3 || ($version['major'] === 3 && $version['minor'] >= 2));
    }

    /** Whether searches are sent in the `filter` shape (Immich v4+), see searchPage(). */
    private function serverPrefersSearchFilter(): bool {
        $version = $this->serverVersion();
        return $version !== null && $version['major'] >= 4;
    }

    /** Whether a text filter is set. Not empty(): that would silently drop a search for "0". */
    private static function hasText(array $f, string $key): bool {
        return (string)($f[$key] ?? '') !== '';
    }

    /** Filters in the classic (flat) request shape, understood by Immich v2 to v4. */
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
        if (self::hasText($f, 'folder')) {
            // only /search/metadata knows this flat field
            $body['originalPath'] = self::escapeLike($f['folder']);
        }
        // Only /search/metadata knows these flat fields too (searchSmart() never sends
        // them to smart search in this shape); Immich matches them as ILIKE '%…%' as well.
        if (self::hasText($f, 'fileName')) {
            $body['originalFileName'] = self::escapeLike($f['fileName']);
        }
        if (self::hasText($f, 'description')) {
            $body['description'] = self::escapeLike($f['description']);
        }
        foreach (['ocr', 'make', 'model', 'type', 'country', 'state', 'city'] as $key) {
            if (self::hasText($f, $key)) {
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

    /**
     * Filters in Immich's newer `filter` request shape (v3.2+). Immich refuses
     * unknown keys in this object, so only the ones of its schema are sent.
     */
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
        if (self::hasText($f, 'folder')) {
            $filter['originalPath'] = ['like' => self::escapeLike($f['folder'])];
        }
        if (self::hasText($f, 'fileName')) {
            $filter['originalFileName'] = ['like' => self::escapeLike($f['fileName'])];
        }
        if (self::hasText($f, 'description')) {
            $filter['description'] = ['like' => self::escapeLike($f['description'])];
        }
        if (self::hasText($f, 'ocr')) {
            $filter['ocr'] = ['matches' => $f['ocr']];
        }
        foreach (['make', 'model', 'type', 'country', 'state', 'city'] as $key) {
            if (self::hasText($f, $key)) {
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

    /**
     * Returns Immich's native Explore sections (`exifInfo.city`, `createdAt`, …)
     * directly from GET /search/explore (stable across Immich v2, v3, and v4).
     *
     * @return list<array{fieldName: string, items: list<mixed>}>
     */
    public function getExplore(): array {
        $data = $this->request('GET', '/search/explore');
        if (!is_array($data)) {
            return [];
        }

        $sections = [];
        foreach ($data as $section) {
            if (!is_array($section)) {
                continue;
            }
            $fieldName = $section['fieldName'] ?? null;
            $items = $section['items'] ?? null;
            if (!is_string($fieldName) || $fieldName === '' || !is_array($items)) {
                continue;
            }
            $sections[] = [
                'fieldName' => $fieldName,
                'items' => array_values($items),
            ];
        }

        return $sections;
    }

    /**
     * Returns recognized cities with a representative asset ID and country/state metadata.
     * Uses Immich's GET /search/cities endpoint and falls back to GET /map/markers
     * for older Immich servers where /search/cities is unavailable.
     *
     * @return list<array{id: string, city: string, state: ?string, country: ?string}>
     */
    public function getCities(): array {
        try {
            $assets = $this->request('GET', '/search/cities');
            if (is_array($assets)) {
                return $this->normalizeCityEntries($assets, true);
            }
            $this->logger->warning('Immich /search/cities returned unexpected payload, falling back to /map/markers', [
                'app' => Application::APP_ID,
            ]);
        } catch (\Exception $e) {
            $this->logger->warning('Immich /search/cities request failed, falling back to /map/markers: ' . $e->getMessage(), [
                'app' => Application::APP_ID,
            ]);
        }

        $markers = $this->request('GET', '/map/markers', [
            'query' => ['isArchived' => 'false'],
        ]);
        if (!is_array($markers)) {
            return [];
        }

        return $this->normalizeCityEntries($markers, false);
    }

    /**
     * @param array<int, mixed> $entries
     * @return list<array{id: string, city: string, state: ?string, country: ?string}>
     */
    private function normalizeCityEntries(array $entries, bool $fromExifInfo): array {
        $cities = [];
        foreach ($entries as $entry) {
            if (!is_array($entry)) {
                continue;
            }
            $id = $entry['id'] ?? null;
            if (!is_string($id) || $id === '') {
                continue;
            }
            $source = $fromExifInfo ? ($entry['exifInfo'] ?? null) : $entry;
            if (!is_array($source)) {
                continue;
            }
            $city = isset($source['city']) && is_string($source['city']) ? trim($source['city']) : '';
            if ($city === '') {
                continue;
            }
            $country = isset($source['country']) && is_string($source['country']) ? trim($source['country']) : '';
            $state = isset($source['state']) && is_string($source['state']) ? trim($source['state']) : '';
            $countryVal = $country !== '' ? $country : null;
            $stateVal = $state !== '' ? $state : null;

            $dedupeKey = ($countryVal ?? '') . "\0" . ($stateVal ?? '') . "\0" . $city;
            if (!isset($cities[$dedupeKey])) {
                $cities[$dedupeKey] = [
                    'id' => $id,
                    'city' => $city,
                    'state' => $stateVal,
                    'country' => $countryVal,
                ];
            }
        }
        return array_values($cities);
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

    /**
     * Which sign-ins the Immich server offers, and the label of its OAuth button
     * ('' when none is set: the sign-in then keeps its own label).
     *
     * Immich 3.2+ answers all of it in GET /public/config; the two requests older
     * versions need (/server/features, /server/config) are deprecated since 3.2.
     * /public/config is still marked alpha, so if it fails or answers in another
     * shape, the old endpoints are asked instead.
     *
     * @return array{passwordLogin: bool, oauth: bool, oauthButtonText: string}
     */
    public function getSignInOptions(): array {
        if ($this->serverSupportsPublicConfig()) {
            try {
                $config = $this->request('GET', '/public/config', ['anonymous' => true]);
                $oauth = $config['oauth']['enabled'] ?? null;
                $password = $config['passwordLogin']['enabled'] ?? null;
                if (is_bool($oauth) && is_bool($password)) {
                    $text = $config['oauth']['buttonText'] ?? '';
                    return [
                        'passwordLogin' => $password,
                        'oauth' => $oauth,
                        'oauthButtonText' => $oauth && is_string($text) ? trim($text) : '',
                    ];
                }
            } catch (\Exception $e) {
                $this->logger->info('Immich public config could not be read, asking the server features instead: ' . $e->getMessage(), [
                    'app' => Application::APP_ID,
                ]);
            }
        }
        $features = $this->getServerFeatures();
        $oauth = ($features['oauth'] ?? false) === true;
        return [
            'passwordLogin' => ($features['passwordLogin'] ?? false) === true,
            'oauth' => $oauth,
            'oauthButtonText' => $oauth ? $this->getOAuthButtonText() : '',
        ];
    }

    /** Whether the server has GET /public/config (added in Immich 3.2). */
    private function serverSupportsPublicConfig(): bool {
        $version = $this->serverVersion();
        return $version !== null
            && ($version['major'] > 3 || ($version['major'] === 3 && $version['minor'] >= 2));
    }

    /** Which sign-ins an Immich server before 3.2 offers: ['passwordLogin' => bool, 'oauth' => bool, ...]. */
    private function getServerFeatures(): array {
        return $this->request('GET', '/server/features', ['anonymous' => true]);
    }

    /**
     * The label the Immich admin gave the OAuth button (e.g. "Login with Authentik"), or '' when
     * none is set or the server's config cannot be read: the sign-in then keeps its own label.
     */
    private function getOAuthButtonText(): string {
        try {
            $config = $this->request('GET', '/server/config', ['anonymous' => true]);
        } catch (\Exception $e) {
            $this->logger->warning('Immich server config could not be read: ' . $e->getMessage(), [
                'app' => Application::APP_ID,
            ]);
            return '';
        }
        $text = $config['oauthButtonText'] ?? '';
        return is_string($text) ? trim($text) : '';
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
        // The page opens this URL in a window of Nextcloud's origin: only http(s), never javascript: or data:.
        $parsed = parse_url($result['url']);
        if (!is_array($parsed) || !in_array(strtolower($parsed['scheme'] ?? ''), ['http', 'https'], true) || empty($parsed['host'])) {
            throw new \RuntimeException('Immich returned an OAuth URL that is not http(s)');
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
            $response = $client->post($url, $this->clientOptions($url, [
                'headers' => $this->authHeaders() + [
                    'Accept'    => 'application/json',
                ],
                'multipart'   => $multipart,
                'http_errors' => false,
                'timeout'     => 60,
            ]));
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
                'app'             => Application::APP_ID,
                'responseMessage' => self::safeLogResponseMessage($body, '/assets'),
            ]);
            throw new \RuntimeException('Immich upload failed: HTTP ' . $statusCode);
        }

        $decoded = json_decode($response->getBody(), true);
        return is_array($decoded) ? $decoded : ['status' => 'unknown', 'raw' => (string)$response->getBody()];
    }

    // ---- HTTP helpers ----

    /**
     * Extracts a bounded JSON `message` string for logging on non-2xx responses.
     * Never logs raw response bodies or anything from authentication/session endpoints.
     */
    private static function safeLogResponseMessage(string $responseBody, string $endpoint): string {
        if (str_starts_with($endpoint, '/auth/')
            || str_starts_with($endpoint, '/oauth/')
            || str_starts_with($endpoint, '/sessions')) {
            return '';
        }
        $decoded = json_decode($responseBody, true);
        $message = is_array($decoded) ? ($decoded['message'] ?? '') : '';
        return is_string($message) ? substr($message, 0, 500) : '';
    }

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
        $requestOptions = $this->clientOptions($url, $requestOptions);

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
            // With `throw_forbidden` the caller reports the missing permission itself.
            if ($statusCode === 403) {
                $this->logger->warning('Immich API returned 403 for ' . $endpoint . ' — API key may be missing required permissions.', [
                    'app'      => Application::APP_ID,
                    'endpoint' => $endpoint,
                    'method'   => $method,
                ]);
                if (!empty($options['throw_forbidden'])) {
                    throw new ImmichHttpException($statusCode);
                }
                return [];
            }

            // For other non-2xx responses, log and throw so callers can handle them.
            if ($statusCode < 200 || $statusCode >= 300) {
                $responseBody = (string)$response->getBody();
                $this->logger->error('Immich API returned HTTP ' . $statusCode . ' for ' . $endpoint, [
                    'app'             => Application::APP_ID,
                    'endpoint'        => $endpoint,
                    'method'          => $method,
                    'query'           => $options['query'] ?? [],
                    'responseMessage' => self::safeLogResponseMessage($responseBody, $endpoint),
                ]);
                $message = json_decode($responseBody, true)['message'] ?? '';
                throw new ImmichHttpException($statusCode, is_string($message) ? $message : '');
            }

            $body = $response->getBody();
            $decoded = json_decode($body, true);
            return is_array($decoded) ? $decoded : [];
        } catch (\Exception $e) {
            if ($e instanceof ImmichHttpException && $e->getStatus() === 403) {
                // Logged as a warning above
                throw $e;
            }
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
            $response = $client->get($url, $this->clientOptions($url, [
                'headers'     => $this->authHeaders(),
                'timeout'     => 60,
                'http_errors' => false,
            ]));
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
            $response = $client->post($url, $this->clientOptions($url, [
                'headers' => $this->authHeaders() + [
                    'Content-Type' => 'application/json',
                    'Accept'       => 'application/octet-stream',
                ],
                'body'        => json_encode($body),
                'http_errors' => false,
            ]));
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
