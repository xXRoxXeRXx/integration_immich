<?php

declare(strict_types=1);

namespace OCA\IntegrationImmich\Tests\Unit\Controller;

use OCA\IntegrationImmich\Controller\UploadController;
use OCA\IntegrationImmich\Service\ImmichService;
use OCP\AppFramework\Http;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\Files\Storage\ISharedStorage;
use OCP\Files\Storage\IStorage;
use OCP\IRequest;
use OCP\Share\IAttributes;
use OCP\Share\IShare;
use PHPUnit\Framework\MockObject\MockObject;
use Psr\Log\LoggerInterface;
use Test\TestCase;

class UploadControllerTest extends TestCase {

	private UploadController $controller;
	private ImmichService&MockObject $immichService;
	private IRequest&MockObject $request;
	private IRootFolder&MockObject $rootFolder;
	private LoggerInterface&MockObject $logger;

	protected function setUp(): void {
		parent::setUp();

		$this->immichService = $this->createMock(ImmichService::class);
		$this->request = $this->createMock(IRequest::class);
		$this->rootFolder = $this->createMock(IRootFolder::class);
		$this->logger = $this->createMock(LoggerInterface::class);

		$this->controller = new UploadController(
			$this->request,
			$this->immichService,
			$this->rootFolder,
			'testuser',
			$this->logger,
		);
	}

	private function createLocalStorageMock(): IStorage&MockObject {
		$storage = $this->createMock(IStorage::class);
		$storage->method('instanceOfStorage')->willReturn(false);
		return $storage;
	}

	private function createUserFolderMock(): MockObject {
		$returnType = (new \ReflectionMethod(IRootFolder::class, 'getUserFolder'))->getReturnType();
		$userFolderClass = $returnType instanceof \ReflectionNamedType ? $returnType->getName() : Folder::class;

		return $this->createMock($userFolderClass);
	}

	public function testUploadReturns412WhenNotConfigured(): void {
		$this->immichService->method('isConfigured')->willReturn(false);

		$response = $this->controller->upload();

		$this->assertEquals(Http::STATUS_PRECONDITION_FAILED, $response->getStatus());
		$this->assertArrayHasKey('error', $response->getData());
	}

	public function testUploadReturns400WhenFileIdMissing(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnCallback(fn (string $key, $default = null) => $key === 'fileId' ? null : $default);

		$response = $this->controller->upload();

		$this->assertEquals(Http::STATUS_BAD_REQUEST, $response->getStatus());
		$this->assertArrayHasKey('error', $response->getData());
	}

	public function testUploadReturns404WhenFileNotFound(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnCallback(fn (string $key, $default = null) => $key === 'fileId' ? '999' : $default);

		$userFolder = $this->createUserFolderMock();
		$userFolder->method('getById')->with(999)->willReturn([]);
		$this->rootFolder->method('getUserFolder')->with('testuser')->willReturn($userFolder);

		$response = $this->controller->upload();

		$this->assertEquals(Http::STATUS_NOT_FOUND, $response->getStatus());
	}

	public function testUploadReturns400WhenNotAFile(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnCallback(fn (string $key, $default = null) => $key === 'fileId' ? '42' : $default);

		// Return a Folder (not a File) to simulate the "not a file" case
		$folder = $this->createMock(Folder::class);
		$userFolder = $this->createUserFolderMock();
		$userFolder->method('getById')->with(42)->willReturn([$folder]);
		$this->rootFolder->method('getUserFolder')->with('testuser')->willReturn($userFolder);

		$response = $this->controller->upload();

		$this->assertEquals(Http::STATUS_BAD_REQUEST, $response->getStatus());
	}

	public function testUploadSucceeds(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnCallback(fn (string $key, $default = null) => $key === 'fileId' ? '42' : $default);

		$file = $this->createMock(File::class);
		$file->method('getContent')->willReturn('binary-data');
		$file->method('getName')->willReturn('photo.jpg');
		$file->method('getMimeType')->willReturn('image/jpeg');
		$file->method('getCreationTime')->willReturn(0);
		$file->method('getMTime')->willReturn(1700000000);
		$file->method('getStorage')->willReturn($this->createLocalStorageMock());

		$userFolder = $this->createUserFolderMock();
		$userFolder->method('getById')->with(42)->willReturn([$file]);
		$this->rootFolder->method('getUserFolder')->with('testuser')->willReturn($userFolder);

		$this->immichService->method('uploadAsset')->willReturn(['id' => 'new-asset-uuid', 'status' => 'created']);

		$response = $this->controller->upload();

		$this->assertEquals(Http::STATUS_OK, $response->getStatus());
		$this->assertArrayHasKey('id', $response->getData());
	}

	public function testUploadReturns400OnInvalidVisibility(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnMap([
			['fileId', null, '42'],
			['visibility', 'timeline', 'hidden'],
		]);
		$this->immichService->expects($this->never())->method('uploadAsset');

		$response = $this->controller->upload();

		$this->assertEquals(Http::STATUS_BAD_REQUEST, $response->getStatus());
	}

	public function testUploadIntoLockedFolderPassesVisibility(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnMap([
			['fileId', null, '42'],
			['visibility', 'timeline', 'locked'],
		]);

		$file = $this->createMock(File::class);
		$file->method('getName')->willReturn('photo.jpg');
		$file->method('getMimeType')->willReturn('image/jpeg');
		$file->method('getCreationTime')->willReturn(0);
		$file->method('getMTime')->willReturn(1700000000);
		$file->method('getStorage')->willReturn($this->createLocalStorageMock());

		$userFolder = $this->createUserFolderMock();
		$userFolder->method('getById')->with(42)->willReturn([$file]);
		$this->rootFolder->method('getUserFolder')->with('testuser')->willReturn($userFolder);

		$this->immichService->expects($this->once())
			->method('uploadAsset')
			->with($this->anything(), 'photo.jpg', 'image/jpeg', $this->anything(), $this->anything(), 'locked')
			->willReturn(['id' => 'new-asset-uuid', 'status' => 'created']);

		$response = $this->controller->upload();

		$this->assertEquals(Http::STATUS_OK, $response->getStatus());
	}

	public function testUploadReturns403WhenShareHidesDownload(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnCallback(fn (string $key, $default = null) => $key === 'fileId' ? '42' : $default);

		$share = $this->createMock(IShare::class);
		$share->method('getHideDownload')->willReturn(true);
		$storage = $this->createMock(ISharedStorage::class);
		$storage->method('instanceOfStorage')->with(ISharedStorage::class)->willReturn(true);
		$storage->method('getShare')->willReturn($share);

		$file = $this->createMock(File::class);
		$file->method('getStorage')->willReturn($storage);

		$userFolder = $this->createUserFolderMock();
		$userFolder->method('getById')->with(42)->willReturn([$file]);
		$this->rootFolder->method('getUserFolder')->with('testuser')->willReturn($userFolder);

		$this->immichService->expects($this->never())->method('uploadAsset');

		$response = $this->controller->upload();

		$this->assertEquals(Http::STATUS_FORBIDDEN, $response->getStatus());
	}

	public function testUploadReturns403WhenShareDownloadAttributeIsFalse(): void {
		$this->immichService->method('isConfigured')->willReturn(true);
		$this->request->method('getParam')->willReturnCallback(fn (string $key, $default = null) => $key === 'fileId' ? '42' : $default);

		$attributes = $this->createMock(IAttributes::class);
		$attributes->method('getAttribute')->with('permissions', 'download')->willReturn(false);
		$share = $this->createMock(IShare::class);
		$share->method('getHideDownload')->willReturn(false);
		$share->method('getAttributes')->willReturn($attributes);
		$storage = $this->createMock(ISharedStorage::class);
		$storage->method('instanceOfStorage')->with(ISharedStorage::class)->willReturn(true);
		$storage->method('getShare')->willReturn($share);

		$file = $this->createMock(File::class);
		$file->method('getStorage')->willReturn($storage);

		$userFolder = $this->createUserFolderMock();
		$userFolder->method('getById')->with(42)->willReturn([$file]);
		$this->rootFolder->method('getUserFolder')->with('testuser')->willReturn($userFolder);

		$this->immichService->expects($this->never())->method('uploadAsset');

		$response = $this->controller->upload();

		$this->assertEquals(Http::STATUS_FORBIDDEN, $response->getStatus());
	}
}
