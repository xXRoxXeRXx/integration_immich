/**
 * SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
import { defineStore } from 'pinia'
import { translate as t } from '@nextcloud/l10n'
import {
	deleteTag as apiDeleteTag,
	getTags,
	updateTag as apiUpdateTag,
	upsertTags as apiUpsertTags,
} from '../services/api.js'
import { buildTagTree, normalizeTagPath } from '../services/tagTree.js'

const DEFAULT_CAPABILITIES = {
	canCreate: false,
	canUpdate: false,
	canDelete: false,
	canTagAssets: false,
}

let inFlightFetch = null
let fetchGeneration = 0

function normalizeCapabilities(raw) {
	if (!raw || typeof raw !== 'object') {
		return { ...DEFAULT_CAPABILITIES }
	}
	return {
		canCreate: raw.canCreate === true,
		canUpdate: raw.canUpdate === true,
		canDelete: raw.canDelete === true,
		canTagAssets: raw.canTagAssets === true,
	}
}

export const useTagsStore = defineStore('tags', {
	state: () => ({
		tags: [],
		capabilities: { ...DEFAULT_CAPABILITIES },
		loaded: false,
		loading: false,
		error: null,
		missingPermission: null,
	}),

	getters: {
		byId: state => Object.fromEntries(state.tags.map(tag => [tag.id, tag])),
		tree: state => buildTagTree(state.tags),
		sortedFlatTags: state => [...state.tags].sort((a, b) => (a.value || a.name || '').localeCompare(b.value || b.name || '', undefined, { sensitivity: 'base' })),
		hasWriteCapabilities: state => (
			state.capabilities.canCreate
			|| state.capabilities.canUpdate
			|| state.capabilities.canDelete
			|| state.capabilities.canTagAssets
		),
	},

	actions: {
		async fetchTags({ force = false } = {}) {
			if (this.loaded && !force) return
			if (!force && inFlightFetch) return inFlightFetch

			const myGen = ++fetchGeneration
			this.loading = true
			this.error = null
			this.missingPermission = null

			const request = (async () => {
				try {
					const response = await getTags()
					if (myGen !== fetchGeneration) return
					const data = response?.data ?? {}
					const rawTags = Array.isArray(data.tags) ? data.tags : []
					this.tags = rawTags
						.filter(tag => tag && typeof tag.id === 'string' && tag.id)
						.map(tag => ({
							id: tag.id,
							name: typeof tag.name === 'string' && tag.name ? tag.name : String(tag.value ?? ''),
							value: typeof tag.value === 'string' && tag.value ? tag.value : String(tag.name ?? ''),
							color: typeof tag.color === 'string' && tag.color.trim() ? tag.color.trim() : null,
							parentId: typeof tag.parentId === 'string' && tag.parentId ? tag.parentId : null,
						}))
					this.capabilities = normalizeCapabilities(data.capabilities)
					this.loaded = true
				} catch (e) {
					if (myGen !== fetchGeneration) return
					const responseData = e?.response?.data
					this.missingPermission = typeof responseData?.missingPermission === 'string'
						? responseData.missingPermission
						: null
					this.error = typeof responseData?.error === 'string'
						? responseData.error
						: (e?.message || t('integration_immich', 'Failed to load tags'))
				} finally {
					if (myGen === fetchGeneration) {
						this.loading = false
						inFlightFetch = null
					}
				}
			})()

			inFlightFetch = request
			return request
		},

		invalidate() {
			this.loaded = false
		},

		async createTag(path) {
			const normalized = normalizeTagPath(path)
			if (!normalized) {
				throw new Error('Tag path cannot be empty')
			}
			const response = await apiUpsertTags([normalized])
			this.invalidate()
			await this.fetchTags({ force: true })
			return Array.isArray(response?.data?.tags) ? response.data.tags : []
		},

		async updateTag(id, { color } = {}) {
			const payload = {
				color: color ? String(color).trim() : null,
			}
			const response = await apiUpdateTag(id, payload)
			this.invalidate()
			await this.fetchTags({ force: true })
			return response?.data ?? null
		},

		async deleteTag(id) {
			await apiDeleteTag(id)
			this.invalidate()
			await this.fetchTags({ force: true })
		},

		reset() {
			this.tags = []
			this.capabilities = { ...DEFAULT_CAPABILITIES }
			this.loaded = false
			this.loading = false
			this.error = null
			this.missingPermission = null
			inFlightFetch = null
		},
	},
})
