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

class SharedLinksController extends Controller {
    private const MAX_DESCRIPTION_LENGTH = 500;
    private const MAX_PASSWORD_LENGTH = 256;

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
            if (self::isDuplicateSlugError($e->getMessage())) {
                return new JSONResponse(
                    ['error' => 'Custom URL slug is already in use'],
                    Http::STATUS_CONFLICT
                );
            }
            return new JSONResponse(
                ['error' => 'Invalid shared link request'],
                Http::STATUS_BAD_REQUEST
            );
        }
        if ($status === Http::STATUS_NOT_FOUND) {
            return new JSONResponse(
                ['error' => 'Shared link not found'],
                Http::STATUS_NOT_FOUND
            );
        }
        if ($status === Http::STATUS_CONFLICT) {
            return new JSONResponse(
                ['error' => 'Custom URL slug is already in use'],
                Http::STATUS_CONFLICT
            );
        }
        return $this->errorResponse($context, $e);
    }

    private static function isDuplicateSlugError(string $message): bool {
        // Immich v2/v3 reports slug unique-constraint violations as HTTP 400 BadRequest
        // (e.g. "Shared link with this slug already exists" / "Slug already in use").
        return preg_match('/slug.*(exist|in use|taken|duplicate|already)/i', $message) === 1
            || preg_match('/(exist|in use|taken|duplicate|already).*slug/i', $message) === 1;
    }

    /**
     * Strips sensitive fields (plaintext password and internal token) from Immich's
     * SharedLinkResponseDto before returning it to the browser, exposing only a boolean
     * hasPassword flag.
     */
    private static function sanitizeSharedLink(array $link): array {
        $hasPassword = is_string($link['password'] ?? null) && $link['password'] !== '';
        unset($link['password'], $link['token']);
        $link['hasPassword'] = $hasPassword;
        return $link;
    }

    private static function isValidIsoDateTime(string $value): bool {
        if (!preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/', $value)) {
            return false;
        }
        try {
            new \DateTimeImmutable($value);
            return true;
        } catch (\Exception) {
            return false;
        }
    }

    /**
     * Validates optional shared-link fields from request params.
     *
     * @return array{payload: array<string, mixed>, error: ?string}
     */
    private function extractOptionalFields(array $params, bool $isUpdate): array {
        $payload = [];

        if (array_key_exists('description', $params)) {
            $desc = $params['description'];
            if ($desc === null) {
                $payload['description'] = $isUpdate ? '' : null;
            } elseif (is_string($desc)) {
                if (mb_strlen($desc) > self::MAX_DESCRIPTION_LENGTH) {
                    return ['payload' => [], 'error' => 'description is too long'];
                }
                $payload['description'] = $desc;
            } else {
                return ['payload' => [], 'error' => 'description must be a string'];
            }
        }

        if (array_key_exists('expiresAt', $params)) {
            $expiresAt = $params['expiresAt'];
            if ($expiresAt === null || $expiresAt === '') {
                $payload['expiresAt'] = null;
            } elseif (is_string($expiresAt) && self::isValidIsoDateTime($expiresAt)) {
                $payload['expiresAt'] = $expiresAt;
            } else {
                return ['payload' => [], 'error' => 'expiresAt must be a valid ISO-8601 timestamp or null'];
            }
        }

        if (array_key_exists('password', $params)) {
            $password = $params['password'];
            if ($password === null || $password === '') {
                $payload['password'] = null;
            } elseif (is_string($password)) {
                if (strlen($password) > self::MAX_PASSWORD_LENGTH) {
                    return ['payload' => [], 'error' => 'password is too long'];
                }
                $payload['password'] = $password;
            } else {
                return ['payload' => [], 'error' => 'password must be a string or null'];
            }
        }

        if (array_key_exists('slug', $params)) {
            $slug = $params['slug'];
            if ($slug === null || $slug === '') {
                $payload['slug'] = null;
            } elseif (is_string($slug)) {
                $trimmedSlug = trim($slug);
                if ($trimmedSlug === '') {
                    $payload['slug'] = null;
                } elseif (!preg_match(ImmichService::SHARED_LINK_SLUG_PATTERN, $trimmedSlug)) {
                    return ['payload' => [], 'error' => 'Invalid slug format'];
                } else {
                    $payload['slug'] = $trimmedSlug;
                }
            } else {
                return ['payload' => [], 'error' => 'slug must be a string or null'];
            }
        }

        foreach (['showMetadata', 'allowDownload', 'allowUpload'] as $boolField) {
            if (array_key_exists($boolField, $params)) {
                if (!is_bool($params[$boolField])) {
                    return ['payload' => [], 'error' => $boolField . ' must be a boolean'];
                }
                $payload[$boolField] = $params[$boolField];
            }
        }

        return ['payload' => $payload, 'error' => null];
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

        $albumId = $this->request->getParam('albumId', '');
        if (!is_string($albumId)) {
            return new JSONResponse(['error' => 'Invalid album ID format'], Http::STATUS_BAD_REQUEST);
        }
        if ($albumId !== '' && !preg_match(ImmichService::UUID_PATTERN, $albumId)) {
            return new JSONResponse(['error' => 'Invalid album ID format'], Http::STATUS_BAD_REQUEST);
        }

        try {
            $links = array_map(
                static fn (array $link): array => self::sanitizeSharedLink($link),
                array_filter($this->immichService->getSharedLinks($albumId !== '' ? $albumId : null), 'is_array')
            );
            $publicBaseUrl = $this->immichService->getPublicBaseUrl();
            return new JSONResponse([
                'publicBaseUrl' => $publicBaseUrl,
                'links' => array_values($links),
            ]);
        } catch (ImmichHttpException $e) {
            return $this->mapHttpException('shared links list', 'sharedLink.read', $e);
        } catch (\Exception $e) {
            return $this->errorResponse('shared links list', $e);
        }
    }

    #[NoAdminRequired]
    public function create(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(
                ['error' => 'Immich is not configured'],
                Http::STATUS_PRECONDITION_FAILED
            );
        }

        $params = $this->request->getParams();
        $type = $params['type'] ?? '';
        if (!is_string($type) || !in_array($type, ImmichService::SHARED_LINK_TYPES, true)) {
            return new JSONResponse(['error' => 'type must be ALBUM or INDIVIDUAL'], Http::STATUS_BAD_REQUEST);
        }

        $payload = ['type' => $type];

        if ($type === 'ALBUM') {
            $albumId = $params['albumId'] ?? '';
            if (!is_string($albumId) || !preg_match(ImmichService::UUID_PATTERN, $albumId)) {
                return new JSONResponse(['error' => 'Invalid album ID format'], Http::STATUS_BAD_REQUEST);
            }
            $payload['albumId'] = $albumId;
        } else {
            $assetIds = $params['assetIds'] ?? [];
            if (!is_array($assetIds) || empty($assetIds)) {
                return new JSONResponse(['error' => 'assetIds must be a non-empty array'], Http::STATUS_BAD_REQUEST);
            }
            if (count($assetIds) > ImmichService::MAX_BATCH_ASSETS) {
                return new JSONResponse(['error' => 'Too many assets requested'], Http::STATUS_BAD_REQUEST);
            }
            $validatedIds = [];
            foreach ($assetIds as $assetId) {
                if (!is_string($assetId) || !preg_match(ImmichService::UUID_PATTERN, $assetId)) {
                    return new JSONResponse(['error' => 'Invalid asset ID format'], Http::STATUS_BAD_REQUEST);
                }
                $validatedIds[] = $assetId;
            }
            $payload['assetIds'] = $validatedIds;
        }

        $optional = $this->extractOptionalFields($params, false);
        if ($optional['error'] !== null) {
            return new JSONResponse(['error' => $optional['error']], Http::STATUS_BAD_REQUEST);
        }
        $payload = array_merge($payload, $optional['payload']);

        try {
            $link = self::sanitizeSharedLink($this->immichService->createSharedLink($payload));
            $link['publicBaseUrl'] = $this->immichService->getPublicBaseUrl();
            return new JSONResponse($link, Http::STATUS_CREATED);
        } catch (ImmichHttpException $e) {
            return $this->mapHttpException('shared link create', 'sharedLink.create', $e);
        } catch (\Exception $e) {
            return $this->errorResponse('shared link create', $e);
        }
    }

    #[NoAdminRequired]
    public function update(string $id): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(
                ['error' => 'Immich is not configured'],
                Http::STATUS_PRECONDITION_FAILED
            );
        }
        if (!preg_match(ImmichService::UUID_PATTERN, $id)) {
            return new JSONResponse(['error' => 'Invalid shared link ID format'], Http::STATUS_BAD_REQUEST);
        }

        $optional = $this->extractOptionalFields($this->request->getParams(), true);
        if ($optional['error'] !== null) {
            return new JSONResponse(['error' => $optional['error']], Http::STATUS_BAD_REQUEST);
        }
        if (empty($optional['payload'])) {
            return new JSONResponse(['error' => 'No valid fields provided'], Http::STATUS_BAD_REQUEST);
        }

        try {
            $link = self::sanitizeSharedLink($this->immichService->updateSharedLink($id, $optional['payload']));
            $link['publicBaseUrl'] = $this->immichService->getPublicBaseUrl();
            return new JSONResponse($link);
        } catch (ImmichHttpException $e) {
            return $this->mapHttpException('shared link update', 'sharedLink.update', $e);
        } catch (\Exception $e) {
            return $this->errorResponse('shared link update', $e);
        }
    }

    #[NoAdminRequired]
    public function delete(string $id): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(
                ['error' => 'Immich is not configured'],
                Http::STATUS_PRECONDITION_FAILED
            );
        }
        if (!preg_match(ImmichService::UUID_PATTERN, $id)) {
            return new JSONResponse(['error' => 'Invalid shared link ID format'], Http::STATUS_BAD_REQUEST);
        }

        try {
            $this->immichService->deleteSharedLink($id);
            return new JSONResponse(['success' => true]);
        } catch (ImmichHttpException $e) {
            return $this->mapHttpException('shared link delete', 'sharedLink.delete', $e);
        } catch (\Exception $e) {
            return $this->errorResponse('shared link delete', $e);
        }
    }
}
