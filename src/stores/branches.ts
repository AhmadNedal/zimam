// The reader's own branches without a pull request, which the list shows beside its issues and pull requests. They're
// read after each sync, which keeps the repositories' last pushes and, from its first answers, the reader's login: one
// read at a time, and once more after it when a sync came meanwhile. When GitHub asks to wait, none is read until then.
import { shallowRef, watch } from 'vue'

import { branchIdOf, readOwnBranches } from '@/lib/branches'
import { GitHubError } from '@/lib/github'
import type { BranchItem } from '@/types'

import { backgroundClient, me, repos, status } from './data'

export const ownBranches = shallowRef<BranchItem[]>([])

// How long to wait when GitHub asks to without saying for how long.
const PAUSE = 60_000

// The workspace's branches found with a pull request, by id, which keep it and aren't asked about again.
const opened = new Set<string>()

let reading: Promise<void> | null = null
let again = false
// When GitHub said to come back, after a read it refused for its limits.
let pausedUntil = 0

function readSoon() {
  again = true
  reading ??= readWhileAsked().finally(() => (reading = null))
}

async function readWhileAsked() {
  while (again) {
    again = false
    const gh = backgroundClient.value
    const login = me.value.login
    if (!gh || !login || Date.now() < pausedUntil) continue
    try {
      const found = await readOwnBranches(gh, login, [...repos.value.values()], Date.now(), opened)
      // Another workspace opened meanwhile: this one's branches aren't its.
      if (gh !== backgroundClient.value) continue
      for (const id of found.opened) opened.add(id)
      ownBranches.value = found.branches.filter((branch) => !opened.has(branch.id))
    } catch (error) {
      // What was found stays until a sync reads them again.
      if (gh === backgroundClient.value && error instanceof GitHubError && error.kind === 'rate')
        pausedUntil = error.retryAt ?? Date.now() + PAUSE
    }
  }
}

watch(backgroundClient, () => {
  ownBranches.value = []
  opened.clear()
  pausedUntil = 0
})
watch([backgroundClient, () => me.value.login, () => status.value.syncedAt], readSoon, { immediate: true })

/** Takes a branch's row away once its pull request is open, as its page finds it, before the next read would. */
export function branchOpened(repo: string, branch: string) {
  const id = branchIdOf(repo, branch)
  opened.add(id)
  if (ownBranches.value.some((each) => each.id === id))
    ownBranches.value = ownBranches.value.filter((each) => each.id !== id)
}
