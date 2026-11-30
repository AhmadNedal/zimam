import { describe, expect, it } from 'vitest'

import { baseLayer, mergeOf, STACK, toStack, type Layer, type RawStack } from '@/lib/stack'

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
      updatedAt: '2026-11-25T10:00:00Z',
      baseRefName: position === 1 ? 'main' : `layer-${position - 1}`,
      headRefName: `layer-${position}`,
      baseRefOid: `base${position}`,
      headRefOid: `head${position}`,
      statusCheckRollup: { state: 'SUCCESS' },
      ...extra,
    },
  }
}

const stackOf = (...entries: (RawEntry | null)[]) =>
  toStack({ number: 9, size: entries.length, baseRefName: 'main', entries: { nodes: entries } }, REPO)!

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

  it('asks for its layers in one list: a list inside each layer would cost the page a point more', () => {
    expect(STACK.match(/\b(?:first|last):/g)).toHaveLength(1)
  })

  it('is none outside a stack', () => {
    expect(toStack(null, REPO)).toBeNull()
  })
})

const checks = (state: string) => ({ statusCheckRollup: { state } })

describe('merging a layer', () => {
  const stack = stackOf(entry(11, 1, { state: 'MERGED' }), entry(12, 2), entry(13, 3), entry(14, 4))
  const [first, second, third] = stack.layers

  it('merges the layers below it still to merge, bottom first, and it last', () => {
    expect(at(mergeOf(stack, third)!.layers)).toEqual([12, 13])
    expect(at(mergeOf(stack, second)!.layers)).toEqual([12])
    expect(mergeOf(stack, first)).toBeNull()
  })

  it('goes into the layer below while that one is still to merge, and into the base once it merged', () => {
    expect(baseLayer(stack, third)?.ref.number).toBe(12)
    expect(baseLayer(stack, second)).toBeNull()
    expect(baseLayer(stack, first)).toBeNull()
  })

  it('takes a layer closed below it along, which keeps them all from merging', () => {
    const closed = stackOf(
      entry(11, 1, { state: 'MERGED' }),
      entry(12, 2, { state: 'CLOSED', reviewDecision: 'REVIEW_REQUIRED' }),
      entry(13, 3, { reviewDecision: 'APPROVED' }),
    )
    const [, below, top] = closed.layers
    const merge = mergeOf(closed, top)!
    expect(at(merge.below)).toEqual([12])
    // The reader reviews the open ones alone.
    expect(at(merge.open)).toEqual([13])
    expect(merge.blockers.map(({ layer, blocker }) => `${layer.ref.number} ${blocker}`)).toEqual(['12 closed'])
    // Its checks no longer run, and its reviews can't say until it opens again.
    expect(merge).toMatchObject({ checked: [top], checks: 'passing', reviews: null })
    expect(baseLayer(closed, top)).toBe(below)
    expect(mergeOf(closed, below)).toBeNull()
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
    // The blockers say it: the checks and reviews say nothing more.
    expect(merge).toMatchObject({ checks: null, reviews: null })
  })

  it('tells checks still running from passing ones, and approval everywhere from none needed', () => {
    const running = stackOf(entry(11, 1, checks('PENDING')), entry(12, 2, checks('FAILURE')), entry(13, 3))
    expect(mergeOf(running, running.layers[2])).toMatchObject({ checks: 'running', reviews: 'optional' })
    const approved = stackOf(entry(11, 1, { reviewDecision: 'APPROVED' }))
    expect(mergeOf(approved, approved.layers[0])).toMatchObject({ checks: 'passing', reviews: 'approved' })
  })

  it('says checks pass on the layers that have them', () => {
    const some = stackOf(entry(11, 1, { statusCheckRollup: null }), entry(12, 2))
    expect(at(mergeOf(some, some.layers[1])!.checked)).toEqual([12])
  })

  it("says nothing of checks no layer has, nor of reviews a draft can't tell", () => {
    const quiet = stackOf(
      entry(11, 1, { statusCheckRollup: null }),
      entry(12, 2, { isDraft: true, statusCheckRollup: null }),
    )
    expect(mergeOf(quiet, quiet.layers[1])).toMatchObject({ checks: null, reviews: null })
  })
})
