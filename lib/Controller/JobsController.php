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

class JobsController extends Controller {
    /** Manual job names from Immich's ManualJobName enum (OpenAPI spec). */
    private const MANUAL_JOBS = [
        'person-cleanup',
        'tag-cleanup',
        'user-cleanup',
        'memory-cleanup',
        'memory-create',
        'backup-database',
        'integrity-missing-files',
        'integrity-untracked-files',
        'integrity-checksum-mismatch',
        'integrity-missing-files-refresh',
        'integrity-untracked-files-refresh',
        'integrity-checksum-mismatch-refresh',
        'integrity-missing-files-delete-all',
        'integrity-untracked-files-delete-all',
        'integrity-checksum-mismatch-delete-all',
    ];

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

    #[NoAdminRequired]
    public function index(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(['error' => 'Immich is not configured'], Http::STATUS_PRECONDITION_FAILED);
        }
        try {
            return new JSONResponse($this->immichService->getJobQueues());
        } catch (\Exception $e) {
            return $this->errorResponse('jobs list', $e);
        }
    }

    #[NoAdminRequired]
    public function create(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(['error' => 'Immich is not configured'], Http::STATUS_PRECONDITION_FAILED);
        }
        $name = $this->request->getParam('name');
        if (!is_string($name) || !in_array($name, self::MANUAL_JOBS, true)) {
            return new JSONResponse(['error' => 'name must be a known manual job'], Http::STATUS_BAD_REQUEST);
        }
        try {
            return new JSONResponse($this->immichService->createManualJob($name), Http::STATUS_CREATED);
        } catch (\Exception $e) {
            return $this->errorResponse('job create', $e);
        }
    }

    #[NoAdminRequired]
    public function jobNames(): JSONResponse {
        return new JSONResponse(['jobs' => self::MANUAL_JOBS]);
    }
}
