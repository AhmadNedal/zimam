<script setup lang="ts">
// Two branches compared, below the page's top bar: their diff, laid out as a pull request's, once the head has
// commits the base hasn't. Otherwise the pickers, over what's in the way: no head picked yet, with the branches pushed
// last to pick from, no base for a head named alone, a branch that isn't there, or nothing to compare.
import UAvatar from '@nuxt/ui/components/Avatar.vue'
import UButton from '@nuxt/ui/components/Button.vue'
import UIcon from '@nuxt/ui/components/Icon.vue'
import USkeleton from '@nuxt/ui/components/Skeleton.vue'
import { computed, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'

import { roving, useMain } from '@/components/keys'
import CompareHeader from '@/components/pull/CompareHeader.vue'
import ComparePickers from '@/components/pull/ComparePickers.vue'
import PullLayout from '@/components/pull/PullLayout.vue'
import TimeAgo from '@/components/TimeAgo.vue'
import { hasCommits } from '@/lib/compare'
import { formatNumber } from '@/locale'
import { branches, canSwap, loadBranches, offered, pickBranch, swapBranches } from '@/stores/compare'
import { comparison, missingBranch, problem, reloadPull } from '@/stores/pull'
import { openCompare, openSubjectKey } from '@/stores/view'

const { t } = useI18n()

/** What the page shows: the diff, while it loads too, or what's in the way of one. */
const state = computed(() => {
  const address = openCompare.value
  if (!address?.head) return 'choose'
  // A head named alone waits for the default branch, which the branches' list says.
  if (!address.base) {
    if (branches.value === 'failed') return 'noBase'
    return branches.value && !branches.value.defaultBranch ? 'empty' : 'diff'
  }
  if (missingBranch.value) return 'missing'
  if (problem.value) return 'failed'
  const found = comparison.value
  if (!found || hasCommits(found)) return 'diff'
  return found.standing === 'identical' ? 'same' : 'behind'
})

// The branches to pick from, the latest pushed first.
const RECENT = 20
const recent = computed(() =>
  branches.value && branches.value !== 'failed' ? offered('head', branches.value.list).slice(0, RECENT) : null,
)
const arrows = roving('button')

// What says what's in the way is the page's main part, as the diff is otherwise.
const page = useTemplateRef<HTMLElement>('page')
useMain(page)
</script>

<template>
  <PullLayout v-if="state === 'diff'" :key="openSubjectKey ?? ''" class="enter">
    <template #header><CompareHeader /></template>
  </PullLayout>
  <div v-else class="flex min-h-0 flex-1 flex-col">
    <div class="shrink-0 border-b border-default px-4 py-3 sm:px-6">
      <ComparePickers />
    </div>
    <div ref="page" class="enter min-h-0 flex-1 overflow-y-auto focus:outline-none" tabindex="-1">
      <div class="mx-auto flex max-w-xl flex-col items-center gap-3 px-6 py-16 text-center">
        <template v-if="state === 'choose'">
          <h1 class="text-lg font-medium text-balance text-highlighted">{{ t('compare.title') }}</h1>
          <p class="text-balance text-toned">
            {{ t('compare.chooseHelp', { base: openCompare?.base ?? t('compare.defaultBranch') }) }}
          </p>
        </template>
        <template v-else-if="state === 'noBase'">
          <h1 class="text-lg font-medium text-balance text-highlighted">{{ t('compare.branchesFailed') }}</h1>
          <UButton color="neutral" variant="outline" :label="t('sync.retry')" @click="loadBranches" />
        </template>
        <template v-else-if="state === 'empty'">
          <h1 class="text-lg font-medium text-balance text-highlighted">
            {{ t('compare.noBranches', { repo: openCompare?.repo }) }}
          </h1>
        </template>
        <template v-else-if="state === 'missing'">
          <h1 class="text-lg font-medium text-balance text-highlighted">
            {{ t('compare.missing', { name: missingBranch, repo: openCompare?.repo }) }}
          </h1>
          <p class="text-balance text-toned">{{ t('compare.missingHelp') }}</p>
        </template>
        <template v-else-if="state === 'failed'">
          <h1 class="text-lg font-medium text-balance text-highlighted">{{ t('compare.failed') }}</h1>
          <p class="font-mono text-[12px] text-muted">{{ problem }}</p>
          <UButton color="neutral" variant="outline" :label="t('sync.retry')" @click="reloadPull" />
        </template>
        <template v-else-if="state === 'same' && comparison">
          <h1 class="text-lg font-medium text-balance text-highlighted">
            {{ t('compare.same', { base: comparison.ref.base, head: comparison.ref.head }) }}
          </h1>
          <p class="text-balance text-toned">{{ t('compare.sameHelp') }}</p>
        </template>
        <template v-else-if="state === 'behind' && comparison">
          <h1 class="text-lg font-medium text-balance text-highlighted">
            {{ t('compare.behindAll', { base: comparison.ref.base, head: comparison.ref.head }) }}
          </h1>
          <p class="text-balance text-toned">
            {{
              t(
                'compare.behindHelp',
                { n: formatNumber(comparison.behind), base: comparison.ref.base, head: comparison.ref.head },
                comparison.behind,
              )
            }}
          </p>
          <UButton
            v-if="canSwap"
            color="neutral"
            variant="outline"
            icon="i-octicon-arrow-switch-16"
            :label="t('compare.swapBack')"
            @click="swapBranches"
          />
        </template>
      </div>

      <section v-if="state === 'choose'" class="mx-auto max-w-xl px-4 pb-16">
        <h2 class="px-2 pb-2 text-[12px] font-medium text-muted">{{ t('compare.recent') }}</h2>
        <div v-if="branches === 'failed'" class="flex flex-col items-center gap-2 py-6 text-center">
          <p class="text-sm text-toned">{{ t('compare.branchesFailed') }}</p>
          <UButton color="neutral" variant="outline" size="sm" :label="t('sync.retry')" @click="loadBranches" />
        </div>
        <div v-else-if="!recent" class="space-y-3 px-2" aria-busy="true">
          <USkeleton v-for="n in 5" :key="n" class="h-9" />
        </div>
        <p v-else-if="!recent.length" class="px-2 py-6 text-center text-sm text-muted">{{ t('compare.noOthers') }}</p>
        <ul v-else class="overflow-hidden rounded-lg ring-1 ring-default" @keydown="arrows">
          <li v-for="branch in recent" :key="branch.name" class="border-b border-default last:border-b-0">
            <button
              type="button"
              class="flex w-full items-center gap-3 px-3 py-2.5 text-start text-[13px] focus-ring-inset transition-colors hover:bg-elevated/60"
              @click="pickBranch('head', branch.name)"
            >
              <UIcon name="i-octicon-git-branch-16" class="size-4 shrink-0 text-muted" />
              <bdi class="min-w-0 flex-1 truncate font-mono text-[12px] text-highlighted">{{ branch.name }}</bdi>
              <span class="flex shrink-0 items-center gap-1.5 text-muted">
                <UAvatar
                  v-if="branch.author.avatarUrl"
                  :src="branch.author.avatarUrl"
                  :alt="branch.author.login ?? branch.author.name"
                  size="3xs"
                />
                <bdi class="max-sm:hidden">{{ branch.author.login ?? branch.author.name }}</bdi>
                <TimeAgo v-if="branch.at" :at="branch.at" />
              </span>
            </button>
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>
