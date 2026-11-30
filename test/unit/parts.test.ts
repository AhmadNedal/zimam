import { afterAll, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

import { columnOpen } from '@/components/pull/column'
import { sheetOpen, showPart } from '@/components/pull/parts'
import { stackOnScreen } from '@/stores/stack'
import { large } from '@/stores/ui'
import { openPull, pullPart } from '@/stores/view'

// jsdom has no media queries.
vi.hoisted(() => {
  globalThis.matchMedia = () => ({ matches: true, addEventListener: () => {} }) as unknown as MediaQueryList
})

afterAll(() => {
  openPull.value = null
})

it("tells the stack it's on screen while its part is, in the column or on a phone in the sheet", async () => {
  // A pull request the address opens on its stack, before its page is read.
  openPull.value = { repo: 'acme/web', number: 1 }
  large.value = true
  showPart('stack')
  await nextTick()
  expect(stackOnScreen.value).toBe(true)
  columnOpen.value = false
  await nextTick()
  expect(stackOnScreen.value).toBe(false)

  large.value = false
  showPart('stack')
  await nextTick()
  expect(stackOnScreen.value).toBe(true)
  pullPart.value = 'files'
  await nextTick()
  expect(stackOnScreen.value).toBe(false)
  sheetOpen.value = false
})
