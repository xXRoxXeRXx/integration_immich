<?php

declare(strict_types=1);

namespace OCA\IntegrationImmich\Tests\Unit\Controller;

use OCA\IntegrationImmich\Controller\ConfigController;
use OCA\IntegrationImmich\Service\ImmichService;
use OCP\AppFramework\Http;
use OCP\IRequest;
use PHPUnit\Framework\MockObject\MockObject;
use Psr\Log\LoggerInterface;
use Test\TestCase;

class ConfigControllerTest extends TestCase {

	private ConfigController $controller;
	private ImmichService&MockObject $immichService;
	private IRequest&MockObject $request;
	private LoggerInterface&MockObject $logger;

	protected function setUp(): void {
		parent::setUp();

		$this->immichService = $this->createMock(ImmichService::class);
		$this->request = $this->createMock(IRequest::class);
		$this->logger = $this->createMock(LoggerInterface::class);

		$this->controller = new ConfigController(
			$this->request,
			$this->immichService,
			$this->logger,
		);
	}

	public function testGetConfigReturnsServerUrlAndKeyStatus(): void {
		$this->immichService->method('getServerUrl')->willReturn('https://photos.example.com');
		$this->immichService->method('getApiKey')->willReturn('abcdefgh');
		$this->immichService->method('includePartnerAssetsInTimeline')->willReturn(true);

		$response = $this->controller->getConfig();
		$data = $response->getData();

		$this->assertEquals(Http::STATUS_OK, $response->getStatus());
		$this->assertEquals('https://photos.example.com', $data['server_url']);
		$this->assertTrue($data['api_key_set']);
		$this->assertTrue($data['include_partner_assets']);
		$this->assertArrayNotHasKey('api_key_masked', $data);
	}

	public function testGetConfigReturnsApiKeyNotSetWhenEmpty(): void {
		$this->immichService->method('getServerUrl')->willReturn('');
		$this->immichService->method('getApiKey')->willReturn('');

		$response = $this->controller->getConfig();
		$data = $response->getData();

		$this->assertFalse($data['api_key_set']);
		$this->assertArrayNotHasKey('api_key_masked', $data);
	}

	public function testSetConfigSavesUrlAndKey(): void {
		$this->request->method('getParam')->willReturnMap([
			['server_url', null, 'https://photos.example.com'],
			['api_key', null, 'my-api-key'],
			['validate', false, false],
		]);

		$this->immichService->expects($this->once())->method('setServerUrl')->with('https://photos.example.com');
		$this->immichService->expects($this->once())->method('setApiKey')->with('my-api-key');

		$response = $this->controller->setConfig();

		$this->assertEquals(Http::STATUS_OK, $response->getStatus());
		$this->assertTrue($response->getData()['success']);
	}

	public function testSetConfigDoesNotOverwriteKeyWhenEmpty(): void {
		$this->request->method('getParam')->willReturnMap([
			['server_url', null, 'https://photos.example.com'],
			['api_key', null, ''],
			['validate', false, false],
		]);

		$this->immichService->expects($this->once())->method('setServerUrl');
		$this->immichService->expects($this->never())->method('setApiKey');

		$this->controller->setConfig();
	}

	public function testSetConfigSavesPartnerTimelinePreference(): void {
		$this->request->method('getParam')->willReturnMap([
			['server_url', null, null],
			['api_key', null, null],
			['include_partner_assets', null, false],
			['validate', false, false],
		]);
		$this->immichService->expects($this->once())
			->method('setIncludePartnerAssetsInTimeline')
			->with(false);

		$response = $this->controller->setConfig();

		$this->assertEquals(Http::STATUS_OK, $response->getStatus());
	}

	public function testSetConfigRejectsInvalidPartnerTimelinePreference(): void {
		$this->request->method('getParam')->willReturnMap([
			['server_url', null, null],
			['api_key', null, null],
			['include_partner_assets', null, 'sometimes'],
		]);

		$response = $this->controller->setConfig();

		$this->assertEquals(Http::STATUS_BAD_REQUEST, $response->getStatus());
	}

	public function testSetConfigWithValidationSuccessful(): void {
		$this->request->method('getParam')->willReturnMap([
			['server_url', null, null],
			['api_key', null, null],
			['validate', false, true],
		]);

		$this->immichService->method('getServerUrl')->willReturn('https://photos.example.com');
		$this->immichService->method('getApiKey')->willReturn('my-api-key');
		$this->immichService->method('validateConnectionWithCredentials')->willReturn(['success' => true, 'data' => []]);

		$response = $this->controller->setConfig();

		$this->assertEquals(Http::STATUS_OK, $response->getStatus());
		$this->assertTrue($response->getData()['success']);
	}

	public function testSetConfigWithValidationFailed(): void {
		$this->request->method('getParam')->willReturnMap([
			['server_url', null, null],
			['api_key', null, null],
			['validate', false, true],
		]);

		$this->immichService->method('getServerUrl')->willReturn('https://photos.example.com');
		$this->immichService->method('getApiKey')->willReturn('my-api-key');
		$this->immichService->method('validateConnectionWithCredentials')->willReturn(['success' => false, 'error' => 'Connection refused']);

		$response = $this->controller->setConfig();

		$this->assertEquals(Http::STATUS_BAD_REQUEST, $response->getStatus());
		$this->assertArrayHasKey('error', $response->getData());
	}

	public function testGetConfigTellsTheAccountInUse(): void {
		$this->immichService->method('getServerUrl')->willReturn('https://photos.example.com');
		$this->immichService->method('getApiKey')->willReturn('');
		$this->immichService->method('usesAccount')->willReturn(true);
		$this->immichService->method('getAccountEmail')->willReturn('anna@example.org');

		$data = $this->controller->getConfig()->getData();

		$this->assertTrue($data['uses_account']);
		$this->assertSame('anna@example.org', $data['account_email']);
	}

	public function testSetConfigOfAnotherServerSignsTheAccountOut(): void {
		$this->immichService->method('getServerUrl')->willReturn('https://photos.example.com');
		$this->request->method('getParam')->willReturnCallback(fn (string $name, $default = null) => $name === 'server_url' ? 'https://new.example.com' : $default);
		$this->immichService->expects($this->once())->method('setServerUrl')->with('https://new.example.com');
		$this->immichService->expects($this->once())->method('signOutAccount');

		$this->controller->setConfig();
	}

	public function testSetConfigOfTheSameServerKeepsTheAccount(): void {
		$this->immichService->method('getServerUrl')->willReturn('https://photos.example.com');
		$this->request->method('getParam')->willReturnCallback(fn (string $name, $default = null) => $name === 'server_url' ? 'https://photos.example.com/' : $default);
		$this->immichService->expects($this->never())->method('signOutAccount');

		$this->controller->setConfig();
	}

	public function testValidationTestsTheAccountsSignIn(): void {
		$this->immichService->method('getServerUrl')->willReturn('https://photos.example.com');
		$this->immichService->method('usesAccount')->willReturn(true);
		$this->request->method('getParam')->willReturnCallback(fn (string $name, $default = null) => match ($name) {
			'server_url' => 'https://photos.example.com',
			'validate' => true,
			default => $default,
		});
		$this->immichService->expects($this->once())->method('validateConnection')->willReturn(['success' => true, 'data' => []]);
		$this->immichService->expects($this->never())->method('validateConnectionWithCredentials');

		$this->assertTrue($this->controller->setConfig()->getData()['success']);
	}

	public function testValidationOfAnotherServerNeverSendsTheSavedKey(): void {
		$this->immichService->method('getServerUrl')->willReturn('https://photos.example.com');
		$this->immichService->method('getApiKey')->willReturn('saved-key');
		$this->request->method('getParam')->willReturnCallback(fn (string $name, $default = null) => match ($name) {
			'server_url' => 'https://other.example.org',
			'validate' => true,
			default => $default,
		});
		$this->immichService->expects($this->never())->method('validateConnectionWithCredentials');
		$this->immichService->expects($this->never())->method('validateConnection');
		$this->immichService->expects($this->never())->method('setServerUrl');

		$response = $this->controller->setConfig();

		$this->assertEquals(Http::STATUS_BAD_REQUEST, $response->getStatus());
		$this->assertArrayHasKey('error', $response->getData());
	}

	public function testValidationOfAnotherServerUsesTheNewKey(): void {
		$this->immichService->method('getServerUrl')->willReturn('https://photos.example.com');
		$this->immichService->method('getApiKey')->willReturn('saved-key');
		$this->request->method('getParam')->willReturnCallback(fn (string $name, $default = null) => match ($name) {
			'server_url' => 'https://other.example.org',
			'api_key' => 'new-key',
			'validate' => true,
			default => $default,
		});
		$this->immichService->expects($this->once())
			->method('validateConnectionWithCredentials')
			->with('https://other.example.org', 'new-key')
			->willReturn(['success' => true, 'data' => []]);

		$this->assertTrue($this->controller->setConfig()->getData()['success']);
	}

	public function testGetConfigIncludesTheAdministratorsDefaults(): void {
		$this->immichService->method('getServerUrl')->willReturn('');
		$this->immichService->method('getApiKey')->willReturn('');
		$this->immichService->method('getDefaultServerUrl')->willReturn('https://photos.example.com');
		$this->immichService->method('getDefaultAuthMethod')->willReturn('account');

		$data = $this->controller->getConfig()->getData();

		$this->assertSame('', $data['server_url']);
		$this->assertSame('https://photos.example.com', $data['default_server_url']);
		$this->assertSame('account', $data['default_auth_method']);
	}

	public function testSetConfigOfAnotherServerWithoutNewKeyClearsSavedApiKey(): void {
		$this->immichService->method('getServerUrl')->willReturn('https://photos.example.com');
		$this->request->method('getParam')->willReturnCallback(fn (string $name, $default = null) => $name === 'server_url' ? 'https://new.example.com' : $default);
		$this->immichService->expects($this->once())->method('setServerUrl')->with('https://new.example.com');
		$this->immichService->expects($this->once())->method('signOutAccount');
		$this->immichService->expects($this->once())->method('clearApiKey');

		$this->controller->setConfig();
	}

	public function testSetConfigOfAnotherServerWithNewKeyReplacesKeyWithoutClearing(): void {
		$this->immichService->method('getServerUrl')->willReturn('https://photos.example.com');
		$this->request->method('getParam')->willReturnCallback(fn (string $name, $default = null) => match ($name) {
			'server_url' => 'https://new.example.com',
			'api_key' => 'new-api-key',
			default => $default,
		});
		$this->immichService->expects($this->once())->method('setServerUrl')->with('https://new.example.com');
		$this->immichService->expects($this->once())->method('signOutAccount');
		$this->immichService->expects($this->never())->method('clearApiKey');
		$this->immichService->expects($this->once())->method('setApiKey')->with('new-api-key');

		$this->controller->setConfig();
	}

	public function testSetConfigOfTheSameServerKeepsApiKey(): void {
		$this->immichService->method('getServerUrl')->willReturn('https://photos.example.com');
		$this->request->method('getParam')->willReturnCallback(fn (string $name, $default = null) => $name === 'server_url' ? 'https://photos.example.com/' : $default);
		$this->immichService->expects($this->never())->method('clearApiKey');

		$this->controller->setConfig();
	}

	public function testSetConfigRejectsNonStringServerUrl(): void {
		$this->request->method('getParam')->willReturnCallback(fn (string $name, $default = null) => $name === 'server_url' ? ['https://photos.example.com'] : $default);
		$this->immichService->expects($this->never())->method('setServerUrl');

		$response = $this->controller->setConfig();

		$this->assertEquals(Http::STATUS_BAD_REQUEST, $response->getStatus());
	}

	public function testSetConfigRejectsNonStringApiKey(): void {
		$this->request->method('getParam')->willReturnCallback(fn (string $name, $default = null) => $name === 'api_key' ? ['secret'] : $default);
		$this->immichService->expects($this->never())->method('setApiKey');

		$response = $this->controller->setConfig();

		$this->assertEquals(Http::STATUS_BAD_REQUEST, $response->getStatus());
	}

	public function testSetConfigValidationHidesRawTransportErrors(): void {
		$this->request->method('getParam')->willReturnMap([
			['server_url', null, null],
			['api_key', null, null],
			['validate', false, true],
		]);

		$this->immichService->method('getServerUrl')->willReturn('https://photos.example.com');
		$this->immichService->method('getApiKey')->willReturn('my-api-key');
		$this->immichService->method('validateConnectionWithCredentials')->willReturn([
			'success' => false,
			'error' => 'cURL error 6: Could not resolve host: internal.lan',
		]);

		$response = $this->controller->setConfig();
		$data = $response->getData();

		$this->assertEquals(Http::STATUS_BAD_REQUEST, $response->getStatus());
		$this->assertSame('Could not reach the Immich server', $data['detail']);
	}

	public function testSetConfigValidationPassesThroughHttpStatusAndInvalidUrl(): void {
		$this->request->method('getParam')->willReturnMap([
			['server_url', null, null],
			['api_key', null, null],
			['validate', false, true],
		]);

		$this->immichService->method('getServerUrl')->willReturn('https://photos.example.com');
		$this->immichService->method('getApiKey')->willReturn('my-api-key');
		$this->immichService->method('validateConnectionWithCredentials')->willReturnOnConsecutiveCalls(
			['success' => false, 'error' => 'HTTP 401'],
			['success' => false, 'error' => 'Invalid server URL: missing host'],
		);

		$this->assertSame('HTTP 401', $this->controller->setConfig()->getData()['detail']);
		$this->assertSame('Invalid server URL: missing host', $this->controller->setConfig()->getData()['detail']);
	}
}
