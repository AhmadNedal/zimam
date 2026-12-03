import { describe, expect, it, vi } from 'vitest'

import { keepSideways, sidewaysDelta } from '@/components/sideways'

// jsdom lays nothing out: a box's widths and scroll are what each test says.
function box(clientWidth: number, scrollWidth: number, scrollLeft: number, style = 'overflow-x: auto') {
  const element = document.createElement('div')
  element.setAttribute('style', style)
  Object.defineProperties(element, {
    clientWidth: { value: clientWidth },
    scrollWidth: { value: scrollWidth },
    scrollLeft: { value: scrollLeft },
  })
  return element
}

// Code in its own box, with `inner` in it, if any, each taking the wheel as on the page: whether a wheel over the
// innermost is kept from the browser.
function kept(code: HTMLElement, init: WheelEventInit, inner?: HTMLElement) {
  if (inner) code.append(inner)
  const line = document.createElement('span')
  ;(inner ?? code).append(line)
  for (const part of [code, inner]) part?.addEventListener('wheel', keepSideways)
  const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init })
  const prevent = vi.spyOn(event, 'preventDefault')
  line.dispatchEvent(event)
  return prevent.mock.calls.length > 0
}
const back = { deltaX: -30 }
const forward = { deltaX: 30 }

describe('a sideways swipe over code', () => {
  it('is a horizontal move, or a vertical one with Shift, which the browser scrolls sideways', () => {
    expect(sidewaysDelta(new WheelEvent('wheel', { deltaX: -30, deltaY: 4 }))).toBe(-30)
    expect(sidewaysDelta(new WheelEvent('wheel', { deltaX: 2, deltaY: 40 }))).toBe(0)
    expect(sidewaysDelta(new WheelEvent('wheel', { deltaY: 40, shiftKey: true }))).toBe(40)
  })

  it('is the browser’s, for Back and Forward, over code that fits', () => {
    expect(kept(box(800, 800, 0), back)).toBe(false)
    expect(kept(box(800, 800, 0), forward)).toBe(false)
  })

  it('is left alone while it moves up and down, or once the browser no longer lets it be stopped', () => {
    expect(kept(box(800, 1200, 0), { deltaX: -2, deltaY: 30 })).toBe(false)
    expect(kept(box(800, 1200, 0), { ...back, cancelable: false })).toBe(false)
  })

  it('scrolls wide code, and stops at its end', () => {
    expect(kept(box(800, 1200, 200), back)).toBe(false)
    expect(kept(box(800, 1200, 200), forward)).toBe(false)
    expect(kept(box(800, 1200, 0), back)).toBe(true)
    expect(kept(box(800, 1200, 0), forward)).toBe(false)
    expect(kept(box(800, 1200, 400), forward)).toBe(true)
    // A zoomed page can leave the scroll a fraction short of the end.
    expect(kept(box(800, 1200, 399.5), forward)).toBe(true)
  })

  it('stops at the end of right-to-left code, which starts at 0 and goes negative', () => {
    const rtl = 'overflow-x: auto; direction: rtl'
    expect(kept(box(800, 1200, 0, rtl), forward)).toBe(true)
    expect(kept(box(800, 1200, 0, rtl), back)).toBe(false)
    expect(kept(box(800, 1200, -400, rtl), back)).toBe(true)
  })

  it('scrolls whichever box under it can still go its way, as a comment’s code block in the diff', () => {
    expect(kept(box(800, 1200, 0), back, box(600, 900, 100))).toBe(false)
    expect(kept(box(800, 1200, 200), back, box(600, 900, 0))).toBe(false)
    expect(kept(box(800, 1200, 0), back, box(600, 900, 0))).toBe(true)
    expect(kept(box(800, 800, 0), back, box(600, 900, 0))).toBe(true)
  })

  it('counts only boxes that scroll: what spills out of one that doesn’t is no wide code', () => {
    expect(kept(box(800, 800, 0), back, box(600, 900, 0, 'overflow-x: visible'))).toBe(false)
  })
})
