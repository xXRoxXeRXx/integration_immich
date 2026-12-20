<?php

/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

declare(strict_types=1);

namespace OCA\IntegrationImmich\Tests\Unit\Controller;

use OCA\IntegrationImmich\Controller\StacksController;
use OCA\IntegrationImmich\Service\ImmichHttpException;
use OCA\IntegrationImmich\Service\ImmichService;
use OCP\AppFramework\Http;
use OCP\IRequest;
use PHPUnit\Framework\MockObject\MockObject;
use Psr\Log\LoggerInterface;
use Test\TestCase;

class StacksControllerTest extends TestCase {
	private StacksController $controller;
	private ImmichService&MockObject $immichService;
	private IRequest&MockObject $request;
	private LoggerInterface&MockObject $logger;

	private const VALID_UUID = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
	private const VALID_ASSET_UUID = '11111111-2222-3333-4444-555555555555';
	private const VALID_ASSET_UUID_2 = '22222222-3333-4444-5555-666666666666';
	private const INVALID_UUID = 'not-a-valid-uuid';

	protected function setUp(): void {
		parent::setUp();

		$this->immichService = $this->createMock(ImmichService::class);
		$this->request = $this->createMock(IRequest::class);
		$this->logger = $this->createMock(LoggerInterface::class);

		$this->controller = new StacksController(
			$this->request,
			$this->immichService,
			$this->logger,
		);
	}

	public function testShowReturns412WhenNotConfigured(): void {
		$this->immichService->method('isConfigured')->willReturn(false);

		$response = $this->controller->show(self::VALID_UUID);

		$this->assertSame(Http::STATUS_PRECONDITION_FAILED, $response->getStatus());
	}

	public function testShowReturns400OnInvalidUuid(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->expects($this->never())->method('getStack');

		$response = $this->controller->show(self::INVALID_UUID);

		$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
	}

	public function testShowReturns200WithStackPayload(): void {
		$stack = [
			'id' => self::VALID_UUID,
			'primaryAssetId' => '11111111-2222-3333-4444-555555555555',
			'assets' => [
				['id' => '11111111-2222-3333-4444-555555555555', 'type' => 'IMAGE'],
				['id' => '22222222-3333-4444-5555-666666666666', 'type' => 'IMAGE'],
			],
		];
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->expects($this->once())
			->method('getStack')
			->with(self::VALID_UUID)
			->willReturn($stack);

		$response = $this->controller->show(self::VALID_UUID);

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame($stack, $response->getData());
	}

	public function testShowReturns403WithMissingPermission(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->method('getStack')
			->willThrowException(new ImmichHttpException(403, 'Forbidden'));

		$response = $this->controller->show(self::VALID_UUID);

		$this->assertSame(Http::STATUS_FORBIDDEN, $response->getStatus());
		$this->assertSame('stack.read', $response->getData()['missingPermission']);
	}

	public function testShowMaps404And400FromImmich(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->method('getStack')
			->willReturnOnConsecutiveCalls(
				$this->throwException(new ImmichHttpException(404, 'Stack not found')),
				$this->throwException(new ImmichHttpException(400, 'Bad request')),
			);

		$r404 = $this->controller->show(self::VALID_UUID);
		$this->assertSame(Http::STATUS_NOT_FOUND, $r404->getStatus());

		$r400 = $this->controller->show(self::VALID_UUID);
		$this->assertSame(Http::STATUS_BAD_REQUEST, $r400->getStatus());
	}

	public function testShowReturns500AndLogsOnUnexpectedFailure(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->method('getStack')
			->willThrowException(new \RuntimeException('Upstream timeout'));
		$this->logger->expects($this->once())->method('error');

		$response = $this->controller->show(self::VALID_UUID);

		$this->assertSame(Http::STATUS_INTERNAL_SERVER_ERROR, $response->getStatus());
	}

	// --- update() ---

	public function testUpdateReturns412WhenNotConfigured(): void {
		$this->immichService->method('isConfigured')->willReturn(false);

		$response = $this->controller->update(self::VALID_UUID);

		$this->assertSame(Http::STATUS_PRECONDITION_FAILED, $response->getStatus());
	}

	public function testUpdateReturns400OnInvalidStackUuid(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->with('primaryAssetId')->willReturn(self::VALID_ASSET_UUID);
		$this->immichService->expects($this->never())->method('updateStack');

		$response = $this->controller->update(self::INVALID_UUID);

		$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
	}

	/**
	 * @dataProvider invalidUpdatePrimaryAssetIdProvider
	 */
	public function testUpdateReturns400OnInvalidOrNonStringPrimaryAssetId(mixed $primaryAssetId): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->with('primaryAssetId')->willReturn($primaryAssetId);
		$this->immichService->expects($this->never())->method('updateStack');

		$response = $this->controller->update(self::VALID_UUID);

		$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
	}

	public static function invalidUpdatePrimaryAssetIdProvider(): array {
		return [
			'invalid uuid' => [self::INVALID_UUID],
			'empty string' => [''],
			'missing / null' => [null],
			'integer' => [12345],
			'array' => [[self::VALID_ASSET_UUID]],
			'boolean' => [true],
		];
	}

	public function testUpdateReturns200WithUpdatedStack(): void {
		$updated = [
			'id' => self::VALID_UUID,
			'primaryAssetId' => self::VALID_ASSET_UUID,
			'assets' => [],
		];
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->with('primaryAssetId')->willReturn(self::VALID_ASSET_UUID);
		$this->immichService->expects($this->once())
			->method('updateStack')
			->with(self::VALID_UUID, self::VALID_ASSET_UUID)
			->willReturn($updated);

		$response = $this->controller->update(self::VALID_UUID);

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame($updated, $response->getData());
	}

	public function testUpdateReturns403WithMissingPermission(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->with('primaryAssetId')->willReturn(self::VALID_ASSET_UUID);
		$this->immichService->method('updateStack')
			->willThrowException(new ImmichHttpException(403, 'Forbidden'));

		$response = $this->controller->update(self::VALID_UUID);

		$this->assertSame(Http::STATUS_FORBIDDEN, $response->getStatus());
		$this->assertSame('stack.update', $response->getData()['missingPermission']);
	}

	public function testUpdateMaps404And400FromImmich(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->with('primaryAssetId')->willReturn(self::VALID_ASSET_UUID);
		$this->immichService->method('updateStack')
			->willReturnOnConsecutiveCalls(
				$this->throwException(new ImmichHttpException(404, 'Not found')),
				$this->throwException(new ImmichHttpException(400, 'Bad request')),
			);

		$this->assertSame(Http::STATUS_NOT_FOUND, $this->controller->update(self::VALID_UUID)->getStatus());
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller->update(self::VALID_UUID)->getStatus());
	}

	public function testUpdateReturns500AndLogsOnUnexpectedFailure(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->with('primaryAssetId')->willReturn(self::VALID_ASSET_UUID);
		$this->immichService->method('updateStack')
			->willThrowException(new \RuntimeException('Upstream timeout'));
		$this->logger->expects($this->once())->method('error');

		$response = $this->controller->update(self::VALID_UUID);

		$this->assertSame(Http::STATUS_INTERNAL_SERVER_ERROR, $response->getStatus());
	}

	// --- removeAsset() ---

	public function testRemoveAssetReturns412WhenNotConfigured(): void {
		$this->immichService->method('isConfigured')->willReturn(false);

		$response = $this->controller->removeAsset(self::VALID_UUID, self::VALID_ASSET_UUID);

		$this->assertSame(Http::STATUS_PRECONDITION_FAILED, $response->getStatus());
	}

	public function testRemoveAssetReturns400OnInvalidUuids(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->expects($this->never())->method('removeStackAsset');

		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller->removeAsset(self::INVALID_UUID, self::VALID_ASSET_UUID)->getStatus());
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller->removeAsset(self::VALID_UUID, self::INVALID_UUID)->getStatus());
	}

	public function testRemoveAssetReturns200OnSuccess(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->expects($this->once())
			->method('removeStackAsset')
			->with(self::VALID_UUID, self::VALID_ASSET_UUID)
			->willReturn([]);

		$response = $this->controller->removeAsset(self::VALID_UUID, self::VALID_ASSET_UUID);

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame(['success' => true], $response->getData());
	}

	public function testRemoveAssetReturns403WithMissingPermission(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->method('removeStackAsset')
			->willThrowException(new ImmichHttpException(403, 'Forbidden'));

		$response = $this->controller->removeAsset(self::VALID_UUID, self::VALID_ASSET_UUID);

		$this->assertSame(Http::STATUS_FORBIDDEN, $response->getStatus());
		$this->assertSame('stack.update', $response->getData()['missingPermission']);
	}

	public function testRemoveAssetReturns500AndLogsOnUnexpectedFailure(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->method('removeStackAsset')
			->willThrowException(new \RuntimeException('Upstream timeout'));
		$this->logger->expects($this->once())->method('error');

		$response = $this->controller->removeAsset(self::VALID_UUID, self::VALID_ASSET_UUID);

		$this->assertSame(Http::STATUS_INTERNAL_SERVER_ERROR, $response->getStatus());
	}

	// --- destroy() ---

	public function testDestroyReturns412WhenNotConfigured(): void {
		$this->immichService->method('isConfigured')->willReturn(false);

		$response = $this->controller->destroy(self::VALID_UUID);

		$this->assertSame(Http::STATUS_PRECONDITION_FAILED, $response->getStatus());
	}

	public function testDestroyReturns400OnInvalidUuid(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->expects($this->never())->method('deleteStack');

		$response = $this->controller->destroy(self::INVALID_UUID);

		$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
	}

	public function testDestroyReturns200OnSuccess(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->expects($this->once())
			->method('deleteStack')
			->with(self::VALID_UUID)
			->willReturn([]);

		$response = $this->controller->destroy(self::VALID_UUID);

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame(['success' => true], $response->getData());
	}

	public function testDestroyReturns403WithMissingPermission(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->method('deleteStack')
			->willThrowException(new ImmichHttpException(403, 'Forbidden'));

		$response = $this->controller->destroy(self::VALID_UUID);

		$this->assertSame(Http::STATUS_FORBIDDEN, $response->getStatus());
		$this->assertSame('stack.delete', $response->getData()['missingPermission']);
	}

	public function testDestroyReturns500AndLogsOnUnexpectedFailure(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->method('deleteStack')
			->willThrowException(new \RuntimeException('Upstream timeout'));
		$this->logger->expects($this->once())->method('error');

		$response = $this->controller->destroy(self::VALID_UUID);

		$this->assertSame(Http::STATUS_INTERNAL_SERVER_ERROR, $response->getStatus());
	}

	// --- create() ---

	public function testCreateReturns412WhenNotConfigured(): void {
		$this->immichService->method('isConfigured')->willReturn(false);

		$response = $this->controller->create();

		$this->assertSame(Http::STATUS_PRECONDITION_FAILED, $response->getStatus());
	}

	/**
	 * @dataProvider invalidCreateAssetIdsProvider
	 */
	public function testCreateReturns400OnInvalidAssetIds(mixed $assetIds): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->with('assetIds', [])->willReturn($assetIds);
		$this->immichService->expects($this->never())->method('createStack');

		$response = $this->controller->create();

		$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
	}

	public static function invalidCreateAssetIdsProvider(): array {
		return [
			'not an array' => ['not-an-array'],
			'empty array' => [[]],
			'single asset' => [[self::VALID_ASSET_UUID]],
			'duplicate single asset' => [[self::VALID_ASSET_UUID, self::VALID_ASSET_UUID]],
			'invalid uuid element' => [[self::VALID_ASSET_UUID, self::INVALID_UUID]],
			'non-string element' => [[self::VALID_ASSET_UUID, 12345]],
			'too many assets' => [array_fill(0, ImmichService::MAX_BATCH_ASSETS + 1, self::VALID_ASSET_UUID)],
		];
	}

	public function testCreateReturns201PreservingSelectionOrderAndDeduplicating(): void {
		$created = [
			'id' => self::VALID_UUID,
			'primaryAssetId' => self::VALID_ASSET_UUID_2,
			'assets' => [
				['id' => self::VALID_ASSET_UUID_2, 'type' => 'IMAGE'],
				['id' => self::VALID_ASSET_UUID, 'type' => 'IMAGE'],
			],
		];
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')
			->with('assetIds', [])
			->willReturn([self::VALID_ASSET_UUID_2, self::VALID_ASSET_UUID, self::VALID_ASSET_UUID_2]);
		$this->immichService->expects($this->once())
			->method('createStack')
			->with([self::VALID_ASSET_UUID_2, self::VALID_ASSET_UUID])
			->willReturn($created);

		$response = $this->controller->create();

		$this->assertSame(Http::STATUS_CREATED, $response->getStatus());
		$this->assertSame($created, $response->getData());
	}

	public function testCreateReturns403WithMissingPermission(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')
			->with('assetIds', [])
			->willReturn([self::VALID_ASSET_UUID, self::VALID_ASSET_UUID_2]);
		$this->immichService->method('createStack')
			->willThrowException(new ImmichHttpException(403, 'Forbidden'));

		$response = $this->controller->create();

		$this->assertSame(Http::STATUS_FORBIDDEN, $response->getStatus());
		$this->assertSame('stack.create', $response->getData()['missingPermission']);
	}

	public function testCreateMaps400And404And409FromImmich(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')
			->with('assetIds', [])
			->willReturn([self::VALID_ASSET_UUID, self::VALID_ASSET_UUID_2]);
		$this->immichService->method('createStack')
			->willReturnOnConsecutiveCalls(
				$this->throwException(new ImmichHttpException(400, 'Bad request')),
				$this->throwException(new ImmichHttpException(404, 'Not found')),
				$this->throwException(new ImmichHttpException(409, 'Conflict')),
			);

		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller->create()->getStatus());
		$this->assertSame(Http::STATUS_NOT_FOUND, $this->controller->create()->getStatus());
		$this->assertSame(Http::STATUS_CONFLICT, $this->controller->create()->getStatus());
	}

	public function testCreateReturns500AndLogsOnUnexpectedFailure(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')
			->with('assetIds', [])
			->willReturn([self::VALID_ASSET_UUID, self::VALID_ASSET_UUID_2]);
		$this->immichService->method('createStack')
			->willThrowException(new \RuntimeException('Upstream timeout'));
		$this->logger->expects($this->once())->method('error');

		$response = $this->controller->create();

		$this->assertSame(Http::STATUS_INTERNAL_SERVER_ERROR, $response->getStatus());
	}
}
