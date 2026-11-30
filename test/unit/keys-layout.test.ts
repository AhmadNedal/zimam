import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'

import { useKeys } from '@/components/keys'

// The browser's word on the layout, by the key that types each letter: Latin until the test switches it.
const layout = vi.hoisted(() => {
  const map: Record<string, string> = { KeyJ: 'j' }
  Object.defineProperty(globalThis.navigator, 'keyboard', {
    configurable: true,
    value: { getLayoutMap: async () => ({ get: (code: string) => map[code] }) },
  })
  return map
})

enableAutoUnmount(afterEach)

const press = (init: KeyboardEventInit) =>
  document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }))

it('asks the browser for the layout again as Shift goes down, for one switched to before any letter says so', async () => {
  const calls: string[] = []
  mount(
    defineComponent(() => {
      useKeys({ layers: [() => calls.push('down'), () => calls.push('up')] })
      return () => null
    }),
    { attachTo: document.body },
  )
  await flushPromises()
  // The reader switches to Arabic, then types { at once: Shift, then [, which types <.
  layout.KeyJ = 'ت'
  press({ key: 'Shift', code: 'ShiftLeft', shiftKey: true })
  await flushPromises()
  press({ key: '<', code: 'BracketLeft', shiftKey: true })
  expect(calls).toEqual(['down'])
})
