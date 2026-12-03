<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue'
import { useI18n } from 'vue-i18n'

import { opensHere, useKeys } from '@/components/keys'
import { leaveLink, leavePull, openCompare, openOnGitHub } from '@/stores/view'

/** In place of the pull request's or the comparison's page, when its code couldn't load: a way to GitHub, and back. */
const { t } = useI18n()
useKeys({ back: leavePull })
</script>

<template>
  <div class="flex h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
    <p class="max-w-sm text-balance text-toned">{{ openCompare ? t('compare.failed') : t('pull.failed') }}</p>
    <div class="flex flex-wrap justify-center gap-2">
      <UButton
        v-if="openOnGitHub"
        :to="openOnGitHub"
        target="_blank"
        color="neutral"
        variant="outline"
        :label="t('issue.onGitHub')"
        trailing-icon="i-octicon-link-external-16"
      />
      <UButton
        color="neutral"
        variant="outline"
        :label="t('keys.does.back')"
        :to="leaveLink"
        @click="opensHere($event) && leavePull()"
      />
    </div>
  </div>
</template>
