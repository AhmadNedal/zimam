import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { triggerRef } from 'vue'

import type { GitHub } from '@/lib/github'
import { ownBranches } from '@/stores/branches'
import { backgroundClient, me, status } from '@/stores/data'
import type { BranchItem } from '@/types'

// The reads of the reader's branches, each answered when a test says: by its login, the branches it finds.
const reads = vi.hoisted(() => [] as { login: string; answer: (found: unknown[]) => void; fail: () => void }[])
vi.mock('@/lib/branches', () => ({
  readOwnBranches: (_gh: unknown, login: string) =>
    new Promise((resolve, reject) => reads.push({ login, answer: resolve, fail: () => reject(new Error('network')) })),
}))

const branch = (title: string) => ({ id: title, kind: 'branch', title }) as BranchItem
const titles = () => ownBranches.value.map((each) => each.title)

// A sync that ends, as each brings its time.
async function synced() {
  status.value.syncedAt = (status.value.syncedAt ?? 0) + 1
  await flushPromises()
}
function signedIn(login: string | null) {
  me.value.login = login
  triggerRef(me)
}

beforeEach(async () => {
  reads.length = 0
  signedIn(null)
  backgroundClient.value = {} as GitHub
  await flushPromises()
})

describe("the reader's branches in the list", () => {
  it('wait for the reader’s login, then come with each sync', async () => {
    await synced()
    expect(reads).toHaveLength(0)
    signedIn('ali')
    await flushPromises()
    expect(reads.map((read) => read.login)).toEqual(['ali'])
    reads[0].answer([branch('feat')])
    await flushPromises()
    expect(titles()).toEqual(['feat'])
    await synced()
    expect(reads).toHaveLength(2)
  })

  it('take the last read’s answer, and keep theirs when a read fails', async () => {
    signedIn('ali')
    await flushPromises()
    await synced()
    const [first, second] = reads
    second.answer([branch('new')])
    first.answer([branch('old')])
    await flushPromises()
    expect(titles()).toEqual(['new'])
    await synced()
    reads.at(-1)!.fail()
    await flushPromises()
    expect(titles()).toEqual(['new'])
  })

  it('go with the workspace they were read for', async () => {
    signedIn('ali')
    await flushPromises()
    reads.at(-1)!.answer([branch('feat')])
    await flushPromises()
    expect(titles()).toEqual(['feat'])
    backgroundClient.value = {} as GitHub
    await flushPromises()
    expect(titles()).toEqual([])
  })
})
