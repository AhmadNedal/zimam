<script setup lang="ts">
// A file's area over its diff, which opens the card that says why it's there: its swatch and its name, the swatch
// alone on a phone. A vendored file says so instead. Generated files carry their own tag.
import { useI18n } from 'vue-i18n'

import { placeName } from '@/components/pull/areaWords'
import { areaColor } from '@/components/pull/looks'
import type { Placed } from '@/lib/areas'
import { areaCard, toggleAreaCard } from '@/stores/areas'

defineProps<{ path: string; place: Placed }>()
const { t } = useI18n()
</script>

<template>
  <button
    type="button"
    data-area-tag
    class="tap tag gap-1.5 focus-ring transition-colors hover:text-highlighted"
    :aria-label="t('areas.tagLabel', { area: placeName(place) })"
    :aria-expanded="areaCard?.path === path"
    @click="toggleAreaCard(path, $event.currentTarget as HTMLElement)"
  >
    <span v-if="place.area" class="swatch" :style="{ '--swatch': areaColor(place.area) }" />
    <span class="max-sm:sr-only">{{ placeName(place) }}</span>
  </button>
</template>
