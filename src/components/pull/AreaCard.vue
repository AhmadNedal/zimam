<script setup lang="ts">
// The card a file's area opens, beside it: the area, why the file is there, and a way to count it, with the files in
// its folder, as another area. The reader's own rule for it can go from here too. One card for the whole page.
import UButton from '@nuxt/ui/components/Button.vue'
import UIcon from '@nuxt/ui/components/Icon.vue'
import UPopover from '@nuxt/ui/components/Popover.vue'
import { useToast } from '@nuxt/ui/composables'
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { areaName, onTag, placeName, reasonOf } from '@/components/pull/areas'
import { areaColor } from '@/components/pull/looks'
import { covers, narrowness, patternName, ruleFor, type Reason } from '@/lib/areas'
import { formatNumber, formatPath } from '@/locale'
import { areaCard, countAs, dropRule } from '@/stores/areas'
import { listedFiles, subject } from '@/stores/pull'
import { AREAS, type Area } from '@/types'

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

// Picking another area shows the areas to pick from, until the card opens for another file. The focus goes back to
// the area the card opened from, when that's still there.
const choosing = ref(false)
let from: HTMLElement | null = null
let elsewhere = false
watch(areaCard, (card) => {
  choosing.value = false
  elsewhere = false
  if (card) from = card.anchor
})
// A file gone from the diff, as after a push, takes its card with it.
watch(file, (found) => found || (areaCard.value = null))

// The areas to pick from take the focus from the button that showed them.
const choices = useTemplateRef<HTMLElement>('choices')
async function choose() {
  choosing.value = true
  await nextTick()
  choices.value?.querySelector('button')?.focus()
}

const pattern = computed(() => (file.value ? ruleFor(file.value.path) : ''))
// A narrower rule keeps its files, and generated files stay out of the areas, whatever a rule says.
const here = computed(() => {
  const covered = covers(pattern.value)
  const keeps = (why: Reason | undefined) =>
    why?.by === 'rule' && narrowness(why.rule.pattern) > narrowness(pattern.value)
  return listedFiles.value.filter((each) => !each.generated && covered(each.path) && !keeps(each.place?.why)).length
})
const others = computed(() => AREAS.filter((area) => area !== placed.value?.area))
const lines = computed(() => (file.value ? file.value.additions + file.value.deletions : 0))

/** Closes the card and says what changed, with a way back. */
function done(title: string, undo: () => void) {
  areaCard.value = null
  toast.add({
    title,
    icon: 'i-octicon-check-16',
    actions: [{ label: t('areas.undo'), color: 'neutral', variant: 'outline', onClick: undo }],
  })
}

function count(area: Area) {
  const named = formatPath(patternName(pattern.value))
  done(t('areas.counted', { pattern: named, area: areaName(area) }), countAs(pattern.value, area))
}

function remove() {
  const why = placed.value?.why
  if (why?.by === 'rule')
    done(t('areas.removed', { pattern: formatPath(patternName(why.rule.pattern)) }), dropRule(why.rule))
}

// Another file's area, or this one's again, answers its own click, or its focus: it opens its card, or closes this
// one. Anywhere else, the card closes and leaves the focus where the reader put it.
function outside(event: CustomEvent<{ originalEvent: Event }>) {
  if (onTag(event.detail.originalEvent.target)) event.preventDefault()
  else elsewhere = true
}
function closed(event: Event) {
  if (elsewhere || !from?.isConnected) return
  event.preventDefault()
  from.focus()
}
</script>

<template>
  <UPopover
    v-model:open="open"
    :reference="areaCard?.anchor"
    :content="{ side: 'bottom', align: 'end', onInteractOutside: outside, onCloseAutoFocus: closed }"
    :ui="{ content: 'w-80 max-w-[calc(100vw-2rem)]' }"
  >
    <template #content>
      <div v-if="file && placed" class="space-y-3 p-3 text-[13px]">
        <div class="space-y-1">
          <p class="flex items-center gap-2">
            <span v-if="placed.area" class="swatch" :style="{ '--swatch': areaColor(placed.area) }" />
            <span class="font-medium text-highlighted">{{ placeName(placed) }}</span>
            <span class="text-[12px] text-muted">{{ t('areas.changedLines', { n: formatNumber(lines) }, lines) }}</span>
          </p>
          <p class="font-mono text-[12px] break-all text-muted" dir="ltr">{{ file.path }}</p>
        </div>
        <p class="flex gap-2 text-toned">
          <UIcon name="i-octicon-light-bulb-16" class="mt-0.5 size-4 shrink-0 text-muted" />{{ reasonOf(placed) }}
        </p>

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
            @click="choose"
          />
        </div>
        <div v-else class="space-y-2 border-t border-default pt-3">
          <i18n-t keypath="areas.countWhat" scope="global" tag="p" class="text-[12px] text-toned">
            <template #pattern>
              <code class="font-mono break-all text-highlighted" dir="ltr">{{ patternName(pattern) }}</code>
            </template>
            <template #here>{{ t('areas.here', { n: formatNumber(here) }, here) }}</template>
          </i18n-t>
          <div ref="choices" class="grid grid-cols-2 gap-0.5">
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
      </div>
    </template>
  </UPopover>
</template>
