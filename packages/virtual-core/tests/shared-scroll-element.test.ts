import { describe, expect, test } from 'vitest'
import { Virtualizer, observeElementRect } from '../src/index'

// Several virtualizers in one scroll element (#1479), each list placed by
// `scrollMargin`. A correction from one must not undo another's.

function makeSharedElement(scrollTop: number) {
  const el = document.createElement('div')
  let top = scrollTop
  Object.defineProperty(el, 'scrollTop', {
    get: () => top,
    set: (v: number) => {
      top = Math.max(0, Math.min(v, 10000 - 400))
    },
    configurable: true,
  })
  Object.defineProperty(el, 'scrollLeft', { value: 0, configurable: true })
  Object.defineProperty(el, 'scrollHeight', {
    value: 10000,
    configurable: true,
  })
  Object.defineProperty(el, 'clientHeight', { value: 400, configurable: true })
  document.body.appendChild(el)

  const listeners: Array<(offset: number, isScrolling: boolean) => void> = []
  const writes: Array<number> = []
  return {
    el,
    writes,
    // What the browser does after a frame with scrollTop writes: one scroll
    // event at the element's final position, seen by every listener.
    flushScrollEvent: () => listeners.forEach((cb) => cb(top, false)),
    makeList: (scrollMargin: number) => {
      const v = new Virtualizer({
        count: 30,
        estimateSize: () => 40,
        scrollMargin,
        getScrollElement: () => el,
        observeElementRect,
        observeElementOffset: (_instance, cb) => {
          listeners.push(cb)
          cb(top, false)
          return () => {}
        },
        scrollToFn: (offset, { adjustments = 0 }) => {
          el.scrollTop = offset + adjustments
          writes.push(el.scrollTop)
        },
      })
      v._willUpdate()
      v.getVirtualItems()
      return v
    },
  }
}

describe('virtualizers sharing one scroll element', () => {
  test('corrections in the same frame add up', () => {
    const shared = makeSharedElement(1800)
    const a = shared.makeList(0)
    const b = shared.makeList(30 * 40)
    shared.writes.length = 0

    // Both lists measure a row above the viewport 40px taller.
    a.resizeItem(5, 80)
    b.resizeItem(2, 80)

    expect(shared.el.scrollTop).toBe(1880)
    shared.flushScrollEvent()
    expect(shared.el.scrollTop).toBe(1880)
  })

  test('a correction after the browser moved the element keeps that move', () => {
    const shared = makeSharedElement(1800)
    const b = shared.makeList(30 * 40)
    shared.writes.length = 0

    // Browser scroll anchoring (or user code) moves the element, and the
    // scroll event for it has not arrived yet.
    shared.el.scrollTop = 1900
    b.resizeItem(2, 80)

    expect(shared.el.scrollTop).toBe(1940)
  })

  test('the writer of the last correction reads its own write back', () => {
    const shared = makeSharedElement(1800)
    const a = shared.makeList(0)
    const b = shared.makeList(30 * 40)
    shared.writes.length = 0

    a.resizeItem(5, 80)
    b.resizeItem(2, 80)
    shared.flushScrollEvent()

    expect(a.scrollOffset).toBe(1880)
    expect(b.scrollOffset).toBe(1880)
    // No write after the scroll event: nothing reconciles back.
    expect(shared.writes).toEqual([1840, 1880])
  })
})
