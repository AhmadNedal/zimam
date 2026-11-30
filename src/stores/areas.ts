// How much of the diff each area is, what's viewed of each, and the reader's own word on a file's area.
import { computed, reactive, shallowRef, watch } from 'vue'

import { sameRepo } from '@/lib/refs'
import { AREAS, type Area, type AreaRule } from '@/types'

import { listedFiles, subject, viewedState, type PullFile } from './pull'
import { settings } from './settings'
import { openSubjectKey } from './view'

/** An area of the diff: its files, the lines they add and remove, and how many of them are viewed. */
export interface Share {
  area: Area
  files: PullFile[]
  additions: number
  deletions: number
  /** The lines changed: added and removed. */
  lines: number
  viewed: number
}

/** The diff's areas, in their order, each with its share. Files left out of the areas, as generated ones, aren't in any. */
export const shares = computed<Share[]>(() => {
  const by = new Map<Area, Share>()
  for (const file of listedFiles.value) {
    const area = file.place?.area
    if (!area) continue
    let share = by.get(area)
    if (!share) by.set(area, (share = { area, files: [], additions: 0, deletions: 0, lines: 0, viewed: 0 }))
    share.files.push(file)
    share.additions += file.additions
    share.deletions += file.deletions
    share.lines += file.additions + file.deletions
    if (viewedState(file) === 'viewed') share.viewed++
  }
  return AREAS.flatMap((area) => by.get(area) ?? [])
})

/** The areas largest first: by the lines they change, then by their files. */
export const ranked = computed(() =>
  shares.value.toSorted((a, b) => b.lines - a.lines || b.files.length - a.files.length),
)

/** The diff's files left out of the areas: generated, or vendored. */
export const leftOut = computed(() => listedFiles.value.filter((file) => file.place && !file.place.area))

/** The lines and files the areas hold. */
export const counted = computed(() => ({
  lines: shares.value.reduce((sum, share) => sum + share.lines, 0),
  files: shares.value.reduce((sum, share) => sum + share.files.length, 0),
}))

/** The areas whose files the areas part lists under them. */
export const openedAreas = reactive(new Set<Area>())

// --- The reader's own rules -----------------------------------------------------------------------------------------

/** The files a rule is for: a pattern in a repository. */
type RuleFiles = Pick<AreaRule, 'repo' | 'pattern'>
const sameFiles = (a: RuleFiles, b: RuleFiles) => sameRepo(a.repo, b.repo) && a.pattern === b.pattern

// The undo of the last change to each rule's files, by repository and pattern.
const lastUndo = new Map<string, () => void>()

/**
 * Puts a rule in place of the reader's rule for the same files, where that one stands, as the last decides between
 * rules as narrow; or last, `at` a place, for new files. Without a rule, drops the one there. Gives back what undoes
 * this change alone, once, while it's the last to those files: the latest, or the latest left when those after it were
 * undone. A change another tab made to them since stays too.
 */
function putRule(files: RuleFiles, rule: AreaRule | null, at?: number): () => void {
  const key = `${files.repo.toLowerCase()} ${files.pattern}`
  const before = lastUndo.get(key)
  const rules = [...settings.areas]
  const was = rules.findIndex((other) => sameFiles(other, files))
  const old = was < 0 ? null : rules.splice(was, 1)[0]
  if (rule) rules.splice(was < 0 ? Math.min(at ?? rules.length, rules.length) : was, 0, rule)
  settings.areas = rules
  const undo = () => {
    const now = settings.areas.find((other) => sameFiles(other, files))
    if (lastUndo.get(key) !== undo || now?.area !== rule?.area) return
    putRule(files, old, was < 0 ? undefined : was)
    // The change before this one is the last again.
    if (before) lastUndo.set(key, before)
    else lastUndo.delete(key)
  }
  lastUndo.set(key, undo)
  return undo
}

/** Counts the files a pattern covers as an area, in the open page's repository. Gives back what undoes it. */
export function countAs(pattern: string, area: Area) {
  const repo = subject.value?.ref.repo
  return repo ? putRule({ repo, pattern }, { repo, pattern, area }) : () => {}
}

/** Drops a rule the reader set. Gives back what undoes it. */
export const dropRule = (rule: AreaRule) => putRule(rule, null)

// --- The card that says why a file is in its area ---------------------------------------------------------------------

/** The file whose area's card is open, and what it opened from, which it shows beside. */
export const areaCard = shallowRef<{ path: string; anchor: HTMLElement } | null>(null)

/** Opens a file's card beside what was clicked, or closes it when it's that file's already. */
export function toggleAreaCard(path: string, anchor: HTMLElement) {
  areaCard.value = areaCard.value?.path === path ? null : { path, anchor }
}

watch(openSubjectKey, () => {
  areaCard.value = null
  openedAreas.clear()
})
