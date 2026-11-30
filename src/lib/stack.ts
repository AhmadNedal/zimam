// GitHub's stacked pull requests: each layer of a stack goes into the branch of the one below it, and the bottom one
// into the stack's base. Merging a layer merges every layer below it that isn't merged yet, together, into that base.
// Layers stay in their stack once merged. Zimam only shows a stack: GitHub merges and restacks it.
import type { Checks, Merge, PullState, Review } from '@/types'

import { pullState, toChecks, toMerge, toReview, toState, type RawItem } from './queries'
import type { IssueRef } from './refs'

/** A pull request of a stack, as its neighbors' pages show it. */
export interface Layer {
  ref: IssueRef
  id: string
  /** From the bottom, 1 first. */
  position: number
  title: string
  url: string
  state: PullState
  review: Review
  /** Only an open layer's checks and conflicts still matter. */
  checks: Checks | null
  merge: Merge | null
  additions: number
  deletions: number
  /** The branch it goes into, and its own. */
  base: string
  head: string
  baseOid: string
  headOid: string
}

export interface Stack {
  number: number
  /** The branch the bottom layer goes into, which a merge lands on. */
  base: string
  /** Bottom first. */
  layers: Layer[]
}

// A stack longer than this lists its lowest layers only: GitHub has no such stacks to show yet.
const LAYERS = 50

const LAYER = `id number title url state isDraft mergeable reviewDecision additions deletions
  baseRefName headRefName baseRefOid headRefOid
  lastCommit: commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }`

/** A pull request's stack, with its layers, for its page's query. One point, as without it. */
export const STACK = `stack { number baseRefName entries(first: ${LAYERS}) { nodes { position pullRequest { ${LAYER} } } } }`

type RawLayer = Pick<RawItem, 'number' | 'title' | 'url' | 'state' | 'isDraft' | 'mergeable' | 'reviewDecision'> & {
  id: string
  additions: number
  deletions: number
  baseRefName: string
  headRefName: string
  baseRefOid: string
  headRefOid: string
  lastCommit: { nodes: { commit: { statusCheckRollup: { state: string } | null } }[] }
}

export interface RawStack {
  number: number
  baseRefName: string
  entries: { nodes: ({ position: number; pullRequest: RawLayer | null } | null)[] }
}

export function toStack(raw: RawStack | null | undefined, repo: string): Stack | null {
  if (!raw) return null
  const layers = raw.entries.nodes.flatMap((entry): Layer[] => {
    const layer = entry?.pullRequest
    if (!layer) return []
    const open = layer.state === 'OPEN'
    return [
      {
        ref: { repo, number: layer.number },
        id: layer.id,
        position: entry.position,
        title: layer.title,
        url: layer.url,
        state: pullState(toState(layer.state), !!layer.isDraft),
        review: toReview(layer),
        checks: open ? toChecks(layer.lastCommit.nodes[0]?.commit.statusCheckRollup?.state) : null,
        merge: open ? toMerge(layer) : null,
        additions: layer.additions,
        deletions: layer.deletions,
        base: layer.baseRefName,
        head: layer.headRefName,
        baseOid: layer.baseRefOid,
        headOid: layer.headRefOid,
      },
    ]
  })
  return { number: raw.number, base: raw.baseRefName, layers: layers.toSorted((a, b) => a.position - b.position) }
}

/** Whether a layer is still to merge: open, or a draft. */
export const unmerged = (layer: Layer) => layer.state === 'open' || layer.state === 'draft'

/** What merging a layer merges: the layers below it still to merge, bottom first, then it. None once it's merged. */
export function mergedWith(stack: Stack, layer: Layer): Layer[] {
  if (!unmerged(layer)) return []
  return stack.layers.filter((each) => each.position <= layer.position && unmerged(each))
}

/** The layer a layer goes into, while that one is still to merge: once it merges, GitHub moves the base down. */
export const layerUnder = (stack: Stack, layer: Layer) =>
  stack.layers.find((each) => each.position === layer.position - 1 && each.head === layer.base && unmerged(each)) ??
  null

/** What keeps a layer, and the layers merging it takes along, from merging. */
export type Blocker = 'draft' | 'conflicts' | 'failing' | 'changes' | 'required'

/** What keeps each of these layers from merging, layer by layer, bottom first. */
export function blockers(layers: Layer[]): { layer: Layer; blocker: Blocker }[] {
  return layers.flatMap((layer) => {
    const found: Blocker[] = []
    if (layer.state === 'draft') found.push('draft')
    if (layer.merge === 'conflicts') found.push('conflicts')
    if (layer.checks === 'failure') found.push('failing')
    if (layer.review === 'changes') found.push('changes')
    if (layer.review === 'required') found.push('required')
    return found.map((blocker) => ({ layer, blocker }))
  })
}
