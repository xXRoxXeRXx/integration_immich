/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

export const DOWNLOAD_MAX_ASSETS = 250
export const FAVORITE_CONCURRENCY = 5
export const BULK_MUTATION_CHUNK_SIZE = 500
export const SELECT_ALL_BUCKET_CONCURRENCY = 3

/**
 * Split an array of IDs into sequential chunks of at most `chunkSize` items.
 *
 * @param {Array} ids
 * @param {number} chunkSize
 * @returns {Array<Array>}
 */
export function chunkIds(ids, chunkSize = BULK_MUTATION_CHUNK_SIZE) {
	const size = Math.max(1, chunkSize)
	const chunks = []
	for (let i = 0; i < ids.length; i += size) {
		chunks.push(ids.slice(i, i + size))
	}
	return chunks
}

/**
 * Run an async worker over items with bounded concurrency.
 * Stops starting new items on the first error and rethrows it after active workers settle.
 *
 * @param {Array} items
 * @param {number} concurrency
 * @param {(item: any) => Promise<void>} worker
 * @returns {Promise<void>}
 */
export async function runWithConcurrency(items, concurrency, worker) {
	if (items.length === 0) return
	const limit = Math.max(1, Math.min(concurrency, items.length))
	let cursor = 0
	let firstError = null

	const runWorker = async () => {
		while (cursor < items.length && !firstError) {
			const item = items[cursor++]
			try {
				await worker(item)
			} catch (err) {
				if (!firstError) firstError = err
				break
			}
		}
	}

	await Promise.all(Array.from({ length: limit }, runWorker))
	if (firstError) throw firstError
}
