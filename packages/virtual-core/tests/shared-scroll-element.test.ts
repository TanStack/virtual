import { afterEach, describe, expect, test, vi } from 'vitest'
import {
  Virtualizer,
  _resetIOSDetectionForTests,
  elementScroll,
  observeElementRect,
} from '../src/index'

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

function makeSharedElement(scrollTop: number) {
  const el = document.createElement('div')
  let top = scrollTop
  const clamp = (v: number) => Math.max(0, Math.min(v, 10000 - 400))
  const writes: Array<number> = []
  Object.defineProperty(el, 'scrollTop', {
    get: () => top,
    set: (v: number) => {
      top = clamp(v)
    },
    configurable: true,
  })
  Object.defineProperty(el, 'scrollLeft', { value: 0, configurable: true })
  Object.defineProperty(el, 'scrollHeight', {
    value: 10000,
    configurable: true,
  })
  Object.defineProperty(el, 'clientHeight', { value: 400, configurable: true })
  el.scrollTo = ((options: ScrollToOptions) => {
    top = clamp(options.top ?? top)
    writes.push(top)
  }) as typeof el.scrollTo
  el.scrollBy = ((options: ScrollToOptions) => {
    top = clamp(top + (options.top ?? 0))
    writes.push(top)
  }) as typeof el.scrollBy
  document.body.appendChild(el)

  const listeners: Array<(offset: number, isScrolling: boolean) => void> = []
  return {
    el,
    writes,
    // What the browser does after a frame with scroll writes: one scroll
    // event at the element's final position, seen by every listener.
    flushScrollEvent: () => listeners.forEach((cb) => cb(top, false)),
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
function twoLists(relative: boolean) {
  const shared = makeSharedElement(1800)
  const a = shared.makeList(0, relative)
  const b = shared.makeList(30 * 40, relative)
  shared.writes.length = 0
  return { shared, a, b }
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
    shared.flushScrollEvent()
    expect(a.scrollOffset).toBe(1880)
    expect(b.scrollOffset).toBe(1880)
  })

  test('in relative mode, held corrections add up when WebKit lets the wheel rest', () => {
    Object.defineProperty(navigator, 'userAgent', {
      value: SAFARI,
      configurable: true,
    })
    _resetIOSDetectionForTests()
    vi.useFakeTimers()
    const { shared, a, b } = twoLists(true)

    // Under wheel input a correction is held, not written (#1398).
    shared.el.dispatchEvent(new Event('wheel'))
    a.resizeItem(5, 80)
    b.resizeItem(2, 80)
    expect(shared.writes).toEqual([])

    vi.advanceTimersByTime(200)
    expect(shared.el.scrollTop).toBe(1880)
  })
})

describe('one virtualizer', () => {
  test('relative mode writes the same as absolute', () => {
    for (const relative of [false, true]) {
      const shared = makeSharedElement(1800)
      const v = shared.makeList(0, relative)
      shared.writes.length = 0

      v.resizeItem(5, 80)
      v.resizeItem(6, 20)

      expect(shared.writes).toEqual([1840, 1820])
    }
  })

  test('relative mode does not change a command', () => {
    const shared = makeSharedElement(1800)
    const v = shared.makeList(0, true)
    shared.writes.length = 0

    v.scrollToOffset(600)

    expect(shared.writes).toEqual([600])
  })
})

describe('the hold flush in relative mode', () => {
  function underWheel() {
    Object.defineProperty(navigator, 'userAgent', {
      value: SAFARI,
      configurable: true,
    })
    _resetIOSDetectionForTests()
    vi.useFakeTimers()
  }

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
    shared.writes.length = 0

    shared.el.dispatchEvent(new Event('wheel'))
    v.resizeItem(5, 80)
    resizeOnChange = true
    vi.advanceTimersByTime(200)

    expect(shared.el.scrollTop).toBe(1880)
  })

  test('a held shrink goes on top of where another list moved the element', () => {
    underWheel()
    const shared = makeSharedElement(20)
    const v = shared.makeList(0, true)
    shared.writes.length = 0

    shared.el.dispatchEvent(new Event('wheel'))
    v.resizeItem(0, 0)
    // Another list's correction, its scroll event not reported yet.
    shared.el.scrollTop = 60
    vi.advanceTimersByTime(200)

    expect(shared.el.scrollTop).toBe(20)
  })
})
