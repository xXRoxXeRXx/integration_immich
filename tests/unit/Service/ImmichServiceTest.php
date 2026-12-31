<?php

declare(strict_types=1);

namespace OCA\IntegrationImmich\Tests\Unit\Service;

use OCA\IntegrationImmich\AppInfo\Application;
use OCA\IntegrationImmich\Service\ImmichHttpException;
use OCA\IntegrationImmich\Service\ImmichService;
use OCA\IntegrationImmich\Service\SearchNotSupportedException;
use OCP\Http\Client\IClientService;
use OCP\ICacheFactory;
use OCP\IConfig;
use OCP\IUser;
use OCP\IUserSession;
use OCP\Security\ICrypto;
use PHPUnit\Framework\MockObject\MockObject;
use Psr\Log\LoggerInterface;
use Test\TestCase;

class ImmichServiceTest extends TestCase {

	private ImmichService $service;
	private IConfig&MockObject $config;
	private IUserSession&MockObject $userSession;

	private ICrypto&MockObject $crypto;

	protected function setUp(): void {
		parent::setUp();

		$this->config = $this->createMock(IConfig::class);
		$this->userSession = $this->createMock(IUserSession::class);
		$this->crypto = $this->createMock(ICrypto::class);
		// Default: decrypt returns its input, so tests can store keys without encrypting them
		$this->crypto->method('decrypt')->willReturnArgument(0);

		$user = $this->createMock(IUser::class);
		$user->method('getUID')->willReturn('testuser');
		$this->userSession->method('getUser')->willReturn($user);

		$this->service = new ImmichService(
			$this->createMock(IClientService::class),
			$this->config,
			$this->userSession,
			$this->createMock(LoggerInterface::class),
			$this->crypto,
			$this->createMock(ICacheFactory::class),
		);
	}

	public function testGetServerUrlReturnsEmptyStringWhenNotSet(): void {
		$this->config->method('getUserValue')
			->with('testuser', Application::APP_ID, 'server_url', '')
			->willReturn('');

		$this->assertEquals('', $this->service->getServerUrl());
	}

	public function testGetServerUrlStripsTrailingSlash(): void {
		$this->config->method('getUserValue')
			->with('testuser', Application::APP_ID, 'server_url', '')
			->willReturn('https://photos.example.com/');

		$this->assertEquals('https://photos.example.com', $this->service->getServerUrl());
	}

	public function testIsConfiguredReturnsFalseWhenEmpty(): void {
		$this->config->method('getUserValue')->willReturn('');

		$this->assertFalse($this->service->isConfigured());
	}

	public function testIsConfiguredReturnsTrueWhenBothSet(): void {
		$this->config->method('getUserValue')
			->willReturnCallback(function (string $userId, string $app, string $key, string $default): string {
				return match ($key) {
					'server_url' => 'https://photos.example.com',
					'api_key'    => 'my-secret-key',
					default      => $default,
				};
			});

		$this->assertTrue($this->service->isConfigured());
	}

	public function testIsConfiguredReturnsFalseWhenOnlyUrlSet(): void {
		$this->config->method('getUserValue')
			->willReturnCallback(function (string $userId, string $app, string $key, string $default): string {
				return match ($key) {
					'server_url' => 'https://photos.example.com',
					default      => $default,
				};
			});

		$this->assertFalse($this->service->isConfigured());
	}

	public function testSetServerUrlStripsTrailingSlash(): void {
		$this->config->expects($this->once())
			->method('setUserValue')
			->with('testuser', Application::APP_ID, 'server_url', 'https://photos.example.com');

		$this->service->setServerUrl('https://photos.example.com/');
	}

	public function testGetApiKeyReturnsValue(): void {
		$this->config->method('getUserValue')
			->with('testuser', Application::APP_ID, 'api_key', '')
			->willReturn('my-secret-key');

		// crypto mock returns its input (set up in setUp), so decrypt('my-secret-key') = 'my-secret-key'
		$this->assertEquals('my-secret-key', $this->service->getApiKey());
	}

	public function testGetApiKeyIsEmptyWhenTheKeyCannotBeDecrypted(): void {
		$this->config->method('getUserValue')
			->with('testuser', Application::APP_ID, 'api_key', '')
			->willReturn('plaintext-key-from-before-1.0.2');
		$crypto = $this->createMock(ICrypto::class);
		$crypto->method('decrypt')->willThrowException(new \Exception('HMAC does not match.'));
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('warning');

		$service = new ImmichService(
			$this->createMock(IClientService::class),
			$this->config,
			$this->userSession,
			$logger,
			$crypto,
			$this->createMock(ICacheFactory::class),
		);

		$this->assertSame('', $service->getApiKey());
	}

	public function testValidateConnectionReturnsSuccessOnOk(): void {
		// validateConnection delegates to request() which uses IClientService.
		// We verify the failure-wrapping branch by having the HTTP client throw.
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->method('post')->willThrowException(new \Exception('Connection refused'));

		$clientService = $this->createMock(\OCP\Http\Client\IClientService::class);
		$clientService->method('newClient')->willReturn($client);

		$this->config->method('getUserValue')->willReturnCallback(
			fn(string $uid, string $app, string $key, string $default) => match ($key) {
				'server_url' => 'https://photos.example.com',
				'api_key'    => 'test-key',
				default      => $default,
			}
		);

		$service = new ImmichService(
			$clientService,
			$this->config,
			$this->userSession,
			$this->createMock(\Psr\Log\LoggerInterface::class),
			$this->crypto,
			$this->createMock(ICacheFactory::class),
		);

		$result = $service->validateConnection();

		$this->assertFalse($result['success']);
		$this->assertArrayHasKey('error', $result);
	}

	public function testGetPartnersRequestsSharedWithDirection(): void {
		$response = $this->createMock(\OCP\Http\Client\IResponse::class);
		$response->method('getStatusCode')->willReturn(200);
		$response->method('getBody')->willReturn('[{"id":"a1b2c3d4-e5f6-7890-abcd-ef1234567890","name":"Partner"}]');
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->once())
			->method('get')
			->with(
				'https://photos.example.com/api/partners?direction=shared-with',
				$this->callback(static fn (array $options): bool => ($options['headers']['x-api-key'] ?? null) === 'test-key')
			)
			->willReturn($response);
		$clientService = $this->createMock(IClientService::class);
		$clientService->method('newClient')->willReturn($client);
		$this->config->method('getUserValue')->willReturnCallback(
			fn(string $uid, string $app, string $key, string $default) => match ($key) {
				'server_url' => 'https://photos.example.com',
				'api_key' => 'test-key',
				default => $default,
			}
		);

		$service = new ImmichService(
			$clientService,
			$this->config,
			$this->userSession,
			$this->createMock(LoggerInterface::class),
			$this->crypto,
			$this->createMock(ICacheFactory::class),
		);

		$this->assertSame(
			[['id' => 'a1b2c3d4-e5f6-7890-abcd-ef1234567890', 'name' => 'Partner']],
			$service->getPartners()
		);
	}

	public function testTimelineRequestsCanIncludePartnersAndPartnerUserId(): void {
		$userId = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
		$response = $this->createMock(\OCP\Http\Client\IResponse::class);
		$response->method('getStatusCode')->willReturn(200);
		$response->method('getBody')->willReturn('[]');
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->exactly(3))
			->method('get')
			->willReturnCallback(function (string $url) use ($response, $userId): \OCP\Http\Client\IResponse {
				static $calls = 0;
				$calls++;
				if ($calls === 1) {
					$this->assertSame('https://photos.example.com/api/timeline/buckets?visibility=timeline&withStacked=true&withPartners=true', $url);
				} elseif ($calls === 2) {
					$this->assertSame('https://photos.example.com/api/timeline/buckets?visibility=timeline&withStacked=true&userId=' . $userId, $url);
				} else {
					$this->assertSame('https://photos.example.com/api/timeline/bucket?timeBucket=2026-10-01T00%3A00%3A00.000Z&visibility=timeline&withStacked=true&withPartners=true', $url);
				}
				return $response;
			});
		$clientService = $this->createMock(IClientService::class);
		$clientService->method('newClient')->willReturn($client);
		$this->config->method('getUserValue')->willReturnCallback(
			fn(string $uid, string $app, string $key, string $default) => match ($key) {
				'server_url' => 'https://photos.example.com',
				'api_key' => 'test-key',
				default => $default,
			}
		);
		$service = new ImmichService(
			$clientService,
			$this->config,
			$this->userSession,
			$this->createMock(LoggerInterface::class),
			$this->crypto,
			$this->createMock(ICacheFactory::class),
		);

		$this->assertSame([], $service->getTimelineBuckets(withPartners: true));
		$this->assertSame([], $service->getTimelineBuckets(userId: $userId));
		$this->assertSame([], $service->getTimelineBucket('2026-10-01T00:00:00.000Z', withPartners: true));
	}

	/**
	 * @param array<string, string> $values further settings (an account's sign-in)
	 * @param ?\OCP\ICache $cache the app's local cache (default: a mock that stores nothing)
	 */
	private function serviceWithClient(\OCP\Http\Client\IClient $client, array $values = [], ?\OCP\ICache $cache = null): ImmichService {
		$cacheFactory = $this->createMock(ICacheFactory::class);
		if ($cache !== null) {
			$cacheFactory->method('createLocal')->willReturn($cache);
		}
		$clientService = $this->createMock(IClientService::class);
		$clientService->method('newClient')->willReturn($client);
		$this->config->method('getUserValue')->willReturnCallback(
			fn(string $uid, string $app, string $key, string $default) => $values[$key] ?? match ($key) {
				'server_url' => 'https://photos.example.com',
				'api_key' => 'test-key',
				default => $default,
			}
		);
		return new ImmichService(
			$clientService,
			$this->config,
			$this->userSession,
			$this->createMock(LoggerInterface::class),
			$this->crypto,
			$cacheFactory,
		);
	}

	private function okResponse(string $body): \OCP\Http\Client\IResponse {
		$response = $this->createMock(\OCP\Http\Client\IResponse::class);
		$response->method('getStatusCode')->willReturn(200);
		$response->method('getBody')->willReturn($body);
		return $response;
	}

	public function testPersonTimelineIncludesPartnerAssets(): void {
		$personId = 'b2c3d4e5-f6a7-8901-bcde-f12345678901';
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$urls = [];
		$client->method('get')->willReturnCallback(function (string $url) use (&$urls): \OCP\Http\Client\IResponse {
			$urls[] = $url;
			return $this->okResponse('[]');
		});
		$service = $this->serviceWithClient($client);

		$service->getTimelineBuckets(personId: $personId);
		$service->getTimelineBucket('2026-10-01T00:00:00.000Z', personId: $personId);
		// Immich refuses partner assets together with favorites/archive/locked,
		// and albumId/userId narrow the scope, so those stay own-only.
		$service->getTimelineBuckets(personId: $personId, isFavorite: true);
		$service->getTimelineBuckets(personId: $personId, albumId: 'c3d4e5f6-a7b8-9012-cdef-123456789012');
		$service->getTimelineBuckets(personId: $personId, visibility: 'archive');
		$service->getTimelineBuckets(personId: $personId, userId: 'd4e5f6a7-b8c9-0123-def0-234567890123');
		$service->getTimelineBucket('2026-10-01T00:00:00.000Z', personId: $personId, visibility: 'archive');

		$this->assertSame([
			'https://photos.example.com/api/timeline/buckets?visibility=timeline&withStacked=true&personId=' . $personId . '&withPartners=true',
			'https://photos.example.com/api/timeline/bucket?timeBucket=2026-10-01T00%3A00%3A00.000Z&visibility=timeline&withStacked=true&personId=' . $personId . '&withPartners=true',
			'https://photos.example.com/api/timeline/buckets?visibility=timeline&withStacked=true&personId=' . $personId . '&isFavorite=true',
			'https://photos.example.com/api/timeline/buckets?visibility=timeline&withStacked=true&personId=' . $personId . '&albumId=c3d4e5f6-a7b8-9012-cdef-123456789012',
			'https://photos.example.com/api/timeline/buckets?visibility=archive&withStacked=true&personId=' . $personId,
			'https://photos.example.com/api/timeline/buckets?visibility=timeline&withStacked=true&personId=' . $personId . '&userId=d4e5f6a7-b8c9-0123-def0-234567890123',
			'https://photos.example.com/api/timeline/bucket?timeBucket=2026-10-01T00%3A00%3A00.000Z&visibility=archive&withStacked=true&personId=' . $personId,
		], $urls);
	}

	public function testPersonAssetsIncludePartnerAssets(): void {
		$personId = 'b2c3d4e5-f6a7-8901-bcde-f12345678901';
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$urls = [];
		$client->method('get')->willReturnCallback(function (string $url) use (&$urls): \OCP\Http\Client\IResponse {
			$urls[] = $url;
			return $this->okResponse(count($urls) === 1 ? '[{"timeBucket":"2026-10-01T00:00:00.000Z","count":1}]' : '{}');
		});

		$this->serviceWithClient($client)->getPersonAssets($personId);

		$this->assertSame('https://photos.example.com/api/timeline/buckets?personId=' . $personId . '&visibility=timeline&withPartners=true', $urls[0]);
		$this->assertSame('https://photos.example.com/api/timeline/bucket?timeBucket=2026-10-01T00%3A00%3A00.000Z&personId=' . $personId . '&visibility=timeline&withPartners=true', $urls[1]);
	}

	public function testArchiveTimelineRequestsArchiveVisibility(): void {
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->once())
			->method('get')
			->with('https://photos.example.com/api/timeline/buckets?visibility=archive&withStacked=true', $this->anything())
			->willReturn($this->okResponse('[]'));

		$this->assertSame([], $this->serviceWithClient($client)->getTimelineBuckets(visibility: 'archive'));
	}

	public function testTimelineWithoutVisibilityLeavesItToImmich(): void {
		$albumId = 'c3d4e5f6-a7b8-9012-cdef-123456789012';
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->once())
			->method('get')
			->with('https://photos.example.com/api/timeline/buckets?withStacked=true&albumId=' . $albumId, $this->anything())
			->willReturn($this->okResponse('[]'));

		$this->assertSame([], $this->serviceWithClient($client)->getTimelineBuckets(albumId: $albumId, visibility: null));
	}

	public function testTrashTimelineShowsAllStackedAssets(): void {
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->once())
			->method('get')
			->with('https://photos.example.com/api/timeline/buckets?isTrashed=true', $this->anything())
			->willReturn($this->okResponse('[]'));

		$this->assertSame([], $this->serviceWithClient($client)->getTimelineBuckets(visibility: null, isTrashed: true));
	}

	public function testRestoresFromTheTrash(): void {
		$calls = [];
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->method('post')->willReturnCallback(function (string $url, array $options) use (&$calls) {
			$calls[] = [$url, $options['body'] ?? null];
			return $this->okResponse('{"count":1}');
		});
		$service = $this->serviceWithClient($client);

		$this->assertSame(['count' => 1], $service->restoreAssets(['id-1']));
		$this->assertSame(['count' => 1], $service->restoreAllTrash());
		$this->assertSame([
			['https://photos.example.com/api/trash/restore/assets', '{"ids":["id-1"]}'],
			['https://photos.example.com/api/trash/restore', null],
		], $calls);
	}

	/** @return array<string, array{0: ?string, 1: string}> */
	public static function assetUpdateMethodProvider(): array {
		return [
			'2.7 knows only PUT' => ['{"major":2,"minor":7,"patch":5}', 'put'],
			'3.0 takes PATCH' => ['{"major":3,"minor":0,"patch":0}', 'patch'],
			'4.0 (PUT dropped in v5)' => ['{"major":4,"minor":0,"patch":0}', 'patch'],
			'version unknown' => [null, 'put'],
		];
	}

	/** @dataProvider assetUpdateMethodProvider */
	public function testAssetsAreUpdatedWithTheMethodTheServerVersionTakes(?string $version, string $method): void {
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->method('get')->willReturnCallback(function (string $url) use ($version): \OCP\Http\Client\IResponse {
			if ($url === 'https://photos.example.com/api/server/version' && $version !== null) {
				return $this->okResponse($version);
			}
			$response = $this->createMock(\OCP\Http\Client\IResponse::class);
			$response->method('getStatusCode')->willReturn(404);
			$response->method('getBody')->willReturn('{}');
			return $response;
		});
		$calls = [];
		$record = function (string $url, array $options) use (&$calls): \OCP\Http\Client\IResponse {
			$calls[] = [$url, json_decode($options['body'], true)];
			return $this->okResponse('{}');
		};
		$other = $method === 'put' ? 'patch' : 'put';
		$client->expects($this->exactly(2))->method($method)->willReturnCallback($record);
		$client->expects($this->never())->method($other);
		$service = $this->serviceWithClient($client);

		$service->updateAsset('id-1', ['isFavorite' => true]);
		$service->setAssetsVisibility(['id-1'], 'archive');

		$this->assertSame([
			['https://photos.example.com/api/assets/id-1', ['isFavorite' => true]],
			['https://photos.example.com/api/assets', ['ids' => ['id-1'], 'visibility' => 'archive']],
		], $calls);
	}

	public function testSetAssetsVisibilityUpdatesAssetsInBulk(): void {
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->once())
			->method('put')
			->with(
				'https://photos.example.com/api/assets',
				$this->callback(static fn (array $options): bool =>
					json_decode($options['body'], true) === ['ids' => ['id-1'], 'visibility' => 'locked']
					&& ($options['headers']['x-api-key'] ?? null) === 'test-key')
			)
			->willReturn($this->okResponse(''));

		$this->serviceWithClient($client)->setAssetsVisibility(['id-1'], 'locked');
	}

	public function testUploadAssetSendsVisibilityOnlyWhenNotTimeline(): void {
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$fields = [];
		$client->expects($this->exactly(2))
			->method('post')
			->willReturnCallback(function (string $url, array $options) use (&$fields): \OCP\Http\Client\IResponse {
				$this->assertSame('https://photos.example.com/api/assets', $url);
				$fields[] = array_column($options['multipart'], 'contents', 'name');
				return $this->okResponse('{"id":"new","status":"created"}');
			});
		$service = $this->serviceWithClient($client);

		$service->uploadAsset('data', 'a.jpg', 'image/jpeg', 'c', 'm');
		$service->uploadAsset('data', 'a.jpg', 'image/jpeg', 'c', 'm', 'locked');

		$this->assertArrayNotHasKey('visibility', $fields[0]);
		$this->assertSame('locked', $fields[1]['visibility']);
	}

	public function testSessionReplacesTheApiKey(): void {
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->once())
			->method('get')
			->with(
				'https://photos.example.com/api/timeline/buckets?visibility=locked&withStacked=true',
				$this->callback(static fn (array $options): bool =>
					($options['headers']['Authorization'] ?? null) === 'Bearer session-token'
					&& !isset($options['headers']['x-api-key']))
			)
			->willReturn($this->okResponse('[]'));
		$service = $this->serviceWithClient($client);

		$service->withSession('session-token')->getTimelineBuckets(visibility: 'locked');
	}

	public function testLoginSendsNoCredentialsButTheDevice(): void {
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->once())
			->method('post')
			->with(
				'https://photos.example.com/api/auth/login',
				$this->callback(static fn (array $options): bool =>
					!isset($options['headers']['x-api-key'])
					&& !isset($options['headers']['Authorization'])
					&& ($options['headers']['devicemodel'] ?? null) === 'Nextcloud'
					&& json_decode($options['body'], true) === ['email' => 'anna@example.org', 'password' => 'secret'])
			)
			->willReturn($this->okResponse('{"accessToken":"session-token","userId":"u1"}'));

		$this->assertSame('session-token', $this->serviceWithClient($client)->login('anna@example.org', 'secret'));
	}

	public function testHttpErrorsCarryTheirStatus(): void {
		$response = $this->createMock(\OCP\Http\Client\IResponse::class);
		$response->method('getStatusCode')->willReturn(400);
		$response->method('getBody')->willReturn('{"message":"Wrong PIN code"}');
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->method('post')->willReturn($response);

		try {
			$this->serviceWithClient($client)->withSession('session-token')->unlockSession('0000');
			$this->fail('expected an ImmichHttpException');
		} catch (\OCA\IntegrationImmich\Service\ImmichHttpException $e) {
			$this->assertSame(400, $e->getStatus());
			$this->assertStringContainsString('Wrong PIN code', $e->getMessage());
		}
	}

	public function testTimelineDoesNotDropValidPartnerFlagAfterBadRequest(): void {
		$badResponse = $this->createMock(\OCP\Http\Client\IResponse::class);
		$badResponse->method('getStatusCode')->willReturn(400);
		$badResponse->method('getBody')->willReturn('{"message":"Invalid query parameter"}');
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->once())
			->method('get')
			->willReturnCallback(function (string $url) use ($badResponse): \OCP\Http\Client\IResponse {
				$this->assertSame('https://photos.example.com/api/timeline/buckets?visibility=timeline&withStacked=true&withPartners=true', $url);
				return $badResponse;
			});
		$clientService = $this->createMock(IClientService::class);
		$clientService->method('newClient')->willReturn($client);
		$this->config->method('getUserValue')->willReturnCallback(
			fn(string $uid, string $app, string $key, string $default) => match ($key) {
				'server_url' => 'https://photos.example.com',
				'api_key' => 'test-key',
				default => $default,
			}
		);
		$service = new ImmichService(
			$clientService,
			$this->config,
			$this->userSession,
			$this->createMock(LoggerInterface::class),
			$this->crypto,
			$this->createMock(ICacheFactory::class),
		);

		$this->expectException(\RuntimeException::class);
		$this->expectExceptionMessage('HTTP 400');
		$service->getTimelineBuckets(withPartners: true);
	}

	private const ACCOUNT_SERVER = 'https://photos.example.com';

	private function account(string $server = self::ACCOUNT_SERVER): array {
		return ['account_session' => json_encode(['server' => $server, 'email' => 'anna@example.org', 'token' => 'account-token'])];
	}

	public function testTheAccountsSignInReplacesTheApiKey(): void {
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->once())
			->method('get')
			->with(
				$this->anything(),
				$this->callback(static fn (array $options): bool =>
					($options['headers']['Authorization'] ?? null) === 'Bearer account-token'
					&& !isset($options['headers']['x-api-key']))
			)
			->willReturn($this->okResponse('[]'));
		$service = $this->serviceWithClient($client, $this->account());

		$this->assertTrue($service->usesAccount());
		$this->assertSame('anna@example.org', $service->getAccountEmail());
		$service->getPartners();
	}

	public function testTheAccountsSignInCountsOnlyForItsServer(): void {
		$service = $this->serviceWithClient($this->createMock(\OCP\Http\Client\IClient::class), $this->account('https://other.example.com'));

		$this->assertFalse($service->usesAccount());
		$this->assertSame('', $service->getAccountEmail());
	}

	public function testIsConfiguredWithTheAccountAlone(): void {
		$service = $this->serviceWithClient($this->createMock(\OCP\Http\Client\IClient::class), ['api_key' => ''] + $this->account());

		$this->assertTrue($service->isConfigured());
	}

	public function testStoreAccountKeepsTheSessionEncryptedForItsServer(): void {
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->once())
			->method('get')
			->with(
				'https://new.example.com/api/users/me',
				$this->callback(static fn (array $options): bool => ($options['headers']['Authorization'] ?? null) === 'Bearer new-token')
			)
			->willReturn($this->okResponse('{"id":"u1","email":"anna@example.org"}'));
		$this->crypto->method('encrypt')->willReturnCallback(fn (string $plain) => 'enc:' . $plain);
		$saved = [];
		$this->config->method('setUserValue')->willReturnCallback(function (string $uid, string $app, string $key, string $value) use (&$saved): void {
			$saved[$key] = $value;
		});
		$this->config->expects($this->never())->method('deleteUserValue');
		$service = $this->serviceWithClient($client);

		$service->storeAccount('https://new.example.com/', 'new-token');

		$this->assertSame('https://new.example.com', $saved['server_url']);
		$this->assertSame(
			['server' => 'https://new.example.com', 'email' => 'anna@example.org', 'token' => 'enc:new-token'],
			json_decode($saved['account_session'], true)
		);
	}

	public function testSignOutAccountForgetsItAndSignsItOutOfImmich(): void {
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->once())
			->method('post')
			->with(
				'https://photos.example.com/api/auth/logout',
				$this->callback(static fn (array $options): bool => ($options['headers']['Authorization'] ?? null) === 'Bearer account-token')
			)
			->willReturn($this->okResponse('{}'));
		$this->config->expects($this->once())
			->method('deleteUserValue')
			->with('testuser', Application::APP_ID, 'account_session');
		$service = $this->serviceWithClient($client, $this->account());

		$service->signOutAccount();
	}

	public function testChildSessionIsMadeFromTheAccountsSignIn(): void {
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->once())
			->method('post')
			->with(
				'https://photos.example.com/api/sessions',
				$this->callback(static fn (array $options): bool =>
					($options['headers']['Authorization'] ?? null) === 'Bearer account-token'
					&& json_decode($options['body'], true) === ['deviceOS' => 'integration_immich', 'deviceType' => 'Nextcloud'])
			)
			->willReturn($this->okResponse('{"id":"s2","token":"child-token"}'));
		$service = $this->serviceWithClient($client, $this->account());

		$this->assertSame('child-token', $service->createChildSession());
	}

	public function testWithServerUrlRefusesAnAddressThatIsNotHttp(): void {
		$this->expectException(\InvalidArgumentException::class);
		$this->service->withServerUrl('ftp://photos.example.com');
	}

	/** @return list<array{string}> */
	public static function serverUrlsWithExtraParts(): array {
		return [
			['https://user:secret@photos.example.com'],
			['https://photos.example.com?x=1'],
			['https://photos.example.com#frag'],
		];
	}

	/** @dataProvider serverUrlsWithExtraParts */
	public function testWithServerUrlRefusesCredentialsQueryAndFragment(string $url): void {
		$this->expectException(\InvalidArgumentException::class);
		$this->service->withServerUrl($url);
	}

	public function testCloneForAnotherServerNeverSendsTheApiKey(): void {
		$id = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->once())
			->method('get')
			->with(
				'https://other.example.org/api/assets/' . $id,
				$this->callback(static fn (array $options): bool =>
					!isset($options['headers']['x-api-key']) && !isset($options['headers']['Authorization']))
			)
			->willReturn($this->okResponse('{}'));
		$service = $this->serviceWithClient($client);

		$service->withServerUrl('https://other.example.org')->getAsset($id);
	}

	public function testCloneForTheConfiguredServerKeepsTheApiKey(): void {
		$id = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->once())
			->method('get')
			->with(
				'https://photos.example.com/api/assets/' . $id,
				$this->callback(static fn (array $options): bool => ($options['headers']['x-api-key'] ?? null) === 'test-key')
			)
			->willReturn($this->okResponse('{}'));
		$service = $this->serviceWithClient($client);

		$service->withServerUrl('https://photos.example.com/')->getAsset($id);
	}

	public function testValidateConnectionWithCredentialsRefusesAnAddressThatIsNotHttp(): void {
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->never())->method('post');
		$service = $this->serviceWithClient($client);

		$result = $service->validateConnectionWithCredentials('file:///etc/passwd', 'key');

		$this->assertFalse($result['success']);
	}

	/** @return list<array{string}> */
	public static function oauthUrlsThatAreNotHttp(): array {
		return [
			['javascript:alert(1)'],
			['data:text/html,<script>alert(1)</script>'],
			['//idp.example.com/auth'],
		];
	}

	/** @dataProvider oauthUrlsThatAreNotHttp */
	public function testOAuthAuthorizeRefusesAnAddressThatIsNotHttp(string $url): void {
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->method('post')->willReturn($this->okResponse(json_encode(['url' => $url])));
		$service = $this->serviceWithClient($client);

		$this->expectException(\RuntimeException::class);
		$service->oauthAuthorize('https://cloud.example.com/cb', 'state', 'challenge');
	}

	public function testOAuthAuthorizeReturnsAnHttpsAddress(): void {
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->method('post')->willReturn($this->okResponse('{"url":"https://idp.example.com/auth?state=s"}'));
		$service = $this->serviceWithClient($client);

		$this->assertSame('https://idp.example.com/auth?state=s', $service->oauthAuthorize('https://cloud.example.com/cb', 'state', 'challenge'));
	}

	public function testGetDefaultServerUrlReturnsEmptyStringWhenNotSet(): void {
		$this->config->method('getAppValue')
			->with(Application::APP_ID, 'default_server_url', '')
			->willReturn('');

		$this->assertSame('', $this->service->getDefaultServerUrl());
	}

	public function testGetDefaultServerUrlStripsTrailingSlashAndWhitespace(): void {
		$this->config->method('getAppValue')
			->with(Application::APP_ID, 'default_server_url', '')
			->willReturn(' https://photos.example.com/ ');

		$this->assertSame('https://photos.example.com', $this->service->getDefaultServerUrl());
	}

	private function allowLocal(mixed $setting, string $defaultServerUrl = ''): void {
		$this->config->method('getSystemValue')
			->with(Application::APP_ID, [])
			->willReturn(['httpclient.allowlocal' => $setting]);
		$this->config->method('getAppValue')->willReturnCallback(
			fn(string $app, string $key, string $default) => $key === 'default_server_url' ? $defaultServerUrl : $default
		);
	}

	public function testLocalAccessIsNotAllowedWithoutTheSystemValue(): void {
		$this->config->method('getSystemValue')->willReturn([]);

		$this->assertFalse($this->service->isLocalAccessAllowed('https://photos.example.lan'));
	}

	public function testLocalAccessTrueAllowsOnlyTheDefaultServer(): void {
		$this->allowLocal(true, 'https://Photos.example.lan/');

		$this->assertTrue($this->service->isLocalAccessAllowed('https://photos.example.lan/api/server/version'));
		$this->assertTrue($this->service->isLocalAccessAllowed('https://photos.example.lan:443/api/assets'));
		$this->assertFalse($this->service->isLocalAccessAllowed('http://photos.example.lan/api/assets'));
		$this->assertFalse($this->service->isLocalAccessAllowed('https://photos.example.lan:8443/api/assets'));
		$this->assertFalse($this->service->isLocalAccessAllowed('https://192.168.1.1/api/assets'));
	}

	public function testLocalAccessTrueAllowsNothingWithoutADefaultServer(): void {
		$this->allowLocal(true);

		$this->assertFalse($this->service->isLocalAccessAllowed('https://photos.example.lan'));
	}

	public function testLocalAccessListAllowsTheListedServers(): void {
		$this->allowLocal(['https://photos.example.lan', 'http://10.0.0.5:2283', 42]);

		$this->assertTrue($this->service->isLocalAccessAllowed('https://photos.example.lan/api/assets'));
		$this->assertTrue($this->service->isLocalAccessAllowed('http://10.0.0.5:2283/api/assets'));
		$this->assertFalse($this->service->isLocalAccessAllowed('http://10.0.0.5/api/assets'));
		$this->assertFalse($this->service->isLocalAccessAllowed('https://photos.example.com/api/assets'));
	}

	public function testRequestsToATrustedServerMayUseALocalAddress(): void {
		$this->allowLocal('https://photos.example.com');
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->once())
			->method('get')
			->with(
				'https://photos.example.com/api/partners?direction=shared-with',
				$this->callback(fn(array $options) => ($options['nextcloud']['allow_local_address'] ?? false) === true)
			)
			->willReturn($this->okResponse('[]'));

		$this->serviceWithClient($client)->getPartners();
	}

	public function testRequestsToOtherServersKeepTheLocalAddressProtection(): void {
		$this->allowLocal('https://photos.example.lan');
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->once())
			->method('get')
			->with($this->anything(), $this->callback(fn(array $options) => !isset($options['nextcloud'])))
			->willReturn($this->okResponse('[]'));

		$this->serviceWithClient($client)->getPartners();
	}

	public function testGetDefaultServerUrlIgnoresAnAddressWithoutScheme(): void {
		$this->config->method('getAppValue')->willReturn('photos.example.com');

		$this->assertSame('', $this->service->getDefaultServerUrl());
	}

	public function testGetDefaultServerUrlLogsAnInvalidAddressOncePerRequest(): void {
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('warning');
		$service = new ImmichService(
			$this->createMock(IClientService::class),
			$this->config,
			$this->userSession,
			$logger,
			$this->crypto,
			$this->createMock(ICacheFactory::class),
		);
		$this->config->method('getAppValue')->willReturn('photos.example.com');

		$this->assertSame('', $service->getDefaultServerUrl());
		$this->assertSame('', $service->getDefaultServerUrl());
	}

	public function testGetDefaultServerUrlIgnoresAnAddressThatIsNotHttp(): void {
		$this->config->method('getAppValue')->willReturn('ftp://photos.example.com');

		$this->assertSame('', $this->service->getDefaultServerUrl());
	}

	public function testDefaultServerUrlIsNotThePersonsConfiguration(): void {
		$this->config->method('getUserValue')->willReturn('');
		$this->config->method('getAppValue')->willReturn('https://photos.example.com');

		$this->assertSame('', $this->service->getServerUrl());
		$this->assertFalse($this->service->isConfigured());
	}

	public function testGetDefaultAuthMethodIsTheApiKeyWhenNotSet(): void {
		$this->config->method('getAppValue')
			->with(Application::APP_ID, 'default_auth_method', 'api_key')
			->willReturn('api_key');

		$this->assertSame('api_key', $this->service->getDefaultAuthMethod());
	}

	public function testGetDefaultAuthMethodCanBeTheAccount(): void {
		$this->config->method('getAppValue')
			->with(Application::APP_ID, 'default_auth_method', 'api_key')
			->willReturn('account');

		$this->assertSame('account', $this->service->getDefaultAuthMethod());
	}

	public function testGetDefaultAuthMethodIsTheApiKeyForAnUnknownValue(): void {
		$this->config->method('getAppValue')->willReturn('oauth');

		$this->assertSame('api_key', $this->service->getDefaultAuthMethod());
	}

	/**
	 * Captures the JSON bodies of POST requests.
	 * @param list<string> $responses one response body per request
	 * @param list<array{0: string, 1: array}> $requests filled with [url, decoded body]
	 * @param ?string $version body of GET /server/version (null: the request fails)
	 * @param list<string> $getUrls filled with the URLs of GET requests
	 */
	private function capturingPostClient(array $responses, array &$requests, ?string $version = null, array &$getUrls = []): \OCP\Http\Client\IClient {
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->method('get')->willReturnCallback(
			function (string $url) use ($version, &$getUrls): \OCP\Http\Client\IResponse {
				$getUrls[] = $url;
				if ($url === 'https://photos.example.com/api/server/version' && $version !== null) {
					return $this->okResponse($version);
				}
				$response = $this->createMock(\OCP\Http\Client\IResponse::class);
				$response->method('getStatusCode')->willReturn(404);
				$response->method('getBody')->willReturn('{}');
				return $response;
			}
		);
		$client->method('post')->willReturnCallback(
			function (string $url, array $options) use (&$requests, &$responses): \OCP\Http\Client\IResponse {
				$requests[] = [$url, json_decode($options['body'], true)];
				return $this->okResponse(array_shift($responses) ?? '{}');
			}
		);
		return $client;
	}

	public function testSmartSearchSendsTextAndFlatFilters(): void {
		$requests = [];
		$service = $this->serviceWithClient($this->capturingPostClient(['{"assets":{"items":[{"id":"x"}],"nextPage":"2"}}'], $requests));

		$result = $service->searchSmart('beach', 1, 100, [
			'personIds' => ['p1', 'p2'],
			'takenAfter' => '2017-12-31T22:00:00.000Z',
			'takenBefore' => '2020-12-31T22:00:00.000Z',
			'albumId' => 'a1',
			'tagId' => 't1',
			'country' => 'Finland',
			'state' => 'Uusimaa',
			'city' => 'Helsinki',
			'ocr' => 'Welcome',
			'make' => 'Canon',
			'model' => 'EOS 5D',
			'type' => 'IMAGE',
		]);

		$this->assertSame(['items' => [['id' => 'x']], 'nextPage' => '2'], $result);
		$this->assertSame('https://photos.example.com/api/search/smart', $requests[0][0]);
		$this->assertEquals([
			'query' => 'beach',
			'page' => 1,
			'size' => 100,
			'visibility' => 'timeline',
			'personIds' => ['p1', 'p2'],
			'takenAfter' => '2017-12-31T22:00:00.000Z',
			// the flat field is inclusive (<=), the range end is not
			'takenBefore' => '2020-12-31T21:59:59.999Z',
			'albumIds' => ['a1'],
			'tagIds' => ['t1'],
			'country' => 'Finland',
			'state' => 'Uusimaa',
			'city' => 'Helsinki',
			'ocr' => 'Welcome',
			'make' => 'Canon',
			'model' => 'EOS 5D',
			'type' => 'IMAGE',
		], $requests[0][1]);
	}

	public function testSearchWithoutTextUsesMetadataSearchNewestFirst(): void {
		$requests = [];
		$service = $this->serviceWithClient($this->capturingPostClient(['{"assets":{"items":[],"nextPage":null}}'], $requests));

		$result = $service->searchSmart('', 3, 100, ['personIds' => ['p1'], 'folder' => 'Holidays_2018 100%']);

		$this->assertSame(['items' => [], 'nextPage' => null], $result);
		$this->assertSame('https://photos.example.com/api/search/metadata', $requests[0][0]);
		$this->assertEquals([
			'page' => 3,
			'size' => 100,
			'visibility' => 'timeline',
			'personIds' => ['p1'],
			// Immich matches it as ILIKE '%…%'; the user's % and _ are not wildcards
			'originalPath' => 'Holidays\\_2018 100\\%',
			'order' => 'desc',
		], $requests[0][1]);
	}

	public function testFileNameAndDescriptionSearchUseMetadataSearchWithEscapedPatterns(): void {
		$requests = [];
		$service = $this->serviceWithClient($this->capturingPostClient(['{"assets":{"items":[],"nextPage":"2"}}'], $requests));

		$result = $service->searchSmart('', 1, 100, ['personIds' => [], 'fileName' => 'IMG_12', 'description' => '100% fun']);

		$this->assertSame('2', $result['nextPage']);
		$this->assertSame('https://photos.example.com/api/search/metadata', $requests[0][0]);
		$this->assertEquals([
			'page' => 1,
			'size' => 100,
			'visibility' => 'timeline',
			'originalFileName' => 'IMG\\_12',
			'description' => '100\\% fun',
			'order' => 'desc',
		], $requests[0][1]);
	}

	public function testAlbumCountsKeepAFileNameFilter(): void {
		$requests = [];
		$service = $this->serviceWithClient($this->facetClient(['{"total":2}'], $requests, [
			'https://photos.example.com/api/server/version' => '{"major":3,"minor":4,"patch":2}',
			'https://photos.example.com/api/albums?shared=false&isOwned=true' => '[{"id":"a1","albumName":"Summer"}]',
			'https://photos.example.com/api/albums?shared=true&isShared=true' => '[]',
		]));

		$service->getSearchFacets(['fileName' => 'PXL_', 'description' => 'party'], ['albums']);

		$this->assertEquals(['filter' => [
			'visibility' => ['eq' => 'timeline'],
			'albumIds' => ['any' => ['a1']],
			'originalFileName' => ['like' => 'PXL\\_'],
			'description' => ['like' => 'party'],
		]], $requests[0][1]);
	}

	/** @return array<string, array{0: string}> */
	public static function serverVersionsWithSearchFilterProvider(): array {
		return [
			'3.2' => ['{"major":3,"minor":2,"patch":0}'],
			'3.4' => ['{"major":3,"minor":4,"patch":3}'],
		];
	}

	/** @dataProvider serverVersionsWithSearchFilterProvider */
	public function testSmartSearchWithAFolderUsesTheFilterShapeWithoutPaging(string $version): void {
		$requests = [];
		$service = $this->serviceWithClient($this->capturingPostClient(['{"assets":{"items":[],"nextPage":"2"}}'], $requests, $version));

		$result = $service->searchSmart('beach', 1, 100, ['personIds' => ['p1'], 'takenAfter' => '2017-12-31T22:00:00.000Z', 'folder' => 'Holidays', 'type' => 'VIDEO']);

		$this->assertNull($result['nextPage']);
		$this->assertEquals([
			'query' => 'beach',
			'size' => ImmichService::SMART_SEARCH_FILTERED_SIZE,
			'filter' => [
				'visibility' => ['eq' => 'timeline'],
				'personIds' => ['all' => ['p1']],
				'takenAt' => ['gte' => '2017-12-31T22:00:00.000Z'],
				'originalPath' => ['like' => 'Holidays'],
				'type' => ['eq' => 'VIDEO'],
			],
		], $requests[0][1]);
	}

	public function testSearchOnImmich4UsesTheFilterShapeAndPagesByCursor(): void {
		$requests = [];
		$service = $this->serviceWithClient($this->capturingPostClient([
			'{"assets":{"items":[{"id":"x"}],"nextPage":null,"nextCursor":"eyJkIjoxfQ"}}',
			'{"assets":{"items":[{"id":"y"}],"nextPage":null,"nextCursor":null}}',
		], $requests, '{"major":4,"minor":0,"patch":0}'));

		$first = $service->searchSmart('', 1, 100, ['personIds' => ['p1'], 'takenBefore' => '2021-01-01T00:00:00.000Z', 'fileName' => 'IMG_1']);
		$second = $service->searchSmart('', $first['nextPage'], 100, ['personIds' => ['p1'], 'takenBefore' => '2021-01-01T00:00:00.000Z', 'fileName' => 'IMG_1']);

		$this->assertSame(['items' => [['id' => 'x']], 'nextPage' => 'c:eyJkIjoxfQ'], $first);
		$this->assertSame(['items' => [['id' => 'y']], 'nextPage' => null], $second);
		$this->assertSame('https://photos.example.com/api/search/metadata', $requests[0][0]);
		$filter = [
			'visibility' => ['eq' => 'timeline'],
			'personIds' => ['all' => ['p1']],
			// the filter shape takes the exclusive end as it is
			'takenAt' => ['lt' => '2021-01-01T00:00:00.000Z'],
			'originalFileName' => ['like' => 'IMG\\_1'],
		];
		// no flat field and no page: Immich v4 refuses them together with filter/orderBy/cursor
		$this->assertEquals([
			'size' => 100,
			'filter' => $filter,
			'orderBy' => ['field' => 'fileCreatedAt', 'direction' => 'desc'],
		], $requests[0][1]);
		$this->assertEquals([
			'size' => 100,
			'filter' => $filter,
			'orderBy' => ['field' => 'fileCreatedAt', 'direction' => 'desc'],
			'cursor' => 'eyJkIjoxfQ',
		], $requests[1][1]);
	}

	public function testSmartSearchWithAFolderIsPagedOnImmich4(): void {
		$requests = [];
		$service = $this->serviceWithClient($this->capturingPostClient([
			'{"assets":{"items":[],"nextPage":null,"nextCursor":"eyJkIjowLjN9"}}',
		], $requests, '{"major":4,"minor":0,"patch":1,"prerelease":null}'));

		$result = $service->searchSmart('', 1, 100, ['similarAssetId' => 'asset-1', 'folder' => 'Holidays', 'type' => 'VIDEO']);

		$this->assertSame('c:eyJkIjowLjN9', $result['nextPage']);
		$this->assertSame('https://photos.example.com/api/search/smart', $requests[0][0]);
		$this->assertEquals([
			'queryAssetId' => 'asset-1',
			'size' => 100,
			'filter' => [
				'visibility' => ['eq' => 'timeline'],
				'originalPath' => ['like' => 'Holidays'],
				'type' => ['eq' => 'VIDEO'],
			],
		], $requests[0][1]);
	}

	public function testASearchPagedByNumberStaysInTheFlatShapeAfterAnUpgrade(): void {
		$requests = [];
		$service = $this->serviceWithClient($this->capturingPostClient([
			'{"assets":{"items":[],"nextPage":"4","nextCursor":null}}',
		], $requests, '{"major":4,"minor":0,"patch":0}'));

		$result = $service->searchSmart('beach', '3', 100, ['personIds' => ['p1']]);

		$this->assertSame('4', $result['nextPage']);
		$this->assertEquals(['query' => 'beach', 'page' => 3, 'size' => 100, 'visibility' => 'timeline', 'personIds' => ['p1']], $requests[0][1]);
	}

	public function testLocationSearchOnImmich4UsesTheFilterShape(): void {
		$requests = [];
		$service = $this->serviceWithClient($this->capturingPostClient([
			'{"assets":{"items":[{"id":"x"}],"nextPage":null,"nextCursor":null}}',
		], $requests, '{"major":4,"minor":0,"patch":0}'));

		$this->assertSame([['id' => 'x']], $service->searchByLocation('exifInfo.city', 'Salo'));
		$this->assertEquals(['size' => 1000, 'filter' => ['visibility' => ['eq' => 'timeline'], 'city' => ['eq' => 'Salo']]], $requests[0][1]);
	}

	public function testLocationSearchBeforeImmich4UsesTheFlatShape(): void {
		$requests = [];
		$service = $this->serviceWithClient($this->capturingPostClient([
			'{"assets":{"items":[{"id":"x"}],"nextPage":null}}',
		], $requests, '{"major":3,"minor":4,"patch":0}'));

		$this->assertSame([['id' => 'x']], $service->searchByLocation('country', 'Finland'));
		$this->assertEquals(['size' => 1000, 'page' => 1, 'visibility' => 'timeline', 'country' => 'Finland', 'isArchived' => false], $requests[0][1]);
	}

	public function testLocationSearchRefusesOtherFields(): void {
		$requests = [];
		$service = $this->serviceWithClient($this->capturingPostClient([], $requests));

		$this->assertSame([], $service->searchByLocation('originalPath', '/'));
		$this->assertSame([], $requests);
	}

	public function testSearchFacetsOnImmich4ScanTheMatchesByCursor(): void {
		$requests = [];
		$service = $this->serviceWithClient($this->facetClient([
			'{"assets":{"items":[{"id":"1","type":"IMAGE"}],"nextPage":null,"nextCursor":"bmV4dA"}}',
			'{"assets":{"items":[{"id":"2","type":"VIDEO"}],"nextPage":null,"nextCursor":null}}',
		], $requests, ['https://photos.example.com/api/server/version' => '{"major":4,"minor":0,"patch":0}']));

		$result = $service->getSearchFacets(['make' => 'Google'], ['types']);

		$this->assertTrue($result['types']['complete']);
		$this->assertSame(2, $result['types']['photos']);
		$this->assertEquals([
			'size' => ImmichService::MATCHES_PAGE_SIZE,
			'withPeople' => true,
			'withExif' => true,
			'filter' => ['visibility' => ['eq' => 'timeline'], 'make' => ['eq' => 'Google']],
			'orderBy' => ['field' => 'fileCreatedAt', 'direction' => 'desc'],
		], $requests[0][1]);
		$this->assertSame('bmV4dA', $requests[1][1]['cursor']);
	}

	/** @return array<string, array{0: ?string}> */
	public static function serverVersionsWithoutSearchFilterProvider(): array {
		return [
			'3.1' => ['{"major":3,"minor":1,"patch":5}'],
			'2.7' => ['{"major":2,"minor":7,"patch":0}'],
			'version unknown' => [null],
		];
	}

	/** @return array<string, array{0: string, 1: array<string, string>, 2: array<string, string>}> */
	public static function rankedSearchProvider(): array {
		return [
			'text' => ['cake', [], ['query' => 'cake']],
			'find similar' => ['', ['similarAssetId' => 'x1'], ['queryAssetId' => 'x1']],
		];
	}

	/**
	 * @dataProvider rankedSearchProvider
	 * @param array<string, string> $similar
	 * @param array<string, string> $ranking
	 */
	public function testARankedSearchTakesFileNameDescriptionAndTextInThePhotoTogether(string $query, array $similar, array $ranking): void {
		$requests = [];
		$service = $this->serviceWithClient($this->capturingPostClient(['{"assets":{"items":[{"id":"a"}],"nextPage":"2"}}'], $requests, '{"major":3,"minor":2,"patch":0}'));

		$result = $service->searchSmart($query, 1, 100, $similar + ['fileName' => 'IMG_12', 'description' => 'party', 'ocr' => 'Happy 50', 'folder' => 'Family']);

		$this->assertSame(['items' => [['id' => 'a']], 'nextPage' => null, 'limited' => true], $result);
		$this->assertSame('https://photos.example.com/api/search/smart', $requests[0][0]);
		$this->assertEquals($ranking + [
			'size' => ImmichService::SMART_SEARCH_FILTERED_SIZE,
			'filter' => [
				'visibility' => ['eq' => 'timeline'],
				'originalPath' => ['like' => 'Family'],
				'originalFileName' => ['like' => 'IMG\\_12'],
				'description' => ['like' => 'party'],
				'ocr' => ['matches' => 'Happy 50'],
			],
		], $requests[0][1]);
	}

	public function testATextFilterOfZeroIsNotDropped(): void {
		$text = ['folder' => '0', 'fileName' => '0', 'description' => '0', 'ocr' => '0', 'model' => '0'];
		$requests = [];
		$service = $this->serviceWithClient($this->capturingPostClient(['{"assets":{"items":[]}}', '{"assets":{"items":[]}}'], $requests, '{"major":3,"minor":2,"patch":0}'));

		$service->searchSmart('cake', 1, 100, $text);
		$service->searchSmart('', 1, 100, $text);

		$this->assertEquals([
			'visibility' => ['eq' => 'timeline'],
			'originalPath' => ['like' => '0'],
			'originalFileName' => ['like' => '0'],
			'description' => ['like' => '0'],
			'ocr' => ['matches' => '0'],
			'model' => ['eq' => '0'],
		], $requests[0][1]['filter']);
		$flat = ['originalPath' => '0', 'originalFileName' => '0', 'description' => '0', 'ocr' => '0', 'model' => '0'];
		$this->assertEquals($flat, array_intersect_key($requests[1][1], $flat));
	}

	/** @return array<string, array{0: array<string, string>, 1: array<string, mixed>}> */
	public static function singleTextFilterProvider(): array {
		return [
			'file name' => [['fileName' => 'IMG'], ['originalFileName' => ['like' => 'IMG']]],
			'description' => [['description' => 'party'], ['description' => ['like' => 'party']]],
		];
	}

	/**
	 * @dataProvider singleTextFilterProvider
	 * @param array<string, string> $filters
	 * @param array<string, mixed> $expected
	 */
	public function testSmartSearchWithAFileNameOrDescriptionIsPagedOnImmich4(array $filters, array $expected): void {
		$requests = [];
		$service = $this->serviceWithClient($this->capturingPostClient([
			'{"assets":{"items":[],"nextCursor":"abc"}}',
			'{"assets":{"items":[],"nextCursor":null}}',
		], $requests, '{"major":4,"minor":0,"patch":1}'));

		$first = $service->searchSmart('cake', 1, 100, $filters);
		$service->searchSmart('cake', $first['nextPage'], 100, $filters);

		$this->assertArrayNotHasKey('limited', $first);
		$body = ['query' => 'cake', 'size' => 100, 'filter' => ['visibility' => ['eq' => 'timeline']] + $expected];
		$this->assertEquals($body, $requests[0][1]);
		$this->assertEquals($body + ['cursor' => 'abc'], $requests[1][1]);
	}

	/** @dataProvider serverVersionsWithoutSearchFilterProvider */
	public function testARankedSearchWithAFileNameOrDescriptionIsRefusedOnOlderServers(?string $version): void {
		foreach ([['cake', ['fileName' => 'IMG']], ['cake', ['description' => 'party', 'folder' => 'Family']], ['', ['similarAssetId' => 'x1', 'fileName' => 'IMG']]] as [$query, $filters]) {
			$requests = [];
			$service = $this->serviceWithClient($this->capturingPostClient([], $requests, $version));
			try {
				$service->searchSmart($query, 1, 100, $filters);
				$this->fail('Expected a SearchNotSupportedException');
			} catch (SearchNotSupportedException $e) {
				// never sent without the filter, which would show wrong photos
				$this->assertSame([], $requests);
			}
		}
	}

	/** @dataProvider serverVersionsWithoutSearchFilterProvider */
	public function testTextInThePhotoCombinesWithATextOnOlderServersToo(?string $version): void {
		$requests = [];
		$service = $this->serviceWithClient($this->capturingPostClient(['{"assets":{"items":[],"nextPage":"2"}}'], $requests, $version));

		$result = $service->searchSmart('cake', 1, 100, ['ocr' => 'Happy 50']);

		$this->assertSame('2', $result['nextPage']);
		$this->assertEquals(['query' => 'cake', 'page' => 1, 'size' => 100, 'visibility' => 'timeline', 'ocr' => 'Happy 50'], $requests[0][1]);
	}

	/** @dataProvider serverVersionsWithoutSearchFilterProvider */
	public function testSmartSearchWithAFolderOnOlderServersMatchesTheFolderHere(?string $version): void {
		$requests = [];
		$items = '{"assets":{"items":['
			. '{"id":"a","originalPath":"/photos/Holidays 2018/IMG_1.jpg"},'
			. '{"id":"b","originalPath":"/photos/Work/IMG_2.jpg"},'
			. '{"id":"c","originalPath":"/photos/old holidays/IMG_3.jpg"}'
			. '],"nextPage":"2"}}';
		$service = $this->serviceWithClient($this->capturingPostClient([$items], $requests, $version));

		$result = $service->searchSmart('beach', 1, 100, ['personIds' => ['p1'], 'folder' => 'holidays', 'type' => 'VIDEO']);

		$this->assertSame(['a', 'c'], array_column($result['items'], 'id'));
		$this->assertNull($result['nextPage']);
		$this->assertEquals([
			'query' => 'beach',
			'page' => 1,
			'size' => ImmichService::SMART_SEARCH_FILTERED_SIZE,
			'visibility' => 'timeline',
			'personIds' => ['p1'],
			'type' => 'VIDEO',
		], $requests[0][1]);
	}

	/** @return array<string, array{0: ?string, 1: string}> */
	public static function memoryDateFormatProvider(): array {
		return [
			'2.7' => ['{"major":2,"minor":7,"patch":5}', '2026-12-17'],
			'3.0.2 wants a time' => ['{"major":3,"minor":0,"patch":2}', '2026-12-17T00%3A00%3A00.000Z'],
			'3.0.3 refuses a time' => ['{"major":3,"minor":0,"patch":3}', '2026-12-17'],
			'3.4' => ['{"major":3,"minor":4,"patch":0}', '2026-12-17'],
			'version unknown' => [null, '2026-12-17'],
		];
	}

	/** @dataProvider memoryDateFormatProvider */
	public function testMemoriesSendTheDateAsTheServerVersionWantsIt(?string $version, string $expected): void {
		$url = 'https://photos.example.com/api/memories?for=' . $expected;
		$answers = [$url => '[{"id":"m1"}]'];
		if ($version !== null) {
			$answers['https://photos.example.com/api/server/version'] = $version;
		}
		$requests = [];
		$service = $this->serviceWithClient($this->facetClient([], $requests, $answers));

		$this->assertSame([['id' => 'm1']], $service->getMemories('2026-12-17'));
	}

	public function testMemoriesReportAMissingPermissionInsteadOfNoMemories(): void {
		$response = $this->createMock(\OCP\Http\Client\IResponse::class);
		$response->method('getStatusCode')->willReturn(403);
		$response->method('getBody')->willReturn('{}');
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->method('get')->willReturn($response);

		$this->expectException(ImmichHttpException::class);
		$this->serviceWithClient($client)->getMemories('2026-12-17');
	}

	/** A client that answers GET requests by URL and captures the POST bodies, answering them in order. */
	private function facetClient(array $postResponses, array &$requests, array $getResponses = []): \OCP\Http\Client\IClient {
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->method('get')->willReturnCallback(function (string $url) use ($getResponses): \OCP\Http\Client\IResponse {
			if (isset($getResponses[$url])) {
				return $this->okResponse($getResponses[$url]);
			}
			$response = $this->createMock(\OCP\Http\Client\IResponse::class);
			$response->method('getStatusCode')->willReturn(404);
			$response->method('getBody')->willReturn('{}');
			return $response;
		});
		$client->method('post')->willReturnCallback(
			function (string $url, array $options) use (&$requests, &$postResponses): \OCP\Http\Client\IResponse {
				$requests[] = [$url, json_decode($options['body'], true)];
				return $this->okResponse(array_shift($postResponses) ?? '{}');
			}
		);
		return $client;
	}

	private const PATHS_URL = 'https://photos.example.com/api/view/folder/unique-paths';
	private const BASE = '/data/library/me';

	public function testFacetsCountPeopleCamerasFoldersAndTypesInOneScan(): void {
		$requests = [];
		$asset = fn(string $id, string $folder, string $model, array $people, string $type = 'IMAGE'): string => json_encode([
			'id' => $id, 'type' => $type, 'originalPath' => self::BASE . '/' . $folder . '/' . $id . '.jpg',
			'exifInfo' => ['make' => 'Google', 'model' => $model], 'people' => $people,
		]);
		$ruut = ['id' => 'r', 'name' => 'Ruut'];
		$service = $this->serviceWithClient($this->facetClient([
			'{"assets":{"items":[' . $asset('1', '2025/Summer', 'Pixel 9a', [$ruut, ['id' => 'u', 'name' => '']]) . ','
				. $asset('2', '2025/Summer', 'Pixel 9a', [$ruut, ['id' => 'h', 'name' => 'Hidden', 'isHidden' => true]]) . '],"nextPage":"2"}}',
			'{"assets":{"items":[' . $asset('3', 'DCIM', 'Pixel 7', [['id' => 'u', 'name' => ''], ['id' => 'u', 'name' => '']], 'VIDEO') . ',{"id":"4"}],"nextPage":null}}',
		], $requests));

		$result = $service->getSearchFacets(['takenAfter' => '2024-12-31T22:00:00.000Z', 'personIds' => [], 'similarAssetId' => 'x'], ['people', 'cameras', 'folders', 'types']);

		$this->assertCount(2, $requests, 'one scan shared by all lists');
		$this->assertEquals([
			'page' => 1,
			'size' => ImmichService::MATCHES_PAGE_SIZE,
			'visibility' => 'timeline',
			'order' => 'desc',
			'withPeople' => true,
			'withExif' => true,
			'takenAfter' => '2024-12-31T22:00:00.000Z',
		], $requests[0][1]);
		$this->assertSame([['id' => 'r', 'name' => 'Ruut', 'count' => 2], ['id' => 'u', 'name' => '', 'count' => 2]], $result['people']['items']);
		$this->assertSame([['make' => 'Google', 'model' => 'Pixel 9a', 'count' => 2], ['make' => 'Google', 'model' => 'Pixel 7', 'count' => 1]], $result['cameras']['items']);
		$this->assertSame([['path' => self::BASE . '/2025/Summer', 'count' => 2], ['path' => self::BASE . '/DCIM', 'count' => 1]], $result['folders']['items']);
		$this->assertSame([['type' => 'IMAGE', 'count' => 2], ['type' => 'VIDEO', 'count' => 1]], $result['types']['items']);
		$this->assertTrue($result['people']['complete']);
		$this->assertSame(4, $result['people']['photos']);
	}

	public function testAListIsCountedWithoutItsOwnFilter(): void {
		$requests = [];
		$service = $this->serviceWithClient($this->facetClient([
			'{"assets":{"items":[],"nextPage":null}}',
			'{"assets":{"items":[],"nextPage":null}}',
		], $requests));

		$result = $service->getSearchFacets(['make' => 'Google', 'model' => 'Pixel 9a', 'type' => 'VIDEO'], ['people', 'cameras', 'types']);

		// people: all filters; cameras: without the camera; types: without the type
		$this->assertCount(3, $requests);
		$this->assertSame(['Google', 'Pixel 9a', 'VIDEO'], [$requests[0][1]['make'], $requests[0][1]['model'], $requests[0][1]['type']]);
		$this->assertArrayNotHasKey('make', $requests[1][1]);
		$this->assertSame('VIDEO', $requests[1][1]['type']);
		$this->assertArrayNotHasKey('type', $requests[2][1]);
		$this->assertSame('Pixel 9a', $requests[2][1]['model']);
		$this->assertNotNull($result['cameras']);
	}

	public function testAListWithoutOtherFiltersIsNotCounted(): void {
		$requests = [];
		$service = $this->serviceWithClient($this->facetClient([], $requests));

		$result = $service->getSearchFacets(['make' => 'Google', 'model' => 'Pixel 9a', 'personIds' => []], ['cameras']);

		$this->assertSame(['cameras' => null], $result);
		$this->assertSame([], $requests);
	}

	public function testScanStopsAfterTheLastAllowedPage(): void {
		$requests = [];
		$page = '{"assets":{"items":[{"id":"1","people":[{"id":"r","name":"Ruut"}]}],"nextPage":"next"}}';
		$service = $this->serviceWithClient($this->facetClient(array_fill(0, ImmichService::MATCHES_MAX_PAGES + 1, $page), $requests));

		$result = $service->getSearchFacets(['albumId' => 'a1'], ['people']);

		$this->assertCount(ImmichService::MATCHES_MAX_PAGES, $requests);
		$this->assertFalse($result['people']['complete']);
		$this->assertSame(ImmichService::MATCHES_MAX_PAGES, $result['people']['photos']);
	}

	public function testScanIsIncompleteWhenARequestIsRefused(): void {
		$requests = [];
		$service = $this->serviceWithClient($this->facetClient([
			'{"assets":{"items":[{"id":"1","people":[{"id":"r","name":"Ruut"}]}],"nextPage":"2"}}',
			'[]',
		], $requests));

		$result = $service->getSearchFacets(['albumId' => 'a1'], ['people']);

		$this->assertFalse($result['people']['complete']);
		$this->assertSame([['id' => 'r', 'name' => 'Ruut', 'count' => 1]], $result['people']['items']);
	}

	public function testAlbumsAreCountedOneByOneWithoutTheAlbumFilter(): void {
		$requests = [];
		$albums = '[{"id":"a1","albumName":"Summer"},{"id":"a2","albumName":"Winter"}]';
		$service = $this->serviceWithClient($this->facetClient(['{"total":0}', '{"total":7}'], $requests, [
			'https://photos.example.com/api/server/version' => '{"major":3,"minor":4,"patch":2}',
			'https://photos.example.com/api/albums?shared=false&isOwned=true' => $albums,
			'https://photos.example.com/api/albums?shared=true&isShared=true' => '[]',
		]));

		$result = $service->getSearchFacets(['albumId' => 'a1', 'make' => 'Google'], ['albums']);

		$this->assertSame(['albums' => ['items' => [['id' => 'a2', 'count' => 7]], 'complete' => true]], $result);
		$this->assertSame('https://photos.example.com/api/search/statistics', $requests[0][0]);
		$this->assertEquals(['filter' => [
			'visibility' => ['eq' => 'timeline'],
			'albumIds' => ['any' => ['a1']],
			'make' => ['eq' => 'Google'],
		]], $requests[0][1]);
		$this->assertSame(['any' => ['a2']], $requests[1][1]['filter']['albumIds']);
	}

	public function testTagsAreCountedOneByOneWithoutTheTagFilter(): void {
		$requests = [];
		$t1 = 'a1b2c3d4-e5f6-7890-abcd-000000000001';
		$t2 = 'a1b2c3d4-e5f6-7890-abcd-000000000002';
		$service = $this->serviceWithClient($this->facetClient(['{"total":3}', '{"total":0}'], $requests, [
			'https://photos.example.com/api/server/version' => '{"major":3,"minor":4,"patch":2}',
			'https://photos.example.com/api/tags' => json_encode([
				['id' => $t1, 'name' => 'Ruut', 'value' => 'People/Ruut'],
				['id' => $t2, 'name' => 'Cheese', 'value' => 'Cheese'],
				['id' => 'not-a-uuid', 'value' => 'Broken'],
			]),
		]));

		$result = $service->getSearchFacets(['tagId' => $t2, 'albumId' => 'a1'], ['tags']);

		$this->assertSame(['tags' => ['items' => [['id' => $t1, 'count' => 3]], 'complete' => true]], $result);
		$this->assertCount(2, $requests);
		$this->assertEquals(['filter' => [
			'visibility' => ['eq' => 'timeline'],
			'albumIds' => ['any' => ['a1']],
			'tagIds' => ['any' => [$t1]],
		]], $requests[0][1]);
	}

	public function testPlacesAreCountedPerCountryRegionAndTown(): void {
		$requests = [];
		$exif = fn(string $id, array $place): string => json_encode(['id' => $id, 'exifInfo' => $place]);
		$service = $this->serviceWithClient($this->facetClient([
			'{"assets":{"items":[' . implode(',', [
				$exif('1', ['country' => 'Finland', 'state' => 'Uusimaa', 'city' => 'Helsinki']),
				$exif('2', ['country' => 'Finland', 'state' => 'Uusimaa', 'city' => 'Espoo']),
				$exif('3', ['country' => 'Finland', 'state' => null, 'city' => 'Salo']),
				$exif('4', ['country' => null]),
			]) . '],"nextPage":null}}',
		], $requests));

		$result = $service->getSearchFacets(['country' => 'Estonia', 'make' => 'Google'], ['places']);

		$this->assertEquals(['make' => 'Google'], array_diff_key($requests[0][1], array_flip(['page', 'size', 'visibility', 'order', 'withPeople', 'withExif'])));
		$this->assertSame([
			['country' => 'Finland', 'state' => '', 'city' => '', 'count' => 3],
			['country' => 'Finland', 'state' => 'Uusimaa', 'city' => '', 'count' => 2],
			['country' => 'Finland', 'state' => 'Uusimaa', 'city' => 'Helsinki', 'count' => 1],
			['country' => 'Finland', 'state' => 'Uusimaa', 'city' => 'Espoo', 'count' => 1],
			['country' => 'Finland', 'state' => '', 'city' => 'Salo', 'count' => 1],
		], $result['places']['items']);
		$this->assertTrue($result['places']['complete']);
	}

	public function testPlaceListHasCountriesRegionsAndTowns(): void {
		$requests = [];
		$api = 'https://photos.example.com/api/search/suggestions?';
		$service = $this->serviceWithClient($this->facetClient([], $requests, [
			$api . 'type=country' => '["Finland"]',
			$api . 'type=state&country=Finland' => '["Uusimaa"]',
			$api . 'type=city&country=Finland&state=Uusimaa' => '["Helsinki"]',
			$api . 'type=city&country=Finland' => '["Helsinki","Salo"]',
		]));

		$this->assertSame([
			['country' => 'Finland', 'state' => '', 'city' => ''],
			['country' => 'Finland', 'state' => 'Uusimaa', 'city' => ''],
			['country' => 'Finland', 'state' => 'Uusimaa', 'city' => 'Helsinki'],
			['country' => 'Finland', 'state' => '', 'city' => 'Salo'],
		], $service->getPlaces());
	}

	public function testTagListHasIdAndFullName(): void {
		$requests = [];
		$service = $this->serviceWithClient($this->facetClient([], $requests, [
			'https://photos.example.com/api/tags' => '[{"id":"a1b2c3d4-e5f6-7890-abcd-000000000001","name":"Ruut","value":"People/Ruut","parentId":"x"}]',
		]));

		$this->assertSame([['id' => 'a1b2c3d4-e5f6-7890-abcd-000000000001', 'value' => 'People/Ruut']], $service->getTags());
	}

	public function testAlbumsAreNotCountedOnOlderServers(): void {
		$requests = [];
		$service = $this->serviceWithClient($this->facetClient([], $requests));

		$this->assertSame(['albums' => null], $service->getSearchFacets(['make' => 'Google'], ['albums']));
		$this->assertSame([], $requests);
	}

	public function testTimelineFoldersCoverSharedPhotos(): void {
		$requests = [];
		$shared = '/mnt/photos/all_pics';
		$service = $this->serviceWithClient($this->facetClient([
			'{"assets":{"items":[{"originalPath":"' . $shared . '/2025/a.jpg"},{"originalPath":"' . $shared . '/2025/b.jpg"}],"nextPage":"2"}}',
			'{"assets":{"items":[{"originalPath":"' . $shared . '/vuosi 2026/c.jpg"}],"nextPage":null}}',
		], $requests));

		$this->assertSame(['folders' => [$shared . '/2025', $shared . '/vuosi 2026'], 'nextPage' => null, 'pages' => 2], $service->collectTimelineFolders());
		$this->assertCount(2, $requests);
		$this->assertEquals(['page' => 1, 'size' => ImmichService::MATCHES_PAGE_SIZE, 'visibility' => 'timeline'], $requests[0][1]);
	}

	public function testTimelineFoldersAreNullWhenRefused(): void {
		$requests = [];
		$service = $this->serviceWithClient($this->facetClient(['[]'], $requests));

		$this->assertNull($service->collectTimelineFolders());
	}

	public function testTimelineFoldersGoOnFromAPageWithTheFoldersSoFar(): void {
		$requests = [];
		$service = $this->serviceWithClient($this->facetClient([
			'{"assets":{"items":[{"originalPath":"/mnt/photos/b/c.jpg"}],"nextPage":null}}',
		], $requests));

		$this->assertSame(['folders' => ['/mnt/photos/a', '/mnt/photos/b'], 'nextPage' => null, 'pages' => 21], $service->collectTimelineFolders('21', ['/mnt/photos/a'], 20));
		$this->assertSame(21, $requests[0][1]['page']);
	}

	public function testTimelineFoldersArePagedByCursorOnImmich4(): void {
		$requests = [];
		$service = $this->serviceWithClient($this->facetClient([
			'{"assets":{"items":[{"originalPath":"/mnt/photos/a/1.jpg"}],"nextPage":null,"nextCursor":"eyJpZCI6MX0"}}',
			'{"assets":{"items":[{"originalPath":"/mnt/photos/b/2.jpg"}],"nextPage":null,"nextCursor":null}}',
		], $requests, ['https://photos.example.com/api/server/version' => '{"major":4,"minor":0,"patch":0}']));

		$this->assertSame(['folders' => ['/mnt/photos/a', '/mnt/photos/b'], 'nextPage' => null, 'pages' => 2], $service->collectTimelineFolders());
		$this->assertEquals(['size' => ImmichService::MATCHES_PAGE_SIZE, 'filter' => ['visibility' => ['eq' => 'timeline']]], $requests[0][1]);
		$this->assertEquals([
			'size' => ImmichService::MATCHES_PAGE_SIZE,
			'filter' => ['visibility' => ['eq' => 'timeline']],
			'cursor' => 'eyJpZCI6MX0',
		], $requests[1][1]);
	}

	public function testTimelineFoldersGoOnFromACursorAndCountAllPages(): void {
		$requests = [];
		$service = $this->serviceWithClient($this->facetClient([
			'{"assets":{"items":[{"originalPath":"/mnt/photos/b/c.jpg"}],"nextPage":null,"nextCursor":"next"}}',
		], $requests));

		// 299 pages are done: one more reaches the limit of 300, so collecting stops there
		$result = $service->collectTimelineFolders('c:abc', ['/mnt/photos/a'], 299);

		$this->assertSame(['folders' => ['/mnt/photos/a', '/mnt/photos/b'], 'nextPage' => null, 'pages' => 300], $result);
		$this->assertCount(1, $requests);
		$this->assertSame('abc', $requests[0][1]['cursor']);
		$this->assertArrayNotHasKey('page', $requests[0][1]);
	}

	public function testFolderSuggestionsKeepTheTimelineFoldersWhenImmichHasNoFolderView(): void {
		$requests = [];
		$service = $this->serviceWithClient($this->facetClient([], $requests)); // unique-paths answers 404

		$this->assertSame(
			['base' => '/mnt/photos/a', 'folders' => ['/mnt/photos/a']],
			$service->getFolderSuggestions(['/mnt/photos/a'])
		);
	}

	public function testTagsAreNotCountedWhenTheTagListFails(): void {
		$requests = [];
		$service = $this->serviceWithClient($this->facetClient([], $requests, [
			'https://photos.example.com/api/server/version' => '{"major":3,"minor":4,"patch":2}',
		])); // /tags answers 404

		$this->assertSame(['tags' => null], $service->getSearchFacets(['make' => 'Google'], ['tags']));
	}

	public function testFolderSuggestionsAddTheOwnFoldersAndTheBase(): void {
		$requests = [];
		$service = $this->serviceWithClient($this->facetClient([], $requests, [
			self::PATHS_URL => json_encode(['/mnt/photos/me/Camera/', '/mnt/photos/all_pics/2025/']),
		]));

		$this->assertSame([
			'base' => '/mnt/photos',
			'folders' => ['/mnt/photos/all_pics/2025', '/mnt/photos/all_pics/vuosi 2026', '/mnt/photos/me/Camera'],
		], $service->getFolderSuggestions(['/mnt/photos/all_pics/vuosi 2026', '/mnt/photos/all_pics/2025']));
	}

	public function testCommonBasePath(): void {
		$this->assertSame('/a/b', ImmichService::commonBasePath(['/a/b/c', '/a/b/d/e', '/a/b']));
		$this->assertSame('/', ImmichService::commonBasePath(['/a/b', '/c']));
		$this->assertSame('/', ImmichService::commonBasePath([]));
	}

	public function testServerVersionIsAskedOnceAndCached(): void {
		$stored = [];
		$cache = $this->createMock(\OCP\ICache::class);
		$cache->method('get')->willReturnCallback(function (string $key) use (&$stored) {
			return $stored[$key] ?? null;
		});
		$cache->method('set')->willReturnCallback(function (string $key, $value) use (&$stored): bool {
			$stored[$key] = $value;
			return true;
		});
		$requests = [];
		$getUrls = [];
		$client = $this->capturingPostClient(['{"assets":{"items":[]}}', '{"assets":{"items":[]}}'], $requests, '{"major":3,"minor":4,"patch":0}', $getUrls);
		$service = $this->serviceWithClient($client, [], $cache);

		$service->searchSmart('beach', 1, 100, ['folder' => 'Holidays']);
		$service->searchSmart('forest', 1, 100, ['folder' => 'Holidays']);

		$this->assertSame(['https://photos.example.com/api/server/version'], $getUrls);
		$this->assertArrayHasKey('filter', $requests[1][1]);
	}

	public function testAnUnknownServerVersionIsCachedForAWhile(): void {
		$stored = [];
		$ttls = [];
		$cache = $this->createMock(\OCP\ICache::class);
		$cache->method('get')->willReturnCallback(function (string $key) use (&$stored) {
			return $stored[$key] ?? null;
		});
		$cache->method('set')->willReturnCallback(function (string $key, $value, int $ttl = 0) use (&$stored, &$ttls): bool {
			$stored[$key] = $value;
			$ttls[] = $ttl;
			return true;
		});
		$requests = [];
		$getUrls = [];
		// The version request fails (404).
		$client = $this->capturingPostClient(['{"assets":{"items":[]}}', '{"assets":{"items":[]}}'], $requests, null, $getUrls);
		$service = $this->serviceWithClient($client, [], $cache);

		$service->searchSmart('beach', 1, 100, ['folder' => 'Holidays']);
		$service->searchSmart('forest', 1, 100, ['folder' => 'Holidays']);

		$this->assertSame(['https://photos.example.com/api/server/version'], $getUrls);
		$this->assertArrayNotHasKey('filter', $requests[1][1]);
		$this->assertSame([300], $ttls);
	}

	public function testFindSimilarRanksByThePhotoInsteadOfText(): void {
		$requests = [];
		$service = $this->serviceWithClient($this->capturingPostClient(['{"assets":{"items":[]}}'], $requests));

		$service->searchSmart('', 1, 100, ['similarAssetId' => 'asset-1', 'personIds' => []]);

		$this->assertSame('https://photos.example.com/api/search/smart', $requests[0][0]);
		$this->assertSame('asset-1', $requests[0][1]['queryAssetId']);
		$this->assertArrayNotHasKey('query', $requests[0][1]);
		$this->assertArrayNotHasKey('personIds', $requests[0][1]);
	}

	public function testGetCamerasListsMakeAndModelPairsSorted(): void {
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->method('get')->willReturnCallback(fn(string $url): \OCP\Http\Client\IResponse => $this->okResponse(match ($url) {
			'https://photos.example.com/api/search/suggestions?type=camera-make' => '["samsung","Canon",null]',
			'https://photos.example.com/api/search/suggestions?type=camera-model&make=Canon' => '["EOS 5D"]',
			'https://photos.example.com/api/search/suggestions?type=camera-model&make=samsung' => '["SM-G990B","SM-A546B"]',
		}));

		$this->assertSame([
			['make' => 'Canon', 'model' => 'EOS 5D'],
			['make' => 'samsung', 'model' => 'SM-A546B'],
			['make' => 'samsung', 'model' => 'SM-G990B'],
		], $this->serviceWithClient($client)->getCameras());
	}

	public function testGetCamerasSkipsAMakeThatFailsAndCachesTheGapBriefly(): void {
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->method('get')->willReturnCallback(function (string $url): \OCP\Http\Client\IResponse {
			if ($url === 'https://photos.example.com/api/search/suggestions?type=camera-model&make=samsung') {
				$response = $this->createMock(\OCP\Http\Client\IResponse::class);
				$response->method('getStatusCode')->willReturn(500);
				$response->method('getBody')->willReturn('{}');
				return $response;
			}
			return $this->okResponse(match ($url) {
				'https://photos.example.com/api/search/suggestions?type=camera-make' => '["samsung","Canon"]',
				'https://photos.example.com/api/search/suggestions?type=camera-model&make=Canon' => '["EOS 5D"]',
			});
		});
		$cache = $this->createMock(\OCP\ICache::class);
		$cache->method('get')->willReturn(null);
		// Not the full hour: the missing make is asked for again in a few minutes.
		$cache->expects($this->once())->method('set')->with($this->anything(), [['make' => 'Canon', 'model' => 'EOS 5D']], 300);

		$this->assertSame([['make' => 'Canon', 'model' => 'EOS 5D']], $this->serviceWithClient($client, [], $cache)->getCameras());
	}

	public function testGetCamerasAsksForAtMost100Makes(): void {
		$makes = array_map(fn(int $i): string => 'Make' . $i, range(1, 105));
		$modelUrls = [];
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->method('get')->willReturnCallback(function (string $url, array $options) use ($makes, &$modelUrls): \OCP\Http\Client\IResponse {
			if ($url === 'https://photos.example.com/api/search/suggestions?type=camera-make') {
				return $this->okResponse(json_encode($makes));
			}
			$modelUrls[] = $url;
			$this->assertSame(10, $options['timeout']);
			return $this->okResponse('["X"]');
		});
		$cache = $this->createMock(\OCP\ICache::class);
		$cache->method('get')->willReturn(null);
		$cache->expects($this->once())->method('set')->with($this->anything(), $this->anything(), 300);

		$this->assertCount(100, $this->serviceWithClient($client, [], $cache)->getCameras());
		$this->assertCount(100, $modelUrls);
	}

	public function testGetCamerasComesFromTheCache(): void {
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->never())->method('get');
		$cache = $this->createMock(\OCP\ICache::class);
		$cache->method('get')->willReturn([['make' => 'Canon', 'model' => 'EOS 5D']]);

		$this->assertSame([['make' => 'Canon', 'model' => 'EOS 5D']], $this->serviceWithClient($client, [], $cache)->getCameras());
	}

	/**
	 * A client answering GET requests from $answers (URL => body, or an exception
	 * to throw); other URLs get a 404. The URLs asked are added to $urls.
	 *
	 * @param array<string, string|\Exception> $answers
	 */
	private function signInClient(array $answers, array &$urls): \OCP\Http\Client\IClient {
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->method('get')->willReturnCallback(function (string $url) use ($answers, &$urls): \OCP\Http\Client\IResponse {
			$urls[] = $url;
			$answer = $answers[$url] ?? null;
			if ($answer instanceof \Exception) {
				throw $answer;
			}
			if (is_string($answer)) {
				return $this->okResponse($answer);
			}
			$response = $this->createMock(\OCP\Http\Client\IResponse::class);
			$response->method('getStatusCode')->willReturn(404);
			$response->method('getBody')->willReturn('{"message":"Not Found"}');
			return $response;
		});
		return $client;
	}

	private const VERSION_URL = 'https://photos.example.com/api/server/version';
	private const PUBLIC_CONFIG_URL = 'https://photos.example.com/api/public/config';
	private const FEATURES_URL = 'https://photos.example.com/api/server/features';
	private const SERVER_CONFIG_URL = 'https://photos.example.com/api/server/config';

	public function testSignInOptionsComeFromThePublicConfigOnImmich32AndLater(): void {
		$urls = [];
		$service = $this->serviceWithClient($this->signInClient([
			self::VERSION_URL => '{"major":4,"minor":0,"patch":0}',
			self::PUBLIC_CONFIG_URL => '{"oauth":{"enabled":true,"autoLaunch":false,"buttonText":"  Login with Authentik  "},'
				. '"passwordLogin":{"enabled":false},"server":{"loginPageMessage":""}}',
		], $urls));

		$this->assertSame(
			['passwordLogin' => false, 'oauth' => true, 'oauthButtonText' => 'Login with Authentik'],
			$service->getSignInOptions()
		);
		// one request instead of the two deprecated ones
		$this->assertSame([self::VERSION_URL, self::PUBLIC_CONFIG_URL], $urls);
	}

	public function testSignInOptionsLeaveOutTheButtonTextWithoutOAuth(): void {
		$urls = [];
		$service = $this->serviceWithClient($this->signInClient([
			self::VERSION_URL => '{"major":3,"minor":2,"patch":0}',
			self::PUBLIC_CONFIG_URL => '{"oauth":{"enabled":false,"autoLaunch":false,"buttonText":"Login with OAuth"},"passwordLogin":{"enabled":true}}',
		], $urls));

		$this->assertSame(['passwordLogin' => true, 'oauth' => false, 'oauthButtonText' => ''], $service->getSignInOptions());
	}

	/** @return array<string, array{0: ?string}> */
	public static function serversWithoutPublicConfigProvider(): array {
		return [
			'3.1' => ['{"major":3,"minor":1,"patch":5}'],
			'2.7' => ['{"major":2,"minor":7,"patch":0}'],
			'version unknown' => [null],
		];
	}

	/** @dataProvider serversWithoutPublicConfigProvider */
	public function testSignInOptionsComeFromFeaturesAndConfigBeforeImmich32(?string $version): void {
		$urls = [];
		$answers = [
			self::FEATURES_URL => '{"oauth":true,"passwordLogin":true}',
			self::SERVER_CONFIG_URL => '{"oauthButtonText":"  Login with Authentik  "}',
		];
		if ($version !== null) {
			$answers[self::VERSION_URL] = $version;
		}
		$service = $this->serviceWithClient($this->signInClient($answers, $urls));

		$this->assertSame(
			['passwordLogin' => true, 'oauth' => true, 'oauthButtonText' => 'Login with Authentik'],
			$service->getSignInOptions()
		);
		$this->assertNotContains(self::PUBLIC_CONFIG_URL, $urls);
	}

	/** @return array<string, array{0: string|\Exception}> */
	public static function unusablePublicConfigProvider(): array {
		return [
			'request fails' => [new \Exception('Connection reset')],
			'another shape' => ['{"oauth":true,"passwordLogin":true}'],
		];
	}

	/** @dataProvider unusablePublicConfigProvider */
	public function testSignInOptionsFallBackWhenThePublicConfigIsUnusable(string|\Exception $publicConfig): void {
		$urls = [];
		$service = $this->serviceWithClient($this->signInClient([
			self::VERSION_URL => '{"major":4,"minor":0,"patch":0}',
			self::PUBLIC_CONFIG_URL => $publicConfig,
			self::FEATURES_URL => '{"oauth":false,"passwordLogin":true}',
		], $urls));

		$this->assertSame(['passwordLogin' => true, 'oauth' => false, 'oauthButtonText' => ''], $service->getSignInOptions());
		// without OAuth its button text is not asked for
		$this->assertNotContains(self::SERVER_CONFIG_URL, $urls);
	}

	public function testSignInOptionsKeepOAuthWhenTheOldConfigCannotBeRead(): void {
		$urls = [];
		$service = $this->serviceWithClient($this->signInClient([
			self::FEATURES_URL => '{"oauth":true,"passwordLogin":false}',
			self::SERVER_CONFIG_URL => new \Exception('Connection refused'),
		], $urls));

		$this->assertSame(['passwordLogin' => false, 'oauth' => true, 'oauthButtonText' => ''], $service->getSignInOptions());
	}

	public function testSignInOptionsWithoutAButtonTextInTheOldConfig(): void {
		$urls = [];
		$service = $this->serviceWithClient($this->signInClient([
			self::FEATURES_URL => '{"oauth":true,"passwordLogin":true}',
			self::SERVER_CONFIG_URL => '{"loginPageMessage":""}',
		], $urls));

		$this->assertSame('', $service->getSignInOptions()['oauthButtonText']);
	}

	public function testUniqueFolderPathsCacheKeyContainsTheServer(): void {
		$keys = [];
		$cache = $this->createMock(\OCP\ICache::class);
		$cache->method('get')->willReturnCallback(
			function (string $key) use (&$keys) {
				$keys[] = $key;
				return null;
			}
		);
		$cache->method('set')->willReturnCallback(function (string $key, $value) use (&$keys): bool {
			$keys[] = $key;
			return true;
		});
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->method('get')->willReturn($this->okResponse('["/DCIM"]'));
		$service = $this->serviceWithClient($client, [], $cache);

		$this->assertSame(['/DCIM'], $service->getUniqueFolderPaths());
		$this->assertSame('unique_paths_testuser_' . md5('https://photos.example.com'), $keys[0]);
	}

	public function testClearApiKeyDeletesStoredApiKey(): void {
		$this->config->expects($this->once())
			->method('deleteUserValue')
			->with('testuser', Application::APP_ID, 'api_key');

		$this->service->clearApiKey();
	}

	// ---- Sharing: public base URL, shared links, album users, users ----

	public function testGetPublicBaseUrlUsesExternalDomainFromPublicConfigOnV32(): void {
		$urls = [];
		$service = $this->serviceWithClient($this->signInClient([
			self::VERSION_URL => '{"major":3,"minor":2,"patch":0}',
			self::PUBLIC_CONFIG_URL => '{"externalDomain":"https://share.example.org/"}',
		], $urls));

		$this->assertSame('https://share.example.org', $service->getPublicBaseUrl());
		$this->assertContains(self::PUBLIC_CONFIG_URL, $urls);
		$this->assertNotContains(self::SERVER_CONFIG_URL, $urls);
	}

	public function testGetPublicBaseUrlFallsBackToServerConfigOnV2(): void {
		$urls = [];
		$service = $this->serviceWithClient($this->signInClient([
			self::VERSION_URL => '{"major":2,"minor":5,"patch":0}',
			self::SERVER_CONFIG_URL => '{"externalDomain":"https://external.example.org/"}',
		], $urls));

		$this->assertSame('https://external.example.org', $service->getPublicBaseUrl());
		$this->assertContains(self::SERVER_CONFIG_URL, $urls);
		$this->assertNotContains(self::PUBLIC_CONFIG_URL, $urls);
	}

	public function testGetPublicBaseUrlFallsBackToServerUrlWhenExternalDomainEmptyOrInvalid(): void {
		$urls = [];
		$service = $this->serviceWithClient($this->signInClient([
			self::VERSION_URL => '{"major":2,"minor":5,"patch":0}',
			self::SERVER_CONFIG_URL => '{"externalDomain":"javascript:alert(1)"}',
		], $urls));

		$this->assertSame('https://photos.example.com', $service->getPublicBaseUrl());
	}

	public function testGetPublicBaseUrlCachesExternalDomainPerServerUrl(): void {
		$keys = [];
		$cache = $this->createMock(\OCP\ICache::class);
		$cache->method('get')->willReturnCallback(function (string $key) use (&$keys) {
			$keys[] = $key;
			return null;
		});
		$cache->method('set')->willReturn(true);
		$urls = [];
		$service = $this->serviceWithClient($this->signInClient([
			self::VERSION_URL => '{"major":2,"minor":5,"patch":0}',
			self::SERVER_CONFIG_URL => '{"externalDomain":"https://public.example.org"}',
		], $urls), [], $cache);

		$this->assertSame('https://public.example.org', $service->getPublicBaseUrl());
		$this->assertContains('external_domain_' . md5('https://photos.example.com'), $keys);
	}

	public function testGetSharedLinksReturnsLinksAndSupportsAlbumFilter(): void {
		$capturedUrl = null;
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->once())
			->method('get')
			->willReturnCallback(function (string $url) use (&$capturedUrl) {
				$capturedUrl = $url;
				return $this->okResponse('[{"id":"a1b2c3d4-e5f6-7890-abcd-ef1234567890","key":"abc"}]');
			});
		$service = $this->serviceWithClient($client);

		$albumId = '11111111-2222-3333-4444-555555555555';
		$result = $service->getSharedLinks($albumId);
		$this->assertCount(1, $result);
		$this->assertSame('https://photos.example.com/api/shared-links?albumId=' . $albumId, $capturedUrl);
	}

	public function testGetSharedLinksThrows403WhenForbidden(): void {
		$response = $this->createMock(\OCP\Http\Client\IResponse::class);
		$response->method('getStatusCode')->willReturn(403);
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->method('get')->willReturn($response);
		$service = $this->serviceWithClient($client);

		$this->expectException(ImmichHttpException::class);
		$service->getSharedLinks();
	}

	public function testCreateSharedLinkFailsClosedAndStripsUnknownFields(): void {
		$capturedBody = null;
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->once())
			->method('post')
			->willReturnCallback(function (string $url, array $options) use (&$capturedBody) {
				$this->assertSame('https://photos.example.com/api/shared-links', $url);
				$capturedBody = json_decode($options['body'], true);
				return $this->okResponse('{"id":"a1b2c3d4-e5f6-7890-abcd-ef1234567890","key":"xyz"}');
			});
		$service = $this->serviceWithClient($client);

		$assetId = '11111111-2222-3333-4444-555555555555';
		$service->createSharedLink([
			'type' => 'INDIVIDUAL',
			'assetIds' => [$assetId],
			'description' => 'Holiday',
			'slug' => 'holiday-2026',
			'showMetadata' => false,
			'allowDownload' => true,
			'allowUpload' => false,
			'unexpectedField' => 'should-not-be-forwarded',
		]);

		$this->assertSame([
			'type' => 'INDIVIDUAL',
			'assetIds' => [$assetId],
			'description' => 'Holiday',
			'slug' => 'holiday-2026',
			'showMetadata' => false,
			'allowDownload' => true,
			'allowUpload' => false,
		], $capturedBody);
		$this->assertArrayNotHasKey('unexpectedField', $capturedBody);
	}

	public function testUpdateSharedLinkIncludesChangeExpiryTimeOnV2AndOmitsOnV3(): void {
		$linkId = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';

		// Immich v2
		$v2Body = null;
		$v2Client = $this->createMock(\OCP\Http\Client\IClient::class);
		$v2Client->method('get')->willReturn($this->okResponse('{"major":2,"minor":5,"patch":0}'));
		$v2Client->expects($this->once())->method('patch')->willReturnCallback(function (string $url, array $options) use (&$v2Body, $linkId) {
			$this->assertSame('https://photos.example.com/api/shared-links/' . $linkId, $url);
			$v2Body = json_decode($options['body'], true);
			return $this->okResponse('{"id":"' . $linkId . '"}');
		});
		$this->serviceWithClient($v2Client)->updateSharedLink($linkId, [
			'expiresAt' => '2027-01-01T00:00:00.000Z',
			'password' => null,
			'unknown' => 'dropped',
		]);
		$this->assertSame([
			'expiresAt' => '2027-01-01T00:00:00.000Z',
			'changeExpiryTime' => true,
			'password' => null,
		], $v2Body);

		// Immich v3
		$v3Body = null;
		$v3Client = $this->createMock(\OCP\Http\Client\IClient::class);
		$v3Client->method('get')->willReturn($this->okResponse('{"major":3,"minor":1,"patch":0}'));
		$v3Client->expects($this->once())->method('patch')->willReturnCallback(function (string $url, array $options) use (&$v3Body, $linkId) {
			$v3Body = json_decode($options['body'], true);
			return $this->okResponse('{"id":"' . $linkId . '"}');
		});
		$this->serviceWithClient($v3Client)->updateSharedLink($linkId, [
			'expiresAt' => null,
			'allowDownload' => false,
		]);
		$this->assertSame([
			'expiresAt' => null,
			'allowDownload' => false,
		], $v3Body);
		$this->assertArrayNotHasKey('password', $v3Body);
	}

	public function testDeleteSharedLinkCallsDeleteEndpoint(): void {
		$linkId = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->once())
			->method('delete')
			->with('https://photos.example.com/api/shared-links/' . $linkId, $this->anything())
			->willReturn($this->okResponse(''));

		$this->serviceWithClient($client)->deleteSharedLink($linkId);
	}

	public function testAlbumUsersManagementEndpointsAndFailClosedPayload(): void {
		$albumId = '11111111-2222-3333-4444-555555555555';
		$userId = '22222222-3333-4444-5555-666666666666';
		$putCalls = [];
		$deleteUrls = [];

		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->method('get')
			->with('https://photos.example.com/api/users', $this->anything())
			->willReturn($this->okResponse('[{"id":"' . $userId . '","name":"Alice"}]'));
		$client->method('put')->willReturnCallback(function (string $url, array $options) use (&$putCalls) {
			$putCalls[] = [$url, json_decode($options['body'], true)];
			return $this->okResponse('{}');
		});
		$client->method('delete')->willReturnCallback(function (string $url) use (&$deleteUrls) {
			$deleteUrls[] = $url;
			return $this->okResponse('');
		});

		$service = $this->serviceWithClient($client);
		$this->assertCount(1, $service->getUsers());

		$service->addAlbumUsers($albumId, [
			['userId' => $userId, 'role' => 'editor', 'extra' => 'ignored'],
		]);
		$service->updateAlbumUserRole($albumId, $userId, 'viewer');
		$service->removeAlbumUser($albumId, $userId);

		$this->assertSame([
			['https://photos.example.com/api/albums/' . $albumId . '/users', ['albumUsers' => [['userId' => $userId, 'role' => 'editor']]]],
			['https://photos.example.com/api/albums/' . $albumId . '/user/' . $userId, ['role' => 'viewer']],
		], $putCalls);
		$this->assertSame([
			'https://photos.example.com/api/albums/' . $albumId . '/user/' . $userId,
		], $deleteUrls);
	}

	/** @return array<string, array{0: ?string, 1: bool}> */
	public static function leaveAlbumProvider(): array {
		return [
			'2.7 takes "me"' => ['{"major":2,"minor":7,"patch":5}', false],
			'3.4 takes "me"' => ['{"major":3,"minor":4,"patch":3}', false],
			'4.0 takes only the user ID' => ['{"major":4,"minor":0,"patch":1}', true],
			'version unknown' => [null, true],
		];
	}

	/** @dataProvider leaveAlbumProvider */
	public function testLeavingAnAlbumNamesTheUserAsTheServerVersionWantsIt(?string $version, bool $sendsId): void {
		$albumId = '11111111-2222-3333-4444-555555555555';
		$ownId = '22222222-3333-4444-5555-666666666666';
		$getUrls = [];
		$client = $this->leaveAlbumClient($version, 200, '{"id":"' . $ownId . '"}', $getUrls);
		$client->expects($this->once())
			->method('delete')
			->with('https://photos.example.com/api/albums/' . $albumId . '/user/' . ($sendsId ? $ownId : 'me'), $this->anything())
			->willReturn($this->okResponse(''));

		$this->serviceWithClient($client)->removeAlbumUser($albumId, 'me');

		$this->assertSame($sendsId, in_array('https://photos.example.com/api/users/me', $getUrls, true));
	}

	public function testLeavingAnAlbumOnImmich4NamesTheMissingUserReadPermission(): void {
		$getUrls = [];
		$client = $this->leaveAlbumClient('{"major":4,"minor":0,"patch":1}', 403, '{}', $getUrls);
		$client->expects($this->never())->method('delete');

		try {
			$this->serviceWithClient($client)->removeAlbumUser('11111111-2222-3333-4444-555555555555', 'me');
			$this->fail('Expected an ImmichHttpException');
		} catch (ImmichHttpException $e) {
			$this->assertSame(403, $e->getStatus());
			$this->assertSame('user.read', $e->getMissingPermission());
		}
	}

	public function testLeavingAnAlbumOnImmich4SendsNothingWithoutAValidOwnId(): void {
		$getUrls = [];
		$client = $this->leaveAlbumClient('{"major":4,"minor":0,"patch":1}', 200, '{"id":"../x"}', $getUrls);
		$client->expects($this->never())->method('delete');

		$this->expectException(\RuntimeException::class);
		$this->expectExceptionMessage('no valid ID');
		$this->serviceWithClient($client)->removeAlbumUser('11111111-2222-3333-4444-555555555555', 'me');
	}

	/** A client that answers GET /server/version (404 without a version) and GET /users/me. */
	private function leaveAlbumClient(?string $version, int $meStatus, string $meBody, array &$getUrls): \OCP\Http\Client\IClient&\PHPUnit\Framework\MockObject\MockObject {
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->method('get')->willReturnCallback(function (string $url) use ($version, $meStatus, $meBody, &$getUrls): \OCP\Http\Client\IResponse {
			$getUrls[] = $url;
			if ($url === 'https://photos.example.com/api/server/version' && $version !== null) {
				return $this->okResponse($version);
			}
			$isMe = $url === 'https://photos.example.com/api/users/me';
			$response = $this->createMock(\OCP\Http\Client\IResponse::class);
			$response->method('getStatusCode')->willReturn($isMe ? $meStatus : 404);
			$response->method('getBody')->willReturn($isMe ? $meBody : '{}');
			return $response;
		});
		return $client;
	}

	public function testGetCitiesUsesSearchCitiesEndpointAndNormalizesEntries(): void {
		$urls = [];
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->method('get')->willReturnCallback(function (string $url) use (&$urls): \OCP\Http\Client\IResponse {
			$urls[] = $url;
			return $this->okResponse(json_encode([
				['id' => 'a1', 'exifInfo' => ['city' => 'Berlin', 'state' => 'Berlin', 'country' => 'Germany']],
				['id' => 'a2', 'exifInfo' => ['city' => 'Berlin', 'state' => 'Berlin', 'country' => 'Germany']],
				['id' => 'a3', 'exifInfo' => ['city' => 'Paris', 'state' => null, 'country' => 'France']],
				['id' => 'a4', 'exifInfo' => ['city' => 'Reykjavik', 'country' => '']],
				['id' => 'a5', 'exifInfo' => ['city' => '', 'country' => 'Germany']],
				['exifInfo' => ['city' => 'MissingId', 'country' => 'Germany']],
			]));
		});

		$service = $this->serviceWithClient($client);
		$result = $service->getCities();

		$this->assertSame(['https://photos.example.com/api/search/cities'], $urls);
		$this->assertSame([
			['id' => 'a1', 'city' => 'Berlin', 'state' => 'Berlin', 'country' => 'Germany'],
			['id' => 'a3', 'city' => 'Paris', 'state' => null, 'country' => 'France'],
			['id' => 'a4', 'city' => 'Reykjavik', 'state' => null, 'country' => null],
		], $result);
	}

	public function testGetCitiesReturnsEmptyWithoutFallbackWhenSearchCitiesIsEmpty(): void {
		$urls = [];
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->method('get')->willReturnCallback(function (string $url) use (&$urls): \OCP\Http\Client\IResponse {
			$urls[] = $url;
			return $this->okResponse('[]');
		});

		$service = $this->serviceWithClient($client);

		$this->assertSame([], $service->getCities());
		$this->assertSame(['https://photos.example.com/api/search/cities'], $urls);
	}

	public function testGetCitiesFallsBackToMapMarkersWhenSearchCitiesFails(): void {
		$urls = [];
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->method('get')->willReturnCallback(function (string $url) use (&$urls): \OCP\Http\Client\IResponse {
			$urls[] = $url;
			if (str_ends_with($url, '/api/search/cities')) {
				throw new \RuntimeException('Not Found', 404);
			}
			return $this->okResponse(json_encode([
				['id' => 'm1', 'city' => 'Munich', 'state' => 'Bavaria', 'country' => 'Germany'],
				['id' => 'm2', 'city' => 'Munich', 'state' => 'Bavaria', 'country' => 'Germany'],
				['id' => 'm3', 'city' => 'Zurich', 'state' => null, 'country' => null],
				['id' => 'm4', 'city' => null, 'country' => 'Germany'],
				['id' => 'm5', 'city' => 'Paris', 'state' => 'Texas', 'country' => 'United States'],
				['id' => 'm6', 'city' => 'Paris', 'state' => 'Illinois', 'country' => 'United States'],
			]));
		});

		$service = $this->serviceWithClient($client);
		$result = $service->getCities();

		$this->assertSame([
			'https://photos.example.com/api/search/cities',
			'https://photos.example.com/api/map/markers?isArchived=false',
		], $urls);
		$this->assertSame([
			['id' => 'm1', 'city' => 'Munich', 'state' => 'Bavaria', 'country' => 'Germany'],
			['id' => 'm3', 'city' => 'Zurich', 'state' => null, 'country' => null],
			['id' => 'm5', 'city' => 'Paris', 'state' => 'Texas', 'country' => 'United States'],
			['id' => 'm6', 'city' => 'Paris', 'state' => 'Illinois', 'country' => 'United States'],
		], $result);
	}

	public function testGetCitiesPropagatesErrorWhenFallbackAlsoFails(): void {
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->method('get')->willThrowException(new \RuntimeException('Immich unavailable'));

		$service = $this->serviceWithClient($client);

		$this->expectException(\RuntimeException::class);
		$service->getCities();
	}

	// --- getRecentlyAdded() ---

	public function testRecentlyAddedOnImmich4OrdersByCreatedAtAndPagesByCursor(): void {
		$requests = [];
		$service = $this->serviceWithClient($this->capturingPostClient([
			'{"assets":{"items":[{"id":"a1"}],"nextPage":null,"nextCursor":"eyJjIjoxfQ"}}',
			'{"assets":{"items":[{"id":"a2"}],"nextPage":null,"nextCursor":null}}',
		], $requests, '{"major":4,"minor":0,"patch":0}'));

		$first = $service->getRecentlyAdded(1, 50);
		$second = $service->getRecentlyAdded($first['nextPage'], 50);

		$this->assertSame(['items' => [['id' => 'a1']], 'nextPage' => 'c:eyJjIjoxfQ'], $first);
		$this->assertSame(['items' => [['id' => 'a2']], 'nextPage' => null], $second);
		$this->assertSame('https://photos.example.com/api/search/metadata', $requests[0][0]);
		$this->assertEquals([
			'size' => 50,
			'filter' => ['visibility' => ['eq' => 'timeline']],
			'orderBy' => ['field' => 'createdAt', 'direction' => 'desc'],
		], $requests[0][1]);
		$this->assertEquals([
			'size' => 50,
			'filter' => ['visibility' => ['eq' => 'timeline']],
			'orderBy' => ['field' => 'createdAt', 'direction' => 'desc'],
			'cursor' => 'eyJjIjoxfQ',
		], $requests[1][1]);
	}

	public function testRecentlyAddedOnImmich4FallsBackToFileCreatedAtOn400AndReusesOrderOnNextPage(): void {
		$requests = [];
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->method('get')->willReturn($this->okResponse('{"major":4,"minor":0,"patch":0}'));
		$attempt = 0;
		$client->method('post')->willReturnCallback(function (string $url, array $options) use (&$requests, &$attempt) {
			$requests[] = [$url, json_decode($options['body'], true)];
			$attempt++;
			if ($attempt === 1) {
				$bad = $this->createMock(\OCP\Http\Client\IResponse::class);
				$bad->method('getStatusCode')->willReturn(400);
				$bad->method('getBody')->willReturn('{"message":"Unsupported orderBy field"}');
				return $bad;
			}
			if ($attempt === 2) {
				return $this->okResponse('{"assets":{"items":[{"id":"a1"}],"nextCursor":"bmV4dA"}}');
			}
			return $this->okResponse('{"assets":{"items":[{"id":"a2"}],"nextCursor":null}}');
		});

		$service = $this->serviceWithClient($client);
		$first = $service->getRecentlyAdded(1, 100);
		$second = $service->getRecentlyAdded($first['nextPage'], 100);

		$this->assertSame(['items' => [['id' => 'a1']], 'nextPage' => 'cf:bmV4dA'], $first);
		$this->assertSame(['items' => [['id' => 'a2']], 'nextPage' => null], $second);
		$this->assertCount(3, $requests);
		$this->assertSame('createdAt', $requests[0][1]['orderBy']['field']);
		$this->assertSame('fileCreatedAt', $requests[1][1]['orderBy']['field']);
		$this->assertSame('fileCreatedAt', $requests[2][1]['orderBy']['field']);
		$this->assertSame('bmV4dA', $requests[2][1]['cursor']);
	}

	public function testRecentlyAddedDoesNotSwitchOrderByWhenCursorRequestReturns400(): void {
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->method('get')->willReturn($this->okResponse('{"major":4,"minor":0,"patch":0}'));
		$bad = $this->createMock(\OCP\Http\Client\IResponse::class);
		$bad->method('getStatusCode')->willReturn(400);
		$bad->method('getBody')->willReturn('{"message":"Expired cursor"}');
		$client->expects($this->once())->method('post')->willReturn($bad);

		$this->expectException(ImmichHttpException::class);
		$this->serviceWithClient($client)->getRecentlyAdded('c:ZXhwaXJlZA', 100);
	}

	public function testRecentlyAddedOnImmich32UsesFlatShapeAndNumericPaging(): void {
		$requests = [];
		$service = $this->serviceWithClient($this->capturingPostClient([
			'{"assets":{"items":[{"id":"a1"}],"nextPage":"2"}}',
			'{"assets":{"items":[{"id":"a2"}],"nextPage":null}}',
		], $requests, '{"major":3,"minor":2,"patch":0}'));

		$first = $service->getRecentlyAdded(1, 100);
		$second = $service->getRecentlyAdded($first['nextPage'], 100);

		$this->assertSame(['items' => [['id' => 'a1']], 'nextPage' => '2'], $first);
		$this->assertSame(['items' => [['id' => 'a2']], 'nextPage' => null], $second);
		$this->assertCount(2, $requests);
		$this->assertEquals([
			'page' => 1,
			'size' => 100,
			'visibility' => 'timeline',
			'order' => 'desc',
		], $requests[0][1]);
		$this->assertEquals([
			'page' => 2,
			'size' => 100,
			'visibility' => 'timeline',
			'order' => 'desc',
		], $requests[1][1]);
	}

	public function testRecentlyAddedOnImmich2UsesFlatShapeAndNumericPaging(): void {
		$requests = [];
		$service = $this->serviceWithClient($this->capturingPostClient([
			'{"assets":{"items":[{"id":"a1"}],"nextPage":"2"}}',
			'{"assets":{"items":[{"id":"a2"}],"nextPage":null}}',
		], $requests, '{"major":2,"minor":5,"patch":0}'));

		$first = $service->getRecentlyAdded(1, 100);
		$second = $service->getRecentlyAdded('2', 100);

		$this->assertSame(['items' => [['id' => 'a1']], 'nextPage' => '2'], $first);
		$this->assertSame(['items' => [['id' => 'a2']], 'nextPage' => null], $second);
		$this->assertEquals(['page' => 1, 'size' => 100, 'visibility' => 'timeline', 'order' => 'desc'], $requests[0][1]);
		$this->assertEquals(['page' => 2, 'size' => 100, 'visibility' => 'timeline', 'order' => 'desc'], $requests[1][1]);
	}

	public function testRecentlyAddedPropagatesNon400ErrorsWithoutFallback(): void {
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->method('get')->willReturn($this->okResponse('{"major":4,"minor":0,"patch":0}'));
		$serverError = $this->createMock(\OCP\Http\Client\IResponse::class);
		$serverError->method('getStatusCode')->willReturn(500);
		$serverError->method('getBody')->willReturn('{"message":"Internal Server Error"}');
		$client->expects($this->once())->method('post')->willReturn($serverError);

		$this->expectException(ImmichHttpException::class);
		$this->serviceWithClient($client)->getRecentlyAdded(1, 100);
	}

	// --- getExplore() ---

	public function testGetExploreCallsNativeSearchExploreEndpoint(): void {
		$requestedUrls = [];
		$payload = [
			[
				'fieldName' => 'exifInfo.city',
				'items' => [
					['value' => 'Berlin', 'data' => ['id' => 'a1', 'type' => 'IMAGE']],
				],
			],
			[
				'fieldName' => 'createdAt',
				'items' => [
					['value' => '2026-12-18T10:00:00.000Z', 'data' => ['id' => 'a2', 'type' => 'VIDEO', 'createdAt' => '2026-12-18T10:00:00.000Z']],
				],
			],
		];

		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->once())
			->method('get')
			->willReturnCallback(function (string $url) use (&$requestedUrls, $payload) {
				$requestedUrls[] = $url;
				return $this->okResponse(json_encode($payload));
			});

		$result = $this->serviceWithClient($client)->getExplore();

		$this->assertSame(['https://photos.example.com/api/search/explore'], $requestedUrls);
		$this->assertSame($payload, $result);
	}

	public function testGetExploreIgnoresMalformedSectionsAndNonArrayPayloads(): void {
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->method('get')->willReturnOnConsecutiveCalls(
			$this->okResponse('"unexpected"'),
			$this->okResponse(json_encode([
				'not-an-array',
				['fieldName' => '', 'items' => []],
				['fieldName' => 'exifInfo.city', 'items' => 'invalid'],
				['fieldName' => 'exifInfo.city', 'items' => [['value' => 'Tokyo', 'data' => ['id' => 'a1']]]],
			])),
		);

		$service = $this->serviceWithClient($client);

		$this->assertSame([], $service->getExplore());
		$this->assertSame([
			['fieldName' => 'exifInfo.city', 'items' => [['value' => 'Tokyo', 'data' => ['id' => 'a1']]]],
		], $service->getExplore());
	}

	public function testGetExplorePropagatesHttpErrors(): void {
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$errorResponse = $this->createMock(\OCP\Http\Client\IResponse::class);
		$errorResponse->method('getStatusCode')->willReturn(500);
		$errorResponse->method('getBody')->willReturn('{"message":"Internal Server Error"}');
		$client->expects($this->once())->method('get')->willReturn($errorResponse);

		$this->expectException(ImmichHttpException::class);
		$this->serviceWithClient($client)->getExplore();
	}

	// --- getStack() & stack.read permission ---

	public function testGetStackCallsStacksEndpoint(): void {
		$stackId = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
		$payload = [
			'id' => $stackId,
			'primaryAssetId' => '11111111-2222-3333-4444-555555555555',
			'assets' => [
				['id' => '11111111-2222-3333-4444-555555555555', 'type' => 'IMAGE'],
				['id' => '22222222-3333-4444-5555-666666666666', 'type' => 'IMAGE'],
			],
		];

		$requestedUrls = [];
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->once())
			->method('get')
			->willReturnCallback(function (string $url) use (&$requestedUrls, $payload) {
				$requestedUrls[] = $url;
				return $this->okResponse(json_encode($payload));
			});

		$result = $this->serviceWithClient($client)->getStack($stackId);

		$this->assertSame(['https://photos.example.com/api/stacks/' . $stackId], $requestedUrls);
		$this->assertSame($payload, $result);
	}

	public function testGetStackPropagates403AsImmichHttpException(): void {
		$stackId = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$forbidden = $this->createMock(\OCP\Http\Client\IResponse::class);
		$forbidden->method('getStatusCode')->willReturn(403);
		$forbidden->method('getBody')->willReturn('{"message":"Missing required permission: stack.read"}');
		$client->expects($this->once())->method('get')->willReturn($forbidden);

		try {
			$this->serviceWithClient($client)->getStack($stackId);
			$this->fail('Expected ImmichHttpException on 403');
		} catch (ImmichHttpException $e) {
			$this->assertSame(403, $e->getStatus());
		}
	}

	public function testValidateConnectionChecksStackReadPermission(): void {
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->method('post')->willReturnOnConsecutiveCalls(
			$this->okResponse(json_encode(['authStatus' => true, 'permissions' => ['asset.read']])),
			$this->okResponse(json_encode(['authStatus' => true, 'permissions' => ['asset.read', 'stack.read']])),
		);

		$service = $this->serviceWithClient($client);

		$withoutStackRead = $service->validateConnection();
		$this->assertTrue($withoutStackRead['success']);
		$this->assertContains('stack.read', $withoutStackRead['missing_permissions']);

		$withStackRead = $service->validateConnection();
		$this->assertTrue($withStackRead['success']);
		$this->assertNotContains('stack.read', $withStackRead['missing_permissions']);
	}

	// --- updateStack(), removeStackAsset(), deleteStack() & stack.update / stack.delete ---

	public function testUpdateStackUsesPutWithPrimaryAssetId(): void {
		$stackId = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
		$primaryAssetId = '11111111-2222-3333-4444-555555555555';
		$payload = [
			'id' => $stackId,
			'primaryAssetId' => $primaryAssetId,
			'assets' => [],
		];

		$captured = [];
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->never())->method('patch');
		$client->expects($this->once())
			->method('put')
			->willReturnCallback(function (string $url, array $options) use (&$captured, $payload) {
				$captured = ['url' => $url, 'options' => $options];
				return $this->okResponse(json_encode($payload));
			});

		$result = $this->serviceWithClient($client)->updateStack($stackId, $primaryAssetId);

		$this->assertSame('https://photos.example.com/api/stacks/' . $stackId, $captured['url']);
		$this->assertSame(
			['primaryAssetId' => $primaryAssetId],
			json_decode((string) ($captured['options']['body'] ?? ''), true)
		);
		$this->assertSame($payload, $result);
	}

	public function testUpdateStackPropagates403AsImmichHttpException(): void {
		$stackId = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
		$primaryAssetId = '11111111-2222-3333-4444-555555555555';
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$forbidden = $this->createMock(\OCP\Http\Client\IResponse::class);
		$forbidden->method('getStatusCode')->willReturn(403);
		$forbidden->method('getBody')->willReturn('{"message":"Missing required permission: stack.update"}');
		$client->expects($this->once())->method('put')->willReturn($forbidden);

		try {
			$this->serviceWithClient($client)->updateStack($stackId, $primaryAssetId);
			$this->fail('Expected ImmichHttpException on 403');
		} catch (ImmichHttpException $e) {
			$this->assertSame(403, $e->getStatus());
		}
	}

	public function testRemoveStackAssetCallsDeleteAssetEndpoint(): void {
		$stackId = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
		$assetId = '22222222-3333-4444-5555-666666666666';

		$requestedUrls = [];
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->once())
			->method('delete')
			->willReturnCallback(function (string $url) use (&$requestedUrls) {
				$requestedUrls[] = $url;
				return $this->okResponse('');
			});

		$this->serviceWithClient($client)->removeStackAsset($stackId, $assetId);

		$this->assertSame(
			['https://photos.example.com/api/stacks/' . $stackId . '/assets/' . $assetId],
			$requestedUrls
		);
	}

	public function testRemoveStackAssetPropagates403AsImmichHttpException(): void {
		$stackId = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
		$assetId = '22222222-3333-4444-5555-666666666666';
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$forbidden = $this->createMock(\OCP\Http\Client\IResponse::class);
		$forbidden->method('getStatusCode')->willReturn(403);
		$forbidden->method('getBody')->willReturn('{"message":"Missing required permission: stack.update"}');
		$client->expects($this->once())->method('delete')->willReturn($forbidden);

		try {
			$this->serviceWithClient($client)->removeStackAsset($stackId, $assetId);
			$this->fail('Expected ImmichHttpException on 403');
		} catch (ImmichHttpException $e) {
			$this->assertSame(403, $e->getStatus());
		}
	}

	public function testDeleteStackCallsDeleteEndpoint(): void {
		$stackId = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';

		$requestedUrls = [];
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->once())
			->method('delete')
			->willReturnCallback(function (string $url) use (&$requestedUrls) {
				$requestedUrls[] = $url;
				return $this->okResponse('');
			});

		$this->serviceWithClient($client)->deleteStack($stackId);

		$this->assertSame(
			['https://photos.example.com/api/stacks/' . $stackId],
			$requestedUrls
		);
	}

	public function testDeleteStackPropagates403AsImmichHttpException(): void {
		$stackId = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$forbidden = $this->createMock(\OCP\Http\Client\IResponse::class);
		$forbidden->method('getStatusCode')->willReturn(403);
		$forbidden->method('getBody')->willReturn('{"message":"Missing required permission: stack.delete"}');
		$client->expects($this->once())->method('delete')->willReturn($forbidden);

		try {
			$this->serviceWithClient($client)->deleteStack($stackId);
			$this->fail('Expected ImmichHttpException on 403');
		} catch (ImmichHttpException $e) {
			$this->assertSame(403, $e->getStatus());
		}
	}

	public function testValidateConnectionChecksStackUpdateAndDeletePermissions(): void {
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->method('post')->willReturnOnConsecutiveCalls(
			$this->okResponse(json_encode(['authStatus' => true, 'permissions' => ['asset.read', 'stack.read']])),
			$this->okResponse(json_encode(['authStatus' => true, 'permissions' => ['asset.read', 'stack.read', 'stack.update', 'stack.delete']])),
		);

		$service = $this->serviceWithClient($client);

		$withoutManage = $service->validateConnection();
		$this->assertTrue($withoutManage['success']);
		$this->assertContains('stack.update', $withoutManage['missing_permissions']);
		$this->assertContains('stack.delete', $withoutManage['missing_permissions']);

		$withManage = $service->validateConnection();
		$this->assertTrue($withManage['success']);
		$this->assertNotContains('stack.update', $withManage['missing_permissions']);
		$this->assertNotContains('stack.delete', $withManage['missing_permissions']);
	}

	// --- createStack() & stack.create permission ---

	public function testCreateStackPostsAssetIdsInOrder(): void {
		$assetIds = [
			'22222222-3333-4444-5555-666666666666',
			'11111111-2222-3333-4444-555555555555',
		];
		$payload = [
			'id' => 'a1b2c3d4-e5f6-7890-abcd-ef1234567890',
			'primaryAssetId' => $assetIds[0],
			'assets' => [
				['id' => $assetIds[0], 'type' => 'IMAGE'],
				['id' => $assetIds[1], 'type' => 'IMAGE'],
			],
		];

		$captured = [];
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->once())
			->method('post')
			->willReturnCallback(function (string $url, array $options) use (&$captured, $payload) {
				$captured = ['url' => $url, 'options' => $options];
				return $this->okResponse(json_encode($payload));
			});

		$result = $this->serviceWithClient($client)->createStack([1 => $assetIds[0], 4 => $assetIds[1]]);

		$this->assertSame('https://photos.example.com/api/stacks', $captured['url']);
		$this->assertSame(
			['assetIds' => $assetIds],
			json_decode((string) ($captured['options']['body'] ?? ''), true)
		);
		$this->assertSame($payload, $result);
	}

	public function testCreateStackPropagates403AsImmichHttpException(): void {
		$assetIds = [
			'11111111-2222-3333-4444-555555555555',
			'22222222-3333-4444-5555-666666666666',
		];
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$forbidden = $this->createMock(\OCP\Http\Client\IResponse::class);
		$forbidden->method('getStatusCode')->willReturn(403);
		$forbidden->method('getBody')->willReturn('{"message":"Missing required permission: stack.create"}');
		$client->expects($this->once())->method('post')->willReturn($forbidden);

		try {
			$this->serviceWithClient($client)->createStack($assetIds);
			$this->fail('Expected ImmichHttpException on 403');
		} catch (ImmichHttpException $e) {
			$this->assertSame(403, $e->getStatus());
		}
	}

	public function testValidateConnectionChecksStackCreatePermission(): void {
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->method('post')->willReturnOnConsecutiveCalls(
			$this->okResponse(json_encode(['authStatus' => true, 'permissions' => ['asset.read', 'stack.read']])),
			$this->okResponse(json_encode(['authStatus' => true, 'permissions' => ['asset.read', 'stack.read', 'stack.create']])),
		);

		$service = $this->serviceWithClient($client);

		$withoutCreate = $service->validateConnection();
		$this->assertTrue($withoutCreate['success']);
		$this->assertContains('stack.create', $withoutCreate['missing_permissions']);

		$withCreate = $service->validateConnection();
		$this->assertTrue($withCreate['success']);
		$this->assertNotContains('stack.create', $withCreate['missing_permissions']);
	}

	public function testValidateConnectionChecksSharingAndUserReadPermissions(): void {
		$expected = [
			'albumUser.create',
			'albumUser.update',
			'albumUser.delete',
			'sharedLink.read',
			'sharedLink.create',
			'sharedLink.update',
			'sharedLink.delete',
			'user.read',
		];

		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->method('post')->willReturnOnConsecutiveCalls(
			$this->okResponse(json_encode(['authStatus' => true, 'permissions' => ['asset.read']])),
			$this->okResponse(json_encode(['authStatus' => true, 'permissions' => array_merge(['asset.read'], $expected)])),
		);

		$service = $this->serviceWithClient($client);

		$without = $service->validateConnection();
		$this->assertTrue($without['success']);
		foreach ($expected as $perm) {
			$this->assertContains($perm, $without['missing_permissions']);
		}

		$with = $service->validateConnection();
		$this->assertTrue($with['success']);
		foreach ($expected as $perm) {
			$this->assertNotContains($perm, $with['missing_permissions']);
		}
	}

	public function testListTagsReturnsFullMetadataAndSkipsInvalidEntries(): void {
		$parentId = 'a1b2c3d4-e5f6-7890-abcd-000000000001';
		$childId = 'a1b2c3d4-e5f6-7890-abcd-000000000002';
		$payload = [
			[
				'id' => $parentId,
				'name' => 'Travel',
				'value' => 'Travel',
				'color' => '#3b82f6',
				'parentId' => null,
			],
			[
				'id' => $childId,
				'name' => 'Japan',
				'value' => 'Travel/Japan',
				'color' => '',
				'parentId' => $parentId,
			],
			[
				'id' => 'not-a-uuid',
				'name' => 'Broken',
				'value' => 'Broken',
			],
		];

		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->once())
			->method('get')
			->with('https://photos.example.com/api/tags', $this->anything())
			->willReturn($this->okResponse(json_encode($payload)));

		$tags = $this->serviceWithClient($client)->listTags();

		$this->assertSame([
			[
				'id' => $parentId,
				'name' => 'Travel',
				'value' => 'Travel',
				'color' => '#3b82f6',
				'parentId' => null,
			],
			[
				'id' => $childId,
				'name' => 'Japan',
				'value' => 'Travel/Japan',
				'color' => null,
				'parentId' => $parentId,
			],
		], $tags);
	}

	public function testListTagsThrowsImmichHttpExceptionOn403(): void {
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$forbidden = $this->createMock(\OCP\Http\Client\IResponse::class);
		$forbidden->method('getStatusCode')->willReturn(403);
		$forbidden->method('getBody')->willReturn('{"message":"Missing required permission: tag.read"}');
		$client->expects($this->once())->method('get')->willReturn($forbidden);

		try {
			$this->serviceWithClient($client)->listTags();
			$this->fail('Expected ImmichHttpException on 403');
		} catch (ImmichHttpException $e) {
			$this->assertSame(403, $e->getStatus());
		}
	}

	public function testGetTagCapabilitiesGrantsAllForAccountSessionAndAllWildcardApiKey(): void {
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->once())
			->method('get')
			->with('https://photos.example.com/api/api-keys/me', $this->anything())
			->willReturn($this->okResponse(json_encode(['id' => 'key-1', 'permissions' => ['all']])));

		$expectedAll = [
			'canCreate' => true,
			'canUpdate' => true,
			'canDelete' => true,
			'canTagAssets' => true,
		];

		// API key with 'all' wildcard grants all via GET /api-keys/me
		$apiKeyService = $this->serviceWithClient($client);
		$this->assertSame($expectedAll, $apiKeyService->getTagCapabilities());

		// Account session grants all without calling /api-keys/me
		$accountConfig = $this->createMock(IConfig::class);
		$accountConfig->method('getUserValue')->willReturnCallback(
			fn(string $uid, string $app, string $key, string $default) => match ($key) {
				'server_url' => 'https://photos.example.com',
				'account_session' => json_encode([
					'server' => 'https://photos.example.com',
					'email' => 'user@example.com',
					'token' => 'session-token-1',
				]),
				default => $default,
			}
		);
		$clientService = $this->createMock(IClientService::class);
		$clientService->method('newClient')->willReturn($client);
		$cacheFactory = $this->createMock(ICacheFactory::class);
		$accountService = new ImmichService(
			$clientService,
			$accountConfig,
			$this->userSession,
			$this->createMock(LoggerInterface::class),
			$this->crypto,
			$cacheFactory,
		);
		$this->assertSame($expectedAll, $accountService->getTagCapabilities());
	}

	public function testGetTagCapabilitiesReflectsGranularApiKeyPermissionsAndFailsClosed(): void {
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$forbidden = $this->createMock(\OCP\Http\Client\IResponse::class);
		$forbidden->method('getStatusCode')->willReturn(403);
		$forbidden->method('getBody')->willReturn('{"message":"Forbidden"}');

		$client->method('get')
			->with('https://photos.example.com/api/api-keys/me', $this->anything())
			->willReturnOnConsecutiveCalls(
				$this->okResponse(json_encode(['id' => 'key-1', 'permissions' => ['tag.read']])),
				$this->okResponse(json_encode(['id' => 'key-1', 'permissions' => ['tag.read', 'tag.create', 'tag.asset']])),
				$this->okResponse(json_encode(['id' => 'key-1'])),
				$forbidden,
			);

		$service = $this->serviceWithClient($client);

		$this->assertSame([
			'canCreate' => false,
			'canUpdate' => false,
			'canDelete' => false,
			'canTagAssets' => false,
		], $service->getTagCapabilities());

		$this->assertSame([
			'canCreate' => true,
			'canUpdate' => false,
			'canDelete' => false,
			'canTagAssets' => true,
		], $service->getTagCapabilities());

		// Missing permissions array fails closed
		$this->assertSame([
			'canCreate' => false,
			'canUpdate' => false,
			'canDelete' => false,
			'canTagAssets' => false,
		], $service->getTagCapabilities());

		// 403 from /api-keys/me fails closed
		$this->assertSame([
			'canCreate' => false,
			'canUpdate' => false,
			'canDelete' => false,
			'canTagAssets' => false,
		], $service->getTagCapabilities());
	}

	public function testGetTagCapabilitiesCachesPerUserAndServerUrl(): void {
		$store = [];
		$cache = $this->createMock(\OCP\ICache::class);
		$cache->method('get')->willReturnCallback(static function (string $key) use (&$store) {
			return $store[$key] ?? null;
		});
		$cache->method('set')->willReturnCallback(static function (string $key, mixed $value) use (&$store): bool {
			$store[$key] = $value;
			return true;
		});

		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->exactly(2))
			->method('get')
			->willReturnOnConsecutiveCalls(
				$this->okResponse(json_encode(['id' => 'key-a', 'permissions' => ['tag.read', 'tag.create']])),
				$this->okResponse(json_encode(['id' => 'key-b', 'permissions' => ['all']])),
			);

		$serviceA = $this->serviceWithClient($client, ['server_url' => 'https://photos-a.example.com'], $cache);
		$first = $serviceA->getTagCapabilities();
		$second = $serviceA->getTagCapabilities();
		$this->assertSame($first, $second);
		$this->assertTrue($first['canCreate']);
		$this->assertFalse($first['canDelete']);

		// Different server URL must not hit the first server's cached capabilities
		$configB = $this->createMock(IConfig::class);
		$configB->method('getUserValue')->willReturnCallback(
			fn(string $uid, string $app, string $key, string $default) => match ($key) {
				'server_url' => 'https://photos-b.example.com',
				'api_key' => 'test-key',
				default => $default,
			}
		);
		$clientServiceB = $this->createMock(IClientService::class);
		$clientServiceB->method('newClient')->willReturn($client);
		$cacheFactoryB = $this->createMock(ICacheFactory::class);
		$cacheFactoryB->method('createLocal')->willReturn($cache);
		$serviceB = new ImmichService(
			$clientServiceB,
			$configB,
			$this->userSession,
			$this->createMock(LoggerInterface::class),
			$this->crypto,
			$cacheFactoryB,
		);
		$otherServer = $serviceB->getTagCapabilities();
		$this->assertTrue($otherServer['canDelete']);
	}

	public function testValidateConnectionDoesNotRequireTagWritePermissions(): void {
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->once())
			->method('post')
			->willReturn($this->okResponse(json_encode([
				'authStatus' => true,
				'permissions' => ['tag.read'],
			])));

		$result = $this->serviceWithClient($client)->validateConnection();
		$this->assertTrue($result['success']);
		$this->assertNotContains('tag.read', $result['missing_permissions']);
		$this->assertNotContains('tag.create', $result['missing_permissions']);
		$this->assertNotContains('tag.update', $result['missing_permissions']);
		$this->assertNotContains('tag.delete', $result['missing_permissions']);
		$this->assertNotContains('tag.asset', $result['missing_permissions']);
	}

	public function testUpsertTagsCallsPutTagsAndNormalizesResponse(): void {
		$parentId = 'a1b2c3d4-e5f6-7890-abcd-000000000001';
		$childId = 'a1b2c3d4-e5f6-7890-abcd-000000000002';
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->once())
			->method('put')
			->with(
				'https://photos.example.com/api/tags',
				$this->callback(function (array $options): bool {
					return ($options['body'] ?? null) === json_encode(['tags' => ['Travel/2025/Japan']]);
				})
			)
			->willReturn($this->okResponse(json_encode([
				['id' => $parentId, 'name' => 'Travel', 'value' => 'Travel', 'color' => null, 'parentId' => null],
				['id' => $childId, 'name' => 'Japan', 'value' => 'Travel/2025/Japan', 'color' => null, 'parentId' => $parentId],
			])));

		$tags = $this->serviceWithClient($client)->upsertTags([' Travel / 2025 / Japan ']);

		$this->assertCount(2, $tags);
		$this->assertSame('Travel/2025/Japan', $tags[1]['value']);
		$this->assertSame($parentId, $tags[1]['parentId']);
	}

	public function testUpsertTagsFailsClosedOnInvalidInput(): void {
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->never())->method('put');
		$service = $this->serviceWithClient($client);

		$this->expectException(\InvalidArgumentException::class);
		$service->upsertTags(['Travel//Japan']);
	}

	public function testUpdateTagCallsPutTagIdWithColorOnly(): void {
		$id = 'a1b2c3d4-e5f6-7890-abcd-000000000002';
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->once())
			->method('put')
			->with(
				'https://photos.example.com/api/tags/' . $id,
				$this->callback(function (array $options): bool {
					return ($options['body'] ?? null) === json_encode(['color' => '#3b82f6']);
				})
			)
			->willReturn($this->okResponse(json_encode([
				'id' => $id,
				'name' => 'Japan',
				'value' => 'Travel/Japan',
				'color' => '#3b82f6',
				'parentId' => null,
			])));

		$updated = $this->serviceWithClient($client)->updateTag($id, ['color' => '#3B82F6']);

		$this->assertSame('Japan', $updated['name']);
		$this->assertSame('#3b82f6', $updated['color']);
	}

	public function testUpdateTagFailsClosedOnUnknownFieldIncludingName(): void {
		$id = 'a1b2c3d4-e5f6-7890-abcd-000000000002';
		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->never())->method('put');

		$this->expectException(\InvalidArgumentException::class);
		$this->serviceWithClient($client)->updateTag($id, ['name' => 'Kyoto', 'color' => '#3b82f6']);
	}

	public function testDeleteTagCallsDeleteTagIdAndPropagates403(): void {
		$id = 'a1b2c3d4-e5f6-7890-abcd-000000000002';
		$forbidden = $this->createMock(\OCP\Http\Client\IResponse::class);
		$forbidden->method('getStatusCode')->willReturn(403);
		$forbidden->method('getBody')->willReturn('{"message":"Missing required permission: tag.delete"}');

		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->exactly(2))
			->method('delete')
			->with('https://photos.example.com/api/tags/' . $id, $this->anything())
			->willReturnOnConsecutiveCalls($this->okResponse(''), $forbidden);

		$service = $this->serviceWithClient($client);
		$service->deleteTag($id);

		try {
			$service->deleteTag($id);
			$this->fail('Expected ImmichHttpException on 403');
		} catch (ImmichHttpException $e) {
			$this->assertSame(403, $e->getStatus());
		}
	}

	public function testTagAssetsCallsPutTagsAssetsWithDeduplicatedUuids(): void {
		$tag1 = 'a1b2c3d4-e5f6-7890-abcd-000000000001';
		$tag2 = 'a1b2c3d4-e5f6-7890-abcd-000000000002';
		$asset1 = '11111111-2222-3333-4444-555555555551';
		$asset2 = '11111111-2222-3333-4444-555555555552';

		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->once())
			->method('put')
			->with(
				'https://photos.example.com/api/tags/assets',
				$this->callback(function (array $options) use ($tag1, $tag2, $asset1, $asset2): bool {
					return ($options['body'] ?? null) === json_encode([
						'tagIds' => [$tag1, $tag2],
						'assetIds' => [$asset1, $asset2],
					]);
				})
			)
			->willReturn($this->okResponse(json_encode([
				['id' => $asset1, 'success' => true],
				['id' => $asset2, 'success' => true],
			])));

		$result = $this->serviceWithClient($client)->tagAssets([$tag1, $tag1, $tag2], [$asset1, $asset2, $asset1]);

		$this->assertCount(2, $result);
		$this->assertTrue($result[0]['success']);
	}

	public function testTagAssetsFailsClosedOnInvalidUuidAndPropagates403(): void {
		$tag1 = 'a1b2c3d4-e5f6-7890-abcd-000000000001';
		$asset1 = '11111111-2222-3333-4444-555555555551';

		$forbidden = $this->createMock(\OCP\Http\Client\IResponse::class);
		$forbidden->method('getStatusCode')->willReturn(403);
		$forbidden->method('getBody')->willReturn('{"message":"Missing required permission: tag.asset"}');

		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->once())->method('put')->willReturn($forbidden);
		$service = $this->serviceWithClient($client);

		try {
			$service->tagAssets(['not-a-uuid'], [$asset1]);
			$this->fail('Expected InvalidArgumentException for invalid tag UUID');
		} catch (\InvalidArgumentException $e) {
			$this->assertStringContainsString('tagIds', $e->getMessage());
		}

		try {
			$service->tagAssets([$tag1], ['not-a-uuid']);
			$this->fail('Expected InvalidArgumentException for invalid asset UUID');
		} catch (\InvalidArgumentException $e) {
			$this->assertStringContainsString('assetIds', $e->getMessage());
		}

		try {
			$service->tagAssets([$tag1], [$asset1]);
			$this->fail('Expected ImmichHttpException on 403');
		} catch (ImmichHttpException $e) {
			$this->assertSame(403, $e->getStatus());
		}
	}

	public function testUntagAssetsCallsDeleteTagAssetsWithIdsBodyAndPropagates403(): void {
		$tagId = 'a1b2c3d4-e5f6-7890-abcd-000000000001';
		$asset1 = '11111111-2222-3333-4444-555555555551';
		$asset2 = '11111111-2222-3333-4444-555555555552';

		$forbidden = $this->createMock(\OCP\Http\Client\IResponse::class);
		$forbidden->method('getStatusCode')->willReturn(403);
		$forbidden->method('getBody')->willReturn('{"message":"Missing required permission: tag.asset"}');

		$client = $this->createMock(\OCP\Http\Client\IClient::class);
		$client->expects($this->exactly(2))
			->method('delete')
			->with(
				'https://photos.example.com/api/tags/' . $tagId . '/assets',
				$this->callback(function (array $options) use ($asset1, $asset2): bool {
					return ($options['body'] ?? null) === json_encode(['ids' => [$asset1, $asset2]]);
				})
			)
			->willReturnOnConsecutiveCalls(
				$this->okResponse(json_encode([
					['id' => $asset1, 'success' => true],
					['id' => $asset2, 'success' => true],
				])),
				$forbidden
			);

		$service = $this->serviceWithClient($client);
		$result = $service->untagAssets($tagId, [$asset1, $asset2, $asset1]);
		$this->assertCount(2, $result);

		try {
			$service->untagAssets('bad-tag-id', [$asset1]);
			$this->fail('Expected InvalidArgumentException for invalid tag UUID');
		} catch (\InvalidArgumentException $e) {
			$this->assertStringContainsString('tag ID', $e->getMessage());
		}

		try {
			$service->untagAssets($tagId, [$asset1, $asset2]);
			$this->fail('Expected ImmichHttpException on 403');
		} catch (ImmichHttpException $e) {
			$this->assertSame(403, $e->getStatus());
		}
	}
}
