/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

function compareTags(a, b) {
	return (a.name || a.value || '').localeCompare(b.name || b.value || '', undefined, { sensitivity: 'base' })
}

function createsCycle(nodeId, parentId, byId) {
	let current = parentId
	const seen = new Set([nodeId])
	while (current) {
		if (seen.has(current)) return true
		seen.add(current)
		current = byId.get(current)?.parentId ?? null
	}
	return false
}

/**
 * Build a sorted hierarchical tree from flat Immich tag records.
 *
 * @param {Array<{id: string, name: string, value: string, color?: string|null, parentId?: string|null}>} tags
 * @return {Array<object>}
 */
export function buildTagTree(tags) {
	if (!Array.isArray(tags) || tags.length === 0) return []

	const nodes = new Map()
	for (const tag of tags) {
		if (!tag || typeof tag.id !== 'string' || !tag.id) continue
		nodes.set(tag.id, {
			id: tag.id,
			name: tag.name || tag.value || '',
			value: tag.value || tag.name || '',
			color: tag.color || null,
			parentId: tag.parentId || null,
			children: [],
		})
	}

	const roots = []
	for (const node of nodes.values()) {
		const parent = node.parentId ? nodes.get(node.parentId) : null
		if (parent && parent.id !== node.id && !createsCycle(node.id, parent.id, nodes)) {
			parent.children.push(node)
		} else {
			roots.push(node)
		}
	}

	const sortRecursive = list => {
		list.sort(compareTags)
		for (const item of list) {
			if (item.children.length > 0) sortRecursive(item.children)
		}
	}
	sortRecursive(roots)

	return roots
}

/**
 * Filter a tag tree by case-insensitive substring on tag name or full path.
 * Keeps matching nodes along with their ancestor branches, and returns the set
 * of ancestor node IDs that should be auto-expanded to reveal matching descendants.
 *
 * @param {Array<object>} tree
 * @param {string} query
 * @return {{ nodes: Array<object>, autoExpandedIds: Set<string> }}
 */
export function filterTagTree(tree, query) {
	const needle = String(query ?? '').trim().toLocaleLowerCase()
	const autoExpandedIds = new Set()
	if (!needle) {
		return { nodes: tree, autoExpandedIds }
	}

	function filterNodes(nodes) {
		const kept = []
		for (const node of nodes) {
			const filteredChildren = filterNodes(node.children || [])
			const selfMatches = (node.name || '').toLocaleLowerCase().includes(needle)
				|| (node.value || '').toLocaleLowerCase().includes(needle)

			if (filteredChildren.length > 0) {
				autoExpandedIds.add(node.id)
			}

			if (selfMatches || filteredChildren.length > 0) {
				kept.push({
					...node,
					children: filteredChildren,
				})
			}
		}
		return kept
	}

	return {
		nodes: filterNodes(tree),
		autoExpandedIds,
	}
}

/**
 * Flatten a tag tree into visible rows respecting expanded node IDs.
 *
 * @param {Array<object>} nodes
 * @param {Set<string>} expandedIds
 * @param {number} depth
 * @return {Array<{ node: object, depth: number, hasChildren: boolean, isExpanded: boolean }>}
 */
export function flattenVisibleTree(nodes, expandedIds, depth = 0) {
	const rows = []
	for (const node of nodes) {
		const hasChildren = Array.isArray(node.children) && node.children.length > 0
		const isExpanded = hasChildren && expandedIds.has(node.id)
		rows.push({ node, depth, hasChildren, isExpanded })
		if (isExpanded) {
			rows.push(...flattenVisibleTree(node.children, expandedIds, depth + 1))
		}
	}
	return rows
}

/**
 * Return the ancestor chain from root down to the given tag (inclusive).
 *
 * @param {string} tagId
 * @param {Record<string, object>} byId
 * @return {Array<object>}
 */
export function getTagAncestors(tagId, byId) {
	const chain = []
	const seen = new Set()
	let current = byId?.[tagId] ?? null
	while (current && !seen.has(current.id)) {
		seen.add(current.id)
		chain.unshift(current)
		current = current.parentId ? (byId[current.parentId] ?? null) : null
	}
	return chain
}

/**
 * Return all descendant tag IDs for the given parent tag ID.
 *
 * @param {string} tagId
 * @param {Array<object>} tags
 * @return {string[]}
 */
export function getTagDescendantIds(tagId, tags) {
	if (!tagId || !Array.isArray(tags)) return []
	const childrenByParent = new Map()
	for (const tag of tags) {
		if (!tag?.parentId) continue
		if (!childrenByParent.has(tag.parentId)) {
			childrenByParent.set(tag.parentId, [])
		}
		childrenByParent.get(tag.parentId).push(tag.id)
	}

	const result = []
	const queue = [...(childrenByParent.get(tagId) || [])]
	const seen = new Set([tagId])
	while (queue.length > 0) {
		const id = queue.shift()
		if (seen.has(id)) continue
		seen.add(id)
		result.push(id)
		for (const childId of childrenByParent.get(id) || []) {
			if (!seen.has(childId)) queue.push(childId)
		}
	}
	return result
}

/**
 * Normalize a hierarchical tag path by trimming segments and dropping empty ones.
 *
 * @param {string} rawPath
 * @return {string}
 */
export function normalizeTagPath(rawPath) {
	return String(rawPath ?? '')
		.split('/')
		.map(segment => segment.trim())
		.filter(Boolean)
		.join('/')
}

/**
 * Locate the target tag matching a normalized path from an upsert response or store list.
 *
 * @param {string} normalizedPath
 * @param {Array<object>} createdTags
 * @param {Array<object>} allTags
 * @return {object|null}
 */
export function findTagByPath(normalizedPath, createdTags = [], allTags = []) {
	const needle = normalizeTagPath(normalizedPath).toLocaleLowerCase()
	if (!needle) return null
	const matches = tag => (tag?.value || tag?.name || '').toLocaleLowerCase() === needle
	const created = Array.isArray(createdTags) ? createdTags : []
	const all = Array.isArray(allTags) ? allTags : []
	return created.find(matches)
		?? all.find(matches)
		?? (created.length > 0 ? created[created.length - 1] : null)
		?? null
}
