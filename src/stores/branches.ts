// The reader's own branches without a pull request, which the list shows beside its issues and pull requests. They're
// read after each sync, which keeps the repositories' last pushes and the reader's login, and GitHub answers for a
// repository where nothing changed for free.
import { shallowRef, watch } from 'vue'

import { readOwnBranches } from '@/lib/branches'
import type { Item } from '@/types'

import { client, me, repos, status } from './data'

export const ownBranches = shallowRef<Item[]>([])

// Each read, of which only the last counts.
let reads = 0

async function read() {
  const gh = client.value
  const login = me.value.login
  const asked = ++reads
  if (!gh || !login) return
  try {
    const found = await readOwnBranches(gh, login, [...repos.value.values()], Date.now())
    if (asked === reads) ownBranches.value = found
  } catch {
    // What was found stays until the next sync reads them again.
  }
}

// Another workspace has branches of its own.
watch(client, () => {
  ownBranches.value = []
  void read()
})
watch(() => status.value.syncedAt, read, { immediate: true })
