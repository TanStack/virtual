import { expect, test, vi } from 'vitest'
import {
  Virtualizer,
  elementScroll,
  observeElementOffset,
  observeElementRect,
  observeWindowOffset,
  windowScroll,
} from '../src/index'
import { makeMockScrollElement } from './helpers'
import type { VirtualizerOptions } from '../src/index'

test('should not throw when component unmounts during scrollToIndex rAF loop', () => {
  // Collect rAF callbacks so we can flush them manually
  const rafCallbacks: Array<FrameRequestCallback> = []
  const mockRaf = vi.fn((cb: FrameRequestCallback) => {
    rafCallbacks.push(cb)
    return rafCallbacks.length
  })

  const MockResizeObserver = vi.fn(function () {
    return {
      observe: vi.fn(),
      unobserve: vi.fn(),
      disconnect: vi.fn(),
    }
  })

  const mockWindow = {
    requestAnimationFrame: mockRaf,
    cancelAnimationFrame: vi.fn(),
    ResizeObserver: MockResizeObserver,
  }

  const mockScrollElement = {
    scrollTop: 0,
    scrollLeft: 0,
    scrollWidth: 1000,
    scrollHeight: 5000,
    offsetWidth: 400,
    offsetHeight: 600,
    ownerDocument: {
      defaultView: mockWindow,
    },
  } as unknown as HTMLDivElement

  const virtualizer = new Virtualizer({
    count: 100,
    estimateSize: () => 50,
    measureElement: (el) => el.getBoundingClientRect().height,
    getScrollElement: () => mockScrollElement,
    scrollToFn: vi.fn(),
    observeElementRect: (instance, cb) => {
      cb({ width: 400, height: 600 })
      return () => {}
    },
    observeElementOffset: (instance, cb) => {
      cb(0, false)
      return () => {}
    },
  })

  // Initialize the virtualizer so targetWindow is set
  virtualizer._willUpdate()

  // Populate elementsCache so isDynamicMode() returns true.
  // This triggers the code path where the rAF callback calls
  // this.targetWindow!.requestAnimationFrame(verify)
  const mockElement = {
    getBoundingClientRect: () => ({ height: 50 }),
    isConnected: true,
    setAttribute: vi.fn(),
  } as unknown as HTMLElement
  virtualizer.elementsCache.set(0, mockElement)

  // Trigger scrollToIndex which schedules a rAF callback
  virtualizer.scrollToIndex(50)

  // Simulate component unmount — cleanup sets targetWindow to null
  const unmount = virtualizer._didMount()
  unmount()

  // Flush all pending rAF callbacks — this should not throw
  // Without the fix, this crashes with:
  // "Cannot read properties of null (reading 'requestAnimationFrame')"
  expect(() => {
    rafCallbacks.forEach((cb) => cb(0))
  }).not.toThrow()
})

function createMockEnvironment() {
  const rafCallbacks: Array<FrameRequestCallback> = []
  let rafIdCounter = 0
  const mockRaf = vi.fn((cb: FrameRequestCallback) => {
    rafCallbacks.push(cb)
    return ++rafIdCounter
  })
  const mockCancelRaf = vi.fn()

  const MockResizeObserver = vi.fn(function () {
    return {
      observe: vi.fn(),
      unobserve: vi.fn(),
      disconnect: vi.fn(),
    }
  })

  const mockWindow = {
    requestAnimationFrame: mockRaf,
    cancelAnimationFrame: mockCancelRaf,
    performance: { now: () => Date.now() },
    ResizeObserver: MockResizeObserver,
  }

  const mockScrollElement = {
    scrollTop: 0,
    scrollLeft: 0,
    scrollWidth: 1000,
    scrollHeight: 5000,
    clientWidth: 400,
    clientHeight: 600,
    offsetWidth: 400,
    offsetHeight: 600,
    ownerDocument: {
      defaultView: mockWindow,
    },
    scrollTo: vi.fn(),
  } as unknown as HTMLDivElement

  const scrollToFn = vi.fn()

  return { rafCallbacks, mockWindow, mockScrollElement, scrollToFn }
}

function createVirtualizer(
  mockScrollElement: HTMLDivElement,
  scrollToFn: ReturnType<typeof vi.fn>,
) {
  return new Virtualizer({
    count: 100,
    estimateSize: () => 50,
    getScrollElement: () => mockScrollElement,
    scrollToFn,
    observeElementRect: (_instance, cb) => {
      cb({ width: 400, height: 600 })
      return () => {}
    },
    observeElementOffset: (_instance, cb) => {
      cb(0, false)
      return () => {}
    },
  })
}

test('scrollToIndex(0) should reconcile correctly', () => {
  const { rafCallbacks, mockScrollElement, scrollToFn } =
    createMockEnvironment()
  const virtualizer = createVirtualizer(mockScrollElement, scrollToFn)

  virtualizer._willUpdate()
  scrollToFn.mockClear()

  virtualizer.scrollToIndex(0)

  // scrollToFn should have been called with offset for index 0
  expect(scrollToFn).toHaveBeenCalled()
  const calledOffset = scrollToFn.mock.calls[0]![0]
  expect(calledOffset).toBe(0)

  // The first frame leaves room for pending ResizeObserver measurements.
  rafCallbacks.shift()!(0)
  expect(virtualizer['scrollState']).not.toBeNull()
  rafCallbacks.shift()!(0)

  // scrollState should be cleared after settling
  expect(virtualizer['scrollState']).toBeNull()
})

test.each([false, true])(
  'scrollToIndex waits for pending measurements (deferred observer: %s)',
  (useAnimationFrameWithResizeObserver) => {
    const { rafCallbacks, mockScrollElement, scrollToFn } =
      createMockEnvironment()
    const virtualizer = createVirtualizer(mockScrollElement, scrollToFn)
    virtualizer.setOptions({
      ...virtualizer.options,
      useAnimationFrameWithResizeObserver,
    })
    virtualizer._willUpdate()
    virtualizer.getVirtualItems()
    virtualizer.resizeItem(98, 60)
    virtualizer.getVirtualItems()
    virtualizer.scrollOffset = 4400
    scrollToFn.mockClear()

    virtualizer.scrollToIndex(99, { align: 'end' })
    expect(scrollToFn).toHaveBeenLastCalledWith(
      4400,
      expect.anything(),
      virtualizer,
    )

    // rAF runs before ResizeObserver. An optional rAF wrapper defers the
    // measurement until after the next reconciliation callback as well.
    rafCallbacks.shift()!(0)
    if (useAnimationFrameWithResizeObserver) {
      rafCallbacks.shift()?.(0)
    }
    virtualizer.resizeItem(98, 90)
    Object.defineProperty(mockScrollElement, 'scrollHeight', { value: 5030 })
    virtualizer.getVirtualItems()
    rafCallbacks.shift()?.(0)

    expect(scrollToFn).toHaveBeenLastCalledWith(
      4430,
      expect.anything(),
      virtualizer,
    )

    virtualizer.scrollOffset = 4430
    // Reconciliation must still retire once the new target is stable.
    for (let frame = 0; frame < 3; frame++) {
      rafCallbacks.shift()?.(0)
    }
    expect(virtualizer['scrollState']).toBeNull()
    expect(rafCallbacks).toHaveLength(0)
  },
)

test.each([false, true])(
  'a new scroll away from a reached index target cancels reconciliation (retargeted: %s)',
  (retargeted) => {
    const { rafCallbacks, mockScrollElement, scrollToFn } =
      createMockEnvironment()
    const virtualizer = createVirtualizer(mockScrollElement, scrollToFn)
    let onScroll!: (offset: number, isScrolling: boolean) => void
    virtualizer.setOptions({
      ...virtualizer.options,
      observeElementOffset: (_instance, callback) => {
        onScroll = callback
        callback(0, false)
        return () => {}
      },
    })
    virtualizer._willUpdate()
    virtualizer.getVirtualItems()
    virtualizer.scrollOffset = 4400
    scrollToFn.mockClear()

    virtualizer.scrollToIndex(99, { align: 'end' })
    rafCallbacks.shift()!(0)
    if (retargeted) {
      virtualizer.resizeItem(97, 80)
      Object.defineProperty(mockScrollElement, 'scrollHeight', {
        value: 5030,
        configurable: true,
      })
      virtualizer.getVirtualItems()
      rafCallbacks.shift()!(0)
      // The target changed before its write produced a scroll event. Arrival
      // at the previous target must still let an external scroll cancel it.
    }
    const writes = scrollToFn.mock.calls.length
    onScroll(2000, true)

    // Measurements must not pull a reader back to the old target after they leave it.
    virtualizer.resizeItem(98, 80)
    Object.defineProperty(mockScrollElement, 'scrollHeight', {
      value: retargeted ? 5060 : 5030,
    })
    virtualizer.getVirtualItems()
    rafCallbacks.shift()!(0)

    expect(virtualizer['scrollState']).toBeNull()
    expect(virtualizer.scrollOffset).toBe(2000)
    expect(scrollToFn).toHaveBeenCalledTimes(writes)
  },
)

test.each(['auto', 'smooth'] as const)(
  'keeps an index scroll active before reaching its target (%s)',
  (behavior) => {
    const { mockScrollElement, scrollToFn } = createMockEnvironment()
    const virtualizer = createVirtualizer(mockScrollElement, scrollToFn)
    let onScroll!: (offset: number, isScrolling: boolean) => void
    virtualizer.setOptions({
      ...virtualizer.options,
      observeElementOffset: (_instance, callback) => {
        onScroll = callback
        callback(0, false)
        return () => {}
      },
    })
    virtualizer._willUpdate()
    virtualizer.getVirtualItems()
    virtualizer.scrollToIndex(99, { align: 'end', behavior })
    // The scroll max shrinks to 2000 before the read-back, so the browser
    // reports 2000 instead of the 4400 we wrote. That is where the fresh
    // target clamps too, so it isn't mistaken for the user scrolling away.
    Object.defineProperty(mockScrollElement, 'scrollHeight', {
      value: 2600,
      configurable: true,
    })
    onScroll(2000, true)

    expect(virtualizer['scrollState']).not.toBeNull()
  },
)

test.each([30, 3000])(
  'measurement compensation does not cancel a reached index target (growth: %s)',
  (growth) => {
    const { rafCallbacks, mockScrollElement, scrollToFn } =
      createMockEnvironment()
    scrollToFn.mockImplementation((offset, { adjustments }) => {
      mockScrollElement.scrollTop = Math.min(4400, offset + (adjustments ?? 0))
    })
    const virtualizer = createVirtualizer(mockScrollElement, scrollToFn)
    let onScroll!: (offset: number, isScrolling: boolean) => void
    virtualizer.setOptions({
      ...virtualizer.options,
      observeElementOffset: (_instance, callback) => {
        onScroll = callback
        callback(0, false)
        return () => {}
      },
    })
    virtualizer._willUpdate()
    virtualizer.getVirtualItems()
    virtualizer.scrollOffset = 2500
    virtualizer.scrollToIndex(50, { align: 'start' })
    rafCallbacks.shift()!(0)

    // The browser may clamp this adjustment until the consumer grows the sizer.
    virtualizer.resizeItem(0, 50 + growth)
    onScroll(mockScrollElement.scrollTop, true)

    expect(virtualizer['scrollState']).not.toBeNull()
  },
)

test('a browser clamp to the new max does not cancel a reached scrollToEnd', () => {
  const { rafCallbacks, mockScrollElement, scrollToFn } =
    createMockEnvironment()
  const virtualizer = createVirtualizer(mockScrollElement, scrollToFn)
  let onScroll!: (offset: number, isScrolling: boolean) => void
  virtualizer.setOptions({
    ...virtualizer.options,
    paddingEnd: 40,
    observeElementOffset: (_instance, callback) => {
      onScroll = callback
      callback(0, false)
      return () => {}
    },
  })
  Object.defineProperty(mockScrollElement, 'scrollHeight', {
    value: 5040,
    configurable: true,
  })
  virtualizer._willUpdate()
  virtualizer.getVirtualItems()
  virtualizer.scrollOffset = 4440

  // Already at the end, so the target counts as reached straight away.
  virtualizer.scrollToEnd()
  onScroll(4440, false)

  // The last row shrinks and the browser clamps scrollTop to the new max.
  // That is the scrollToEnd target (paddingEnd included), not a scroll away.
  virtualizer.resizeItem(99, 20)
  Object.defineProperty(mockScrollElement, 'scrollHeight', { value: 5010 })
  onScroll(4410, false)

  expect(virtualizer['scrollState']).not.toBeNull()
  rafCallbacks.shift()!(0)
  expect(virtualizer['scrollState']?.lastTargetOffset).toBe(4410)
})

test('a clamp the sizer grew back from does not cancel an instant scrollToEnd', () => {
  const { rafCallbacks, mockScrollElement, scrollToFn } =
    createMockEnvironment()
  const virtualizer = createVirtualizer(mockScrollElement, scrollToFn)
  let onScroll!: (offset: number, isScrolling: boolean) => void
  virtualizer.setOptions({
    ...virtualizer.options,
    // The container is sized in `onChange`, as with `directDomUpdates`.
    onChange: (instance) => {
      Object.defineProperty(mockScrollElement, 'scrollHeight', {
        value: instance.getTotalSize(),
        configurable: true,
      })
    },
    observeElementOffset: (_instance, callback) => {
      onScroll = callback
      callback(0, false)
      return () => {}
    },
  })
  Object.defineProperty(mockScrollElement, 'scrollHeight', {
    value: 5000,
    configurable: true,
  })
  virtualizer._willUpdate()
  virtualizer.getVirtualItems()

  virtualizer.scrollToEnd()
  expect(scrollToFn).toHaveBeenLastCalledWith(
    4400,
    expect.anything(),
    virtualizer,
  )

  // Before the read-back, rows measure in one task: one smaller than its
  // estimate, so the sizer shrinks and the browser clamps scrollTop to the
  // max of that moment (4370), then one larger, so the sizer grows past the
  // target again. The event reports the clamped position.
  virtualizer.resizeItem(90, 20)
  virtualizer.resizeItem(91, 150)
  onScroll(4370, true)

  expect(virtualizer['scrollState']).not.toBeNull()
  rafCallbacks.shift()!(0)
  expect(scrollToFn).toHaveBeenLastCalledWith(
    4470,
    expect.anything(),
    virtualizer,
  )
})

test('a sizer that shrank before the first resize after an instant scrollToEnd does not cancel it', () => {
  const { rafCallbacks, mockScrollElement, scrollToFn } =
    createMockEnvironment()
  const virtualizer = createVirtualizer(mockScrollElement, scrollToFn)
  let onScroll!: (offset: number, isScrolling: boolean) => void
  virtualizer.setOptions({
    ...virtualizer.options,
    observeElementOffset: (_instance, callback) => {
      onScroll = callback
      callback(0, false)
      return () => {}
    },
  })
  Object.defineProperty(mockScrollElement, 'scrollHeight', {
    value: 5000,
    configurable: true,
  })
  virtualizer._willUpdate()
  virtualizer.getVirtualItems()

  // A row measured smaller before the command; the sizer has not shrunk yet.
  virtualizer.resizeItem(90, 20)
  virtualizer.scrollToEnd()
  expect(scrollToFn).toHaveBeenLastCalledWith(
    4400,
    expect.anything(),
    virtualizer,
  )

  // The sizer commits smaller (the browser clamps to 4370) before the next
  // row measures larger and grows it past the target again.
  Object.defineProperty(mockScrollElement, 'scrollHeight', { value: 4970 })
  virtualizer._willUpdate()
  virtualizer.resizeItem(91, 150)
  Object.defineProperty(mockScrollElement, 'scrollHeight', { value: 5070 })
  virtualizer._willUpdate()
  onScroll(4370, true)

  expect(virtualizer['scrollState']).not.toBeNull()
  rafCallbacks.shift()!(0)
  expect(scrollToFn).toHaveBeenLastCalledWith(
    4470,
    expect.anything(),
    virtualizer,
  )
})

test('an instant scrollToEnd clamped by a shrink that grew back to the same total writes the end again', () => {
  const { rafCallbacks, mockScrollElement, scrollToFn } =
    createMockEnvironment()
  const virtualizer = createVirtualizer(mockScrollElement, scrollToFn)
  let onScroll!: (offset: number, isScrolling: boolean) => void
  virtualizer.setOptions({
    ...virtualizer.options,
    // The container is sized in `onChange`, as with `directDomUpdates`.
    onChange: (instance) => {
      Object.defineProperty(mockScrollElement, 'scrollHeight', {
        value: instance.getTotalSize(),
        configurable: true,
      })
    },
    observeElementOffset: (_instance, callback) => {
      onScroll = callback
      callback(0, false)
      return () => {}
    },
  })
  Object.defineProperty(mockScrollElement, 'scrollHeight', {
    value: 5000,
    configurable: true,
  })
  virtualizer._willUpdate()
  virtualizer.getVirtualItems()

  virtualizer.scrollToEnd()
  // -30 then +30: the end is where it was, but the browser clamped to 4370.
  virtualizer.resizeItem(90, 20)
  virtualizer.resizeItem(91, 80)
  onScroll(4370, true)
  scrollToFn.mockClear()

  rafCallbacks.shift()!(0)
  expect(scrollToFn).toHaveBeenLastCalledWith(
    4400,
    expect.anything(),
    virtualizer,
  )
})

test('a transient max below zero clamps an instant scrollToEnd at 0 without cancelling it', () => {
  const { rafCallbacks, mockScrollElement, scrollToFn } =
    createMockEnvironment()
  const virtualizer = createVirtualizer(mockScrollElement, scrollToFn)
  let onScroll!: (offset: number, isScrolling: boolean) => void
  virtualizer.setOptions({
    ...virtualizer.options,
    count: 13,
    observeElementOffset: (_instance, callback) => {
      onScroll = callback
      callback(0, false)
      return () => {}
    },
  })
  Object.defineProperty(mockScrollElement, 'scrollHeight', {
    value: 630,
    configurable: true,
  })
  virtualizer._willUpdate()
  virtualizer.getVirtualItems()

  virtualizer.scrollToEnd()
  expect(scrollToFn).toHaveBeenLastCalledWith(
    30,
    expect.anything(),
    virtualizer,
  )

  // A row shrinks by 50: the max would be -20, so the browser clamps to 0.
  // Then a row grows and the sizer passes the target again.
  virtualizer.resizeItem(10, 0)
  Object.defineProperty(mockScrollElement, 'scrollHeight', { value: 580 })
  virtualizer._willUpdate()
  virtualizer.resizeItem(11, 150)
  Object.defineProperty(mockScrollElement, 'scrollHeight', { value: 680 })
  virtualizer._willUpdate()
  onScroll(0, true)

  expect(virtualizer['scrollState']).not.toBeNull()
  rafCallbacks.shift()!(0)
  expect(scrollToFn).toHaveBeenLastCalledWith(
    80,
    expect.anything(),
    virtualizer,
  )
})

// A virtualizer whose scroll events the test reports, over a sizer the test
// commits: `commit` sets the element's scroll height and runs the adapter's
// commit hook, as a re-render does.
function createCommittedSizer() {
  const env = createMockEnvironment()
  const virtualizer = createVirtualizer(env.mockScrollElement, env.scrollToFn)
  let onScroll!: (offset: number, isScrolling: boolean) => void
  virtualizer.setOptions({
    ...virtualizer.options,
    observeElementOffset: (_instance, callback) => {
      onScroll = callback
      callback(0, false)
      return () => {}
    },
  })
  const commit = (scrollHeight: number) => {
    Object.defineProperty(env.mockScrollElement, 'scrollHeight', {
      value: scrollHeight,
      configurable: true,
    })
    virtualizer._willUpdate()
  }
  commit(5000)
  virtualizer.getVirtualItems()
  return {
    ...env,
    virtualizer,
    commit,
    scroll: (offset: number, isScrolling = true) =>
      onScroll(offset, isScrolling),
  }
}

test('a clamp at a max an append committed does not cancel an instant scrollToEnd', () => {
  const { rafCallbacks, scrollToFn, virtualizer, commit, scroll } =
    createCommittedSizer()

  virtualizer.scrollToEnd()
  expect(scrollToFn).toHaveBeenLastCalledWith(
    4400,
    expect.anything(),
    virtualizer,
  )

  // A row shrinks, a row is appended, a second row shrinks: the sizer
  // commits at a max of 4390, which no row's delta alone leads to. The
  // browser clamps there before a row grows the sizer past the target.
  virtualizer.resizeItem(90, 20)
  commit(4970)
  virtualizer.setOptions({ ...virtualizer.options, count: 101 })
  commit(5020)
  virtualizer.resizeItem(91, 20)
  commit(4990)
  virtualizer.resizeItem(92, 150)
  commit(5120)
  scroll(4390)

  expect(virtualizer['scrollState']).not.toBeNull()
  rafCallbacks.shift()!(0)
  expect(scrollToFn).toHaveBeenLastCalledWith(
    4520,
    expect.anything(),
    virtualizer,
  )
})

test('a clamp below a max read before the sizer committed does not cancel an instant scrollToEnd', () => {
  const { rafCallbacks, scrollToFn, virtualizer, commit, scroll } =
    createCommittedSizer()

  // A row measured smaller before the command; the sizer has not committed
  // it, so the command and its first resize read a max 30px too large.
  virtualizer.resizeItem(90, 20)
  virtualizer.scrollToEnd()
  expect(scrollToFn).toHaveBeenLastCalledWith(
    4400,
    expect.anything(),
    virtualizer,
  )

  virtualizer.resizeItem(91, 10)
  commit(4930)
  virtualizer.resizeItem(92, 150)
  commit(5070)
  scroll(4330)

  expect(virtualizer['scrollState']).not.toBeNull()
  rafCallbacks.shift()!(0)
  expect(scrollToFn).toHaveBeenLastCalledWith(
    4470,
    expect.anything(),
    virtualizer,
  )
})

test('a clamp at a max an append committed does not cancel an instant scrollToIndex', () => {
  const { rafCallbacks, scrollToFn, virtualizer, commit, scroll } =
    createCommittedSizer()

  virtualizer.scrollToIndex(99, { align: 'end' })
  expect(scrollToFn).toHaveBeenLastCalledWith(
    4400,
    expect.anything(),
    virtualizer,
  )

  virtualizer.resizeItem(90, 20)
  commit(4970)
  virtualizer.setOptions({ ...virtualizer.options, count: 101 })
  commit(5020)
  virtualizer.resizeItem(91, 20)
  commit(4990)
  virtualizer.resizeItem(92, 150)
  commit(5120)
  scroll(4390)

  expect(virtualizer['scrollState']).not.toBeNull()
  rafCallbacks.splice(0).forEach((cb) => cb(0))
  // Row 99 ends at 5040 after -30, -30 and +100.
  expect(scrollToFn).toHaveBeenLastCalledWith(
    4440,
    expect.anything(),
    virtualizer,
  )
})

test('a committed max is read in layout coordinates while a correction is held', () => {
  const { rafCallbacks, scrollToFn, virtualizer, commit, scroll } =
    createCommittedSizer()

  // A held correction of 100px: the sizer is 100px short of the layout, and
  // an overscroll report keeps the hold from being written.
  virtualizer['_holdOffset'] = 100
  virtualizer['_reportedOverscroll'] = true
  commit(4900)

  virtualizer.resizeItem(90, 20)
  virtualizer.scrollToEnd()
  // The element's max (4300) plus the hold, written 100px short.
  expect(scrollToFn).toHaveBeenLastCalledWith(
    4300,
    expect.anything(),
    virtualizer,
  )

  virtualizer.resizeItem(91, 10)
  commit(4830)
  virtualizer.resizeItem(92, 150)
  commit(4970)
  scroll(4230)

  expect(virtualizer['scrollState']).not.toBeNull()
  // The event is not past the max, so the hold is written, and the end is
  // the element's own max again.
  expect(virtualizer['_holdOffset']).toBe(0)
  scrollToFn.mockClear()
  rafCallbacks.splice(0).forEach((cb) => cb(0))
  expect(scrollToFn).toHaveBeenLastCalledWith(
    4370,
    expect.anything(),
    virtualizer,
  )
})

test('a clamp at the lowest of several committed maxima does not cancel an instant scrollToEnd', () => {
  const { rafCallbacks, scrollToFn, virtualizer, commit, scroll } =
    createCommittedSizer()

  // Not committed before the command, so every max that follows from the
  // first resize's read is 30px too large.
  virtualizer.resizeItem(80, 20)
  virtualizer.scrollToEnd()

  // Three shrinks commit one by one; the browser clamps at each, last at
  // 4280.
  virtualizer.resizeItem(90, 20)
  commit(4940)
  virtualizer.resizeItem(91, 20)
  commit(4910)
  virtualizer.resizeItem(92, 20)
  commit(4880)
  virtualizer.resizeItem(93, 200)
  commit(5030)
  scroll(4280)

  expect(virtualizer['scrollState']).not.toBeNull()
  rafCallbacks.shift()!(0)
  expect(scrollToFn).toHaveBeenLastCalledWith(
    4430,
    expect.anything(),
    virtualizer,
  )
})

test('a scroll to a position no committed max reached still cancels an instant scrollToEnd', () => {
  const { virtualizer, commit, scroll } = createCommittedSizer()

  virtualizer.resizeItem(80, 20)
  virtualizer.scrollToEnd()
  virtualizer.resizeItem(90, 20)
  commit(4940)
  virtualizer.resizeItem(91, 150)
  commit(5070)
  // The user, between the committed max (4340) and the target.
  scroll(4355)

  expect(virtualizer['scrollState']).toBeNull()
})

test('a clamp reported at rest still writes the end again', () => {
  const { rafCallbacks, scrollToFn, virtualizer, commit, scroll } =
    createCommittedSizer()

  // As in the net-zero case above, from an adapter that reports its
  // read-back with `isScrolling` false.
  virtualizer.scrollToEnd()
  virtualizer.resizeItem(90, 20)
  commit(4970)
  virtualizer.resizeItem(91, 80)
  commit(5000)
  scroll(4370, false)
  scrollToFn.mockClear()

  rafCallbacks.shift()!(0)
  expect(scrollToFn).toHaveBeenLastCalledWith(
    4400,
    expect.anything(),
    virtualizer,
  )
})

test('a smooth retarget is not cancelled by its own intermediate scroll events', () => {
  const { rafCallbacks, mockScrollElement, scrollToFn } =
    createMockEnvironment()
  const virtualizer = createVirtualizer(mockScrollElement, scrollToFn)
  let onScroll!: (offset: number, isScrolling: boolean) => void
  virtualizer.setOptions({
    ...virtualizer.options,
    observeElementOffset: (_instance, callback) => {
      onScroll = callback
      callback(0, false)
      return () => {}
    },
  })
  virtualizer._willUpdate()
  virtualizer.getVirtualItems()
  virtualizer.scrollOffset = 4400

  // Already at the end, so the target counts as reached straight away.
  virtualizer.scrollToIndex(99, { align: 'end', behavior: 'smooth' })
  rafCallbacks.shift()!(0)

  // A visible row grows by more than a viewport, so the retarget stays smooth.
  virtualizer.resizeItem(98, 1050)
  Object.defineProperty(mockScrollElement, 'scrollHeight', { value: 6000 })
  virtualizer.getVirtualItems()
  rafCallbacks.shift()!(0)
  expect(scrollToFn).toHaveBeenLastCalledWith(
    5400,
    { adjustments: undefined, behavior: 'smooth' },
    virtualizer,
  )

  // The smooth scroll reports a position on its way to the new target.
  onScroll(4800, true)

  expect(virtualizer['scrollState']).not.toBeNull()
})

test('scrollToOffset should reconcile and clear scrollState', () => {
  const { rafCallbacks, mockScrollElement, scrollToFn } =
    createMockEnvironment()
  const virtualizer = createVirtualizer(mockScrollElement, scrollToFn)

  virtualizer._willUpdate()
  scrollToFn.mockClear()

  virtualizer.scrollToOffset(200)

  expect(scrollToFn).toHaveBeenCalled()

  // scrollState should be set with index: null
  expect(virtualizer['scrollState']).not.toBeNull()
  expect(virtualizer['scrollState']!.index).toBeNull()

  // Simulate the scroll offset reaching the target
  virtualizer.scrollOffset = 200

  // Flush rAF — reconciliation should settle and clear scrollState
  rafCallbacks.forEach((cb) => cb(0))

  expect(virtualizer['scrollState']).toBeNull()
})

test('scrollBy should reconcile and clear scrollState', () => {
  const { rafCallbacks, mockScrollElement, scrollToFn } =
    createMockEnvironment()
  const virtualizer = createVirtualizer(mockScrollElement, scrollToFn)

  virtualizer._willUpdate()
  scrollToFn.mockClear()

  virtualizer.scrollBy(100)

  expect(virtualizer['scrollState']).not.toBeNull()
  expect(virtualizer['scrollState']!.index).toBeNull()

  // Simulate scroll offset reaching the target
  virtualizer.scrollOffset = 100

  rafCallbacks.forEach((cb) => cb(0))

  expect(virtualizer['scrollState']).toBeNull()
})

test('reconcileScroll should bail out after timeout', () => {
  const { rafCallbacks, mockWindow, mockScrollElement, scrollToFn } =
    createMockEnvironment()

  // Make performance.now() return a controllable value
  let fakeTime = 1000
  mockWindow.performance.now = () => fakeTime

  const virtualizer = createVirtualizer(mockScrollElement, scrollToFn)
  virtualizer._willUpdate()

  virtualizer.scrollToIndex(50)

  expect(virtualizer['scrollState']).not.toBeNull()

  // Advance time past the 5s safety valve
  fakeTime = 7000

  // Flush rAF — should trigger timeout bailout
  rafCallbacks.forEach((cb) => cb(0))

  expect(virtualizer['scrollState']).toBeNull()
})

test('cleanup should cancel pending RAF and clear scrollState', () => {
  const { mockWindow, mockScrollElement, scrollToFn } = createMockEnvironment()
  const virtualizer = createVirtualizer(mockScrollElement, scrollToFn)

  virtualizer._willUpdate()
  virtualizer.scrollToIndex(50)

  expect(virtualizer['scrollState']).not.toBeNull()
  expect(virtualizer['rafId']).not.toBeNull()

  const unmount = virtualizer._didMount()
  unmount()

  expect(virtualizer['scrollState']).toBeNull()
  expect(virtualizer['rafId']).toBeNull()
  expect(mockWindow.cancelAnimationFrame).toHaveBeenCalled()
})

test('cancelScroll stops reconciling toward the old target (#1285)', () => {
  const { rafCallbacks, mockWindow, mockScrollElement, scrollToFn } =
    createMockEnvironment()
  const virtualizer = createVirtualizer(mockScrollElement, scrollToFn)

  virtualizer._willUpdate()
  virtualizer.scrollToIndex(50, { align: 'start' })

  expect(virtualizer['scrollState']).not.toBeNull()
  expect(virtualizer['rafId']).not.toBeNull()

  // The user takes over mid-travel.
  virtualizer.cancelScroll()

  expect(virtualizer['scrollState']).toBeNull()
  expect(virtualizer['rafId']).toBeNull()
  expect(mockWindow.cancelAnimationFrame).toHaveBeenCalled()

  // A measurement above the old target would move it; without the cancel,
  // reconcile chases the new target and yanks the viewport back.
  scrollToFn.mockClear()
  virtualizer.resizeItem(10, 200)
  rafCallbacks.forEach((cb) => cb(0))

  expect(scrollToFn).not.toHaveBeenCalled()
})

test('cancelScroll restores size-change compensation after a smooth scroll', () => {
  const { mockScrollElement, scrollToFn } = createMockEnvironment()
  const virtualizer = createVirtualizer(mockScrollElement, scrollToFn)

  virtualizer._willUpdate()
  virtualizer.scrollOffset = 1000
  virtualizer.scrollToIndex(50, { behavior: 'smooth' })
  virtualizer.cancelScroll()
  scrollToFn.mockClear()

  // First measurement of an item above the fold is compensated again; while
  // the smooth scrollState was active it would have been skipped.
  virtualizer.resizeItem(0, 80)

  expect(scrollToFn).toHaveBeenCalledWith(
    1000,
    expect.objectContaining({ adjustments: 30 }),
    virtualizer,
  )
})

test('cancelScroll is a no-op when no scroll is in flight', () => {
  const { rafCallbacks, mockScrollElement, scrollToFn } =
    createMockEnvironment()
  const virtualizer = createVirtualizer(mockScrollElement, scrollToFn)

  virtualizer._willUpdate()
  scrollToFn.mockClear()

  expect(() => virtualizer.cancelScroll()).not.toThrow()
  expect(scrollToFn).not.toHaveBeenCalled()

  // A later scroll command still works normally.
  virtualizer.scrollToOffset(200)
  expect(virtualizer['scrollState']).not.toBeNull()
  virtualizer.scrollOffset = 200
  rafCallbacks.forEach((cb) => cb(0))
  expect(virtualizer['scrollState']).toBeNull()
})

test('reconcileScroll: smooth scroll retargets remain smooth while distance > viewport', () => {
  // When target drifts during a smooth scroll (because newly visible items
  // measured in and shifted positions), the prior behavior snapped to
  // behavior:'auto' on the first retarget. New behavior: keep smooth while
  // we're still more than a viewport away, snap only on final approach.
  const { rafCallbacks, mockScrollElement, scrollToFn } =
    createMockEnvironment()
  const virtualizer = new Virtualizer({
    count: 10000,
    estimateSize: () => 50,
    getScrollElement: () => mockScrollElement,
    scrollToFn,
    observeElementRect: (_inst, cb) => {
      cb({ width: 400, height: 600 })
      return () => {}
    },
    observeElementOffset: (_inst, cb) => {
      cb(0, false)
      return () => {}
    },
  })
  virtualizer._willUpdate()
  scrollToFn.mockClear()

  virtualizer.scrollToIndex(5000, { behavior: 'smooth' })
  // First call: smooth, with our best estimate target
  const firstCall = scrollToFn.mock.calls[0]
  expect(firstCall![1].behavior).toBe('smooth')

  // Simulate a measurement that moved the target. Force resizeItem at a
  // visible-enough position so getOffsetForIndex(5000) returns a different
  // value than what scrollState.lastTargetOffset has.
  virtualizer.resizeItem(0, 80)

  // Now trigger the reconcile RAF
  rafCallbacks.forEach((cb) => cb(0))

  // The reconcile retarget should be smooth (we're far from target).
  const lastCall = scrollToFn.mock.calls[scrollToFn.mock.calls.length - 1]
  expect(lastCall![1].behavior).toBe('smooth')
})

// ─── a write reported again at rest ──────────────────────────────────────────
// With `useScrollendEvent` a write is reported twice: by its scroll event,
// and by `scrollend` at the same position, both before reconcile (the
// fallback reports it again after `isScrollingResetDelay`). The second
// report is the virtualizer's own write, not the user scrolling away.

test('a correction reported again at rest does not cancel a scrollToIndex whose target moved further', () => {
  const { v, el, scroll, frame, settle } = setupHandDrivenScroll()

  // Row 20 ends at the bottom of the viewport: 1050 - 200.
  v.scrollToIndex(20, { align: 'end' })
  scroll(850, true)
  scroll(850, false)
  frame()
  // One ResizeObserver batch: row 10, above the fold, is compensated
  // (850 -> 900); row 18, in view above the target, grows by 100. The target
  // moves to 1000. The correction's `scrollend` used to read as the user
  // scrolling away: the element was neither where the command wrote nor at
  // its fresh target.
  v.resizeItem(10, 100)
  v.resizeItem(18, 150)
  expect(el.scrollTop).toBe(900)
  scroll(900, true)
  scroll(900, false)
  settle()

  expect(el.scrollTop).toBe(1000)
  expect(v.scrollState).toBeNull()
})

test('a clamped write reported again at rest does not cancel scrollToIndex', () => {
  // As `index-shrink` in the command-retire e2e (#1310): rows 0–19 shrink
  // by 30px each before the read-back, and the browser clamps the write of
  // 4500 at the smaller max.
  const { v, el, scroll, settle } = setupHandDrivenScroll()

  v.scrollToIndex(90, { align: 'start' })
  for (let i = 0; i < 20; i++) v.resizeItem(i, 20)
  el.scrollHeight = 4400
  el.scrollTop = 4200
  scroll(4200, true)
  scroll(4200, false)
  settle()

  expect(el.scrollTop).toBe(3900)
  expect(v.scrollState).toBeNull()
})

test('a correction that moves the element off an unmoved target ends the scrollToIndex', () => {
  // A predicate that compensates rows below the target too: the element
  // moves, the target does not. The correction's echo at rest arrives before
  // any frame (as with `scrollend`), so reconcile cannot write the target
  // again, and the command ends there rather than holding until the safety
  // valve.
  const { v, el, scroll, frame } = setupHandDrivenScroll()
  v.shouldAdjustScrollPositionOnItemSizeChange = () => true

  v.scrollToIndex(20, { align: 'start' })
  scroll(1000, true)
  scroll(1000, false)
  frame()
  v.resizeItem(22, 100)
  expect(el.scrollTop).toBe(1050)
  scroll(1050, true)
  scroll(1050, false)

  expect(v.scrollState).toBeNull()
})

// ─── a write after the command's last one ────────────────────────────────────
// Reconcile used to write only a target that moved, so a later write that
// left the element off an unmoved target was never undone, and the command
// ended there with onSettled(false).

test('scrollToIndex lands on its row when a correction for a row in another lane moves the element', async () => {
  const { v, el, scroll, frame, settle } = setupHandDrivenScroll({ lanes: 2 })
  let reached: boolean | undefined

  // Row 41 starts lane 1 at 1000.
  v.scrollToIndex(41, { align: 'start', onSettled: (r) => (reached = r) })
  scroll(1000, true)
  frame()
  // Row 38 (lane 0, 950..1000) is measured 30px taller: the correction moves
  // the element, and row 41 stays where it was.
  v.resizeItem(38, 80)
  expect(el.scrollTop).toBe(1030)
  scroll(1030, true)
  settle()
  await Promise.resolve()

  expect(el.scrollTop).toBe(1000)
  expect(reached).toBe(true)
})

test('scrollToIndex lands on its row when corrections cancel out at the target', async () => {
  const { v, el, scroll, frame, settle } = setupHandDrivenScroll()
  let reached: boolean | undefined

  // Row 20 ends at the bottom of the viewport: 1050 - 200.
  v.scrollToIndex(20, { align: 'end', onSettled: (r) => (reached = r) })
  scroll(850, true)
  frame()
  // Row 10, above the viewport, is 2px shorter and is compensated; row 18,
  // in view, is 2px taller. The target is 850 again, the element at 848.
  v.resizeItem(10, 48)
  v.resizeItem(18, 52)
  expect(el.scrollTop).toBe(848)
  scroll(848, true)
  settle()
  await Promise.resolve()

  expect(el.scrollTop).toBe(850)
  expect(reached).toBe(true)
})

test('a clamp retry recorded before a scrollToIndex retarget does not write over it', async () => {
  const { v, el, scroll, frame, settle } = setupHandDrivenScroll({ lanes: 2 })
  // 50 rows per lane: the list is 2500px, the max 2300.
  el.scrollHeight = 2500
  let reached: boolean | undefined

  // Row 85 starts lane 1 at 2100.
  v.scrollToIndex(85, { align: 'start', onSettled: (r) => (reached = r) })
  scroll(2100, true)
  frame()
  // Rows above the viewport are measured taller before the sizer grows:
  // row 82 (lane 0) by 300, row 83 (lane 1) by 20. The corrections ask for
  // 2420 and the element clamps at 2300; row 85 moves to 2120.
  v.resizeItem(82, 350)
  v.resizeItem(83, 70)
  expect(el.scrollTop).toBe(2300)
  scroll(2300, true)
  frame()
  expect(el.scrollTop).toBe(2120)
  // The sizer grows: the retry of the corrections must not move the element
  // off the row.
  el.scrollHeight = 2800
  v._willUpdate()
  expect(el.scrollTop).toBe(2120)
  settle()
  await Promise.resolve()

  expect(el.scrollTop).toBe(2120)
  expect(reached).toBe(true)
})

// ─── a prepend must not strand a travelling smooth scroll ────────────────────
// The end-anchor prepend sync in _willUpdate writes scrollTop instantly. That
// cancels a smooth scrollToIndex the browser is still animating, and Chromium
// drops a smooth request re-issued in the frame right after that cancel, so
// re-driving from reconcileScroll cannot recover it. While a smooth
// programmatic scroll is travelling, the sync is skipped: its target is
// index-based and recomputes against the new layout, so the animation simply
// continues. Browser coverage: react-virtual e2e/app/test/smooth-prepend.spec.ts.

function createSmoothPrependVirtualizer() {
  const mockWindow = {
    requestAnimationFrame: vi.fn(() => 1),
    cancelAnimationFrame: vi.fn(),
    performance: { now: () => Date.now() },
    ResizeObserver: vi.fn(function () {
      return { observe: vi.fn(), unobserve: vi.fn(), disconnect: vi.fn() }
    }),
  }
  const el = {
    scrollTop: 0,
    scrollLeft: 0,
    scrollWidth: 400,
    scrollHeight: 10000, // 200 x 50
    clientWidth: 400,
    clientHeight: 300,
    offsetWidth: 400,
    offsetHeight: 300,
    ownerDocument: { defaultView: mockWindow },
    scrollTo: vi.fn(),
  } as unknown as HTMLDivElement

  const scrollToFn = vi.fn()
  let scrollCallback: ((offset: number, isScrolling: boolean) => void) | null =
    null
  const messages = Array.from({ length: 200 }, (_, i) => `m-${i}`)
  const v = new Virtualizer<HTMLDivElement, any>({
    count: messages.length,
    estimateSize: () => 50,
    anchorTo: 'end',
    getItemKey: (i) => messages[i]!,
    getScrollElement: () => el,
    scrollToFn,
    observeElementRect: (_inst, cb) => {
      cb({ width: 400, height: 300 })
      return () => {}
    },
    observeElementOffset: (_inst, cb) => {
      scrollCallback = cb
      cb(9700, false)
      return () => {}
    },
  })
  v._willUpdate()
  v.getVirtualItems()
  scrollToFn.mockClear() // drop the mount sync write

  return {
    v,
    scrollToFn,
    scroll: (offset: number, isScrolling = true) => {
      scrollCallback!(offset, isScrolling)
      v.getVirtualItems()
    },
    // 5 messages x 50px land above the reader.
    prepend: () => {
      messages.unshift('m--5', 'm--4', 'm--3', 'm--2', 'm--1')
      ;(el as any).scrollHeight = 10250
      v.setOptions({
        ...v.options,
        count: messages.length,
        getItemKey: (i: number) => messages[i]!,
      })
      v._willUpdate()
    },
  }
}

test('a prepend mid-flight leaves a travelling smooth scrollToIndex alone', () => {
  const { v, scrollToFn, scroll, prepend } = createSmoothPrependVirtualizer()

  v.scrollToIndex(0, { behavior: 'smooth' })
  expect(scrollToFn.mock.calls[0]![0]).toBe(0)
  scroll(3500) // the browser is mid-animation
  scrollToFn.mockClear()

  prepend()

  // No instant scrollTop write that would cancel the animation...
  expect(scrollToFn).not.toHaveBeenCalled()
  // ...and the journey is still live.
  expect(v['scrollState']).toMatchObject({ index: 0, phase: 'smooth' })
})

test('a prepend right after a smooth scroll landed still syncs the anchor', () => {
  const { v, scrollToFn, scroll, prepend } = createSmoothPrependVirtualizer()

  v.scrollToIndex(100, { behavior: 'smooth' })
  const target = scrollToFn.mock.calls[0]![0] as number
  expect(target).toBe(5000)
  // Arrived; reconcileScroll has not retired scrollState yet.
  scroll(target, false)
  scrollToFn.mockClear()

  prepend()

  // The reader's position is preserved: the DOM is synced to the shifted offset.
  expect(scrollToFn.mock.calls.at(-1)?.[0]).toBe(target + 250)
})

// ─── #1257: paddingEnd must not make scrollToIndex(last) overshoot the last item ─────────────
// When paddingEnd > 0, getOffsetForIndex(last, 'end') was returning the raw
// DOM max scroll offset (scrollHeight - clientHeight), which equals
// (content + paddingEnd - clientHeight). This caused scrollToIndex(last) to
// scroll past the rendered end of the last item. The fix uses
// getMaxScrollOffset() - paddingEnd + scrollPaddingEnd (clamped to
// [0, getMaxScrollOffset()]), which with scrollPaddingEnd = 0 equals
// (content - clientHeight) — the offset that keeps the last item flush with
// the bottom of the viewport.

test('#1257: scrollToIndex(last) with paddingEnd keeps the last item flush with the viewport bottom', () => {
  // 5 items × 50px = 250px content, paddingEnd = 80, scrollMargin = 0
  // viewport = 200px → total scrollHeight = 330px (250 + 80)
  // Expected virtual max scroll offset:
  //   getMaxScrollOffset() - paddingEnd = (330 - 200) - 80 = 50
  // Without the fix (using raw scrollHeight - clientHeight):
  //   330 - 200 = 130 → overshoots by 80px (exactly the paddingEnd)
  const mockScrollElement = {
    scrollTop: 0,
    scrollLeft: 0,
    scrollWidth: 200,
    scrollHeight: 330, // 250 (content) + 80 (paddingEnd)
    clientWidth: 200,
    clientHeight: 200,
    offsetWidth: 200,
    offsetHeight: 200,
    ownerDocument: { defaultView: globalThis },
    scrollTo: vi.fn(),
  } as unknown as HTMLDivElement

  const scrollToFn = vi.fn()
  const virtualizer = new Virtualizer({
    count: 5,
    estimateSize: () => 50,
    paddingEnd: 80,
    getScrollElement: () => mockScrollElement,
    scrollToFn,
    observeElementRect: (_instance, cb) => {
      cb({ width: 200, height: 200 })
      return () => {}
    },
    observeElementOffset: (_instance, cb) => {
      cb(0, false)
      return () => {}
    },
  })

  virtualizer._willUpdate()
  scrollToFn.mockClear()

  // Scroll to last item with 'end' alignment
  virtualizer.scrollToIndex(4, { align: 'end' })

  // getMaxScrollOffset() = 330 - 200 = 130; minus paddingEnd(80) = 50
  expect(scrollToFn).toHaveBeenCalledWith(
    50,
    expect.any(Object),
    expect.any(Object),
  )
})

// ─── #1001: getMaxScrollOffset() preserves lane-max for multi-lane layouts ─────────────
// The fix uses getMaxScrollOffset() directly (rather than getTotalSize()), which
// preserves the lane-max behavior added in #1105 (#1001 fix). In multi-lane layouts
// where the last item lives in a shorter lane, getMaxScrollOffset() still absorbs
// DOM extras that aren't in our measurements.

test('#1001: scrollToIndex(last) in a shorter lane uses getMaxScrollOffset() lane-max', () => {
  // 2 lanes: lane 0 = [0] @300px (ends at 300), lane 1 = [1..3] @50px
  // (last item ends at 150). getTotalSize() = 300 (lane-max),
  // getMaxScrollOffset() = 300 - 200 = 100.
  // The fix uses getMaxScrollOffset() - paddingEnd + scrollPaddingEnd = 100 - 0 + 0 = 100.
  // Aligning to the last item's own end would give max(150 - 200, 0) = 0.
  const mockScrollElement = {
    scrollTop: 0,
    scrollLeft: 0,
    scrollWidth: 200,
    scrollHeight: 300,
    clientWidth: 200,
    clientHeight: 200,
    offsetWidth: 200,
    offsetHeight: 200,
    ownerDocument: { defaultView: globalThis },
    scrollTo: vi.fn(),
  } as unknown as HTMLDivElement

  const scrollToFn = vi.fn()
  const virtualizer = new Virtualizer({
    count: 4,
    estimateSize: (index) => (index === 0 ? 300 : 50),
    lanes: 2,
    getScrollElement: () => mockScrollElement,
    scrollToFn,
    observeElementRect: (_instance, cb) => {
      cb({ width: 200, height: 200 })
      return () => {}
    },
    observeElementOffset: (_instance, cb) => {
      cb(0, false)
      return () => {}
    },
  })

  virtualizer._willUpdate()
  scrollToFn.mockClear()

  expect(virtualizer.measurementsCache[3]).toMatchObject({ lane: 1, end: 150 })

  virtualizer.scrollToIndex(3, { align: 'end' })

  // getMaxScrollOffset() = 100; minus paddingEnd(0) = 100
  expect(scrollToFn).toHaveBeenCalledWith(
    100,
    expect.any(Object),
    expect.any(Object),
  )
})

test('scrollToIndex keeps the last item in view when another lane is taller', () => {
  const { v, el, settle } = setupHandDrivenScroll({
    count: 4,
    lanes: 2,
    estimateSize: (i) => (i === 0 ? 600 : 100),
  })
  el.scrollHeight = v.getTotalSize()

  // Item 3 spans 200..300. The bottom of the taller lane shows 400..600.
  v.scrollToIndex(3)
  settle()
  expect(el.scrollTop).toBe(100)

  v.scrollToEnd()
  settle()
  expect(el.scrollTop).toBe(400)
})

test('scrollToIndex preserves DOM padding when the last item ends the tallest lane', () => {
  const { v, el, settle } = setupHandDrivenScroll({
    count: 4,
    lanes: 2,
    estimateSize: (i) => (i === 3 ? 200 : 100),
  })
  // The last item fills the viewport, with 20px before the list (#1001).
  el.scrollHeight = v.getTotalSize() + 20

  v.scrollToIndex(3)
  settle()
  expect(el.scrollTop).toBe(120)
})

// ─── #1459: content after the list is not part of the list end ─────────────
// The DOM max also counts whatever follows the list in the scroll element.
// A footer as tall as the viewport would put the last row above it.
test.each(['end', 'auto'] as const)(
  '#1459: scrollToIndex(last, %s) keeps the last row in view when a footer follows the list',
  async (align) => {
    const onSettled = vi.fn()
    const { v, el, settle } = setupHandDrivenScroll({ count: 21 })
    el.scrollHeight = v.getTotalSize() + 500

    v.scrollToIndex(20, { align, onSettled })
    settle()
    await microtasks()

    // The row spans 1000..1050 and ends at the viewport end; the DOM max
    // is 1350.
    expect(el.scrollTop).toBe(850)
    expect(v.getVirtualItems().map((item) => item.index)).toContain(20)
    expect(onSettled).toHaveBeenCalledTimes(1)
    expect(onSettled).toHaveBeenCalledWith(true)
  },
)

test('#1459: scrollToIndex(last) still reaches the DOM max past content shorter than the viewport', () => {
  const { v, el, settle } = setupHandDrivenScroll({ count: 21 })
  // Could as well be padding or a header before the list (#1001).
  el.scrollHeight = v.getTotalSize() + 100

  v.scrollToIndex(20, { align: 'end' })
  settle()
  expect(el.scrollTop).toBe(950)
})

test('#1459: scrollToIndex(last) keeps the last row in view when a footer follows a shorter lane', () => {
  const { v, el, settle } = setupHandDrivenScroll({
    count: 4,
    lanes: 2,
    estimateSize: (i) => (i === 0 ? 600 : 100),
  })
  el.scrollHeight = v.getTotalSize() + 500

  // Item 3 spans 200..300.
  v.scrollToIndex(3, { align: 'end' })
  settle()
  expect(el.scrollTop).toBe(100)
})

test.each([
  ['a one-row list', { count: 1 }, 0, 0],
  ['scrollMargin', { count: 21, scrollMargin: 300 }, 20, 1150],
  ['paddingEnd', { count: 21, paddingEnd: 40 }, 20, 850],
  ['scrollPaddingEnd', { count: 21, scrollPaddingEnd: 30 }, 20, 880],
  [
    'a last row taller than the viewport',
    { count: 21, estimateSize: (i: number) => (i === 20 ? 300 : 50) },
    20,
    1100,
  ],
] as const)(
  '#1459: scrollToIndex(last, end) keeps the last row in view past a footer with %s',
  (_name, options, index, expected) => {
    const { v, el, settle } = setupHandDrivenScroll(options)
    el.scrollHeight = v.getTotalSize() + (options.scrollMargin ?? 0) + 500

    v.scrollToIndex(index, { align: 'end' })
    settle()
    expect(el.scrollTop).toBe(expected)
    expect(v.scrollState).toBeNull()
  },
)

test('#1459: the footer bound is the row end at the viewport start, less scrollPaddingStart', () => {
  const at = (footer: number, scrollPaddingStart = 0) => {
    const { v, el, settle } = setupHandDrivenScroll({
      count: 21,
      scrollPaddingStart,
    })
    el.scrollHeight = v.getTotalSize() + footer
    v.scrollToIndex(20, { align: 'end' })
    settle()
    return el.scrollTop
  }
  // One pixel of the row in view: still the DOM max (#1001).
  expect(at(199)).toBe(1049)
  expect(at(200)).toBe(850)
  // A row under a 60px sticky header counts as out of view.
  expect(at(139, 60)).toBe(989)
  expect(at(140, 60)).toBe(850)
})

test('#1459: a repeated auto scrollToIndex(last) stays on the row, and scrollToEnd still reaches the DOM max', () => {
  const { v, el, settle } = setupHandDrivenScroll({ count: 21 })
  el.scrollHeight = v.getTotalSize() + 500

  v.scrollToIndex(20)
  settle()
  expect(el.scrollTop).toBe(850)
  v.scrollToIndex(20)
  settle()
  expect(el.scrollTop).toBe(850)

  v.scrollToEnd()
  settle()
  expect(el.scrollTop).toBe(1350)
  expect(v.isAtEnd()).toBe(true)

  // From inside the footer the row is above the viewport: start-aligned.
  v.scrollToIndex(20)
  settle()
  expect(el.scrollTop).toBe(1000)
})

test('#1459: the last row growing in flight keeps its own end as the target', async () => {
  const onSettled = vi.fn()
  const { v, el, settle } = setupHandDrivenScroll({ count: 21 })
  el.scrollHeight = v.getTotalSize() + 500

  v.scrollToIndex(20, { align: 'end', onSettled })
  v.resizeItem(20, 120)
  el.scrollHeight = v.getTotalSize() + 500
  settle()
  await microtasks()

  expect(el.scrollTop).toBe(920)
  expect(onSettled).toHaveBeenCalledTimes(1)
  expect(onSettled).toHaveBeenCalledWith(true)
})

// ─── #1257: paddingEnd=0 is a no-op ─────────────
test('#1257: scrollToIndex(last) with paddingEnd=0 uses getMaxScrollOffset() unchanged', () => {
  const mockScrollElement = {
    scrollTop: 0,
    scrollLeft: 0,
    scrollWidth: 200,
    scrollHeight: 250, // 5 × 50px content, no paddingEnd
    clientWidth: 200,
    clientHeight: 200,
    offsetWidth: 200,
    offsetHeight: 200,
    ownerDocument: { defaultView: globalThis },
    scrollTo: vi.fn(),
  } as unknown as HTMLDivElement

  const scrollToFn = vi.fn()
  const virtualizer = new Virtualizer({
    count: 5,
    estimateSize: () => 50,
    paddingEnd: 0,
    getScrollElement: () => mockScrollElement,
    scrollToFn,
    observeElementRect: (_instance, cb) => {
      cb({ width: 200, height: 200 })
      return () => {}
    },
    observeElementOffset: (_instance, cb) => {
      cb(0, false)
      return () => {}
    },
  })

  virtualizer._willUpdate()
  scrollToFn.mockClear()

  virtualizer.scrollToIndex(4, { align: 'end' })

  // getMaxScrollOffset() = 250 - 200 = 50; minus paddingEnd(0) = 50
  expect(scrollToFn).toHaveBeenCalledWith(
    50,
    expect.any(Object),
    expect.any(Object),
  )
})

// The viewport is 200px and item 10 spans 500..550, so its center is 525.
test.each([
  ['no scroll padding', {}, 425],
  ['scrollPaddingStart', { scrollPaddingStart: 60 }, 395],
  ['scrollPaddingEnd', { scrollPaddingEnd: 40 }, 445],
  ['both', { scrollPaddingStart: 60, scrollPaddingEnd: 40 }, 415],
  ['overlapping', { scrollPaddingStart: 60, scrollPaddingEnd: 300 }, 465],
] as const)(
  'scrollToIndex with center aligns to the middle of the area left by %s',
  (_name, options, expected) => {
    const { v, el, settle } = setupHandDrivenScroll({ count: 21, ...options })

    v.scrollToIndex(10, { align: 'center' })
    settle()
    expect(el.scrollTop).toBe(expected)
  },
)

// ─── #1257: scrollPaddingEnd still applies to the last item ─────────────
// A sticky footer is usually reserved with paddingEnd and kept clear with
// scrollPaddingEnd. The last item must end above the footer, like any other
// end-aligned item.
test('#1257: scrollToIndex(last) with paddingEnd and scrollPaddingEnd keeps the last item above the footer', () => {
  const mockScrollElement = {
    scrollTop: 0,
    scrollLeft: 0,
    scrollWidth: 200,
    scrollHeight: 310, // 250 (content) + 60 (paddingEnd)
    clientWidth: 200,
    clientHeight: 200,
    offsetWidth: 200,
    offsetHeight: 200,
    ownerDocument: { defaultView: globalThis },
    scrollTo: vi.fn(),
  } as unknown as HTMLDivElement

  const scrollToFn = vi.fn()
  const virtualizer = new Virtualizer({
    count: 5,
    estimateSize: () => 50,
    paddingEnd: 60,
    scrollPaddingEnd: 40,
    getScrollElement: () => mockScrollElement,
    scrollToFn,
    observeElementRect: (_instance, cb) => {
      cb({ width: 200, height: 200 })
      return () => {}
    },
    observeElementOffset: (_instance, cb) => {
      cb(0, false)
      return () => {}
    },
  })

  virtualizer._willUpdate()
  scrollToFn.mockClear()

  virtualizer.scrollToIndex(4, { align: 'end' })

  // item.end(250) + scrollPaddingEnd(40) - viewport(200) = 90, below
  // getMaxScrollOffset() = 110 (main used 110, paddingEnd alone gives 50)
  expect(scrollToFn).toHaveBeenCalledWith(
    90,
    expect.any(Object),
    expect.any(Object),
  )

  scrollToFn.mockClear()
  virtualizer.scrollToIndex(3, { align: 'end' })

  // The item before it lands the same way: 200 + 40 - 200 = 40
  expect(scrollToFn).toHaveBeenCalledWith(
    40,
    expect.any(Object),
    expect.any(Object),
  )
})

// ─── #1257: scrollToEnd() still reaches the DOM bottom ─────────────
// scrollToEnd() must include paddingEnd so isAtEnd() holds afterwards
// (followOnAppend and "jump to latest" UI rely on it), even though
// scrollToIndex(last, 'end') now stops at the last item.
test('#1257: scrollToEnd() with paddingEnd scrolls to getMaxScrollOffset()', () => {
  const mockScrollElement = {
    scrollTop: 0,
    scrollLeft: 0,
    scrollWidth: 200,
    scrollHeight: 310, // 250 (content) + 60 (paddingEnd)
    clientWidth: 200,
    clientHeight: 200,
    offsetWidth: 200,
    offsetHeight: 200,
    ownerDocument: { defaultView: globalThis },
    scrollTo: vi.fn(),
  } as unknown as HTMLDivElement

  const scrollToFn = vi.fn()
  const virtualizer = new Virtualizer({
    count: 5,
    estimateSize: () => 50,
    paddingEnd: 60,
    getScrollElement: () => mockScrollElement,
    scrollToFn,
    observeElementRect: (_instance, cb) => {
      cb({ width: 200, height: 200 })
      return () => {}
    },
    observeElementOffset: (_instance, cb) => {
      cb(0, false)
      return () => {}
    },
  })

  virtualizer._willUpdate()
  scrollToFn.mockClear()

  virtualizer.scrollToEnd()

  // getMaxScrollOffset() = 310 - 200 = 110, paddingEnd included
  expect(scrollToFn).toHaveBeenCalledWith(
    110,
    expect.any(Object),
    expect.any(Object),
  )
})

// 100 rows estimated at 50px in a 200px viewport. scrollToFn writes the
// element and clamps like a browser; scroll events are delivered by hand, so a
// test can resize between a programmatic write and its read-back.
function setupHandDrivenScroll(
  extra: Partial<VirtualizerOptions<any, any>> = {},
) {
  const rafCallbacks: Array<FrameRequestCallback> = []
  const mockWindow = {
    requestAnimationFrame: (cb: FrameRequestCallback) => rafCallbacks.push(cb),
    cancelAnimationFrame: () => {},
  }
  const el = {
    scrollTop: 0,
    scrollLeft: 0,
    scrollHeight: 5000,
    clientHeight: 200,
    offsetHeight: 200,
    ownerDocument: { defaultView: mockWindow },
  }
  let scrollCallback: ((offset: number, isScrolling: boolean) => void) | null =
    null
  // Like iOS during a touch: drop programmatic writes on the floor.
  const browser = { ignoreWrites: false }
  const v = new Virtualizer({
    count: 100,
    estimateSize: () => 50,
    getScrollElement: () => el as any,
    scrollToFn: (offset, { adjustments = 0 }) => {
      if (browser.ignoreWrites) return
      el.scrollTop = Math.max(
        0,
        Math.min(offset + adjustments, el.scrollHeight - el.clientHeight),
      )
    },
    observeElementRect: (_inst, cb) => {
      cb({ width: 400, height: 200 })
      return () => {}
    },
    observeElementOffset: (_inst, cb) => {
      scrollCallback = cb
      cb(0, false)
      return () => {}
    },
    ...extra,
  })
  v._willUpdate()
  v['getMeasurements']()
  const scroll = (offset: number, isScrolling: boolean) =>
    scrollCallback!(offset, isScrolling)
  const frame = () => rafCallbacks.splice(0).forEach((cb) => cb(0))
  const settle = () => {
    for (let i = 0; i < 10 && rafCallbacks.length > 0; i++) {
      frame()
      scroll(el.scrollTop, true)
    }
    scroll(el.scrollTop, false)
  }
  // Runs frames without scroll events, as a browser does when a write leaves
  // the element where it was.
  const frames = (n = 10) => {
    for (let i = 0; i < n && rafCallbacks.length > 0; i++) {
      rafCallbacks.splice(0).forEach((cb) => cb(0))
    }
  }
  return { v, el, scroll, frame, settle, frames, browser }
}

test('a resize before the read-back of a scrollToIndex write is left to reconcile', () => {
  // Scrolling up from 2000 to row 20 (1000), row 30 grows before the scroll
  // event reports 1000. Compensating it against the stale 2000 used to write
  // 2050, and reconcile (target unchanged) never rewrote it until the 5s
  // safety valve.
  const { v, el, scroll, settle } = setupHandDrivenScroll()
  el.scrollTop = 2000
  scroll(2000, false)

  v.scrollToIndex(20, { align: 'start' })
  expect(el.scrollTop).toBe(1000)
  v.resizeItem(30, 100)
  expect(el.scrollTop).toBe(1000)
  settle()

  expect(el.scrollTop).toBe(1000)
  expect(v.scrollState).toBeNull()
})

test('a resize above the target before the read-back is picked up by reconcile', () => {
  const { v, el, scroll, settle } = setupHandDrivenScroll()
  el.scrollTop = 2000
  scroll(2000, false)

  v.scrollToIndex(20, { align: 'start' })
  v.resizeItem(10, 100)
  // No compensation write before the read-back...
  expect(el.scrollTop).toBe(1000)
  settle()
  // ...reconcile retargets to the row's new start.
  expect(el.scrollTop).toBe(1050)
  expect(v.scrollState).toBeNull()
})

test('a lane growing before the sizer commits keeps scrollToIndex(last) on the item', () => {
  // Item 0 grows from 450 to 600 before the sizer commits, so the DOM max is
  // still 250 while the taller lane ends at 600. Subtracting that lane gap
  // from the stale max landed at 0 and retired there, with item 3 (200..300)
  // below the viewport.
  const { v, el, settle } = setupHandDrivenScroll({
    count: 4,
    lanes: 2,
    estimateSize: (i) => (i === 0 ? 450 : 100),
  })
  el.scrollHeight = 450

  v.resizeItem(0, 600)
  v.scrollToIndex(3)
  settle()
  expect(el.scrollTop).toBe(100)
  expect(v.scrollState).toBeNull()

  // The sizer commits and nothing moves.
  el.scrollHeight = 600
  settle()
  expect(el.scrollTop).toBe(100)
})

test('rows at the old position measured during scrollToEnd do not push it off the end', () => {
  // scrollToEnd writes 4800, but until the read-back the rendered rows are
  // the ones at the top. They measure 20px smaller each; compensating them
  // against the written offset would walk the view up from the end while
  // the end target (the DOM max, sizer not re-rendered) stays put.
  const { v, el, settle } = setupHandDrivenScroll()

  v.scrollToEnd()
  expect(el.scrollTop).toBe(4800)
  for (let i = 0; i < 5; i++) v.resizeItem(i, 30)
  expect(el.scrollTop).toBe(4800)
  settle()

  expect(el.scrollTop).toBe(4800)
  expect(v.scrollState).toBeNull()
})

test('scrollBy right after a scrollToIndex builds on the written offset', () => {
  const { v, el, settle } = setupHandDrivenScroll()

  v.scrollToIndex(20, { align: 'start' })
  v.scrollBy(100)
  settle()

  expect(el.scrollTop).toBe(1100)
})

test('scrollBy after the user scrolled builds on the user position, not an old write', () => {
  const { v, el, scroll, settle } = setupHandDrivenScroll()

  v.scrollToIndex(20, { align: 'start' })
  scroll(el.scrollTop, false) // read-back of 1000
  el.scrollTop = 1300
  scroll(1300, false) // the user moved on
  v.scrollBy(100)
  settle()

  expect(el.scrollTop).toBe(1400)
})

test('scrollBy during a smooth scroll builds on the current position', () => {
  // The element is still travelling, so the destination isn't where it is.
  const { v, el, settle } = setupHandDrivenScroll()

  v.scrollToIndex(20, { align: 'start', behavior: 'smooth' })
  v.scrollBy(100)
  settle()

  expect(el.scrollTop).toBe(100)
})

test('an anchorTo end list scrolled up by scrollToIndex is not pinned back by a resize before the read-back', () => {
  // At the end, scrollToIndex(20) writes 1000. The last row grows before the
  // read-back; against the stale offset the list still looks pinned, and the
  // end-anchoring compensation used to write 4850 over the index scroll.
  const { v, el, scroll, settle } = setupHandDrivenScroll({ anchorTo: 'end' })
  el.scrollTop = 4800
  scroll(4800, false)

  v.scrollToIndex(20, { align: 'start' })
  v.resizeItem(99, 100)
  settle()

  expect(el.scrollTop).toBe(1000)
  expect(v.scrollState).toBeNull()
})

test('scrollBy past the end does not leave the next scrollBy building on an unreachable offset', () => {
  // A write the browser clamps to where the element already is fires no
  // scroll event, so nothing reads it back.
  const { v, el, scroll, frames } = setupHandDrivenScroll()
  el.scrollTop = 4800
  scroll(4800, false)

  v.scrollBy(100)
  frames()
  expect(el.scrollTop).toBe(4800)
  v.scrollBy(-100)

  expect(el.scrollTop).toBe(4700)
})

// ─── #1307 step 5: an offset target follows the corrections made after its
// read-back, and a prepend before a command's read-back is left to reconcile

test('scrollToOffset: a row above growing after the read-back moves the target with it, and the command retires', () => {
  // The compensation moved the element to 2050 while the target stayed 2000:
  // reconcile saw neither a moved target nor a reached one and kept running
  // until the 5s safety valve.
  const { v, el, scroll, settle } = setupHandDrivenScroll()

  v.scrollToOffset(2000)
  scroll(2000, true)
  v.resizeItem(10, 100)
  expect(el.scrollTop).toBe(2050)
  settle()

  expect(el.scrollTop).toBe(2050)
  expect(v.scrollState).toBeNull()
})

test('scrollBy: a row above growing after the read-back moves the target with it, and the command retires', () => {
  const { v, el, scroll, settle } = setupHandDrivenScroll()
  el.scrollTop = 1500
  scroll(1500, false)

  v.scrollBy(500)
  scroll(2000, true)
  v.resizeItem(10, 100)
  expect(el.scrollTop).toBe(2050)
  settle()

  expect(el.scrollTop).toBe(2050)
  expect(v.scrollState).toBeNull()
})

test('scrollToOffset: a prepend after the read-back moves the target with the anchor sync, and the command retires', () => {
  const { v, el, scroll, settle } = setupHandDrivenScroll({
    anchorTo: 'end',
    getItemKey: (i) => i,
  })

  v.scrollToOffset(2000)
  scroll(2000, true)
  v.setOptions({ ...v.options, count: 112, getItemKey: (i) => i - 12 })
  v._willUpdate()
  expect(el.scrollTop).toBe(2600)
  settle()

  expect(el.scrollTop).toBe(2600)
  expect(v.scrollState).toBeNull()
})

test('scrollToIndex: a prepend after a correction keeps the reader on its rows', () => {
  // Row 10 grows once reconcile has seen the command at its target: the
  // correction moves the viewport and the target together, off where the
  // command wrote. The anchor still ends the command, as its index now names
  // other rows: reconcile must not take the reader to row 20 of the new
  // list (old row 8) before any report at rest.
  const { v, el, scroll, frame } = setupHandDrivenScroll({
    anchorTo: 'end',
    getItemKey: (i) => i,
  })

  v.scrollToIndex(20, { align: 'start' })
  scroll(1000, true)
  scroll(1000, false)
  frame()
  v.resizeItem(10, 100)
  expect(el.scrollTop).toBe(1050)
  el.scrollHeight = 5650
  v.setOptions({ ...v.options, count: 112, getItemKey: (i) => i - 12 })
  v._willUpdate()
  expect(el.scrollTop).toBe(1650)
  scroll(1650, true)
  frame()
  // Old row 3, above the fold, grows.
  v.resizeItem(15, 100)
  frame()

  expect(el.scrollTop).toBe(1700)
})

test('scrollToEnd: a prepend after the read-back keeps the command following the end', () => {
  // The anchor ends an index command that had landed, as its index now names
  // other rows; an end target is still the end.
  const { v, el, scroll, frame, settle } = setupHandDrivenScroll({
    anchorTo: 'end',
    getItemKey: (i) => i,
  })

  v.scrollToEnd()
  scroll(4800, true)
  scroll(4800, false)
  frame()
  el.scrollHeight = 5600
  v.setOptions({ ...v.options, count: 112, getItemKey: (i) => i - 12 })
  v._willUpdate()
  expect(el.scrollTop).toBe(5400)
  scroll(5400, true)
  scroll(5400, false)
  // A toolbar takes 75px from the viewport before reconcile.
  el.clientHeight = 125
  settle()

  expect(el.scrollTop).toBe(5475)
  expect(v.scrollState).toBeNull()
})

test('scrollToOffset: a prepend held by a bounce before the commit moves the target with it', () => {
  // At the max (4800). The options change finds the element writable, a
  // bounce past the max lands before the commit, and `_willUpdate` holds
  // the prepend instead; the target follows there too, so the command
  // retires once the hold lands.
  const { v, el, scroll, settle } = setupHandDrivenScroll({
    anchorTo: 'end',
    getItemKey: (i) => i,
  })

  v.scrollToOffset(4800)
  scroll(4800, true)
  v.setOptions({ ...v.options, count: 112, getItemKey: (i) => i - 12 })
  el.scrollTop = 4810
  scroll(4810, true)
  v._willUpdate()
  expect(el.scrollTop).toBe(4810)
  // The bounce returns; the sizer has grown by the prepend.
  el.scrollHeight = 5600
  el.scrollTop = 4800
  scroll(4800, true)
  expect(el.scrollTop).toBe(5400)
  settle()

  expect(el.scrollTop).toBe(5400)
  expect(v.scrollState).toBeNull()
})

test('scrollToOffset: a prepend held by a bounce before the options change moves the target with it', () => {
  // As above, but the bounce lands first, so `setOptions` itself holds the
  // prepend. The target stayed 4800 and reconcile ran until the safety valve.
  const { v, el, scroll, settle } = setupHandDrivenScroll({
    anchorTo: 'end',
    getItemKey: (i) => i,
  })

  v.scrollToOffset(4800)
  scroll(4800, true)
  el.scrollTop = 4810
  scroll(4810, true)
  v.setOptions({ ...v.options, count: 112, getItemKey: (i) => i - 12 })
  v._willUpdate()
  expect(el.scrollTop).toBe(4810)
  el.scrollHeight = 5600
  el.scrollTop = 4800
  scroll(4800, true)
  expect(el.scrollTop).toBe(5400)
  settle()

  expect(el.scrollTop).toBe(5400)
  expect(v.scrollState).toBeNull()
})

test('a prepend before the read-back of a scrollToIndex write is left to reconcile', () => {
  // scrollToIndex(20) wrote 1000 while `scrollOffset` still holds 2000. The
  // anchor sync used to write the stale offset plus the prepend (2600) over
  // the command, and reconcile (index target unchanged at 1000) never wrote
  // again until the safety valve.
  const { v, el, scroll, settle } = setupHandDrivenScroll({
    anchorTo: 'end',
    getItemKey: (i) => i,
  })
  el.scrollTop = 2000
  scroll(2000, false)

  v.scrollToIndex(20, { align: 'start' })
  expect(el.scrollTop).toBe(1000)
  v.setOptions({ ...v.options, count: 112, getItemKey: (i) => i - 12 })
  v._willUpdate()
  // No anchor write before the read-back...
  expect(el.scrollTop).toBe(1000)
  scroll(1000, true)
  settle()
  // ...the index scroll lands on index 20 of the new list.
  expect(el.scrollTop).toBe(1000)
  expect(v.scrollState).toBeNull()
})

test('a prepend before the read-back of a scrollToOffset write is left to reconcile', () => {
  const { v, el, scroll, settle } = setupHandDrivenScroll({
    anchorTo: 'end',
    getItemKey: (i) => i,
  })
  el.scrollTop = 2000
  scroll(2000, false)

  v.scrollToOffset(1000)
  v.setOptions({ ...v.options, count: 112, getItemKey: (i) => i - 12 })
  v._willUpdate()
  expect(el.scrollTop).toBe(1000)
  scroll(1000, true)
  settle()

  expect(el.scrollTop).toBe(1000)
  expect(v.scrollState).toBeNull()
})

test('scrollBy past the start does not leave the next scrollBy building on an unreachable offset', () => {
  const { v, el, frames } = setupHandDrivenScroll()

  v.scrollBy(-100)
  frames()
  expect(el.scrollTop).toBe(0)
  v.scrollBy(100)

  expect(el.scrollTop).toBe(100)
})

test('scrollBy after the safety valve dropped an ignored write builds on the real position', () => {
  const { v, el, scroll, frames, browser } = setupHandDrivenScroll()
  el.scrollTop = 2000
  scroll(2000, false)
  let now = 0
  v['now'] = () => now

  browser.ignoreWrites = true
  v.scrollToIndex(20, { align: 'start' })
  now = 6000
  frames()
  expect(v.scrollState).toBeNull()
  browser.ignoreWrites = false
  v.scrollBy(100)

  expect(el.scrollTop).toBe(2100)
})

test('scrollBy after cancelScroll dropped an ignored write builds on the real position', () => {
  const { v, el, scroll, browser } = setupHandDrivenScroll()
  el.scrollTop = 2000
  scroll(2000, false)

  browser.ignoreWrites = true
  v.scrollToIndex(20, { align: 'start' })
  v.cancelScroll()
  browser.ignoreWrites = false
  v.scrollBy(100)

  expect(el.scrollTop).toBe(2100)
})

test('a smooth scrollToIndex switched to auto near the end is not cancelled by a late animation event', () => {
  // Reconcile switches a smooth scroll to 'auto' for the final approach when
  // the target moves within a viewport. WebKit can still deliver a scroll
  // event from the smooth animation after that instant write; it is not the
  // user and must not end the scroll.
  const { v, el, scroll, frame, settle } = setupHandDrivenScroll()

  v.scrollToIndex(50, { align: 'start', behavior: 'smooth' })
  el.scrollTop = 2450 // the animation is almost there
  scroll(2450, true)
  v.resizeItem(10, 100) // the target moves to 2550, within a viewport
  frame() // reconcile switches to 'auto' and writes 2550
  expect(el.scrollTop).toBe(2550)

  el.scrollTop = 2470 // a late event from the smooth animation
  scroll(2470, true)
  expect(v.scrollState).not.toBeNull()

  el.scrollTop = 2550
  scroll(2550, true)
  settle()
  expect(el.scrollTop).toBe(2550)
  expect(v.scrollState).toBeNull()
})

test('a scrollToIndex write clamped by a sizer that shrank below it still reaches the fresh target', () => {
  // The sizer re-renders before the scroll event reports the write (a
  // same-task render after the command). Rows above the target shrink by
  // 600px, so the max drops from 4800 to 4200 and the target from 4500 to
  // 3900. The read-back at the new max is our write, clamped: it used to
  // read as a user scroll and the index scroll stopped at 4200.
  const { v, el, scroll, settle } = setupHandDrivenScroll()

  v.scrollToIndex(90, { align: 'start' })
  expect(el.scrollTop).toBe(4500)
  for (let i = 0; i < 20; i++) v.resizeItem(i, 20)
  // The re-render that shrinks the sizer also rebuilds the measurements.
  v.getVirtualItems()
  el.scrollHeight = 4400
  el.scrollTop = 4200
  scroll(4200, true)
  settle()

  expect(el.scrollTop).toBe(3900)
  expect(v.scrollState).toBeNull()
})

test('a user scroll to the max while a write above it is pending is still the user', () => {
  // The clamped read-back is only a read-back when the pending write sits
  // past the max. A write within the range that the user overtakes to the
  // bottom reads as the user's and retires the command.
  const { v, el, scroll, frame, settle } = setupHandDrivenScroll()

  v.scrollToIndex(20, { align: 'start' })
  expect(el.scrollTop).toBe(1000)
  el.scrollTop = 4800
  scroll(4800, true)
  // A row above grows while the user is still scrolling: a command still
  // alive would retarget to 1050 and pull the user back.
  v.resizeItem(5, 100)
  frame()
  expect(el.scrollTop).toBe(4800)
  settle()

  expect(el.scrollTop).toBe(4800)
  expect(v.scrollState).toBeNull()
})

test('a write to a scroll element that went away is not adopted by the next one', () => {
  // A write is matched to its read-back within 1.5px. After the element is
  // swapped (or the virtualizer disabled), the old write is never read back,
  // so the new element's first report is taken as it is.
  const mk = (top: number) => ({
    scrollTop: top,
    scrollLeft: 0,
    scrollHeight: 5000,
    clientHeight: 200,
    offsetHeight: 200,
  })
  let el = mk(0)
  const v = new Virtualizer({
    count: 100,
    estimateSize: () => 50,
    getScrollElement: () => el as any,
    scrollToFn: () => {},
    observeElementRect: (_inst, cb) => {
      cb({ width: 400, height: 200 })
      return () => {}
    },
    observeElementOffset: (_inst, cb) => {
      cb(el.scrollTop, false)
      return () => {}
    },
  })
  v._willUpdate()
  v['getMeasurements']()

  v.scrollToOffset(1000.5) // written, never read back on the old element
  el = mk(1001)
  v._willUpdate()

  expect(v.scrollOffset).toBe(1001)
})

test('an explicit scroll cancels a pending anchor before layout commit', () => {
  const { v, el, scroll } = setupHandDrivenScroll({
    anchorTo: 'end',
    getItemKey: (i) => i,
  })

  el.scrollTop = 2000
  scroll(2000, false)
  v.setOptions({ ...v.options, count: 112, getItemKey: (i) => i - 12 })

  v.scrollToOffset(100)
  v._willUpdate()
  expect(el.scrollTop).toBe(100)
})

test('an explicit scroll cancels a pending clamped retry', () => {
  const { v, el, scroll } = setupHandDrivenScroll()

  el.scrollTop = 4800
  scroll(4800, false)
  v.resizeItem(0, 100)
  v.scrollToOffset(100)

  el.scrollHeight = 5050
  v._willUpdate()
  expect(el.scrollTop).toBe(100)
})

test('scrollToIndex aims its first write at a size changed since the last render', () => {
  const { v, el } = setupHandDrivenScroll()

  // Item 0 is at the fold, so growing it does not move the scroll position.
  v.resizeItem(0, 200)
  v.scrollToIndex(10, { align: 'start' })

  expect(el.scrollTop).toBe(650)
})

test('scrollToIndex reaches an index added since the last render', () => {
  const { v, el } = setupHandDrivenScroll()
  el.scrollHeight = 6000

  v.setOptions({ ...v.options, count: 120 })
  v.scrollToIndex(110, { align: 'start' })

  expect(el.scrollTop).toBe(5500)
})

test('scrollToIndex reaches an index added since the last render once the sizer grows', () => {
  const { v, el, scroll, settle } = setupHandDrivenScroll()

  v.setOptions({ ...v.options, count: 120 })
  v.scrollToIndex(110, { align: 'start' })
  // The sizer still holds the old 100 rows, so the write stops at its max.
  expect(el.scrollTop).toBe(4800)
  scroll(4800, true)
  el.scrollHeight = 6000
  v._willUpdate()
  settle()

  expect(el.scrollTop).toBe(5500)
  expect(v.scrollState).toBeNull()
})

// A dir="rtl" horizontal scroller as browsers implement it: scrollLeft is 0 at
// the start (the right edge) and negative towards the end, and a write outside
// [-(scrollWidth - clientWidth), 0] is clamped. The scroll event arrives in
// the next frame.
function setupRtlScroller() {
  const rafCallbacks: Array<FrameRequestCallback> = []
  const mockWindow = {
    requestAnimationFrame: (cb: FrameRequestCallback) => rafCallbacks.push(cb),
    cancelAnimationFrame: () => {},
    setTimeout: () => 0,
    clearTimeout: () => {},
  }
  const el = makeMockScrollElement({
    scrollTop: 0,
    scrollLeft: 0,
    scrollWidth: 10000,
    clientWidth: 500,
    scrollHeight: 120,
    clientHeight: 120,
    offsetWidth: 500,
    offsetHeight: 120,
    ownerDocument: { defaultView: mockWindow },
  })
  el.scrollTo = ({ left }: ScrollToOptions) => {
    el.scrollLeft = Math.min(
      0,
      Math.max(left!, el.clientWidth - el.scrollWidth),
    )
    rafCallbacks.push(() => el._dispatch('scroll'))
  }
  const v = new Virtualizer<HTMLDivElement, HTMLDivElement>({
    count: 100,
    horizontal: true,
    isRtl: true,
    estimateSize: () => 100,
    getScrollElement: () => el,
    scrollToFn: elementScroll,
    observeElementRect: (_inst, cb) => {
      cb({ width: 500, height: 120 })
      return () => {}
    },
    observeElementOffset,
  })
  v._willUpdate()
  v.getVirtualItems()
  const settle = () => {
    for (let i = 0; i < 10 && rafCallbacks.length > 0; i++) {
      rafCallbacks.splice(0).forEach((cb) => cb(0))
    }
  }
  return { v, el, settle }
}

test.each([
  {
    command: 'scrollToIndex',
    run: (v: Virtualizer<any, any>) => v.scrollToIndex(50, { align: 'start' }),
  },
  {
    command: 'scrollToOffset',
    run: (v: Virtualizer<any, any>) => v.scrollToOffset(5000),
  },
  { command: 'scrollBy', run: (v: Virtualizer<any, any>) => v.scrollBy(5000) },
])(
  'isRtl: $command moves a horizontal element with the default elementScroll',
  ({ run }) => {
    const { v, el, settle } = setupRtlScroller()

    run(v)
    settle()

    expect(el.scrollLeft).toBe(-5000)
    expect(v.scrollOffset).toBe(5000)
    expect(v.getVirtualItems()[0]!.index).toBeLessThanOrEqual(50)
    expect(v.getVirtualItems().at(-1)!.index).toBeGreaterThanOrEqual(54)
  },
)

test('a correction clamped at the top during a command is not left waiting for a scroll event', () => {
  // Three rows estimated at 100px in a 400px viewport, anchored to the end:
  // the list fits, so it is at the end at offset 0. A row measuring smaller
  // keeps the end pinned with a write to -8, which the browser clamps to 0
  // from an element already there, so no scroll event reports it.
  const { v, el } = setupHandDrivenScroll({
    count: 3,
    estimateSize: () => 100,
    anchorTo: 'end',
    observeElementRect: (_inst, cb) => {
      cb({ width: 400, height: 400 })
      return () => {}
    },
  })
  el.clientHeight = 400
  el.scrollHeight = 400

  v.scrollToIndex(2, { align: 'end' })
  expect(el.scrollTop).toBe(0)
  expect(v['_awaitingCommandReadBack']()).toBe(false)

  v.resizeItem(0, 92)
  expect(el.scrollTop).toBe(0)
  expect(v.scrollOffset).toBe(0)
  // The recorded write matches the clamp, so it does not read as one the
  // element has yet to report.
  expect(v['_awaitingCommandReadBack']()).toBe(false)
})

test('an offset command in flight when a correction is clamped at the top still retires', () => {
  // As above, with a `scrollToOffset(0)` in flight: the correction moves the
  // command's target with it, to -8. Left there, reconcile waits at 0 for a
  // position the element cannot reach.
  const { v, el, frames } = setupHandDrivenScroll({
    count: 3,
    estimateSize: () => 100,
    anchorTo: 'end',
    observeElementRect: (_inst, cb) => {
      cb({ width: 400, height: 400 })
      return () => {}
    },
  })
  el.clientHeight = 400
  el.scrollHeight = 400

  v.scrollToOffset(0)
  v.resizeItem(0, 92)
  expect(v['scrollState']).toMatchObject({ index: null, lastTargetOffset: 0 })
  frames(2)

  expect(el.scrollTop).toBe(0)
  expect(v.scrollOffset).toBe(0)
  expect(v['scrollState']).toBeNull()
})

test('a correction on a list that fits its viewport is adopted as 0, with a notify', () => {
  // Three rows estimated at 100px in a 400px viewport, anchored to the end.
  // The last row grows by 24px: the end stays pinned with a write to 24,
  // which the browser clamps to 0 from an element already there, so no
  // scroll event reports it and the sizer never grows past the viewport.
  const onChange = vi.fn()
  const { v, el } = setupHandDrivenScroll({
    onChange,
    count: 3,
    estimateSize: () => 100,
    anchorTo: 'end',
    observeElementRect: (_inst, cb) => {
      cb({ width: 400, height: 400 })
      return () => {}
    },
  })
  el.clientHeight = 400
  el.scrollHeight = 400

  v.resizeItem(2, 124)
  expect(el.scrollTop).toBe(0)
  expect(onChange.mock.lastCall![0].scrollOffset).toBe(24)

  // The consumer renders: the sizer is committed, still shorter than the
  // viewport, so 0 is the only position.
  onChange.mockClear()
  v.getTotalSize()
  v._willUpdate()
  expect(v.scrollOffset).toBe(0)
  expect(onChange).toHaveBeenCalledTimes(1)
  expect(onChange.mock.calls[0][0].scrollOffset).toBe(0)

  // A command to the end writes 0, where the element already is. It is not
  // left waiting for a scroll event that cannot come.
  v.scrollToIndex(2, { align: 'end' })
  expect(v['_awaitingCommandReadBack']()).toBe(false)
})

test('an offset command in flight when a fits-the-viewport correction is adopted still retires', () => {
  // The correction moves an offset command's target with it (to 24). Adopting
  // 0 has to bring the target back too, or reconcile waits at 0 for a target
  // of 24 until the safety valve.
  const { v, el, frames } = setupHandDrivenScroll({
    count: 3,
    estimateSize: () => 100,
    anchorTo: 'end',
    observeElementRect: (_inst, cb) => {
      cb({ width: 400, height: 400 })
      return () => {}
    },
  })
  el.clientHeight = 400
  el.scrollHeight = 400

  v.scrollToOffset(0)
  v.resizeItem(2, 124)
  expect(v['scrollState']).toMatchObject({ index: null, lastTargetOffset: 24 })

  v.getTotalSize()
  v._willUpdate()
  expect(v.scrollOffset).toBe(0)
  expect(v['scrollState']).toMatchObject({ lastTargetOffset: 0 })
  frames(2)

  expect(el.scrollTop).toBe(0)
  expect(v['scrollState']).toBeNull()
})

test('a fits-the-viewport correction is not adopted before the adapter draws the new sizer', () => {
  // `_willUpdate` can run before the adapter draws (Vue and Lit call it from
  // `setOptions`, Solid inside `onChange`). The element still has the old
  // sizer then, so its range says nothing about the new one.
  const { v, el } = setupHandDrivenScroll({
    count: 3,
    estimateSize: () => 100,
    anchorTo: 'end',
    observeElementRect: (_inst, cb) => {
      cb({ width: 400, height: 400 })
      return () => {}
    },
  })
  el.clientHeight = 400
  el.scrollHeight = 400
  v.getTotalSize()

  v.resizeItem(2, 124)
  v._willUpdate()
  expect(v.scrollOffset).toBe(24)

  // The adapter draws and commits: still shorter than the viewport.
  v.getTotalSize()
  v._willUpdate()
  expect(v.scrollOffset).toBe(0)
})

test.each([
  ['after the sizer is committed', false],
  ['inside onChange, before the sizer is committed', true],
])(
  'a correction on a list made scrollable by content after it keeps the end pinned: _willUpdate %s',
  (_name, willUpdateFirst) => {
    // Three 100px rows and a 90px footer in a 400px viewport: the element
    // has no range. The last row grows by 24px, which gives it one of 14px
    // once the sizer is committed. The clamped write must stay pending for
    // that, not be adopted as 0 against the old sizer.
    const FOOTER = 90
    let mounted = false
    const commit = (inst: Virtualizer<any, any>) => {
      el.scrollHeight = Math.max(400, inst.getTotalSize() + FOOTER)
    }
    const { v, el } = setupHandDrivenScroll({
      count: 3,
      estimateSize: () => 100,
      anchorTo: 'end',
      observeElementRect: (_inst, cb) => {
        cb({ width: 400, height: 400 })
        return () => {}
      },
      onChange: (inst) => {
        if (!mounted || !willUpdateFirst) return
        inst._willUpdate()
        commit(inst)
      },
    })
    el.clientHeight = 400
    el.scrollHeight = 400
    v.getTotalSize()
    mounted = true

    v.resizeItem(2, 124)
    if (!willUpdateFirst) {
      commit(v)
      v._willUpdate()
    }

    expect(el.scrollTop).toBe(14)
  },
)

// The window of a dir="rtl" document scrolls the same way: scrollX is 0 at the
// start and negative towards the end, clamped to
// [-(scrollWidth - innerWidth), 0].
function setupRtlWindow() {
  const rafCallbacks: Array<FrameRequestCallback> = []
  const win = makeMockScrollElement({
    scrollX: 0,
    scrollY: 0,
    innerWidth: 500,
    innerHeight: 120,
    document: { documentElement: { scrollWidth: 10000, scrollHeight: 120 } },
    requestAnimationFrame: (cb: FrameRequestCallback) => rafCallbacks.push(cb),
    cancelAnimationFrame: () => {},
    setTimeout: () => 0,
    clearTimeout: () => {},
  })
  win.window = win
  win.scrollTo = ({ left }: ScrollToOptions) => {
    win.scrollX = Math.min(0, Math.max(left!, win.innerWidth - 10000))
    rafCallbacks.push(() => win._dispatch('scroll'))
  }
  const v = new Virtualizer<Window, HTMLDivElement>({
    count: 100,
    horizontal: true,
    isRtl: true,
    estimateSize: () => 100,
    getScrollElement: () => win,
    scrollToFn: windowScroll,
    observeElementRect: (_inst, cb) => {
      cb({ width: 500, height: 120 })
      return () => {}
    },
    observeElementOffset: observeWindowOffset,
  })
  v._willUpdate()
  v.getVirtualItems()
  const settle = () => {
    for (let i = 0; i < 10 && rafCallbacks.length > 0; i++) {
      rafCallbacks.splice(0).forEach((cb) => cb(0))
    }
  }
  settle()
  return { v, win, settle }
}

test.each([
  {
    command: 'scrollToIndex',
    run: (v: Virtualizer<any, any>) => v.scrollToIndex(50, { align: 'start' }),
  },
  {
    command: 'scrollToOffset',
    run: (v: Virtualizer<any, any>) => v.scrollToOffset(5000),
  },
  { command: 'scrollBy', run: (v: Virtualizer<any, any>) => v.scrollBy(5000) },
])(
  'isRtl: $command moves a horizontal window with the default windowScroll',
  ({ run }) => {
    const { v, win, settle } = setupRtlWindow()

    run(v)
    settle()

    expect(win.scrollX).toBe(-5000)
    expect(v.scrollOffset).toBe(5000)
    expect(v.getVirtualItems()[0]!.index).toBeLessThanOrEqual(50)
    expect(v.getVirtualItems().at(-1)!.index).toBeGreaterThanOrEqual(54)
  },
)

test('isRtl: scrolling a horizontal window towards the end advances the range', () => {
  const { v, win } = setupRtlWindow()

  win.scrollX = -3000
  win._dispatch('scroll')

  expect(v.scrollOffset).toBe(3000)
  expect(v.getVirtualItems()[0]!.index).toBeLessThanOrEqual(30)
  expect(v.getVirtualItems().at(-1)!.index).toBeGreaterThanOrEqual(34)
})

test("scrollToIndex align 'auto' shows the top of an item taller than the viewport", () => {
  const offsetFor = (scrollTop: number, index: number) => {
    const el = makeMockScrollElement({
      scrollTop,
      scrollLeft: 0,
      scrollHeight: 1700,
      clientHeight: 500,
    })
    const v = new Virtualizer<any, any>({
      count: 10,
      // rows 0-2 and 4-9 are 100px, row 3 is 800px (300..1100)
      estimateSize: (i) => (i === 3 ? 800 : 100),
      getScrollElement: () => el,
      scrollToFn: vi.fn(),
      observeElementRect: (_i, cb) => {
        cb({ width: 300, height: 500 })
      },
      observeElementOffset: (_i, cb) => {
        cb(scrollTop, false)
        return () => {}
      },
    })
    v._willUpdate()
    return v.getOffsetForIndex(index, 'auto')
  }

  // below the viewport: its top lands at the top, not its end at the bottom
  expect(offsetFor(0, 3)).toEqual([300, 'start'])
  // above the viewport: its top lands at the top
  expect(offsetFor(1200, 3)).toEqual([300, 'start'])
  // it already fills the viewport: nothing moves
  expect(offsetFor(400, 3)).toEqual([400, 'auto'])
  // an item that fits keeps aligning its end
  expect(offsetFor(0, 5)).toEqual([800, 'end'])
})

test.each([
  { align: 'auto', size: 500, expected: 1000 },
  { align: 'end', size: 500, expected: 1300 },
  { align: 'auto', size: 150, expected: 950 },
] as const)(
  'scrollToIndex with $align when the target measures $size after the first frame',
  ({ align, size, expected }) => {
    const { v, el, scroll, frame, settle } = setupHandDrivenScroll()
    v.scrollToIndex(20, { align })
    // The 50px estimate fits the 200px viewport, so both aim at its end.
    expect(el.scrollTop).toBe(850)
    scroll(850, true)
    frame()

    v.resizeItem(20, size)
    el.scrollHeight = v.getTotalSize()
    settle()

    expect(el.scrollTop).toBe(expected)
    expect(v['scrollState']).toBeNull()
  },
)

test('scrollToIndex with auto aims at the end once a target estimated larger than the viewport fits', () => {
  const { v, el, scroll, frame, settle } = setupHandDrivenScroll({
    estimateSize: () => 300,
  })
  el.scrollHeight = v.getTotalSize()
  v.scrollToIndex(20)
  // The 300px estimate does not fit the 200px viewport: its start.
  expect(el.scrollTop).toBe(6000)
  scroll(6000, true)
  frame()

  v.resizeItem(20, 50)
  el.scrollHeight = v.getTotalSize()
  settle()

  // As for a row known to be 50px at the call: its end, from below.
  expect(el.scrollTop).toBe(5850)
  expect(v['scrollState']).toBeNull()
})

test.each([500, 150])(
  'scrollToIndex with auto keeps the start of a target above the viewport when it measures %i',
  (size) => {
    const { v, el, scroll, frame, settle } = setupHandDrivenScroll()
    el.scrollTop = 2000
    scroll(2000, false)
    v.scrollToIndex(20)
    expect(el.scrollTop).toBe(1000)
    scroll(1000, true)
    frame()

    v.resizeItem(20, size)
    el.scrollHeight = v.getTotalSize()
    settle()

    expect(el.scrollTop).toBe(1000)
    expect(v['scrollState']).toBeNull()
  },
)

test('scrollToIndex with auto keeps the edge it came from when rows before the target shrink', () => {
  const { v, el, scroll, settle } = setupHandDrivenScroll()
  v.scrollToIndex(20, { behavior: 'smooth' })
  expect(el.scrollTop).toBe(850)

  // Rows 5-19 measure 10px on the way: row 20 is at 400..450, and the
  // animation is past it at 600.
  for (let i = 5; i < 20; i++) v.resizeItem(i, 10)
  el.scrollHeight = v.getTotalSize()
  el.scrollTop = 600
  scroll(600, true)
  settle()

  // Still its end at the end of the viewport, not its start.
  expect(el.scrollTop).toBe(250)
  expect(v['scrollState']).toBeNull()
})

test('scrollToIndex with auto follows scrollPaddingEnd when the target stops fitting', () => {
  const { v, el, scroll, frame, settle } = setupHandDrivenScroll({
    scrollPaddingEnd: 40,
  })
  v.scrollToIndex(20)
  expect(el.scrollTop).toBe(890)
  scroll(890, true)
  frame()

  // 180px fits the element, but not the 160px the padding leaves.
  v.resizeItem(20, 180)
  el.scrollHeight = v.getTotalSize()
  settle()

  expect(el.scrollTop).toBe(1000)
  expect(v['scrollState']).toBeNull()
})

test.each([
  { index: 98, paddingEnd: 0, expected: 29250 },
  { index: 99, paddingEnd: 30, expected: 29550 },
])(
  'an auto target near the end that measures smaller survives the browser clamp (index $index)',
  async ({ index, paddingEnd, expected }) => {
    const { v, el, scroll, frame, settle } = setupHandDrivenScroll({
      estimateSize: () => 300,
      paddingEnd,
    })
    // Lowers the max like a browser: the element clamps and reports it.
    const commitSizer = () => {
      el.scrollHeight = v.getTotalSize()
      const max = el.scrollHeight - el.clientHeight
      if (el.scrollTop > max) {
        el.scrollTop = max
        scroll(max, true)
      }
    }
    if (index !== 99) v.resizeItem(99, 20)
    commitSizer()
    const onSettled = vi.fn()
    v.scrollToIndex(index, { onSettled })
    scroll(el.scrollTop, true)
    frame()

    // The row now fits, so the target moves to its end, below the clamp.
    v.resizeItem(index, 50)
    commitSizer()
    settle()
    await Promise.resolve()

    expect(el.scrollTop).toBe(expected)
    expect(onSettled).toHaveBeenCalledWith(true)
  },
)

test('an auto target survives the browser clamp after a compensation write', async () => {
  const { v, el, scroll, frame, settle } = setupHandDrivenScroll({
    estimateSize: () => 300,
  })
  const commitSizer = () => {
    el.scrollHeight = v.getTotalSize()
    const max = el.scrollHeight - el.clientHeight
    if (el.scrollTop > max) {
      el.scrollTop = max
      scroll(max, true)
    }
  }
  v.resizeItem(99, 20)
  commitSizer()
  const onSettled = vi.fn()
  v.scrollToIndex(98, { onSettled })
  scroll(el.scrollTop, true)
  frame()

  // Row 0 grows: a compensation write moves the element to 29700, past the
  // command's last write (29400).
  v.resizeItem(0, 600)
  commitSizer()
  v._willUpdate()
  expect(el.scrollTop).toBe(29700)
  scroll(29700, true)

  // Row 98 now fits: its end target (29550) is below the clamp (29570).
  v.resizeItem(98, 50)
  commitSizer()
  settle()
  await Promise.resolve()

  expect(el.scrollTop).toBe(29550)
  expect(onSettled).toHaveBeenCalledWith(true)
})

test('a smooth auto scroll keeps aiming at the end of an item that fits', () => {
  const { v, el, scroll, frame } = setupHandDrivenScroll()
  v.scrollToIndex(20, { behavior: 'smooth' })
  expect(el.scrollTop).toBe(850)

  // Row 20 moves to 960..1010. It is visible at the animation's next
  // report, but that report is not where the command was aiming.
  v.resizeItem(19, 10)
  el.scrollHeight = v.getTotalSize()
  el.scrollTop = 830
  scroll(830, true)
  frame()

  expect(el.scrollTop).toBe(810)
})

// ─── `onSettled`: a scroll command reports when it is over

// `onSettled` runs in a microtask.
const microtasks = () => Promise.resolve()

test.each([
  {
    command: 'scrollToOffset',
    run: (v: Virtualizer<any, any>, onSettled: (reached: boolean) => void) =>
      v.scrollToOffset(1000, { onSettled }),
    target: 1000,
    frames: 1,
  },
  {
    command: 'scrollBy',
    run: (v: Virtualizer<any, any>, onSettled: (reached: boolean) => void) =>
      v.scrollBy(1000, { onSettled }),
    target: 1000,
    frames: 1,
  },
  {
    // An index target waits a second frame for late measurements.
    command: 'scrollToIndex',
    run: (v: Virtualizer<any, any>, onSettled: (reached: boolean) => void) =>
      v.scrollToIndex(20, { align: 'start', onSettled }),
    target: 1000,
    frames: 2,
  },
  {
    command: 'scrollToEnd',
    run: (v: Virtualizer<any, any>, onSettled: (reached: boolean) => void) =>
      v.scrollToEnd({ onSettled }),
    target: 4800,
    frames: 2,
  },
])(
  'onSettled: $command reports true once it has arrived at its target',
  async ({ run, target, frames }) => {
    const onSettled = vi.fn()
    const { v, el, scroll, frame } = setupHandDrivenScroll()

    run(v, onSettled)
    expect(el.scrollTop).toBe(target)
    await microtasks()
    // Written, but neither read back nor seen at rest by reconcile.
    expect(onSettled).not.toHaveBeenCalled()

    scroll(target, true)
    for (let i = 0; i < frames; i++) {
      await microtasks()
      expect(onSettled).not.toHaveBeenCalled()
      frame()
    }
    // Not from inside the frame that retired the command.
    expect(onSettled).not.toHaveBeenCalled()
    await microtasks()

    expect(onSettled).toHaveBeenCalledTimes(1)
    expect(onSettled).toHaveBeenCalledWith(true)
    expect(v.scrollOffset).toBe(target)
    expect(v['scrollState']).toBeNull()
  },
)

test('onSettled: a command to where the list already is reports true without a scroll event', async () => {
  const onSettled = vi.fn()
  const { v, el, scroll, frame } = setupHandDrivenScroll()
  el.scrollTop = 1000
  scroll(1000, false)

  v.scrollToOffset(1000, { onSettled })
  frame()
  await microtasks()

  expect(onSettled).toHaveBeenCalledTimes(1)
  expect(onSettled).toHaveBeenCalledWith(true)
})

test('onSettled: a smooth scroll reports true when the animation has landed, not while it travels', async () => {
  const onSettled = vi.fn()
  const { v, scroll, frame } = setupHandDrivenScroll()

  v.scrollToOffset(2000, { behavior: 'smooth', onSettled })
  for (const offset of [400, 1200, 1900]) {
    scroll(offset, true)
    frame()
    await microtasks()
    expect(onSettled).not.toHaveBeenCalled()
  }
  scroll(2000, true)
  frame()
  await microtasks()

  expect(onSettled).toHaveBeenCalledTimes(1)
  expect(onSettled).toHaveBeenCalledWith(true)
})

test('onSettled: a target that moves while the command settles is reported once, where it ended up', async () => {
  const onSettled = vi.fn()
  const { v, el, scroll, frame } = setupHandDrivenScroll()

  v.scrollToIndex(20, { align: 'start', onSettled })
  scroll(1000, true)
  frame()
  // A row above the target grows: reconcile retargets and starts over.
  v.resizeItem(10, 100)
  frame()
  await microtasks()
  expect(onSettled).not.toHaveBeenCalled()
  expect(el.scrollTop).toBe(1050)

  scroll(1050, true)
  frame()
  frame()
  await microtasks()

  expect(onSettled).toHaveBeenCalledTimes(1)
  expect(onSettled).toHaveBeenCalledWith(true)
  expect(v.scrollOffset).toBe(1050)
})

test('onSettled: a command replaced by another reports false, and the new one reports for itself', async () => {
  const first = vi.fn()
  const second = vi.fn()
  const { v, scroll, frame } = setupHandDrivenScroll()

  v.scrollToOffset(1000, { onSettled: first })
  v.scrollToOffset(2000, { onSettled: second })
  await microtasks()
  expect(first).toHaveBeenCalledTimes(1)
  expect(first).toHaveBeenCalledWith(false)
  expect(second).not.toHaveBeenCalled()

  scroll(2000, true)
  frame()
  await microtasks()
  expect(first).toHaveBeenCalledTimes(1)
  expect(second).toHaveBeenCalledTimes(1)
  expect(second).toHaveBeenCalledWith(true)
})

test('onSettled: cancelScroll reports false', async () => {
  const onSettled = vi.fn()
  const { v, frames } = setupHandDrivenScroll()

  v.scrollToOffset(1000, { onSettled })
  v.cancelScroll()
  await microtasks()
  expect(onSettled).toHaveBeenCalledTimes(1)
  expect(onSettled).toHaveBeenCalledWith(false)

  // Nothing is left to report later.
  frames(3)
  await microtasks()
  expect(onSettled).toHaveBeenCalledTimes(1)
})

test('onSettled: the user scrolling away reports false', async () => {
  const onSettled = vi.fn()
  const { v, scroll, frame } = setupHandDrivenScroll()

  v.scrollToIndex(20, { align: 'start', onSettled })
  scroll(1000, true)
  frame()
  // The user wheels up before the command has been seen at rest twice.
  scroll(700, true)
  await microtasks()

  expect(onSettled).toHaveBeenCalledTimes(1)
  expect(onSettled).toHaveBeenCalledWith(false)
  expect(v['scrollState']).toBeNull()
})

// A known limit: only an instant index or end command yields to a user scroll
// (`externalRetiresCommand`). These pin what `onSettled` reports for the others
// until that changes.
test.each([
  {
    command: 'scrollToOffset',
    run: (v: Virtualizer<any, any>, onSettled: (reached: boolean) => void) =>
      v.scrollToOffset(1000, { onSettled }),
    reports: [1000],
  },
  {
    command: 'scrollBy',
    run: (v: Virtualizer<any, any>, onSettled: (reached: boolean) => void) =>
      v.scrollBy(1000, { onSettled }),
    reports: [1000],
  },
  {
    command: 'a smooth scrollToIndex still travelling',
    run: (v: Virtualizer<any, any>, onSettled: (reached: boolean) => void) =>
      v.scrollToIndex(40, { align: 'start', behavior: 'smooth', onSettled }),
    reports: [400, 900],
  },
])(
  'onSettled: the user scrolling away from $command reports false only when reconcile gives up',
  async ({ run, reports }) => {
    vi.useFakeTimers()
    try {
      const onSettled = vi.fn()
      const { v, scroll, frames } = setupHandDrivenScroll()

      run(v, onSettled)
      for (const offset of reports) scroll(offset, true)
      // The user wheels back up, and stays there.
      scroll(300, true)
      scroll(300, false)
      frames(5)
      await microtasks()
      expect(onSettled).not.toHaveBeenCalled()

      vi.advanceTimersByTime(5001)
      frames(1)
      await microtasks()
      expect(onSettled).toHaveBeenCalledTimes(1)
      expect(onSettled).toHaveBeenCalledWith(false)
    } finally {
      vi.useRealTimers()
    }
  },
)

test('onSettled: an offset command the user scrolled away from reports true if they come back to its target', async () => {
  const onSettled = vi.fn()
  const { v, scroll, frames } = setupHandDrivenScroll()

  v.scrollToOffset(1000, { onSettled })
  scroll(1000, true)
  scroll(700, true)
  frames(5)
  await microtasks()
  expect(onSettled).not.toHaveBeenCalled()

  // Same limit: the command is still in flight, so being at its target again
  // reads as having reached it.
  scroll(1000, true)
  frames(2)
  await microtasks()
  expect(onSettled).toHaveBeenCalledTimes(1)
  expect(onSettled).toHaveBeenCalledWith(true)
})

test('onSettled: a target never reached reports false when reconcile gives up', async () => {
  vi.useFakeTimers()
  try {
    const onSettled = vi.fn()
    const { v, browser, frames } = setupHandDrivenScroll()
    browser.ignoreWrites = true

    v.scrollToOffset(3000, { onSettled })
    frames(3)
    await microtasks()
    expect(onSettled).not.toHaveBeenCalled()

    vi.advanceTimersByTime(5001)
    frames(1)
    await microtasks()
    expect(onSettled).toHaveBeenCalledTimes(1)
    expect(onSettled).toHaveBeenCalledWith(false)
  } finally {
    vi.useRealTimers()
  }
})

test('onSettled: the scroll element going away reports false', async () => {
  const onSettled = vi.fn()
  const { v } = setupHandDrivenScroll()
  const unmount = v._didMount()

  v.scrollToOffset(1000, { onSettled })
  unmount()
  await microtasks()

  expect(onSettled).toHaveBeenCalledTimes(1)
  expect(onSettled).toHaveBeenCalledWith(false)
})

test('onSettled: scrollToIndex with no row to go to, and a command before there is a scroll element, report false', async () => {
  const empty = vi.fn()
  const { v } = setupHandDrivenScroll({ count: 0 })
  v.scrollToIndex(5, { onSettled: empty })
  await microtasks()
  expect(empty).toHaveBeenCalledTimes(1)
  expect(empty).toHaveBeenCalledWith(false)

  // No scroll element yet, so nothing can be written or reconciled.
  const unmounted = vi.fn()
  const detached = new Virtualizer({
    count: 100,
    estimateSize: () => 50,
    getScrollElement: () => null,
    scrollToFn: () => {},
    observeElementRect: () => () => {},
    observeElementOffset: () => () => {},
  })
  detached.scrollToOffset(1000, { onSettled: unmounted })
  await microtasks()
  expect(unmounted).toHaveBeenCalledTimes(1)
  expect(unmounted).toHaveBeenCalledWith(false)
})

test('onSettled: an index command that had landed reports true when a prepend ends it', async () => {
  // The anchor ends the command, as its index now names other rows, but the
  // reader is on the rows it was aimed at.
  const onSettled = vi.fn()
  const { v, el, scroll, frame } = setupHandDrivenScroll({
    anchorTo: 'end',
    getItemKey: (i) => i,
  })

  v.scrollToIndex(20, { align: 'start', onSettled })
  scroll(1000, true)
  scroll(1000, false)
  frame()
  await microtasks()
  expect(onSettled).not.toHaveBeenCalled()

  el.scrollHeight = 5600
  v.setOptions({ ...v.options, count: 112, getItemKey: (i) => i - 12 })
  v._willUpdate()
  await microtasks()

  expect(el.scrollTop).toBe(1600)
  expect(onSettled).toHaveBeenCalledTimes(1)
  expect(onSettled).toHaveBeenCalledWith(true)
})

test.each([
  {
    scenario: 'a clamped read-back below a grown sizer',
    start: (
      h: ReturnType<typeof setupHandDrivenScroll>,
      onSettled: (reached: boolean) => void,
    ) => {
      // The sizer shrinks below the 1000 write, then grows back before the read-back.
      h.v.scrollToIndex(20, { align: 'start', onSettled })
      h.el.scrollHeight = 700
      h.v._willUpdate()
      h.el.scrollHeight = 5000
      h.scroll(500, true)
    },
  },
  {
    scenario: 'a target clamped by a short sizer',
    start: (
      h: ReturnType<typeof setupHandDrivenScroll>,
      onSettled: (reached: boolean) => void,
    ) => {
      // The sizer is short at the write, clamping the target to 500.
      h.el.scrollHeight = 700
      h.v.scrollToIndex(20, { align: 'start', onSettled })
      expect(h.el.scrollTop).toBe(500)
      h.v._willUpdate()
      h.el.scrollHeight = 5000
      h.scroll(500, true)
    },
  },
])(
  'onSettled: a prepend after $scenario ends the index command unreached',
  async ({ start }) => {
    const onSettled = vi.fn()
    const h = setupHandDrivenScroll({
      anchorTo: 'end',
      getItemKey: (i) => i,
    })

    start(h, onSettled)
    await microtasks()
    expect(onSettled).not.toHaveBeenCalled()

    // 12 rows prepend before reconcile: the anchor keeps the reader's row in
    // place and the prepend ends the clamped command as not reached.
    h.el.scrollHeight = 5600
    h.v.setOptions({ ...h.v.options, count: 112, getItemKey: (i) => i - 12 })
    h.v._willUpdate()
    await microtasks()
    expect(h.el.scrollTop).toBe(1100)
    expect(onSettled).toHaveBeenCalledTimes(1)
    expect(onSettled).toHaveBeenCalledWith(false)
    expect(h.v['scrollState']).toBeNull()

    h.settle()
    await microtasks()
    expect(h.el.scrollTop).toBe(1100)
    expect(onSettled).toHaveBeenCalledTimes(1)
  },
)

test('onSettled: a prepend after a clamped partly visible row ends the command unreached', async () => {
  const onSettled = vi.fn()
  const h = setupHandDrivenScroll({
    anchorTo: 'end',
    getItemKey: (i) => i,
  })

  // The short sizer clamps scrollToIndex(12) to 500 while row 12 (600-650)
  // is partly visible. The prepend moves row 12 to index 24, start 1200.
  h.el.scrollHeight = 700
  h.v.scrollToIndex(12, { align: 'start', onSettled })
  expect(h.el.scrollTop).toBe(500)
  h.v._willUpdate()
  h.scroll(500, true)
  await microtasks()

  h.el.scrollHeight = 5600
  h.v.setOptions({ ...h.v.options, count: 112, getItemKey: (i) => i - 12 })
  h.v._willUpdate()
  await microtasks()

  expect(h.el.scrollTop).toBe(1100)
  expect(h.v.getMeasurements()[24]!.start).toBe(1200)
  expect(onSettled).toHaveBeenCalledTimes(1)
  expect(onSettled).toHaveBeenCalledWith(false)
  expect(h.v['scrollState']).toBeNull()

  h.settle()
  await microtasks()
  expect(h.el.scrollTop).toBe(1100)
  expect(onSettled).toHaveBeenCalledTimes(1)
})

test('onSettled: a prepend ends an index command reached at the list end and reports true', async () => {
  const onSettled = vi.fn()
  const { v, el, scroll } = setupHandDrivenScroll({
    anchorTo: 'end',
    getItemKey: (i) => i,
  })

  v.scrollToIndex(99, { align: 'start', onSettled })
  expect(el.scrollTop).toBe(4800)
  scroll(4800, true)
  el.scrollHeight = 5600
  v.setOptions({ ...v.options, count: 112, getItemKey: (i) => i - 12 })
  v._willUpdate()
  await microtasks()

  expect(el.scrollTop).toBe(5400)
  expect(onSettled).toHaveBeenCalledTimes(1)
  expect(onSettled).toHaveBeenCalledWith(true)
})

test('onSettled: a prepend after an end target at a sizer 0.8px short reports true', async () => {
  const onSettled = vi.fn()
  const { v, el, scroll } = setupHandDrivenScroll({
    anchorTo: 'end',
    getItemKey: (i) => i,
  })

  // The sizer is 0.8px short, within the pixel `onSettled` treats as reached.
  el.scrollHeight = 4999.2
  v.scrollToIndex(99, { align: 'end', onSettled })
  expect(el.scrollTop).toBeCloseTo(4799.2)
  scroll(el.scrollTop, true)
  await microtasks()
  expect(onSettled).not.toHaveBeenCalled()

  el.scrollHeight = 5599.2
  v.setOptions({ ...v.options, count: 112, getItemKey: (i) => i - 12 })
  v._willUpdate()
  await microtasks()

  expect(el.scrollTop).toBeCloseTo(5399.2)
  expect(onSettled).toHaveBeenCalledTimes(1)
  expect(onSettled).toHaveBeenCalledWith(true)
})

test.each([
  {
    name: 'a start target at the short sizer max',
    options: {},
    scrollHeight: 700,
    index: 10,
    align: 'start',
    at: 500,
  },
  {
    name: 'an end target at the short sizer max',
    options: {},
    scrollHeight: 700,
    index: 13,
    align: 'end',
    at: 500,
  },
  {
    name: 'a start target with scroll padding at the short sizer max',
    options: { scrollPaddingStart: 100 },
    scrollHeight: 700,
    index: 12,
    align: 'start',
    at: 500,
  },
  {
    name: 'an auto target already at the short sizer max',
    options: {},
    scrollHeight: 700,
    index: 12,
    align: 'auto',
    at: 500,
    startAt: 500,
  },
  {
    name: 'a start target 1px below the short sizer max',
    options: { scrollPaddingStart: 1 },
    scrollHeight: 700,
    index: 10,
    align: 'start',
    at: 499,
  },
  {
    name: 'a start target at the max of an uncommitted sizer',
    options: {},
    scrollHeight: 200,
    index: 0,
    align: 'start',
    at: 0,
  },
] as const)(
  'onSettled: a prepend after $name reports true',
  async ({ options, scrollHeight, index, align, at, startAt = 0 }) => {
    const onSettled = vi.fn()
    const h = setupHandDrivenScroll({
      anchorTo: 'end',
      getItemKey: (i) => i,
      ...options,
    })

    h.el.scrollHeight = scrollHeight
    if (startAt > 0) {
      h.el.scrollTop = startAt
      h.scroll(startAt, false)
    }
    h.v.scrollToIndex(index, { align, onSettled })
    expect(h.el.scrollTop).toBe(at)
    h.v._willUpdate()
    h.scroll(at, true)
    await microtasks()
    expect(onSettled).not.toHaveBeenCalled()

    h.el.scrollHeight = 5600
    h.v.setOptions({ ...h.v.options, count: 112, getItemKey: (i) => i - 12 })
    h.v._willUpdate()
    await microtasks()

    expect(h.el.scrollTop).toBe(at + 600)
    expect(onSettled).toHaveBeenCalledTimes(1)
    expect(onSettled).toHaveBeenCalledWith(true)
    expect(h.v['scrollState']).toBeNull()
  },
)

test('onSettled: a clamped row in overscan alone is not reached', async () => {
  const onSettled = vi.fn()
  const { v, el, scroll, frames } = setupHandDrivenScroll({ overscan: 1 })

  // The viewport ends at 700, exactly where row 14 begins.
  el.scrollHeight = 700
  v.scrollToIndex(14, { align: 'start', onSettled })
  scroll(el.scrollTop, true)
  frames(2)
  await microtasks()

  expect(v.scrollOffset).toBe(500)
  expect(v.getVirtualIndexes()).toContain(14)
  expect(onSettled).toHaveBeenCalledTimes(1)
  expect(onSettled).toHaveBeenCalledWith(false)
})

test.each([
  { paddingStart: 0.8, paddingEnd: 19.4, at: 501, overscan: 1, reached: true },
  { paddingStart: 0.2, paddingEnd: 19.6, at: 500, overscan: 1, reached: false },
  { paddingStart: 0.8, paddingEnd: 19.4, at: 501, overscan: 0, reached: false },
  {
    paddingStart: 0.6,
    paddingEnd: 19.4,
    at: Math.fround(500.6),
    overscan: 1,
    reached: false,
  },
])(
  'onSettled: a short sizer rounded to $at with overscan $overscan and padding $paddingStart',
  async ({ paddingStart, paddingEnd, at, overscan, reached }) => {
    const onSettled = vi.fn()
    const { v, el, scroll, frames } = setupHandDrivenScroll({
      count: 15,
      paddingStart,
      paddingEnd,
      overscan,
    })
    el.scrollHeight = 720
    v.scrollToIndex(14, { align: 'end', onSettled })
    // The observer keeps the exact target even when the element rounds it.
    el.scrollTop = at
    scroll(at, true)
    frames(2)
    await microtasks()

    expect(v.scrollOffset).toBe(520 - paddingEnd)
    expect(onSettled).toHaveBeenCalledTimes(1)
    expect(onSettled).toHaveBeenCalledWith(reached)
  },
)

test('onSettled: the final write can move a smooth scroll past the row', async () => {
  const onSettled = vi.fn()
  const { v, el, scroll, frames } = setupHandDrivenScroll({
    count: 15,
    paddingStart: 0.8,
    paddingEnd: 19.4,
  })
  el.scrollHeight = 720
  v.scrollToIndex(14, { align: 'end', behavior: 'smooth', onSettled })
  scroll(510, true)
  // Travelling back from 520, within a pixel but not yet at the final write.
  el.scrollTop = 501.3
  scroll(el.scrollTop, true)
  frames(2)
  await microtasks()

  expect(el.scrollTop).toBe(500.6)
  expect(onSettled).toHaveBeenCalledTimes(1)
  expect(onSettled).toHaveBeenCalledWith(false)
})

test('onSettled: the final write can precede the range update', async () => {
  const onSettled = vi.fn()
  const { v, el, scroll, frames } = setupHandDrivenScroll({
    count: 15,
    paddingStart: 0.5,
    paddingEnd: 19,
    overscan: 0,
  })
  el.scrollHeight = 720
  v.scrollToIndex(14, { align: 'end', behavior: 'smooth', onSettled })
  scroll(450, true)
  el.scrollTop = 500
  scroll(el.scrollTop, true)
  frames(2)
  await microtasks()

  // Half a pixel would be visible at 501, but the range still follows 500.
  expect(el.scrollTop).toBe(501)
  expect(v.getVirtualIndexes()).not.toContain(14)
  expect(onSettled).toHaveBeenCalledWith(false)
})

test('onSettled: a collapsed viewport cannot show a clamped target', async () => {
  const onSettled = vi.fn()
  const { v, el, scroll, frames } = setupHandDrivenScroll({
    count: 15,
    observeElementRect: (_v, cb) => {
      cb({ width: 400, height: 0 })
      return () => {}
    },
  })
  el.clientHeight = el.offsetHeight = 0
  el.scrollHeight = 720
  v.scrollToIndex(14, { align: 'end', onSettled })
  scroll(el.scrollTop, true)
  frames(2)
  await microtasks()

  expect(v.getVirtualItems()).toHaveLength(0)
  expect(onSettled).toHaveBeenCalledWith(false)
})

test.each([0, 1])(
  'onSettled: a clamped row with height %i needs a visible part',
  async (size) => {
    const onSettled = vi.fn()
    const { v, el, scroll, frames } = setupHandDrivenScroll({
      estimateSize: (i) => (i === 14 ? size : 50),
    })
    el.scrollHeight = 720
    v.scrollToIndex(14, { align: 'start', onSettled })
    scroll(el.scrollTop, true)
    frames(2)
    await microtasks()

    expect(v.getVirtualIndexes()).toContain(14)
    expect(onSettled).toHaveBeenCalledWith(size > 0)
  },
)

test('onSettled: a command replaced while checking the range must not write', async () => {
  const first = vi.fn()
  const replaced = vi.fn()
  const last = vi.fn()
  let landing = false
  const { v, el, scroll, frames } = setupHandDrivenScroll({
    count: 15,
    scrollToFn: (offset) => {
      if (landing) {
        el.scrollTop = offset
        scroll(offset, true)
      }
    },
    onChange: (instance) => {
      if (landing && instance.scrollOffset === 520) {
        instance.scrollToOffset(200, { onSettled: replaced })
      }
    },
    rangeExtractor: () => {
      v.scrollToOffset(0, { onSettled: last })
      return [10, 11, 12, 13]
    },
  })
  el.scrollHeight = 720
  v.scrollToIndex(14, { align: 'start', behavior: 'smooth', onSettled: first })
  scroll(515, true)
  scroll(519, true)
  scroll(519, false)
  // The final write starts the second command, and checking the first
  // command's rendered range starts the third.
  landing = true
  frames()
  await microtasks()

  expect(el.scrollTop).toBe(0)
  expect(first).toHaveBeenCalledWith(false)
  expect(replaced).toHaveBeenCalledWith(false)
  expect(last).toHaveBeenCalledWith(true)
})

test('onSettled: checking for a rounded landing does not consume a range change', async () => {
  const onSettled = vi.fn()
  let drawn: Array<number> = []
  const { v, el, scroll, frame } = setupHandDrivenScroll({
    count: 15,
    paddingStart: 61,
    paddingEnd: 19.4,
    overscan: 0,
    onChange: (instance) => {
      drawn = instance.getVirtualItems().map((item) => item.index)
    },
  })
  el.scrollHeight = 720
  v.scrollToIndex(14, { align: 'end', onSettled })
  el.scrollTop = 501
  scroll(501, true)
  frame()
  expect(drawn).toEqual([8, 9, 10, 11, 12])

  // The clamped target is unchanged but a different set of rows now fits.
  v.setOptions({ ...v.options, paddingStart: 0.8 })
  frame()
  el.scrollTop = 500
  scroll(500, true)
  await microtasks()

  expect(onSettled).toHaveBeenCalledWith(false)
  expect(drawn).toEqual([9, 10, 11, 12, 13])
})

test('onSettled: a resize can move the row out of view without moving the target offset', async () => {
  const onSettled = vi.fn()
  const { v, el, scroll, frame } = setupHandDrivenScroll()

  el.scrollHeight = 700
  v.scrollToIndex(13, { align: 'end', onSettled })
  scroll(el.scrollTop, true)
  frame()
  // Row 13 moves from 650 to 750, but the target stays at 500.
  v.resizeItem(12, 150)
  frame()
  await microtasks()

  expect(v.scrollOffset).toBe(500)
  expect(onSettled).toHaveBeenCalledTimes(1)
  expect(onSettled).toHaveBeenCalledWith(false)
})

test('onSettled: a clamped index target whose row is still in view reports true', async () => {
  const onSettled = vi.fn()
  const { v, el, scroll, settle } = setupHandDrivenScroll()

  // The sizer is 30px short of the layout total, but row 99 is partly on screen.
  el.scrollHeight = 4970
  v.scrollToIndex(99, { align: 'end', onSettled })
  expect(el.scrollTop).toBe(4770)
  scroll(4770, true)
  settle()
  await microtasks()

  expect(v.scrollOffset).toBe(4770)
  expect(onSettled).toHaveBeenCalledTimes(1)
  expect(onSettled).toHaveBeenCalledWith(true)
  expect(v.getVirtualItems().map((item) => item.index)).toContain(99)
})

test.each([0, 1])(
  'onSettled: a prepend ends a clamped visible-row command unreached (stable frames: %i)',
  async (stableFrames) => {
    const onSettled = vi.fn()
    const { v, el, scroll, frame } = setupHandDrivenScroll({
      anchorTo: 'end',
      getItemKey: (i) => i,
    })

    // Row 99 is partly on screen at the clamped end target 4770; a prepend
    // ends the command before it reached its target, while the anchor keeps
    // the reader on the row it was showing.
    el.scrollHeight = 4970
    v.scrollToIndex(99, { align: 'end', onSettled })
    expect(el.scrollTop).toBe(4770)
    scroll(4770, true)
    if (stableFrames > 0) frame()
    await microtasks()

    el.scrollHeight = 5600
    v.setOptions({ ...v.options, count: 112, getItemKey: (i) => i - 12 })
    v._willUpdate()
    await microtasks()

    expect(el.scrollTop).toBe(5370)
    expect(onSettled).toHaveBeenCalledTimes(1)
    expect(onSettled).toHaveBeenCalledWith(false)
    expect(v.getVirtualItems().map((item) => item.key)).toContain(99)

    frame()
    await microtasks()
    expect(el.scrollTop).toBe(5370)
    expect(onSettled).toHaveBeenCalledTimes(1)
  },
)

test('onSettled: a smooth clamped command settles so a later above-viewport resize is compensated', async () => {
  const onSettled = vi.fn()
  const { v, el, scroll, frames } = setupHandDrivenScroll()

  // The short sizer clamps the smooth target to 500; row 20 starts at 1000.
  el.scrollHeight = 700
  v.scrollToIndex(20, { align: 'start', behavior: 'smooth', onSettled })
  expect(el.scrollTop).toBe(500)
  v._willUpdate()
  scroll(500, true)
  await microtasks()

  // The row is still offscreen. Finish on the usual frame so later resizes
  // can be compensated instead of leaving the command in `smoothLanded`.
  frames(2)
  await microtasks()
  expect(onSettled).toHaveBeenCalledTimes(1)
  expect(onSettled).toHaveBeenCalledWith(false)
  expect(v['scrollState']).toBeNull()

  // A row growing above the viewport then compensates the viewport.
  el.scrollHeight = 800
  v.resizeItem(0, 150)
  await microtasks()
  expect(el.scrollTop).toBe(600)
})

test('onSettled: a command started from onSettled runs and reports like any other', async () => {
  const { v, el, scroll, frame } = setupHandDrivenScroll()
  const second = vi.fn()
  const first = vi.fn(() => v.scrollToOffset(2000, { onSettled: second }))

  v.scrollToOffset(1000, { onSettled: first })
  scroll(1000, true)
  frame()
  await microtasks()
  expect(first).toHaveBeenCalledTimes(1)
  expect(el.scrollTop).toBe(2000)
  expect(second).not.toHaveBeenCalled()

  scroll(2000, true)
  frame()
  await microtasks()
  expect(first).toHaveBeenCalledTimes(1)
  expect(second).toHaveBeenCalledTimes(1)
  expect(second).toHaveBeenCalledWith(true)
})

// A scroller that reports a write before the write returns (a JS scroll
// library, a test double): `report` says what it reports for a write.
// `el` here records the writes.
function setupSyncScroller(
  report: (written: number) => number,
  extra: Partial<VirtualizerOptions<any, any>> = {},
) {
  const sync = { on: false }
  const el = { scrollTop: 0 }
  let scroll: (offset: number, isScrolling: boolean) => void = () => {}
  const h = setupHandDrivenScroll({
    scrollToFn: (offset, { adjustments = 0 }) => {
      el.scrollTop = offset + adjustments
      if (sync.on) scroll(report(offset + adjustments), true)
    },
    ...extra,
  })
  scroll = h.scroll
  return { ...h, el, sync }
}

test('onSettled: cancelScroll from inside the final landing write does not break the command it ends', async () => {
  const onSettled = vi.fn()
  let cancel = false
  const { v, scroll, frame, sync } = setupSyncScroller((written) => written, {
    onChange: (instance) => {
      if (cancel) instance.cancelScroll()
    },
  })

  v.scrollToOffset(1000, { onSettled })
  // Landed within the tolerance, so reconcile writes the exact target.
  scroll(1000.6, true)
  scroll(1000.6, false)
  sync.on = true
  cancel = true
  // The write is reported at once, `isScrolling` changes, and the consumer
  // cancels from that `onChange`: the command is gone when the write returns.
  expect(() => frame()).not.toThrow()
  await microtasks()

  // It had settled when reconcile retired it.
  expect(onSettled).toHaveBeenCalledTimes(1)
  expect(onSettled).toHaveBeenCalledWith(true)
  expect(v['scrollState']).toBeNull()
})

test('onSettled: a command started from inside the final landing write is not retired with the one it replaces', async () => {
  const first = vi.fn()
  const second = vi.fn()
  let startSecond = false
  const { v, el, scroll, frame, sync } = setupSyncScroller(
    (written) => written,
    {
      onChange: (instance) => {
        if (!startSecond) return
        startSecond = false
        instance.scrollToOffset(3000, { onSettled: second })
      },
    },
  )

  v.scrollToOffset(1000, { onSettled: first })
  scroll(1000.6, true)
  scroll(1000.6, false)
  sync.on = true
  startSecond = true
  // The final write is reported at once, `isScrolling` changes, and the
  // consumer starts another command from that `onChange`.
  frame()
  await microtasks()

  expect(first).toHaveBeenCalledTimes(1)
  expect(first).toHaveBeenCalledWith(true)
  expect(el.scrollTop).toBe(3000)
  expect(v['scrollState']).not.toBeNull()
  expect(second).not.toHaveBeenCalled()

  frame()
  await microtasks()
  expect(second).toHaveBeenCalledTimes(1)
  expect(second).toHaveBeenCalledWith(true)
})

test('onSettled: followOnAppend takes over a scrollToEnd and reports it once the follow has landed', async () => {
  const onSettled = vi.fn()
  const { v, el, scroll, frame } = setupHandDrivenScroll({
    anchorTo: 'end',
    followOnAppend: true,
    getItemKey: (i) => i,
  })

  v.scrollToEnd({ onSettled })
  scroll(4800, true)
  // A row is appended before the command has settled.
  v.setOptions({ ...v.options, count: 101 })
  el.scrollHeight = 5050
  v._willUpdate()
  await microtasks()
  expect(el.scrollTop).toBe(4850)
  expect(onSettled).not.toHaveBeenCalled()

  scroll(4850, true)
  frame()
  frame()
  await microtasks()
  expect(onSettled).toHaveBeenCalledTimes(1)
  expect(onSettled).toHaveBeenCalledWith(true)
})

test('onSettled: followOnAppend takes over a scrollToEnd made on an empty list', async () => {
  const onSettled = vi.fn()
  const { v, el, scroll, frame } = setupHandDrivenScroll({
    count: 0,
    anchorTo: 'end',
    followOnAppend: true,
    getItemKey: (i) => i,
  })
  el.scrollHeight = 200

  v.scrollToEnd({ onSettled })
  // The first rows arrive before the command has settled.
  v.setOptions({ ...v.options, count: 10 })
  el.scrollHeight = 500
  v._willUpdate()
  await microtasks()
  expect(el.scrollTop).toBe(300)
  expect(onSettled).not.toHaveBeenCalled()

  scroll(300, true)
  frame()
  frame()
  await microtasks()
  expect(onSettled).toHaveBeenCalledTimes(1)
  expect(onSettled).toHaveBeenCalledWith(true)
})

test('onSettled: followOnAppend replacing a command that was not heading to the end reports false', async () => {
  const onSettled = vi.fn()
  const { v, el, scroll } = setupHandDrivenScroll({
    anchorTo: 'end',
    followOnAppend: true,
    getItemKey: (i) => i,
  })

  v.scrollToOffset(4800, { onSettled })
  scroll(4800, true)
  v.setOptions({ ...v.options, count: 101 })
  el.scrollHeight = 5050
  v._willUpdate()
  await microtasks()

  expect(el.scrollTop).toBe(4850)
  expect(onSettled).toHaveBeenCalledTimes(1)
  expect(onSettled).toHaveBeenCalledWith(false)
})

test.each([0, 20])(
  'onSettled: scrollToIndex(%i) reports false if the list empties before the command settles',
  async (index) => {
    const onSettled = vi.fn()
    const { v, el, frames } = setupHandDrivenScroll()
    v.scrollToIndex(index, { behavior: 'smooth', onSettled })

    // A filter removes all rows before the first scroll event.
    v.setOptions({ ...v.options, count: 0 })
    el.scrollHeight = el.clientHeight
    el.scrollTop = 0
    v._willUpdate()
    frames()
    await microtasks()

    expect(onSettled).toHaveBeenCalledTimes(1)
    expect(onSettled).toHaveBeenCalledWith(false)
  },
)

test('onSettled: scrollToEnd still reaches the end when the list empties', async () => {
  const onSettled = vi.fn()
  const { v, el, frames } = setupHandDrivenScroll()
  v.scrollToEnd({ behavior: 'smooth', onSettled })

  v.setOptions({ ...v.options, count: 0 })
  el.scrollHeight = el.clientHeight
  el.scrollTop = 0
  v._willUpdate()
  frames()
  await microtasks()

  expect(onSettled).toHaveBeenCalledTimes(1)
  expect(onSettled).toHaveBeenCalledWith(true)
})

test('onSettled: scrollToEnd on an empty list reports true, as the list is at its end', async () => {
  const onSettled = vi.fn()
  const { v, frame } = setupHandDrivenScroll({ count: 0 })

  v.scrollToEnd({ onSettled })
  frame()
  await microtasks()

  expect(onSettled).toHaveBeenCalledTimes(1)
  expect(onSettled).toHaveBeenCalledWith(true)
})

test.each([
  {
    command: 'scrollToEnd',
    run: (v: Virtualizer<any, any>, onSettled: (reached: boolean) => void) =>
      v.scrollToEnd({ onSettled }),
  },
  {
    command: 'scrollToIndex',
    run: (v: Virtualizer<any, any>, onSettled: (reached: boolean) => void) =>
      v.scrollToIndex(2, { align: 'end', onSettled }),
  },
])(
  'onSettled: $command reports true on an end-anchored list that fits its viewport after a row grew',
  async ({ run }) => {
    // Three rows estimated at 100px in a 400px viewport, anchored to the end.
    // The last row grows by 24px: the write that keeps the end pinned is
    // clamped to 0 with no scroll event. Left at 24, `scrollOffset` never
    // matches a target of 0 and the command ends on the safety valve.
    const onSettled = vi.fn()
    const { v, el, frames } = setupHandDrivenScroll({
      count: 3,
      estimateSize: () => 100,
      anchorTo: 'end',
      observeElementRect: (_inst, cb) => {
        cb({ width: 400, height: 400 })
        return () => {}
      },
    })
    el.clientHeight = 400
    el.scrollHeight = 400

    v.resizeItem(2, 124)
    v.getTotalSize()
    v._willUpdate()

    run(v, onSettled)
    frames(2)
    await microtasks()

    expect(el.scrollTop).toBe(0)
    expect(onSettled).toHaveBeenCalledTimes(1)
    expect(onSettled).toHaveBeenCalledWith(true)
  },
)

test('onSettled: a scrollToEnd made on an empty list goes to the end of rows that arrive without a follow', async () => {
  const onSettled = vi.fn()
  const { v, el, scroll, frame } = setupHandDrivenScroll({ count: 0 })
  el.scrollHeight = 200

  v.scrollToEnd({ onSettled })
  // The rows arrive before the command has settled, with no follow to take
  // it over. At offset 0 it would retire as reached, at the top of the list.
  v.setOptions({ ...v.options, count: 100 })
  el.scrollHeight = 5000
  v._willUpdate()

  frame()
  await microtasks()
  expect(onSettled).not.toHaveBeenCalled()
  expect(el.scrollTop).toBe(4800)

  scroll(4800, true)
  frame()
  frame()
  await microtasks()
  expect(onSettled).toHaveBeenCalledTimes(1)
  expect(onSettled).toHaveBeenCalledWith(true)
  expect(v.isAtEnd()).toBe(true)
})

// ─── rows a smooth command skipped are measured once it stops travelling ────
// While a smooth scroll travels, rows far from its target are not measured,
// at mount or at their ResizeObserver entry. A browser reports an entry
// only once per size, so the rows still mounted when the scroll stops would
// keep their estimate.

type SmoothRow = {
  index: number
  isConnected: boolean
  getAttribute: (name: string) => string | null
}

function setupSmoothBrowser() {
  const viewport = 600
  const rafs: Array<FrameRequestCallback> = []
  let clock = 0
  // A browser reports a newly observed element once, after the frame's
  // animation frame callbacks.
  const observed = new Set<SmoothRow>()
  let deliver: ResizeObserverCallback | null = null
  const mockWindow = {
    requestAnimationFrame: (cb: FrameRequestCallback) => rafs.push(cb),
    cancelAnimationFrame: () => {},
    performance: { now: () => clock },
    ResizeObserver: vi.fn(function (cb: ResizeObserverCallback) {
      deliver = cb
      return {
        observe: (target: SmoothRow) => observed.add(target),
        unobserve: (target: SmoothRow) => observed.delete(target),
        disconnect: () => observed.clear(),
      }
    }),
  }
  const el = {
    scrollTop: 0,
    scrollLeft: 0,
    scrollHeight: 0,
    clientHeight: viewport,
    offsetHeight: viewport,
    ownerDocument: { defaultView: mockWindow },
  }
  const max = () => Math.max(0, el.scrollHeight - viewport)
  // Rows whose element changed size from the model's default.
  const resized = new Map<number, number>()
  const realSize = (index: number) =>
    resized.get(index) ?? 30 + ((index * 37) % 50)
  let smoothTarget: number | null = null
  let reported = 0
  let scrollCallback: ((offset: number, isScrolling: boolean) => void) | null =
    null
  const v = new Virtualizer({
    count: 2000,
    estimateSize: () => 50,
    getScrollElement: () => el as any,
    measureElement: (node) => realSize((node as unknown as SmoothRow).index),
    scrollToFn: (offset, { adjustments = 0, behavior }) => {
      const to = Math.round(Math.max(0, Math.min(offset + adjustments, max())))
      if (behavior === 'smooth') {
        smoothTarget = to
      } else {
        smoothTarget = null
        el.scrollTop = to
      }
    },
    observeElementRect: (_inst, cb) => {
      cb({ width: 400, height: viewport })
      return () => {}
    },
    observeElementOffset: (_inst, cb) => {
      scrollCallback = cb
      cb(0, false)
      return () => {}
    },
  })
  const rows = new Map<number, SmoothRow>()
  // What an adapter does on render: mount and measure the rows in the
  // range, drop the others, and size the container.
  const render = () => {
    const items = v.getVirtualItems()
    const keep = new Set(items.map((item) => item.index))
    for (const item of items) {
      let row = rows.get(item.index)
      if (!row) {
        const node: SmoothRow = {
          index: item.index,
          isConnected: true,
          getAttribute: (name) =>
            name === 'data-index' ? String(node.index) : null,
        }
        rows.set(item.index, (row = node))
      }
      v.measureElement(row as any)
    }
    let dropped = false
    for (const [index, row] of rows) {
      if (!keep.has(index)) {
        row.isConnected = false
        rows.delete(index)
        dropped = true
      }
    }
    if (dropped) v.measureElement(null)
    v._willUpdate()
    el.scrollHeight = v.getTotalSize()
  }
  // One frame: a smooth animation moves half the way, its scroll event
  // comes in, then animation frame callbacks and ResizeObserver entries.
  const frame = () => {
    clock += 16
    if (smoothTarget !== null) {
      const step = (smoothTarget - el.scrollTop) / 2
      el.scrollTop =
        Math.abs(step) < 1 ? smoothTarget : Math.round(el.scrollTop + step)
      if (el.scrollTop === smoothTarget) smoothTarget = null
    }
    if (el.scrollTop !== reported) {
      reported = el.scrollTop
      scrollCallback!(reported, true)
    }
    render()
    rafs.splice(0).forEach((cb) => cb(clock))
    if (observed.size > 0) {
      const targets = [...observed]
      observed.clear()
      deliver!(
        targets.map((target) => ({ target }) as unknown as ResizeObserverEntry),
        {} as ResizeObserver,
      )
      render()
    }
  }
  const frames = (n: number) => {
    for (let i = 0; i < n; i++) frame()
  }
  // The mounted rows whose layout size is not the size of their element.
  const unmeasured = () =>
    v
      .getVirtualItems()
      .filter((item) => item.size !== realSize(item.index))
      .map((item) => item.index)

  v._willUpdate()
  render()
  frames(3)
  // A user gesture stops a native smooth scroll.
  const stopAnimation = () => {
    smoothTarget = null
  }
  return {
    v,
    el,
    frame,
    frames,
    unmeasured,
    stopAnimation,
    observed,
    resized,
  }
}

test('a smooth scrollToOffset leaves no mounted row at its estimate', async () => {
  const { v, frames, unmeasured } = setupSmoothBrowser()
  const onSettled = vi.fn()

  v.scrollToOffset(30000, { behavior: 'smooth', onSettled })
  frames(60)
  await microtasks()

  expect(onSettled).toHaveBeenCalledWith(true)
  expect(unmeasured()).toEqual([])
})

test('a smooth scrollBy leaves no mounted row at its estimate', async () => {
  const { v, frames, unmeasured } = setupSmoothBrowser()
  const onSettled = vi.fn()

  v.scrollBy(400, { behavior: 'smooth', onSettled })
  frames(60)
  await microtasks()

  expect(onSettled).toHaveBeenCalledWith(true)
  expect(unmeasured()).toEqual([])
})

test('a smooth scrollToIndex measures the rows it skipped and still lands on its target', async () => {
  const { v, el, frames, unmeasured } = setupSmoothBrowser()
  const onSettled = vi.fn()

  v.scrollToIndex(211, { align: 'start', behavior: 'smooth', onSettled })
  frames(60)
  await microtasks()

  expect(onSettled).toHaveBeenCalledWith(true)
  expect(unmeasured()).toEqual([])
  expect(v.getMeasurements()[211]!.start).toBe(el.scrollTop)
})

test('rows a smooth scroll passes by are not measured while it travels', () => {
  const { v, frame, unmeasured } = setupSmoothBrowser()

  v.scrollToIndex(1000, { align: 'start', behavior: 'smooth' })
  frame()

  expect(v['scrollState']?.phase).toBe('smooth')
  expect(unmeasured().length).toBeGreaterThan(0)
})

test('the rows a smooth scroll skipped are measured when it is cancelled', () => {
  const { v, frame, frames, unmeasured, stopAnimation } = setupSmoothBrowser()

  v.scrollToIndex(1000, { align: 'start', behavior: 'smooth' })
  frame()
  expect(unmeasured().length).toBeGreaterThan(0)

  stopAnimation()
  v.cancelScroll()
  frames(1)

  expect(unmeasured()).toEqual([])
})

test('unmounting during a smooth scroll leaves no row observed', () => {
  const { v, frame, observed } = setupSmoothBrowser()
  const unmount = v._didMount()

  v.scrollToIndex(1000, { align: 'start', behavior: 'smooth' })
  frame()
  unmount()

  expect(observed.size).toBe(0)
})

test('a row that remounts while a smooth scroll travels backward is corrected as a remount when it is cancelled', () => {
  const { v, el, frame, frames, stopAnimation, resized } = setupSmoothBrowser()
  // Where row `index` is drawn in the viewport.
  const top = (index: number) =>
    v.getMeasurements()[index]!.start - el.scrollTop

  // Row 499 is measured, then leaves the range and grows by 100px.
  v.scrollToIndex(500, { align: 'start' })
  frames(5)
  const at = v.getMeasurements()[500]!.start + 25
  v.scrollToOffset(at + 2000)
  frames(5)
  resized.set(499, v.getMeasurements()[499]!.size + 100)

  // Backward, toward a target far from row 499: the first step lands with
  // row 500 25px above the viewport, and row 499 mounts in the overscan.
  v.scrollToOffset(2 * at - el.scrollTop, { behavior: 'smooth' })
  frame()
  expect(v['scrollState']?.phase).toBe('smooth')
  expect(el.scrollTop).toBe(at)
  expect(top(500)).toBe(-25)
  expect(v.getVirtualItems().some((item) => item.index === 499)).toBe(true)
  // Far from the target, its entry is not measured.
  expect(v.getMeasurements()[499]!.size).toBe(resized.get(499)! - 100)

  stopAnimation()
  v.cancelScroll()
  frames(1)

  expect(v.getMeasurements()[499]!.size).toBe(resized.get(499))
  expect(top(500)).toBe(-25)
})
