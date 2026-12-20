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
}
