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

describe('an attached element reset to 0 without a scroll event', () => {
  // Browsers do this to a scroll element that moves in the DOM, as when React
  // reorders keyed siblings. jsdom does not, so the tests set it.
  function mountAt(offset: number, options = {}) {
    const el = makeScrollElement(0)
    const { v, writes } = makeVirtualizer(() => el)
    v.setOptions({ ...v.options, ...options })
    v._willUpdate()
    el.scrollTop = offset
    el.dispatchEvent(new Event('scroll'))
    v.isScrolling = false
    return { el, v, writes }
  }
  const setScrollHeight = (el: HTMLElement, value: number) =>
    Object.defineProperty(el, 'scrollHeight', { value, configurable: true })

  test('starts from 0 at the next update, without a write', () => {
    const onChange = vi.fn()
    const { el, v, writes } = mountAt(1000, { onChange })
    expect(v.getVirtualItems()[0]!.index).toBeGreaterThan(10)
    onChange.mockClear()

    el.scrollTop = 0
    v._willUpdate()

    expect(v.scrollOffset).toBe(0)
    expect(v.getVirtualItems()[0]!.index).toBe(0)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(writes()).toEqual([0])
    expect(v['_lastSeenOffset']).toBe(0)
  })

  test('keeps the offset of an element clamped to a shorter list', () => {
    // It ends up at its new max, and its scroll event reports that.
    const { el, v } = mountAt(1000)
    el.scrollTop = 600
    setScrollHeight(el, 1000)
    v._willUpdate()

    expect(v.scrollOffset).toBe(1000)
  })

  test('keeps the offset of a hidden element', () => {
    // `display: none` reads as 0 with no content, and the browser puts the
    // position back when the element shows.
    const { el, v } = mountAt(1000)
    el.scrollTop = 0
    setScrollHeight(el, 0)
    Object.defineProperty(el, 'clientHeight', { value: 0 })
    v._willUpdate()

    expect(v.scrollOffset).toBe(1000)
  })

  test('leaves a scroll in progress to its scroll event', () => {
    const { el, v } = mountAt(1000)
    v.isScrolling = true
    v.scrollDirection = 'forward'
    el.scrollTop = 0
    v._willUpdate()
    el.dispatchEvent(new Event('scroll'))

    expect(v.scrollOffset).toBe(0)
    expect(v.scrollDirection).toBe('backward')
  })

  const captureRaf = () => {
    const callbacks: Array<FrameRequestCallback> = []
    let nextId = 1
    const pending = new Map<number, FrameRequestCallback>()
    const requestSpy = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((cb) => {
        const id = nextId++
        pending.set(id, cb)
        return id
      })
    const cancelSpy = vi
      .spyOn(window, 'cancelAnimationFrame')
      .mockImplementation((id) => {
        pending.delete(id)
      })
    const flush = () => {
      callbacks.length = 0
      for (const cb of pending.values()) callbacks.push(cb)
      pending.clear()
      for (const cb of callbacks) cb(0)
    }
    const restore = () => {
      requestSpy.mockRestore()
      cancelSpy.mockRestore()
    }
    return { flush, pending, restore }
  }

  test('keeps the offset of a list anchored to the end', () => {
    const raf = captureRaf()
    try {
      // It still has to count as at the end, or it stops following appends.
      const { el, v, writes } = mountAt(4600, {
        anchorTo: 'end',
        followOnAppend: true,
      })
      el.scrollTop = 0
      v._willUpdate()
      expect(v.isAtEnd()).toBe(true)
      expect(el.scrollTop).toBe(0)
      raf.flush()
      expect(el.scrollTop).toBe(4600)

      v.setOptions({ ...v.options, count: 101 })
      v._willUpdate()
      expect(writes().at(-1)).toBe(4600)
    } finally {
      raf.restore()
    }
  })

  test('scrolls an end-anchored list at the end back to the end on the next frame', () => {
    const raf = captureRaf()
    try {
      const { el, v, writes } = mountAt(4600, { anchorTo: 'end' })
      el.scrollTop = 0
      v._willUpdate()

      expect(el.scrollTop).toBe(0)
      raf.flush()

      expect(v.isAtEnd()).toBe(true)
      expect(el.scrollTop).toBe(4600)
      expect(writes().at(-1)).toBe(4600)
      expect(v['_lastSeenOffset']).toBe(4600)
    } finally {
      raf.restore()
    }
  })

  test('leaves an end-anchored list at the top after scrollTo(0, 0) in the same turn', () => {
    const raf = captureRaf()
    try {
      const { el, v, writes } = mountAt(4600, { anchorTo: 'end' })
      // App calls el.scrollTo(0, 0) and updates state before the scroll event fires.
      el.scrollTop = 0
      v._willUpdate()
      el.dispatchEvent(new Event('scroll'))
      raf.flush()

      expect(el.scrollTop).toBe(0)
      expect(v.scrollOffset).toBe(0)
      expect(writes()).toEqual([0])
    } finally {
      raf.restore()
    }
  })

  test('restores an end-anchored list after an iOS touch tail closes following a silent reset', () => {
    vi.useFakeTimers()
    const raf = captureRaf()
    try {
      const { el, v, writes } = mountAt(4600, { anchorTo: 'end' })
      // Let the mount scroll event's debounce settle before the silent reset.
      vi.advanceTimersByTime(200)
      el.dispatchEvent(new Event('touchstart'))
      el.dispatchEvent(new Event('touchend'))
      v['_canWriteScroll'] = () => false

      el.scrollTop = 0
      v._willUpdate()
      raf.flush()
      expect(el.scrollTop).toBe(0)

      v['_canWriteScroll'] = () => true
      vi.advanceTimersByTime(250)
      raf.flush()

      expect(el.scrollTop).toBe(4600)
      expect(writes().at(-1)).toBe(4600)
    } finally {
      raf.restore()
      vi.useRealTimers()
    }
  })

  test('ignores a queued end restore frame after cleanup', () => {
    const raf = captureRaf()
    try {
      const { el, v, writes } = mountAt(4600, { anchorTo: 'end' })
      el.scrollTop = 0
      v._willUpdate()
      expect(raf.pending.size).toBe(1)

      v['cleanup']()
      raf.flush()
      expect(writes()).toEqual([0])
    } finally {
      raf.restore()
    }
  })

  test('restores an end-anchored list silently reset during scroll debounce', () => {
    vi.useFakeTimers()
    const raf = captureRaf()
    try {
      const { el, v, writes } = mountAt(4500, { anchorTo: 'end' })
      el.scrollTop = 4600
      el.dispatchEvent(new Event('scroll'))
      expect(v.isScrolling).toBe(true)

      el.scrollTop = 0
      v._willUpdate()
      expect(raf.pending.size).toBe(1)

      raf.flush()
      expect(el.scrollTop).toBe(4600)
      expect(writes().at(-1)).toBe(4600)
    } finally {
      raf.restore()
      vi.useRealTimers()
    }
  })

  test('restores an end-anchored list to the new end when scrollHeight grows before the frame runs', () => {
    const raf = captureRaf()
    try {
      const { el, v, writes } = mountAt(4600, { anchorTo: 'end' })
      el.scrollTop = 0
      v._willUpdate()
      expect(raf.pending.size).toBe(1)

      setScrollHeight(el, 5100)
      raf.flush()

      expect(el.scrollTop).toBe(4700)
      expect(writes().at(-1)).toBe(4700)
      expect(v['_lastSeenOffset']).toBe(4700)
    } finally {
      raf.restore()
    }
  })

  test('keeps a queued end restore when scrollHeight grows and another update runs before the frame', () => {
    const raf = captureRaf()
    try {
      const { el, v, writes } = mountAt(4600, { anchorTo: 'end' })
      el.scrollTop = 0
      v._willUpdate()
      expect(raf.pending.size).toBe(1)

      setScrollHeight(el, 5100)
      v._willUpdate()
      expect(v.scrollOffset).toBe(4600)

      raf.flush()
      expect(el.scrollTop).toBe(4700)
      expect(writes().at(-1)).toBe(4700)
      expect(v['_lastSeenOffset']).toBe(4700)
    } finally {
      raf.restore()
    }
  })

  test('ignores a queued end restore and adopts 0 when anchorTo switches away from end', () => {
    const raf = captureRaf()
    try {
      const { el, v, writes } = mountAt(4600, { anchorTo: 'end' })
      el.scrollTop = 0
      v._willUpdate()
      expect(raf.pending.size).toBe(1)

      v.setOptions({ ...v.options, anchorTo: 'start' })
      v._willUpdate()
      expect(v.scrollOffset).toBe(0)
      raf.flush()
      expect(el.scrollTop).toBe(0)
      expect(writes()).toEqual([0])
    } finally {
      raf.restore()
    }
  })

  test('starts an end-anchored list from 0 when reading history', () => {
    const raf = captureRaf()
    try {
      const onChange = vi.fn()
      const { el, v, writes } = mountAt(1000, {
        anchorTo: 'end',
        onChange,
      })
      expect(v.getVirtualItems()[0]!.index).toBeGreaterThan(10)
      onChange.mockClear()

      el.scrollTop = 0
      v._willUpdate()
      raf.flush()

      expect(v.scrollOffset).toBe(0)
      expect(v.getVirtualItems()[0]!.index).toBe(0)
      expect(onChange).toHaveBeenCalledTimes(1)
      expect(writes()).toEqual([0])
      expect(v['_lastSeenOffset']).toBe(0)
    } finally {
      raf.restore()
    }
  })

  test('does not touch an end-anchored list when a prepend is pending and unwritable', () => {
    const { el, v, writes } = mountAt(4600, {
      anchorTo: 'end',
      getItemKey: (i: number) => i,
    })
    v.getVirtualItems()
    v['_canWriteScroll'] = () => false
    v.setOptions({
      ...v.options,
      count: 110,
      getItemKey: (i: number) => i - 10,
    })
    el.scrollTop = 0
    v._willUpdate()

    expect(writes()).toEqual([0])
    expect(v.scrollOffset).toBe(5100)
  })

  test('keeps the row a prepend in the same update anchors', () => {
    const { el, v, writes } = mountAt(1000, {
      anchorTo: 'end',
      getItemKey: (i: number) => i,
    })
    v.getVirtualItems()
    v.setOptions({
      ...v.options,
      count: 110,
      getItemKey: (i: number) => i - 10,
    })
    el.scrollTop = 0
    v._willUpdate()

    expect(writes().at(-1)).toBe(1500)
  })

  test('keeps an initialOffset the element could not take yet', () => {
    const el = makeScrollElement(0, 400)
    const { v } = makeVirtualizer(() => el, 1000)
    v._willUpdate()
    setScrollHeight(el, 5000)
    v._willUpdate()

    expect(v.scrollOffset).toBe(1000)
  })

  test('keeps the offset a custom observer reports', () => {
    // Scrolled some other way: the element itself stays at 0.
    const el = makeScrollElement(0)
    let report: (offset: number, isScrolling: boolean) => void = () => {}
    const v = new Virtualizer({
      count: 100,
      estimateSize: () => 50,
      getScrollElement: () => el,
      scrollToFn: () => {},
      observeElementRect,
      observeElementOffset: (_, cb) => {
        report = cb
      },
    })
    v._willUpdate()
    report(1000, false)
    v._willUpdate()

    expect(v.scrollOffset).toBe(1000)
  })

  test('keeps a held correction on top of 0', () => {
    const { el, v } = mountAt(1000)
    v['_holdOffset'] = 200
    // Not writable yet, so the update does not write the hold.
    v['_canWriteScroll'] = () => false
    el.scrollTop = 0
    v._willUpdate()

    expect(v.scrollOffset).toBe(200)
  })
})
