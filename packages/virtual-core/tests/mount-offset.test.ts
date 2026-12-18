import { describe, expect, test, vi } from 'vitest'
import {
  Virtualizer,
  observeElementOffset,
  observeElementRect,
} from '../src/index'

// Mounting into a scroll element that is already scrolled (#1479): several
// virtualizers can share one scroll element, and a mount write of the default
// `initialOffset` sends the element back to the top.

function makeScrollElement(scrollTop: number, scrollHeight = 5000) {
  const el = document.createElement('div')
  Object.defineProperty(el, 'scrollTop', {
    value: scrollTop,
    writable: true,
    configurable: true,
  })
  Object.defineProperty(el, 'scrollLeft', {
    value: 0,
    writable: true,
    configurable: true,
  })
  Object.defineProperty(el, 'scrollHeight', {
    value: scrollHeight,
    configurable: true,
  })
  Object.defineProperty(el, 'clientHeight', { value: 400, configurable: true })
  document.body.appendChild(el)
  return el
}

function makeVirtualizer(
  getScrollElement: () => HTMLElement | null,
  initialOffset?: number | (() => number),
) {
  // Lands the write on the element, clamped to its range, like a browser.
  const scrollToFn = vi.fn(
    (offset: number, { adjustments = 0 }: { adjustments?: number }) => {
      const el = getScrollElement()
      if (el === null) return
      const max = el.scrollHeight - el.clientHeight
      el.scrollTop = Math.min(Math.max(offset + adjustments, 0), max)
    },
  )
  const v = new Virtualizer({
    count: 100,
    estimateSize: () => 50,
    getScrollElement,
    scrollToFn,
    observeElementRect,
    observeElementOffset,
    initialOffset,
  })
  const writes = () => scrollToFn.mock.calls.map((call) => call[0])
  return { v, writes }
}

describe('mounting into an already scrolled element', () => {
  test('keeps the position when a render reads the offset before mount', () => {
    const el = makeScrollElement(1000)
    const { v, writes } = makeVirtualizer(() => el)
    // React and the other adapters render before the element attaches.
    v.getVirtualItems()
    v._didMount()
    v._willUpdate()

    expect(writes()).toEqual([1000])
    expect(v.getVirtualItems()[0]!.index).toBeGreaterThan(10)
  })

  test('keeps the position without a read before mount', () => {
    const el = makeScrollElement(1000)
    const { v, writes } = makeVirtualizer(() => el)
    v._willUpdate()

    expect(writes()).toEqual([1000])
  })

  test('writes 0 for an element at the top', () => {
    const el = makeScrollElement(0)
    const { v, writes } = makeVirtualizer(() => el)
    v.getVirtualItems()
    v._willUpdate()

    expect(writes()).toEqual([0])
  })
})

describe('an explicit initialOffset', () => {
  test('is written to an element at the top', () => {
    const el = makeScrollElement(0)
    const { v, writes } = makeVirtualizer(() => el, 1000)
    v.getVirtualItems()
    v._willUpdate()

    expect(writes()).toEqual([1000])
  })

  test('wins over the position of a scrolled element', () => {
    const el = makeScrollElement(1000)
    const { v, writes } = makeVirtualizer(() => el, 300)
    v.getVirtualItems()
    v._willUpdate()

    expect(writes()).toEqual([300])
  })

  test('is evaluated once when it is a function', () => {
    const el = makeScrollElement(0)
    let calls = 0
    const { v, writes } = makeVirtualizer(
      () => el,
      () => (++calls === 1 ? 1000 : 0),
    )
    v.getVirtualItems()
    v._willUpdate()

    expect(calls).toBe(1)
    expect(writes()).toEqual([1000])
  })
})

describe('attaching another scroll element', () => {
  test('adopts the position of the same element after a detach', () => {
    const el = makeScrollElement(1000)
    let attached: HTMLElement | null = el
    const { v, writes } = makeVirtualizer(() => attached)
    v._willUpdate()
    attached = null
    v._willUpdate()
    el.scrollTop = 600
    attached = el
    v._willUpdate()

    expect(writes()).toEqual([1000, 600])
  })

  test('adopts the position of a replacement element', () => {
    const first = makeScrollElement(1000)
    const second = makeScrollElement(0)
    let current = first
    const { v, writes } = makeVirtualizer(() => current)
    v._willUpdate()
    current = second
    v._willUpdate()

    expect(writes()).toEqual([1000, 0])
  })
})

describe('reattaching the same element with an explicit initialOffset', () => {
  // React StrictMode detaches and reattaches right after the mount. A router
  // can scroll the element in between (Next.js resets the window to the top
  // on navigation, #646).
  test('adopts a position something else scrolled it to', () => {
    const el = makeScrollElement(1000)
    let attached: HTMLElement | null = el
    const { v, writes } = makeVirtualizer(() => attached, 1000)
    v.getVirtualItems()
    v._willUpdate()
    attached = null
    v._willUpdate()
    el.scrollTop = 0
    attached = el
    v._willUpdate()

    expect(writes()).toEqual([1000, 0])
    expect(v.getVirtualItems()[0]!.index).toBe(0)
  })

  test('writes the offset again when the element could not take it', () => {
    // 400px of content in a 400px element: the first write clamps to 0.
    const el = makeScrollElement(0, 400)
    let attached: HTMLElement | null = el
    const { v, writes } = makeVirtualizer(() => attached, 1000)
    v.getVirtualItems()
    v._willUpdate()
    attached = null
    v._willUpdate()
    attached = el
    v._willUpdate()

    expect(writes()).toEqual([1000, 1000])
  })

  test('writes the offset again when the content grew while detached', () => {
    const el = makeScrollElement(0, 400)
    let attached: HTMLElement | null = el
    const { v, writes } = makeVirtualizer(() => attached, 1000)
    v.getVirtualItems()
    v._willUpdate()
    attached = null
    v._willUpdate()
    Object.defineProperty(el, 'scrollHeight', {
      value: 5000,
      configurable: true,
    })
    attached = el
    v._willUpdate()

    expect(writes()).toEqual([1000, 1000])
  })

  test('adopts a reset after the user scrolled on from the mount', () => {
    const el = makeScrollElement(0)
    let attached: HTMLElement | null = el
    const { v, writes } = makeVirtualizer(() => attached, 0)
    v.getVirtualItems()
    v._willUpdate()
    el.scrollTop = 1000
    el.dispatchEvent(new Event('scroll'))
    expect(v.scrollOffset).toBe(1000)
    attached = null
    v._willUpdate()
    el.scrollTop = 0
    attached = el
    v._willUpdate()

    expect(writes()).toEqual([0, 0])
  })

  test('keeps a correction the element clamped before its scroll event', () => {
    // 1400px of content in a 400px element: the max is 1000.
    const el = makeScrollElement(1000, 1400)
    let attached: HTMLElement | null = el
    const { v, writes } = makeVirtualizer(() => attached, 1000)
    v.getVirtualItems()
    v._willUpdate()
    el.scrollTop = 900
    el.dispatchEvent(new Event('scroll'))
    // A row above the viewport grows by 200: the correction targets 1100,
    // and the element clamps the write at its max, 1000, with no event yet.
    v.resizeItem(0, 250)
    expect(el.scrollTop).toBe(1000)
    expect(v.scrollOffset).toBe(1100)
    attached = null
    v._willUpdate()
    attached = el
    v._willUpdate()

    expect(writes().at(-1)).toBe(1100)
  })

  test('writes the offset again when the write had not landed yet', () => {
    // An animated scrollToFn, or CSS `scroll-behavior: smooth` on the
    // element: the element is still at 0 when the list detaches.
    const el = makeScrollElement(0)
    let attached: HTMLElement | null = el
    const scrollToFn = vi.fn()
    const v = new Virtualizer({
      count: 100,
      estimateSize: () => 50,
      getScrollElement: () => attached,
      scrollToFn,
      observeElementRect,
      observeElementOffset,
      initialOffset: 500,
    })
    v.getVirtualItems()
    v._willUpdate()
    attached = null
    v._willUpdate()
    attached = el
    v._willUpdate()

    expect(scrollToFn.mock.calls.map((call) => call[0])).toEqual([500, 500])
  })

  test('keeps the offset when the element did not move', () => {
    const el = makeScrollElement(1000)
    let attached: HTMLElement | null = el
    const { v, writes } = makeVirtualizer(() => attached, 1000)
    v.getVirtualItems()
    v._willUpdate()
    attached = null
    v._willUpdate()
    attached = el
    v._willUpdate()

    expect(writes()).toEqual([1000, 1000])
  })
})
