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
use OCP\AppFramework\Http\JSONResponse;
use OCP\IRequest;
use Psr\Log\LoggerInterface;

class ConfigController extends Controller {
    public function __construct(
        IRequest $request,
        private ImmichService $immichService,
        private LoggerInterface $logger,
    ) {
        parent::__construct(Application::APP_ID, $request);
    }

    #[NoAdminRequired]
    #[NoCSRFRequired]
    public function getConfig(): JSONResponse {
        return new JSONResponse([
            'server_url' => $this->immichService->getServerUrl(),
            'api_key_set' => $this->immichService->getApiKey() !== '',
            'account_email' => $this->immichService->getAccountEmail(),
            'uses_account' => $this->immichService->usesAccount(),
            'include_partner_assets' => $this->immichService->includePartnerAssetsInTimeline(),
            'default_server_url' => $this->immichService->getDefaultServerUrl(),
            'default_auth_method' => $this->immichService->getDefaultAuthMethod(),
        ]);
    }

    #[NoAdminRequired]
    public function setConfig(): JSONResponse {
        $serverUrl = $this->request->getParam('server_url');
        $apiKey = $this->request->getParam('api_key');
        $includePartnerAssets = $this->request->getParam('include_partner_assets');
        $validate = $this->request->getParam('validate', false);

        if ($serverUrl !== null && !is_string($serverUrl)) {
            return new JSONResponse(['error' => 'Invalid server URL'], Http::STATUS_BAD_REQUEST);
        }
        if ($apiKey !== null && !is_string($apiKey)) {
            return new JSONResponse(['error' => 'Invalid API key'], Http::STATUS_BAD_REQUEST);
        }

        if ($includePartnerAssets !== null) {
            if (!in_array($includePartnerAssets, [true, false, 'true', 'false', '1', '0', 1, 0], true)) {
                return new JSONResponse(['error' => 'Invalid partner timeline setting'], Http::STATUS_BAD_REQUEST);
            }
            $this->immichService->setIncludePartnerAssetsInTimeline(
                in_array($includePartnerAssets, [true, 'true', '1', 1], true)
            );
        }

        $doValidate = $validate === true || $validate === 'true' || $validate === '1';

        // Validate-first: test the new credentials before writing to config so that
        // a failed validation never overwrites a previously-working configuration.
        $newKey = $apiKey !== null && $apiKey !== '';
        $currentUrl = $this->immichService->getServerUrl();
        $sameUrl = $serverUrl === null || rtrim($serverUrl, '/') === $currentUrl;
        if ($doValidate) {
            // The saved key belongs to the saved server: testing another one needs its own key.
            if (!$sameUrl && !$newKey) {
                return new JSONResponse(
                    ['error' => 'Enter the API key for the new server URL to test the connection'],
                    Http::STATUS_BAD_REQUEST
                );
            }
            $urlToTest = $serverUrl !== null ? $serverUrl : $currentUrl;
            $keyToTest = $newKey ? $apiKey : $this->immichService->getApiKey();

            // Signed in with the account, its session is tested (it is used instead of the key).
            $result = !$newKey && $sameUrl && $this->immichService->usesAccount()
                ? $this->immichService->validateConnection()
                : $this->immichService->validateConnectionWithCredentials($urlToTest, $keyToTest);
            if (!$result['success']) {
                $errorMsg = $result['error'] ?? 'unknown';
                $this->logger->warning('Immich connection validation failed: ' . $errorMsg, [
                    'app' => Application::APP_ID,
                ]);

                // Detect Nextcloud's SSRF protection blocking local/private IPs
                $isLocalAccessBlocked = str_contains($errorMsg, 'violates local access rules');
                $publicDetail = (str_starts_with($errorMsg, 'Invalid server URL') || preg_match('/^HTTP \d{3}$/', $errorMsg) === 1)
                    ? $errorMsg
                    : 'Could not reach the Immich server';

                return new JSONResponse(
                    [
                        'error' => 'Connection validation failed',
                        'detail' => $publicDetail,
                        'local_access_blocked' => $isLocalAccessBlocked,
                    ],
                    Http::STATUS_BAD_REQUEST
                );
            }
        }

        // Only persist after successful validation (or when validation is not requested).
        if ($serverUrl !== null) {
            try {
                $this->immichService->setServerUrl($serverUrl);
                // The account's sign-in and saved API key belong to the server they were made on.
                if (!$sameUrl) {
                    $this->immichService->signOutAccount();
                    if (!$newKey) {
                        $this->immichService->clearApiKey();
                    }
                }
            } catch (\InvalidArgumentException $e) {
                return new JSONResponse(['error' => $e->getMessage()], Http::STATUS_BAD_REQUEST);
            }
        }
        if ($newKey) {
            $this->immichService->setApiKey($apiKey);
        }

        if ($doValidate) {
            $missingPermissions = $result['missing_permissions'] ?? [];
            if (!empty($missingPermissions)) {
                $this->logger->warning('Immich API key is missing required permissions: ' . implode(', ', $missingPermissions), [
                    'app' => Application::APP_ID,
                ]);
            }

            return new JSONResponse([
                'success' => true,
                'validation' => $result,
                'missing_permissions' => $missingPermissions,
            ]);
        }

        return new JSONResponse(['success' => true]);
    }

    /**
     * Returns the Immich user profile of the currently authenticated API-key owner.
     * The frontend uses this to determine album ownership (show/hide the delete button).
     */
    #[NoAdminRequired]
    #[NoCSRFRequired]
    public function me(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return new JSONResponse(
                ['error' => 'Immich is not configured'],
                Http::STATUS_PRECONDITION_FAILED
            );
        }
        try {
            $user = $this->immichService->getMe();
            // The frontend only needs the user id for ownership/permission checks.
            // Returning the full payload would expose unnecessary user data.
            return new JSONResponse(['id' => $user['id'] ?? null]);
        } catch (\Exception $e) {
            $this->logger->error('Immich /users/me request failed: ' . $e->getMessage(), [
                'app' => \OCA\IntegrationImmich\AppInfo\Application::APP_ID,
                'exception' => $e,
            ]);
            return new JSONResponse(
                ['error' => 'An internal error occurred'],
                Http::STATUS_INTERNAL_SERVER_ERROR
            );
        }
    }
}
