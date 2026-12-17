import { afterEach, describe, expect, test, vi } from 'vitest'
import {
  Virtualizer,
  _resetIOSDetectionForTests,
  observeElementRect,
} from '../src/index'

// Several virtualizers in one scroll element (#1479), each list placed by
// `scrollMargin`. A correction from one must not undo another's.

function makeSharedElement(scrollTop: number, reportWrites = false) {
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
          // An adapter that reports a write at once, to every listener.
          if (reportWrites) listeners.forEach((cb) => cb(top, false))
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

  test('a move by browser scroll anchoring is not written again', () => {
    const shared = makeSharedElement(1800)
    const b = shared.makeList(30 * 40)
    shared.writes.length = 0

    // The browser's scroll anchoring already moved the element for the same
    // growth, and its scroll event has not arrived yet.
    shared.el.scrollTop = 1840
    b.resizeItem(2, 80)

    expect(shared.el.scrollTop).toBe(1840)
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

describe('corrections of other virtualizers', () => {
  test('two corrections by one list after a correction by another', () => {
    const shared = makeSharedElement(1800)
    const a = shared.makeList(0)
    const b = shared.makeList(30 * 40)
    shared.writes.length = 0

    a.resizeItem(5, 80)
    b.resizeItem(2, 80)
    b.resizeItem(3, 80)

    expect(shared.writes).toEqual([1840, 1880, 1920])
  })

  test('a scroll event reports the other corrections', () => {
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

  test('a scrollToFn that writes later', () => {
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
})

describe('commands next to the corrections of other virtualizers', () => {
  test('a correction is not taken for a command still in flight', () => {
    const shared = makeSharedElement(1700)
    const a = shared.makeList(0)
    const b = shared.makeList(30 * 40)
    // An instant command, reported back, settles until the next frame.
    a.scrollToOffset(1800)
    shared.flushScrollEvent()
    shared.writes.length = 0

    b.resizeItem(2, 80)
    a.resizeItem(5, 80)
    a.resizeItem(6, 80)

    expect(shared.writes).toEqual([1840, 1880, 1920])
  })

  test('after a prepend anchor write, a correction goes on top of it', () => {
    const shared = makeSharedElement(1800)
    const b = shared.makeList(0)
    const a = shared.makeList(30 * 40)
    a.setOptions({
      ...a.options,
      count: 100,
      anchorTo: 'end',
      getItemKey: (i) => i,
    })
    a._willUpdate()
    a.getVirtualItems()
    shared.writes.length = 0

    b.resizeItem(2, 80)
    // Two rows prepended above A's visible rows: A writes its own position
    // plus the anchor delta.
    a.setOptions({ ...a.options, count: 102, getItemKey: (i) => i - 2 })
    a._willUpdate()
    const anchored = shared.el.scrollTop
    a.resizeItem(5, 80)

    expect(shared.el.scrollTop).toBe(anchored + 40)
  })

  test('a list that mounts later starts after the corrections before it', () => {
    const shared = makeSharedElement(1800)
    const a = shared.makeList(0)
    a.resizeItem(5, 80)
    const b = shared.makeList(30 * 40)
    shared.writes.length = 0

    b.resizeItem(2, 80)

    expect(shared.writes).toEqual([1880])
  })
})

test('a retry after a clamp keeps the corrections of others', () => {
  const el = document.createElement('div')
  let top = 1800
  let height = 2320
  Object.defineProperty(el, 'scrollTop', {
    get: () => top,
    set: (v: number) => {
      top = Math.max(0, Math.min(v, height - 400))
    },
    configurable: true,
  })
  Object.defineProperty(el, 'scrollLeft', { value: 0, configurable: true })
  Object.defineProperty(el, 'scrollHeight', {
    get: () => height,
    configurable: true,
  })
  Object.defineProperty(el, 'clientHeight', { value: 400, configurable: true })
  document.body.appendChild(el)
  const writes: Array<number> = []
  const makeList = (count: number, scrollMargin: number) => {
    const v = new Virtualizer({
      count,
      estimateSize: () => 40,
      scrollMargin,
      getScrollElement: () => el,
      observeElementRect,
      observeElementOffset: (_instance, cb) => {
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
  }
  const b = makeList(10, 0)
  const a = makeList(48, 10 * 40)
  writes.length = 0

  b.resizeItem(2, 80)
  // A's correction goes past the element's max (1920) and is clamped there,
  // then retried once the consumer has grown the sizer (#1258).
  a.resizeItem(5, 140)
  height = 2460
  a._willUpdate()
  a.resizeItem(6, 80)

  expect(writes).toEqual([1840, 1920, 1940, 1980])
})

describe('review cases', () => {
  test('a scrollToFn that reports its write at once', () => {
    const shared = makeSharedElement(1800, true)
    const a = shared.makeList(0)
    const b = shared.makeList(30 * 40)
    shared.writes.length = 0

    a.resizeItem(5, 80)
    b.resizeItem(2, 80)

    expect(shared.writes).toEqual([1840, 1880])
  })

  test('a correction by another list does not read back a command', () => {
    const shared = makeSharedElement(1800)
    const a = shared.makeList(0)
    const b = shared.makeList(30 * 40)
    shared.writes.length = 0

    a.scrollToOffset(1840)
    b.resizeItem(2, 80)
    // A's command has not been reported yet: its correction waits.
    a.resizeItem(5, 80)

    expect(shared.writes).toEqual([1840, 1840])
  })

  test('a command replaces the corrections before it, for every list', () => {
    const shared = makeSharedElement(1800)
    const a = shared.makeList(0)
    const b = shared.makeList(30 * 40)
    shared.writes.length = 0

    a.resizeItem(5, 80)
    a.scrollToOffset(1800)
    b.resizeItem(2, 60)

    expect(shared.writes).toEqual([1840, 1800, 1820])
  })

  test('vertical and horizontal lists on one element count apart', () => {
    const el = document.createElement('div')
    const at = { top: 300, left: 300 }
    for (const [prop, key] of [
      ['scrollTop', 'top'],
      ['scrollLeft', 'left'],
    ] as const) {
      Object.defineProperty(el, prop, {
        get: () => at[key],
        set: (v: number) => {
          at[key] = v
        },
        configurable: true,
      })
    }
    for (const prop of ['scrollHeight', 'scrollWidth']) {
      Object.defineProperty(el, prop, { value: 10000, configurable: true })
    }
    for (const prop of ['clientHeight', 'clientWidth']) {
      Object.defineProperty(el, prop, { value: 400, configurable: true })
    }
    document.body.appendChild(el)
    const makeList = (horizontal: boolean) => {
      const key = horizontal ? 'left' : 'top'
      const v = new Virtualizer({
        count: 100,
        estimateSize: () => 40,
        horizontal,
        getScrollElement: () => el,
        observeElementRect,
        observeElementOffset: (_instance, cb) => {
          cb(at[key], false)
          return () => {}
        },
        scrollToFn: (offset, { adjustments = 0 }) => {
          at[key] = offset + adjustments
        },
      })
      v._willUpdate()
      v.getVirtualItems()
      return v
    }
    const rows = makeList(false)
    const columns = makeList(true)

    rows.resizeItem(2, 80)
    columns.resizeItem(2, 80)

    expect(at).toEqual({ top: 340, left: 340 })
  })

  test('rows that shrink after a command add up too', () => {
    const shared = makeSharedElement(1700)
    const a = shared.makeList(0)
    const b = shared.makeList(30 * 40)
    a.scrollToOffset(1800)
    shared.flushScrollEvent()
    shared.writes.length = 0

    a.resizeItem(5, 20)
    b.resizeItem(2, 20)

    expect(shared.writes).toEqual([1780, 1760])
  })
})
