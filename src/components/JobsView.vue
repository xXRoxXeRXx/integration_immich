<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div class="jobs-view">
		<div class="jobs-view__bar">
			<h2>{{ t('integration_immich', 'Jobs and queues') }}</h2>
			<NcButton variant="secondary" :disabled="loading" @click="loadJobs">{{ t('integration_immich', 'Refresh') }}</NcButton>
		</div>
		<NcLoadingIcon v-if="loading && queueEntries.length === 0" :size="64" class="jobs-view__loading" />
		<NcEmptyContent v-else-if="error" :name="t('integration_immich', 'Error')" :description="error">
			<template #icon><AlertIcon :size="64" /></template>
		</NcEmptyContent>
		<template v-else>
			<section class="jobs-view__section">
				<h3>{{ t('integration_immich', 'Queues') }}</h3>
				<div v-if="queueEntries.length === 0" class="jobs-view__hint">{{ t('integration_immich', 'No queue data returned.') }}</div>
				<div v-else class="jobs-view__grid">
					<div v-for="entry in queueEntries" :key="entry.name" class="jobs-view__card">
						<strong>{{ entry.label }}</strong>
						<div class="jobs-view__numbers">
							<span>{{ entry.value.waiting ?? 0 }} {{ t('integration_immich', 'waiting') }}</span>
							<span>{{ entry.value.active ?? 0 }} {{ t('integration_immich', 'active') }}</span>
							<span>{{ entry.value.delayed ?? 0 }} {{ t('integration_immich', 'delayed') }}</span>
							<span>{{ entry.value.failed ?? 0 }} {{ t('integration_immich', 'failed') }}</span>
						</div>
					</div>
				</div>
			</section>
			<section class="jobs-view__section">
				<h3>{{ t('integration_immich', 'Start a manual job') }}</h3>
				<p class="jobs-view__hint">{{ t('integration_immich', 'These run Immich maintenance tasks such as face cleanup, memory creation or integrity checks. Some need Immich admin rights.') }}</p>
				<div class="jobs-view__actions">
					<NcButton v-for="job in manualJobs" :key="job" variant="secondary" :disabled="startingJob === job" @click="startJob(job)">{{ jobLabel(job) }}</NcButton>
				</div>
			</section>
		</template>
	</div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { NcButton, NcEmptyContent, NcLoadingIcon } from '@nextcloud/vue'
import { translate as t } from '@nextcloud/l10n'
import { showSuccess, showError } from '@nextcloud/dialogs'
import { getJobQueues, createManualJob, getManualJobNames } from '../services/api.js'
import AlertIcon from 'vue-material-design-icons/Alert.vue'
import CogIcon from 'vue-material-design-icons/CogOutline.vue'

const loading = ref(true)
const error = ref('')
const queues = ref(null)
const manualJobs = ref([])
const startingJob = ref('')

const queueLabels = {
	backgroundTask: 'Background task',
	backupDatabase: 'Database backup',
	duplicateDetection: 'Duplicate detection',
	editor: 'Editor',
	faceDetection: 'Face detection',
	facialRecognition: 'Facial recognition',
	integrityCheck: 'Integrity check',
	library: 'Library',
	metadataExtraction: 'Metadata extraction',
	migration: 'Migration',
	notifications: 'Notifications',
	ocr: 'OCR',
	search: 'Search',
	sidecar: 'Sidecar',
	smartSearch: 'Smart search',
	storageTemplateMigration: 'Storage template migration',
	thumbnailGeneration: 'Thumbnail generation',
	videoConversion: 'Video conversion',
	workflow: 'Workflow',
}

const queueEntries = computed(() => {
	const data = queues.value
	if (!data || typeof data !== 'object') return []
	return Object.entries(data)
		.filter(([, value]) => value && typeof value === 'object')
		.map(([name, value]) => ({ name, value, label: queueLabels[name] || name }))
})

function jobLabel(job) {
	return job
		.split('-')
		.map(word => word.charAt(0).toUpperCase() + word.slice(1))
		.join(' ')
}

async function loadJobs() {
	loading.value = true
	try {
		const [queuesRes, namesRes] = await Promise.all([getJobQueues(), getManualJobNames()])
		queues.value = queuesRes.data || null
		manualJobs.value = Array.isArray(namesRes.data?.jobs) ? namesRes.data.jobs : []
		error.value = ''
	} catch (e) {
		error.value = e.response?.data?.error || e.message
	} finally {
		loading.value = false
	}
}

async function startJob(job) {
	if (startingJob.value) return
	startingJob.value = job
	try {
		await createManualJob(job)
		showSuccess(t('integration_immich', 'Job started: {job}', { job: jobLabel(job) }))
		await loadJobs()
	} catch (e) {
		showError(t('integration_immich', 'Error starting job: {msg}', { msg: e.response?.data?.error || e.message }))
	} finally {
		startingJob.value = ''
	}
}

onMounted(loadJobs)
</script>

<style scoped>
.jobs-view { height: 100%; overflow-y: auto; padding: 24px 16px 16px; box-sizing: border-box; }
.jobs-view__bar { max-width: 1100px; margin: 0 auto 16px; display: flex; justify-content: space-between; align-items: center; gap: 12px; }
.jobs-view__bar h2 { margin: 0; font-size: 18px; }
.jobs-view__loading { display: block; margin: 48px auto; }
.jobs-view__section { max-width: 1100px; margin: 0 auto 28px; }
.jobs-view__section h3 { margin: 0 0 10px; font-size: 15px; }
.jobs-view__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 10px; }
.jobs-view__card { border: 1px solid var(--color-border); border-radius: var(--border-radius-large); padding: 12px; }
.jobs-view__numbers { display: flex; flex-wrap: wrap; gap: 8px 12px; margin-top: 8px; color: var(--color-text-maxcontrast); }
.jobs-view__hint { color: var(--color-text-maxcontrast); }
.jobs-view__actions { display: flex; flex-wrap: wrap; gap: 8px; }
</style>
