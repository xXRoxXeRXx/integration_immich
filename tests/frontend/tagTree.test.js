import { describe, expect, it } from 'vitest'
import {
	buildTagTree,
	filterTagTree,
	flattenVisibleTree,
	getTagAncestors,
	getTagDescendantIds,
} from '../../src/services/tagTree.js'

const sampleTags = [
	{ id: 't-travel', name: 'Travel', value: 'Travel', color: '#3b82f6', parentId: null },
	{ id: 't-2025', name: '2025', value: 'Travel/2025', color: null, parentId: 't-travel' },
	{ id: 't-japan', name: 'Japan', value: 'Travel/2025/Japan', color: '#ef4444', parentId: 't-2025' },
	{ id: 't-italy', name: 'Italy', value: 'Travel/2025/Italy', color: '#22c55e', parentId: 't-2025' },
	{ id: 't-family', name: 'Family', value: 'Family', color: '#f59e0b', parentId: null },
]

describe('tagTree', () => {
	it('builds a nested hierarchy sorted alphabetically at every level', () => {
		const tree = buildTagTree(sampleTags)

		expect(tree.map(n => n.id)).toEqual(['t-family', 't-travel'])
		expect(tree[1].children.map(n => n.id)).toEqual(['t-2025'])
		expect(tree[1].children[0].children.map(n => n.id)).toEqual(['t-italy', 't-japan'])
	})

	it('places orphan tags at root level and ignores self/cyclic parent references', () => {
		const tags = [
			{ id: 'orphan', name: 'Orphan', value: 'Missing/Orphan', color: null, parentId: 'does-not-exist' },
			{ id: 'a', name: 'A', value: 'A', color: null, parentId: 'b' },
			{ id: 'b', name: 'B', value: 'B', color: null, parentId: 'a' },
		]

		const tree = buildTagTree(tags)
		const allIds = []
		const visit = nodes => {
			for (const n of nodes) {
				allIds.push(n.id)
				visit(n.children)
			}
		}
		visit(tree)

		expect(allIds.sort()).toEqual(['a', 'b', 'orphan'])
		expect(tree.some(n => n.id === 'orphan')).toBe(true)
	})

	it('returns the full tree with no auto-expanded branches when query is blank', () => {
		const tree = buildTagTree(sampleTags)
		const result = filterTagTree(tree, '   ')

		expect(result.nodes).toEqual(tree)
		expect(result.autoExpandedIds.size).toBe(0)
	})

	it('filters matching descendants and auto-expands their ancestor branches', () => {
		const tree = buildTagTree(sampleTags)
		const result = filterTagTree(tree, 'japan')

		expect(result.nodes.map(n => n.id)).toEqual(['t-travel'])
		expect(result.nodes[0].children.map(n => n.id)).toEqual(['t-2025'])
		expect(result.nodes[0].children[0].children.map(n => n.id)).toEqual(['t-japan'])
		expect(result.autoExpandedIds.has('t-travel')).toBe(true)
		expect(result.autoExpandedIds.has('t-2025')).toBe(true)
		expect(result.autoExpandedIds.has('t-japan')).toBe(false)
	})

	it('returns empty nodes when no tag matches the filter query', () => {
		const tree = buildTagTree(sampleTags)
		const result = filterTagTree(tree, 'nonexistent')

		expect(result.nodes).toEqual([])
		expect(result.autoExpandedIds.size).toBe(0)
	})

	it('flattens visible tree nodes according to expanded IDs with depth metadata', () => {
		const tree = buildTagTree(sampleTags)

		const collapsed = flattenVisibleTree(tree, new Set())
		expect(collapsed.map(r => [r.node.id, r.depth, r.hasChildren, r.isExpanded])).toEqual([
			['t-family', 0, false, false],
			['t-travel', 0, true, false],
		])

		const expanded = flattenVisibleTree(tree, new Set(['t-travel', 't-2025']))
		expect(expanded.map(r => [r.node.id, r.depth, r.hasChildren, r.isExpanded])).toEqual([
			['t-family', 0, false, false],
			['t-travel', 0, true, true],
			['t-2025', 1, true, true],
			['t-italy', 2, false, false],
			['t-japan', 2, false, false],
		])
	})

	it('computes root-to-tag ancestors and descendant IDs', () => {
		const byId = Object.fromEntries(sampleTags.map(t => [t.id, t]))

		expect(getTagAncestors('t-japan', byId).map(t => t.id)).toEqual(['t-travel', 't-2025', 't-japan'])
		expect(getTagDescendantIds('t-travel', sampleTags).sort()).toEqual(['t-2025', 't-italy', 't-japan'])
		expect(getTagDescendantIds('t-family', sampleTags)).toEqual([])
	})
})
