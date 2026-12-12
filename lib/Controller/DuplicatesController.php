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
use OCP\AppFramework\Http\JSONResponse;
use OCP\IRequest;
use Psr\Log\LoggerInterface;

class DuplicatesController extends Controller {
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
        return new JSONResponse(['error' => 'An internal error occurred'], Http::STATUS_INTERNAL_SERVER_ERROR);
    }

    private function invalidUuids(mixed $ids): bool {
        if (!is_array($ids) || $ids === []) {
            return true;
        }
        foreach ($ids as $id) {
            if (!is_string($id) || !preg_match(ImmichService::UUID_PATTERN, $id)) {
                return true;
            }
        }
        return false;
    }

    #[NoAdminRequired]
    public function index(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(['error' => 'Immich is not configured'], Http::STATUS_PRECONDITION_FAILED);
        }
        try {
            return new JSONResponse($this->immichService->getDuplicates());
        } catch (\Exception $e) {
            return $this->errorResponse('duplicates list', $e);
        }
    }

    #[NoAdminRequired]
    public function resolve(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(['error' => 'Immich is not configured'], Http::STATUS_PRECONDITION_FAILED);
        }
        $groups = $this->request->getParam('groups');
        if (!is_array($groups) || $groups === []) {
            return new JSONResponse(['error' => 'groups must be a non-empty array'], Http::STATUS_BAD_REQUEST);
        }
        $clean = [];
        foreach ($groups as $group) {
            if (!is_array($group)) {
                return new JSONResponse(['error' => 'Each group must be an object'], Http::STATUS_BAD_REQUEST);
            }
            $duplicateId = $group['duplicateId'] ?? null;
            $keep = $group['keepAssetIds'] ?? null;
            $trash = $group['trashAssetIds'] ?? null;
            if (!is_string($duplicateId) || !preg_match(ImmichService::UUID_PATTERN, $duplicateId) || $this->invalidUuids($keep) || !is_array($trash)) {
                return new JSONResponse(['error' => 'Invalid duplicate group'], Http::STATUS_BAD_REQUEST);
            }
            foreach ($trash as $id) {
                if (!is_string($id) || !preg_match(ImmichService::UUID_PATTERN, $id)) {
                    return new JSONResponse(['error' => 'Invalid asset ID in trashAssetIds'], Http::STATUS_BAD_REQUEST);
                }
            }
            if (array_intersect($keep, $trash) !== []) {
                return new JSONResponse(['error' => 'An asset cannot be kept and trashed at the same time'], Http::STATUS_BAD_REQUEST);
            }
            $clean[] = [
                'duplicateId' => $duplicateId,
                'keepAssetIds' => array_values($keep),
                'trashAssetIds' => array_values($trash),
            ];
        }
        try {
            return new JSONResponse($this->immichService->resolveDuplicates($clean));
        } catch (\Exception $e) {
            return $this->errorResponse('duplicates resolve', $e);
        }
    }

    #[NoAdminRequired]
    public function dismiss(string $id): JSONResponse {
        if (!preg_match(ImmichService::UUID_PATTERN, $id)) {
            return new JSONResponse(['error' => 'Invalid duplicate ID format'], Http::STATUS_BAD_REQUEST);
        }
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(['error' => 'Immich is not configured'], Http::STATUS_PRECONDITION_FAILED);
        }
        try {
            return new JSONResponse($this->immichService->dismissDuplicate($id));
        } catch (\Exception $e) {
            return $this->errorResponse('duplicate dismiss', $e);
        }
    }
}
