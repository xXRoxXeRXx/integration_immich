import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { preloadImages } from '../../src/services/preloadImages.js'

// A fake Image: each load is finished by hand.
let images
beforeEach(() => {
	images = []
	vi.useFakeTimers()
	vi.stubGlobal('Image', class {
		constructor() { images.push(this) }
	})
})
afterEach(() => {
	vi.useRealTimers()
	vi.unstubAllGlobals()
})

const settled = async promise => {
	let done = false
	promise.then(() => { done = true })
	await Promise.resolve()
	await Promise.resolve()
	return done
}

describe('preloadImages', () => {
	it('resolves once every image has loaded or failed', async () => {
		const loading = preloadImages(['/a', '/b'], 2000)
		expect(images.map(image => image.src)).toEqual(['/a', '/b'])

		images[0].onload()
		expect(await settled(loading)).toBe(false)

		images[1].onerror()
		expect(await settled(loading)).toBe(true)
	})

	it('does not wait longer than the timeout', async () => {
		const loading = preloadImages(['/slow'], 2000)
		vi.advanceTimersByTime(1999)
		expect(await settled(loading)).toBe(false)

		vi.advanceTimersByTime(1)
		expect(await settled(loading)).toBe(true)
	})

	it('resolves at once without images', async () => {
		expect(await settled(preloadImages([], 2000))).toBe(true)
	})
})
