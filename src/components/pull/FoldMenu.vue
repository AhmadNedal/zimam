<script setup lang="ts">
// The files' menu: fold every folder in the tree or open every one, fold the viewed ones, and, while the files show in
// one scroll, fold every file's diff or open every one. What would change nothing is off.
import UButton from '@nuxt/ui/components/Button.vue'
import UDropdownMenu, { type DropdownMenuItem } from '@nuxt/ui/components/DropdownMenu.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import { kbds } from '@/components/keys'
import { canFoldDiffs, foldDiffs } from '@/components/pull/folds'
import { canFold, foldAll, foldViewed } from '@/components/pull/tree'
import { fileMode } from '@/stores/pull'

const { t } = useI18n()

const items = computed<DropdownMenuItem[][]>(() => {
  const folders: DropdownMenuItem[] = [
    {
      label: t('pull.folding.foldFolders'),
      icon: 'i-octicon-fold-16',
      kbds: kbds('folders'),
      disabled: !canFold.value.all,
      onSelect: () => foldAll(true),
    },
    {
      label: t('pull.folding.unfoldFolders'),
      icon: 'i-octicon-unfold-16',
      kbds: kbds('folders', 1),
      disabled: !canFold.value.none,
      onSelect: () => foldAll(false),
    },
    {
      label: t('pull.folding.foldViewed'),
      icon: 'i-octicon-check-circle-16',
      disabled: !canFold.value.viewed,
      onSelect: foldViewed,
    },
  ]
  if (fileMode.value === 'one') return [folders]
  const diffs: DropdownMenuItem[] = [
    {
      label: t('pull.folding.foldDiffs'),
      icon: 'i-octicon-fold-up-16',
      disabled: !canFoldDiffs.value.all,
      onSelect: () => void foldDiffs(true),
    },
    {
      label: t('pull.folding.unfoldDiffs'),
      icon: 'i-octicon-fold-down-16',
      disabled: !canFoldDiffs.value.none,
      onSelect: () => void foldDiffs(false),
    },
  ]
  return [folders, diffs]
})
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
      :aria-label="t('pull.folding.label')"
    />
  </UDropdownMenu>
</template>
