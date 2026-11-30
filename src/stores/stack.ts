// The stack the open pull request is in: its layers, how much of each the reader viewed, and moving between them.
import { computed, shallowReactive, watch } from 'vue'

import { blobAt, readTexts, readVersions } from '@/lib/changes'
import { generatedRules } from '@/lib/generated'
import type { GitHub } from '@/lib/github'
import { readFileSummaries, type ChangedFileSummary } from '@/lib/pull'
import { sameRef, subjectKey } from '@/lib/refs'
import { unmerged, type Layer } from '@/lib/stack'
import { BASE, changeKey, readFile, type Reading } from '@/lib/ticks'

import { client } from './data'
import { generatedByText, pull, ticksIn, viewedWholly } from './pull'
import { settings } from './settings'
import { pullPart, showPull } from './view'

export const openStack = computed(() => pull.value?.stack ?? null)
/** The open pull request, as its stack lists it. */
export const openLayer = computed(() => {
  const open = pull.value
  return (open && openStack.value?.layers.find((layer) => sameRef(layer.ref, open.ref))) ?? null
})

/** Opens the layer below the open one, or above it, on the part that's open: false at either end. */
export function stepLayer(by: -1 | 1): boolean {
  const at = openLayer.value
  const next = at && openStack.value?.layers.find((layer) => layer.position === at.position + by)
  if (!next) return false
  showPull(next.ref, pullPart.value)
  return true
}

// --- How much of each layer the reader viewed ----------------------------------------------------------------------
// The open layer counts as its files part does. The others are read lightly, once the stack is on screen: their files
// with GitHub's ticks, and their .gitattributes for which are generated. Where the reader ticked files in Zimam, those
// files' versions at both ends are read too, as the ticks hold versions. A file only its text marks as generated counts
// until its layer opens, which reads the texts, and the stack remembers it from then on.

/** How many of a layer's files read viewed in all its changes, of how many, leaving generated ones out. */
export interface Progress {
  n: number
  of: number
}

interface LayerFiles {
  files: ChangedFileSummary[]
  attributes: string | null
}

// A layer's files by its head: a push to it lists them again.
const filesKey = (layer: Layer) => `${layer.id} ${layer.headOid}`
const layerFiles = shallowReactive(new Map<string, LayerFiles | 'failed'>())
const filesAsked = new Set<string>()
// Files' versions by `commit:path`, null where GitHub couldn't give one: what a commit holds never changes.
const versions = shallowReactive(new Map<string, string | null>())
const versionsAsked = new Set<string>()
// The files only their texts mark as generated, by the head of the layer they're in, once it opened.
const generatedAt = shallowReactive(new Map<string, ReadonlySet<string>>())
watch(generatedByText, (found) => {
  if (found) generatedAt.set(found.head, found.paths)
})

// What one token sees, GitHub's ticks above all, isn't another's.
watch(client, () => {
  layerFiles.clear()
  filesAsked.clear()
  versions.clear()
  versionsAsked.clear()
})

/** Reads the files of the stack's other layers still to merge, those not read yet: once the stack is on screen. */
export function readLayers() {
  const gh = client.value
  const open = openLayer.value
  const layers = (openStack.value?.layers ?? []).filter(
    (layer) => layer !== open && unmerged(layer) && !filesAsked.has(filesKey(layer)),
  )
  if (!gh || !layers.length) return
  for (const layer of layers) filesAsked.add(filesKey(layer))
  void readFilesOf(gh, layers)
}

async function readFilesOf(gh: GitHub, layers: Layer[]) {
  const repo = layers[0].ref.repo
  // Every layer's .gitattributes in one read, beside each one's files.
  const attributes = readTexts(
    gh,
    repo,
    layers.map((layer) => blobAt(layer.headOid, '.gitattributes')),
  ).then((found) => found.map(({ content }) => ('text' in content ? content.text : null)))
  await Promise.all(
    layers.map(async (layer, index) => {
      try {
        const files = await readFileSummaries(gh, layer.id)
        layerFiles.set(filesKey(layer), { files, attributes: (await attributes)[index] })
      } catch {
        layerFiles.set(filesKey(layer), 'failed')
      }
    }),
  )
}

// The versions the reader's own ticks on the other layers need: each such file's at the layer's base and head.
const versionsWanted = computed(() =>
  (openStack.value?.layers ?? []).flatMap((layer) => {
    const read = layerFiles.get(filesKey(layer))
    if (!read || read === 'failed' || layer === openLayer.value) return []
    const key = subjectKey(layer.ref)
    return read.files
      .filter((file) => hasOwnTicks(key, file.path))
      .flatMap((file) => [blobAt(layer.baseOid, file.path), blobAt(layer.headOid, file.path)])
  }),
)

watch(versionsWanted, async (wanted) => {
  const gh = client.value
  const repo = openStack.value && pull.value?.ref.repo
  const fresh = wanted.filter((at) => !versionsAsked.has(at))
  if (!gh || !repo || !fresh.length) return
  for (const at of fresh) versionsAsked.add(at)
  const found = await readVersions(gh, repo, fresh)
  for (const at of fresh) versions.set(at, found.get(at) ?? null)
})

function hasOwnTicks(key: string, path: string) {
  const own = ticksIn(key, path)
  return own.ticked.length > 0 || own.unticked.length > 0
}

/**
 * How a file of another layer reads in all its changes, as the open layer's would: by GitHub's tick alone, where the
 * reader ticked nothing of it in Zimam. Undefined while its versions are on their way.
 */
function readingIn(layer: Layer, file: ChangedFileSummary): Reading | undefined {
  const key = subjectKey(layer.ref)
  const onGitHub = file.viewedOnGitHub
  const byGitHub = onGitHub === 'VIEWED' ? 'viewed' : null
  if (!hasOwnTicks(key, file.path)) return byGitHub
  const to = versions.get(blobAt(layer.headOid, file.path))
  const base = versions.get(blobAt(layer.baseOid, file.path))
  if (to === undefined || base === undefined) return undefined
  // Without its last version, GitHub's tick alone says. Without its first, ticks on its commits lead nowhere.
  if (to === null) return byGitHub
  const others = onGitHub === 'VIEWED' ? [changeKey(BASE, to)] : []
  return readFile(ticksIn(key, file.path), others, { from: BASE, to }, base ?? undefined, onGitHub === 'DISMISSED')
}

/** A layer's progress: null for a merged or closed one, or one GitHub didn't list, undefined while it's read. */
function progressOf(layer: Layer): Progress | null | undefined {
  if (!unmerged(layer)) return null
  if (layer === openLayer.value) return viewedWholly.value ?? undefined
  const read = layerFiles.get(filesKey(layer))
  if (read === undefined) return undefined
  if (read === 'failed') return null
  const rules = generatedRules(read.attributes, settings.generated)
  const byText = generatedAt.get(layer.headOid)
  let n = 0
  let of = 0
  for (const file of read.files) {
    if (rules(file.path) ?? byText?.has(file.path)) continue
    const reading = readingIn(layer, file)
    if (reading === undefined) return undefined
    of++
    if (reading === 'viewed') n++
  }
  return { n, of }
}

/** Each layer's progress, by position. */
export const progress = computed(
  () => new Map((openStack.value?.layers ?? []).map((layer) => [layer.position, progressOf(layer)])),
)
