<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<div class="jobs-view">
		<div class="jobs-view__bar">
			<h2 class="jobs-view__title"><CogIcon :size="22" />{{ t('integration_immich', 'Jobs and queues') }}</h2>
			<NcButton variant="secondary" :disabled="loading" @click="loadJobs"><template #icon><RefreshIcon :size="18" /></template>{{ t('integration_immich', 'Refresh') }}</NcButton>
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
						<div class="jobs-view__card-head">
							<component :is="queueIcon(entry.name)" :size="20" class="jobs-view__queue-icon" />
							<strong>{{ entry.label }}</strong>
							<NcButton v-if="manualJobForQueue(entry.name)" variant="primary" class="jobs-view__play"
								:disabled="startingJob === manualJobForQueue(entry.name)"
								:title="t('integration_immich', 'Start job: {job}', { job: jobLabel(manualJobForQueue(entry.name)) })"
								:aria-label="t('integration_immich', 'Start job: {job}', { job: jobLabel(manualJobForQueue(entry.name)) })"
								@click="startJob(manualJobForQueue(entry.name))">
								<template #icon><PlayIcon :size="18" /></template>
							</NcButton>
						</div>
						<p v-if="queueDescription(entry.name)" class="jobs-view__queue-desc">{{ queueDescription(entry.name) }}</p>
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
				<div class="jobs-view__manual-list">
					<div v-for="job in manualJobs" :key="job" class="jobs-view__job-card" :class="{ 'jobs-view__job-card--danger': isDangerousJob(job) }">
						<div class="jobs-view__job-text">
							<strong class="jobs-view__job-name"><PlayIcon :size="16" class="jobs-view__job-play" />{{ jobLabel(job) }}</strong>
							<span v-if="jobDescription(job)" class="jobs-view__job-desc">{{ jobDescription(job) }}</span>
							<span v-if="isDangerousJob(job)" class="jobs-view__job-warn">{{ t('integration_immich', 'Warning: this deletes data and cannot be undone.') }}</span>
						</div>
						<NcButton variant="primary" :disabled="startingJob === job" @click="startJob(job)"><template #icon><PlayIcon :size="18" /></template>{{ t('integration_immich', 'Start') }}</NcButton>
					</div>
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
import RefreshIcon from 'vue-material-design-icons/Refresh.vue'
import PlayIcon from 'vue-material-design-icons/Play.vue'
import ImageSearchIcon from 'vue-material-design-icons/ImageSearchOutline.vue'
import TextSearchIcon from 'vue-material-design-icons/TextSearch.vue'
import DatabaseIcon from 'vue-material-design-icons/Database.vue'
import ShieldCheckIcon from 'vue-material-design-icons/ShieldCheckOutline.vue'
import FolderSearchIcon from 'vue-material-design-icons/FolderSearchOutline.vue'
import FileSearchIcon from 'vue-material-design-icons/FileSearchOutline.vue'
import FaceIcon from 'vue-material-design-icons/FaceWomanShimmerOutline.vue'
import AccountSearchIcon from 'vue-material-design-icons/AccountSearchOutline.vue'
import ImageMultipleIcon from 'vue-material-design-icons/ImageMultipleOutline.vue'
import TextBoxIcon from 'vue-material-design-icons/TextBoxOutline.vue'
import BellIcon from 'vue-material-design-icons/BellOutline.vue'
import WrenchIcon from 'vue-material-design-icons/Wrench.vue'
import VideoCheckIcon from 'vue-material-design-icons/VideoCheckOutline.vue'
import ContentCopyIcon from 'vue-material-design-icons/ContentCopy.vue'
import PencilIcon from 'vue-material-design-icons/Pencil.vue'
import ProgressWrenchIcon from 'vue-material-design-icons/ProgressWrench.vue'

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


const queueIcons = {
	backgroundTask: CogIcon,
	backupDatabase: DatabaseIcon,
	duplicateDetection: ContentCopyIcon,
	editor: PencilIcon,
	faceDetection: FaceIcon,
	facialRecognition: AccountSearchIcon,
	integrityCheck: ShieldCheckIcon,
	library: FolderSearchIcon,
	metadataExtraction: TextBoxIcon,
	migration: ProgressWrenchIcon,
	notifications: BellIcon,
	ocr: TextSearchIcon,
	search: ImageSearchIcon,
	sidecar: FileSearchIcon,
	smartSearch: ImageSearchIcon,
	storageTemplateMigration: FolderSearchIcon,
	thumbnailGeneration: ImageMultipleIcon,
	videoConversion: VideoCheckIcon,
	workflow: WrenchIcon,
}

// Which manual job starts work for a queue. Queues without a safe manual
// counterpart get no play button (face detection and similar run automatically).
const queueManualJobs = {
	backupDatabase: 'backup-database',
	integrityCheck: 'integrity-missing-files',
	library: 'integrity-missing-files',
	migration: 'backup-database',
	search: 'memory-create',
	storageTemplateMigration: 'integrity-missing-files',
}


const queueDescriptions = {
	backgroundTask: 'General background work that Immich runs on its own.',
	backupDatabase: 'Database backups.',
	duplicateDetection: 'Finds photos that are nearly identical. Runs automatically after uploads.',
	editor: 'Jobs started from the editor (for example when you edit a photo).',
	faceDetection: 'Finds faces on new photos. Runs automatically after uploads.',
	facialRecognition: 'Groups faces into people. Runs automatically.',
	integrityCheck: 'Checks that files on the server match the database. Use the checks below for a manual report.',
	library: 'Watches external libraries and imports new files. Scanning is started per library.',
	metadataExtraction: 'Reads photo information (date, camera, place). Runs automatically after uploads.',
	migration: 'Runs one-time data migrations after updates.',
	notifications: 'Sends emails and push notifications.',
	ocr: 'Reads text visible on photos (optical character recognition).',
	search: 'Builds the search index, including memories.',
	sidecar: 'Reads and writes .xmp sidecar files next to photos.',
	smartSearch: 'Creates the image descriptions used for smart search. Runs automatically.',
	storageTemplateMigration: 'Moves files when the storage template changes.',
	thumbnailGeneration: 'Creates previews of all sizes. Runs automatically after uploads.',
	videoConversion: 'Converts videos so the browser can play them.',
	workflow: 'Internal steps that run in a fixed order.',
}

function queueDescription(name) {
	return queueDescriptions[name] || ''
}

function queueIcon(name) {
	return queueIcons[name] || CogIcon
}

function manualJobForQueue(name) {
	const job = queueManualJobs[name]
	return job && manualJobs.value.includes(job) ? job : null
}


const manualJobDescriptions = {
	'person-cleanup': 'Remove people who no longer appear on any photo (for example after face corrections).',
	'tag-cleanup': 'Remove tags that are no longer used on any photo.',
	'user-cleanup': 'Remove data of deleted users from Immich.',
	'memory-cleanup': 'Clean up old or empty automatically created memories.',
	'memory-create': 'Create new “On this day” memories from your older photos.',
	'backup-database': 'Create a backup of the Immich database. Keep the file safe.',
	'integrity-missing-files': 'Check: find photos whose files are missing on the server. Changes nothing.',
	'integrity-untracked-files': 'Check: find files on the server that Immich does not know about. Changes nothing.',
	'integrity-checksum-mismatch': 'Check: find photos whose file content changed since import. Changes nothing.',
	'integrity-missing-files-refresh': 'Re-check photos with missing files and update their status.',
	'integrity-untracked-files-refresh': 'Re-check unknown files on the server and refresh the report.',
	'integrity-checksum-mismatch-refresh': 'Re-check changed files and refresh the report.',
	'integrity-missing-files-delete-all': 'Delete the database entries for all photos with missing files. The files stay deleted.',
	'integrity-untracked-files-delete-all': 'Delete the files that Immich does not know about (untracked files).',
	'integrity-checksum-mismatch-delete-all': 'Delete all photos whose file content changed (checksum mismatch).',
}

function jobDescription(job) {
	return manualJobDescriptions[job] || ''
}

function isDangerousJob(job) {
	return job.includes('delete-all')
}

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
.jobs-view__card { border: 1px solid var(--color-border); border-radius: var(--border-radius-large); padding: 16px; background: var(--color-main-background); }
.jobs-view__numbers { display: flex; flex-wrap: wrap; gap: 8px 12px; margin-top: 8px; color: var(--color-text-maxcontrast); }
.jobs-view__title { display: flex; align-items: center; gap: 8px; }
.jobs-view__card-head { display: flex; align-items: center; gap: 8px; }
.jobs-view__queue-icon { flex: 0 0 auto; color: var(--color-text-maxcontrast); }
.jobs-view__play { margin-left: auto; }
.jobs-view__queue-desc { margin: 8px 0 0; color: var(--color-text-maxcontrast); font-size: 13px; }
.jobs-view__job-card { display: flex; align-items: center; gap: 12px; padding: 12px 14px; border: 1px solid var(--color-border); border-radius: var(--border-radius-large); background: var(--color-main-background); }
.jobs-view__job-card--danger { border-color: var(--color-error); }
.jobs-view__job-text { display: flex; flex: 1; flex-direction: column; gap: 2px; min-width: 0; }
.jobs-view__job-name { display: flex; align-items: center; gap: 6px; }
.jobs-view__job-play { flex: 0 0 auto; color: var(--color-primary-element); }
.jobs-view__job-desc { color: var(--color-text-maxcontrast); font-size: 13px; }
.jobs-view__job-warn { color: var(--color-error); font-size: 13px; font-weight: 600; }
.jobs-view__hint { color: var(--color-text-maxcontrast); }
.jobs-view__actions { display: flex; flex-wrap: wrap; gap: 8px; }
</style>
