import { afterEach, describe, expect, test, vi } from 'vitest'
import {
  Virtualizer,
  _resetIOSDetectionForTests,
  observeElementRect,
} from '../src/index'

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

const SAFARI =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15'

afterEach(() => {
  delete (navigator as any).userAgent
  _resetIOSDetectionForTests()
  vi.useRealTimers()
})

describe('drift from the corrections of other virtualizers', () => {
  test('two corrections by one list after another list moved the element', () => {
    const shared = makeSharedElement(1800)
    const a = shared.makeList(0)
    const b = shared.makeList(30 * 40)
    shared.writes.length = 0

    a.resizeItem(5, 80)
    b.resizeItem(2, 80)
    b.resizeItem(3, 80)

    expect(shared.writes).toEqual([1840, 1880, 1920])
  })

  test('a scroll event ends the drift', () => {
    const shared = makeSharedElement(1800)
    const a = shared.makeList(0)
    const b = shared.makeList(30 * 40)
    shared.writes.length = 0

    a.resizeItem(5, 80)
    shared.flushScrollEvent()
    b.resizeItem(2, 80)

    expect(shared.writes).toEqual([1840, 1880])
  })

  test('held corrections add up when WebKit lets the wheel rest', () => {
    Object.defineProperty(navigator, 'userAgent', {
      value: SAFARI,
      configurable: true,
    })
    _resetIOSDetectionForTests()
    vi.useFakeTimers()
    const shared = makeSharedElement(1800)
    const a = shared.makeList(0)
    const b = shared.makeList(30 * 40)
    shared.writes.length = 0

    // Under wheel input a correction is held, not written (#1398).
    shared.el.dispatchEvent(new Event('wheel'))
    a.resizeItem(5, 80)
    b.resizeItem(2, 80)
    expect(shared.writes).toEqual([])

    vi.advanceTimersByTime(200)
    expect(shared.el.scrollTop).toBe(1880)
  })
})

describe('a single virtualizer', () => {
  function makeList(
    el: HTMLElement,
    options: Partial<ConstructorParameters<typeof Virtualizer>[0]>,
  ) {
    const v = new Virtualizer({
      count: 100,
      estimateSize: () => 40,
      getScrollElement: () => el,
      observeElementRect,
      observeElementOffset: (_instance, cb) => {
        cb(el.scrollTop, false)
        return () => {}
      },
      scrollToFn: () => {},
      ...options,
    } as ConstructorParameters<typeof Virtualizer>[0])
    v._willUpdate()
    v.getVirtualItems()
    return v
  }

  test('a scrollToFn that writes later does not count its own write as drift', () => {
    const shared = makeSharedElement(1800)
    const queued: Array<number> = []
    const writes: Array<number> = []
    const v = makeList(shared.el, {
      scrollToFn: (offset, { adjustments = 0 }) => {
        writes.push(offset + adjustments)
        queued.push(offset + adjustments)
      },
    })
    writes.length = 0
    queued.length = 0

    v.resizeItem(5, 80)
    // The write lands, as a rAF-batched scrollToFn would, before any scroll
    // event.
    shared.el.scrollTop = queued.shift()!
    v.resizeItem(6, 80)

    expect(writes).toEqual([1840, 1880])
  })

  test('an observeElementOffset in other coordinates than scrollTop', () => {
    const shared = makeSharedElement(1900)
    let emit: (offset: number, isScrolling: boolean) => void = () => {}
    const writes: Array<number> = []
    const v = makeList(shared.el, {
      // The list starts 100px into the element, and the adapter reports its
      // own offset.
      observeElementOffset: (_instance, cb) => {
        emit = cb
        cb(shared.el.scrollTop - 100, false)
        return () => {}
      },
      scrollToFn: (offset, { adjustments = 0 }) => {
        writes.push(offset + adjustments)
        shared.el.scrollTop = offset + adjustments + 100
      },
    })
    emit(shared.el.scrollTop - 100, false)
    writes.length = 0

    v.resizeItem(5, 80)

    expect(writes).toEqual([1840])
  })

  function moveByOthers() {
    const shared = makeSharedElement(1800)
    const writes: Array<number> = []
    const v = makeList(shared.el, {
      scrollToFn: (offset, { adjustments = 0 }) => {
        shared.el.scrollTop = offset + adjustments
        writes.push(shared.el.scrollTop)
      },
    })
    writes.length = 0
    // Another virtualizer moves the element; its scroll event has not come.
    shared.el.scrollTop = 1900
    return { shared, v, writes }
  }

  test('a drifted correction is not taken for a command still in flight', () => {
    const shared = makeSharedElement(1700)
    let emit: (offset: number, isScrolling: boolean) => void = () => {}
    const writes: Array<number> = []
    const v = makeList(shared.el, {
      observeElementOffset: (_instance, cb) => {
        emit = cb
        cb(shared.el.scrollTop, false)
        return () => {}
      },
      scrollToFn: (offset, { adjustments = 0 }) => {
        shared.el.scrollTop = offset + adjustments
        writes.push(shared.el.scrollTop)
      },
    })
    // An instant command, reported back, settles until the next frame.
    v.scrollToOffset(1800)
    emit(1800, false)
    // Another virtualizer moves the element; its scroll event has not come.
    shared.el.scrollTop = 1900
    writes.length = 0

    v.resizeItem(5, 80)
    v.resizeItem(6, 80)

    expect(writes).toEqual([1940, 1980])
  })

  test('an explicit write ends the drift', () => {
    const { v, writes } = moveByOthers()
    v.resizeItem(5, 80)
    v.scrollToOffset(1840)
    v.resizeItem(6, 80)

    expect(writes).toEqual([1940, 1840, 1880])
  })
})
