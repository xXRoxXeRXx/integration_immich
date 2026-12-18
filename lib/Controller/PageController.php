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
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\TemplateResponse;
use OCP\AppFramework\Services\IInitialState;
use OCP\IRequest;

class PageController extends Controller {
    public function __construct(
        IRequest $request,
        private IInitialState $initialState,
        private ImmichService $immichService,
    ) {
        parent::__construct(Application::APP_ID, $request);
    }

    #[NoAdminRequired]
    #[NoCSRFRequired]
    public function index(): TemplateResponse {
        $this->initialState->provideInitialState('user-config', [
            'server_url' => $this->immichService->getServerUrl(),
            'include_partner_assets' => $this->immichService->includePartnerAssetsInTimeline(),
            // Not set up yet, the page shows how to connect, with single sign-on on this server.
            'configured' => $this->immichService->isConfigured(),
            'default_server_url' => $this->immichService->getDefaultServerUrl(),
        ]);
        return new TemplateResponse(Application::APP_ID, 'main');
    }
}
