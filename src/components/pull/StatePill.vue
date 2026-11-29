<script setup lang="ts">
// Where the page's pull request stands, or that two branches have none yet, as the header's first fact: its look's
// icon and color in a pill, and the words. `thin`: the icon alone, for the header's thin row, with the words for
// screen readers.
import UIcon from '@nuxt/ui/components/Icon.vue'

defineProps<{ look: { icon: string; color: string; pill: string }; text: string; thin?: boolean }>()
</script>

<template>
  <span v-if="thin" class="grid size-6 shrink-0 place-items-center rounded-full" :class="look.pill">
    <UIcon :name="look.icon" class="size-3.5" :class="look.color" />
    <span class="sr-only">{{ text }}</span>
  </span>
  <span v-else class="inline-flex h-6 items-center gap-1.5 rounded-full ps-2 pe-2.5 font-medium" :class="look.pill">
    <UIcon :name="look.icon" class="size-4" :class="look.color" />{{ text }}
  </span>
</template>
