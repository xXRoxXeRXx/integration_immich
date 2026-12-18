/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

// How often the page asks whether the sign-in window signed in, and for how long.
export const OAUTH_POLL_MS = 1500
export const OAUTH_POLL_LIMIT_MS = 10 * 60 * 1000

/**
 * Whether url is an http(s) address. The sign-in window has Nextcloud's origin until it leaves,
 * so a javascript: or data: address from the server must never be opened in it.
 */
export function isHttpUrl(url) {
	try {
		const { protocol } = new URL(url)
		return protocol === 'https:' || protocol === 'http:'
	} catch {
		return false
	}
}

/**
 * Signs in to Immich with single sign-on in a window of its own. Call it in the click itself,
 * else the browser blocks the window; the address (getUrl) follows once the server has it.
 *
 * checkSignedIn() is asked every OAUTH_POLL_MS: a truthy answer ends the wait and closes the
 * window. The wait also ends when the person closes the window, after OAUTH_POLL_LIMIT_MS,
 * or on cancel().
 *
 * opened: resolves once the window shows the identity provider, rejects when getUrl fails.
 * done: checkSignedIn's truthy answer, or null when the wait ended without one.
 */
export function signInWithPopup(getUrl, checkSignedIn) {
	const popup = window.open('', 'integration_immich_sign_in', 'popup,width=520,height=720')
	let timer = null
	let settle = null
	let cancelled = false
	const finish = (result) => {
		if (timer) clearInterval(timer)
		timer = null
		settle?.(result)
		settle = null
	}

	const opened = (async () => {
		let url
		try {
			url = await getUrl()
			if (!isHttpUrl(url)) {
				throw new Error('The sign-in address is not an http(s) address')
			}
		} catch (e) {
			popup?.close()
			throw e
		}
		if (popup) {
			popup.location.href = url
		} else {
			window.open(url, '_blank', 'noopener')
		}
	})()

	const done = opened.then(() => new Promise(resolve => {
		if (cancelled) {
			resolve(null)
			return
		}
		settle = resolve
		const started = Date.now()
		timer = setInterval(async () => {
			const closed = !popup || popup.closed
			try {
				const result = await checkSignedIn()
				if (result) {
					popup?.close()
					finish(result)
					return
				}
			} catch {
				// Asked again at the next tick.
			}
			if ((closed && popup) || Date.now() - started > OAUTH_POLL_LIMIT_MS) {
				finish(null)
			}
		}, OAUTH_POLL_MS)
	}), () => null)

	return {
		opened,
		done,
		cancel: () => {
			cancelled = true
			finish(null)
		},
	}
}
