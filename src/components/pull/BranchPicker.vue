<script setup lang="ts">
// Picks one of two branches compared, the base or the head, from the repository's branches, the latest pushed first.
// Typing narrows them; in a repository with more than one list holds, GitHub finds the rest by name.
import UAvatar from '@nuxt/ui/components/Avatar.vue'
import UButton from '@nuxt/ui/components/Button.vue'
import UIcon from '@nuxt/ui/components/Icon.vue'
import UInput from '@nuxt/ui/components/Input.vue'
import UPopover from '@nuxt/ui/components/Popover.vue'
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import { roving } from '@/components/keys'
import type { Branch } from '@/lib/compare'
import { normalize } from '@/lib/text'
import { relativeTime } from '@/locale'
import { now } from '@/stores/clock'
import { branches, findBranches, pickBranch } from '@/stores/compare'
import { openCompare } from '@/stores/view'

const props = defineProps<{ which: 'base' | 'head' }>()
const { t } = useI18n()
const open = ref(false)
const search = ref('')

const picked = computed(() => openCompare.value?.[props.which] ?? null)
const known = computed(() => (branches.value && branches.value !== 'failed' ? branches.value : null))
// The other side isn't a branch to pick: compared with itself, a branch has nothing to show.
const other = computed(() => openCompare.value?.[props.which === 'base' ? 'head' : 'base'] ?? null)

// What GitHub found by name, past the first list, for the text typed.
const found = shallowRef<{ text: string; list: Branch[] } | null>(null)
let asking = 0
watch(search, (text) => {
  const asked = ++asking
  const list = known.value
  if (!list || list.total <= list.list.length || !text.trim()) return
  setTimeout(() => {
    if (asked !== asking) return
    findBranches(list.repo, text.trim()).then(
      (names) => asked === asking && (found.value = { text, list: names }),
      () => {},
    )
  }, 250)
})

const shown = computed(() => {
  const text = normalize(search.value.trim())
  const list = found.value?.text === search.value ? found.value.list : (known.value?.list ?? [])
  return list.filter((branch) => branch.name !== other.value && (!text || normalize(branch.name).includes(text)))
})

function pick(name: string) {
  open.value = false
  if (name !== picked.value) pickBranch(props.which, name)
}
function first() {
  if (shown.value[0]) pick(shown.value[0].name)
}
const arrows = roving('button')
</script>

<template>
  <UPopover v-model:open="open" :content="{ align: 'start' }" @update:open="search = ''">
    <UButton
      color="neutral"
      variant="outline"
      size="sm"
      icon="i-octicon-git-branch-16"
      trailing-icon="i-octicon-triangle-down-16"
      :aria-label="picked ? t(`compare.${which}Named`, { name: picked }) : t('compare.pickHead')"
      :ui="{ base: 'max-w-full min-w-0', leadingIcon: 'text-muted', trailingIcon: 'text-muted' }"
    >
      <span class="text-muted">{{ t(`compare.${which}`) }}</span>
      <bdi v-if="picked" class="min-w-0 truncate font-mono text-[12px] text-highlighted">{{ picked }}</bdi>
      <span v-else class="text-toned">{{ t('compare.choose') }}</span>
    </UButton>

    <template #content>
      <div class="w-80 max-w-[calc(100vw-2rem)]">
        <div class="border-b border-default p-1">
          <UInput
            v-model="search"
            icon="i-octicon-search-16"
            variant="none"
            :placeholder="t('compare.findBranch')"
            :aria-label="t('compare.findBranch')"
            autofocus
            class="w-full"
            @keydown.enter.prevent="first"
          />
        </div>
        <p v-if="branches === 'failed'" class="px-3 py-6 text-center text-sm text-muted">
          {{ t('compare.branchesFailed') }}
        </p>
        <p v-else-if="!known" class="px-3 py-6 text-center text-sm text-muted">{{ t('compare.loadingBranches') }}</p>
        <ul v-else class="max-h-80 overflow-y-auto p-1" :aria-label="t(`compare.${which}`)" @keydown="arrows">
          <li v-for="branch in shown" :key="branch.name">
            <button
              type="button"
              :aria-pressed="branch.name === picked"
              class="flex min-h-8 w-full items-center gap-2 rounded-md px-2 py-1 text-start text-sm focus-ring-inset transition-colors hover:bg-elevated focus-visible:bg-elevated pointer-coarse:min-h-11"
              @click="pick(branch.name)"
            >
              <UIcon
                name="i-octicon-check-16"
                class="size-4 shrink-0"
                :class="branch.name === picked ? 'text-primary' : 'invisible'"
              />
              <bdi class="min-w-0 flex-1 truncate font-mono text-[12px] text-highlighted">{{ branch.name }}</bdi>
              <span v-if="branch.name === known.defaultBranch" class="tag shrink-0">{{ t('compare.default') }}</span>
              <span v-else-if="branch.at" class="flex shrink-0 items-center gap-1.5 text-xs text-muted">
                <UAvatar
                  v-if="branch.author.avatarUrl"
                  :src="branch.author.avatarUrl"
                  :alt="branch.author.login ?? branch.author.name"
                  size="3xs"
                />
                {{ relativeTime(Date.parse(branch.at), now) }}
              </span>
            </button>
          </li>
          <li v-if="!shown.length" class="px-2 py-6 text-center text-sm text-muted">{{ t('compare.noBranch') }}</li>
        </ul>
      </div>
    </template>
  </UPopover>
</template>
