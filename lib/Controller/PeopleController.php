<?php

/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */


declare(strict_types=1);

namespace OCA\IntegrationImmich\Controller;

use OCA\IntegrationImmich\AppInfo\Application;
use OCA\IntegrationImmich\Service\ImmichService;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\DataDownloadResponse;
use OCP\AppFramework\Http\JSONResponse;
use OCP\IRequest;
use Psr\Log\LoggerInterface;

class PeopleController extends Controller {
    public function __construct(
        IRequest $request,
        private ImmichService $immichService,
        private LoggerInterface $logger,
    ) {
        parent::__construct(Application::APP_ID, $request);
    }

    private function errorResponse(string $context, \Exception $e): JSONResponse {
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
    public function index(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(
                ['error' => 'Immich is not configured'],
                Http::STATUS_PRECONDITION_FAILED
            );
        }

        try {
            $people = $this->immichService->getPeople();
            return new JSONResponse($people);
        } catch (\Exception $e) {
            return $this->errorResponse('people list', $e);
        }
    }

    #[NoAdminRequired]
    #[NoCSRFRequired]
    public function assets(string $id): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(
                ['error' => 'Immich is not configured'],
                Http::STATUS_PRECONDITION_FAILED
            );
        }
        if (!preg_match(ImmichService::UUID_PATTERN, $id)) {
            return new JSONResponse(['error' => 'Invalid person ID format'], Http::STATUS_BAD_REQUEST);
        }

        try {
            $assets = $this->immichService->getPersonAssets($id);
            return new JSONResponse($assets);
        } catch (\Exception $e) {
            return $this->errorResponse('person assets', $e);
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
        if (!preg_match(ImmichService::UUID_PATTERN, $id)) {
            return new JSONResponse(['error' => 'Invalid person ID format'], Http::STATUS_BAD_REQUEST);
        }

        try {
            $result = $this->immichService->getPersonThumbnail($id);
            $response = new DataDownloadResponse(
                $result['body'],
                $id . '.jpg',
                $result['contentType'] ?? 'image/jpeg'
            );
            $response->cacheFor(3600);
            return $response;
        } catch (\Exception $e) {
            return $this->errorResponse('person thumbnail', $e);
        }
    }

    #[NoAdminRequired]
    public function rename(string $id): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(['error' => 'Immich is not configured'], Http::STATUS_PRECONDITION_FAILED);
        }
        if (!preg_match(ImmichService::UUID_PATTERN, $id)) {
            return new JSONResponse(['error' => 'Invalid person ID format'], Http::STATUS_BAD_REQUEST);
        }
        $name = trim((string)$this->request->getParam('name', ''));
        if ($name === '' || mb_strlen($name) > 255) {
            return new JSONResponse(['error' => 'name is required'], Http::STATUS_BAD_REQUEST);
        }
        try {
            return new JSONResponse($this->immichService->renamePerson($id, $name));
        } catch (\Exception $e) {
            return $this->errorResponse('person rename', $e);
        }
    }

    #[NoAdminRequired]
    public function merge(string $id): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(['error' => 'Immich is not configured'], Http::STATUS_PRECONDITION_FAILED);
        }
        if (!preg_match(ImmichService::UUID_PATTERN, $id)) {
            return new JSONResponse(['error' => 'Invalid person ID format'], Http::STATUS_BAD_REQUEST);
        }
        $ids = $this->request->getParam('ids', []);
        if (!is_array($ids) || $ids === []) {
            return new JSONResponse(['error' => 'ids must be a non-empty array'], Http::STATUS_BAD_REQUEST);
        }
        foreach ($ids as $otherId) {
            if (!preg_match(ImmichService::UUID_PATTERN, (string)$otherId)) {
                return new JSONResponse(['error' => 'Invalid person ID format'], Http::STATUS_BAD_REQUEST);
            }
            if ((string)$otherId === $id) {
                return new JSONResponse(['error' => 'Cannot merge a person into itself'], Http::STATUS_BAD_REQUEST);
            }
        }
        try {
            return new JSONResponse($this->immichService->mergePeople(array_map('strval', $ids), $id));
        } catch (\Exception $e) {
            return $this->errorResponse('people merge', $e);
        }
    }

    #[NoAdminRequired]
    public function reassign(string $id): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(['error' => 'Immich is not configured'], Http::STATUS_PRECONDITION_FAILED);
        }
        if (!preg_match(ImmichService::UUID_PATTERN, $id)) {
            return new JSONResponse(['error' => 'Invalid person ID format'], Http::STATUS_BAD_REQUEST);
        }
        $assetId = (string)$this->request->getParam('assetId', '');
        $toPersonId = (string)$this->request->getParam('toPersonId', '');
        if (!preg_match(ImmichService::UUID_PATTERN, $assetId) || !preg_match(ImmichService::UUID_PATTERN, $toPersonId)) {
            return new JSONResponse(['error' => 'assetId and toPersonId must be UUIDs'], Http::STATUS_BAD_REQUEST);
        }
        if ($toPersonId === $id) {
            return new JSONResponse(['error' => 'Face already belongs to this person'], Http::STATUS_BAD_REQUEST);
        }
        try {
            return new JSONResponse($this->immichService->reassignFaces($id, $assetId, $toPersonId));
        } catch (\Exception $e) {
            return $this->errorResponse('face reassign', $e);
        }
    }
}
