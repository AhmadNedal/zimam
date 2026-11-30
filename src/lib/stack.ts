// GitHub's stacked pull requests: each layer of a stack goes into the branch of the one below it, and the bottom one
// into the stack's base. Merging a layer merges every layer below it that isn't merged yet, together, into that base.
// Layers stay in their stack once merged. Zimam only shows a stack: GitHub merges and restacks it.
import type { Checks, Merge, PullState, Review } from '@/types'

import { pullState, STATUS, toState, toStatus, type RawItem } from './queries'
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

const LAYER = `id number title url state isDraft reviewDecision ${STATUS} additions deletions
  baseRefName headRefName baseRefOid headRefOid`

/** A pull request's stack, with its layers, for its page's query. One point, as without it. */
export const STACK = `stack { number baseRefName entries(first: ${LAYERS}) { nodes { position pullRequest { ${LAYER} } } } }`

type RawLayer = Pick<
  RawItem,
  'id' | 'number' | 'title' | 'url' | 'state' | 'isDraft' | 'reviewDecision' | 'mergeable' | 'commits'
> & {
  additions: number
  deletions: number
  baseRefName: string
  headRefName: string
  baseRefOid: string
  headRefOid: string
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
    const { review, checks, merge } = toStatus(layer, layer.state === 'OPEN')
    return [
      {
        ref: { repo, number: layer.number },
        id: layer.id,
        position: entry.position,
        title: layer.title,
        url: layer.url,
        state: pullState(toState(layer.state), !!layer.isDraft),
        review,
        checks,
        merge,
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

/** The layer a layer goes into, while that one is still to merge: once it merges, GitHub moves the base down. */
export const baseLayer = (stack: Stack, layer: Layer) =>
  stack.layers.find((each) => each.position === layer.position - 1 && each.head === layer.base && unmerged(each)) ??
  null

/** What keeps a layer, and the layers merging it takes along, from merging. */
export type Blocker = 'draft' | 'conflicts' | 'failing' | 'changes' | 'required'

/**
 * How merging a layer stands: the layers it merges, bottom first and it last, what keeps each from merging, and how
 * their checks and reviews stand besides. None once it's merged or closed.
 */
interface Merging {
  /** The layer merged, the layers below it it takes along, bottom first, and those of them all whose checks run. */
  layer: Layer
  below: Layer[]
  running: Layer[]
  layers: Layer[]
  blockers: { layer: Layer; blocker: Blocker }[]
  /** Passing, or still running on some. Null where no layer has checks, or where failing ones are blockers. */
  checks: 'passing' | 'running' | null
  /** Approved on every layer, or not needed. Null where reviews are blockers, or a draft can't say. */
  reviews: 'approved' | 'optional' | null
}

export function mergeOf(stack: Stack, layer: Layer): Merging | null {
  if (!unmerged(layer)) return null
  const layers = stack.layers.filter((each) => each.position <= layer.position && unmerged(each))
  const found = layers.flatMap((each) => blockersOf(each).map((blocker) => ({ layer: each, blocker })))
  const blocked = (blockers: Blocker[]) => found.some(({ blocker }) => blockers.includes(blocker))
  return {
    layer,
    below: layers.slice(0, -1),
    running: layers.filter((each) => each.checks === 'pending'),
    layers,
    blockers: found,
    checks: layers.some((each) => each.checks === 'pending')
      ? 'running'
      : blocked(['failing']) || layers.every((each) => each.checks === null)
        ? null
        : 'passing',
    reviews: blocked(['changes', 'required', 'draft'])
      ? null
      : layers.every((each) => each.review === 'approved')
        ? 'approved'
        : 'optional',
  }
}

function blockersOf(layer: Layer): Blocker[] {
  const found: Blocker[] = []
  if (layer.state === 'draft') found.push('draft')
  if (layer.merge === 'conflicts') found.push('conflicts')
  if (layer.checks === 'failure') found.push('failing')
  if (layer.review === 'changes') found.push('changes')
  if (layer.review === 'required') found.push('required')
  return found
}
