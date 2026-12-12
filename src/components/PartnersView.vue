<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div class="partners-view">
		<NcLoadingIcon v-if="store.loading && store.partners.length === 0"
			:size="64"
			class="partners-view__loading" />

		<NcEmptyContent v-else-if="store.error"
			:name="t('integration_immich', 'Error')"
			:description="store.error">
			<template #icon><AlertIcon :size="64" /></template>
		</NcEmptyContent>

		<NcEmptyContent v-else-if="store.partners.length === 0"
			:name="t('integration_immich', 'No partners')"
			:description="t('integration_immich', 'No one has shared an Immich library with you yet.')">
			<template #icon><AccountMultipleIcon :size="64" /></template>
		</NcEmptyContent>

		<div v-else class="partners-view__grid">
			<button v-for="partner in store.partners"
				:key="partner.id"
				class="partners-view__card"
				@click="openPartner(partner.id)">
				<span class="partners-view__avatar"><AccountIcon :size="32" /></span>
				<span class="partners-view__identity">
					<strong>{{ partner.name || partner.email || t('integration_immich', 'Unknown') }}</strong>
					<span v-if="partner.name && partner.email">{{ partner.email }}</span>
				</span>
			</button>
		</div>
		<section class="partners-view__sharing">
			<h2>{{ t('integration_immich', 'People I share with') }}</h2>
			<div v-if="sharedPartners.length === 0" class="partners-view__hint">{{ t('integration_immich', 'You are not sharing your library with anyone yet.') }}</div>
			<div v-for="partner in sharedPartners" :key="partner.id" class="partners-view__shared-row">
				<span>{{ partner.name || partner.email || partner.id }}</span>
				<label class="partners-view__timeline-toggle">
					<input type="checkbox" :checked="partner.inTimeline" :disabled="updatingPartnerId === partner.id" @change="togglePartnerTimeline(partner)">
					{{ t('integration_immich', 'Show in timeline') }}
				</label>
				<NcButton variant="tertiary" :disabled="removingPartnerId === partner.id" @click="deletePartnerSharing(partner)">{{ t('integration_immich', 'Remove') }}</NcButton>
			</div>
			<form class="partners-view__share-form" @submit.prevent="shareWithPartner">
				<select v-model="shareUserId" :aria-label="t('integration_immich', 'Person')">
					<option value="">{{ t('integration_immich', 'Choose a person') }}</option>
					<option v-for="user in shareableUsers" :key="user.id" :value="user.id">{{ user.name || user.email }}</option>
				</select>
				<NcButton variant="primary" type="submit" :disabled="!shareUserId || sharingPartner">{{ t('integration_immich', 'Share my library') }}</NcButton>
			</form>
		</section>
	</div>
</template>

<script setup>
import { useRouter } from 'vue-router'
import { ref, computed, onMounted } from 'vue'
import { NcEmptyContent, NcLoadingIcon, NcButton } from '@nextcloud/vue'
import { showSuccess, showError } from '@nextcloud/dialogs'
import { getSharedPartners, createPartner, updatePartner, removePartner, getUsers } from '../services/api.js'
import { translate as t } from '@nextcloud/l10n'
import { useImmichStore } from '../store/immich.js'
import AlertIcon from 'vue-material-design-icons/Alert.vue'
import AccountIcon from 'vue-material-design-icons/Account.vue'
import AccountMultipleIcon from 'vue-material-design-icons/AccountMultiple.vue'

const sharedPartners = ref([])
const allUsers = ref([])
const shareUserId = ref('')
const sharingPartner = ref(false)
const updatingPartnerId = ref('')
const removingPartnerId = ref('')

const store = useImmichStore()
const router = useRouter()

function openPartner(id) {
	router.push({ name: 'partner-detail', params: { id } })
}

async function loadSharing() {
	try {
		const [partnersRes, usersRes] = await Promise.all([getSharedPartners(), getUsers()])
		sharedPartners.value = Array.isArray(partnersRes.data) ? partnersRes.data : []
		allUsers.value = Array.isArray(usersRes.data) ? usersRes.data : []
	} catch (e) {
		showError(t('integration_immich', 'Error loading partner shares: {msg}', { msg: e.response?.data?.error || e.message }))
	}
}

const shareableUsers = computed(() => {
	const sharedIds = new Set(sharedPartners.value.map(p => p.id))
	return allUsers.value.filter(u => !sharedIds.has(u.id) && u.id !== store.currentUserId)
})

async function shareWithPartner() {
	if (!shareUserId.value || sharingPartner.value) return
	sharingPartner.value = true
	try {
		await createPartner(shareUserId.value)
		shareUserId.value = ''
		showSuccess(t('integration_immich', 'Library shared'))
		await loadSharing()
		await store.fetchPartners()
	} catch (e) {
		showError(t('integration_immich', 'Error sharing library: {msg}', { msg: e.response?.data?.error || e.message }))
	} finally {
		sharingPartner.value = false
	}
}

async function togglePartnerTimeline(partner) {
	if (updatingPartnerId.value) return
	updatingPartnerId.value = partner.id
	try {
		await updatePartner(partner.id, !partner.inTimeline)
		partner.inTimeline = !partner.inTimeline
	} catch (e) {
		showError(t('integration_immich', 'Error updating partner: {msg}', { msg: e.response?.data?.error || e.message }))
	} finally {
		updatingPartnerId.value = ''
	}
}

async function deletePartnerSharing(partner) {
	if (removingPartnerId.value) return
	removingPartnerId.value = partner.id
	try {
		await removePartner(partner.id)
		sharedPartners.value = sharedPartners.value.filter(p => p.id !== partner.id)
		showSuccess(t('integration_immich', 'Partner sharing removed'))
	} catch (e) {
		showError(t('integration_immich', 'Error removing partner: {msg}', { msg: e.response?.data?.error || e.message }))
	} finally {
		removingPartnerId.value = ''
	}
}

onMounted(async () => { await store.fetchPartners(); await loadSharing() })
</script>

<style scoped>
.partners-view {
	height: 100%;
	overflow-y: auto;
	padding: 24px 16px 16px;
	box-sizing: border-box;
}

.partners-view__loading {
	display: flex;
	justify-content: center;
	margin-top: 64px;
}

.partners-view__grid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
	gap: 12px;
}

.partners-view__card {
	display: flex;
	align-items: center;
	gap: 14px;
	min-height: 84px;
	padding: 16px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large);
	background: var(--color-main-background);
	color: var(--color-main-text);
	text-align: left;
	cursor: pointer;
	transition: background 0.15s ease;
}

.partners-view__card:hover {
	background: var(--color-background-hover);
}

.partners-view__avatar {
	display: grid;
	place-items: center;
	width: 52px;
	height: 52px;
	flex: 0 0 52px;
	border-radius: 50%;
	background: var(--color-background-dark);
}

.partners-view__identity {
	display: flex;
	flex-direction: column;
	min-width: 0;
	gap: 4px;
}

.partners-view__identity strong,
.partners-view__identity span {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.partners-view__identity span {
	font-size: 0.9em;
	color: var(--color-text-maxcontrast);
}
.partners-view__sharing { max-width: 1100px; margin: 32px auto 0; display: flex; flex-direction: column; gap: 10px; }
.partners-view__shared-row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.partners-view__hint { color: var(--color-text-maxcontrast); }
.partners-view__timeline-toggle { display: flex; align-items: center; gap: 6px; }
.partners-view__share-form { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 8px; }
</style>