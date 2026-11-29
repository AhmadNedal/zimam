<script setup lang="ts">
// Two branches compared: which, how far apart, their size without generated files, the head's checks, and the way to
// open their pull request, or to review the one someone opened. Folds as the pull request's header does.
import UButton from '@nuxt/ui/components/Button.vue'
import UIcon from '@nuxt/ui/components/Icon.vue'
import USkeleton from '@nuxt/ui/components/Skeleton.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import { CHECK_LOOKS, COMPARE_LOOK } from '@/components/looks'
import ChangeSize from '@/components/pull/ChangeSize.vue'
import ComparePickers from '@/components/pull/ComparePickers.vue'
import FoldingHeader from '@/components/pull/FoldingHeader.vue'
import { showPart } from '@/components/pull/parts'
import { newPullUrl } from '@/lib/refs'
import { formatNumber } from '@/locale'
import { comparison } from '@/stores/pull'
import { showPull } from '@/stores/view'

const { t } = useI18n()
const checks = computed(() => {
  const state = comparison.value?.checks
  return state ? { ...CHECK_LOOKS[state], text: t(`filters.checks.${state}`) } : null
})
</script>

<template>
  <FoldingHeader>
    <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
      <ComparePickers class="flex-1" />
      <template v-if="comparison">
        <UButton
          v-if="comparison.pull"
          color="neutral"
          icon="i-octicon-git-pull-request-16"
          :label="t('compare.reviewPull', { n: comparison.pull.number })"
          @click="showPull(comparison.pull, 'files')"
        />
        <UButton
          v-else
          :to="newPullUrl(comparison.ref)"
          target="_blank"
          color="neutral"
          :label="t('compare.openPull')"
          trailing-icon="i-octicon-link-external-16"
          :ui="{ trailingIcon: 'opacity-70' }"
        />
      </template>
    </div>
    <div v-if="comparison" class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px] text-muted">
      <span
        v-if="!comparison.pull"
        class="inline-flex h-6 items-center gap-1.5 rounded-full ps-2 pe-2.5 font-medium"
        :class="COMPARE_LOOK.pill"
      >
        <UIcon :name="COMPARE_LOOK.icon" class="size-4" :class="COMPARE_LOOK.color" />{{ t('compare.noPull') }}
      </span>
      <span>
        {{
          t(
            'compare.ahead',
            { n: formatNumber(comparison.commitCount), base: comparison.ref.base },
            comparison.commitCount,
          )
        }}
        <template v-if="comparison.behind">
          · {{ t('compare.behind', { n: formatNumber(comparison.behind) }, comparison.behind) }}</template
        >
      </span>
      <ChangeSize />
      <button
        v-if="checks"
        type="button"
        class="inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full ps-2 pe-2.5 text-[12px] text-toned ring-1 ring-default transition-colors ring-inset hover:bg-elevated hover:text-highlighted"
        @click="showPart('checks')"
      >
        <UIcon :name="checks.icon" class="size-3.5" :class="checks.color" />{{ checks.text }}
      </button>
    </div>
    <USkeleton v-else class="mt-3 h-4 w-1/2 max-w-md" />

    <template #mark>
      <span class="grid size-6 shrink-0 place-items-center rounded-full" :class="COMPARE_LOOK.pill">
        <UIcon :name="COMPARE_LOOK.icon" class="size-3.5" :class="COMPARE_LOOK.color" />
      </span>
    </template>
    <template #title>
      <bdi class="truncate font-mono text-[12px]">{{ comparison?.ref.base }}</bdi>
      <UIcon name="i-octicon-arrow-left-16" class="size-3.5 shrink-0 text-muted rtl:-scale-x-100" />
      <bdi class="truncate font-mono text-[12px]">{{ comparison?.ref.head }}</bdi>
    </template>
    <template #end>
      <ChangeSize thin class="max-md:hidden" />
    </template>
  </FoldingHeader>
</template>
