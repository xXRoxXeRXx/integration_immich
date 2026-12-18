/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/**
 * Loads images into the browser's cache, so they show at once when rendered.
 * Resolves when all of them have loaded or failed, or after `timeout` ms,
 * whichever comes first; it never rejects. Without `Image` (not in a browser)
 * it resolves right away.
 *
 * @param {string[]} urls the images
 * @param {number} timeout ms to wait at most
 * @return {Promise<void>}
 */
export function preloadImages(urls, timeout) {
	if (typeof Image === 'undefined' || urls.length === 0) return Promise.resolve()
	return new Promise(resolve => {
		let left = urls.length
		const timer = setTimeout(resolve, timeout)
		const done = () => {
			left--
			if (left === 0) {
				clearTimeout(timer)
				resolve()
			}
		}
		for (const url of urls) {
			const image = new Image()
			image.onload = done
			image.onerror = done
			image.src = url
		}
	})
}
