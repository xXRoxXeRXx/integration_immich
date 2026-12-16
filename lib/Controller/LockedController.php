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
use OCA\IntegrationImmich\Service\LockedSession;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\BruteForceProtection;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\Attribute\UseSession;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\TemplateResponse;
use OCP\IRequest;
use OCP\IURLGenerator;
use OCP\Security\ISecureRandom;
use Psr\Log\LoggerInterface;

/**
 * Opens Immich's Locked Folder: the person signs in to Immich (password or OAuth), then unlocks
 * the session with their PIN. API keys cannot do this (Immich allows it only to sessions). Signed
 * in with their account in the settings instead, the sign-in here is skipped: each browser gets a
 * session of its own made from the account's, so that the PIN opens the folder in that browser
 * alone, and signing out of Nextcloud there signs that session out.
 */
class LockedController extends Controller {
    /** The OAuth answer's parameters passed back to Immich (iss is checked by some providers). */
    private const OAUTH_PARAMS = ['code', 'state', 'iss', 'scope', 'session_state', 'error', 'error_description'];

    public function __construct(
        IRequest $request,
        private ImmichService $immichService,
        private LockedSession $lockedSession,
        private IURLGenerator $urlGenerator,
        private ISecureRandom $random,
        private LoggerInterface $logger,
    ) {
        parent::__construct(Application::APP_ID, $request);
    }

    private function notConfigured(): JSONResponse {
        return new JSONResponse(['error' => 'Immich is not configured'], Http::STATUS_PRECONDITION_FAILED);
    }

    private function errorResponse(string $context, \Exception $e): JSONResponse {
        $this->logger->error('Immich ' . $context . ' failed: ' . $e->getMessage(), [
            'app' => Application::APP_ID,
            'exception' => $e,
        ]);
        return new JSONResponse(['error' => 'An internal error occurred'], Http::STATUS_INTERNAL_SERVER_ERROR);
    }

    private function callbackUrl(): string {
        return $this->urlGenerator->linkToRouteAbsolute(Application::APP_ID . '.locked.oauthCallback');
    }

    /**
     * The signed-in session's service, or null when the person has not signed in here. With the
     * account's sign-in, a session is made for this browser when it has none and $make is set.
     */
    private function session(bool $make = false): ?ImmichService {
        $token = $this->lockedSession->token($this->immichService->getServerUrl());
        if ($token === null && $make && $this->immichService->usesAccount()) {
            $token = $this->immichService->createChildSession();
            $this->lockedSession->store($token, $this->immichService->getServerUrl());
        }
        return $token === null ? null : $this->immichService->withSession($token);
    }

    /**
     * Keeps a new session when it belongs to the API key's own account, else signs it out:
     * the Locked Folder shown must be that of the library shown everywhere else. The key's
     * account shows as the key being among the session's own keys (a key without user.read
     * cannot ask /users/me).
     */
    private function keep(string $token): ?JSONResponse {
        $session = $this->immichService->withSession($token);
        try {
            $keyId = $this->immichService->getApiKeyInfo()['id'] ?? null;
            $sessionKeys = array_column($session->getApiKeys(), 'id');
        } catch (\Exception $e) {
            $this->endSession($session);
            throw $e;
        }
        if ($keyId === null || !in_array($keyId, $sessionKeys, true)) {
            $this->endSession($session);
            return new JSONResponse(
                ['error' => 'This Immich account is not the one of your API key'],
                Http::STATUS_FORBIDDEN
            );
        }
        $this->lockedSession->store($token, $this->immichService->getServerUrl());
        return null;
    }

    private function endSession(ImmichService $session): void {
        try {
            $session->logout();
        } catch (\Exception $e) {
            $this->logger->warning('Immich sign-out failed: ' . $e->getMessage(), ['app' => Application::APP_ID]);
        }
    }

    /**
     * The seconds until the PIN's expiry, by this server's clock. The browser times this instead
     * of comparing the date with its own clock, which may be off: a check that came early would
     * itself extend the PIN (Immich extends it on any use in its last minutes).
     */
    private function secondsLeft(mixed $expiresAt): ?int {
        $at = is_string($expiresAt) ? strtotime($expiresAt) : false;
        return $at === false ? null : max(0, $at - time());
    }

    #[NoAdminRequired]
    #[UseSession]
    public function status(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return $this->notConfigured();
        }
        try {
            $features = $this->immichService->getServerFeatures();
            $oauth = ($features['oauth'] ?? false) === true;
            $state = [
                'passwordLogin' => ($features['passwordLogin'] ?? false) === true,
                'oauth' => $oauth,
                'oauthButtonText' => $oauth ? $this->immichService->getOAuthButtonText() : '',
                'callbackUrl' => $this->callbackUrl(),
                'account' => $this->immichService->usesAccount(),
                'signedIn' => false,
                'pinCode' => true,
                'unlocked' => false,
                'expiresAt' => null,
                'expiresIn' => null,
            ];
            // With the account's sign-in, a browser's session signed out in Immich is made anew once.
            $attempts = $state['account'] ? 2 : 1;
            for ($attempt = 0; $attempt < $attempts && !$state['signedIn']; $attempt++) {
                try {
                    $session = $this->session(true);
                } catch (ImmichHttpException $e) {
                    if ($e->getStatus() !== Http::STATUS_UNAUTHORIZED) {
                        throw $e;
                    }
                    // The account's sign-in itself ended in Immich: the settings sign in again.
                    $state['accountSignedOut'] = true;
                    break;
                }
                if ($session === null) {
                    break;
                }
                try {
                    $status = $session->getAuthStatus();
                    $state['signedIn'] = true;
                    $state['pinCode'] = ($status['pinCode'] ?? false) === true;
                    $state['unlocked'] = ($status['isElevated'] ?? false) === true;
                    $state['expiresAt'] = $status['pinExpiresAt'] ?? null;
                    $state['expiresIn'] = $this->secondsLeft($state['expiresAt']);
                } catch (ImmichHttpException $e) {
                    if ($e->getStatus() !== Http::STATUS_UNAUTHORIZED) {
                        throw $e;
                    }
                    // Signed out in Immich meanwhile (e.g. from its list of devices).
                    $this->lockedSession->clear();
                }
            }
            return new JSONResponse($state);
        } catch (\Exception $e) {
            return $this->errorResponse('Locked Folder status', $e);
        }
    }

    #[NoAdminRequired]
    #[UseSession]
    #[BruteForceProtection(action: 'integration_immich_login')]
    public function login(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return $this->notConfigured();
        }
        $email = trim((string)$this->request->getParam('email', ''));
        $password = (string)$this->request->getParam('password', '');
        if ($email === '' || $password === '') {
            return new JSONResponse(['error' => 'E-mail and password are required'], Http::STATUS_BAD_REQUEST);
        }
        try {
            $token = $this->immichService->login($email, $password);
            return $this->keep($token) ?? new JSONResponse(['signedIn' => true]);
        } catch (ImmichHttpException $e) {
            if (in_array($e->getStatus(), [Http::STATUS_BAD_REQUEST, Http::STATUS_UNAUTHORIZED], true)) {
                $response = new JSONResponse(['error' => 'Wrong e-mail or password'], Http::STATUS_FORBIDDEN);
                $response->throttle(['action' => 'integration_immich_login']);
                return $response;
            }
            return $this->errorResponse('Locked Folder sign-in', $e);
        } catch (\Exception $e) {
            return $this->errorResponse('Locked Folder sign-in', $e);
        }
    }

    #[NoAdminRequired]
    #[UseSession]
    public function oauthStart(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return $this->notConfigured();
        }
        $state = $this->random->generate(32, ISecureRandom::CHAR_ALPHANUMERIC);
        $verifier = $this->random->generate(64, ISecureRandom::CHAR_ALPHANUMERIC);
        $challenge = rtrim(strtr(base64_encode(hash('sha256', $verifier, true)), '+/', '-_'), '=');
        $redirectUri = $this->callbackUrl();
        try {
            $url = $this->immichService->oauthAuthorize($redirectUri, $state, $challenge);
            $this->lockedSession->startOAuth($state, $verifier, $redirectUri);
            return new JSONResponse(['url' => $url]);
        } catch (\Exception $e) {
            return $this->errorResponse('Locked Folder OAuth start', $e);
        }
    }

    /** Where the identity provider sends the person back; the page tells them to go back. */
    #[NoAdminRequired]
    #[NoCSRFRequired]
    #[UseSession]
    public function oauthCallback(): TemplateResponse {
        $outcome = 'failed';
        $pending = $this->lockedSession->takeOAuth((string)$this->request->getParam('state', ''));
        $account = ($pending['purpose'] ?? null) === LockedSession::PURPOSE_ACCOUNT;
        if ($pending !== null && ($account || $this->immichService->isConfigured())) {
            $query = [];
            foreach (self::OAUTH_PARAMS as $name) {
                $value = $this->request->getParam($name);
                if (is_string($value)) {
                    $query[$name] = $value;
                }
            }
            try {
                // The account's sign-in is made on the server given in the settings, not saved yet.
                $server = $account ? $this->immichService->withServerUrl($pending['server']) : $this->immichService;
                $token = $server->oauthCallback(
                    $pending['redirectUri'] . '?' . http_build_query($query),
                    (string)$query['state'],
                    $pending['verifier'],
                );
                if ($account) {
                    $this->immichService->storeAccount($server->getServerUrl(), $token);
                    $outcome = 'account-signed-in';
                } else {
                    $outcome = $this->keep($token) === null ? 'signed-in' : 'other-account';
                }
            } catch (\Exception $e) {
                $this->logger->error('Immich OAuth sign-in failed: ' . $e->getMessage(), [
                    'app' => Application::APP_ID,
                    'exception' => $e,
                ]);
            }
        }
        return new TemplateResponse(Application::APP_ID, 'lockedSignIn', [
            'outcome' => $outcome,
            'account' => $account,
        ], TemplateResponse::RENDER_AS_GUEST);
    }

    #[NoAdminRequired]
    #[UseSession]
    #[BruteForceProtection(action: 'integration_immich_pin')]
    public function unlock(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return $this->notConfigured();
        }
        $pin = (string)$this->request->getParam('pinCode', '');
        if (!preg_match('/^\d{4,6}$/', $pin)) {
            return new JSONResponse(['error' => 'The PIN has 4 to 6 digits'], Http::STATUS_BAD_REQUEST);
        }
        try {
            $session = $this->session(true);
            if ($session === null) {
                return new JSONResponse(['error' => 'Sign in to Immich first', 'signedIn' => false], Http::STATUS_LOCKED);
            }
            $session->unlockSession($pin);
            return new JSONResponse(['unlocked' => true]);
        } catch (ImmichHttpException $e) {
            if ($e->getStatus() === Http::STATUS_UNAUTHORIZED) {
                $this->lockedSession->clear();
                return new JSONResponse(['error' => 'Sign in to Immich again', 'signedIn' => false], Http::STATUS_LOCKED);
            }
            if ($e->getStatus() === Http::STATUS_BAD_REQUEST) {
                $response = new JSONResponse(['error' => 'Wrong PIN'], Http::STATUS_FORBIDDEN);
                $response->throttle(['action' => 'integration_immich_pin']);
                return $response;
            }
            return $this->errorResponse('Locked Folder unlock', $e);
        } catch (\Exception $e) {
            return $this->errorResponse('Locked Folder unlock', $e);
        }
    }

    /** Locks the folder again; the sign-in stays, so the PIN alone opens it next time. */
    #[NoAdminRequired]
    public function lock(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return $this->notConfigured();
        }
        $session = $this->session();
        if ($session !== null) {
            try {
                $session->lockSession();
            } catch (ImmichHttpException $e) {
                if ($e->getStatus() !== Http::STATUS_UNAUTHORIZED) {
                    return $this->errorResponse('Locked Folder lock', $e);
                }
            } catch (\Exception $e) {
                return $this->errorResponse('Locked Folder lock', $e);
            }
        }
        return new JSONResponse(['locked' => true]);
    }

    /** Locks the folder and signs the session out of Immich (it leaves the list of devices). */
    #[NoAdminRequired]
    #[UseSession]
    public function signOut(): JSONResponse {
        if (!$this->immichService->isConfigured()) {
            return $this->notConfigured();
        }
        $session = $this->session();
        $this->lockedSession->clear();
        if ($session !== null) {
            $this->endSession($session);
        }
        return new JSONResponse(['signedIn' => false]);
    }
}
