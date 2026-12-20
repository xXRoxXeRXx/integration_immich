<?php

/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

declare(strict_types=1);

namespace OCA\IntegrationImmich\Tests\Unit\Controller;

use OCA\IntegrationImmich\Controller\TagsController;
use OCA\IntegrationImmich\Service\ImmichHttpException;
use OCA\IntegrationImmich\Service\ImmichService;
use OCP\AppFramework\Http;
use OCP\IRequest;
use PHPUnit\Framework\MockObject\MockObject;
use Psr\Log\LoggerInterface;
use Test\TestCase;

class TagsControllerTest extends TestCase {
	private TagsController $controller;
	private ImmichService&MockObject $immichService;
	private IRequest&MockObject $request;
	private LoggerInterface&MockObject $logger;

	protected function setUp(): void {
		parent::setUp();

		$this->immichService = $this->createMock(ImmichService::class);
		$this->request = $this->createMock(IRequest::class);
		$this->logger = $this->createMock(LoggerInterface::class);

		$this->controller = new TagsController(
			$this->request,
			$this->immichService,
			$this->logger,
		);
	}

	public function testIndexReturns412WhenNotConfigured(): void {
		$this->immichService->method('isConfigured')->willReturn(false);
		$this->immichService->expects($this->never())->method('listTags');

		$response = $this->controller->index();

		$this->assertSame(Http::STATUS_PRECONDITION_FAILED, $response->getStatus());
	}

	public function testIndexReturns200WithTagsAndCapabilities(): void {
		$tags = [
			[
				'id' => 'a1b2c3d4-e5f6-7890-abcd-000000000001',
				'name' => 'Travel',
				'value' => 'Travel',
				'color' => '#3b82f6',
				'parentId' => null,
			],
		];
		$capabilities = [
			'canCreate' => true,
			'canUpdate' => true,
			'canDelete' => false,
			'canTagAssets' => true,
		];

		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->expects($this->once())->method('listTags')->willReturn($tags);
		$this->immichService->expects($this->once())->method('getTagCapabilities')->willReturn($capabilities);

		$response = $this->controller->index();

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame([
			'tags' => $tags,
			'capabilities' => $capabilities,
		], $response->getData());
	}

	public function testIndexReturns403WithMissingPermission(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->method('listTags')
			->willThrowException(new ImmichHttpException(403, 'Forbidden'));

		$response = $this->controller->index();

		$this->assertSame(Http::STATUS_FORBIDDEN, $response->getStatus());
		$this->assertSame('tag.read', $response->getData()['missingPermission']);
	}

	public function testIndexReturns500AndLogsOnUnexpectedFailure(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->method('listTags')
			->willThrowException(new \RuntimeException('Upstream timeout'));
		$this->logger->expects($this->once())->method('error');

		$response = $this->controller->index();

		$this->assertSame(Http::STATUS_INTERNAL_SERVER_ERROR, $response->getStatus());
	}
}
