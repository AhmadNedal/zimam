<script setup lang="ts">
// Says the tree and the diff show only some areas' files, and shows them all again.
import UIcon from '@nuxt/ui/components/Icon.vue'
import UTooltip from '@nuxt/ui/components/Tooltip.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import { kbds } from '@/components/keys'
import { areaName } from '@/components/pull/areaWords'
import { areaColor } from '@/components/pull/looks'
import { AREAS } from '@/lib/areas'
import { formatNumber } from '@/locale'
import { onlyAreas } from '@/stores/pull'

const { t } = useI18n()
const areas = computed(() => AREAS.filter((area) => onlyAreas.value?.has(area)))
</script>

<template>
  <UTooltip v-if="areas.length" :text="t('areas.all')" :kbds="kbds('widen')">
    <button
      type="button"
      class="tap inline-flex h-6 max-w-44 min-w-0 shrink items-center gap-1.5 rounded-md bg-elevated ps-2 pe-1 text-[12px] text-highlighted ring-1 ring-accented focus-ring transition-colors ring-inset hover:bg-accented"
      :aria-label="`${areas.map(areaName).join(', ')}. ${t('areas.all')}`"
      @click="onlyAreas = null"
    >
      <span v-for="area in areas.slice(0, 3)" :key="area" class="swatch" :style="{ '--swatch': areaColor(area) }" />
      <span class="truncate">{{
        areas.length === 1 ? areaName(areas[0]) : t('areas.some', { n: formatNumber(areas.length) }, areas.length)
      }}</span>
      <UIcon name="i-octicon-x-16" class="size-3.5 shrink-0 text-muted" />
    </button>
  </UTooltip>
</template>
