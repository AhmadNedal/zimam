import { describe, expect, it } from 'vitest'

import { layerUnder, mergeOf, toStack, type Layer, type RawStack } from '@/lib/stack'

const REPO = 'acme/web'

type RawEntry = RawStack['entries']['nodes'][number] & {}

function entry(number: number, position: number, extra: Partial<NonNullable<RawEntry['pullRequest']>> = {}): RawEntry {
  return {
    position,
    pullRequest: {
      id: `P${number}`,
      number,
      title: `Layer ${position}`,
      url: `https://github.com/${REPO}/pull/${number}`,
      state: 'OPEN',
      isDraft: false,
      mergeable: 'MERGEABLE',
      reviewDecision: null,
      additions: 1,
      deletions: 0,
      baseRefName: position === 1 ? 'main' : `layer-${position - 1}`,
      headRefName: `layer-${position}`,
      baseRefOid: `base${position}`,
      headRefOid: `head${position}`,
      lastCommit: { nodes: [{ commit: { statusCheckRollup: { state: 'SUCCESS' } } }] },
      ...extra,
    },
  }
}

const stackOf = (...entries: (RawEntry | null)[]) =>
  toStack({ number: 9, baseRefName: 'main', entries: { nodes: entries } }, REPO)!

const at = (layers: Layer[]) => layers.map((layer) => layer.ref.number)

describe('reading a stack', () => {
  it('lists its layers bottom first, whatever order GitHub gives them in', () => {
    const stack = stackOf(entry(13, 3), entry(11, 1), null, entry(12, 2))
    expect(stack.base).toBe('main')
    expect(at(stack.layers)).toEqual([11, 12, 13])
    expect(stack.layers[0]).toMatchObject({ ref: { repo: REPO, number: 11 }, base: 'main', head: 'layer-1' })
  })

  it("keeps a merged layer's state but not its checks or conflicts, and tells a draft", () => {
    const [merged, draft] = stackOf(
      entry(11, 1, { state: 'MERGED', mergeable: 'CONFLICTING' }),
      entry(12, 2, { isDraft: true, mergeable: 'CONFLICTING' }),
    ).layers
    expect(merged).toMatchObject({ state: 'merged', checks: null, merge: null })
    expect(draft).toMatchObject({ state: 'draft', review: 'draft', checks: 'success', merge: 'conflicts' })
  })

  it('is none outside a stack', () => {
    expect(toStack(null, REPO)).toBeNull()
  })
})

const checks = (state: string) => ({ lastCommit: { nodes: [{ commit: { statusCheckRollup: { state } } }] } })

describe('merging a layer', () => {
  const stack = stackOf(entry(11, 1, { state: 'MERGED' }), entry(12, 2), entry(13, 3), entry(14, 4))
  const [first, second, third] = stack.layers

  it('merges the layers below it still to merge, bottom first, and it last', () => {
    expect(at(mergeOf(stack, third)!.layers)).toEqual([12, 13])
    expect(at(mergeOf(stack, second)!.layers)).toEqual([12])
    expect(mergeOf(stack, first)).toBeNull()
  })

  it('goes into the layer below while that one is still to merge, and into the base once it merged', () => {
    expect(layerUnder(stack, third)?.ref.number).toBe(12)
    expect(layerUnder(stack, second)).toBeNull()
    expect(layerUnder(stack, first)).toBeNull()
  })

  it('says what keeps each layer from merging', () => {
    const blocked = stackOf(
      entry(11, 1, { mergeable: 'CONFLICTING', reviewDecision: 'REVIEW_REQUIRED' }),
      entry(12, 2, { isDraft: true, ...checks('FAILURE') }),
      entry(13, 3, { reviewDecision: 'CHANGES_REQUESTED' }),
      entry(14, 4, { reviewDecision: 'APPROVED' }),
    )
    const merge = mergeOf(blocked, blocked.layers[3])!
    expect(merge.blockers.map(({ layer, blocker }) => `${layer.ref.number} ${blocker}`)).toEqual([
      '11 conflicts',
      '11 required',
      '12 draft',
      '12 failing',
      '13 changes',
    ])
    expect(merge).toMatchObject({ checks: 'failing', reviews: 'blocked' })
  })

  it('tells checks still running from passing ones, and approval everywhere from none needed', () => {
    const running = stackOf(entry(11, 1, checks('PENDING')), entry(12, 2, checks('FAILURE')), entry(13, 3))
    expect(mergeOf(running, running.layers[2])).toMatchObject({ checks: 'running', reviews: 'optional' })
    const approved = stackOf(entry(11, 1, { reviewDecision: 'APPROVED', lastCommit: { nodes: [] } }))
    expect(mergeOf(approved, approved.layers[0])).toMatchObject({ checks: 'passing', reviews: 'approved' })
  })
})
