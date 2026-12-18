<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\IntegrationImmich\Service;

use OCA\IntegrationImmich\AppInfo\Application;
use OCP\Files\AppData\IAppDataFactory;
use OCP\Files\NotFoundException;
use Psr\Log\LoggerInterface;

/**
 * Keeps the folder list of the search (the folders of all photos a user sees,
 * see ImmichService::collectTimelineFolders()) in the app data, per user and
 * Immich server. Building it goes through all photos and takes seconds, so it
 * is kept across requests and server restarts, and refreshed when it is old.
 */
class SearchFolderStore {
    /** After this many seconds the list is offered for a refresh. */
    public const MAX_AGE = 6 * 3600;

    private const FOLDER = 'search-folders';

    public function __construct(
        private IAppDataFactory $appDataFactory,
        private LoggerInterface $logger,
    ) {
    }

    /**
     * @return ?array{folders: list<string>, time: int, nextPage: ?string, pages: int}
     *         nextPage: where collecting goes on if the list is not complete yet
     *         (see ImmichService::collectTimelineFolders()); pages: how many it has done
     */
    public function load(string $userId, string $serverUrl): ?array {
        try {
            $file = $this->appDataFactory->get(Application::APP_ID)
                ->getFolder(self::FOLDER)
                ->getFile($this->fileName($userId, $serverUrl));
            $data = json_decode($file->getContent(), true);
        } catch (NotFoundException $e) {
            return null;
        } catch (\Exception $e) {
            $this->logger->warning('Could not read the stored folder list: ' . $e->getMessage(), ['app' => Application::APP_ID]);
            return null;
        }
        if (!is_array($data) || !is_array($data['folders'] ?? null) || !is_int($data['time'] ?? null)) {
            return null;
        }
        $nextPage = $data['nextPage'] ?? null;
        $pages = is_int($data['pages'] ?? null) ? $data['pages'] : 0;
        if (is_int($nextPage)) {
            // Stored by an earlier app version: the number of the next page.
            $pages = max(0, $nextPage - 1);
            $nextPage = (string)$nextPage;
        }
        return [
            'folders'  => array_values(array_filter($data['folders'], 'is_string')),
            'time'     => $data['time'],
            'nextPage' => is_string($nextPage) && $nextPage !== '' ? $nextPage : null,
            'pages'    => $pages,
        ];
    }

    /** @param list<string> $folders */
    public function save(string $userId, string $serverUrl, array $folders, int $time, ?string $nextPage = null, int $pages = 0): void {
        try {
            $appData = $this->appDataFactory->get(Application::APP_ID);
            try {
                $folder = $appData->getFolder(self::FOLDER);
            } catch (NotFoundException $e) {
                $folder = $appData->newFolder(self::FOLDER);
            }
            $content = json_encode(['folders' => array_values($folders), 'time' => $time, 'nextPage' => $nextPage, 'pages' => $pages]);
            $name = $this->fileName($userId, $serverUrl);
            if ($folder->fileExists($name)) {
                $folder->getFile($name)->putContent($content);
            } else {
                $folder->newFile($name, $content);
            }
        } catch (\Exception $e) {
            // Not essential: the list is then built again next time.
            $this->logger->warning('Could not store the folder list: ' . $e->getMessage(), ['app' => Application::APP_ID]);
        }
    }

    private function fileName(string $userId, string $serverUrl): string {
        return md5($userId . '|' . $serverUrl) . '.json';
    }
}
