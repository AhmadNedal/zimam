<script setup lang="ts">
// The two branches compared, as GitHub's compare page shows them: the base, the head merging into it, and a way to
// compare the other way round.
import UButton from '@nuxt/ui/components/Button.vue'
import UIcon from '@nuxt/ui/components/Icon.vue'
import UTooltip from '@nuxt/ui/components/Tooltip.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import BranchPicker from '@/components/pull/BranchPicker.vue'
import { ownHead } from '@/lib/refs'
import { swapBranches } from '@/stores/compare'
import { openCompare } from '@/stores/view'

const { t } = useI18n()
const swappable = computed(() => {
  const address = openCompare.value
  return !!address?.base && !!address.head && ownHead(address.repo, address.head)
})
</script>

<template>
  <div class="flex min-w-0 flex-wrap items-center gap-2">
    <BranchPicker which="base" />
    <UIcon name="i-octicon-arrow-left-16" class="size-4 shrink-0 text-muted rtl:-scale-x-100" />
    <BranchPicker which="head" />
    <UTooltip v-if="swappable" :text="t('compare.swap')">
      <UButton
        color="neutral"
        variant="ghost"
        size="sm"
        icon="i-octicon-arrow-switch-16"
        :aria-label="t('compare.swap')"
        @click="swapBranches"
      />
    </UTooltip>
  </div>
</template>
