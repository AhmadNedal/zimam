<script setup lang="ts">
// The card a file's area opens, beside it: the area, why the file is there, and a way to count it, with the files in
// its folder, as another area. The reader's own rule for it can go from here too. One card for the whole page.
import UButton from '@nuxt/ui/components/Button.vue'
import UIcon from '@nuxt/ui/components/Icon.vue'
import UPopover from '@nuxt/ui/components/Popover.vue'
import { useToast } from '@nuxt/ui/composables'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { areaName, reasonOf } from '@/components/pull/areaWords'
import { areaColor } from '@/components/pull/looks'
import { AREAS, type Area } from '@/lib/areas'
import { formatNumber, formatPath } from '@/locale'
import { areaCard, countAs, covers, dropRule, ruleFor } from '@/stores/areas'
import { listedFiles, subject } from '@/stores/pull'
import { settings } from '@/stores/settings'

const { t } = useI18n()
const toast = useToast()

const file = computed(() => listedFiles.value.find((each) => each.path === areaCard.value?.path) ?? null)
const placed = computed(() => file.value?.place ?? null)
const open = computed({
  get: () => !!placed.value,
  set: (value) => {
    if (!value) areaCard.value = null
  },
})

// Picking another area shows the areas to pick from, until the card opens for another file.
const choosing = ref(false)
watch(areaCard, () => (choosing.value = false))

const pattern = computed(() => (file.value ? ruleFor(file.value.path) : ''))
const here = computed(() => listedFiles.value.filter((each) => covers(pattern.value, each.path)).length)
const others = computed(() => AREAS.filter((area) => area !== placed.value?.area))
const lines = computed(() => (file.value ? file.value.additions + file.value.deletions : 0))

/** Counts the file's folder as an area, with a way back. */
function count(area: Area) {
  const path = file.value?.path
  if (!path) return
  const undo = countAs(path, area)
  areaCard.value = null
  toast.add({
    title: t('areas.counted', { pattern: formatPath(ruleFor(path)), area: areaName(area) }),
    icon: 'i-octicon-check-16',
    actions: [{ label: t('areas.undo'), color: 'neutral', variant: 'outline', onClick: undo }],
  })
}

/** Drops the reader's rule that put the file here, with a way back. */
function remove() {
  const why = placed.value?.why
  const repo = subject.value?.ref.repo
  if (why?.by !== 'rule' || !repo || !placed.value?.area) return
  const before = settings.areas
  dropRule({ repo, pattern: why.pattern, area: placed.value.area })
  areaCard.value = null
  toast.add({
    title: t('areas.removed', { pattern: formatPath(why.pattern) }),
    icon: 'i-octicon-check-16',
    actions: [
      { label: t('areas.undo'), color: 'neutral', variant: 'outline', onClick: () => (settings.areas = before) },
    ],
  })
}

// Another file's area, or this one's again, answers its own click: it opens its card, or closes this one.
function outside(event: CustomEvent<{ originalEvent: Event }>) {
  const target = event.detail.originalEvent.target
  if (target instanceof Element && target.closest('[data-area-tag]')) event.preventDefault()
}
// The focus goes back to the area it opened from, when that's still there.
let from: HTMLElement | null = null
watch(areaCard, (card) => card && (from = card.anchor))
function closed(event: Event) {
  if (!from?.isConnected) return
  event.preventDefault()
  from.focus()
}
</script>

<template>
  <UPopover
    v-model:open="open"
    :reference="areaCard?.anchor"
    :content="{ side: 'bottom', align: 'end', onPointerDownOutside: outside, onCloseAutoFocus: closed }"
    :ui="{ content: 'w-80 max-w-[calc(100vw-2rem)]' }"
  >
    <template #content>
      <div v-if="file && placed" class="space-y-3 p-3 text-[13px]">
        <div class="space-y-1">
          <p class="flex items-center gap-2">
            <span v-if="placed.area" class="swatch" :style="{ '--swatch': areaColor(placed.area) }" />
            <span class="font-medium text-highlighted">{{
              placed.area
                ? areaName(placed.area)
                : t(placed.why.by === 'generated' ? 'pull.generatedTag' : 'areas.vendoredTag')
            }}</span>
            <span class="text-[12px] text-muted">{{ t('areas.changedLines', { n: formatNumber(lines) }, lines) }}</span>
          </p>
          <p class="font-mono text-[12px] break-all text-muted" dir="ltr">{{ file.path }}</p>
        </div>
        <p class="flex gap-2 text-toned">
          <UIcon name="i-octicon-light-bulb-16" class="mt-0.5 size-4 shrink-0 text-muted" />{{ reasonOf(placed) }}
        </p>

        <template v-if="placed.why.by !== 'generated'">
          <div v-if="!choosing" class="flex flex-wrap items-center gap-2 border-t border-default pt-3">
            <span class="flex-1 text-[12px] text-muted">{{ t('areas.wrong') }}</span>
            <UButton
              v-if="placed.why.by === 'rule'"
              color="neutral"
              variant="ghost"
              size="xs"
              :label="t('areas.remove')"
              @click="remove"
            />
            <UButton
              color="neutral"
              variant="outline"
              size="xs"
              icon="i-octicon-pencil-16"
              :label="t('areas.countAs')"
              @click="choosing = true"
            />
          </div>
          <div v-else class="space-y-2 border-t border-default pt-3">
            <i18n-t keypath="areas.countWhat" scope="global" tag="p" class="text-[12px] text-toned">
              <template #pattern>
                <code class="font-mono break-all text-highlighted" dir="ltr">{{ pattern }}</code>
              </template>
              <template #here>{{ t('areas.here', { n: formatNumber(here) }, here) }}</template>
            </i18n-t>
            <div class="grid grid-cols-2 gap-0.5">
              <button
                v-for="area in others"
                :key="area"
                type="button"
                class="flex h-7 items-center gap-2 rounded-md px-2 text-start text-[12px] text-toned focus-ring transition-colors hover:bg-elevated hover:text-highlighted pointer-coarse:h-10"
                @click="count(area)"
              >
                <span class="swatch" :style="{ '--swatch': areaColor(area) }" />
                <span class="truncate">{{ areaName(area) }}</span>
              </button>
            </div>
            <p class="text-[11px] text-muted">{{ t('areas.saved', { repo: subject?.ref.repo ?? '' }) }}</p>
          </div>
        </template>
      </div>
    </template>
  </UPopover>
</template>
