<?php

/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */


declare(strict_types=1);

namespace OCA\IntegrationImmich\Controller;

use OCA\IntegrationImmich\AppInfo\Application;
use OCA\IntegrationImmich\Service\ImmichHttpException;
use OCA\IntegrationImmich\Service\ImmichService;
use OCA\IntegrationImmich\Service\LockedSession;
use OCA\IntegrationImmich\Service\SearchFolderStore;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\DataDownloadResponse;
use OCP\AppFramework\Http\JSONResponse;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\Files\NotFoundException;
use OCP\IRequest;
use Psr\Log\LoggerInterface;

class AssetsController extends Controller {
    public function __construct(
        IRequest $request,
        private ImmichService $immichService,
        private IRootFolder $rootFolder,
        private ?string $userId,
        private LoggerInterface $logger,
        private LockedSession $lockedSession,
        private ?SearchFolderStore $folderStore = null,
    ) {
        parent::__construct(Application::APP_ID, $request);
    }

    /** A request for the Locked Folder's assets (locked=1), served by its unlocked session. */
    private function isLockedRequest(): bool {
        return $this->request->getParam('locked') === '1';
    }

    /**
     * The service for this request: the Locked Folder's session for a locked request (null when
     * the person has not signed in here), else the API key's.
     */
    private function immich(): ?ImmichService {
        if (!$this->isLockedRequest()) {
            return $this->immichService;
        }
        $token = $this->lockedSession->token($this->immichService->getServerUrl());
        return $token === null ? null : $this->immichService->withSession($token);
    }

    /** 423: the Locked Folder needs the sign-in or the PIN again. */
    private function lockedResponse(array $data = []): JSONResponse {
        return new JSONResponse(['error' => 'The Locked Folder is locked', 'locked' => true] + $data, Http::STATUS_LOCKED);
    }

    /** Immich refused the Locked Folder's session: its PIN lapsed, or it was signed out. */
    private function isLockedRefusal(\Exception $e): bool {
        return $e instanceof ImmichHttpException && $e->getStatus() === Http::STATUS_UNAUTHORIZED && $this->isLockedRequest();
    }

    private function errorResponse(string $context, \Exception $e): JSONResponse {
        if ($this->isLockedRefusal($e)) {
            return $this->lockedResponse();
        }
        $this->logger->error('Immich ' . $context . ' failed: ' . $e->getMessage(), [
            'app' => Application::APP_ID,
            'exception' => $e,
        ]);
        return new JSONResponse(
            ['error' => 'An internal error occurred'],
            Http::STATUS_INTERNAL_SERVER_ERROR
        );
    }

    #[NoAdminRequired]
    #[NoCSRFRequired]
    public function timeline(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(
                ['error' => 'Immich is not configured'],
                Http::STATUS_PRECONDITION_FAILED
            );
        }
        $immich = $this->immich();
        if ($immich === null) {
            return $this->lockedResponse();
        }

        try {
            $timeBucket = $this->request->getParam('timeBucket');
            $size = $this->request->getParam('size', 'MONTH');
            $personId = $this->request->getParam('personId');
            $albumId = $this->request->getParam('albumId');
            $assetType = $this->request->getParam('assetType');
            $userId = $this->request->getParam('userId');
            $withPartners = $this->request->getParam('withPartners') === 'true';
            $isFavoriteParam = $this->request->getParam('isFavorite');
            $isFavorite = $isFavoriteParam === 'true';
            $visibility = match ($this->request->getParam('visibility')) {
                'archive' => 'archive',
                'locked' => $this->isLockedRequest() ? 'locked' : 'timeline',
                default => 'timeline',
            };
            $isTrashed = $this->request->getParam('isTrashed') === 'true';

            if ($userId !== null && $userId !== '' && (!is_string($userId) || !preg_match(ImmichService::UUID_PATTERN, $userId))) {
                return new JSONResponse(['error' => 'Invalid user ID format'], Http::STATUS_BAD_REQUEST);
            }

            if ($timeBucket) {
                $data = $immich->getTimelineBucket($timeBucket, $size, $personId, $albumId, null, $isFavorite, $userId, $withPartners, $visibility, $isTrashed);
                // Immich timeline/bucket does not support assetType filtering.
                // Immich returns isImage (bool) instead of a type field — filter in PHP.
                if ($assetType === 'IMAGE') {
                    $data = array_values(array_filter(
                        $data,
                        static fn(array $asset): bool => (bool)($asset['isImage'] ?? true)
                    ));
                } elseif ($assetType === 'VIDEO') {
                    $data = array_values(array_filter(
                        $data,
                        static fn(array $asset): bool => !($asset['isImage'] ?? true)
                    ));
                }
            } else {
                $data = $immich->getTimelineBuckets($size, $personId, $albumId, null, $isFavorite, $userId, $withPartners, $visibility, $isTrashed);
            }

            return new JSONResponse($data);
        } catch (\Exception $e) {
            return $this->errorResponse('timeline', $e);
        }
    }

    #[NoAdminRequired]
    #[NoCSRFRequired]
    public function memories(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(['error' => 'Immich is not configured'], Http::STATUS_PRECONDITION_FAILED);
        }
        $for = $this->request->getParam('for', '');
        $type = $this->request->getParam('type', '');
        if ($for !== '' && !is_string($for)) { $for = ''; }
        if ($type !== '' && !in_array($type, ['on_this_day', 'birthday'], true)) { $type = ''; }
        try {
            return new JSONResponse($this->immichService->getMemories($for ?: null, $type ?: null));
        } catch (\Exception $e) {
            return $this->errorResponse('memories', $e);
        }
    }

    #[NoAdminRequired]
    public function restoreTrash(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(['error' => 'Immich is not configured'], Http::STATUS_PRECONDITION_FAILED);
        }
        $ids = $this->request->getParam('ids', []);
        if ($ids === null || $ids === '' || $ids === []) {
            try {
                return new JSONResponse($this->immichService->restoreAllTrash());
            } catch (\Exception $e) {
                return $this->errorResponse('trash restore all', $e);
            }
        }
        if (!is_array($ids)) { $ids = [$ids]; }
        foreach ($ids as $id) {
            if (!preg_match(ImmichService::UUID_PATTERN, (string)$id)) {
                return new JSONResponse(['error' => 'Invalid asset ID format'], Http::STATUS_BAD_REQUEST);
            }
        }
        try {
            return new JSONResponse($this->immichService->restoreAssets(array_values(array_map('strval', $ids))));
        } catch (\Exception $e) {
            return $this->errorResponse('trash restore assets', $e);
        }
    }

    #[NoAdminRequired]
    #[NoCSRFRequired]
    public function partners(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(['error' => 'Immich is not configured'], Http::STATUS_PRECONDITION_FAILED);
        }

        try {
            return new JSONResponse($this->immichService->getPartners());
        } catch (\Exception $e) {
            return $this->errorResponse('partners', $e);
        }
    }

    #[NoAdminRequired]
    public function sharedPartners(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(['error' => 'Immich is not configured'], Http::STATUS_PRECONDITION_FAILED);
        }
        try {
            return new JSONResponse($this->immichService->getSharedWithPartners());
        } catch (\Exception $e) {
            return $this->errorResponse('shared partners', $e);
        }
    }

    #[NoAdminRequired]
    public function createPartner(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(['error' => 'Immich is not configured'], Http::STATUS_PRECONDITION_FAILED);
        }
        $sharedWithId = $this->request->getParam('sharedWithId');
        if (!is_string($sharedWithId) || !preg_match(ImmichService::UUID_PATTERN, $sharedWithId)) {
            return new JSONResponse(['error' => 'sharedWithId must be a UUID'], Http::STATUS_BAD_REQUEST);
        }
        try {
            return new JSONResponse($this->immichService->createPartner($sharedWithId), Http::STATUS_CREATED);
        } catch (\Exception $e) {
            return $this->errorResponse('partner create', $e);
        }
    }

    #[NoAdminRequired]
    public function updatePartner(string $id): JSONResponse {
        if (!preg_match(ImmichService::UUID_PATTERN, $id)) {
            return new JSONResponse(['error' => 'Invalid partner ID format'], Http::STATUS_BAD_REQUEST);
        }
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(['error' => 'Immich is not configured'], Http::STATUS_PRECONDITION_FAILED);
        }
        $inTimeline = $this->request->getParam('inTimeline');
        if ($inTimeline !== true && $inTimeline !== false && $inTimeline !== 'true' && $inTimeline !== 'false') {
            return new JSONResponse(['error' => 'inTimeline must be a boolean'], Http::STATUS_BAD_REQUEST);
        }
        try {
            return new JSONResponse($this->immichService->updatePartner($id, $inTimeline === true || $inTimeline === 'true'));
        } catch (\Exception $e) {
            return $this->errorResponse('partner update', $e);
        }
    }

    #[NoAdminRequired]
    public function removePartner(string $id): JSONResponse {
        if (!preg_match(ImmichService::UUID_PATTERN, $id)) {
            return new JSONResponse(['error' => 'Invalid partner ID format'], Http::STATUS_BAD_REQUEST);
        }
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(['error' => 'Immich is not configured'], Http::STATUS_PRECONDITION_FAILED);
        }
        try {
            return new JSONResponse($this->immichService->removePartner($id));
        } catch (\Exception $e) {
            return $this->errorResponse('partner remove', $e);
        }
    }

    #[NoAdminRequired]
    #[NoCSRFRequired]
    public function show(string $id): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(
                ['error' => 'Immich is not configured'],
                Http::STATUS_PRECONDITION_FAILED
            );
        }
        $immich = $this->immich();
        if ($immich === null) {
            return $this->lockedResponse();
        }
        if (!preg_match(ImmichService::UUID_PATTERN, $id)) {
            return new JSONResponse(['error' => 'Invalid asset ID format'], Http::STATUS_BAD_REQUEST);
        }

        try {
            $data = $immich->getAsset($id);
            return new JSONResponse($data);
        } catch (\Exception $e) {
            return $this->errorResponse('asset info', $e);
        }
    }

    #[NoAdminRequired]
    public function update(string $id): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(['error' => 'Immich is not configured'], Http::STATUS_PRECONDITION_FAILED);
        }
        if (!preg_match(ImmichService::UUID_PATTERN, $id)) {
            return new JSONResponse(['error' => 'Invalid asset ID format'], Http::STATUS_BAD_REQUEST);
        }
        $allowed = ['isFavorite', 'isArchived', 'description'];
        $data = array_intersect_key($this->request->getParams(), array_flip($allowed));
        if (empty($data)) {
            return new JSONResponse(['error' => 'No valid fields provided'], Http::STATUS_BAD_REQUEST);
        }
        try {
            $result = $this->immichService->updateAsset($id, $data);
            return new JSONResponse($result);
        } catch (\Exception $e) {
            return $this->errorResponse('asset update', $e);
        }
    }

    #[NoAdminRequired]
    #[NoCSRFRequired]
    public function thumbnail(string $id): DataDownloadResponse|JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(
                ['error' => 'Immich is not configured'],
                Http::STATUS_PRECONDITION_FAILED
            );
        }
        $immich = $this->immich();
        if ($immich === null) {
            return $this->lockedResponse();
        }
        if (!preg_match(ImmichService::UUID_PATTERN, $id)) {
            return new JSONResponse(['error' => 'Invalid asset ID format'], Http::STATUS_BAD_REQUEST);
        }

        try {
            $size = $this->request->getParam('size', 'thumbnail');
            $size = in_array($size, ['thumbnail', 'preview'], true) ? $size : 'thumbnail';
            $result = $immich->getAssetThumbnail($id, $size);
            $response = new DataDownloadResponse(
                $result['body'],
                $id . '.jpg',
                $result['contentType'] ?? 'image/jpeg'
            );
            // The Locked Folder's thumbnails stay out of the browser's cache once it is locked again.
            if (!$this->isLockedRequest()) {
                $response->cacheFor(3600);
            }
            return $response;
        } catch (\Exception $e) {
            return $this->errorResponse('thumbnail', $e);
        }
    }

    #[NoAdminRequired]
    #[NoCSRFRequired]
    public function original(string $id): DataDownloadResponse|JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(
                ['error' => 'Immich is not configured'],
                Http::STATUS_PRECONDITION_FAILED
            );
        }
        $immich = $this->immich();
        if ($immich === null) {
            return $this->lockedResponse();
        }
        if (!preg_match(ImmichService::UUID_PATTERN, $id)) {
            return new JSONResponse(['error' => 'Invalid asset ID format'], Http::STATUS_BAD_REQUEST);
        }

        try {
            $result = $immich->getAssetOriginal($id);
            $response = new DataDownloadResponse(
                $result['body'],
                $id,
                $result['contentType'] ?? 'application/octet-stream'
            );
            return $response;
        } catch (\Exception $e) {
            return $this->errorResponse('original', $e);
        }
    }

    #[NoAdminRequired]
    #[NoCSRFRequired]
    public function videoStream(string $id): DataDownloadResponse|JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(
                ['error' => 'Immich is not configured'],
                Http::STATUS_PRECONDITION_FAILED
            );
        }
        $immich = $this->immich();
        if ($immich === null) {
            return $this->lockedResponse();
        }
        if (!preg_match(ImmichService::UUID_PATTERN, $id)) {
            return new JSONResponse(['error' => 'Invalid asset ID format'], Http::STATUS_BAD_REQUEST);
        }

        try {
            $rangeHeader = $this->request->getHeader('Range') ?? '';
            if ($rangeHeader !== '' && !preg_match('/^bytes=(\d+-\d*|-\d+)(,\s*(\d+-\d*|-\d+))*$/', $rangeHeader)) {
                $rangeHeader = '';
            }
            $result = $immich->getVideoStream($id, $rangeHeader);
            // Immich's status is passed on as it is, but a lapsed PIN must ask for it again.
            if ($this->isLockedRequest() && (int)($result['statusCode'] ?? 0) === Http::STATUS_UNAUTHORIZED) {
                return $this->lockedResponse();
            }

            $response = new DataDownloadResponse(
                $result['body'],
                $id,
                $result['contentType']
            );

            // Override Content-Disposition so the browser plays the video inline
            $response->addHeader('Content-Disposition', 'inline');
            $response->addHeader('Accept-Ranges', $result['acceptRanges'] ?: 'bytes');

            if ($result['contentLength'] !== '') {
                $response->addHeader('Content-Length', $result['contentLength']);
            }
            if ($result['contentRange'] !== '') {
                $response->addHeader('Content-Range', $result['contentRange']);
            }

            $response->setStatus((int)($result['statusCode'] ?? Http::STATUS_OK));

            return $response;
        } catch (\Exception $e) {
            return $this->errorResponse('video stream', $e);
        }
    }

    #[NoAdminRequired]
    #[NoCSRFRequired]
    public function mapMarkers(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(
                ['error' => 'Immich is not configured'],
                Http::STATUS_PRECONDITION_FAILED
            );
        }

        try {
            $markers = $this->immichService->getMapMarkers();
            return new JSONResponse($markers);
        } catch (\Exception $e) {
            return $this->errorResponse('map markers', $e);
        }
    }

    #[NoAdminRequired]
    #[NoCSRFRequired]
    public function searchLocation(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(
                ['error' => 'Immich is not configured'],
                Http::STATUS_PRECONDITION_FAILED
            );
        }

        $field = $this->request->getParam('field', '');
        $value = $this->request->getParam('value', '');
        if ($field === '' || $value === '') {
            return new JSONResponse(['error' => 'field and value are required'], Http::STATUS_BAD_REQUEST);
        }

        $allowedFields = ['exifInfo.city', 'exifInfo.country', 'exifInfo.state', 'city', 'country', 'state'];
        if (!in_array($field, $allowedFields, true)) {
            return new JSONResponse(['error' => 'Invalid field'], Http::STATUS_BAD_REQUEST);
        }

        try {
            $data = $this->immichService->searchByLocation($field, $value);
            return new JSONResponse($data);
        } catch (\Exception $e) {
            return $this->errorResponse('search location', $e);
        }
    }

    #[NoAdminRequired]
    #[NoCSRFRequired]
    public function searchSmart(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(
                ['error' => 'Immich is not configured'],
                Http::STATUS_PRECONDITION_FAILED
            );
        }

        $query = trim((string)$this->request->getParam('query', ''));
        if (mb_strlen($query) > 500) {
            return new JSONResponse(['error' => 'query is too long'], Http::STATUS_BAD_REQUEST);
        }
        $filters = $this->parseSearchFilters();
        if ($filters instanceof JSONResponse) {
            return $filters;
        }

        // "Find similar": use this photo's search embedding instead of a text.
        $similar = trim((string)$this->request->getParam('similar', ''));
        if ($similar !== '') {
            if (!preg_match(ImmichService::UUID_PATTERN, $similar)) {
                return new JSONResponse(['error' => 'Invalid asset ID format'], Http::STATUS_BAD_REQUEST);
            }
            // Results are ranked either by the photo or by the text, not both.
            if ($query !== '') {
                return new JSONResponse(['error' => 'query and similar cannot be combined'], Http::STATUS_BAD_REQUEST);
            }
            $filters['similarAssetId'] = $similar;
        }

        if ($query === '' && count(array_filter($filters, static fn($v) => $v !== [] && $v !== null)) === 0) {
            return new JSONResponse(['error' => 'query or a filter is required'], Http::STATUS_BAD_REQUEST);
        }
        $page = max(1, (int)$this->request->getParam('page', '1'));

        try {
            $data = $this->immichService->searchSmart($query, $page, ImmichService::SMART_SEARCH_PAGE_SIZE, $filters);
            return new JSONResponse($data);
        } catch (ImmichHttpException $e) {
            // Immich answers 400 "Asset … has no embedding" for photos it has not indexed yet.
            if ($e->getStatus() === 400 && str_contains($e->getMessage(), 'embedding')) {
                return new JSONResponse(['error' => 'not_indexed'], Http::STATUS_CONFLICT);
            }
            return $this->errorResponse('search smart', $e);
        } catch (\Exception $e) {
            return $this->errorResponse('search smart', $e);
        }
    }

    /**
     * The filters of a search from the request (people, dates, album, folder,
     * text in the photo, camera, type), or a 400 response if one is invalid.
     *
     * @return array<string, mixed>|JSONResponse
     */
    private function parseSearchFilters(): array|JSONResponse {
        // Optional people filter: comma-separated Immich person IDs. A photo must show all of them.
        $personIds = [];
        $personParam = trim((string)$this->request->getParam('personIds', ''));
        if ($personParam !== '') {
            $personIds = array_values(array_unique(array_filter(array_map('trim', explode(',', $personParam)))));
            if (count($personIds) > ImmichService::SMART_SEARCH_MAX_PEOPLE) {
                return new JSONResponse(['error' => 'too many people'], Http::STATUS_BAD_REQUEST);
            }
            foreach ($personIds as $personId) {
                if (!preg_match(ImmichService::UUID_PATTERN, $personId)) {
                    return new JSONResponse(['error' => 'Invalid person ID format'], Http::STATUS_BAD_REQUEST);
                }
            }
        }
        $filters = ['personIds' => $personIds];

        // Date range: ISO-8601 instants, takenAfter inclusive and takenBefore exclusive.
        // The frontend computes them in the user's local time zone; they are sent to Immich in UTC.
        foreach (['takenAfter', 'takenBefore'] as $key) {
            $value = trim((string)$this->request->getParam($key, ''));
            if ($value === '') {
                continue;
            }
            $date = self::parseSearchDate($value);
            if ($date === null) {
                return new JSONResponse(['error' => 'Invalid date'], Http::STATUS_BAD_REQUEST);
            }
            $filters[$key] = $date;
        }
        if (isset($filters['takenAfter'], $filters['takenBefore']) && $filters['takenAfter'] > $filters['takenBefore']) {
            [$filters['takenAfter'], $filters['takenBefore']] = [$filters['takenBefore'], $filters['takenAfter']];
        }

        $albumId = trim((string)$this->request->getParam('albumId', ''));
        if ($albumId !== '') {
            if (!preg_match(ImmichService::UUID_PATTERN, $albumId)) {
                return new JSONResponse(['error' => 'Invalid album ID format'], Http::STATUS_BAD_REQUEST);
            }
            $filters['albumId'] = $albumId;
        }

        $tagId = trim((string)$this->request->getParam('tagId', ''));
        if ($tagId !== '') {
            if (!preg_match(ImmichService::UUID_PATTERN, $tagId)) {
                return new JSONResponse(['error' => 'Invalid tag ID format'], Http::STATUS_BAD_REQUEST);
            }
            $filters['tagId'] = $tagId;
        }

        // Free-text filters: folder (part of the file path), text in the photo (OCR), camera, place.
        foreach (['folder' => 1000, 'ocr' => 200, 'make' => 100, 'model' => 100, 'country' => 100, 'state' => 100, 'city' => 100] as $key => $maxLength) {
            $value = trim((string)$this->request->getParam($key, ''));
            if ($value === '') {
                continue;
            }
            if (mb_strlen($value) > $maxLength) {
                return new JSONResponse(['error' => $key . ' is too long'], Http::STATUS_BAD_REQUEST);
            }
            $filters[$key] = $value;
        }

        $type = (string)$this->request->getParam('type', '');
        if ($type !== '') {
            if (!in_array($type, ['IMAGE', 'VIDEO'], true)) {
                return new JSONResponse(['error' => 'Invalid type'], Http::STATUS_BAD_REQUEST);
            }
            $filters['type'] = $type;
        }

        return $filters;
    }

    /**
     * What is in the photos matching the filters, for the lists of the search
     * (see ImmichService::getSearchFacets()). `facets` names the lists, e.g.
     * facets=people,cameras; the description is not needed (it does not limit).
     */
    #[NoAdminRequired]
    #[NoCSRFRequired]
    public function searchFacets(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(
                ['error' => 'Immich is not configured'],
                Http::STATUS_PRECONDITION_FAILED
            );
        }
        $facets = array_values(array_unique(array_filter(array_map('trim', explode(',', (string)$this->request->getParam('facets', ''))))));
        if ($facets === [] || array_diff($facets, ImmichService::SEARCH_FACETS) !== []) {
            return new JSONResponse(['error' => 'Invalid facets'], Http::STATUS_BAD_REQUEST);
        }
        $filters = $this->parseSearchFilters();
        if ($filters instanceof JSONResponse) {
            return $filters;
        }
        try {
            return new JSONResponse($this->immichService->getSearchFacets($filters, $facets));
        } catch (\Exception $e) {
            return $this->errorResponse('search facets', $e);
        }
    }

    /**
     * All folders with photos the user sees, for the folder field of the search:
     * {base, folders, stale}. Collecting the folders of partner-shared photos takes
     * seconds, so the list is kept (SearchFolderStore) and answered at once; `stale`
     * says it is older than SearchFolderStore::MAX_AGE, and the frontend then asks
     * again with refresh=1, which collects it anew.
     */
    #[NoAdminRequired]
    #[NoCSRFRequired]
    public function searchFolders(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(
                ['error' => 'Immich is not configured'],
                Http::STATUS_PRECONDITION_FAILED
            );
        }
        try {
            $userId = (string)$this->userId;
            $serverUrl = $this->immichService->getServerUrl();
            $refresh = $this->request->getParam('refresh') === '1';
            $stored = $this->folderStore?->load($userId, $serverUrl);
            $resume = $stored !== null && $stored['nextPage'] !== null;
            if ($refresh || $stored === null || $resume) {
                // A list left unfinished (time budget) is continued; a refresh starts anew.
                $collected = $resume && !$refresh
                    ? $this->immichService->collectTimelineFolders($stored['nextPage'], $stored['folders'])
                    : $this->immichService->collectTimelineFolders();
                if ($collected !== null) {
                    $time = $resume && !$refresh ? $stored['time'] : time();
                    $stored = ['folders' => $collected['folders'], 'time' => $time, 'nextPage' => $collected['nextPage']];
                    $this->folderStore?->save($userId, $serverUrl, $stored['folders'], $time, $stored['nextPage']);
                }
            }
            $complete = $stored === null || $stored['nextPage'] === null;
            $stale = !$refresh && $complete && $stored !== null && time() - $stored['time'] > SearchFolderStore::MAX_AGE;
            return new JSONResponse($this->immichService->getFolderSuggestions($stored['folders'] ?? []) + ['stale' => $stale, 'complete' => $complete]);
        } catch (\Exception $e) {
            return $this->errorResponse('search folders', $e);
        }
    }

    /**
     * An ISO-8601 date-time with a time zone (e.g. 2024-01-01T00:00:00.000+02:00 or …Z),
     * normalised to UTC as Immich expects it; null if invalid or outside 1800–2200.
     */
    private static function parseSearchDate(string $value): ?string {
        if (!preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/', $value)) {
            return null;
        }
        try {
            $date = new \DateTimeImmutable($value);
        } catch (\Exception $e) {
            return null;
        }
        $utc = $date->setTimezone(new \DateTimeZone('UTC'));
        $year = (int)$utc->format('Y');
        if ($year < 1800 || $year > 2200) {
            return null;
        }
        return $utc->format('Y-m-d\\TH:i:s.v\\Z');
    }

    #[NoAdminRequired]
    #[NoCSRFRequired]
    public function searchCameras(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(
                ['error' => 'Immich is not configured'],
                Http::STATUS_PRECONDITION_FAILED
            );
        }
        try {
            return new JSONResponse($this->immichService->getCameras());
        } catch (\Exception $e) {
            return $this->errorResponse('search cameras', $e);
        }
    }

    /** The places of the photos the user sees, for the place filter of the search. */
    #[NoAdminRequired]
    #[NoCSRFRequired]
    public function searchPlaces(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(
                ['error' => 'Immich is not configured'],
                Http::STATUS_PRECONDITION_FAILED
            );
        }
        try {
            return new JSONResponse($this->immichService->getPlaces());
        } catch (\Exception $e) {
            return $this->errorResponse('search places', $e);
        }
    }

    /** The user's own tags, for the tag filter of the search. */
    #[NoAdminRequired]
    #[NoCSRFRequired]
    public function searchTags(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(
                ['error' => 'Immich is not configured'],
                Http::STATUS_PRECONDITION_FAILED
            );
        }
        try {
            return new JSONResponse($this->immichService->getTags());
        } catch (\Exception $e) {
            return $this->errorResponse('search tags', $e);
        }
    }

    #[NoAdminRequired]
    public function createTag(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(['error' => 'Immich is not configured'], Http::STATUS_PRECONDITION_FAILED);
        }
        $name = trim((string)$this->request->getParam('name', ''));
        if ($name === '' || mb_strlen($name) > 255) {
            return new JSONResponse(['error' => 'name is required'], Http::STATUS_BAD_REQUEST);
        }
        $color = $this->request->getParam('color');
        $parentId = $this->request->getParam('parentId');
        if (($color !== null && $color !== '' && !is_string($color)) || ($parentId !== null && $parentId !== '' && (!is_string($parentId) || !preg_match(ImmichService::UUID_PATTERN, $parentId)))) {
            return new JSONResponse(['error' => 'Invalid color or parentId'], Http::STATUS_BAD_REQUEST);
        }
        try {
            return new JSONResponse($this->immichService->createTag($name, is_string($color) ? $color : null, is_string($parentId) ? $parentId : null), Http::STATUS_CREATED);
        } catch (\Exception $e) {
            return $this->errorResponse('tag create', $e);
        }
    }

    #[NoAdminRequired]
    public function tagAssets(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(['error' => 'Immich is not configured'], Http::STATUS_PRECONDITION_FAILED);
        }
        $tagIds = $this->request->getParam('tagIds', []);
        $assetIds = $this->request->getParam('assetIds', []);
        $remove = $this->request->getParam('remove', false) === true || $this->request->getParam('remove', false) === 'true';
        if (!is_array($tagIds) || $tagIds === [] || !is_array($assetIds) || $assetIds === []) {
            return new JSONResponse(['error' => 'tagIds and assetIds must be non-empty arrays'], Http::STATUS_BAD_REQUEST);
        }
        foreach (array_merge($tagIds, $assetIds) as $id) {
            if (!preg_match(ImmichService::UUID_PATTERN, (string)$id)) {
                return new JSONResponse(['error' => 'Invalid ID format'], Http::STATUS_BAD_REQUEST);
            }
        }
        try {
            $result = $remove
                ? $this->immichService->untagAssets(array_values(array_map('strval', $tagIds)), array_values(array_map('strval', $assetIds)))
                : $this->immichService->tagAssets(array_values(array_map('strval', $tagIds)), array_values(array_map('strval', $assetIds)));
            return new JSONResponse($result);
        } catch (\Exception $e) {
            return $this->errorResponse($remove ? 'tag remove' : 'tag assign', $e);
        }
    }

    #[NoAdminRequired]
    #[NoCSRFRequired]
    public function explore(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(
                ['error' => 'Immich is not configured'],
                Http::STATUS_PRECONDITION_FAILED
            );
        }

        try {
            $data = $this->immichService->getExplore();
            return new JSONResponse($data);
        } catch (\Exception $e) {
            return $this->errorResponse('explore', $e);
        }
    }

    #[NoAdminRequired]
    public function downloadAssets(): DataDownloadResponse|JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(
                ['error' => 'Immich is not configured'],
                Http::STATUS_PRECONDITION_FAILED
            );
        }
        $immich = $this->immich();
        if ($immich === null) {
            return $this->lockedResponse();
        }

        $assetIds = $this->request->getParam('assetIds', []);
        if (!is_array($assetIds)) {
            $assetIds = [$assetIds];
        }

        if (empty($assetIds)) {
            return new JSONResponse(['error' => 'assetIds must be a non-empty array'], Http::STATUS_BAD_REQUEST);
        }

        foreach ($assetIds as $id) {
            if (!preg_match(ImmichService::UUID_PATTERN, (string)$id)) {
                return new JSONResponse(['error' => 'Invalid asset ID format'], Http::STATUS_BAD_REQUEST);
            }
        }

        try {
            if (count($assetIds) === 1) {
                // Single asset → GET /api/assets/{id}/original
                $assetId = (string) $assetIds[0];
                $asset = $immich->getAsset($assetId);
                $fileName = basename($asset['originalFileName'] ?? ($assetId . '.bin'));

                $result = $immich->getAssetOriginal($assetId);
                $response = new DataDownloadResponse(
                    $result['body'],
                    $fileName,
                    $result['contentType'] ?? 'application/octet-stream'
                );
                return $response;
            }

            // Multiple assets → POST /api/download/archive → Immich builds the ZIP
            $zipName = 'immich-download-' . date('Y-m-d') . '.zip';
            $result = $immich->downloadArchive(array_values(array_map('strval', $assetIds)));
            $response = new DataDownloadResponse(
                $result['body'],
                $zipName,
                'application/zip'
            );
            return $response;
        } catch (\Exception $e) {
            return $this->errorResponse('download', $e);
        }
    }

    #[NoAdminRequired]
    public function deleteAssets(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(
                ['error' => 'Immich is not configured'],
                Http::STATUS_PRECONDITION_FAILED
            );
        }
        $immich = $this->immich();
        if ($immich === null) {
            return $this->lockedResponse();
        }

        $assetIds = $this->request->getParam('assetIds', []);
        if (!is_array($assetIds)) {
            $assetIds = [$assetIds];
        }

        if (empty($assetIds)) {
            return new JSONResponse(['error' => 'assetIds must be a non-empty array'], Http::STATUS_BAD_REQUEST);
        }

        foreach ($assetIds as $id) {
            if (!preg_match(ImmichService::UUID_PATTERN, (string)$id)) {
                return new JSONResponse(['error' => 'Invalid asset ID format'], Http::STATUS_BAD_REQUEST);
            }
        }

        try {
            $immich->deleteAssets(array_values(array_map('strval', $assetIds)));
            return new JSONResponse(['success' => true]);
        } catch (\Exception $e) {
            return $this->errorResponse('delete assets', $e);
        }
    }

    #[NoAdminRequired]
    public function visibility(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(
                ['error' => 'Immich is not configured'],
                Http::STATUS_PRECONDITION_FAILED
            );
        }
        $immich = $this->immich();
        if ($immich === null) {
            return $this->lockedResponse();
        }

        $assetIds = $this->request->getParam('assetIds', []);
        if (!is_array($assetIds) || empty($assetIds)) {
            return new JSONResponse(['error' => 'assetIds must be a non-empty array'], Http::STATUS_BAD_REQUEST);
        }
        foreach ($assetIds as $id) {
            if (!preg_match(ImmichService::UUID_PATTERN, (string)$id)) {
                return new JSONResponse(['error' => 'Invalid asset ID format'], Http::STATUS_BAD_REQUEST);
            }
        }

        $visibility = $this->request->getParam('visibility', '');
        if (!in_array($visibility, ImmichService::VISIBILITIES, true)) {
            return new JSONResponse(['error' => 'Invalid visibility'], Http::STATUS_BAD_REQUEST);
        }

        try {
            $immich->setAssetsVisibility(array_values(array_map('strval', $assetIds)), $visibility);
            return new JSONResponse(['success' => true]);
        } catch (\Exception $e) {
            return $this->errorResponse('asset visibility', $e);
        }
    }

    #[NoAdminRequired]
    public function saveToNextcloud(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(
                ['error' => 'Immich is not configured'],
                Http::STATUS_PRECONDITION_FAILED
            );
        }
        $immich = $this->immich();
        if ($immich === null) {
            return $this->lockedResponse();
        }

        $assetIds = $this->request->getParam('assetIds', []);
        $path = $this->request->getParam('path', '');

        if (empty($assetIds) || !is_array($assetIds)) {
            return new JSONResponse(['error' => 'assetIds must be a non-empty array'], Http::STATUS_BAD_REQUEST);
        }

        if ($path === '' || $path === null) {
            return new JSONResponse(['error' => 'path is required'], Http::STATUS_BAD_REQUEST);
        }

        if ($this->userId === null) {
            return new JSONResponse(['error' => 'Not authenticated'], Http::STATUS_UNAUTHORIZED);
        }

        $userFolder = $this->rootFolder->getUserFolder($this->userId);
        $normalizedPath = trim((string)$path, '/');

        if (str_contains($normalizedPath, '..') || str_contains($normalizedPath, "\0")) {
            return new JSONResponse(['error' => 'Invalid path'], Http::STATUS_BAD_REQUEST);
        }

        try {
            $targetNode = $userFolder->get($normalizedPath);
            if (!($targetNode instanceof Folder)) {
                return new JSONResponse(['error' => 'Path is not a folder'], Http::STATUS_BAD_REQUEST);
            }
        } catch (NotFoundException $e) {
            return new JSONResponse(['error' => 'Folder not found'], Http::STATUS_NOT_FOUND);
        }

        $saved = 0;
        $savedIds = [];
        $failed = 0;
        $errors = [];

        foreach ($assetIds as $assetId) {
            try {
                // Fetch metadata to get the original filename
                $asset = $immich->getAsset((string)$assetId);
                $fileName = basename($asset['originalFileName'] ?? ($assetId . '.bin'));

                // Ensure unique filename in target folder
                $fileName = $this->getUniqueFileName($targetNode, (string)$fileName);

                // Fetch the original binary (works for images and videos)
                $result = $immich->getAssetOriginal((string)$assetId);

                // Write to Nextcloud — body is a stream, putContent accepts resource
                $file = $targetNode->newFile($fileName);
                $file->putContent($result['body']);

                $saved++;
                $savedIds[] = (string)$assetId;
            } catch (\Exception $e) {
                if ($this->isLockedRefusal($e)) {
                    // The PIN lapsed during the batch: the files saved so far stay, and the
                    // answer names them, so that saving again after the PIN skips them.
                    return $this->lockedResponse(['saved' => $saved, 'savedIds' => $savedIds, 'failed' => $failed, 'errors' => $errors]);
                }
                $failed++;
                $this->logger->error('Immich save-to-nextcloud failed for asset ' . $assetId . ': ' . $e->getMessage(), [
                    'app' => Application::APP_ID,
                    'exception' => $e,
                ]);
                $errors[] = ['id' => $assetId, 'error' => 'Failed to save asset'];
            }
        }

        return new JSONResponse(['saved' => $saved, 'savedIds' => $savedIds, 'failed' => $failed, 'errors' => $errors]);
    }

    private function getUniqueFileName(Folder $folder, string $fileName): string {
        if (!$folder->nodeExists($fileName)) {
            return $fileName;
        }

        $info = pathinfo($fileName);
        $name = $info['filename'];
        $ext = isset($info['extension']) ? '.' . $info['extension'] : '';

        for ($i = 1; $i <= 9999; $i++) {
            $candidate = $name . ' (' . $i . ')' . $ext;
            if (!$folder->nodeExists($candidate)) {
                return $candidate;
            }
        }

        // Fallback: append a unique suffix to guarantee uniqueness
        return $name . ' (' . uniqid('', true) . ')' . $ext;
    }
}
