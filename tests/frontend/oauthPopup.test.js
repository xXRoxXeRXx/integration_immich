/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OAUTH_POLL_LIMIT_MS, OAUTH_POLL_MS, isHttpUrl, signInWithPopup } from '../../src/services/oauthPopup.js'

let popup

beforeEach(() => {
	vi.useFakeTimers()
	popup = { closed: false, close: vi.fn(() => { popup.closed = true }), location: { href: '' } }
	vi.spyOn(window, 'open').mockImplementation(() => popup)
})

afterEach(() => {
	vi.useRealTimers()
	vi.restoreAllMocks()
})

describe('isHttpUrl', () => {
	it.each(['https://idp.example.com/auth', 'http://idp.example.com/auth?x=1'])('accepts %s', (url) => {
		expect(isHttpUrl(url)).toBe(true)
	})

	it.each(['javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'data:text/html,x', '//idp.example.com', '', undefined])('refuses %s', (url) => {
		expect(isHttpUrl(url)).toBe(false)
	})
})

describe('signInWithPopup', () => {
	it('never sends the window to an address that is not http(s) and closes it', async () => {
		const signIn = signInWithPopup(async () => 'javascript:alert(document.cookie)', async () => false)
		await expect(signIn.opened).rejects.toThrow()
		expect(popup.location.href).toBe('')
		expect(popup.close).toHaveBeenCalled()
		await expect(signIn.done).resolves.toBeNull()
	})

	it('opens the window at once, then sends it to the identity provider', async () => {
		const signIn = signInWithPopup(async () => 'https://idp.example.com/auth', async () => false)
		expect(window.open).toHaveBeenCalledTimes(1)
		await signIn.opened
		expect(popup.location.href).toBe('https://idp.example.com/auth')
		signIn.cancel()
		await expect(signIn.done).resolves.toBeNull()
	})

	it('resolves with the answer and closes the window once signed in', async () => {
		const check = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({ uses_account: true })
		const signIn = signInWithPopup(async () => 'https://idp.example.com/auth', check)
		await signIn.opened
		await vi.advanceTimersByTimeAsync(OAUTH_POLL_MS * 2)
		await expect(signIn.done).resolves.toEqual({ uses_account: true })
		expect(popup.close).toHaveBeenCalled()
		expect(check).toHaveBeenCalledTimes(2)
	})

	it('keeps asking when a check fails', async () => {
		const check = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(true)
		const signIn = signInWithPopup(async () => 'https://idp.example.com/auth', check)
		await vi.advanceTimersByTimeAsync(OAUTH_POLL_MS * 2)
		await expect(signIn.done).resolves.toBe(true)
	})

	it('stops waiting when the person closes the window', async () => {
		const check = vi.fn().mockResolvedValue(false)
		const signIn = signInWithPopup(async () => 'https://idp.example.com/auth', check)
		await signIn.opened
		popup.closed = true
		await vi.advanceTimersByTimeAsync(OAUTH_POLL_MS)
		await expect(signIn.done).resolves.toBeNull()
		await vi.advanceTimersByTimeAsync(OAUTH_POLL_MS * 3)
		expect(check).toHaveBeenCalledTimes(1)
	})

	it('gives up after the time limit', async () => {
		const signIn = signInWithPopup(async () => 'https://idp.example.com/auth', async () => false)
		await vi.advanceTimersByTimeAsync(OAUTH_POLL_LIMIT_MS + OAUTH_POLL_MS)
		await expect(signIn.done).resolves.toBeNull()
	})

	it('closes the window and rejects when the sign-in cannot start', async () => {
		const signIn = signInWithPopup(async () => { throw new Error('no OAuth') }, async () => true)
		await expect(signIn.opened).rejects.toThrow('no OAuth')
		await expect(signIn.done).resolves.toBeNull()
		expect(popup.close).toHaveBeenCalled()
	})

	it('opens the address in a new tab when the browser blocked the window', async () => {
		window.open.mockImplementationOnce(() => null)
		const signIn = signInWithPopup(async () => 'https://idp.example.com/auth', async () => true)
		await signIn.opened
		expect(window.open).toHaveBeenLastCalledWith('https://idp.example.com/auth', '_blank', 'noopener')
		await vi.advanceTimersByTimeAsync(OAUTH_POLL_MS)
		await expect(signIn.done).resolves.toBe(true)
	})
})
