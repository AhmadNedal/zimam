<script setup lang="ts">
// A file's area over its diff, which opens the card that says why it's there: its swatch and its name, the swatch
// alone on a phone. A vendored file says so instead. Generated files carry their own tag.
import { placeName, tagOf } from '@/components/pull/areas'
import { areaColor } from '@/components/pull/looks'
import type { Placed } from '@/lib/areas'

defineProps<{ path: string; place: Placed }>()
</script>

<template>
  <button v-bind="tagOf(path, place)" class="tap tag gap-1.5 focus-ring transition-colors hover:text-highlighted">
    <span v-if="place.area" class="swatch" :style="{ '--swatch': areaColor(place.area) }" />
    <span class="max-sm:sr-only">{{ placeName(place) }}</span>
  </button>
</template>
