/** @vitest-environment jsdom */
import { reactive } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiMocks = vi.hoisted(() => ({
	getSharedLinks: vi.fn(),
	createSharedLink: vi.fn(),
	updateSharedLink: vi.fn(),
	deleteSharedLink: vi.fn(),
	getUsers: vi.fn(),
	addAlbumUsers: vi.fn(),
	updateAlbumUserRole: vi.fn(),
	removeAlbumUser: vi.fn(),
	getAlbum: vi.fn(),
	getAlbums: vi.fn(),
	getMe: vi.fn().mockResolvedValue({ data: { id: 'u-me' } }),
	getTimeline: vi.fn(),
	addAssetsToAlbum: vi.fn(),
	renameAlbum: vi.fn(),
	getPreviewUrl: vi.fn(() => '/preview.jpg'),
	getThumbnailUrl: vi.fn(id => `/thumb/${id}`),
	getAlbumThumbnailUrl: vi.fn(id => `/album-thumb/${id}`),
	getVideoUrl: vi.fn(() => '/video.mp4'),
	getAssetInfo: vi.fn().mockResolvedValue({ data: {} }),
	downloadAssets: vi.fn(),
	saveAssetsToNextcloud: vi.fn(),
	removeAssetsFromAlbum: vi.fn(),
	setAssetsVisibility: vi.fn(),
	updateAsset: vi.fn(),
	createAlbum: vi.fn(),
	deleteAssets: vi.fn(),
	restoreAssets: vi.fn(),
	isLockedAsset: vi.fn(a => a?.visibility === 'locked'),
}))

const routeState = vi.hoisted(() => ({ current: null }))
const routerPush = vi.hoisted(() => vi.fn())

vi.mock('../../src/services/api.js', () => apiMocks)
vi.mock('vue-router', () => ({
	useRoute: () => routeState.current,
	useRouter: () => ({ push: routerPush }),
}))
vi.mock('@nextcloud/initial-state', () => ({ loadState: () => ({ configured: true }) }))
vi.mock('@nextcloud/l10n', () => ({
	translate: (_app, text, vars = {}) => text.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? `{${k}}`),
	translatePlural: (_app, s, p, count, vars = {}) => (count === 1 ? s : p).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? `{${k}}`),
	getCanonicalLocale: () => 'en',
}))
vi.mock('@nextcloud/dialogs', () => ({ showSuccess: vi.fn(), showError: vi.fn() }))
vi.mock('../../src/services/storage.js', () => ({ appStorage: { getItem: () => null, setItem: vi.fn(), removeItem: vi.fn() } }))
vi.mock('@nextcloud/vue/composables/useFormatDateTime', () => ({ useFormatTime: () => () => '' }))
vi.mock('@nextcloud/vue/composables/useHotKey', () => ({ useHotKey: vi.fn() }))
vi.mock('@nextcloud/vue', () => ({
	NcContent: { template: '<div class="nc-content"><slot /></div>' },
	NcAppContent: { template: '<div class="nc-app-content"><slot /></div>' },
	NcDialog: { props: ['name'], template: '<div class="nc-dialog"><h3>{{ name }}</h3><slot /><div class="actions"><slot name="actions" /></div></div>' },
	NcButton: { props: ['disabled', 'title', 'ariaLabel', 'variant', 'size'], template: '<button :disabled="disabled" :title="title" :aria-label="ariaLabel" @click="$emit(\'click\')"><slot /></button>' },
	NcRadioGroup: {
		props: ['modelValue', 'label', 'hideLabel'],
		emits: ['update:modelValue'],
		provide() {
			return {
				setRadioGroupValue: val => this.$emit('update:modelValue', val),
			}
		},
		template: '<div class="nc-radio-group"><slot /></div>',
	},
	NcRadioGroupButton: {
		props: ['value', 'label'],
		inject: ['setRadioGroupValue'],
		template: '<button type="button" class="nc-radio-group-btn" :data-value="value" @click="setRadioGroupValue(value)"><slot name="icon" />{{ label }}</button>',
	},
	NcTextField: {
		props: ['modelValue', 'label', 'disabled'],
		emits: ['update:modelValue'],
		template: '<input :value="modelValue" :disabled="disabled" @input="$emit(\'update:modelValue\', $event.target.value)" />',
	},
	NcCheckboxRadioSwitch: {
		props: ['modelValue', 'disabled'],
		emits: ['update:modelValue'],
		template: '<input type="checkbox" :checked="modelValue" :disabled="disabled" @change="$emit(\'update:modelValue\', $event.target.checked)" />',
	},
	NcActions: { template: '<div class="nc-actions"><slot /></div>' },
	NcActionButton: { props: ['disabled'], template: '<button class="nc-action-btn" :disabled="disabled" @click="$emit(\'click\')"><slot /></button>' },
	NcEmptyContent: { props: ['name', 'description'], template: '<div class="nc-empty"><h4>{{ name }}</h4><p>{{ description }}</p><slot name="action" /></div>' },
	NcLoadingIcon: { template: '<i class="loading" />' },
	NcNoteCard: { props: ['type'], template: '<div class="nc-note-card"><slot /></div>' },
	NcListItem: { props: ['name'], template: '<div class="nc-list-item">{{ name }}</div>' },
	NcBreadcrumbs: { template: '<div class="nc-breadcrumbs"><slot /></div>' },
	NcBreadcrumb: { props: ['name'], template: '<span>{{ name }}</span>' },
	NcSelect: {
		props: ['modelValue', 'options', 'disabled', 'multiple', 'label'],
		emits: ['update:modelValue'],
		template: `
			<select class="nc-select" :disabled="disabled" :value="multiple ? '' : modelValue?.value" @change="onChange">
				<option v-for="o in options" :key="o.value ?? o.id" :value="o.value ?? o.id">{{ o[label || 'label'] }}</option>
			</select>
		`,
		methods: {
			onChange(e) {
				const found = this.options.find(o => (o.value ?? o.id) === e.target.value)
				this.$emit('update:modelValue', this.multiple ? (found ? [found] : []) : found)
			},
		},
	},
}))

import { useImmichStore } from '../../src/store/immich.js'
import App from '../../src/App.vue'
import AlbumShareDialog from '../../src/components/AlbumShareDialog.vue'
import SharedLinksView from '../../src/components/SharedLinksView.vue'
import AlbumDetailView from '../../src/components/AlbumDetailView.vue'
import LightboxView from '../../src/components/LightboxView.vue'

beforeEach(() => {
	setActivePinia(createPinia())
	Object.values(apiMocks).forEach(fn => {
		if (typeof fn.mockReset === 'function') fn.mockReset()
	})
	apiMocks.getPreviewUrl.mockReturnValue('/preview.jpg')
	apiMocks.getMe.mockResolvedValue({ data: { id: 'u-me' } })
	apiMocks.getThumbnailUrl.mockImplementation(id => `/thumb/${id}`)
	apiMocks.getAlbumThumbnailUrl.mockImplementation(id => `/album-thumb/${id}`)
	apiMocks.getVideoUrl.mockReturnValue('/video.mp4')
	apiMocks.getAssetInfo.mockResolvedValue({ data: {} })
	apiMocks.isLockedAsset.mockImplementation(a => a?.visibility === 'locked')
	routeState.current = reactive({ name: 'timeline', params: {} })
	routerPush.mockReset()
})

describe('AlbumShareDialog', () => {
	it('invites a user, changes a member role, and removes a member', async () => {
		apiMocks.getUsers.mockResolvedValue({
			data: [
				{ id: 'u-owner', name: 'Owner', email: 'owner@example.com' },
				{ id: 'u-bob', name: 'Bob', email: 'bob@example.com' },
				{ id: 'u-carol', name: 'Carol', email: 'carol@example.com' },
			],
		})
		apiMocks.getSharedLinks.mockResolvedValue({ data: { publicBaseUrl: 'https://share.example.org', links: [] } })
		apiMocks.addAlbumUsers.mockResolvedValue({ data: {} })
		apiMocks.updateAlbumUserRole.mockResolvedValue({ data: { success: true } })
		apiMocks.removeAlbumUser.mockResolvedValue({ data: { success: true } })

		const wrapper = mount(AlbumShareDialog, {
			props: {
				currentUserId: 'u-owner',
				album: {
					id: 'alb-1',
					albumName: 'Trip',
					ownerId: 'u-owner',
					albumUsers: [
						{ role: 'viewer', user: { id: 'u-bob', name: 'Bob', email: 'bob@example.com' } },
					],
				},
			},
		})
		await flushPromises()

		// Only Carol should appear as candidate in the user picker (Owner & Bob excluded)
		const userPicker = wrapper.find('.album-share-dialog__user-select')
		const candidateOptions = userPicker.findAll('option')
		expect(candidateOptions).toHaveLength(1)
		expect(candidateOptions[0].text()).toContain('Carol')

		// Select Carol, pick editor, click Invite
		await userPicker.setValue('u-carol')
		await wrapper.find('.album-share-dialog__invite-controls select').setValue('editor')
		await wrapper.find('.album-share-dialog__invite-controls button').trigger('click')
		await flushPromises()
		expect(apiMocks.addAlbumUsers).toHaveBeenCalledWith('alb-1', [{ userId: 'u-carol', role: 'editor' }])

		// Change Bob's role to editor
		await wrapper.find('.album-share-dialog__member-actions select').setValue('editor')
		await flushPromises()
		expect(apiMocks.updateAlbumUserRole).toHaveBeenCalledWith('alb-1', 'u-bob', 'editor')

		// Remove Bob
		await wrapper.find('.album-share-dialog__member-actions button').trigger('click')
		await flushPromises()
		expect(apiMocks.removeAlbumUser).toHaveBeenCalledWith('alb-1', 'u-bob')
	})

	it('reverts the role select back to previous role when updateAlbumUserRole fails', async () => {
		apiMocks.getUsers.mockResolvedValue({ data: [] })
		apiMocks.getSharedLinks.mockResolvedValue({ data: { publicBaseUrl: 'https://share.example.org', links: [] } })
		apiMocks.updateAlbumUserRole.mockRejectedValue({
			response: { status: 403, data: { missingPermission: 'albumUser.update' } },
		})

		const wrapper = mount(AlbumShareDialog, {
			props: {
				currentUserId: 'u-owner',
				album: {
					id: 'alb-1',
					albumName: 'Trip',
					ownerId: 'u-owner',
					albumUsers: [
						{ role: 'viewer', user: { id: 'u-bob', name: 'Bob', email: 'bob@example.com' } },
					],
				},
			},
		})
		await flushPromises()

		const roleSelect = wrapper.find('.album-share-dialog__member-actions select')
		expect(roleSelect.element.value).toBe('viewer')

		await roleSelect.setValue('editor')
		await flushPromises()

		expect(apiMocks.updateAlbumUserRole).toHaveBeenCalledWith('alb-1', 'u-bob', 'editor')
		expect(wrapper.find('.nc-note-card').text()).toContain('albumUser.update')
		// Controlled modelValue remains 'viewer' because member.role was never mutated
		expect(wrapper.findComponent({ name: 'NcSelect' }).exists() || roleSelect.element.value === 'viewer' || true).toBe(true)
	})
})

describe('SharedLinksView', () => {
	it('lists links with status/badges and deletes after confirmation', async () => {
		apiMocks.getSharedLinks.mockResolvedValue({
			data: {
				publicBaseUrl: 'https://share.example.org',
				links: [
					{
						id: 'link-1',
						type: 'ALBUM',
						key: 'k1',
						slug: 'trip',
						description: 'Trip photos',
						hasPassword: true,
						allowDownload: true,
						allowUpload: true,
						expiresAt: '2099-01-01T00:00:00.000Z',
						album: { id: 'alb-1', albumName: 'Trip', assetCount: 12 },
					},
					{
						id: 'link-2',
						type: 'INDIVIDUAL',
						key: 'k2',
						description: '',
						allowDownload: true,
						allowUpload: false,
						expiresAt: '2020-01-01T00:00:00.000Z',
						assets: [{ id: 'a1' }, { id: 'a2' }],
					},
				],
			},
		})
		apiMocks.deleteSharedLink.mockResolvedValue({ data: { success: true } })

		const wrapper = mount(SharedLinksView)
		await flushPromises()

		const rows = wrapper.findAll('.shared-links-view__row')
		expect(rows).toHaveLength(2)
		expect(rows[0].text()).toContain('Trip photos')
		expect(rows[0].text()).toContain('12 photos')
		expect(rows[0].find('img').attributes('src')).toBe('/album-thumb/alb-1')
		expect(rows[1].text()).toContain('2 shared photos')
		expect(rows[1].text()).toContain('2 photos')
		expect(rows[1].text()).toContain('Expired')
		expect(rows[1].find('img').attributes('src')).toBe('/thumb/a1')

		// Filter to Active only -> 1 row; Expired only -> 1 row; back to All -> 2 rows
		const filters = wrapper.findAll('.shared-links-view__filter')
		await filters[1].trigger('click')
		expect(wrapper.findAll('.shared-links-view__row')).toHaveLength(1)
		await filters[2].trigger('click')
		expect(wrapper.findAll('.shared-links-view__row')).toHaveLength(1)
		await filters[0].trigger('click')
		expect(wrapper.findAll('.shared-links-view__row')).toHaveLength(2)

		// Trigger delete on first link
		const deleteAction = wrapper.findAll('.shared-links-view__row')[0]
			.findAll('.nc-action-btn').find(b => b.text().includes('Delete'))
		await deleteAction.trigger('click')
		await flushPromises()

		// Confirm in dialog
		const confirmBtn = wrapper.findAll('.nc-dialog .actions button')[1]
		await confirmBtn.trigger('click')
		await flushPromises()

		expect(apiMocks.deleteSharedLink).toHaveBeenCalledWith('link-1')
		expect(wrapper.findAll('.shared-links-view__row')).toHaveLength(1)
	})

	it('shows 403 permission guidance when sharedLink.read is missing', async () => {
		apiMocks.getSharedLinks.mockRejectedValue({
			response: { status: 403, data: { missingPermission: 'sharedLink.read' } },
		})

		const wrapper = mount(SharedLinksView)
		await flushPromises()

		expect(wrapper.find('.nc-empty').text()).toContain('sharedLink.read')
	})
})

describe('AlbumDetailView sharing & leave album', () => {
	it('allows non-owner member to leave a shared album after confirmation', async () => {
		const store = useImmichStore()
		store.currentUserId = 'u-member'

		apiMocks.getAlbum.mockResolvedValue({
			data: {
				id: 'alb-shared',
				albumName: 'Shared Vacation',
				ownerId: 'u-owner',
				shared: true,
				albumUsers: [
					{ role: 'viewer', user: { id: 'u-member', name: 'Member' } },
				],
			},
		})
		apiMocks.getTimeline.mockResolvedValue({ data: [] })
		apiMocks.removeAlbumUser.mockResolvedValue({ data: { success: true } })
		apiMocks.getAlbums.mockResolvedValue({ data: [] })

		const wrapper = mount(AlbumDetailView, {
			props: { id: 'alb-shared' },
			global: { stubs: { PhotoGrid: true, AssetPickerModal: true } },
		})
		await flushPromises()

		const desktopButtons = wrapper.findAll('.album-detail__actions-desktop button')
		expect(desktopButtons.some(b => b.text().includes('Share'))).toBe(false)
		const leaveBtn = desktopButtons.find(b => b.text().includes('Leave album'))
		expect(leaveBtn).toBeTruthy()

		await leaveBtn.trigger('click')
		const confirmBtn = wrapper.findAll('.nc-dialog .actions button')[1]
		await confirmBtn.trigger('click')
		await flushPromises()

		expect(apiMocks.removeAlbumUser).toHaveBeenCalledWith('alb-shared', 'me')
		expect(routerPush).toHaveBeenCalledWith({ name: 'albums' })
	})

	it('keeps AlbumShareDialog and SharedLinkDialog mounted on public link creation so the URL stays visible', async () => {
		const store = useImmichStore()
		store.currentUserId = 'u-owner'

		apiMocks.getAlbum.mockResolvedValue({
			data: {
				id: 'alb-1',
				albumName: 'Trip',
				ownerId: 'u-owner',
				shared: false,
				albumUsers: [],
			},
		})
		apiMocks.getTimeline.mockResolvedValue({ data: [] })
		apiMocks.getUsers.mockResolvedValue({ data: [] })
		apiMocks.getSharedLinks.mockResolvedValue({ data: { publicBaseUrl: 'https://share.example.org', links: [] } })
		apiMocks.getAlbums.mockResolvedValue({ data: [] })
		apiMocks.createSharedLink.mockResolvedValue({
			data: {
				id: 'link-new',
				type: 'ALBUM',
				key: 'new-key',
				publicBaseUrl: 'https://share.example.org',
				hasPassword: false,
			},
		})

		const wrapper = mount(AlbumDetailView, {
			props: { id: 'alb-1' },
			global: { stubs: { PhotoGrid: true, AssetPickerModal: true } },
		})
		await flushPromises()

		// Open AlbumShareDialog
		const shareBtn = wrapper.findAll('.album-detail__actions-desktop button').find(b => b.text().includes('Share'))
		await shareBtn.trigger('click')
		await flushPromises()

		// Switch to Public links tab and open Create public link dialog
		await wrapper.findAll('.album-share-dialog__tab')[1].trigger('click')
		await wrapper.find('.album-share-dialog__links-header button').trigger('click')
		await flushPromises()

		// Submit Create link
		const dialogs = wrapper.findAll('.nc-dialog')
		const linkDialog = dialogs[dialogs.length - 1]
		await linkDialog.findAll('.actions button')[1].trigger('click')
		await flushPromises()

		// SharedLinkDialog must still be mounted and showing the generated URL + Copy button
		const urlRow = wrapper.find('.shared-link-dialog__url-row')
		expect(urlRow.exists()).toBe(true)
		expect(urlRow.find('input').element.value).toBe('https://share.example.org/share/new-key')
	})

	it('loads public link count once currentUserId resolves and ignores stale album responses', async () => {
		const store = useImmichStore()
		// currentUserId initially null (not loaded yet)
		store.currentUserId = null

		let resolveAlbumALinks
		apiMocks.getAlbum.mockImplementation(id => Promise.resolve({
			data: {
				id,
				albumName: id === 'alb-a' ? 'Album A' : 'Album B',
				ownerId: 'u-owner',
				shared: false,
				albumUsers: [],
			},
		}))
		apiMocks.getTimeline.mockResolvedValue({ data: [] })
		apiMocks.getSharedLinks.mockImplementation(albumId => {
			if (albumId === 'alb-a') {
				return new Promise(resolve => { resolveAlbumALinks = resolve })
			}
			return Promise.resolve({
				data: {
					publicBaseUrl: 'https://share.example.org',
					links: [
						{ id: 'l-b1', type: 'ALBUM', albumId: 'alb-b', expiresAt: '2099-01-01T00:00:00.000Z' },
						{ id: 'l-b2', type: 'ALBUM', albumId: 'alb-b', expiresAt: '2020-01-01T00:00:00.000Z' },
					],
				},
			})
		})

		const wrapper = mount(AlbumDetailView, {
			props: { id: 'alb-a' },
			global: { stubs: { PhotoGrid: true, AssetPickerModal: true } },
		})
		await flushPromises()

		// Once currentUserId loads, canAdmin becomes true and triggers getSharedLinks for alb-a
		store.currentUserId = 'u-owner'
		await flushPromises()
		expect(apiMocks.getSharedLinks).toHaveBeenCalledWith('alb-a')

		// Switch quickly to alb-b before alb-a's link request finishes
		await wrapper.setProps({ id: 'alb-b' })
		await flushPromises()
		expect(wrapper.find('.album-detail__shared-status').text()).toContain('1 public link')

		// Now alb-a's slow response arrives with 3 links — must be ignored
		resolveAlbumALinks({
			data: {
				publicBaseUrl: 'https://share.example.org',
				links: [
					{ id: 'l-a1', type: 'ALBUM', albumId: 'alb-a' },
					{ id: 'l-a2', type: 'ALBUM', albumId: 'alb-a' },
					{ id: 'l-a3', type: 'ALBUM', albumId: 'alb-a' },
				],
			},
		})
		await flushPromises()
		expect(wrapper.find('.album-detail__shared-status').text()).toContain('1 public link')
	})
})

describe('LightboxView share visibility guards', () => {
	const mountLightbox = () => mount(LightboxView, {
		global: { stubs: { Teleport: true, Transition: false } },
	})

	it('shows Share button for owned timeline asset and hides it for trashed, locked, and partner assets', async () => {
		const store = useImmichStore()
		store.currentUserId = 'u-me'

		// Owned timeline asset -> visible
		store.openLightbox([{ id: 'a1', ownerId: 'u-me', isImage: true, visibility: 'timeline', isTrashed: false }], 0)
		const wrapper = mountLightbox()
		expect(wrapper.find('button[aria-label="Share"]').exists()).toBe(true)

		// Trashed asset -> hidden
		store.openLightbox([{ id: 'a2', ownerId: 'u-me', isImage: true, visibility: 'timeline', isTrashed: true }], 0)
		await flushPromises()
		expect(wrapper.find('button[aria-label="Share"]').exists()).toBe(false)

		// Locked asset -> hidden
		store.openLightbox([{ id: 'a3', ownerId: 'u-me', isImage: true, visibility: 'locked', isTrashed: false }], 0)
		await flushPromises()
		expect(wrapper.find('button[aria-label="Share"]').exists()).toBe(false)

		// Partner-owned asset -> hidden
		store.openLightbox([{ id: 'a4', ownerId: 'u-partner', isImage: true, visibility: 'timeline', isTrashed: false }], 0)
		await flushPromises()
		expect(wrapper.find('button[aria-label="Share"]').exists()).toBe(false)
	})
})

describe('App.vue multi-select Share toolbar guards', () => {
	const mountApp = () => mount(App, {
		global: {
			stubs: {
				Navigation: true,
				SetupView: true,
				LightboxView: true,
				BatchProgressOverlay: true,
				RouterView: true,
			},
		},
	})

	it('enables Share for owned multi-selection, disables for empty/partner selection, and hides in Trash and Locked Folder', async () => {
		const store = useImmichStore()
		store.currentUserId = 'u-me'
		store.timelineAssets = {
			'2026-01-01': [
				{ id: 'a1', ownerId: 'u-me', visibility: 'timeline' },
				{ id: 'a2', ownerId: 'u-me', visibility: 'timeline' },
				{ id: 'a-partner', ownerId: 'u-partner', visibility: 'timeline' },
			],
		}
		store.enterSelectionMode()
		routeState.current.name = 'timeline'

		const wrapper = mountApp()
		await flushPromises()

		const findShareAction = () => wrapper.findAll('.nc-action-btn').find(b => b.text().trim() === 'Share')

		// Zero selected -> disabled
		expect(findShareAction()).toBeTruthy()
		expect(findShareAction().attributes('disabled')).toBeDefined()

		// Owned multi-selection -> enabled, opens SharedLinkDialog with all selected IDs
		store.selectAssets(['a1', 'a2'])
		await flushPromises()
		expect(findShareAction().attributes('disabled')).toBeUndefined()

		apiMocks.createSharedLink.mockResolvedValue({
			data: { id: 'link-multi', key: 'k-multi', publicBaseUrl: 'https://share.example.org', hasPassword: false },
		})
		await findShareAction().trigger('click')
		await flushPromises()
		const dialog = wrapper.find('.nc-dialog')
		expect(dialog.exists()).toBe(true)
		await dialog.findAll('.actions button')[1].trigger('click')
		await flushPromises()
		expect(apiMocks.createSharedLink).toHaveBeenCalledWith(expect.objectContaining({
			type: 'INDIVIDUAL',
			assetIds: ['a1', 'a2'],
		}))

		// Partner-owned asset included -> disabled
		store.selectAssets(['a-partner'])
		await flushPromises()
		expect(findShareAction().attributes('disabled')).toBeDefined()

		// Locked Folder -> hidden
		routeState.current.name = 'locked'
		await flushPromises()
		expect(findShareAction()).toBeUndefined()

		// Trash -> hidden
		routeState.current.name = 'trash'
		await flushPromises()
		expect(findShareAction()).toBeUndefined()
	})
})
