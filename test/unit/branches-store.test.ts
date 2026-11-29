import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { triggerRef } from 'vue'

import { GitHubError, type GitHub } from '@/lib/github'
import { branchOpened, ownBranches } from '@/stores/branches'
import { backgroundClient, me, status } from '@/stores/data'
import type { BranchItem } from '@/types'

// The reads of the reader's branches, each answered when a test says: by its login, the branches it finds.
// GitHub asking to wait, until `retryAt`.
type Fail = (retryAt?: number) => void
const reads = vi.hoisted(() => [] as { login: string; answer: (found: unknown[]) => void; fail: Fail; limit: Fail }[])
vi.mock('@/lib/branches', async (original) => ({
  ...(await original<typeof import('@/lib/branches')>()),
  readOwnBranches: (_gh: unknown, login: string) =>
    new Promise((resolve, reject) =>
      reads.push({
        login,
        answer: (branches) => resolve({ branches, opened: [] }),
        fail: () => reject(new Error('network')),
        limit: (retryAt) => reject(new GitHubError('Rate limited', 'rate', retryAt)),
      }),
    ),
}))

const branch = (title: string) =>
  ({ id: `branch acme/web ${title}`, kind: 'branch', branch: title, head: 'h1', title }) as BranchItem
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
  // A read a test left waiting ends, so the next test's reads start.
  for (const read of reads) read.answer([])
  await flushPromises()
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

  it('read one at a time, once more after for the syncs meanwhile, and keep theirs when a read fails', async () => {
    signedIn('ali')
    await flushPromises()
    await synced()
    await synced()
    // Still the first read: the syncs since wait for it, as one more.
    expect(reads).toHaveLength(1)
    reads[0].answer([branch('old')])
    await flushPromises()
    expect(reads).toHaveLength(2)
    reads[1].answer([branch('new')])
    await flushPromises()
    expect(titles()).toEqual(['new'])
    await synced()
    reads[2].fail()
    await flushPromises()
    expect(titles()).toEqual(['new'])
  })

  it('wait as long as GitHub asks, keeping theirs, before a sync reads them again', async () => {
    signedIn('ali')
    await flushPromises()
    reads.at(-1)!.answer([branch('feat')])
    await flushPromises()
    await synced()
    const now = Date.now()
    reads.at(-1)!.limit(now + 300_000)
    await flushPromises()
    const asked = reads.length
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 60_000)
    await synced()
    expect(reads).toHaveLength(asked)
    expect(titles()).toEqual(['feat'])
    clock.mockReturnValue(now + 300_000)
    await synced()
    clock.mockRestore()
    expect(reads).toHaveLength(asked + 1)
  })

  it('give a branch’s row way once its pull request is found open', async () => {
    signedIn('ali')
    await flushPromises()
    reads.at(-1)!.answer([branch('feat'), branch('fix')])
    await flushPromises()
    branchOpened('Acme/Web', 'feat')
    expect(titles()).toEqual(['fix'])
  })

  it('aren’t another workspace’s, read before it opened', async () => {
    signedIn('ali')
    await flushPromises()
    const before = reads.at(-1)!
    backgroundClient.value = {} as GitHub
    await flushPromises()
    before.answer([branch('feat')])
    await flushPromises()
    expect(titles()).toEqual([])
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
