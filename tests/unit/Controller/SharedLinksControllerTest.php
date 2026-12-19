<?php

/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

declare(strict_types=1);

namespace OCA\IntegrationImmich\Tests\Unit\Controller;

use OCA\IntegrationImmich\Controller\SharedLinksController;
use OCA\IntegrationImmich\Service\ImmichHttpException;
use OCA\IntegrationImmich\Service\ImmichService;
use OCP\AppFramework\Http;
use OCP\IRequest;
use PHPUnit\Framework\MockObject\MockObject;
use Psr\Log\LoggerInterface;
use Test\TestCase;

class SharedLinksControllerTest extends TestCase {
	private SharedLinksController $controller;
	private ImmichService&MockObject $immichService;
	private IRequest&MockObject $request;
	private LoggerInterface&MockObject $logger;

	private const VALID_UUID   = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
	private const VALID_UUID_2 = '11111111-2222-3333-4444-555555555555';
	private const INVALID_UUID = 'not-a-valid-uuid';

	protected function setUp(): void {
		parent::setUp();

		$this->immichService = $this->createMock(ImmichService::class);
		$this->request = $this->createMock(IRequest::class);
		$this->logger = $this->createMock(LoggerInterface::class);

		$this->controller = new SharedLinksController(
			$this->request,
			$this->immichService,
			$this->logger,
		);
	}

	// --- index() ---

	public function testIndexReturns412WhenNotConfigured(): void {
		$this->immichService->method('isConfigured')->willReturn(false);

		$response = $this->controller->index();

		$this->assertSame(Http::STATUS_PRECONDITION_FAILED, $response->getStatus());
	}

	public function testIndexReturns400OnInvalidAlbumId(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->with('albumId', '')->willReturn(self::INVALID_UUID);

		$response = $this->controller->index();

		$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
	}

	public function testIndexReturnsLinksAndPublicBaseUrl(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->with('albumId', '')->willReturn('');
		$this->immichService->method('getSharedLinks')->with(null)->willReturn([
			[
				'id' => self::VALID_UUID,
				'key' => 'secret-key',
				'password' => 'top-secret',
				'token' => 'internal-token',
			],
			[
				'id' => self::VALID_UUID_2,
				'key' => 'other-key',
				'password' => null,
			],
		]);
		$this->immichService->method('getPublicBaseUrl')->willReturn('https://share.example.org');

		$response = $this->controller->index();

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$data = $response->getData();
		$this->assertSame('https://share.example.org', $data['publicBaseUrl']);
		$this->assertCount(2, $data['links']);
		$this->assertTrue($data['links'][0]['hasPassword']);
		$this->assertArrayNotHasKey('password', $data['links'][0]);
		$this->assertArrayNotHasKey('token', $data['links'][0]);
		$this->assertFalse($data['links'][1]['hasPassword']);
		$this->assertArrayNotHasKey('password', $data['links'][1]);
	}

	public function testIndexReturns403WithMissingPermission(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->with('albumId', '')->willReturn('');
		$this->immichService->method('getSharedLinks')->willThrowException(new ImmichHttpException(403));

		$response = $this->controller->index();

		$this->assertSame(Http::STATUS_FORBIDDEN, $response->getStatus());
		$this->assertSame('sharedLink.read', $response->getData()['missingPermission']);
	}

	// --- create() ---

	public function testCreateReturns400OnInvalidType(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParams')->willReturn(['type' => 'OTHER']);

		$response = $this->controller->create();

		$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
	}

	public function testCreateReturns400OnEmptyAssetIdsForIndividual(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParams')->willReturn(['type' => 'INDIVIDUAL', 'assetIds' => []]);

		$response = $this->controller->create();

		$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
	}

	public function testCreateReturns400OnInvalidSlug(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParams')->willReturn([
			'type' => 'ALBUM',
			'albumId' => self::VALID_UUID,
			'slug' => '../evil/path',
		]);

		$response = $this->controller->create();

		$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
	}

	public function testCreateReturns201WithPublicBaseUrl(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParams')->willReturn([
			'type' => 'ALBUM',
			'albumId' => self::VALID_UUID,
			'description' => 'Family',
			'slug' => 'family-2026',
			'showMetadata' => true,
			'allowDownload' => true,
			'allowUpload' => false,
		]);
		$this->immichService->expects($this->once())
			->method('createSharedLink')
			->willReturn([
				'id' => self::VALID_UUID_2,
				'key' => 'abc',
				'slug' => 'family-2026',
				'password' => 'secret-pass',
				'token' => 'secret-token',
			]);
		$this->immichService->method('getPublicBaseUrl')->willReturn('https://share.example.org');

		$response = $this->controller->create();

		$this->assertSame(Http::STATUS_CREATED, $response->getStatus());
		$data = $response->getData();
		$this->assertSame('https://share.example.org', $data['publicBaseUrl']);
		$this->assertTrue($data['hasPassword']);
		$this->assertArrayNotHasKey('password', $data);
		$this->assertArrayNotHasKey('token', $data);
	}

	public function testCreateReturns403AndMaps400DuplicateSlugTo409(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParams')->willReturn([
			'type' => 'ALBUM',
			'albumId' => self::VALID_UUID,
		]);
		$this->immichService->method('createSharedLink')
			->willReturnOnConsecutiveCalls(
				$this->throwException(new ImmichHttpException(403)),
				$this->throwException(new ImmichHttpException(400, 'Shared link with this slug already exists')),
				$this->throwException(new ImmichHttpException(400, 'Some other bad request')),
			);

		$r403 = $this->controller->create();
		$this->assertSame(Http::STATUS_FORBIDDEN, $r403->getStatus());
		$this->assertSame('sharedLink.create', $r403->getData()['missingPermission']);

		$r409 = $this->controller->create();
		$this->assertSame(Http::STATUS_CONFLICT, $r409->getStatus());
		$this->assertSame('Custom URL slug is already in use', $r409->getData()['error']);

		$r400 = $this->controller->create();
		$this->assertSame(Http::STATUS_BAD_REQUEST, $r400->getStatus());
	}

	// --- update() ---

	public function testUpdateReturns400WhenNoValidFields(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParams')->willReturn(['unknownField' => 'value']);

		$response = $this->controller->update(self::VALID_UUID);

		$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
	}

	public function testUpdateClearsPasswordWhenNullPassed(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParams')->willReturn([
			'password' => null,
			'allowDownload' => false,
		]);
		$this->immichService->expects($this->once())
			->method('updateSharedLink')
			->with(self::VALID_UUID, ['password' => null, 'allowDownload' => false])
			->willReturn(['id' => self::VALID_UUID, 'allowDownload' => false]);
		$this->immichService->method('getPublicBaseUrl')->willReturn('https://photos.example.com');

		$response = $this->controller->update(self::VALID_UUID);

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
	}

	// --- delete() ---

	public function testDeleteReturns400OnInvalidId(): void {
		$this->immichService->method('isConfigured')->willReturn(true);

		$response = $this->controller->delete(self::INVALID_UUID);

		$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
	}

	public function testDeleteReturns200AndMaps403(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->expects($this->once())
			->method('deleteSharedLink')
			->with(self::VALID_UUID);

		$response = $this->controller->delete(self::VALID_UUID);
		$this->assertSame(Http::STATUS_OK, $response->getStatus());
	}
}
