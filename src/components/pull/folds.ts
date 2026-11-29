// Which files' diffs are folded. A diff folds once its file is viewed, and opens again once it isn't. Folded or opened
// by hand, or with all the others at once, it stays so until its file's viewed mark changes. Other commits, or another
// pull request, start afresh. Kept here rather than in each file's diff, so a file that mounts later folds too.
import { computed, reactive, readonly, ref, watch } from 'vue'

import { activeFile, scroller, showFile, toDiff } from '@/components/pull/navigation'
import { refKey } from '@/lib/refs'
import { scope, shownFiles, viewedState, type PullFile } from '@/stores/pull'
import { openPull } from '@/stores/view'

const byHand = reactive(new Map<string, boolean>())
watch([() => openPull.value && refKey(openPull.value), () => scope.value?.key], () => byHand.clear())

/** Whether a file's diff is folded, in one scroll: one at a time, the file shows whole. */
export const isDiffFolded = (file: PullFile) => byHand.get(file.path) ?? viewedState(file) === 'viewed'

/** Folds a file's diff by hand, or opens it. */
export function foldDiff(file: PullFile, folded: boolean) {
  byHand.set(file.path, folded)
}

/** Its file's viewed mark changed: the diff folds or opens with it again. */
export function followViewed(file: PullFile) {
  byHand.delete(file.path)
}

const opened = ref(0)
/**
 * Counts each time every diff opens at once. Folded, a diff takes so little room that every one comes near the screen
 * and would draw itself whole on opening, all together: instead each draws again only once near the screen.
 */
export const openings = readonly(opened)

/**
 * Folds every file's diff, or opens every one, and shows the diff. The file being read comes to the top, as the files
 * above it grow or shrink, unless the diff hadn't moved from its start.
 */
export async function foldDiffs(folded: boolean) {
  const reading = scroller.value?.scrollTop ? activeFile.value : null
  if (!folded) opened.value++
  for (const file of shownFiles.value) byHand.set(file.path, folded)
  toDiff()
  if (reading) await showFile(reading)
}

/** What folding them all can change: `all` folds a diff, `none` opens one. */
export const canFoldDiffs = computed(() => ({
  all: shownFiles.value.some((file) => !isDiffFolded(file)),
  none: shownFiles.value.some(isDiffFolded),
}))
