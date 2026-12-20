/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { describe, expect, it } from 'vitest'
import { getAssetStack, normalizeStack } from '../../src/services/stacks.js'

describe('normalizeStack', () => {
	it('normalizes a timeline bucket tuple [stackId, count]', () => {
		expect(normalizeStack(['stack-1', 3])).toEqual({
			id: 'stack-1',
			count: 3,
			primaryAssetId: null,
		})
	})

	it('normalizes a full asset stack object { id, assetCount, primaryAssetId }', () => {
		expect(normalizeStack({
			id: 'stack-2',
			assetCount: 5,
			primaryAssetId: 'asset-primary',
		})).toEqual({
			id: 'stack-2',
			count: 5,
			primaryAssetId: 'asset-primary',
		})
	})

	it('normalizes a full asset stack object without primaryAssetId to null primaryAssetId', () => {
		expect(normalizeStack({
			id: 'stack-3',
			assetCount: 2,
		})).toEqual({
			id: 'stack-3',
			count: 2,
			primaryAssetId: null,
		})
	})

	it('returns null for non-stacked values, invalid shapes, or stacks with fewer than 2 items', () => {
		expect(normalizeStack(null)).toBeNull()
		expect(normalizeStack(undefined)).toBeNull()
		expect(normalizeStack('')).toBeNull()
		expect(normalizeStack({})).toBeNull()
		expect(normalizeStack([])).toBeNull()
		expect(normalizeStack(['stack-1', 1])).toBeNull()
		expect(normalizeStack(['stack-1', 0])).toBeNull()
		expect(normalizeStack(['stack-1', -2])).toBeNull()
		expect(normalizeStack(['stack-1', 2.5])).toBeNull()
		expect(normalizeStack(['stack-1', NaN])).toBeNull()
		expect(normalizeStack(['', 3])).toBeNull()
		expect(normalizeStack(['   ', 3])).toBeNull()
		expect(normalizeStack([null, 3])).toBeNull()
		expect(normalizeStack({ id: 'stack-1', assetCount: 1, primaryAssetId: 'a1' })).toBeNull()
		expect(normalizeStack({ id: 'stack-1', assetCount: 0, primaryAssetId: 'a1' })).toBeNull()
		expect(normalizeStack({ id: '', assetCount: 3, primaryAssetId: 'a1' })).toBeNull()
		expect(normalizeStack({ id: 'stack-1', primaryAssetId: 'a1' })).toBeNull()
	})
})

describe('getAssetStack', () => {
	it('extracts normalized stack metadata from an asset with a timeline tuple', () => {
		expect(getAssetStack({ id: 'asset-1', stack: ['stack-1', 4] })).toEqual({
			id: 'stack-1',
			count: 4,
			primaryAssetId: null,
		})
	})

	it('extracts normalized stack metadata from a full asset response object', () => {
		expect(getAssetStack({
			id: 'asset-2',
			stack: { id: 'stack-2', assetCount: 3, primaryAssetId: 'asset-1' },
		})).toEqual({
			id: 'stack-2',
			count: 3,
			primaryAssetId: 'asset-1',
		})
	})

	it('returns null for non-stacked or missing assets', () => {
		expect(getAssetStack(null)).toBeNull()
		expect(getAssetStack(undefined)).toBeNull()
		expect(getAssetStack({ id: 'asset-1' })).toBeNull()
		expect(getAssetStack({ id: 'asset-1', stack: null })).toBeNull()
	})
})
