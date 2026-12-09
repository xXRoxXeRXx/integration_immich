<?php

declare(strict_types=1);

namespace OCA\IntegrationImmich\Tests\Unit\Settings;

use OCA\IntegrationImmich\Service\ImmichService;
use OCA\IntegrationImmich\Settings\PersonalSettings;
use OCP\AppFramework\Services\IInitialState;
use Test\TestCase;

class PersonalSettingsTest extends TestCase {

	public function testInitialStateIncludesTheAdministratorsDefaults(): void {
		$immichService = $this->createMock(ImmichService::class);
		$immichService->method('getDefaultServerUrl')->willReturn('https://photos.example.com');
		$immichService->method('getDefaultAuthMethod')->willReturn('account');

		$initialState = $this->createMock(IInitialState::class);
		$initialState->expects($this->once())
			->method('provideInitialState')
			->with('admin-config', $this->callback(static fn (array $config): bool =>
				$config['server_url'] === ''
				&& $config['default_server_url'] === 'https://photos.example.com'
				&& $config['default_auth_method'] === 'account'));

		(new PersonalSettings($immichService, $initialState))->getForm();
	}
}
