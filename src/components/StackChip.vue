<script setup lang="ts">
// A pull request's place in its stack, like "2 of 4", on its row. A click lists the whole stack, bottom first: its
// merged layers and an archived repository's too.
import UIcon from '@nuxt/ui/components/Icon.vue'
import { computed, type Component } from 'vue'
import { useI18n } from 'vue-i18n'

import { opensHere } from '@/components/keys'
import { formatHash, formatList, formatNumber } from '@/locale'
import { itemsLink, showItems } from '@/stores/view'
import type { StackPlace } from '@/types'

/** `stack`: the stack as the list's filter names it. `tip`: the row's tooltip, drawn once the row is armed. */
const props = defineProps<{ place: StackPlace; stack: string; tip: Component }>()
const { t } = useI18n()
const listed = computed(() => ({ stack: [props.stack], sort: 'stack' as const, state: [], status: [] }))
</script>

<template>
  <component :is="tip" :text="t('item.stack.show', { n: formatHash(place.number) })">
    <a
      :href="itemsLink(listed)"
      :aria-label="
        formatList([
          t('item.stack.place', { position: formatNumber(place.position), size: formatNumber(place.size) }),
          t('item.stack.show', { n: formatHash(place.number) }),
        ])
      "
      class="tap inline-flex h-5 shrink-0 items-center gap-1 rounded-sm px-1.5 font-mono text-xs text-toned tabular-nums ring ring-default focus-ring transition-colors ring-inset hover:text-highlighted hover:ring-accented"
      @click="opensHere($event) && showItems(listed)"
    >
      <UIcon name="i-octicon-stack-16" class="size-3.5" />
      <span>{{
        t('item.stack.place', { position: formatNumber(place.position), size: formatNumber(place.size) })
      }}</span>
    </a>
  </component>
</template>
