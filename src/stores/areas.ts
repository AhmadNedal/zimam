// How much of the diff each area is, what's viewed of each, and the reader's own word on a file's area.
import { computed, reactive, shallowRef, watch } from 'vue'

import { AREAS, type Area, type AreaRule } from '@/lib/areas'

import { listedFiles, onlyAreas, subject, viewedState, type PullFile } from './pull'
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

/** Narrows the tree and the diff to one area, or back to all of them when it's the one they're narrowed to. */
export function showOnly(area: Area) {
  const only = onlyAreas.value
  onlyAreas.value = only?.size === 1 && only.has(area) ? null : new Set([area])
}

/** The areas whose files the areas part lists under them. */
export const openedAreas = reactive(new Set<Area>())

// An area narrowed to that has no files left, after a rule moved them, shows them all again.
watch(shares, (now) => {
  const only = onlyAreas.value
  if (only && !now.some((share) => only.has(share.area))) onlyAreas.value = null
})

// --- The reader's own rules -----------------------------------------------------------------------------------------

/**
 * What a rule for a file covers: the folder it's in, with what's under it, or a file at the root alone, which the
 * slash before it keeps to the root.
 */
export function ruleFor(path: string) {
  const at = path.lastIndexOf('/')
  return at < 0 ? `/${path}` : `${path.slice(0, at)}/**`
}

/** The diff's files a rule's pattern covers. */
export const covers = (pattern: string, path: string) =>
  pattern.startsWith('/') ? path === pattern.slice(1) : path.startsWith(pattern.slice(0, -2))

const sameRule = (a: AreaRule, b: AreaRule) => a.repo.toLowerCase() === b.repo.toLowerCase() && a.pattern === b.pattern

/**
 * Counts the files a rule for this file covers as an area, in the open page's repository, over any rule for the same
 * files. Gives back how to undo it.
 */
export function countAs(path: string, area: Area) {
  const repo = subject.value?.ref.repo
  if (!repo) return () => {}
  const before = settings.areas
  const rule = { repo, pattern: ruleFor(path), area }
  settings.areas = [...before.filter((other) => !sameRule(other, rule)), rule]
  return () => (settings.areas = before)
}

/** Drops a rule the reader set. */
export function dropRule(rule: AreaRule) {
  settings.areas = settings.areas.filter((other) => !sameRule(other, rule))
}

// --- The card that says why a file is in its area ---------------------------------------------------------------------

/** The file whose area's card is open, and what it opened from, which it shows beside. */
export const areaCard = shallowRef<{ path: string; anchor: HTMLElement } | null>(null)

/** Opens a file's card beside what was clicked, or closes it when it's that file's already. */
export function toggleAreaCard(path: string, anchor: HTMLElement) {
  areaCard.value = areaCard.value?.anchor === anchor ? null : { path, anchor }
}

watch(openSubjectKey, () => {
  areaCard.value = null
  openedAreas.clear()
})
