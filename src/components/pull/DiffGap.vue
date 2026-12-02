<script lang="ts">
/** How many hidden lines a gap's arrows show at a time. */
export const STEP = 20
</script>

<script setup lang="ts">
// Unchanged lines a diff hides between its changes: arrows show a few of them, and the button all. A long pull request
// has hundreds of gaps, so each draws its arrows' tooltips only once it's pointed at or focused, as a file's header does.
import UButton from '@nuxt/ui/components/Button.vue'
import UIcon from '@nuxt/ui/components/Icon.vue'
import { computed, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'

import { useArming } from '@/components/armed'
import { formatNumber } from '@/locale'

const props = defineProps<{
  gap: { from: number; to: number; first: boolean; last: boolean }
  /** Kept to the visible width of a unified diff that scrolls sideways. */
  sticky: boolean
}>()
const emit = defineEmits<{ expand: [how: 'up' | 'down' | 'all'] }>()
const { t } = useI18n()
const root = useTemplateRef<HTMLElement>('root')
const { tip, arming } = useArming(root)

const hidden = computed(() => props.gap.to - props.gap.from)
const below = computed(() => t('pull.expandDown', { n: formatNumber(STEP) }, STEP))
const above = computed(() => t('pull.expandUp', { n: formatNumber(STEP) }, STEP))
</script>

<template>
  <div
    ref="root"
    v-bind="arming"
    class="col-span-full flex h-8 items-center gap-1 bg-muted text-[12px] text-muted"
    :class="sticky && 'sticky start-0 w-[100cqw]'"
  >
    <component :is="tip" v-if="!gap.first && hidden > STEP" :text="below">
      <UButton
        icon="i-octicon-fold-down-16"
        color="neutral"
        variant="ghost"
        size="xs"
        :aria-label="below"
        @click="emit('expand', 'up')"
      />
    </component>
    <component :is="tip" v-if="!gap.last && hidden > STEP" :text="above">
      <UButton
        icon="i-octicon-fold-up-16"
        color="neutral"
        variant="ghost"
        size="xs"
        :aria-label="above"
        @click="emit('expand', 'down')"
      />
    </component>
    <button
      type="button"
      class="inline-flex items-center gap-1.5 px-2 transition-colors hover:text-highlighted"
      @click="emit('expand', 'all')"
    >
      <UIcon name="i-octicon-unfold-16" class="size-4" />
      {{ t('pull.hiddenLines', { n: formatNumber(hidden) }, hidden) }}
    </button>
  </div>
</template>
