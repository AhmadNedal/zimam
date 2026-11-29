// The compare page's branches: the repository's, newest first, for its pickers, and its default branch, the base
// until another is picked.
import { shallowRef, watch } from 'vue'

import { readBranches, type Branch } from '@/lib/compare'
import { splitHead } from '@/lib/refs'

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

async function load() {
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
watch([() => openCompare.value?.repo.toLowerCase(), client], load, { immediate: true })
export const reloadBranches = load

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

/** Compares other branches: the base, or the head. */
export function pickBranch(which: 'base' | 'head', name: string) {
  const address = openCompare.value
  if (address) showCompare({ ...address, [which]: name })
}

/** Whether the two can swap places: a fork's branch can't be the base. */
export const canSwap = (repo: string, head: string) =>
  splitHead(repo, head).owner.toLowerCase() === repo.split('/')[0].toLowerCase()

/** Compares the other way round: the head becomes the base. */
export function swapBranches() {
  const address = openCompare.value
  if (!address?.base || !address.head || !canSwap(address.repo, address.head)) return
  showCompare({ repo: address.repo, base: splitHead(address.repo, address.head).branch, head: address.base })
}
