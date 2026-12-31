import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createRoot, createSignal } from 'solid-js'

import { _resetIOSDetectionForTests, createVirtualizer } from '../src/index'

// WebKit is where core holds a scroll correction while the wheel runs.
beforeEach(() => {
  vi.useFakeTimers()
  Object.defineProperty(navigator, 'userAgent', {
    value:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15',
    configurable: true,
  })
  _resetIOSDetectionForTests()
})

afterEach(() => {
  vi.useRealTimers()
  delete (navigator as any).userAgent
  _resetIOSDetectionForTests()
})

test.each([
  ['read on attach', 100, {}],
  [
    'rendered before attach',
    100,
    { initialOffset: 1000, initialRect: { width: 400, height: 200 } },
  ],
  ['added by an option change', 0, {}],
])(
  'WebKit: rows return to their layout position once a held correction is written (%s)',
  (_, initialCount, initial) => {
    const el = document.createElement('div')
    Object.defineProperties(el, {
      scrollHeight: { value: 5000 },
      clientHeight: { value: 200 },
      scrollTop: { value: 1000, writable: true },
    })

    const [count, setCount] = createSignal(initialCount)
    const { virtualizer, dispose } = createRoot((dispose) => ({
      dispose,
      virtualizer: createVirtualizer<HTMLDivElement, HTMLDivElement>({
        get count() {
          return count()
        },
        overscan: 5,
        estimateSize: () => 50,
        getScrollElement: () => el,
        observeElementRect: (_instance, cb) => {
          cb({ width: 400, height: 200 })
          return () => {}
        },
        scrollToFn: (offset, { adjustments = 0 }) => {
          el.scrollTop = offset + adjustments
        },
        ...initial,
      }),
    }))
    setCount(100)
    const starts = () =>
      virtualizer
        .getVirtualItems()
        .slice(0, 5)
        .map((item) => [item.index, item.start])

    // Row 18 grows above the viewport with rows 15 to 17 rendered before it.
    el.dispatchEvent(new Event('wheel'))
    virtualizer.resizeItem(18, 90)
    expect(el.scrollTop).toBe(1000)
    expect(starts()[0]).toEqual([15, 710])

    // The wheel rests: the correction is written and nothing is shifted.
    vi.advanceTimersByTime(1000)
    expect(el.scrollTop).toBe(1040)
    expect(starts()).toEqual([
      [15, 750],
      [16, 800],
      [17, 850],
      [18, 900],
      [19, 990],
    ])
    dispose()
  },
)
