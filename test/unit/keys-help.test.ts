import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import KeysHelp from '@/components/KeysHelp.vue'
import { i18n } from '@/locale'
import { go, showCompare, showPull } from '@/stores/view'

// jsdom has no media queries.
vi.hoisted(() => {
  globalThis.matchMedia = () => ({ matches: true, addEventListener: () => {} }) as unknown as MediaQueryList
})

// The sheet's body, drawn in place.
vi.mock('@nuxt/ui/components/Modal.vue', async () => {
  const vue = await import('vue')
  return {
    default: vue.defineComponent({
      setup:
        (_, { slots }) =>
        () =>
          slots.body?.(),
    }),
  }
})
vi.mock('@nuxt/ui/components/Kbd.vue', async () => {
  const vue = await import('vue')
  return {
    default: vue.defineComponent({ props: { value: String }, setup: (props) => () => vue.h('kbd', props.value) }),
  }
})

// What the sheet says of showing the parts beside the diff, and its keys: the pull request's row with the digits.
function partsRow() {
  const wrapper = mount(KeysHelp, { global: { plugins: [i18n] } })
  const section = wrapper
    .findAll('section')
    .find((each) => each.get('h3').text() === i18n.global.t('keys.groups.pull'))!
  const row = section.findAll('li').find((li) => li.find('kbd').text() === '1')!
  const found = { text: row.find('span').text(), keys: row.findAll('kbd').map((kbd) => kbd.text()) }
  wrapper.unmount()
  return found
}

afterEach(() => go('items'))

describe('the shortcuts sheet', () => {
  it('names the open page’s parts, with a key each', () => {
    showPull({ repo: 'acme/web', number: 1 }, 'files')
    expect(partsRow()).toEqual({ text: i18n.global.t('keys.does.parts'), keys: ['1', '5'] })
    // Two branches compared have no conversation.
    showCompare({ repo: 'acme/web', base: 'main', head: 'feat' })
    expect(partsRow()).toEqual({ text: 'Files, commits, checks, areas; again to fold', keys: ['1', '4'] })
    // A pull request in a stack has its stack too, last, as its address says before its page is read.
    showPull({ repo: 'acme/web', number: 2 }, 'stack')
    expect(partsRow()).toEqual({
      text: 'Files, conversation, commits, checks, areas, stack; again to fold',
      keys: ['1', '6'],
    })
    // Back on the list, a pull request's parts are what any has.
    go('items')
    expect(partsRow()).toEqual({ text: i18n.global.t('keys.does.parts'), keys: ['1', '5'] })
  })
})
