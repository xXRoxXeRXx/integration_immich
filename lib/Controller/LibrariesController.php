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

class LibrariesController extends Controller {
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

    private function stringList(mixed $value): ?array {
        if ($value === null || $value === '') {
            return [];
        }
        if (!is_array($value) || count($value) > 128) {
            return null;
        }
        $result = [];
        foreach ($value as $item) {
            if (!is_string($item) || $item === '') {
                return null;
            }
            $result[] = $item;
        }
        return $result;
    }

    #[NoAdminRequired]
    public function index(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(['error' => 'Immich is not configured'], Http::STATUS_PRECONDITION_FAILED);
        }
        try {
            return new JSONResponse($this->immichService->getLibraries());
        } catch (\Exception $e) {
            return $this->errorResponse('libraries list', $e);
        }
    }

    #[NoAdminRequired]
    public function create(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(['error' => 'Immich is not configured'], Http::STATUS_PRECONDITION_FAILED);
        }
        $ownerId = $this->request->getParam('ownerId');
        $name = $this->request->getParam('name');
        $importPaths = $this->stringList($this->request->getParam('importPaths'));
        $exclusionPatterns = $this->stringList($this->request->getParam('exclusionPatterns'));
        if (!is_string($ownerId) || !preg_match(ImmichService::UUID_PATTERN, $ownerId)
            || ($name !== null && $name !== '' && (!is_string($name) || mb_strlen($name) < 1))
            || $importPaths === null || $exclusionPatterns === null) {
            return new JSONResponse(['error' => 'ownerId must be a UUID; importPaths and exclusionPatterns must be string lists (max 128)'], Http::STATUS_BAD_REQUEST);
        }
        try {
            return new JSONResponse(
                $this->immichService->createLibrary($ownerId, is_string($name) ? $name : null, $importPaths, $exclusionPatterns),
                Http::STATUS_CREATED
            );
        } catch (\Exception $e) {
            return $this->errorResponse('library create', $e);
        }
    }

    #[NoAdminRequired]
    public function scan(string $id): JSONResponse {
        if (!preg_match(ImmichService::UUID_PATTERN, $id)) {
            return new JSONResponse(['error' => 'Invalid library ID format'], Http::STATUS_BAD_REQUEST);
        }
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(['error' => 'Immich is not configured'], Http::STATUS_PRECONDITION_FAILED);
        }
        try {
            return new JSONResponse($this->immichService->scanLibrary($id));
        } catch (\Exception $e) {
            return $this->errorResponse('library scan', $e);
        }
    }

    #[NoAdminRequired]
    public function remove(string $id): JSONResponse {
        if (!preg_match(ImmichService::UUID_PATTERN, $id)) {
            return new JSONResponse(['error' => 'Invalid library ID format'], Http::STATUS_BAD_REQUEST);
        }
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(['error' => 'Immich is not configured'], Http::STATUS_PRECONDITION_FAILED);
        }
        try {
            return new JSONResponse($this->immichService->deleteLibrary($id));
        } catch (\Exception $e) {
            return $this->errorResponse('library delete', $e);
        }
    }
}
