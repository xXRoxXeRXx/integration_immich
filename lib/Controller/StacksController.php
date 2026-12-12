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

class StacksController extends Controller {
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
        if (!is_array($ids)) {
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
    public function create(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(['error' => 'Immich is not configured'], Http::STATUS_PRECONDITION_FAILED);
        }
        $assetIds = $this->request->getParam('assetIds', []);
        if ($this->invalidUuids($assetIds) || count($assetIds) < 2) {
            return new JSONResponse(['error' => 'assetIds must contain at least two UUIDs'], Http::STATUS_BAD_REQUEST);
        }
        try {
            return new JSONResponse($this->immichService->createStack(array_values($assetIds)), Http::STATUS_CREATED);
        } catch (\Exception $e) {
            return $this->errorResponse('stack create', $e);
        }
    }

    #[NoAdminRequired]
    public function index(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(['error' => 'Immich is not configured'], Http::STATUS_PRECONDITION_FAILED);
        }
        try {
            return new JSONResponse($this->immichService->getStacks());
        } catch (\Exception $e) {
            return $this->errorResponse('stacks list', $e);
        }
    }

    #[NoAdminRequired]
    public function remove(string $id): JSONResponse {
        if (!preg_match(ImmichService::UUID_PATTERN, $id)) {
            return new JSONResponse(['error' => 'Invalid stack ID format'], Http::STATUS_BAD_REQUEST);
        }
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(['error' => 'Immich is not configured'], Http::STATUS_PRECONDITION_FAILED);
        }
        try {
            return new JSONResponse($this->immichService->deleteStack($id));
        } catch (\Exception $e) {
            return $this->errorResponse('stack delete', $e);
        }
    }

    #[NoAdminRequired]
    public function setPrimary(string $id): JSONResponse {
        if (!preg_match(ImmichService::UUID_PATTERN, $id)) {
            return new JSONResponse(['error' => 'Invalid stack ID format'], Http::STATUS_BAD_REQUEST);
        }
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(['error' => 'Immich is not configured'], Http::STATUS_PRECONDITION_FAILED);
        }
        $primaryAssetId = $this->request->getParam('primaryAssetId');
        if (!is_string($primaryAssetId) || !preg_match(ImmichService::UUID_PATTERN, $primaryAssetId)) {
            return new JSONResponse(['error' => 'primaryAssetId must be a UUID'], Http::STATUS_BAD_REQUEST);
        }
        try {
            return new JSONResponse($this->immichService->updateStackPrimary($id, $primaryAssetId));
        } catch (\Exception $e) {
            return $this->errorResponse('stack update primary', $e);
        }
    }
}
