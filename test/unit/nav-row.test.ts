import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

import NavRow from '@/components/NavRow.vue'

vi.mock('@nuxt/ui/components/Icon.vue', async () => {
  const vue = await import('vue')
  return { default: vue.defineComponent({ setup: () => () => vue.h('span') }) }
})

describe('a row of the side bar', () => {
  it('is a link to its page: a plain click opens it in place, ⌘ or Ctrl in a new tab', async () => {
    const row = mount(NavRow, { props: { label: 'Open pull requests', href: '/?kind=pr', count: 3 } })
    const link = row.get('a')
    expect(link.attributes('href')).toBe('/?kind=pr')

    for (const held of [{ metaKey: true }, { ctrlKey: true }]) {
      const click = new MouseEvent('click', { bubbles: true, cancelable: true, ...held })
      link.element.dispatchEvent(click)
      expect(click.defaultPrevented).toBe(false)
    }
    expect(row.emitted('pick')).toBeUndefined()

    const click = new MouseEvent('click', { bubbles: true, cancelable: true })
    link.element.dispatchEvent(click)
    expect(click.defaultPrevented).toBe(true)
    expect(row.emitted('pick')).toHaveLength(1)
  })
})
