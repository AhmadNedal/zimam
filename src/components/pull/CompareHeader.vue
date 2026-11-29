<script setup lang="ts">
// Two branches compared: which, how far apart, their size without generated files, the head's checks, and the way to
// open their pull request, or to review the one someone opened. Folds as the pull request's header does.
import UButton from '@nuxt/ui/components/Button.vue'
import UIcon from '@nuxt/ui/components/Icon.vue'
import USkeleton from '@nuxt/ui/components/Skeleton.vue'
import UTooltip from '@nuxt/ui/components/Tooltip.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import LineCounts from '@/components/LineCounts.vue'
import { CHECK_LOOKS } from '@/components/looks'
import ComparePickers from '@/components/pull/ComparePickers.vue'
import FoldingHeader from '@/components/pull/FoldingHeader.vue'
import { showPart } from '@/components/pull/parts'
import { newPullUrl, formatRef } from '@/lib/refs'
import { formatNumber } from '@/locale'
import { comparison, totals } from '@/stores/pull'
import { showPull } from '@/stores/view'

const { t } = useI18n()
const counted = computed(() => (totals.value.files || totals.value.left ? totals.value : null))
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
      <span>
        {{ t('compare.ahead', { n: formatNumber(comparison.ahead), base: comparison.ref.base }, comparison.ahead) }}
        <template v-if="comparison.behind">
          · {{ t('compare.behind', { n: formatNumber(comparison.behind) }, comparison.behind) }}</template
        >
      </span>
      <UTooltip
        v-if="counted"
        :text="
          counted.left
            ? t('compare.withoutGenerated', { n: formatNumber(counted.left) }, counted.left)
            : t('pull.linesChanged')
        "
      >
        <span class="inline-flex items-center gap-2 font-mono text-[12px] tabular-nums" dir="ltr">
          <LineCounts :additions="counted.additions" :deletions="counted.deletions" />
          <span class="text-muted">{{ t('pull.filesCount', { n: formatNumber(counted.files) }, counted.files) }}</span>
        </span>
      </UTooltip>
      <button
        v-if="checks"
        type="button"
        class="inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full ps-2 pe-2.5 text-[12px] text-toned ring-1 ring-default transition-colors ring-inset hover:bg-elevated hover:text-highlighted"
        @click="showPart('checks')"
      >
        <UIcon :name="checks.icon" class="size-3.5" :class="checks.color" />{{ checks.text }}
      </button>
      <span
        v-if="comparison.pull"
        class="inline-flex h-6 items-center gap-1.5 rounded-full bg-elevated ps-2 pe-2.5 text-[12px] text-highlighted"
      >
        <UIcon name="i-octicon-git-pull-request-16" class="size-3.5" />{{
          t('compare.pullOpen', { ref: formatRef(comparison.pull) })
        }}
      </span>
      <span
        v-else
        class="inline-flex h-6 items-center rounded-full px-2.5 text-[12px] text-toned ring-1 ring-default ring-inset"
      >
        {{ t('compare.noPull') }}
      </span>
    </div>
    <USkeleton v-else class="mt-3 h-4 w-1/2 max-w-md" />

    <template #thin="{ expand }">
      <UIcon name="i-octicon-git-compare-16" class="size-4 shrink-0 text-muted" />
      <p class="min-w-0 flex-1 text-[13px] font-medium text-highlighted">
        <UTooltip :text="t('pull.showDetails')">
          <button
            type="button"
            class="group flex max-w-full items-center gap-1.5 rounded-sm text-start font-mono text-[12px]"
            @click="expand"
          >
            <bdi class="truncate">{{ comparison?.ref.base }}</bdi>
            <UIcon name="i-octicon-arrow-left-16" class="size-3.5 shrink-0 text-muted rtl:-scale-x-100" />
            <bdi class="truncate">{{ comparison?.ref.head }}</bdi>
            <UIcon
              name="i-octicon-chevron-down-16"
              class="size-4 shrink-0 text-muted transition-colors group-hover:text-highlighted"
            />
          </button>
        </UTooltip>
      </p>
      <LineCounts
        v-if="counted"
        :additions="counted.additions"
        :deletions="counted.deletions"
        class="shrink-0 text-[12px] max-md:hidden"
      />
    </template>
  </FoldingHeader>
</template>
