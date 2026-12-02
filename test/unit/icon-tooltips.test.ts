import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

import FilterBar from '@/components/FilterBar.vue'
import DiffGap, { STEP } from '@/components/pull/DiffGap.vue'
import { i18n } from '@/locale'
import { filters, resetFilters } from '@/stores/view'

// Nuxt UI's components need its Vite plugin. Plain stand-ins do here: a button is a button with its label, and a
// tooltip a span that says its text.
const { stand } = vi.hoisted(() => ({
  stand:
    (tag: string, slotNames: string[] = ['default']) =>
    async () => {
      const vue = await import('vue')
      return {
        default: vue.defineComponent({
          props: { label: { type: String, default: undefined }, text: { type: String, default: undefined } },
          setup:
            (props, { slots }) =>
            () =>
              vue.h(
                tag,
                props.text === undefined ? {} : { 'data-tip': props.text },
                props.label ?? slotNames.flatMap((name) => slots[name]?.() ?? []),
              ),
        }),
      }
    },
}))
vi.mock('@nuxt/ui/components/Avatar.vue', stand('span'))
vi.mock('@nuxt/ui/components/Button.vue', stand('button'))
vi.mock('@nuxt/ui/components/DropdownMenu.vue', stand('span'))
vi.mock('@nuxt/ui/components/FieldGroup.vue', stand('span'))
vi.mock('@nuxt/ui/components/Icon.vue', stand('span'))
vi.mock('@nuxt/ui/components/Input.vue', stand('span', ['default', 'trailing']))
vi.mock('@nuxt/ui/components/Kbd.vue', stand('kbd'))
vi.mock('@nuxt/ui/components/Popover.vue', stand('span'))
vi.mock('@nuxt/ui/components/Tooltip.vue', stand('span'))

/** Each tooltip's text, and the accessible name of the button it wraps. */
const tips = (wrapper: ReturnType<typeof mount>) =>
  wrapper.findAll('[data-tip]').map((tip) => [tip.attributes('data-tip'), tip.find('button').attributes('aria-label')])

const gap = (first: boolean, last: boolean) =>
  mount(DiffGap, {
    props: { gap: { from: 10, to: 10 + STEP * 3, first, last }, sticky: false },
    global: { plugins: [i18n] },
  })

const bar = () => mount(FilterBar, { global: { plugins: [i18n] } })

describe("a diff's hidden lines", () => {
  it('name their arrows, and draw their tooltips once pointed at', async () => {
    const wrapper = gap(false, false)
    expect(wrapper.findAll('[data-tip]')).toHaveLength(0)
    expect(wrapper.findAll('button[aria-label]').map((button) => button.attributes('aria-label'))).toEqual([
      `Show ${STEP} lines below`,
      `Show ${STEP} lines above`,
    ])

    await wrapper.trigger('pointerenter', { pointerType: 'mouse' })
    expect(tips(wrapper)).toEqual([
      [`Show ${STEP} lines below`, `Show ${STEP} lines below`],
      [`Show ${STEP} lines above`, `Show ${STEP} lines above`],
    ])
  })

  it('leave a touch alone', async () => {
    const wrapper = gap(false, false)
    await wrapper.trigger('pointerenter', { pointerType: 'touch' })
    expect(wrapper.findAll('[data-tip]')).toHaveLength(0)
  })

  it('tip only the arrows a gap has, and still expand', async () => {
    const wrapper = gap(true, false)
    await wrapper.trigger('pointerenter', { pointerType: 'mouse' })
    expect(tips(wrapper)).toEqual([[`Show ${STEP} lines above`, `Show ${STEP} lines above`]])
    await wrapper.find('[data-tip] button').trigger('click')
    expect(wrapper.emitted('expand')).toEqual([['down']])
  })
})

describe('the search', () => {
  afterEach(() => resetFilters())

  it('tips its help', () => {
    expect(tips(bar())).toEqual([['How to filter by typing', 'How to filter by typing']])
  })

  it('tips the button that clears it, and names it for what it clears', async () => {
    filters.q = 'author:octocat'
    const wrapper = bar()
    expect(tips(wrapper)).toEqual([
      ['How to filter by typing', 'How to filter by typing'],
      ['Clear search', 'Clear search'],
    ])
    await wrapper.find('[data-tip="Clear search"] button').trigger('click')
    expect(filters.q).toBe('')
  })
})
