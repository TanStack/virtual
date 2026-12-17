import { describe, expect, test, vi } from 'vitest'
import {
  Virtualizer,
  observeElementOffset,
  observeElementRect,
} from '../src/index'

// Mounting into a scroll element that is already scrolled (#1479): several
// virtualizers can share one scroll element, and a mount write of the default
// `initialOffset` sends the element back to the top.

function makeScrollElement(scrollTop: number) {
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
  Object.defineProperty(el, 'scrollHeight', { value: 5000, configurable: true })
  Object.defineProperty(el, 'clientHeight', { value: 400, configurable: true })
  document.body.appendChild(el)
  return el
}

function makeVirtualizer(
  getScrollElement: () => HTMLElement | null,
  initialOffset?: number | (() => number),
) {
  const scrollToFn = vi.fn()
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
