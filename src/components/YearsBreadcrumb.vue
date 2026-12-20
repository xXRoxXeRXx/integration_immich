<!--
  - SPDX-FileCopyrightText: 2026 Marcel Meyer <gh@grenzallee.eu>
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<template>
	<nav class="years-breadcrumb"
		:aria-label="t('integration_immich', 'Breadcrumb')">
		<router-link :to="{ name: 'years' }" class="years-breadcrumb__link">
			{{ t('integration_immich', 'All years') }}
		</router-link>
		<span class="years-breadcrumb__sep" aria-hidden="true">›</span>
		<router-link :to="{ name: 'years-months', params: { year: String(year) } }"
			class="years-breadcrumb__link"
			:class="{ 'years-breadcrumb__link--current': !hasMonth }"
			:aria-current="hasMonth ? undefined : 'page'">
			{{ year }}
		</router-link>
		<template v-if="hasMonth">
			<span class="years-breadcrumb__sep" aria-hidden="true">›</span>
			<router-link :to="{ name: 'years-month', params: { year: String(year), month: monthPadded } }"
				class="years-breadcrumb__link years-breadcrumb__link--current"
				aria-current="page">
				{{ monthLabel }}
			</router-link>
		</template>
	</nav>
</template>

<script setup>
import { computed } from 'vue'
import { translate as t } from '@nextcloud/l10n'

const props = defineProps({
	year: {
		type: Number,
		required: true,
	},
	monthPadded: {
		type: String,
		default: null,
	},
	monthLabel: {
		type: String,
		default: null,
	},
})

const hasMonth = computed(() => Boolean(props.monthPadded && props.monthLabel))
</script>

<style scoped>
.years-breadcrumb {
	display: flex;
	align-items: center;
	gap: 6px;
	min-width: 0;
	font-size: 13px;
	letter-spacing: 0.01em;
}

.years-breadcrumb__link {
	color: var(--color-text-maxcontrast);
	text-decoration: none;
	font-weight: 500;
	border-radius: 4px;
	padding: 2px 4px;
}

.years-breadcrumb__link:hover {
	color: var(--color-main-text);
	background: var(--color-background-hover);
}

.years-breadcrumb__link:focus-visible {
	outline: 2px solid var(--color-primary);
	outline-offset: 2px;
}

.years-breadcrumb__link--current {
	color: var(--color-main-text);
	font-weight: 600;
}

.years-breadcrumb__sep {
	color: var(--color-text-maxcontrast);
	user-select: none;
}
</style>
