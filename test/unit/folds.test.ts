import { describe, expect, it, vi } from 'vitest'
import { nextTick, reactive, ref, shallowRef } from 'vue'

import type { PullFile } from '@/stores/pull'

// The diffs' folds read the files shown and which are viewed from the store, the commits shown, the open pull request
// from the address, and where the diff is from the files view.
const viewed = reactive(new Set<string>())
const shown = ref<PullFile[]>([])
const scope = ref<{ key: string } | null>(null)
const open = ref({ repo: 'o/r', number: 1 })
const scrollTop = ref(0)
const activeFile = ref<string | null>('b.ts')
const showFile = vi.fn(async (_path: string) => {})
const toDiff = vi.fn()
vi.mock('@/stores/pull', () => ({
  shownFiles: shown,
  scope,
  viewedState: (file: PullFile) => (viewed.has(file.path) ? 'viewed' : null),
}))
vi.mock('@/stores/view', () => ({ openPull: open }))
vi.mock('@/components/pull/navigation', () => ({
  activeFile,
  scroller: shallowRef({
    get scrollTop() {
      return scrollTop.value
    },
  }),
  showFile,
  toDiff,
}))

const { canFoldDiffs, foldDiff, foldDiffs, followViewed, isDiffFolded } = await import('@/components/pull/folds')

const file = (path: string) => ({ path }) as PullFile
const [a, b, c] = ['a.ts', 'b.ts', 'c.ts'].map(file)
shown.value = [a, b, c]
const folds = () => shown.value.map(isDiffFolded)

describe('the diffs’ folds', () => {
  it('folds a viewed file’s diff, and one folded or opened by hand stays so until its viewed mark changes', () => {
    viewed.add('a.ts')
    expect(folds()).toEqual([true, false, false])
    foldDiff(a, false)
    foldDiff(b, true)
    expect(folds()).toEqual([false, true, false])
    viewed.add('b.ts')
    followViewed(b)
    viewed.delete('a.ts')
    followViewed(a)
    expect(folds()).toEqual([false, true, false])
  })

  it('folds every file’s diff at once and opens every one, viewed ones too, and says what that can change', async () => {
    expect(canFoldDiffs.value).toEqual({ all: true, none: true })
    await foldDiffs(true)
    expect(folds()).toEqual([true, true, true])
    expect(canFoldDiffs.value).toEqual({ all: false, none: true })
    await foldDiffs(false)
    expect(folds()).toEqual([false, false, false])
    expect(canFoldDiffs.value).toEqual({ all: true, none: false })
  })

  it('shows the diff, and brings the file being read to the top unless the diff is at its start', async () => {
    showFile.mockClear()
    toDiff.mockClear()
    await foldDiffs(true)
    expect(toDiff).toHaveBeenCalled()
    expect(showFile).not.toHaveBeenCalled()
    scrollTop.value = 900
    await foldDiffs(false)
    expect(showFile).toHaveBeenCalledWith('b.ts')
  })

  it('starts afresh with other commits, and with another pull request', async () => {
    await foldDiffs(true)
    scope.value = { key: 'x..y' }
    await nextTick()
    expect(folds()).toEqual([false, true, false])
    await foldDiffs(true)
    open.value = { repo: 'o/r', number: 2 }
    await nextTick()
    expect(folds()).toEqual([false, true, false])
  })
})
