<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue'
import UDropdownMenu, { type DropdownMenuItem } from '@nuxt/ui/components/DropdownMenu.vue'

defineProps<{ items: DropdownMenuItem[] | DropdownMenuItem[][]; label: string }>()
</script>

<template>
  <!-- The icon draws its dots half a pixel above its middle, so it's moved down that much. -->
  <UDropdownMenu :items="items" :content="{ align: 'end' }">
    <UButton
      icon="i-octicon-kebab-horizontal-16"
      color="neutral"
      variant="ghost"
      size="xs"
      :ui="{ leadingIcon: 'translate-y-[0.5px]' }"
      :aria-label="label"
    />
  </UDropdownMenu>
</template>
