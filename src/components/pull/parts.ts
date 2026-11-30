// The parts of the page beside its diff, a pull request's or two branches': each one's icon, and what the strip, the
// phone's bar and its heading say of it. And on a narrow screen, the sheet that takes the column's place, so anything
// on the page can show a part.
import { computed, ref, shallowRef, watchEffect } from 'vue'

import { CHECK_LOOKS } from '@/components/looks'
import { columnOpen } from '@/components/pull/column'
import { isPost } from '@/lib/pull'
import type { PullPart } from '@/lib/refs'
import { freshCounts, pageParts, pull, runs, shownEntries, shownFiles, subject, viewed } from '@/stores/pull'
import { openStack, progress } from '@/stores/stack'
import { large } from '@/stores/ui'
import { pullPart } from '@/stores/view'

/** The sheet, on a narrow screen, where the column would be. */
export const sheetOpen = ref(false)
/** The files' filter, while the tree is on screen, for `/` to focus. */
export const fileFilter = shallowRef<HTMLInputElement | null>(null)

export function showPart(part: PullPart) {
  pullPart.value = part
  if (large.value) columnOpen.value = true
  else sheetOpen.value = true
}

/** The part on screen: the open one, while its column, or on a phone its sheet, is open. */
export const shownPart = computed(() => ((large.value ? columnOpen.value : sheetOpen.value) ? pullPart.value : null))

/** Picks a part from the strip or the bar. On a wide screen, picking the open one again folds the column. */
export function pickPart(part: PullPart) {
  if (large.value && columnOpen.value && pullPart.value === part) columnOpen.value = false
  else showPart(part)
}

const ICONS: Record<PullPart, string> = {
  files: 'i-octicon-file-diff-16',
  conversation: 'i-octicon-comment-discussion-16',
  commits: 'i-octicon-git-commit-16',
  checks: 'i-octicon-checklist-16',
  stack: 'i-octicon-stack-16',
}

/**
 * The parts, in their order, with what's known of each. `count`: how many there are, or null while unknown. `fresh`:
 * how many are new since the last visit. `alert`: a look that asks for a look, as failing checks do. `viewed`: how
 * many files are viewed, once there are some: the stack's, in all its layers still to merge.
 */
interface Facts {
  count: number | null
  fresh: number
  alert: { icon: string; color: string } | null
  viewed: { n: number; of: number } | null
}

/** How many files of the stack's layers still to merge are viewed, once that's known of each of them. */
const stackViewed = computed(() => {
  let n = 0
  let of = 0
  for (const found of progress.value.values()) {
    if (found === undefined) return null
    n += found?.n ?? 0
    of += found?.of ?? 0
  }
  return of ? { n, of } : null
})
export const parts = computed(() => {
  const current = subject.value
  const fresh = freshCounts.value
  const checks = current?.checks
  const none = { alert: null, viewed: null }
  const facts: Record<PullPart, Facts> = {
    files: { ...none, count: shownFiles.value.length || null, fresh: fresh?.files ?? 0, viewed: viewed.value },
    conversation: {
      ...none,
      count: pull.value ? shownEntries.value.filter(isPost).length : null,
      fresh: fresh?.comments ?? 0,
    },
    commits: { ...none, count: current?.commitCount ?? null, fresh: fresh?.commits ?? 0 },
    checks: {
      ...none,
      count: runs.value?.total ?? null,
      fresh: 0,
      alert: checks && checks !== 'success' ? CHECK_LOOKS[checks] : null,
    },
    stack: { ...none, count: openStack.value?.layers.length ?? null, fresh: 0, viewed: stackViewed.value },
  }
  return pageParts.value.map((part) => ({ part, icon: ICONS[part], ...facts[part] }))
})
export type Part = (typeof parts.value)[number]

// A part the page hasn't, as two branches compared haven't the conversation, shows the files instead.
watchEffect(() => {
  if (!parts.value.some((each) => each.part === pullPart.value)) pullPart.value = 'files'
})
