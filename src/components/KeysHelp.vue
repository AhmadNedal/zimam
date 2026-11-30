<script setup lang="ts">
// The keyboard shortcuts, by where they work.
import UKbd from '@nuxt/ui/components/Kbd.vue'
import UModal from '@nuxt/ui/components/Modal.vue'
import { useI18n } from 'vue-i18n'

import { keycaps, SHORTCUT_GROUPS, SHORTCUTS } from '@/components/keys'
import { pageParts } from '@/stores/pull'
import { ui } from '@/stores/ui'
import { openCompare } from '@/stores/view'

const { t } = useI18n()
// The parts' keys run to the open page's last part, and name its parts: two branches compared have no conversation, and
// only a pull request in a stack has its stack.
const keysOf = (id: keyof typeof SHORTCUTS): readonly string[] =>
  id === 'parts' ? ['1', String(pageParts.value.length)] : SHORTCUTS[id].keys
const PARTS_DOES = { compare: 'compareParts', stack: 'stackParts', pull: 'parts' } as const
const doesOf = (id: keyof typeof SHORTCUTS) => {
  if (id !== 'parts') return t(`keys.does.${id}`)
  return t(
    `keys.does.${PARTS_DOES[openCompare.value ? 'compare' : pageParts.value.includes('stack') ? 'stack' : 'pull']}`,
  )
}
</script>

<template>
  <UModal v-model:open="ui.keysOpen" :title="t('keys.title')" :ui="{ content: 'sm:max-w-2xl' }">
    <template #body>
      <div class="gap-x-10 sm:columns-2">
        <section v-for="{ group, shortcuts } in SHORTCUT_GROUPS" :key="group" class="mb-6 break-inside-avoid">
          <h3 class="mb-2 text-sm text-toned">{{ t(`keys.groups.${group}`) }}</h3>
          <ul class="space-y-1.5 text-[13px]">
            <li v-for="id in shortcuts" :key="id" class="flex items-center gap-3">
              <span class="min-w-0 flex-1 text-highlighted">{{ doesOf(id) }}</span>
              <span class="flex shrink-0 items-center gap-1 text-muted" dir="ltr">
                <template v-for="(key, index) in keysOf(id)" :key="key">
                  <span v-if="index && 'range' in SHORTCUTS[id]" aria-hidden="true">–</span>
                  <span v-else-if="index && keycaps(key).length > 1" class="w-1" />
                  <UKbd v-for="cap in keycaps(key)" :key="cap" :value="cap" />
                </template>
              </span>
            </li>
          </ul>
        </section>
      </div>
      <p class="mt-6 text-[12px] text-muted">{{ t('keys.layout') }}</p>
    </template>
  </UModal>
</template>
