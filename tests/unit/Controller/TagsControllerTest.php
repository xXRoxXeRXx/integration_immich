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

	public function testUpsertReturns412WhenNotConfigured(): void {
		$this->immichService->method('isConfigured')->willReturn(false);
		$this->immichService->expects($this->never())->method('upsertTags');

		$response = $this->controller->upsert();

		$this->assertSame(Http::STATUS_PRECONDITION_FAILED, $response->getStatus());
	}

	public function testUpsertCreatesHierarchicalTagsAndDeduplicatesNormalizedPaths(): void {
		$upserted = [
			[
				'id' => 'a1b2c3d4-e5f6-7890-abcd-000000000001',
				'name' => 'Travel',
				'value' => 'Travel',
				'color' => null,
				'parentId' => null,
			],
			[
				'id' => 'a1b2c3d4-e5f6-7890-abcd-000000000002',
				'name' => 'Japan',
				'value' => 'Travel/Japan',
				'color' => null,
				'parentId' => 'a1b2c3d4-e5f6-7890-abcd-000000000001',
			],
		];

		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParams')->willReturn([
			'tags' => [' Travel / Japan ', 'Travel/Japan'],
			'_route' => 'integration_immich.tags.upsert',
		]);
		$this->immichService->expects($this->once())
			->method('upsertTags')
			->with(['Travel/Japan'])
			->willReturn($upserted);

		$response = $this->controller->upsert();

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame(['tags' => $upserted], $response->getData());
	}

	public function testUpsertRejectsUnknownFieldsAndInvalidPaths(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->expects($this->never())->method('upsertTags');

		// Unknown field fails closed
		$this->request->method('getParams')->willReturnOnConsecutiveCalls(
			['tags' => ['Travel'], 'extra' => true],
			['tags' => []],
			['tags' => ['Travel//Japan']],
			['tags' => ['/Leading']],
			['tags' => ['Trailing/']],
			['tags' => ["Bad\nChar"]],
		);

		for ($i = 0; $i < 6; $i++) {
			$response = $this->controller->upsert();
			$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus(), 'Case ' . $i);
		}
	}

	public function testUpsertReturns403WithTagCreateMissingPermission(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParams')->willReturn(['tags' => ['Travel']]);
		$this->immichService->method('upsertTags')
			->willThrowException(new ImmichHttpException(403, 'Forbidden'));

		$response = $this->controller->upsert();

		$this->assertSame(Http::STATUS_FORBIDDEN, $response->getStatus());
		$this->assertSame('tag.create', $response->getData()['missingPermission']);
	}

	public function testUpdateValidatesUuidAndFieldsAndDelegates(): void {
		$id = 'a1b2c3d4-e5f6-7890-abcd-000000000002';
		$updated = [
			'id' => $id,
			'name' => 'Kyoto',
			'value' => 'Travel/Kyoto',
			'color' => '#3b82f6',
			'parentId' => 'a1b2c3d4-e5f6-7890-abcd-000000000001',
		];

		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParams')->willReturn([
			'id' => $id,
			'name' => '  Kyoto  ',
			'color' => '#3B82F6',
			'_route' => 'integration_immich.tags.update',
		]);
		$this->immichService->expects($this->once())
			->method('updateTag')
			->with($id, ['name' => 'Kyoto', 'color' => '#3b82f6'])
			->willReturn($updated);

		$response = $this->controller->update($id);

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame($updated, $response->getData());
	}

	public function testUpdateAllowsClearingColorWithEmptyStringOrNull(): void {
		$id = 'a1b2c3d4-e5f6-7890-abcd-000000000002';
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParams')->willReturnOnConsecutiveCalls(
			['color' => ''],
			['color' => null],
		);
		$this->immichService->expects($this->exactly(2))
			->method('updateTag')
			->with($id, ['color' => null])
			->willReturn([
				'id' => $id,
				'name' => 'Japan',
				'value' => 'Travel/Japan',
				'color' => null,
				'parentId' => null,
			]);

		$this->assertSame(Http::STATUS_OK, $this->controller->update($id)->getStatus());
		$this->assertSame(Http::STATUS_OK, $this->controller->update($id)->getStatus());
	}

	public function testUpdateRejectsInvalidUuidUnknownFieldsInvalidNameAndInvalidColor(): void {
		$id = 'a1b2c3d4-e5f6-7890-abcd-000000000002';
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->expects($this->never())->method('updateTag');

		// Invalid UUID
		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller->update('not-a-uuid')->getStatus());

		$this->request->method('getParams')->willReturnOnConsecutiveCalls(
			['name' => 'Kyoto', 'parentId' => 'a1b2c3d4-e5f6-7890-abcd-000000000001'], // unknown field
			[], // empty payload
			['name' => '   '], // empty name
			['name' => 'Travel/Kyoto'], // slash not allowed in segment name
			['color' => '#fff'], // 3-digit hex rejected
			['color' => 'red'], // named color rejected
			['color' => '#12345g'], // non-hex char rejected
		);

		for ($i = 0; $i < 7; $i++) {
			$response = $this->controller->update($id);
			$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus(), 'Case ' . $i);
		}
	}

	public function testUpdateReturns403WithTagUpdateMissingPermission(): void {
		$id = 'a1b2c3d4-e5f6-7890-abcd-000000000002';
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParams')->willReturn(['name' => 'Kyoto']);
		$this->immichService->method('updateTag')
			->willThrowException(new ImmichHttpException(403, 'Forbidden'));

		$response = $this->controller->update($id);

		$this->assertSame(Http::STATUS_FORBIDDEN, $response->getStatus());
		$this->assertSame('tag.update', $response->getData()['missingPermission']);
	}

	public function testDestroyValidatesUuidAndDeletesTag(): void {
		$id = 'a1b2c3d4-e5f6-7890-abcd-000000000002';
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->expects($this->once())->method('deleteTag')->with($id);

		$response = $this->controller->destroy($id);

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame(['deleted' => true, 'id' => $id], $response->getData());
	}

	public function testDestroyRejectsInvalidUuid(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->expects($this->never())->method('deleteTag');

		$response = $this->controller->destroy('invalid-id');

		$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus());
	}

	public function testDestroyReturns403WithTagDeleteMissingPermissionAnd404WhenMissing(): void {
		$id = 'a1b2c3d4-e5f6-7890-abcd-000000000002';
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->method('deleteTag')->will(
			$this->onConsecutiveCalls(
				$this->throwException(new ImmichHttpException(403, 'Forbidden')),
				$this->throwException(new ImmichHttpException(404, 'Not found')),
			)
		);

		$forbidden = $this->controller->destroy($id);
		$this->assertSame(Http::STATUS_FORBIDDEN, $forbidden->getStatus());
		$this->assertSame('tag.delete', $forbidden->getData()['missingPermission']);

		$notFound = $this->controller->destroy($id);
		$this->assertSame(Http::STATUS_NOT_FOUND, $notFound->getStatus());
	}

	public function testTagAssetsReturns412WhenNotConfigured(): void {
		$this->immichService->method('isConfigured')->willReturn(false);

		$response = $this->controller->tagAssets();

		$this->assertSame(Http::STATUS_PRECONDITION_FAILED, $response->getStatus());
	}

	public function testTagAssetsValidatesUuidsDeduplicatesAndDelegates(): void {
		$tag1 = 'a1b2c3d4-e5f6-7890-abcd-000000000001';
		$asset1 = '11111111-2222-3333-4444-555555555551';
		$expected = [['id' => $asset1, 'success' => true]];

		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParams')->willReturn([
			'tagIds' => [$tag1, $tag1],
			'assetIds' => [$asset1, $asset1],
			'_route' => 'integration_immich.tags.tagAssets',
		]);
		$this->immichService->expects($this->once())
			->method('tagAssets')
			->with([$tag1], [$asset1])
			->willReturn($expected);

		$response = $this->controller->tagAssets();

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame($expected, $response->getData());
	}

	public function testTagAssetsRejectsUnknownFieldsInvalidUuidsAndBatchLimit(): void {
		$tag1 = 'a1b2c3d4-e5f6-7890-abcd-000000000001';
		$asset1 = '11111111-2222-3333-4444-555555555551';
		$tooMany = array_fill(0, ImmichService::MAX_BATCH_ASSETS + 1, $asset1);

		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->expects($this->never())->method('tagAssets');
		$this->request->method('getParams')->willReturnOnConsecutiveCalls(
			['tagIds' => [$tag1], 'assetIds' => [$asset1], 'extra' => true],
			['tagIds' => [], 'assetIds' => [$asset1]],
			['tagIds' => ['not-a-uuid'], 'assetIds' => [$asset1]],
			['tagIds' => [$tag1], 'assetIds' => []],
			['tagIds' => [$tag1], 'assetIds' => ['bad-asset-id']],
			['tagIds' => [$tag1], 'assetIds' => $tooMany],
		);

		for ($i = 0; $i < 6; $i++) {
			$response = $this->controller->tagAssets();
			$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus(), 'Case ' . $i);
		}
	}

	public function testTagAssetsReturns403WithTagAssetMissingPermission(): void {
		$tag1 = 'a1b2c3d4-e5f6-7890-abcd-000000000001';
		$asset1 = '11111111-2222-3333-4444-555555555551';

		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParams')->willReturn(['tagIds' => [$tag1], 'assetIds' => [$asset1]]);
		$this->immichService->method('tagAssets')
			->willThrowException(new ImmichHttpException(403, 'Forbidden'));

		$response = $this->controller->tagAssets();

		$this->assertSame(Http::STATUS_FORBIDDEN, $response->getStatus());
		$this->assertSame('tag.asset', $response->getData()['missingPermission']);
	}

	public function testUntagAssetsValidatesUuidsDeduplicatesAndDelegates(): void {
		$tag1 = 'a1b2c3d4-e5f6-7890-abcd-000000000001';
		$asset1 = '11111111-2222-3333-4444-555555555551';
		$expected = [['id' => $asset1, 'success' => true]];

		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParams')->willReturn([
			'assetIds' => [$asset1, $asset1],
			'id' => $tag1,
			'_route' => 'integration_immich.tags.untagAssets',
		]);
		$this->immichService->expects($this->once())
			->method('untagAssets')
			->with($tag1, [$asset1])
			->willReturn($expected);

		$response = $this->controller->untagAssets($tag1);

		$this->assertSame(Http::STATUS_OK, $response->getStatus());
		$this->assertSame($expected, $response->getData());
	}

	public function testUntagAssetsRejectsInvalidTagIdUnknownFieldsAndInvalidAssetIds(): void {
		$tag1 = 'a1b2c3d4-e5f6-7890-abcd-000000000001';
		$asset1 = '11111111-2222-3333-4444-555555555551';

		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->expects($this->never())->method('untagAssets');

		$this->assertSame(Http::STATUS_BAD_REQUEST, $this->controller->untagAssets('invalid-tag')->getStatus());

		$this->request->method('getParams')->willReturnOnConsecutiveCalls(
			['assetIds' => [$asset1], 'unexpected' => 1],
			['assetIds' => []],
			['assetIds' => ['not-a-uuid']],
		);

		for ($i = 0; $i < 3; $i++) {
			$response = $this->controller->untagAssets($tag1);
			$this->assertSame(Http::STATUS_BAD_REQUEST, $response->getStatus(), 'Case ' . $i);
		}
	}

	public function testUntagAssetsReturns403And500WithErrorLogging(): void {
		$tag1 = 'a1b2c3d4-e5f6-7890-abcd-000000000001';
		$asset1 = '11111111-2222-3333-4444-555555555551';

		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParams')->willReturn(['assetIds' => [$asset1]]);
		$this->immichService->method('untagAssets')->will(
			$this->onConsecutiveCalls(
				$this->throwException(new ImmichHttpException(403, 'Forbidden')),
				$this->throwException(new \RuntimeException('Network timeout')),
			)
		);
		$this->logger->expects($this->once())->method('error');

		$forbidden = $this->controller->untagAssets($tag1);
		$this->assertSame(Http::STATUS_FORBIDDEN, $forbidden->getStatus());
		$this->assertSame('tag.asset', $forbidden->getData()['missingPermission']);

		$serverError = $this->controller->untagAssets($tag1);
		$this->assertSame(Http::STATUS_INTERNAL_SERVER_ERROR, $serverError->getStatus());
	}
}
