<script setup lang="ts">
// The stack part: the stack's layers from the top down to its base, the open one picked, each with how much of it the
// reader viewed; then what merging the open layer merges with it, and what keeps them from merging. Zimam only shows
// the stack: GitHub merges and restacks it.
import UIcon from '@nuxt/ui/components/Icon.vue'
import UTooltip from '@nuxt/ui/components/Tooltip.vue'
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import LineCounts from '@/components/LineCounts.vue'
import { CHECK_LOOKS, PULL_LOOKS, REVIEW_LOOKS } from '@/components/looks'
import { MERGE_LOOKS } from '@/components/pull/looks'
import { shownPart } from '@/components/pull/parts'
import ViewedMark from '@/components/pull/ViewedMark.vue'
import { blockers, mergedWith, type Blocker, type Layer } from '@/lib/stack'
import { formatHash, formatList, formatNumber } from '@/locale'
import { openLayer, openStack, progress, readLayers } from '@/stores/stack'
import { pullPart, showPull } from '@/stores/view'

const { t } = useI18n()

// The other layers' files are read once the stack is on screen, and again for layers new to it.
watch(
  [() => shownPart.value === 'stack', openStack],
  ([shown]) => {
    if (shown) readLayers()
  },
  { immediate: true },
)

// The layers from the top down, with how much of each the reader viewed.
const rows = computed(() =>
  (openStack.value?.layers ?? []).toReversed().map((layer) => ({ layer, viewed: progress.value.get(layer.position) })),
)
const number = (layer: Layer) => formatHash(layer.ref.number)
const numbers = (layers: Layer[]) => formatList(layers.map(number))

// A review shows where it says something: approved, changes asked for, or one the branch requires.
const SAID = ['approved', 'changes', 'required'] as const
const reviewOf = (layer: Layer) => SAID.find((review) => review === layer.review) ?? null

function open(layer: Layer) {
  if (layer !== openLayer.value) showPull(layer.ref, pullPart.value)
}

/** What merging the open layer merges, and what stands in its way, for the box under the layers. */
const merging = computed(() => {
  const stack = openStack.value
  const layer = openLayer.value
  const set = stack && layer ? mergedWith(stack, layer) : []
  if (!stack || !layer || !set.length) return null
  const found = blockers(set)
  const progressOf = set.map((each) => progress.value.get(each.position))
  const known = progressOf.every((each) => !!each)
  return {
    layer,
    below: set.slice(0, -1),
    base: stack.base,
    blockers: found,
    checks: set.every((each) => each.checks === 'success' || each.checks === null)
      ? ('pass' as const)
      : set.some((each) => each.checks === 'pending')
        ? ('running' as const)
        : null,
    running: set.filter((each) => each.checks === 'pending'),
    reviews: found.some(({ blocker }) => blocker === 'changes' || blocker === 'required')
      ? null
      : set.every((each) => each.review === 'approved')
        ? ('approved' as const)
        : ('optional' as const),
    viewed: known
      ? progressOf.reduce((sum, each) => ({ n: sum.n + each!.n, of: sum.of + each!.of }), { n: 0, of: 0 })
      : null,
    set,
  }
})

const BLOCKER_ICONS: Record<Blocker, string> = {
  draft: PULL_LOOKS.draft.icon,
  conflicts: MERGE_LOOKS.conflicts.icon,
  failing: CHECK_LOOKS.failure.icon,
  changes: REVIEW_LOOKS.changes.icon,
  required: REVIEW_LOOKS.required.icon,
}
</script>

<template>
  <div v-if="openStack" class="text-[13px]">
    <ol class="relative py-1" :aria-label="t('pull.stack.layers', { n: formatHash(openStack.number) })">
      <li
        v-for="({ layer, viewed }, index) in rows"
        :key="layer.id"
        class="relative flex gap-3 ps-4 pe-4 transition-colors"
        :class="layer === openLayer ? 'picked' : 'hover:bg-elevated/60'"
      >
        <!-- The rail joins the layers, from the top one's node down to the base. -->
        <span class="relative w-5 shrink-0" aria-hidden="true">
          <span class="absolute start-[9.5px] bottom-0 w-px bg-accented" :class="index ? 'top-0' : 'top-[22px]'" />
          <span
            class="absolute top-3 grid size-5 place-items-center rounded-full font-mono text-[11px] tabular-nums"
            :class="
              layer === openLayer ? 'bg-primary text-inverted' : 'bg-default text-toned ring-1 ring-accented ring-inset'
            "
            >{{ formatNumber(layer.position) }}</span
          >
        </span>
        <button
          type="button"
          class="cover min-w-0 flex-1 py-3 text-start"
          :aria-current="layer === openLayer ? 'page' : undefined"
          @click="open(layer)"
        >
          <span class="flex min-w-0 items-baseline gap-1.5">
            <span class="shrink-0 font-mono text-[12px] text-muted">{{ number(layer) }}</span>
            <bdi class="truncate font-medium text-highlighted" dir="auto">{{ layer.title }}</bdi>
          </span>
          <span class="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-muted">
            <span v-if="layer.state !== 'open'" class="inline-flex items-center gap-1">
              <UIcon :name="PULL_LOOKS[layer.state].icon" class="size-3.5" :class="PULL_LOOKS[layer.state].color" />
              {{ t(`pull.states.${layer.state}`) }}
            </span>
            <UTooltip v-if="layer.checks" :text="t(`filters.checks.${layer.checks}`)">
              <span class="flex">
                <UIcon :name="CHECK_LOOKS[layer.checks].icon" class="size-4" :class="CHECK_LOOKS[layer.checks].color" />
                <span class="sr-only">{{ t(`filters.checks.${layer.checks}`) }}</span>
              </span>
            </UTooltip>
            <span v-if="reviewOf(layer)" class="inline-flex items-center gap-1">
              <UIcon
                :name="REVIEW_LOOKS[reviewOf(layer)!].icon"
                class="size-3.5"
                :class="REVIEW_LOOKS[reviewOf(layer)!].color"
              />
              {{ t(`filters.review.${reviewOf(layer)}`) }}
            </span>
            <span v-if="layer.merge === 'conflicts'" class="tag text-error">{{ t('pull.stack.conflicts') }}</span>
            <LineCounts :additions="layer.additions" :deletions="layer.deletions" />
          </span>
          <!-- A layer viewed whole says so, as a commit does. -->
          <ViewedMark v-if="viewed && viewed.of && viewed.n === viewed.of" class="mt-2 block text-[12px]" />
          <span v-else-if="viewed" class="mt-2 flex items-center gap-2 text-[12px] text-muted">
            <span class="h-0.5 w-24 shrink-0 overflow-hidden rounded-full bg-accented">
              <span
                class="block h-full origin-left rounded-full bg-primary transition-transform duration-300 rtl:origin-right"
                :style="{ transform: `scaleX(${viewed.n / Math.max(viewed.of, 1)})` }"
              />
            </span>
            <span class="font-mono tabular-nums">{{
              t('pull.viewedOf', { n: formatNumber(viewed.n), of: formatNumber(viewed.of) })
            }}</span>
          </span>
        </button>
      </li>
      <li class="relative flex items-center gap-3 px-4 py-3 text-muted">
        <span class="relative grid size-5 shrink-0 place-items-center self-stretch" aria-hidden="true">
          <span class="absolute start-[9.5px] -top-3 h-[calc(50%+0.75rem)] w-px bg-accented" />
          <UIcon name="i-octicon-git-branch-16" class="relative size-3.5 bg-default" />
        </span>
        <code class="rounded-sm bg-elevated px-1.5 py-0.5 font-mono text-[12px] text-toned" dir="ltr">{{
          openStack.base
        }}</code>
        <span>{{ t('pull.stack.base') }}</span>
      </li>
    </ol>

    <section v-if="merging" class="mx-4 mb-4 space-y-2 rounded-md bg-muted p-3 ring-1 ring-default ring-inset">
      <p class="flex gap-2 text-highlighted">
        <UIcon name="i-octicon-git-merge-16" class="mt-0.5 size-4 shrink-0 text-merged" />
        <i18n-t
          :keypath="merging.below.length ? 'pull.stack.mergesWith' : 'pull.stack.mergesAlone'"
          tag="span"
          scope="global"
        >
          <template #n>{{ number(merging.layer) }}</template>
          <template #layers>{{ numbers(merging.below) }}</template>
          <template #base
            ><code class="rounded-sm bg-elevated px-1 font-mono text-[12px]" dir="ltr">{{
              merging.base
            }}</code></template
          >
        </i18n-t>
      </p>
      <ul class="space-y-1.5 ps-6 text-[12px]">
        <li
          v-for="{ layer, blocker } in merging.blockers"
          :key="`${layer.id} ${blocker}`"
          class="flex gap-1.5 text-error"
        >
          <UIcon :name="BLOCKER_ICONS[blocker]" class="mt-px size-3.5 shrink-0" />
          <i18n-t :keypath="`pull.stack.blockers.${blocker}`" tag="span" scope="global">
            <template #n>{{ number(layer) }}</template>
            <template #base
              ><code class="font-mono" dir="ltr">{{ layer.base }}</code></template
            >
          </i18n-t>
        </li>
        <li v-if="merging.checks === 'pass'" class="flex gap-1.5 text-toned">
          <UIcon :name="CHECK_LOOKS.success.icon" class="mt-px size-3.5 shrink-0" />
          {{ t('pull.stack.checksPass', { layers: numbers(merging.set) }) }}
        </li>
        <li v-else-if="merging.checks === 'running'" class="flex gap-1.5 text-toned">
          <UIcon :name="CHECK_LOOKS.pending.icon" class="mt-px size-3.5 shrink-0 text-warning" />
          {{ t('pull.stack.checksRunning', { layers: numbers(merging.running) }) }}
        </li>
        <li v-if="merging.reviews" class="flex gap-1.5 text-toned">
          <UIcon :name="REVIEW_LOOKS[merging.reviews].icon" class="mt-px size-3.5 shrink-0" />
          {{
            merging.reviews === 'approved'
              ? t('pull.stack.approved', { layers: numbers(merging.set) })
              : t('pull.stack.noReview')
          }}
        </li>
        <li v-if="merging.viewed" class="flex gap-1.5 text-toned">
          <UIcon name="i-octicon-eye-16" class="mt-px size-3.5 shrink-0" />
          {{
            t('pull.stack.viewedIn', {
              n: formatNumber(merging.viewed.n),
              of: formatNumber(merging.viewed.of),
              layers: numbers(merging.set),
            })
          }}
        </li>
      </ul>
      <p class="border-t border-default pt-2 text-[12px] text-muted">
        {{ t('pull.stack.onGitHub') }}
        <a
          :href="merging.layer.url"
          target="_blank"
          rel="noopener"
          class="rounded-sm text-primary focus-ring hover:underline"
          >{{ t('pull.stack.openOnGitHub', { n: number(merging.layer) }) }}</a
        >
      </p>
    </section>
  </div>
</template>
