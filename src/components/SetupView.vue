<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div class="setup-view">
		<NcEmptyContent :name="t('integration_immich', 'Connect to Immich')"
			:description="description">
			<template #icon>
				<ImageMultipleIcon :size="64" />
			</template>
			<template #action>
				<div class="setup-view__actions">
					<NcButton v-if="features.oauth"
						variant="primary"
						:disabled="busy"
						@click="signIn">
						<template #icon>
							<NcLoadingIcon v-if="busy" :size="20" />
						</template>
						{{ features.oauthButtonText || t('integration_immich', 'Connect with single sign-on') }}
					</NcButton>
					<NcButton :variant="features.oauth ? 'secondary' : 'primary'" :href="settingsUrl">
						{{ t('integration_immich', 'Open settings') }}
					</NcButton>
				</div>
				<p v-if="waiting" class="setup-view__hint">
					{{ t('integration_immich', 'Finish the sign-in in the window that opened.') }}
				</p>
				<NcNoteCard v-if="message" type="error">
					{{ message }}
				</NcNoteCard>
			</template>
		</NcEmptyContent>
	</div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { NcEmptyContent, NcButton, NcLoadingIcon, NcNoteCard } from '@nextcloud/vue'
import { translate as t } from '@nextcloud/l10n'
import { generateUrl } from '@nextcloud/router'
import { getConfig, getAccountFeatures, accountOAuthStart } from '../services/api.js'
import { signInWithPopup } from '../services/oauthPopup.js'
import ImageMultipleIcon from 'vue-material-design-icons/ImageMultipleOutline.vue'

const props = defineProps({
	// The server the administrator suggests (app value default_server_url), or ''.
	defaultServerUrl: { type: String, default: '' },
})
// Emitted once the person is signed in, so the page can load their library.
const emit = defineEmits(['connected'])

const settingsUrl = generateUrl('/settings/user/integration_immich')
const features = ref({})
const busy = ref(false)
const waiting = ref(false)
const message = ref('')
let signInWindow = null

const description = computed(() => features.value.oauth
	? t('integration_immich', 'Immich is not set up for your account yet. Sign in with single sign-on to see your photos and videos here.')
	: t('integration_immich', 'Immich is not set up for your account yet. Connect your Immich account in the personal settings.'))

onMounted(async () => {
	if (!props.defaultServerUrl) return
	try {
		features.value = (await getAccountFeatures(props.defaultServerUrl)).data ?? {}
	} catch {
		// Unknown: the settings stay the way to connect.
	}
})

async function signIn() {
	message.value = ''
	signInWindow?.cancel()
	busy.value = true
	const current = signInWithPopup(
		async () => (await accountOAuthStart(props.defaultServerUrl)).data.url,
		async () => (await getConfig()).data.uses_account === true,
	)
	signInWindow = current
	try {
		await current.opened
	} catch (e) {
		message.value = e.response?.data?.error || e.message
		return
	} finally {
		busy.value = false
	}
	waiting.value = true
	const signedIn = await current.done
	if (signInWindow !== current) return
	signInWindow = null
	waiting.value = false
	if (signedIn) emit('connected')
}

onBeforeUnmount(() => {
	signInWindow?.cancel()
	signInWindow = null
})
</script>

<style scoped>
.setup-view {
	display: flex;
	justify-content: center;
	padding: 0 16px;
}

.setup-view__actions {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	justify-content: center;
}

.setup-view__hint {
	margin-top: 12px;
	text-align: center;
	color: var(--color-text-maxcontrast);
}
</style>
