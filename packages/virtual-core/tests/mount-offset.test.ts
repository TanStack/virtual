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
