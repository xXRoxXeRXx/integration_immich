<?php

/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */


declare(strict_types=1);

namespace OCA\IntegrationImmich\Settings;

use OCA\IntegrationImmich\AppInfo\Application;
use OCA\IntegrationImmich\Service\ImmichService;
use OCP\AppFramework\Http\TemplateResponse;
use OCP\AppFramework\Services\IInitialState;
use OCP\Settings\ISettings;

class PersonalSettings implements ISettings {
    public function __construct(
        private ImmichService $immichService,
        private IInitialState $initialState,
    ) {
    }

    public function getForm(): TemplateResponse {
        $this->initialState->provideInitialState('admin-config', [
            'server_url' => $this->immichService->getServerUrl(),
            'api_key_set' => $this->immichService->getApiKey() !== '',
            'account_email' => $this->immichService->getAccountEmail(),
            'uses_account' => $this->immichService->usesAccount(),
            'include_partner_assets' => $this->immichService->includePartnerAssetsInTimeline(),
            'default_server_url' => $this->immichService->getDefaultServerUrl(),
            'default_auth_method' => $this->immichService->getDefaultAuthMethod(),
        ]);

        return new TemplateResponse(Application::APP_ID, 'adminSettings');
    }

    public function getSection(): string {
        return Application::APP_ID;
    }

    public function getPriority(): int {
        return 10;
    }
}
