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

    #[NoAdminRequired]
    public function upsert(): JSONResponse {
        return $this->execute('tag creation', 'tag.create', function (): JSONResponse {
            $params = $this->request->getParams();
            $allowedKeys = ['tags', '_route'];
            foreach (array_keys($params) as $key) {
                if (!in_array($key, $allowedKeys, true)) {
                    return new JSONResponse(
                        ['error' => 'Unknown field in request'],
                        Http::STATUS_BAD_REQUEST
                    );
                }
            }

            $rawTags = $params['tags'] ?? null;
            if (!is_array($rawTags) || $rawTags === []) {
                return new JSONResponse(
                    ['error' => 'tags must be a non-empty array'],
                    Http::STATUS_BAD_REQUEST
                );
            }
            if (count($rawTags) > ImmichService::MAX_UPSERT_TAGS) {
                return new JSONResponse(
                    ['error' => 'Too many tags requested'],
                    Http::STATUS_BAD_REQUEST
                );
            }

            $normalizedPaths = [];
            $seen = [];
            foreach ($rawTags as $rawPath) {
                if (!is_string($rawPath)) {
                    return new JSONResponse(
                        ['error' => 'Each tag path must be a string'],
                        Http::STATUS_BAD_REQUEST
                    );
                }
                $normalized = ImmichService::normalizeTagPath($rawPath);
                if ($normalized === null) {
                    return new JSONResponse(
                        ['error' => 'Invalid tag path'],
                        Http::STATUS_BAD_REQUEST
                    );
                }
                if (!isset($seen[$normalized])) {
                    $seen[$normalized] = true;
                    $normalizedPaths[] = $normalized;
                }
            }

            return new JSONResponse([
                'tags' => $this->immichService->upsertTags($normalizedPaths),
            ]);
        });
    }

    #[NoAdminRequired]
    public function update(string $id): JSONResponse {
        return $this->execute('tag update', 'tag.update', function () use ($id): JSONResponse {
            if (!preg_match(ImmichService::UUID_PATTERN, $id)) {
                return new JSONResponse(
                    ['error' => 'Invalid tag ID format'],
                    Http::STATUS_BAD_REQUEST
                );
            }

            $params = $this->request->getParams();
            $allowedKeys = ['name', 'color', 'id', '_route'];
            foreach (array_keys($params) as $key) {
                if (!in_array($key, $allowedKeys, true)) {
                    return new JSONResponse(
                        ['error' => 'Unknown field in request'],
                        Http::STATUS_BAD_REQUEST
                    );
                }
            }

            $payload = [];
            if (array_key_exists('name', $params)) {
                if (!is_string($params['name'])) {
                    return new JSONResponse(
                        ['error' => 'Tag name must be a string'],
                        Http::STATUS_BAD_REQUEST
                    );
                }
                $name = ImmichService::normalizeTagSegmentName($params['name']);
                if ($name === null) {
                    return new JSONResponse(
                        ['error' => 'Invalid tag name'],
                        Http::STATUS_BAD_REQUEST
                    );
                }
                $payload['name'] = $name;
            }

            if (array_key_exists('color', $params)) {
                $colorResult = ImmichService::normalizeTagColor($params['color']);
                if (!$colorResult['valid']) {
                    return new JSONResponse(
                        ['error' => 'Invalid tag color'],
                        Http::STATUS_BAD_REQUEST
                    );
                }
                $payload['color'] = $colorResult['value'];
            }

            if ($payload === []) {
                return new JSONResponse(
                    ['error' => 'At least one of name or color must be provided'],
                    Http::STATUS_BAD_REQUEST
                );
            }

            return new JSONResponse($this->immichService->updateTag($id, $payload));
        });
    }

    #[NoAdminRequired]
    public function destroy(string $id): JSONResponse {
        return $this->execute('tag deletion', 'tag.delete', function () use ($id): JSONResponse {
            if (!preg_match(ImmichService::UUID_PATTERN, $id)) {
                return new JSONResponse(
                    ['error' => 'Invalid tag ID format'],
                    Http::STATUS_BAD_REQUEST
                );
            }

            $this->immichService->deleteTag($id);
            return new JSONResponse(['deleted' => true, 'id' => $id]);
        });
    }

    /**
     * @return array{valid: bool, ids: list<string>, error: string}
     */
    private function validateUuidArray(mixed $raw, string $fieldName): array {
        if (!is_array($raw) || $raw === []) {
            return ['valid' => false, 'ids' => [], 'error' => $fieldName . ' must be a non-empty array'];
        }
        if (count($raw) > ImmichService::MAX_BATCH_ASSETS) {
            return ['valid' => false, 'ids' => [], 'error' => 'Too many ' . $fieldName . ' requested'];
        }
        $ids = [];
        $seen = [];
        foreach ($raw as $item) {
            if (!is_string($item) || !preg_match(ImmichService::UUID_PATTERN, $item)) {
                return ['valid' => false, 'ids' => [], 'error' => 'Invalid UUID in ' . $fieldName];
            }
            if (!isset($seen[$item])) {
                $seen[$item] = true;
                $ids[] = $item;
            }
        }
        return ['valid' => true, 'ids' => $ids, 'error' => ''];
    }

    #[NoAdminRequired]
    public function tagAssets(): JSONResponse {
        return $this->execute('asset tagging', 'tag.asset', function (): JSONResponse {
            $params = $this->request->getParams();
            $allowedKeys = ['tagIds', 'assetIds', '_route'];
            foreach (array_keys($params) as $key) {
                if (!in_array($key, $allowedKeys, true)) {
                    return new JSONResponse(
                        ['error' => 'Unknown field in request'],
                        Http::STATUS_BAD_REQUEST
                    );
                }
            }

            $tagIds = $this->validateUuidArray($params['tagIds'] ?? null, 'tagIds');
            if (!$tagIds['valid']) {
                return new JSONResponse(
                    ['error' => $tagIds['error']],
                    Http::STATUS_BAD_REQUEST
                );
            }

            $assetIds = $this->validateUuidArray($params['assetIds'] ?? null, 'assetIds');
            if (!$assetIds['valid']) {
                return new JSONResponse(
                    ['error' => $assetIds['error']],
                    Http::STATUS_BAD_REQUEST
                );
            }

            return new JSONResponse(
                $this->immichService->tagAssets($tagIds['ids'], $assetIds['ids'])
            );
        });
    }

    #[NoAdminRequired]
    public function untagAssets(string $id): JSONResponse {
        return $this->execute('asset untagging', 'tag.asset', function () use ($id): JSONResponse {
            if (!preg_match(ImmichService::UUID_PATTERN, $id)) {
                return new JSONResponse(
                    ['error' => 'Invalid tag ID format'],
                    Http::STATUS_BAD_REQUEST
                );
            }

            $params = $this->request->getParams();
            $allowedKeys = ['assetIds', 'id', '_route'];
            foreach (array_keys($params) as $key) {
                if (!in_array($key, $allowedKeys, true)) {
                    return new JSONResponse(
                        ['error' => 'Unknown field in request'],
                        Http::STATUS_BAD_REQUEST
                    );
                }
            }

            $assetIds = $this->validateUuidArray($params['assetIds'] ?? null, 'assetIds');
            if (!$assetIds['valid']) {
                return new JSONResponse(
                    ['error' => $assetIds['error']],
                    Http::STATUS_BAD_REQUEST
                );
            }

            return new JSONResponse(
                $this->immichService->untagAssets($id, $assetIds['ids'])
            );
        });
    }
}
