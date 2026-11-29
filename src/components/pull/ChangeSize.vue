<script setup lang="ts">
// The diff's size without generated files, as its page's header says it: the lines added and removed and how many
// files, with what the generated ones add on hover. The header's thin row has room for the lines alone.
import UTooltip from '@nuxt/ui/components/Tooltip.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import LineCounts from '@/components/LineCounts.vue'
import { formatNumber } from '@/locale'
import { totals, wholeTotals } from '@/stores/pull'

defineProps<{ thin?: boolean }>()
const { t } = useI18n()
const counted = computed(() => (totals.value.files || totals.value.left ? totals.value : null))
const tip = computed(() => {
  const left = counted.value?.left ?? 0
  if (!left) return t('pull.linesChanged')
  const whole = wholeTotals.value
  const added = formatNumber(whole.additions)
  return t('pull.withoutGenerated', { n: formatNumber(left), added, removed: formatNumber(whole.deletions) }, left)
})
</script>

<template>
  <LineCounts
    v-if="counted && thin"
    :additions="counted.additions"
    :deletions="counted.deletions"
    class="shrink-0 text-[12px]"
  />
  <UTooltip v-else-if="counted" :text="tip">
    <span class="inline-flex items-center gap-2 font-mono text-[12px] tabular-nums" dir="ltr">
      <LineCounts :additions="counted.additions" :deletions="counted.deletions" />
      <span class="text-muted">{{ t('pull.filesCount', { n: formatNumber(counted.files) }, counted.files) }}</span>
    </span>
  </UTooltip>
</template>
