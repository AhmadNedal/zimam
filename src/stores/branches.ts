// The reader's own branches without a pull request, which the list shows beside its issues and pull requests. They're
// read after each sync, which keeps the repositories' last pushes and, from its first answers, the reader's login.
import { shallowRef, watch } from 'vue'

import { readOwnBranches } from '@/lib/branches'
import type { BranchItem } from '@/types'

import { backgroundClient, me, repos, status } from './data'

export const ownBranches = shallowRef<BranchItem[]>([])

// Each read, of which only the last counts.
let reads = 0

watch(
  [backgroundClient, () => me.value.login, () => status.value.syncedAt],
  async ([gh, login], before) => {
    // Another workspace has branches of its own.
    if (gh !== before?.[0]) ownBranches.value = []
    const asked = ++reads
    if (!gh || !login) return
    try {
      const found = await readOwnBranches(gh, login, [...repos.value.values()], Date.now())
      if (asked === reads) ownBranches.value = found
    } catch {
      // What was found stays until the next sync reads them again.
    }
  },
  { immediate: true },
)
