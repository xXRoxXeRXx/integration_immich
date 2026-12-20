/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { computed, ref, toValue } from 'vue'
import { filterTagTree, flattenVisibleTree } from '../services/tagTree.js'

/**
 * Shared state and helpers for filtering and expanding/collapsing a tag tree.
 *
 * @param {import('vue').MaybeRefOrGetter<Array<object>>} treeSource
 */
export function useTagTree(treeSource) {
	const searchQuery = ref('')
	const expandedIds = ref(new Set())

	const filteredResult = computed(() => filterTagTree(toValue(treeSource), searchQuery.value))

	const effectiveExpandedIds = computed(() => {
		if (!searchQuery.value.trim() || filteredResult.value.autoExpandedIds.size === 0) {
			return expandedIds.value
		}
		return new Set([...expandedIds.value, ...filteredResult.value.autoExpandedIds])
	})

	const visibleRows = computed(() => flattenVisibleTree(filteredResult.value.nodes, effectiveExpandedIds.value))

	function toggleExpand(tagId) {
		const next = new Set(expandedIds.value)
		if (next.has(tagId)) {
			next.delete(tagId)
		} else {
			next.add(tagId)
		}
		expandedIds.value = next
	}

	function expandIds(ids) {
		if (!Array.isArray(ids) || ids.length === 0) return
		const next = new Set(expandedIds.value)
		for (const id of ids) {
			if (id) next.add(id)
		}
		expandedIds.value = next
	}

	return {
		searchQuery,
		expandedIds,
		visibleRows,
		toggleExpand,
		expandIds,
	}
}
