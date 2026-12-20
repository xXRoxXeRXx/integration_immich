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
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\JSONResponse;
use OCP\IRequest;
use Psr\Log\LoggerInterface;

class TagsController extends Controller {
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

    private function mapHttpException(string $context, string $permission, ImmichHttpException $e): JSONResponse {
        $status = $e->getStatus();
        if ($status === Http::STATUS_FORBIDDEN) {
            return new JSONResponse(
                [
                    'error' => 'The API key lacks the permission ' . $permission,
                    'missingPermission' => $permission,
                ],
                Http::STATUS_FORBIDDEN
            );
        }
        if ($status === Http::STATUS_BAD_REQUEST) {
            return new JSONResponse(
                ['error' => 'Invalid tag request'],
                Http::STATUS_BAD_REQUEST
            );
        }
        if ($status === Http::STATUS_NOT_FOUND) {
            return new JSONResponse(
                ['error' => 'Tag not found'],
                Http::STATUS_NOT_FOUND
            );
        }
        if ($status === Http::STATUS_CONFLICT) {
            return new JSONResponse(
                ['error' => 'Tag conflict'],
                Http::STATUS_CONFLICT
            );
        }
        return $this->errorResponse($context, $e);
    }

    /**
     * @param callable(): JSONResponse $action
     */
    private function execute(string $context, string $permission, callable $action): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(
                ['error' => 'Immich is not configured'],
                Http::STATUS_PRECONDITION_FAILED
            );
        }

        try {
            return $action();
        } catch (ImmichHttpException $e) {
            return $this->mapHttpException($context, $permission, $e);
        } catch (\Exception $e) {
            return $this->errorResponse($context, $e);
        }
    }

    #[NoAdminRequired]
    #[NoCSRFRequired]
    public function index(): JSONResponse {
        return $this->execute('tag listing', 'tag.read', function (): JSONResponse {
            return new JSONResponse([
                'tags' => $this->immichService->listTags(),
                'capabilities' => $this->immichService->getTagCapabilities(),
            ]);
        });
    }
}
