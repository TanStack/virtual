import { describe, expect, test, vi } from 'vitest'
import { Virtualizer, observeElementOffset, observeElementRect } from '../src/index'

function makeScrollElement(scrollTop: number) {
  const el = document.createElement('div')
  Object.defineProperty(el, 'scrollTop', { value: scrollTop, writable: true, configurable: true })
  Object.defineProperty(el, 'scrollLeft', { value: 0, writable: true, configurable: true })
  Object.defineProperty(el, 'scrollHeight', { value: 5000, configurable: true })
  Object.defineProperty(el, 'clientHeight', { value: 400, configurable: true })
  document.body.appendChild(el)
  return el
}

function mountVirtualizer(scrollTop: number, initialOffset?: number) {
  const el = makeScrollElement(scrollTop)
  const scrollToFn = vi.fn()
  const v = new Virtualizer({
    count: 100,
    estimateSize: () => 50,
    getScrollElement: () => el,
    scrollToFn,
    observeElementRect,
    observeElementOffset,
    ...(initialOffset === undefined ? {} : { initialOffset }),
  })
  v._willUpdate()
  return { v, el, scrollToFn }
}

describe('mounting into an already scrolled element', () => {
  test('keeps the scroll position the element already has', () => {
    const { scrollToFn } = mountVirtualizer(1000)
    // Nothing may write the default `initialOffset` over the position the
    // element is already at: several virtualizers can share one scroll
    // element, and a write of 0 sends all of them back to the top (#1479).
    expect(scrollToFn).toHaveBeenCalledTimes(1)
    expect(scrollToFn.mock.calls[0][0]).toBe(1000)
  })

  test('still honours an explicit initialOffset on an element at the top', () => {
    const { scrollToFn } = mountVirtualizer(0, 1000)
    expect(scrollToFn).toHaveBeenCalledTimes(1)
    expect(scrollToFn.mock.calls[0][0]).toBe(1000)
  })

  test('writes nothing that moves an element that is already at the top', () => {
    const { scrollToFn } = mountVirtualizer(0)
    expect(scrollToFn.mock.calls[0][0]).toBe(0)
  })
})

describe('a cached offset that belongs to the attached element', () => {
  test('evaluates a function initialOffset once, even after a read before attachment', () => {
    const el = makeScrollElement(0)
    const scrollToFn = vi.fn()
    let calls = 0
    const v = new Virtualizer({
      count: 100,
      estimateSize: () => 50,
      getScrollElement: () => el,
      scrollToFn,
      observeElementRect,
      observeElementOffset,
      initialOffset: () => {
        calls++
        return calls === 1 ? 1000 : 0
      },
    })
    // A pre-mount render reads the offset before the element is attached.
    v.getVirtualItems()
    v._willUpdate()

    expect(calls).toBe(1)
    expect(scrollToFn.mock.calls[0][0]).toBe(1000)
  })

  test('keeps the cached position across a detach and reattach of the same element', () => {
    const el = makeScrollElement(1000)
    let attached: HTMLElement | null = el
    const scrollToFn = vi.fn()
    const v = new Virtualizer({
      count: 100,
      estimateSize: () => 50,
      getScrollElement: () => attached,
      scrollToFn,
      observeElementRect,
      observeElementOffset,
    })
    v._willUpdate()
    attached = null
    v._willUpdate()
    attached = el
    v._willUpdate()

    // The cache belongs to this element, so the reattach does not fall back to
    // `initialOffset` (0 here) and does not move the element.
    expect(scrollToFn.mock.calls[1][0]).toBe(1000)
  })

  test('adopts the position of a replacement element', () => {
    const first = makeScrollElement(1000)
    const second = makeScrollElement(0)
    let current: HTMLElement = first
    const scrollToFn = vi.fn()
    const v = new Virtualizer({
      count: 100,
      estimateSize: () => 50,
      getScrollElement: () => current,
      scrollToFn,
      observeElementRect,
      observeElementOffset,
    })
    v._willUpdate()
    current = second
    v._willUpdate()

    expect(scrollToFn.mock.calls[0][0]).toBe(1000)
    expect(scrollToFn.mock.calls[1][0]).toBe(0)
  })
})
