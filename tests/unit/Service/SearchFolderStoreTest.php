<?php

declare(strict_types=1);

namespace OCA\IntegrationImmich\Tests\Unit\Service;

use OCA\IntegrationImmich\Service\SearchFolderStore;
use OCP\Files\AppData\IAppDataFactory;
use OCP\Files\IAppData;
use OCP\Files\NotFoundException;
use OCP\Files\SimpleFS\ISimpleFile;
use OCP\Files\SimpleFS\ISimpleFolder;
use Psr\Log\LoggerInterface;
use Test\TestCase;

class SearchFolderStoreTest extends TestCase {
	/** A store on an in-memory app data folder; $files holds name => content. */
	private function store(array &$files, bool $folderExists = true): SearchFolderStore {
		$folder = $this->createMock(ISimpleFolder::class);
		$folder->method('fileExists')->willReturnCallback(fn(string $name): bool => isset($files[$name]));
		$file = function (string $name) use (&$files): ISimpleFile {
			$f = $this->createMock(ISimpleFile::class);
			$f->method('getContent')->willReturnCallback(fn() => $files[$name]);
			$f->method('putContent')->willReturnCallback(function ($content) use (&$files, $name): void {
				$files[$name] = $content;
			});
			return $f;
		};
		$folder->method('getFile')->willReturnCallback(function (string $name) use (&$files, $file): ISimpleFile {
			if (!isset($files[$name])) {
				throw new NotFoundException();
			}
			return $file($name);
		});
		$folder->method('newFile')->willReturnCallback(function (string $name, $content) use (&$files, $file): ISimpleFile {
			$files[$name] = $content;
			return $file($name);
		});
		$appData = $this->createMock(IAppData::class);
		if ($folderExists) {
			$appData->method('getFolder')->willReturn($folder);
		} else {
			$appData->method('getFolder')->willThrowException(new NotFoundException());
			$appData->expects($this->once())->method('newFolder')->with('search-folders')->willReturn($folder);
		}
		$factory = $this->createMock(IAppDataFactory::class);
		$factory->method('get')->willReturn($appData);
		return new SearchFolderStore($factory, $this->createMock(LoggerInterface::class));
	}

	public function testSavesAndLoadsPerUserAndServer(): void {
		$files = [];
		$store = $this->store($files);

		$store->save('alice', 'https://a.example', ['/mnt/photos/x'], 1000);
		$store->save('alice', 'https://a.example', ['/mnt/photos/y'], 2000);
		$store->save('bob', 'https://a.example', ['/mnt/photos/z'], 3000);

		$this->assertSame(['folders' => ['/mnt/photos/y'], 'time' => 2000, 'nextPage' => null, 'pages' => 0], $store->load('alice', 'https://a.example'));
		$this->assertSame(['folders' => ['/mnt/photos/z'], 'time' => 3000, 'nextPage' => null, 'pages' => 0], $store->load('bob', 'https://a.example'));
		$this->assertNull($store->load('alice', 'https://b.example'));
		$this->assertCount(2, $files);
	}

	public function testKeepsWhereAnUnfinishedListGoesOn(): void {
		$files = [];
		$store = $this->store($files);
		$store->save('alice', 'https://a.example', ['/x'], 1, 'c:eyJpZCI6MX0', 21);

		$this->assertSame(['folders' => ['/x'], 'time' => 1, 'nextPage' => 'c:eyJpZCI6MX0', 'pages' => 21], $store->load('alice', 'https://a.example'));
	}

	public function testAListStoredWithAPageNumberGoesOnFromThere(): void {
		$files = [];
		$store = $this->store($files);
		$store->save('alice', 'https://a.example', ['/x'], 1);
		// as stored by an earlier app version: the number of the next page
		$files[array_key_first($files)] = json_encode(['folders' => ['/x'], 'time' => 1, 'nextPage' => 21]);

		$this->assertSame(['folders' => ['/x'], 'time' => 1, 'nextPage' => '21', 'pages' => 20], $store->load('alice', 'https://a.example'));
	}

	public function testCreatesTheFolderTheFirstTime(): void {
		$files = [];
		$this->store($files, false)->save('alice', 'https://a.example', ['/x'], 1);

		$this->assertCount(1, $files);
	}

	public function testIgnoresABrokenFile(): void {
		$files = [];
		$store = $this->store($files);
		$store->save('alice', 'https://a.example', [], 1);
		$files[array_key_first($files)] = 'not json';

		$this->assertNull($store->load('alice', 'https://a.example'));
	}
}
