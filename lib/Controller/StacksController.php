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
                ['error' => 'Invalid stack request'],
                Http::STATUS_BAD_REQUEST
            );
        }
        if ($status === Http::STATUS_NOT_FOUND) {
            return new JSONResponse(
                ['error' => 'Stack not found'],
                Http::STATUS_NOT_FOUND
            );
        }
        if ($status === Http::STATUS_CONFLICT) {
            return new JSONResponse(
                ['error' => 'Stack conflict'],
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
    public function show(string $id): JSONResponse {
        return $this->execute('stack fetch', 'stack.read', function () use ($id): JSONResponse {
            if (!preg_match(ImmichService::UUID_PATTERN, $id)) {
                return new JSONResponse(['error' => 'Invalid stack ID format'], Http::STATUS_BAD_REQUEST);
            }

            return new JSONResponse($this->immichService->getStack($id));
        });
    }

    #[NoAdminRequired]
    public function create(): JSONResponse {
        return $this->execute('stack creation', 'stack.create', function (): JSONResponse {
            $assetIds = $this->request->getParam('assetIds', []);
            if (!is_array($assetIds)) {
                return new JSONResponse(['error' => 'assetIds must be an array'], Http::STATUS_BAD_REQUEST);
            }
            if (count($assetIds) > ImmichService::MAX_BATCH_ASSETS) {
                return new JSONResponse(['error' => 'Too many assets requested'], Http::STATUS_BAD_REQUEST);
            }

            $uniqueIds = [];
            $seen = [];
            foreach ($assetIds as $assetId) {
                if (!is_string($assetId) || !preg_match(ImmichService::UUID_PATTERN, $assetId)) {
                    return new JSONResponse(['error' => 'Invalid asset ID format'], Http::STATUS_BAD_REQUEST);
                }
                if (!isset($seen[$assetId])) {
                    $seen[$assetId] = true;
                    $uniqueIds[] = $assetId;
                }
            }

            if (count($uniqueIds) < 2) {
                return new JSONResponse(
                    ['error' => 'At least two unique asset IDs are required to create a stack'],
                    Http::STATUS_BAD_REQUEST
                );
            }

            return new JSONResponse($this->immichService->createStack($uniqueIds), Http::STATUS_CREATED);
        });
    }

    #[NoAdminRequired]
    public function update(string $id): JSONResponse {
        return $this->execute('stack update', 'stack.update', function () use ($id): JSONResponse {
            if (!preg_match(ImmichService::UUID_PATTERN, $id)) {
                return new JSONResponse(['error' => 'Invalid stack ID format'], Http::STATUS_BAD_REQUEST);
            }
            $primaryAssetId = $this->request->getParam('primaryAssetId');
            if (!is_string($primaryAssetId) || !preg_match(ImmichService::UUID_PATTERN, $primaryAssetId)) {
                return new JSONResponse(['error' => 'Invalid primary asset ID format'], Http::STATUS_BAD_REQUEST);
            }

            return new JSONResponse($this->immichService->updateStack($id, $primaryAssetId));
        });
    }

    #[NoAdminRequired]
    public function removeAsset(string $id, string $assetId): JSONResponse {
        return $this->execute('stack asset removal', 'stack.update', function () use ($id, $assetId): JSONResponse {
            if (!preg_match(ImmichService::UUID_PATTERN, $id)) {
                return new JSONResponse(['error' => 'Invalid stack ID format'], Http::STATUS_BAD_REQUEST);
            }
            if (!preg_match(ImmichService::UUID_PATTERN, $assetId)) {
                return new JSONResponse(['error' => 'Invalid asset ID format'], Http::STATUS_BAD_REQUEST);
            }

            $this->immichService->removeStackAsset($id, $assetId);
            return new JSONResponse(['success' => true]);
        });
    }

    #[NoAdminRequired]
    public function destroy(string $id): JSONResponse {
        return $this->execute('stack deletion', 'stack.delete', function () use ($id): JSONResponse {
            if (!preg_match(ImmichService::UUID_PATTERN, $id)) {
                return new JSONResponse(['error' => 'Invalid stack ID format'], Http::STATUS_BAD_REQUEST);
            }

            $this->immichService->deleteStack($id);
            return new JSONResponse(['success' => true]);
        });
    }
}
