// The compare page's branches: the repository's, newest first, for its pickers, and its default branch, the base
// until another is picked.
import { computed, shallowRef, watch } from 'vue'

import { readBranches, type Branch } from '@/lib/compare'
import { ownHead, splitHead } from '@/lib/refs'

import { client, gitHub } from './data'
import { openCompare, showCompare } from './view'

interface Branches {
  repo: string
  defaultBranch: string | null
  /** The first 100, newest first, and how many there are. */
  list: Branch[]
  total: number
}

/** The open repository's branches: here, on their way (null), or not to be had. */
export const branches = shallowRef<Branches | 'failed' | null>(null)

export async function loadBranches() {
  const repo = openCompare.value?.repo
  branches.value = null
  if (!repo || !client.value) return
  try {
    const found = await readBranches(client.value, repo)
    if (openCompare.value?.repo === repo) branches.value = { repo, ...found, list: found.branches }
  } catch {
    if (openCompare.value?.repo === repo) branches.value = 'failed'
  }
}
watch([() => openCompare.value?.repo.toLowerCase(), client], loadBranches, { immediate: true })

// A page that names no base compares with the default branch, as GitHub's does.
watch(
  branches,
  (found) => {
    const address = openCompare.value
    if (address && !address.base && found && found !== 'failed' && found.defaultBranch)
      openCompare.value = { ...address, base: found.defaultBranch }
  },
  { immediate: true },
)

/** The branches whose names hold `text`, as GitHub finds them, for a repository with more than one list holds. */
export async function findBranches(repo: string, text: string): Promise<Branch[]> {
  return (await readBranches(gitHub(), repo, text)).branches
}

/** The branches one side can pick from: all but the other side's, which compared with itself would show nothing. */
export function offered(which: 'base' | 'head', list: Branch[]): Branch[] {
  const other = openCompare.value?.[which === 'base' ? 'head' : 'base']
  return list.filter((branch) => branch.name !== other)
}

/** Compares other branches: the base, or the head. */
export function pickBranch(which: 'base' | 'head', name: string) {
  const address = openCompare.value
  if (address) showCompare({ ...address, [which]: name })
}

/** Whether the branches can swap places: both are named, and the head isn't a fork's, which can't be a base. */
export const canSwap = computed(() => {
  const address = openCompare.value
  return !!address?.base && !!address.head && ownHead(address.repo, address.head)
})

/** Compares the other way round: the head becomes the base. */
export function swapBranches() {
  const address = openCompare.value
  if (!canSwap.value || !address?.base || !address.head) return
  showCompare({ repo: address.repo, base: splitHead(address.repo, address.head).branch, head: address.base })
}
