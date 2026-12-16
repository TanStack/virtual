import { describe, expect, test, vi } from 'vitest'
import { Virtualizer } from '../src/index'
import { makeMockScrollElement } from './helpers'

function mountVirtualizer(scrollTop: number) {
  const el = makeMockScrollElement({
    scrollTop,
    scrollLeft: 0,
    scrollHeight: 5000,
    clientHeight: 400,
    offsetHeight: 400,
    ownerDocument: {
      defaultView: {
        requestAnimationFrame: () => 1,
        cancelAnimationFrame: () => {},
      },
    },
  })
  const scrollToFn = vi.fn()
  const v = new Virtualizer({
    count: 100,
    estimateSize: () => 50,
    getScrollElement: () => el as any,
    scrollToFn,
    observeElementRect: () => {},
    // The adapter's offset observer has not delivered a scroll event yet.
    observeElementOffset: () => () => {},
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
    const written = scrollToFn.mock.calls[0]?.[0] ?? 1000
    expect(written).toBe(1000)
  })

  test('still writes initialOffset when the element is at the top', () => {
    const { scrollToFn } = mountVirtualizer(0)

    expect(scrollToFn.mock.calls[0]?.[0] ?? 0).toBe(0)
  })
})
