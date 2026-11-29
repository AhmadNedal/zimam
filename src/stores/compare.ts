// The compare page's branches: the repository's, newest first, for its pickers, and its default branch, the base
// until another is picked.
import { computed, shallowRef, watch } from 'vue'

import { readBranches, type Branch } from '@/lib/compare'
import { ownHead, splitHead } from '@/lib/refs'

import { client } from './data'
import { fillBase, openCompare, showCompare } from './view'

interface Branches {
  repo: string
  defaultBranch: string | null
  /** The latest first, and whether that's all of them. */
  list: Branch[]
  complete: boolean
}

/** The open repository's branches: here, on their way (null), or not to be had. */
export const branches = shallowRef<Branches | 'failed' | null>(null)

// Each read of the branches, of which only the last counts.
let reads = 0

export async function loadBranches() {
  const repo = openCompare.value?.repo
  const read = ++reads
  branches.value = null
  if (!repo || !client.value) return
  try {
    const found = await readBranches(client.value, repo)
    if (read === reads)
      branches.value = { repo, defaultBranch: found.defaultBranch, list: found.branches, complete: found.complete }
  } catch {
    if (read === reads) branches.value = 'failed'
  }
}
watch([() => openCompare.value?.repo.toLowerCase(), client], loadBranches, { immediate: true })

// A page that names no base compares with the default branch, as GitHub's does, whichever comes first: the page, or
// the repository's branches.
watch(
  [openCompare, branches],
  ([address, found]) => {
    if (address && !address.base && found && found !== 'failed' && found.defaultBranch)
      fillBase(found.repo, found.defaultBranch)
  },
  { immediate: true },
)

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
