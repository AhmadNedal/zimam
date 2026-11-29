<script setup lang="ts">
// The pull request's title, what it merges where, its size without generated files, and who has to act next.
// Once the diff scrolls past it, it folds to a thin row, and it comes back at the top of the diff.
import UIcon from '@nuxt/ui/components/Icon.vue'
import USkeleton from '@nuxt/ui/components/Skeleton.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import { PULL_LOOKS } from '@/components/looks'
import PersonLink from '@/components/PersonLink.vue'
import ChangeSize from '@/components/pull/ChangeSize.vue'
import FoldingHeader from '@/components/pull/FoldingHeader.vue'
import StatusChips from '@/components/pull/StatusChips.vue'
import TimeAgo from '@/components/TimeAgo.vue'
import { headLabel } from '@/lib/pull'
import { formatNumber } from '@/locale'
import { pull } from '@/stores/pull'

const { t } = useI18n()

const state = computed(() => pull.value?.state ?? 'open')
const head = computed(() => pull.value && headLabel(pull.value))
const who = computed(() => (state.value === 'merged' ? pull.value?.mergedBy : pull.value?.post.author) ?? null)
</script>

<template>
  <FoldingHeader v-if="pull">
    <h1 class="text-lg leading-7 font-medium text-highlighted" dir="auto">
      {{ pull.title }} <span class="font-normal text-muted">#{{ pull.ref.number }}</span>
    </h1>
    <div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px] text-muted">
      <span
        class="inline-flex h-6 items-center gap-1.5 rounded-full ps-2 pe-2.5 font-medium"
        :class="PULL_LOOKS[state].pill"
      >
        <UIcon :name="PULL_LOOKS[state].icon" class="size-4" :class="PULL_LOOKS[state].color" />{{
          t(`pull.states.${state}`)
        }}
      </span>
      <span class="inline-flex items-center gap-1.5">
        <i18n-t
          :keypath="state === 'merged' ? 'pull.merged' : state === 'closed' ? 'pull.wanted' : 'pull.wants'"
          tag="span"
          scope="global"
        >
          <template #who>
            <PersonLink :who="who" class="align-bottom font-medium text-toned" />
          </template>
          <template #n>{{ formatNumber(pull.commitCount) }}</template>
          <template #base
            ><code class="rounded-sm bg-elevated px-1.5 py-0.5 font-mono text-[12px] text-toned" dir="ltr">{{
              pull.base
            }}</code></template
          >
          <template #head
            ><code class="rounded-sm bg-elevated px-1.5 py-0.5 font-mono text-[12px] text-toned" dir="ltr">{{
              head
            }}</code></template
          >
        </i18n-t>
      </span>
      <TimeAgo :at="pull.post.createdAt" />
      <ChangeSize />
      <StatusChips />
    </div>
    <template #mark>
      <span class="grid size-6 shrink-0 place-items-center rounded-full" :class="PULL_LOOKS[state].pill">
        <UIcon :name="PULL_LOOKS[state].icon" class="size-3.5" :class="PULL_LOOKS[state].color" />
        <span class="sr-only">{{ t(`pull.states.${state}`) }}</span>
      </span>
    </template>
    <template #title>
      <span class="truncate" dir="auto">{{ pull.title }}</span>
      <span class="shrink-0 font-normal text-muted">#{{ pull.ref.number }}</span>
    </template>
    <template #end>
      <ChangeSize thin class="max-md:hidden" />
      <StatusChips small />
    </template>
  </FoldingHeader>
  <!-- While the pull request loads: its title and its line of facts. -->
  <div v-else class="shrink-0 space-y-3 border-b border-default px-4 py-3 sm:px-6" aria-hidden="true">
    <USkeleton class="my-1.5 h-4 w-2/3 max-w-xl" />
    <USkeleton class="h-6 w-1/2 max-w-md" />
  </div>
</template>
