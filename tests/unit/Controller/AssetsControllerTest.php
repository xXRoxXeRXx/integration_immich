<?php

declare(strict_types=1);

namespace OCA\IntegrationImmich\Tests\Unit\Controller;

use OCA\IntegrationImmich\Controller\AssetsController;
use OCA\IntegrationImmich\Service\ImmichHttpException;
use OCA\IntegrationImmich\Service\ImmichService;
use OCA\IntegrationImmich\Service\LockedSession;
use OCA\IntegrationImmich\Service\SearchFolderStore;
use OCA\IntegrationImmich\Service\SearchNotSupportedException;
use OCP\AppFramework\Http;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\Files\IUserFolder;
use OCP\IRequest;
use PHPUnit\Framework\MockObject\MockObject;
use Psr\Log\LoggerInterface;
use Test\TestCase;

class AssetsControllerTest extends TestCase {

	private AssetsController $controller;
	private ImmichService&MockObject $immichService;
	private IRequest&MockObject $request;
	private LoggerInterface&MockObject $logger;
	private LockedSession&MockObject $lockedSession;

	protected function setUp(): void {
		parent::setUp();

		$this->immichService = $this->createMock(ImmichService::class);
		$this->request = $this->createMock(IRequest::class);
		$this->logger = $this->createMock(LoggerInterface::class);
		$this->lockedSession = $this->createMock(LockedSession::class);

		$this->controller = new AssetsController(
			$this->request,
			$this->immichService,
			$this->createMock(IRootFolder::class),
			'testuser',
			$this->logger,
			$this->lockedSession,
		);
	}

	// --- timeline() ---

	public function testTimelineReturns412WhenNotConfigured(): void {
		$this->immichService->method('isConfigured')->willReturn(false);

		$response = $this->controller->timeline();

		$this->assertEquals(Http::STATUS_PRECONDITION_FAILED, $response->getStatus());
		$this->assertArrayHasKey('error', $response->getData());
	}

	public function testTimelineReturnsBuckets(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnMap([
			['timeBucket', null, null],
			['size', 'MONTH', 'MONTH'],
			['personId', null, null],
			['assetType', null, null],
			['isFavorite', null, null],
		]);
		$this->immichService->method('getTimelineBuckets')->willReturn([['count' => 5]]);

		$response = $this->controller->timeline();

		$this->assertEquals(Http::STATUS_OK, $response->getStatus());
		$this->assertIsArray($response->getData());
	}

	public function testTimelineForwardsPartnerTimelineUserId(): void {
		$userId = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnMap([
			['timeBucket', null, null],
			['size', 'MONTH', 'MONTH'],
			['personId', null, null],
			['albumId', null, null],
			['assetType', null, null],
			['userId', null, $userId],
			['withPartners', null, null],
			['isFavorite', null, null],
		]);
		$this->immichService->expects($this->once())
			->method('getTimelineBuckets')
			->with('MONTH', null, null, null, false, $userId, false)
			->willReturn([]);

		$response = $this->controller->timeline();

		$this->assertEquals(Http::STATUS_OK, $response->getStatus());
	}

	public function testTimelineReturns400ForInvalidUserId(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnMap([
			['timeBucket', null, null],
			['size', 'MONTH', 'MONTH'],
			['personId', null, null],
			['albumId', null, null],
			['assetType', null, null],
			['userId', null, 'not-a-uuid'],
		]);

		$response = $this->controller->timeline();

		$this->assertEquals(Http::STATUS_BAD_REQUEST, $response->getStatus());
	}

	/** @return array<string, array{string, string}> */
	public static function invalidTimelineIds(): array {
		return [
			'person' => ['personId', 'not-a-uuid'],
			'album' => ['albumId', '../albums'],
		];
	}

	/** @dataProvider invalidTimelineIds */
	public function testTimelineReturns400ForAnInvalidPersonOrAlbumId(string $param, string $value): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnCallback(
			static fn (string $name, $default = null) => $name === $param ? $value : $default
		);
		$this->immichService->expects($this->never())->method('getTimelineBuckets');

		$response = $this->controller->timeline();

		$this->assertEquals(Http::STATUS_BAD_REQUEST, $response->getStatus());
	}

	public function testPartnersReturnsList(): void {
		$partners = [['id' => 'a1b2c3d4-e5f6-7890-abcd-ef1234567890', 'name' => 'Partner']];
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->expects($this->once())->method('getPartners')->willReturn($partners);

		$response = $this->controller->partners();

		$this->assertEquals(Http::STATUS_OK, $response->getStatus());
		$this->assertSame($partners, $response->getData());
	}

	public function testMemoriesReturnsTheMemoriesOfTheDay(): void {
		$memories = [['id' => 'm1', 'type' => 'on_this_day', 'data' => ['year' => 2021], 'assets' => []]];
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnMap([['date', null, '2026-12-17']]);
		$this->immichService->expects($this->once())->method('getMemories')->with('2026-12-17')->willReturn($memories);

		$response = $this->controller->memories();

		$this->assertEquals(Http::STATUS_OK, $response->getStatus());
		$this->assertSame($memories, $response->getData());
	}

	/** @return array<string, array{0: mixed}> */
	public static function invalidMemoryDatesProvider(): array {
		return [
			'missing' => [null],
			'with a time' => ['2026-12-17T00:00:00.000Z'],
			'no such day' => ['2026-02-30'],
			'trailing newline' => ["2026-12-17\n"],
			'array' => [['2026-12-17']],
		];
	}

	/** @dataProvider invalidMemoryDatesProvider */
	public function testMemoriesRejectsAnInvalidDate(mixed $date): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnMap([['date', null, $date]]);
		$this->immichService->expects($this->never())->method('getMemories');

		$this->assertEquals(Http::STATUS_BAD_REQUEST, $this->controller->memories()->getStatus());
	}

	public function testMemoriesTellsAMissingPermission(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnMap([['date', null, '2026-12-17']]);
		$this->immichService->method('getMemories')->willThrowException(new ImmichHttpException(403));

		$this->assertEquals(Http::STATUS_FORBIDDEN, $this->controller->memories()->getStatus());
	}

	public function testTimelineFiltersImageAssets(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnMap([
			['timeBucket', null, '2024-01-01T00:00:00.000Z'],
			['size', 'MONTH', 'MONTH'],
			['personId', null, null],
			['assetType', null, 'IMAGE'],
			['isFavorite', null, null],
		]);

		$assets = [
			['id' => 'uuid-1', 'isImage' => true],
			['id' => 'uuid-2', 'isImage' => false],
			['id' => 'uuid-3', 'isImage' => true],
		];
		$this->immichService->method('getTimelineBucket')->willReturn($assets);

		$response = $this->controller->timeline();
		$data = $response->getData();

		$this->assertCount(2, $data);
		$this->assertTrue($data[0]['isImage']);
		$this->assertTrue($data[1]['isImage']);
	}

	public function testTimelineFiltersVideoAssets(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnMap([
			['timeBucket', null, '2024-01-01T00:00:00.000Z'],
			['size', 'MONTH', 'MONTH'],
			['personId', null, null],
			['assetType', null, 'VIDEO'],
			['isFavorite', null, null],
		]);

		$assets = [
			['id' => 'uuid-1', 'isImage' => true],
			['id' => 'uuid-2', 'isImage' => false],
		];
		$this->immichService->method('getTimelineBucket')->willReturn($assets);

		$response = $this->controller->timeline();
		$data = $response->getData();

		$this->assertCount(1, $data);
		$this->assertFalse($data[0]['isImage']);
	}

	// --- update() ---

	public function testUpdateReturns412WhenNotConfigured(): void {
		$this->immichService->method('isConfigured')->willReturn(false);

		$response = $this->controller->update('some-id');

		$this->assertEquals(Http::STATUS_PRECONDITION_FAILED, $response->getStatus());
	}

	public function testUpdateReturns400OnInvalidUuid(): void {
		$this->immichService->method('isConfigured')->willReturn(true);

		$response = $this->controller->update('not-a-valid-uuid');

		$this->assertEquals(Http::STATUS_BAD_REQUEST, $response->getStatus());
		$this->assertArrayHasKey('error', $response->getData());
	}

	public function testUpdateReturns400WhenNoValidFields(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParams')->willReturn(['unknownField' => 'value']);

		$response = $this->controller->update('a1b2c3d4-e5f6-7890-abcd-ef1234567890');

		$this->assertEquals(Http::STATUS_BAD_REQUEST, $response->getStatus());
	}

	public function testUpdateSucceedsWithValidFields(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParams')->willReturn(['isFavorite' => true]);
		$this->immichService->method('updateAsset')->willReturn(['id' => 'a1b2c3d4-e5f6-7890-abcd-ef1234567890']);

		$response = $this->controller->update('a1b2c3d4-e5f6-7890-abcd-ef1234567890');

		$this->assertEquals(Http::STATUS_OK, $response->getStatus());
	}

	/** @dataProvider invalidUpdateFieldsProvider */
	public function testUpdateReturns400ForInvalidFieldValues(array $params): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParams')->willReturn($params);
		$this->immichService->expects($this->never())->method('updateAsset');

		$response = $this->controller->update('a1b2c3d4-e5f6-7890-abcd-ef1234567890');

		$this->assertEquals(Http::STATUS_BAD_REQUEST, $response->getStatus());
	}

	public static function invalidUpdateFieldsProvider(): array {
		return [
			'non-bool isFavorite' => [['isFavorite' => 'true']],
			'non-bool isArchived' => [['isArchived' => 1]],
			'non-string description' => [['description' => ['text']]],
			'too long description' => [['description' => str_repeat('a', 5001)]],
		];
	}

	public function testBatchEndpointsRejectTooManyAssetIds(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$uuid = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
		$this->request->method('getParam')->willReturnCallback(static fn (string $key, $default = null) => match ($key) {
			'assetIds' => array_fill(0, ImmichService::MAX_BATCH_ASSETS + 1, $uuid),
			'visibility' => 'archive',
			'path' => '/Photos',
			default => $default,
		});

		$this->assertEquals(Http::STATUS_BAD_REQUEST, $this->controller->downloadAssets()->getStatus());
		$this->assertEquals(Http::STATUS_BAD_REQUEST, $this->controller->deleteAssets()->getStatus());
		$this->assertEquals(Http::STATUS_BAD_REQUEST, $this->controller->restoreTrash()->getStatus());
		$this->assertEquals(Http::STATUS_BAD_REQUEST, $this->controller->visibility()->getStatus());
		$this->assertEquals(Http::STATUS_BAD_REQUEST, $this->controller->saveToNextcloud()->getStatus());
	}

	public function testDownloadRejectsMoreThanMaxDownloadAssets(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$uuid = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
		$this->request->method('getParam')->willReturnCallback(static fn (string $key, $default = null) => match ($key) {
			'assetIds' => array_fill(0, ImmichService::MAX_DOWNLOAD_ASSETS + 1, $uuid),
			default => $default,
		});
		$this->immichService->expects($this->never())->method('downloadArchive');

		$this->assertEquals(Http::STATUS_BAD_REQUEST, $this->controller->downloadAssets()->getStatus());
	}

	// --- timeline(visibility) ---

	public function testTimelineForwardsArchiveVisibility(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnMap([
			['timeBucket', null, null],
			['size', 'MONTH', 'MONTH'],
			['visibility', null, 'archive'],
		]);
		$this->immichService->expects($this->once())
			->method('getTimelineBuckets')
			->with('MONTH', null, null, null, false, null, false, 'archive')
			->willReturn([['count' => 2]]);

		$response = $this->controller->timeline();

		$this->assertEquals(Http::STATUS_OK, $response->getStatus());
	}

	public function testTimelineIgnoresUnknownVisibility(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnMap([
			['timeBucket', null, null],
			['size', 'MONTH', 'MONTH'],
			['visibility', null, 'hidden'],
		]);
		$this->immichService->expects($this->once())
			->method('getTimelineBuckets')
			->with('MONTH', null, null, null, false, null, false, 'timeline')
			->willReturn([]);

		$this->controller->timeline();
	}

	public function testAlbumTimelineIncludesArchivedAssets(): void {
		$albumId = 'c3d4e5f6-a7b8-9012-cdef-123456789012';
		$timeBucket = null;
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnCallback(
			static function (string $key, mixed $default = null) use ($albumId, &$timeBucket): mixed {
				return ['albumId' => $albumId, 'timeBucket' => $timeBucket][$key] ?? $default;
			}
		);
		$this->immichService->expects($this->once())
			->method('getTimelineBuckets')
			->with('MONTH', null, $albumId, null, false, null, false, null)
			->willReturn([]);
		$this->immichService->expects($this->once())
			->method('getTimelineBucket')
			->with('2026-01-01', 'MONTH', null, $albumId, null, false, null, false, null)
			->willReturn([]);

		$this->controller->timeline();
		$timeBucket = '2026-01-01';
		$this->controller->timeline();
	}

	public function testTrashTimelineIncludesArchivedAssets(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnCallback(
			static fn (string $key, mixed $default = null): mixed => $key === 'isTrashed' ? 'true' : $default
		);
		$this->immichService->expects($this->once())
			->method('getTimelineBuckets')
			->with('MONTH', null, null, null, false, null, false, null, true)
			->willReturn([]);

		$this->controller->timeline();
	}

	// --- restoreTrash() ---

	private function restoreTrashWith(array $params): \OCP\AppFramework\Http\JSONResponse {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnCallback(
			static fn (string $key, mixed $default = null): mixed => $params[$key] ?? $default
		);
		return $this->controller->restoreTrash();
	}

	public function testRestoreTrashRestoresTheGivenAssets(): void {
		$id = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
		$this->immichService->expects($this->once())->method('restoreAssets')->with([$id])->willReturn(['count' => 1]);
		$this->immichService->expects($this->never())->method('restoreAllTrash');

		$this->assertSame(['count' => 1], $this->restoreTrashWith(['assetIds' => [$id]])->getData());
	}

	public function testRestoreTrashRestoresEverythingOnlyWhenAsked(): void {
		$this->immichService->expects($this->once())->method('restoreAllTrash')->willReturn(['count' => 5]);

		$this->assertSame(['count' => 5], $this->restoreTrashWith(['all' => true])->getData());
	}

	#[\PHPUnit\Framework\Attributes\DataProvider('invalidRestoreParams')]
	public function testRestoreTrashRejectsInvalidRequests(array $params): void {
		$this->immichService->expects($this->never())->method('restoreAllTrash');
		$this->immichService->expects($this->never())->method('restoreAssets');

		$this->assertEquals(Http::STATUS_BAD_REQUEST, $this->restoreTrashWith($params)->getStatus());
	}

	public static function invalidRestoreParams(): array {
		return [
			'nothing' => [[]],
			'empty list' => [['assetIds' => []]],
			'no list' => [['assetIds' => 'x']],
			'invalid id' => [['assetIds' => ['x']]],
			'nested id' => [['assetIds' => [['x']]]],
		];
	}

	// --- visibility() ---

	public function testVisibilityReturns412WhenNotConfigured(): void {
		$this->immichService->method('isConfigured')->willReturn(false);

		$response = $this->controller->visibility();

		$this->assertEquals(Http::STATUS_PRECONDITION_FAILED, $response->getStatus());
	}

	public function testVisibilityReturns400WithoutAssets(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnMap([
			['assetIds', [], []],
			['visibility', '', 'archive'],
		]);

		$response = $this->controller->visibility();

		$this->assertEquals(Http::STATUS_BAD_REQUEST, $response->getStatus());
	}

	public function testVisibilityReturns400OnInvalidUuid(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnMap([
			['assetIds', [], ['not-a-uuid']],
			['visibility', '', 'archive'],
		]);
		$this->immichService->expects($this->never())->method('setAssetsVisibility');

		$response = $this->controller->visibility();

		$this->assertEquals(Http::STATUS_BAD_REQUEST, $response->getStatus());
	}

	public function testVisibilityReturns400OnUnknownVisibility(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnMap([
			['assetIds', [], ['a1b2c3d4-e5f6-7890-abcd-ef1234567890']],
			['visibility', '', 'hidden'],
		]);
		$this->immichService->expects($this->never())->method('setAssetsVisibility');

		$response = $this->controller->visibility();

		$this->assertEquals(Http::STATUS_BAD_REQUEST, $response->getStatus());
	}

	public function testVisibilityMovesAssetsToLockedFolder(): void {
		$ids = ['a1b2c3d4-e5f6-7890-abcd-ef1234567890', 'b1b2c3d4-e5f6-7890-abcd-ef1234567890'];
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnMap([
			['assetIds', [], $ids],
			['visibility', '', 'locked'],
		]);
		$this->immichService->expects($this->once())
			->method('setAssetsVisibility')
			->with($ids, 'locked');

		$response = $this->controller->visibility();

		$this->assertEquals(Http::STATUS_OK, $response->getStatus());
	}

	// --- the Locked Folder ---

	public function testLockedRequestWithoutSignInIsLocked(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnMap([['locked', null, '1']]);
		$this->lockedSession->method('token')->willReturn(null);

		$response = $this->controller->thumbnail('a1b2c3d4-e5f6-7890-abcd-ef1234567890');

		$this->assertEquals(Http::STATUS_LOCKED, $response->getStatus());
		$this->assertTrue($response->getData()['locked']);
	}

	public function testLockedTimelineUsesTheSession(): void {
		$session = $this->createMock(ImmichService::class);
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->method('getServerUrl')->willReturn('https://photos.example.com');
		$this->immichService->method('withSession')->with('token')->willReturn($session);
		$this->immichService->expects($this->never())->method('getTimelineBuckets');
		$this->lockedSession->method('token')->with('https://photos.example.com')->willReturn('token');
		$this->request->method('getParam')->willReturnMap([
			['locked', null, '1'],
			['timeBucket', null, null],
			['size', 'MONTH', 'MONTH'],
			['visibility', null, 'locked'],
		]);
		$session->expects($this->once())
			->method('getTimelineBuckets')
			->with('MONTH', null, null, null, false, null, false, 'locked')
			->willReturn([['count' => 1]]);

		$response = $this->controller->timeline();

		$this->assertEquals(Http::STATUS_OK, $response->getStatus());
	}

	public function testLockedVisibilityNeedsTheLockedRequest(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnMap([
			['timeBucket', null, null],
			['size', 'MONTH', 'MONTH'],
			['visibility', null, 'locked'],
		]);
		$this->immichService->expects($this->once())
			->method('getTimelineBuckets')
			->with('MONTH', null, null, null, false, null, false, 'timeline')
			->willReturn([]);

		$this->controller->timeline();
	}

	public function testExpiredPinAnswersLocked(): void {
		$session = $this->createMock(ImmichService::class);
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->method('withSession')->willReturn($session);
		$this->lockedSession->method('token')->willReturn('token');
		$this->request->method('getParam')->willReturnMap([['locked', null, '1']]);
		$session->method('getAssetThumbnail')->willThrowException(new ImmichHttpException(401, 'Elevated permission is required'));

		$response = $this->controller->thumbnail('a1b2c3d4-e5f6-7890-abcd-ef1234567890');

		$this->assertEquals(Http::STATUS_LOCKED, $response->getStatus());
	}

	public function testLockedThumbnailIsNotCached(): void {
		$session = $this->createMock(ImmichService::class);
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->method('withSession')->willReturn($session);
		$this->lockedSession->method('token')->willReturn('token');
		$this->request->method('getParam')->willReturnMap([['locked', null, '1'], ['size', 'thumbnail', 'thumbnail']]);
		$session->method('getAssetThumbnail')->willReturn(['body' => 'jpeg', 'contentType' => 'image/jpeg']);

		$response = $this->controller->thumbnail('a1b2c3d4-e5f6-7890-abcd-ef1234567890');

		$this->assertEquals(Http::STATUS_OK, $response->getStatus());
		$this->assertStringNotContainsString('max-age=3600', $response->getHeaders()['Cache-Control'] ?? '');
	}

	public function testLockedVideoAnswersLockedWhenThePinLapsed(): void {
		$session = $this->createMock(ImmichService::class);
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->method('withSession')->willReturn($session);
		$this->lockedSession->method('token')->willReturn('token');
		$this->request->method('getParam')->willReturnMap([['locked', null, '1']]);
		$this->request->method('getHeader')->willReturn('');
		$session->method('getVideoStream')->willReturn([
			'body' => '', 'statusCode' => 401, 'contentType' => 'application/json',
			'contentLength' => '', 'contentRange' => '', 'acceptRanges' => '',
		]);

		$response = $this->controller->videoStream('a1b2c3d4-e5f6-7890-abcd-ef1234567890');

		$this->assertEquals(Http::STATUS_LOCKED, $response->getStatus());
		$this->assertTrue($response->getData()['locked']);
	}

	public function testVideoPassesOnUnauthorizedOutsideTheLockedFolder(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getHeader')->willReturn('');
		$this->immichService->method('getVideoStream')->willReturn([
			'body' => '', 'statusCode' => 401, 'contentType' => 'application/json',
			'contentLength' => '', 'contentRange' => '', 'acceptRanges' => '',
		]);

		$response = $this->controller->videoStream('a1b2c3d4-e5f6-7890-abcd-ef1234567890');

		$this->assertEquals(Http::STATUS_UNAUTHORIZED, $response->getStatus());
	}

	/** @return list<array{string, string}> */
	public static function videoContentTypes(): array {
		return [
			['video/mp4', 'video/mp4'],
			['video/quicktime', 'video/quicktime'],
			['video/webm; codecs="vp9"', 'video/webm'],
			['text/html', 'video/mp4'],
			['image/svg+xml', 'video/mp4'],
			['', 'video/mp4'],
		];
	}

	/** @dataProvider videoContentTypes */
	public function testVideoIsServedInlineOnlyAsAVideoType(string $upstream, string $served): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getHeader')->willReturn('');
		$this->immichService->method('getVideoStream')->willReturn([
			'body' => '', 'statusCode' => 200, 'contentType' => $upstream,
			'contentLength' => '', 'contentRange' => '', 'acceptRanges' => '',
		]);

		$response = $this->controller->videoStream('a1b2c3d4-e5f6-7890-abcd-ef1234567890');

		$this->assertSame($served, $response->getHeaders()['Content-Type']);
		$this->assertSame('inline', $response->getHeaders()['Content-Disposition']);
	}

	// --- saveToNextcloud() ---

	/** A controller whose user folder holds the folder "Photos", which takes the new files. */
	private function saveController(Folder&MockObject $target): AssetsController {
		// Nextcloud 36 declares the user folder an IUserFolder (a Folder); older versions a Folder.
		$userFolder = $this->createMock(interface_exists(IUserFolder::class) ? IUserFolder::class : Folder::class);
		$userFolder->method('get')->with('Photos')->willReturn($target);
		$rootFolder = $this->createMock(IRootFolder::class);
		$rootFolder->method('getUserFolder')->willReturn($userFolder);
		return new AssetsController(
			$this->request,
			$this->immichService,
			$rootFolder,
			'testuser',
			$this->logger,
			$this->lockedSession,
		);
	}

	public function testLockedSaveStopsWhenThePinLapsedAndNamesWhatWasSaved(): void {
		$first = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
		$second = 'b1b2c3d4-e5f6-7890-abcd-ef1234567890';
		$third = 'c1b2c3d4-e5f6-7890-abcd-ef1234567890';
		$session = $this->createMock(ImmichService::class);
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->method('withSession')->willReturn($session);
		$this->lockedSession->method('token')->willReturn('token');
		$this->request->method('getParam')->willReturnMap([
			['locked', null, '1'],
			['assetIds', [], [$first, $second, $third]],
			['path', '', 'Photos'],
		]);
		$session->method('getAsset')->willReturnCallback(static function (string $id) use ($second): array {
			if ($id === $second) {
				throw new ImmichHttpException(401, 'Elevated permission is required');
			}
			return ['originalFileName' => $id . '.jpg'];
		});
		$session->method('getAssetOriginal')->willReturn(['body' => 'jpeg']);
		$target = $this->createMock(Folder::class);
		$target->method('nodeExists')->willReturn(false);
		// Only the first file is written; the third is not tried once the session is locked.
		$target->expects($this->once())->method('newFile')->with($first . '.jpg')
			->willReturn($this->createMock(File::class));

		$response = $this->saveController($target)->saveToNextcloud();

		$this->assertEquals(Http::STATUS_LOCKED, $response->getStatus());
		$data = $response->getData();
		$this->assertTrue($data['locked']);
		$this->assertSame(1, $data['saved']);
		$this->assertSame([$first], $data['savedIds']);
	}

	public function testSaveCountsOtherFailuresAndGoesOn(): void {
		$first = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
		$second = 'b1b2c3d4-e5f6-7890-abcd-ef1234567890';
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnMap([
			['assetIds', [], [$first, $second]],
			['path', '', 'Photos'],
		]);
		$this->immichService->method('getAsset')->willReturnCallback(static function (string $id) use ($first): array {
			if ($id === $first) {
				throw new ImmichHttpException(401);
			}
			return ['originalFileName' => $id . '.jpg'];
		});
		$this->immichService->method('getAssetOriginal')->willReturn(['body' => 'jpeg']);
		$target = $this->createMock(Folder::class);
		$target->method('nodeExists')->willReturn(false);
		$target->method('newFile')->willReturn($this->createMock(File::class));

		$response = $this->saveController($target)->saveToNextcloud();

		$this->assertEquals(Http::STATUS_OK, $response->getStatus());
		$data = $response->getData();
		$this->assertSame(1, $data['saved']);
		$this->assertSame([$second], $data['savedIds']);
		$this->assertSame(1, $data['failed']);
	}

	/** @return list<array{mixed}> */
	public static function invalidSaveAssetIds(): array {
		return [
			['../users/me'],
			['a1b2c3d4-e5f6-7890-abcd-ef1234567890/../../users/me'],
			['a1b2c3d4-e5f6-7890-abcd-ef1234567890?x=1'],
			[123],
			[['nested']],
		];
	}

	/** @dataProvider invalidSaveAssetIds */
	public function testSaveRefusesAnIdThatIsNotAUuid(mixed $badId): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnMap([
			['assetIds', [], ['a1b2c3d4-e5f6-7890-abcd-ef1234567890', $badId]],
			['path', '', 'Photos'],
		]);
		$this->immichService->expects($this->never())->method('getAsset');
		$this->immichService->expects($this->never())->method('getAssetOriginal');
		$target = $this->createMock(Folder::class);
		$target->expects($this->never())->method('newFile');

		$response = $this->saveController($target)->saveToNextcloud();

		$this->assertEquals(Http::STATUS_BAD_REQUEST, $response->getStatus());
	}

	// --- searchLocation() ---

	public function testSearchLocationReturns412WhenNotConfigured(): void {
		$this->immichService->method('isConfigured')->willReturn(false);

		$response = $this->controller->searchLocation();

		$this->assertEquals(Http::STATUS_PRECONDITION_FAILED, $response->getStatus());
		$this->assertArrayHasKey('error', $response->getData());
	}

	public function testSearchLocationReturns400WhenFieldMissing(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnMap([
			['field', '', ''],
			['value', '', 'Berlin'],
		]);

		$response = $this->controller->searchLocation();

		$this->assertEquals(Http::STATUS_BAD_REQUEST, $response->getStatus());
		$this->assertArrayHasKey('error', $response->getData());
	}

	public function testSearchLocationReturns400WhenValueMissing(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnMap([
			['field', '', 'city'],
			['value', '', ''],
		]);

		$response = $this->controller->searchLocation();

		$this->assertEquals(Http::STATUS_BAD_REQUEST, $response->getStatus());
		$this->assertArrayHasKey('error', $response->getData());
	}

	public function testSearchLocationReturns400OnInvalidField(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnMap([
			['field', '', 'exifInfo.make'],
			['value', '', 'Sony'],
		]);

		$response = $this->controller->searchLocation();

		$this->assertEquals(Http::STATUS_BAD_REQUEST, $response->getStatus());
		$data = $response->getData();
		$this->assertArrayHasKey('error', $data);
		$this->assertEquals('Invalid field', $data['error']);
	}

	/**
	 * @dataProvider allowedLocationFieldsProvider
	 */
	public function testSearchLocationSucceedsForAllowedFields(string $field): void {
		$assets = [['id' => 'uuid-1', 'city' => 'Berlin']];

		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnMap([
			['field', '', $field],
			['value', '', 'Berlin'],
		]);
		$this->immichService
			->expects($this->once())
			->method('searchByLocation')
			->with($field, 'Berlin')
			->willReturn($assets);

		$response = $this->controller->searchLocation();

		$this->assertEquals(Http::STATUS_OK, $response->getStatus());
		$this->assertCount(1, $response->getData());
	}

	public static function allowedLocationFieldsProvider(): array {
		return [
			['exifInfo.city'],
			['exifInfo.country'],
			['exifInfo.state'],
			['city'],
			['country'],
			['state'],
		];
	}

	public function testSearchLocationPropagatesServiceException(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnMap([
			['field', '', 'city'],
			['value', '', 'Berlin'],
		]);
		$this->immichService
			->method('searchByLocation')
			->willThrowException(new \Exception('Connection failed'));

		$response = $this->controller->searchLocation();

		$this->assertGreaterThanOrEqual(400, $response->getStatus());
	}

	// --- mapMarkers() ---

	public function testMapMarkersReturns412WhenNotConfigured(): void {
		$this->immichService->method('isConfigured')->willReturn(false);

		$response = $this->controller->mapMarkers();

		$this->assertEquals(Http::STATUS_PRECONDITION_FAILED, $response->getStatus());
	}

	public function testMapMarkersReturnsData(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->method('getMapMarkers')->willReturn([['lat' => 48.0, 'lon' => 11.0]]);

		$response = $this->controller->mapMarkers();

		$this->assertEquals(Http::STATUS_OK, $response->getStatus());
		$this->assertCount(1, $response->getData());
	}

	// --- searchSmart() / searchCameras() ---

	private const PERSON_A = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
	private const PERSON_B = 'b2c3d4e5-f6a7-8901-bcde-f12345678901';
	private const ALBUM = 'c3d4e5f6-a7b8-9012-cdef-123456789012';
	private const ASSET = 'd4e5f6a7-b8c9-0123-def0-234567890123';

	/** @param array<string, string> $params */
	private function searchParams(array $params): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnCallback(
			fn(string $key, $default = null) => $params[$key] ?? $default
		);
	}

	public function testSearchSmartRequiresAQueryOrAFilter(): void {
		$this->searchParams([]);
		$this->immichService->expects($this->never())->method('searchSmart');

		$response = $this->controller->searchSmart();

		$this->assertEquals(Http::STATUS_BAD_REQUEST, $response->getStatus());
	}

	public function testSearchSmartPassesTextAndFilters(): void {
		$this->searchParams([
			'query' => '  beach ',
			'page' => '2',
			'personIds' => self::PERSON_A . ',' . self::PERSON_B . ',' . self::PERSON_A,
			// swapped, and in the user's time zone
			'takenAfter' => '2021-01-01T00:00:00.000+02:00',
			'takenBefore' => '2018-01-01T00:00:00+02:00',
			'albumId' => self::ALBUM,
			'tagId' => self::ALBUM,
			'country' => ' Finland ',
			'city' => 'Salo',
			'folder' => 'Holidays',
			'ocr' => 'Welcome',
			'make' => 'Canon',
			'model' => 'EOS 5D',
			'type' => 'VIDEO',
		]);
		$this->immichService->expects($this->once())
			->method('searchSmart')
			->with('beach', 2, ImmichService::SMART_SEARCH_PAGE_SIZE, [
				'personIds' => [self::PERSON_A, self::PERSON_B],
				'takenAfter' => '2017-12-31T22:00:00.000Z',
				'takenBefore' => '2020-12-31T22:00:00.000Z',
				'albumId' => self::ALBUM,
				'tagId' => self::ALBUM,
				'folder' => 'Holidays',
				'ocr' => 'Welcome',
				'make' => 'Canon',
				'model' => 'EOS 5D',
				'country' => 'Finland',
				'city' => 'Salo',
				'type' => 'VIDEO',
			])
			->willReturn(['items' => [['id' => self::ASSET]], 'nextPage' => '3']);

		$response = $this->controller->searchSmart();

		$this->assertEquals(Http::STATUS_OK, $response->getStatus());
		$this->assertSame('3', $response->getData()['nextPage']);
	}

	public function testSearchSmartPassesAnImmichCursorOn(): void {
		$this->searchParams(['query' => 'beach', 'page' => 'c:eyJkIjowLjN9']);
		$this->immichService->expects($this->once())
			->method('searchSmart')
			->with('beach', 'c:eyJkIjowLjN9', ImmichService::SMART_SEARCH_PAGE_SIZE, ['personIds' => []])
			->willReturn(['items' => [], 'nextPage' => 'c:bmV4dA']);

		$response = $this->controller->searchSmart();

		$this->assertEquals(Http::STATUS_OK, $response->getStatus());
		$this->assertSame('c:bmV4dA', $response->getData()['nextPage']);
	}

	/** @return array<string, array{0: string}> */
	public static function invalidCursorProvider(): array {
		return [
			'empty' => ['c:'],
			'not base64url' => ['c:abc+/='],
			'too long' => ['c:' . str_repeat('a', 2049)],
		];
	}

	/** @dataProvider invalidCursorProvider */
	public function testSearchSmartRejectsAnInvalidCursor(string $page): void {
		$this->searchParams(['query' => 'beach', 'page' => $page]);
		$this->immichService->expects($this->never())->method('searchSmart');

		$this->assertEquals(Http::STATUS_BAD_REQUEST, $this->controller->searchSmart()->getStatus());
	}

	public function testSearchSmartWithOnlyASimilarPhoto(): void {
		$this->searchParams(['similar' => self::ASSET]);
		$this->immichService->expects($this->once())
			->method('searchSmart')
			->with('', 1, ImmichService::SMART_SEARCH_PAGE_SIZE, ['personIds' => [], 'similarAssetId' => self::ASSET])
			->willReturn(['items' => [], 'nextPage' => null]);

		$this->assertEquals(Http::STATUS_OK, $this->controller->searchSmart()->getStatus());
	}

	public function testSearchSmartPassesAFileNameOrDescriptionWithoutText(): void {
		$this->searchParams(['fileName' => ' IMG_1234 ', 'description' => 'birthday']);
		$this->immichService->expects($this->once())
			->method('searchSmart')
			->with('', 1, ImmichService::SMART_SEARCH_PAGE_SIZE, ['personIds' => [], 'fileName' => 'IMG_1234', 'description' => 'birthday'])
			->willReturn(['items' => [], 'nextPage' => null]);

		$this->assertEquals(Http::STATUS_OK, $this->controller->searchSmart()->getStatus());
	}

	/** @return array<string, array{0: array<string, string>, 1: string, 2: array<string, mixed>}> */
	public static function combinedTextFiltersProvider(): array {
		$text = ['fileName' => 'IMG', 'description' => 'party', 'ocr' => 'Happy 50'];
		return [
			'with a text' => [['query' => 'cake'] + $text, 'cake', []],
			'with a similar photo' => [['similar' => self::ASSET] + $text, '', ['similarAssetId' => self::ASSET]],
			'with each other' => [$text, '', []],
		];
	}

	/**
	 * @dataProvider combinedTextFiltersProvider
	 * @param array<string, string> $params
	 * @param array<string, mixed> $extra
	 */
	public function testSearchSmartCombinesTheTextFilters(array $params, string $query, array $extra): void {
		$this->searchParams($params);
		$this->immichService->expects($this->once())
			->method('searchSmart')
			->with($query, 1, ImmichService::SMART_SEARCH_PAGE_SIZE, $this->equalTo([
				'personIds' => [],
				'fileName' => 'IMG',
				'description' => 'party',
				'ocr' => 'Happy 50',
			] + $extra))
			->willReturn(['items' => [], 'nextPage' => null]);

		$this->assertEquals(Http::STATUS_OK, $this->controller->searchSmart()->getStatus());
	}

	public function testSearchSmartReports409WhenImmichIsTooOldForTheFilters(): void {
		$this->searchParams(['query' => 'cake', 'fileName' => 'IMG']);
		$this->immichService->method('searchSmart')->willThrowException(new SearchNotSupportedException());

		$response = $this->controller->searchSmart();

		$this->assertEquals(Http::STATUS_CONFLICT, $response->getStatus());
		$this->assertSame(['error' => 'filters_need_newer_immich'], $response->getData());
	}

	public static function invalidSearchParamsProvider(): array {
		return [
			'person id' => [['personIds' => 'not-a-uuid']],
			'too many people' => [['personIds' => implode(',', array_map(fn(int $i) => sprintf('a1b2c3d4-e5f6-7890-abcd-%012d', $i), range(1, 11)))]],
			'date' => [['takenAfter' => '2020']],
			'date without time zone' => [['takenAfter' => '2020-01-01T00:00:00']],
			'date out of range' => [['takenBefore' => '1500-01-01T00:00:00Z']],
			'album id' => [['albumId' => 'x']],
			'tag id' => [['tagId' => 'x']],
			'type' => [['type' => 'GIF']],
			'similar' => [['similar' => '../etc']],
			'text and similar' => [['query' => 'beach', 'similar' => 'a1b2c3d4-e5f6-7890-abcd-ef1234567890']],
			'long folder' => [['folder' => str_repeat('a', 1001)]],
			'long query' => [['query' => str_repeat('a', 501)]],
			'long file name' => [['fileName' => str_repeat('a', 256)]],
			'long description' => [['description' => str_repeat('a', 501)]],
			'long text in the photo' => [['ocr' => str_repeat('a', 201)]],
		];
	}

	/**
	 * @dataProvider invalidSearchParamsProvider
	 * @param array<string, string> $params
	 */
	public function testSearchSmartRejectsInvalidParams(array $params): void {
		$this->searchParams($params);
		$this->immichService->expects($this->never())->method('searchSmart');

		$this->assertEquals(Http::STATUS_BAD_REQUEST, $this->controller->searchSmart()->getStatus());
	}

	public function testSearchSmartReports409WhenThePhotoIsNotIndexedYet(): void {
		$this->searchParams(['similar' => self::ASSET]);
		$this->immichService->method('searchSmart')
			->willThrowException(new ImmichHttpException(400, 'Asset ' . self::ASSET . ' has no embedding'));

		$response = $this->controller->searchSmart();

		$this->assertEquals(Http::STATUS_CONFLICT, $response->getStatus());
		$this->assertSame(['error' => 'not_indexed'], $response->getData());
	}

	public function testSearchFacetsPassesTheListsAndFiltersButNotTheDescription(): void {
		$this->searchParams(['facets' => 'people, cameras', 'query' => 'beach', 'make' => 'Google', 'model' => 'Pixel 9a', 'personIds' => self::PERSON_A]);
		$this->immichService->expects($this->once())
			->method('getSearchFacets')
			->with(['personIds' => [self::PERSON_A], 'make' => 'Google', 'model' => 'Pixel 9a'], ['people', 'cameras'])
			->willReturn(['people' => null, 'cameras' => null]);

		$this->assertEquals(Http::STATUS_OK, $this->controller->searchFacets()->getStatus());
	}

	public static function invalidFacetParamsProvider(): array {
		return [
			'no lists' => [['make' => 'Google']],
			'unknown list' => [['facets' => 'people,weather', 'make' => 'Google']],
			'invalid filter' => [['facets' => 'people', 'albumId' => 'x']],
		];
	}

	/**
	 * @dataProvider invalidFacetParamsProvider
	 * @param array<string, string> $params
	 */
	public function testSearchFacetsRejectsInvalidParams(array $params): void {
		$this->searchParams($params);
		$this->immichService->expects($this->never())->method('getSearchFacets');

		$this->assertEquals(Http::STATUS_BAD_REQUEST, $this->controller->searchFacets()->getStatus());
	}

	/** A controller with a folder store mock, and the request params given. */
	private function controllerWithFolderStore(SearchFolderStore $store, array $params = []): AssetsController {
		$this->request->method('getParam')->willReturnCallback(fn(string $key, $default = null) => $params[$key] ?? $default);
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->method('getServerUrl')->willReturn('https://photos.example.com');
		$this->immichService->method('getFolderSuggestions')->willReturnCallback(
			fn(array $folders): array => ['base' => '/mnt/photos', 'folders' => $folders]
		);
		return new AssetsController(
			$this->request,
			$this->immichService,
			$this->createMock(IRootFolder::class),
			'testuser',
			$this->logger,
			$this->lockedSession,
			$store,
		);
	}

	public function testSearchFoldersAnswersFromTheStoredList(): void {
		$store = $this->createMock(SearchFolderStore::class);
		$store->method('load')->with('testuser', 'https://photos.example.com')
			->willReturn(['folders' => ['/mnt/photos/a'], 'time' => time() - 60, 'nextPage' => null]);
		$store->expects($this->never())->method('save');
		$this->immichService->expects($this->never())->method('collectTimelineFolders');

		$data = $this->controllerWithFolderStore($store)->searchFolders()->getData();

		$this->assertSame(['base' => '/mnt/photos', 'folders' => ['/mnt/photos/a'], 'stale' => false, 'complete' => true], $data);
	}

	public function testSearchFoldersSaysWhenTheStoredListIsOld(): void {
		$store = $this->createMock(SearchFolderStore::class);
		$store->method('load')->willReturn(['folders' => ['/mnt/photos/a'], 'time' => time() - SearchFolderStore::MAX_AGE - 1, 'nextPage' => null]);
		$this->immichService->expects($this->never())->method('collectTimelineFolders');

		$this->assertTrue($this->controllerWithFolderStore($store)->searchFolders()->getData()['stale']);
	}

	public function testSearchFoldersCollectsAndStoresTheListTheFirstTime(): void {
		$store = $this->createMock(SearchFolderStore::class);
		$store->method('load')->willReturn(null);
		$this->immichService->expects($this->once())->method('collectTimelineFolders')->willReturn(['folders' => ['/mnt/photos/b'], 'nextPage' => null, 'pages' => 3]);
		$store->expects($this->once())->method('save')->with('testuser', 'https://photos.example.com', ['/mnt/photos/b'], $this->isType('int'), null, 3);

		$data = $this->controllerWithFolderStore($store)->searchFolders()->getData();

		$this->assertSame(['/mnt/photos/b'], $data['folders']);
		$this->assertFalse($data['stale']);
		$this->assertTrue($data['complete']);
	}

	public function testSearchFoldersGoesOnWithAnUnfinishedList(): void {
		$store = $this->createMock(SearchFolderStore::class);
		$store->method('load')->willReturn(['folders' => ['/mnt/photos/a'], 'time' => 1000, 'nextPage' => 'c:abc', 'pages' => 20]);
		$this->immichService->expects($this->once())->method('collectTimelineFolders')->with('c:abc', ['/mnt/photos/a'], 20)
			->willReturn(['folders' => ['/mnt/photos/a', '/mnt/photos/b'], 'nextPage' => 'c:def', 'pages' => 40]);
		$store->expects($this->once())->method('save')->with('testuser', 'https://photos.example.com', ['/mnt/photos/a', '/mnt/photos/b'], 1000, 'c:def', 40);

		$data = $this->controllerWithFolderStore($store)->searchFolders()->getData();

		$this->assertSame(['/mnt/photos/a', '/mnt/photos/b'], $data['folders']);
		$this->assertFalse($data['complete']);
		$this->assertFalse($data['stale']);
	}

	public function testSearchFoldersRefreshesOnRequest(): void {
		$store = $this->createMock(SearchFolderStore::class);
		$store->method('load')->willReturn(['folders' => ['/mnt/photos/old'], 'time' => time() - SearchFolderStore::MAX_AGE - 1, 'nextPage' => null, 'pages' => 0]);
		$this->immichService->expects($this->once())->method('collectTimelineFolders')->with()->willReturn(['folders' => ['/mnt/photos/new'], 'nextPage' => null, 'pages' => 1]);
		$store->expects($this->once())->method('save');

		$data = $this->controllerWithFolderStore($store, ['refresh' => '1'])->searchFolders()->getData();

		$this->assertSame(['/mnt/photos/new'], $data['folders']);
		$this->assertFalse($data['stale']);
	}

	public function testSearchFoldersKeepsTheOldListWhenCollectingIsRefused(): void {
		$store = $this->createMock(SearchFolderStore::class);
		$store->method('load')->willReturn(['folders' => ['/mnt/photos/old'], 'time' => time() - SearchFolderStore::MAX_AGE - 1, 'nextPage' => null]);
		$this->immichService->method('collectTimelineFolders')->willReturn(null);
		$store->expects($this->never())->method('save');

		$data = $this->controllerWithFolderStore($store, ['refresh' => '1'])->searchFolders()->getData();

		$this->assertSame(['/mnt/photos/old'], $data['folders']);
	}

	public function testSearchPlacesReturnsTheList(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->method('getPlaces')->willReturn([['country' => 'Finland', 'state' => '', 'city' => '']]);

		$this->assertSame([['country' => 'Finland', 'state' => '', 'city' => '']], $this->controller->searchPlaces()->getData());
	}

	public function testSearchTagsReturnsTheList(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->method('getTags')->willReturn([['id' => self::ALBUM, 'value' => 'People/Ruut']]);

		$response = $this->controller->searchTags();

		$this->assertEquals(Http::STATUS_OK, $response->getStatus());
		$this->assertSame([['id' => self::ALBUM, 'value' => 'People/Ruut']], $response->getData());
	}

	public function testSearchCamerasReturnsTheList(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->method('getCameras')->willReturn([['make' => 'Canon', 'model' => 'EOS 5D']]);

		$response = $this->controller->searchCameras();

		$this->assertEquals(Http::STATUS_OK, $response->getStatus());
		$this->assertSame([['make' => 'Canon', 'model' => 'EOS 5D']], $response->getData());
	}

	// --- places() ---

	public function testPlacesReturns412WhenNotConfigured(): void {
		$this->immichService->method('isConfigured')->willReturn(false);

		$response = $this->controller->places();

		$this->assertEquals(Http::STATUS_PRECONDITION_FAILED, $response->getStatus());
		$this->assertArrayHasKey('error', $response->getData());
	}

	public function testPlacesReturnsCitiesList(): void {
		$cities = [
			['id' => 'a1', 'city' => 'Berlin', 'state' => 'Berlin', 'country' => 'Germany'],
		];
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->expects($this->once())->method('getCities')->willReturn($cities);

		$response = $this->controller->places();

		$this->assertEquals(Http::STATUS_OK, $response->getStatus());
		$this->assertSame($cities, $response->getData());
	}

	public function testPlacesMapsServiceExceptionToErrorResponse(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->method('getCities')->willThrowException(new \RuntimeException('Immich unavailable'));

		$response = $this->controller->places();

		$this->assertGreaterThanOrEqual(400, $response->getStatus());
		$this->assertArrayHasKey('error', $response->getData());
	}

	// --- recentlyAdded() ---

	public function testRecentlyAddedReturns412WhenNotConfigured(): void {
		$this->immichService->method('isConfigured')->willReturn(false);

		$response = $this->controller->recentlyAdded();

		$this->assertEquals(Http::STATUS_PRECONDITION_FAILED, $response->getStatus());
	}

	public function testRecentlyAddedDefaultsToPage1AndDefaultSize(): void {
		$this->searchParams([]);
		$expected = ['items' => [['id' => self::ASSET]], 'nextPage' => '2'];
		$this->immichService->expects($this->once())
			->method('getRecentlyAdded')
			->with(1, ImmichService::SMART_SEARCH_PAGE_SIZE)
			->willReturn($expected);

		$response = $this->controller->recentlyAdded();

		$this->assertEquals(Http::STATUS_OK, $response->getStatus());
		$this->assertSame($expected, $response->getData());
	}

	public function testRecentlyAddedAcceptsValidCursorAndSize(): void {
		$this->searchParams(['page' => 'c:eyJjIjoxfQ', 'size' => '50']);
		$expected = ['items' => [], 'nextPage' => null];
		$this->immichService->expects($this->once())
			->method('getRecentlyAdded')
			->with('c:eyJjIjoxfQ', 50)
			->willReturn($expected);

		$response = $this->controller->recentlyAdded();

		$this->assertEquals(Http::STATUS_OK, $response->getStatus());
		$this->assertSame($expected, $response->getData());
	}

	public function testRecentlyAddedAcceptsFallbackOrderCursor(): void {
		$this->searchParams(['page' => 'cf:bmV4dA', 'size' => '50']);
		$expected = ['items' => [], 'nextPage' => null];
		$this->immichService->expects($this->once())
			->method('getRecentlyAdded')
			->with('cf:bmV4dA', 50)
			->willReturn($expected);

		$response = $this->controller->recentlyAdded();

		$this->assertEquals(Http::STATUS_OK, $response->getStatus());
		$this->assertSame($expected, $response->getData());
	}

	/**
	 * @dataProvider invalidRecentlyAddedPaginationProvider
	 */
	public function testRecentlyAddedRejectsInvalidPaginationParams(array $params): void {
		$this->searchParams($params);
		$this->immichService->expects($this->never())->method('getRecentlyAdded');

		$response = $this->controller->recentlyAdded();

		$this->assertEquals(Http::STATUS_BAD_REQUEST, $response->getStatus());
	}

	public static function invalidRecentlyAddedPaginationProvider(): array {
		return [
			'zero page' => [['page' => '0']],
			'negative page' => [['page' => '-2']],
			'non-numeric page' => [['page' => 'abc']],
			'empty cursor' => [['page' => 'c:']],
			'invalid cursor chars' => [['page' => 'c:bad!cursor']],
			'empty fallback cursor' => [['page' => 'cf:']],
			'invalid fallback cursor chars' => [['page' => 'cf:bad!cursor']],
			'zero size' => [['size' => '0']],
			'oversized page size' => [['size' => '251']],
			'non-numeric size' => [['size' => 'many']],
		];
	}

	public function testRecentlyAddedMapsServiceError(): void {
		$this->searchParams(['page' => '1']);
		$this->immichService->method('getRecentlyAdded')
			->willThrowException(new \RuntimeException('Immich unreachable'));

		$response = $this->controller->recentlyAdded();

		$this->assertGreaterThanOrEqual(400, $response->getStatus());
	}

	// --- explore() ---

	public function testExploreReturns412WhenNotConfigured(): void {
		$this->immichService->method('isConfigured')->willReturn(false);

		$response = $this->controller->explore();

		$this->assertEquals(Http::STATUS_PRECONDITION_FAILED, $response->getStatus());
	}

	public function testExploreReturnsSectionsFromService(): void {
		$sections = [
			['fieldName' => 'exifInfo.city', 'items' => [['value' => 'Berlin', 'data' => ['id' => self::ASSET]]]],
			['fieldName' => 'createdAt', 'items' => [['value' => '2026-12-18T10:00:00.000Z', 'data' => ['id' => self::ASSET]]]],
		];
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->expects($this->once())
			->method('getExplore')
			->willReturn($sections);

		$response = $this->controller->explore();

		$this->assertEquals(Http::STATUS_OK, $response->getStatus());
		$this->assertSame($sections, $response->getData());
	}

	public function testExploreMapsServiceExceptionToErrorResponse(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->immichService->method('getExplore')
			->willThrowException(new \RuntimeException('Immich unreachable'));

		$response = $this->controller->explore();

		$this->assertGreaterThanOrEqual(400, $response->getStatus());
		$this->assertArrayHasKey('error', $response->getData());
	}
}
