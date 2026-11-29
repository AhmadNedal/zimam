// The files tree: its folders, the filter that looks through it, and which folders are folded. A folder whose files
// are all viewed folds itself, and opens again once one isn't; a viewed folder opened by hand stays open. Folding or
// opening them all at once is the same as by hand. All of it outlasts the tree on screen, which the phone's sheet draws
// anew each time it opens. A pull request starts afresh.
import { computed, reactive, ref, watch } from 'vue'

import { allViewed, shownFiles, type PullFile } from '@/stores/pull'
import { openSubjectKey } from '@/stores/view'

/** A folder: the folders and files right in it, and every file under it, however deep. */
export interface Folder {
  name: string
  path: string
  folders: Map<string, Folder>
  files: PullFile[]
  all: PullFile[]
}

/** The files as a tree, its folders and files in the order the files come. */
function treeOf(files: PullFile[]): Folder {
  const top: Folder = { name: '', path: '', folders: new Map(), files: [], all: [] }
  for (const file of files) {
    let folder = top
    for (const name of file.path.split('/').slice(0, -1)) {
      let next = folder.folders.get(name)
      if (!next) {
        const path = folder.path ? `${folder.path}/${name}` : name
        folder.folders.set(name, (next = { name, path, folders: new Map(), files: [], all: [] }))
      }
      next.all.push(file)
      folder = next
    }
    folder.files.push(file)
  }
  return top
}

function* foldersIn(folder: Folder): Generator<Folder> {
  for (const child of folder.folders.values()) {
    yield child
    yield* foldersIn(child)
  }
}

/** Whether a folder has a row of its own: one holding one folder and nothing else shows on that folder's row. */
export const ownRow = (folder: Folder) => folder.files.length > 0 || folder.folders.size !== 1

/** What the tree's filter looks for in the files' paths. */
export const filter = ref('')
const needle = computed(() => filter.value.trim().toLowerCase())

const whole = computed(() => treeOf(shownFiles.value))
/** The tree of the files shown, or of those the filter finds. */
export const tree = computed(() =>
  needle.value
    ? treeOf(shownFiles.value.filter((file) => file.path.toLowerCase().includes(needle.value)))
    : whole.value,
)

const viewedFolders = computed(() => {
  const viewed = [...foldersIn(whole.value)].filter((folder) => allViewed(folder.all))
  return new Set(viewed.map((folder) => folder.path))
})

/** How a folder was folded or opened: by hand, or folded by itself once its files were all viewed. */
type Fold = 'folded' | 'opened' | 'self'
const folds = reactive(new Map<string, Fold>())
let wasViewed = new Set<string>()
watch(openSubjectKey, () => {
  filter.value = ''
  folds.clear()
  wasViewed = new Set()
})
watch(
  viewedFolders,
  (now) => {
    for (const path of now) if (!wasViewed.has(path) && !folds.has(path)) folds.set(path, 'self')
    for (const path of wasViewed) if (!now.has(path) && folds.get(path) === 'self') folds.delete(path)
    wasViewed = now
  },
  { immediate: true },
)

/** Whether a fold shows: while the filter looks for files, the folders that folded themselves show open. */
const shows = (how: Fold | undefined) => how === 'folded' || (how === 'self' && !needle.value)

export const isFolded = (path: string) => shows(folds.get(path))

/** Whether a viewed folder is open: one folds itself, so it's open only once opened by hand. */
const viewedOpen = (path: string) => viewedFolders.value.has(path) && folds.get(path) === 'opened'

function fold(path: string, folded: boolean) {
  if (folded) folds.set(path, 'folded')
  else if (viewedFolders.value.has(path)) folds.set(path, 'opened')
  else folds.delete(path)
}

/** Folds a folder by hand, or opens it. */
export const toggleFold = (path: string) => fold(path, !isFolded(path))

/** The folders the tree shows rows for, however deep. */
const rowFolders = computed(() => [...foldersIn(tree.value)].filter(ownRow))

/** Folds every folder the tree shows, as by hand, or opens every one. */
export function foldAll(folded: boolean) {
  for (const { path } of rowFolders.value) fold(path, folded)
}

/** Folds the viewed folders the tree shows open, as they'd fold themselves: each opens again once a file isn't viewed. */
export function foldViewed() {
  for (const { path } of rowFolders.value) if (viewedOpen(path)) folds.set(path, 'self')
}

/** What folding them all can change: `all` folds a folder, `none` opens one, `viewed` folds one. */
export const canFold = computed(() => {
  const rows = rowFolders.value
  return {
    all: rows.some((folder) => !isFolded(folder.path)),
    none: rows.some((folder) => isFolded(folder.path)),
    viewed: shows('self') && rows.some((folder) => viewedOpen(folder.path)),
  }
})
