import { afterEach, describe, expect, test, vi } from 'vitest'
import {
  Virtualizer,
  _resetIOSDetectionForTests,
  elementScroll,
  observeElementRect,
  windowScroll,
} from '../src/index'
import { withFakeIOSUserAgent } from './helpers'

// Several virtualizers in one scroll element (#1479), each list placed by
// `scrollMargin`. A correction is an absolute write from the virtualizer's
// own offset, which only a scroll event updates, so a second list's write
// undoes the first list's. `scrollAdjustmentMode: 'relative'` makes the
// default `scrollToFn` add corrections to where the element is.

const SAFARI =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15'

afterEach(() => {
  delete (navigator as any).userAgent
  _resetIOSDetectionForTests()
  vi.useRealTimers()
})

function makeSharedElement(scrollTop: number, initialScrollHeight = 10000) {
  const el = document.createElement('div')
  let top = scrollTop
  let scrollHeight = initialScrollHeight
  const clamp = (v: number) => Math.max(0, Math.min(v, scrollHeight - 400))
  const writes: Array<number> = []
  const methods: Array<'scrollTo' | 'scrollBy'> = []
  Object.defineProperty(el, 'scrollTop', {
    get: () => top,
    set: (v: number) => {
      top = clamp(v)
    },
    configurable: true,
  })
  Object.defineProperty(el, 'scrollLeft', { value: 0, configurable: true })
  Object.defineProperty(el, 'scrollHeight', {
    get: () => scrollHeight,
    configurable: true,
  })
  Object.defineProperty(el, 'clientHeight', { value: 400, configurable: true })
  el.scrollTo = ((options: ScrollToOptions) => {
    top = clamp(options.top ?? top)
    writes.push(top)
    methods.push('scrollTo')
  }) as typeof el.scrollTo
  el.scrollBy = ((options: ScrollToOptions) => {
    top = clamp(top + (options.top ?? 0))
    writes.push(top)
    methods.push('scrollBy')
  }) as typeof el.scrollBy
  document.body.appendChild(el)

  const listeners: Array<(offset: number, isScrolling: boolean) => void> = []
  return {
    el,
    writes,
    methods,
    clearWrites: () => {
      writes.length = 0
      methods.length = 0
    },
    setScrollHeight: (height: number) => {
      scrollHeight = height
    },
    // What the browser does after a frame with scroll writes: one scroll
    // event at the element's final position, seen by every listener.
    flushScrollEvent: () => listeners.forEach((cb) => cb(top, false)),
    // A scroll event during a gesture.
    scroll: (isScrolling: boolean) =>
      listeners.forEach((cb) => cb(top, isScrolling)),
    makeList: (
      scrollMargin: number,
      relative: boolean,
      extra: Partial<ConstructorParameters<typeof Virtualizer>[0]> = {},
    ) => {
      const v = new Virtualizer({
        count: 30,
        estimateSize: () => 40,
        scrollMargin,
        scrollAdjustmentMode: relative ? 'relative' : 'absolute',
        getScrollElement: () => el,
        observeElementRect,
        observeElementOffset: (_instance, cb) => {
          listeners.push(cb)
          cb(top, false)
          return () => {}
        },
        scrollToFn: elementScroll,
        ...extra,
      } as ConstructorParameters<typeof Virtualizer>[0])
      v._willUpdate()
      v.getVirtualItems()
      return v
    },
  }
}

// List A (30 rows of 40px) and list B under it, the element at 1800: rows
// 5 of A and 2 of B are above the viewport.
function twoLists(relative: boolean, scrollTop = 1800, scrollHeight = 10000) {
  const shared = makeSharedElement(scrollTop, scrollHeight)
  const a = shared.makeList(0, relative)
  const b = shared.makeList(30 * 40, relative)
  shared.clearWrites()
  return { shared, a, b }
}

function underWheel() {
  Object.defineProperty(navigator, 'userAgent', {
    value: SAFARI,
    configurable: true,
  })
  _resetIOSDetectionForTests()
  vi.useFakeTimers()
}

describe('corrections from two virtualizers in one frame', () => {
  test('without the option, the second list undoes the first', () => {
    const { shared, a, b } = twoLists(false)

    a.resizeItem(5, 80)
    b.resizeItem(2, 80)

    expect(shared.writes).toEqual([1840, 1840])
  })

  test('in relative mode, they add up', () => {
    const { shared, a, b } = twoLists(true)

    a.resizeItem(5, 80)
    b.resizeItem(2, 80)

    expect(shared.writes).toEqual([1840, 1880])
    expect(shared.methods).toEqual(['scrollBy', 'scrollBy'])
    shared.flushScrollEvent()
    expect(a.scrollOffset).toBe(1880)
    expect(b.scrollOffset).toBe(1880)
    // The scroll event is not read as a scroll by the user.
    expect(a.isScrolling).toBe(false)
    expect(b.isScrolling).toBe(false)
  })

  test('in relative mode, held corrections add up when WebKit lets the wheel rest', () => {
    underWheel()
    const { shared, a, b } = twoLists(true)

    // Under wheel input a correction is held, not written (#1398).
    shared.el.dispatchEvent(new Event('wheel'))
    a.resizeItem(5, 80)
    b.resizeItem(2, 80)
    expect(shared.writes).toEqual([])

    vi.advanceTimersByTime(200)
    expect(shared.el.scrollTop).toBe(1880)
  })

  test('in relative mode, held corrections add up when an iOS touch settles', () => {
    withFakeIOSUserAgent(() => {
      vi.useFakeTimers()
      const { shared, a, b } = twoLists(true)

      shared.el.dispatchEvent(new Event('touchstart'))
      shared.el.dispatchEvent(new Event('touchend'))
      shared.scroll(true)
      a.resizeItem(5, 80)
      b.resizeItem(2, 80)
      expect(shared.writes).toEqual([])

      vi.advanceTimersByTime(1000)
      expect(shared.el.scrollTop).toBe(1880)
    })
  })

  test('known limit: at the end of the scroller, a clamped correction is retried absolute', () => {
    // The element is at its maximum, 2000. Both corrections clamp there,
    // then the lists' sizers grow and each retries `scrollTo(2040)` from
    // its own offset. 2080 would keep both corrections.
    const { shared, a, b } = twoLists(true, 2000, 2400)

    a.resizeItem(5, 80)
    b.resizeItem(2, 80)
    expect(shared.el.scrollTop).toBe(2000)

    shared.setScrollHeight(2480)
    a._willUpdate()
    b._willUpdate()
    expect(shared.el.scrollTop).toBe(2040)
  })
})

describe('one virtualizer', () => {
  test('relative mode writes the same as absolute', () => {
    for (const relative of [false, true]) {
      const shared = makeSharedElement(1800)
      const v = shared.makeList(0, relative)
      shared.clearWrites()

      v.resizeItem(5, 80)
      v.resizeItem(6, 20)

      expect(shared.writes).toEqual([1840, 1820])
      expect(shared.methods).toEqual(
        relative ? ['scrollBy', 'scrollBy'] : ['scrollTo', 'scrollTo'],
      )
    }
  })

  test('relative mode does not change a command', () => {
    const shared = makeSharedElement(1800)
    const v = shared.makeList(0, true)
    shared.clearWrites()

    v.scrollToOffset(600)

    expect(shared.writes).toEqual([600])
  })
})

describe('the hold flush in relative mode', () => {
  test('a correction made while the flush notifies is not added twice', () => {
    underWheel()
    const shared = makeSharedElement(1800)
    let resizeOnChange = false
    const v = shared.makeList(0, true, {
      onChange: (instance: Virtualizer<HTMLDivElement, Element>) => {
        if (!resizeOnChange) return
        resizeOnChange = false
        instance.resizeItem(6, 80)
      },
    })
    shared.clearWrites()

    shared.el.dispatchEvent(new Event('wheel'))
    v.resizeItem(5, 80)
    resizeOnChange = true
    vi.advanceTimersByTime(200)

    expect(shared.el.scrollTop).toBe(1880)
  })

  test('a command in flight is written as its target, not added', () => {
    withFakeIOSUserAgent(() => {
      vi.useFakeTimers()
      const shared = makeSharedElement(1800)
      const v = shared.makeList(0, true)
      shared.el.dispatchEvent(new Event('touchstart'))
      shared.el.dispatchEvent(new Event('touchend'))
      shared.scroll(true)
      // Held during the touch: the command is written in element
      // coordinates, 600 - 40, and closes the touch tail.
      v.resizeItem(5, 80)
      v.scrollToOffset(600)
      // Another list's correction moves the element before the command's
      // scroll event is reported.
      shared.el.scrollTop = 700
      shared.clearWrites()

      v._willUpdate()

      expect(shared.writes).toEqual([600])
      expect(shared.methods).toEqual(['scrollTo'])
    })
  })

  test('a held shrink goes on top of where another list moved the element', () => {
    underWheel()
    const shared = makeSharedElement(20)
    const v = shared.makeList(0, true)
    shared.clearWrites()

    shared.el.dispatchEvent(new Event('wheel'))
    v.resizeItem(0, 0)
    // Another list's correction, its scroll event not reported yet.
    shared.el.scrollTop = 60
    vi.advanceTimersByTime(200)

    expect(shared.el.scrollTop).toBe(20)
  })
})

describe('scroll writes in relative mode', () => {
  function sizeOnly(el: object, extra: Record<string, unknown>) {
    const v = new Virtualizer({
      count: 30,
      estimateSize: () => 40,
      scrollAdjustmentMode: 'relative',
      getScrollElement: () => el as any,
      observeElementRect: (_instance, cb) => {
        cb({ width: 400, height: 400 })
        return () => {}
      },
      observeElementOffset: (_instance, cb) => {
        cb(1800, false)
        return () => {}
      },
      scrollToFn: elementScroll,
      ...extra,
    })
    v._willUpdate()
    v.getVirtualItems()
    return v
  }

  test('horizontal RTL flips the sign', () => {
    for (const isRtl of [false, true]) {
      const el = { scrollTo: vi.fn(), scrollBy: vi.fn() }
      const v = sizeOnly(el, { horizontal: true, isRtl })
      el.scrollTo.mockClear()

      v.resizeItem(5, 80)

      expect(el.scrollTo).not.toHaveBeenCalled()
      expect(el.scrollBy).toHaveBeenCalledWith(
        expect.objectContaining({ left: isRtl ? -40 : 40 }),
      )
    }
  })

  test('windowScroll writes with scrollBy', () => {
    const win = { scrollTo: vi.fn(), scrollBy: vi.fn() }
    const a = sizeOnly(win, { scrollToFn: windowScroll })
    const b = sizeOnly(win, { scrollToFn: windowScroll, scrollMargin: 1200 })
    win.scrollTo.mockClear()

    a.resizeItem(5, 80)
    b.resizeItem(0, 80)

    expect(win.scrollTo).not.toHaveBeenCalled()
    expect(win.scrollBy.mock.calls).toEqual([
      [expect.objectContaining({ top: 40 })],
      [expect.objectContaining({ top: 40 })],
    ])
  })
})

describe('a custom scrollToFn', () => {
  test('gets held corrections as adjustments only in relative mode', () => {
    for (const relative of [false, true]) {
      underWheel()
      const shared = makeSharedElement(1800)
      const calls: Array<[number, number | undefined]> = []
      const v = shared.makeList(0, relative, {
        scrollToFn: (offset, { adjustments }) => {
          calls.push([offset, adjustments])
          shared.el.scrollTop = offset + (adjustments ?? 0)
        },
      })
      calls.length = 0

      v.resizeItem(5, 80)
      shared.el.dispatchEvent(new Event('wheel'))
      v.resizeItem(6, 80)
      vi.advanceTimersByTime(200)

      expect(calls).toEqual([
        [1800, 40],
        relative ? [1840, 40] : [1880, undefined],
      ])
      vi.useRealTimers()
    }
  })
})
