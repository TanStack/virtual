import { expect, test, vi } from 'vitest'
import {
  Virtualizer,
  observeElementOffset,
  observeElementRect,
} from '../src/index'

// ─── resizeItem / measurement cache invalidation ─────────────────────────────
// These tests pin down the contract that resizeItem invalidates the
// getMeasurements memo so subsequent reads reflect the new sizes.
// They guard against regressions when changing the invalidation mechanism
// (e.g. Map clone → version counter).

test('resizeItem should persist size for a single index', () => {
  const virtualizer = new Virtualizer({
    count: 5,
    estimateSize: () => 50,
    getScrollElement: () => null,
    scrollToFn: vi.fn(),
    observeElementRect: vi.fn(),
    observeElementOffset: vi.fn(),
  })

  // Seed measurementsCache
  virtualizer['getMeasurements']()

  virtualizer.resizeItem(2, 130)

  const measurements = virtualizer['getMeasurements']()
  expect(measurements[2]!.size).toBe(130)
  // Items after should be shifted by the delta (130 - 50 = 80)
  expect(measurements[3]!.start).toBe(50 + 50 + 130)
  expect(measurements[4]!.start).toBe(50 + 50 + 130 + 50)
})

test('resizeItem should persist sizes across many sequential calls', () => {
  const N = 50
  const virtualizer = new Virtualizer({
    count: N,
    estimateSize: () => 10,
    getScrollElement: () => null,
    scrollToFn: vi.fn(),
    observeElementRect: vi.fn(),
    observeElementOffset: vi.fn(),
  })

  virtualizer['getMeasurements']()

  // Resize every item to a unique size
  for (let i = 0; i < N; i++) {
    virtualizer.resizeItem(i, 100 + i)
  }

  const measurements = virtualizer['getMeasurements']()
  let runningStart = 0
  for (let i = 0; i < N; i++) {
    expect(measurements[i]!.size).toBe(100 + i)
    expect(measurements[i]!.start).toBe(runningStart)
    runningStart += 100 + i
  }
})

test('resizeItem should invalidate getMeasurements memo even when same key resized twice', () => {
  const virtualizer = new Virtualizer({
    count: 3,
    estimateSize: () => 50,
    getScrollElement: () => null,
    scrollToFn: vi.fn(),
    observeElementRect: vi.fn(),
    observeElementOffset: vi.fn(),
  })

  virtualizer['getMeasurements']()

  virtualizer.resizeItem(1, 100)
  expect(virtualizer['getMeasurements']()[1]!.size).toBe(100)

  virtualizer.resizeItem(1, 200)
  expect(virtualizer['getMeasurements']()[1]!.size).toBe(200)

  virtualizer.resizeItem(1, 75)
  expect(virtualizer['getMeasurements']()[1]!.size).toBe(75)
})

test('resizeItem with same size as cached should be a no-op (no invalidation)', () => {
  const virtualizer = new Virtualizer({
    count: 3,
    estimateSize: () => 50,
    getScrollElement: () => null,
    scrollToFn: vi.fn(),
    observeElementRect: vi.fn(),
    observeElementOffset: vi.fn(),
  })

  virtualizer['getMeasurements']()
  virtualizer.resizeItem(0, 80)
  const before = virtualizer['getMeasurements']()
  const beforeRef = before
  // Same value, should short-circuit (delta === 0)
  virtualizer.resizeItem(0, 80)
  const after = virtualizer['getMeasurements']()
  // Memo should return the same array reference
  expect(after).toBe(beforeRef)
})

test('measure() should clear size cache and lane assignments', () => {
  const virtualizer = new Virtualizer({
    count: 4,
    lanes: 2,
    estimateSize: () => 50,
    getScrollElement: () => null,
    scrollToFn: vi.fn(),
    observeElementRect: vi.fn(),
    observeElementOffset: vi.fn(),
  })

  virtualizer['getMeasurements']()
  virtualizer.resizeItem(0, 200)
  virtualizer.resizeItem(1, 100)

  expect(virtualizer['itemSizeCache'].size).toBe(2)
  expect(virtualizer['laneAssignments'].size).toBeGreaterThan(0)

  virtualizer.measure()

  expect(virtualizer['itemSizeCache'].size).toBe(0)
  expect(virtualizer['laneAssignments'].size).toBe(0)

  // After measure(), sizes should fall back to estimateSize
  const measurements = virtualizer['getMeasurements']()
  expect(measurements[0]!.size).toBe(50)
  expect(measurements[1]!.size).toBe(50)
})

test('measure() should fully invalidate when a later index was dirtied without an intervening getMeasurements()', () => {
  // Regression: measure() used to clear itemSizeCache but not pendingMin.
  // If resizeItem() had been called without a subsequent getMeasurements()
  // to flush pendingMin, the next rebuild would preserve measurementsCache
  // entries before that index — even though measure() is supposed to wipe
  // everything.
  const virtualizer = new Virtualizer({
    count: 6,
    estimateSize: () => 50,
    getScrollElement: () => null,
    scrollToFn: vi.fn(),
    observeElementRect: vi.fn(),
    observeElementOffset: vi.fn(),
  })

  // Seed item 0 with a non-estimate size, then flush so it's in measurementsCache.
  virtualizer.resizeItem(0, 999)
  virtualizer['getMeasurements']()
  // Now dirty a later index without flushing — pendingMin will be 2.
  virtualizer.resizeItem(2, 888)
  expect(virtualizer['pendingMin']).toBe(2)

  virtualizer.measure()

  // After measure(), pendingMin must be null so the rebuild starts at 0
  // and discards the stale item-0 entry.
  expect(virtualizer['pendingMin']).toBe(null)

  const m = virtualizer['getMeasurements']()
  expect(m[0]!.size).toBe(50)
  expect(m[2]!.size).toBe(50)
})

test('measure() should fully invalidate when an item is resized before the next getMeasurements()', () => {
  const virtualizer = new Virtualizer({
    count: 6,
    estimateSize: () => 50,
    getScrollElement: () => null,
    scrollToFn: vi.fn(),
    observeElementRect: vi.fn(),
    observeElementOffset: vi.fn(),
  })

  virtualizer.resizeItem(0, 999)
  virtualizer['getMeasurements']()

  virtualizer.measure()
  virtualizer.resizeItem(2, 888)

  const m = virtualizer['getMeasurements']()
  expect(m[0]!.size).toBe(50)
  expect(m[2]!.start).toBe(100)
  expect(m[2]!.size).toBe(888)
  expect(virtualizer.getTotalSize()).toBe(50 * 5 + 888)
})

test('resizeItem() right after measure() should keep a size equal to the one measure() cleared', () => {
  const virtualizer = new Virtualizer({
    count: 6,
    estimateSize: () => 50,
    getScrollElement: () => null,
    scrollToFn: vi.fn(),
    observeElementRect: vi.fn(),
    observeElementOffset: vi.fn(),
  })

  virtualizer.resizeItem(0, 200)
  virtualizer['getMeasurements']()

  virtualizer.measure()
  virtualizer.resizeItem(0, 200)

  const m = virtualizer['getMeasurements']()
  expect(m[0]!.size).toBe(200)
  expect(m[1]!.start).toBe(200)
})

test('measure() should trigger a re-measurement on subsequent getMeasurements', () => {
  let sizeFn = (i: number) => 50
  const virtualizer = new Virtualizer({
    count: 3,
    estimateSize: (i) => sizeFn(i),
    getScrollElement: () => null,
    scrollToFn: vi.fn(),
    observeElementRect: vi.fn(),
    observeElementOffset: vi.fn(),
  })

  const before = virtualizer['getMeasurements']()
  expect(before[0]!.size).toBe(50)

  // Change the estimateSize function via setOptions
  sizeFn = () => 100
  virtualizer.measure()

  const after = virtualizer['getMeasurements']()
  expect(after[0]!.size).toBe(100)
})

test('measure({ keepMeasured: true }) applies a new estimate and keeps measured sizes', () => {
  let estimate = 50
  const virtualizer = new Virtualizer({
    count: 4,
    estimateSize: () => estimate,
    getScrollElement: () => null,
    scrollToFn: vi.fn(),
    observeElementRect: vi.fn(),
    observeElementOffset: vi.fn(),
  })

  virtualizer.resizeItem(1, 200)
  virtualizer['getMeasurements']()
  // A later index dirtied without a flush must not keep the old estimate
  // for the items before it.
  virtualizer.resizeItem(3, 30)

  estimate = 100
  virtualizer.measure({ keepMeasured: true })

  const m = virtualizer['getMeasurements']()
  expect(m.map((item) => [item.start, item.size])).toEqual([
    [0, 100],
    [100, 200],
    [300, 100],
    [400, 30],
  ])
  expect(virtualizer.getTotalSize()).toBe(430)
})

test('measure({ keepMeasured: true }) keeps lane assignments', () => {
  let estimate = 50
  const virtualizer = new Virtualizer({
    count: 6,
    lanes: 2,
    estimateSize: () => estimate,
    getScrollElement: () => null,
    scrollToFn: vi.fn(),
    observeElementRect: vi.fn(),
    observeElementOffset: vi.fn(),
  })

  virtualizer['getMeasurements']()
  virtualizer.resizeItem(0, 300)
  const lanesBefore = virtualizer['getMeasurements']().map((item) => item.lane)

  estimate = 80
  virtualizer.measure({ keepMeasured: true })

  const m = virtualizer['getMeasurements']()
  expect(m.map((item) => item.lane)).toEqual(lanesBefore)
  expect(m[0]!.size).toBe(300)
  expect(m.slice(1).map((item) => item.size)).toEqual([80, 80, 80, 80, 80])
})

test('resizeItem on unknown index is a no-op', () => {
  const virtualizer = new Virtualizer({
    count: 3,
    estimateSize: () => 50,
    getScrollElement: () => null,
    scrollToFn: vi.fn(),
    observeElementRect: vi.fn(),
    observeElementOffset: vi.fn(),
  })

  virtualizer['getMeasurements']()
  // Index out of bounds — should not crash
  expect(() => virtualizer.resizeItem(99, 100)).not.toThrow()

  // Cache should be untouched
  expect(virtualizer['itemSizeCache'].size).toBe(0)
})

test('resizeItem out-of-order should produce correct positions regardless of measurement order', () => {
  const N = 10
  const virtualizer = new Virtualizer({
    count: N,
    estimateSize: () => 20,
    getScrollElement: () => null,
    scrollToFn: vi.fn(),
    observeElementRect: vi.fn(),
    observeElementOffset: vi.fn(),
  })

  virtualizer['getMeasurements']()

  // Resize in reverse order — should still produce a valid prefix-sum
  for (let i = N - 1; i >= 0; i--) {
    virtualizer.resizeItem(i, 30 + i)
  }

  const measurements = virtualizer['getMeasurements']()
  let runningStart = 0
  for (let i = 0; i < N; i++) {
    expect(measurements[i]!.size).toBe(30 + i)
    expect(measurements[i]!.start).toBe(runningStart)
    runningStart += 30 + i
  }
})

test('getMeasurements memo should return same array reference when nothing changed', () => {
  const virtualizer = new Virtualizer({
    count: 5,
    estimateSize: () => 50,
    getScrollElement: () => null,
    scrollToFn: vi.fn(),
    observeElementRect: vi.fn(),
    observeElementOffset: vi.fn(),
  })

  const a = virtualizer['getMeasurements']()
  const b = virtualizer['getMeasurements']()
  expect(a).toBe(b)
})

test('getMeasurements memo should return new array reference after resizeItem', () => {
  const virtualizer = new Virtualizer({
    count: 5,
    estimateSize: () => 50,
    getScrollElement: () => null,
    scrollToFn: vi.fn(),
    observeElementRect: vi.fn(),
    observeElementOffset: vi.fn(),
  })

  const a = virtualizer['getMeasurements']()
  virtualizer.resizeItem(0, 100)
  const b = virtualizer['getMeasurements']()
  expect(a).not.toBe(b)
  expect(b[0]!.size).toBe(100)
})

// The public reads must agree with each other between a size change and the
// next render, which is the first thing to rebuild the measurements: an
// adapter that re-renders asynchronously (React without flushSync) has not
// rendered yet when an event handler or a layout effect calls into the
// instance.

test.each([
  {
    change: 'resizeItem',
    apply: (v: Virtualizer<any, any>) => v.resizeItem(0, 200),
    offset: 700,
  },
  {
    change: 'measure',
    apply: (v: Virtualizer<any, any>) => v.measure(),
    offset: 500,
  },
])(
  'getOffsetForIndex reflects $change made since the last render',
  ({ apply, offset }) => {
    const el = {
      scrollTop: 0,
      scrollHeight: 10000,
      clientHeight: 200,
      ownerDocument: { defaultView: null },
    } as unknown as HTMLDivElement
    const virtualizer = new Virtualizer({
      count: 100,
      estimateSize: () => 50,
      getScrollElement: () => el,
      scrollToFn: vi.fn(),
      observeElementRect: (_instance, cb) => {
        cb({ width: 400, height: 200 })
      },
      observeElementOffset: (_instance, cb) => {
        cb(0, false)
      },
    })
    virtualizer._willUpdate()
    virtualizer.resizeItem(1, 100)
    virtualizer.getVirtualItems()

    apply(virtualizer)

    // Read first: any other read rebuilds the measurements and hides it.
    expect(virtualizer.getOffsetForIndex(10, 'start')?.[0]).toBe(offset)
    expect(virtualizer.getVirtualItemForOffset(offset)?.index).toBe(10)
  },
)

test('getOffsetForIndex reflects a ResizeObserver measurement before the render it schedules', () => {
  // onChange only schedules the render, as React's adapter does for a
  // notify that did not move the scroll position.
  const { virtualizer, sizes, deliver } = setupResizeBatch(() => {})

  // Item 5 (500..600) is below the fold at offset 450: no scroll adjustment.
  sizes.set(5, 160)
  deliver([5])

  expect(virtualizer.getOffsetForIndex(8, 'start')?.[0]).toBe(860)
  expect(virtualizer.getVirtualItemForOffset(860)?.index).toBe(8)
  expect(virtualizer.getTotalSize()).toBe(1960)
})

// ─── elementsCache leak: disconnected node cleanup ───────────────────────────

test('RO callback should remove disconnected node from elementsCache', () => {
  // Pins down that when the ResizeObserver fires for a node that has been
  // disconnected from the DOM, that node is removed from elementsCache.
  // Without the fix, elementsCache accumulates stale entries.
  let roCallback: ResizeObserverCallback | null = null
  const MockResizeObserver = vi.fn(function (cb: ResizeObserverCallback) {
    roCallback = cb
    return {
      observe: vi.fn(),
      unobserve: vi.fn(),
      disconnect: vi.fn(),
    }
  })

  const mockWindow = {
    requestAnimationFrame: vi.fn(),
    cancelAnimationFrame: vi.fn(),
    performance: { now: () => Date.now() },
    ResizeObserver: MockResizeObserver,
  }

  const mockScrollElement = {
    scrollTop: 0,
    scrollLeft: 0,
    scrollWidth: 1000,
    scrollHeight: 5000,
    offsetWidth: 400,
    offsetHeight: 600,
    ownerDocument: { defaultView: mockWindow },
  } as unknown as HTMLDivElement

  const virtualizer = new Virtualizer({
    count: 10,
    estimateSize: () => 50,
    getScrollElement: () => mockScrollElement,
    scrollToFn: vi.fn(),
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

  // Simulate React mounting an element by calling measureElement ref callback
  const node = {
    getAttribute: (name: string) => (name === 'data-index' ? '3' : null),
    getBoundingClientRect: () => ({ height: 50, width: 400 }),
    isConnected: true,
    setAttribute: vi.fn(),
  } as unknown as HTMLElement

  virtualizer.measureElement(node)
  expect(virtualizer.elementsCache.get(3)).toBe(node)

  // Now simulate the node being disconnected from DOM
  ;(node as any).isConnected = false

  // Fire the RO callback for this node — pretending it just resized
  expect(roCallback).not.toBeNull()
  roCallback!(
    [
      {
        target: node,
        contentRect: { height: 50, width: 400 } as DOMRectReadOnly,
        borderBoxSize: [{ blockSize: 50, inlineSize: 400 }],
        contentBoxSize: [{ blockSize: 50, inlineSize: 400 }],
        devicePixelContentBoxSize: [{ blockSize: 50, inlineSize: 400 }],
      } as ResizeObserverEntry,
    ],
    {} as ResizeObserver,
  )

  // elementsCache should no longer contain the disconnected node
  expect(virtualizer.elementsCache.has(3)).toBe(false)
})

test('RO callback finds a disconnected node without scanning elementsCache', () => {
  let roCallback: ResizeObserverCallback | null = null
  const MockResizeObserver = vi.fn(function (cb: ResizeObserverCallback) {
    roCallback = cb
    return { observe: vi.fn(), unobserve: vi.fn(), disconnect: vi.fn() }
  })
  const mockScrollElement = {
    scrollTop: 0,
    scrollLeft: 0,
    scrollWidth: 1000,
    scrollHeight: 5000,
    offsetWidth: 400,
    offsetHeight: 600,
    ownerDocument: {
      defaultView: {
        requestAnimationFrame: vi.fn(),
        cancelAnimationFrame: vi.fn(),
        performance: { now: () => Date.now() },
        ResizeObserver: MockResizeObserver,
      },
    },
  } as unknown as HTMLDivElement

  const virtualizer = new Virtualizer({
    count: 10,
    estimateSize: () => 50,
    getScrollElement: () => mockScrollElement,
    scrollToFn: vi.fn(),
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

  const nodes = [0, 1, 2].map(
    (index) =>
      ({
        getAttribute: (name: string) =>
          name === 'data-index' ? String(index) : null,
        getBoundingClientRect: () => ({ height: 50, width: 400 }),
        isConnected: true,
        setAttribute: vi.fn(),
      }) as unknown as HTMLElement,
  )
  nodes.forEach((node) => virtualizer.measureElement(node))
  ;(nodes[1] as any).isConnected = false

  // With hundreds of rows detaching in one delivery, a scan per row adds
  // up to rows². The node's own key is enough to find its entry.
  const scan = vi.spyOn(virtualizer.elementsCache, Symbol.iterator)
  roCallback!(
    [
      {
        target: nodes[1]!,
        contentRect: { height: 50, width: 400 } as DOMRectReadOnly,
        borderBoxSize: [{ blockSize: 50, inlineSize: 400 }],
        contentBoxSize: [{ blockSize: 50, inlineSize: 400 }],
        devicePixelContentBoxSize: [{ blockSize: 50, inlineSize: 400 }],
      } as ResizeObserverEntry,
    ],
    {} as ResizeObserver,
  )

  expect(scan).not.toHaveBeenCalled()
  expect([...virtualizer.elementsCache.keys()]).toEqual([0, 2])
})

test('measureElement should not cache a 0 size for a node that is not connected yet', () => {
  // Vue calls function refs during patch, before the parent is inserted,
  // so measureElement can receive a node whose offsetHeight is still 0.
  let roCallback: ResizeObserverCallback | null = null
  const observe = vi.fn()
  const MockResizeObserver = vi.fn(function (cb: ResizeObserverCallback) {
    roCallback = cb
    return {
      observe,
      unobserve: vi.fn(),
      disconnect: vi.fn(),
    }
  })

  const mockWindow = {
    requestAnimationFrame: vi.fn(),
    cancelAnimationFrame: vi.fn(),
    performance: { now: () => Date.now() },
    ResizeObserver: MockResizeObserver,
  }

  const mockScrollElement = {
    scrollTop: 0,
    scrollLeft: 0,
    scrollWidth: 1000,
    scrollHeight: 5000,
    offsetWidth: 400,
    offsetHeight: 600,
    ownerDocument: { defaultView: mockWindow },
  } as unknown as HTMLDivElement

  const virtualizer = new Virtualizer({
    count: 10,
    estimateSize: () => 50,
    getScrollElement: () => mockScrollElement,
    scrollToFn: vi.fn(),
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

  const nodes = [0, 1, 2].map(
    (index) =>
      ({
        getAttribute: (name: string) =>
          name === 'data-index' ? String(index) : null,
        isConnected: false,
        offsetHeight: 0,
        offsetWidth: 0,
        setAttribute: vi.fn(),
      }) as unknown as HTMLElement,
  )

  nodes.forEach((node) => virtualizer.measureElement(node))

  // Observed, but the 0 isn't cached: items keep their estimated positions.
  expect(observe).toHaveBeenCalledTimes(3)
  expect(virtualizer.elementsCache.get(1)).toBe(nodes[1])
  expect(
    virtualizer
      .getVirtualItems()
      .slice(0, 3)
      .map((item) => item.start),
  ).toEqual([0, 50, 100])

  nodes.forEach((node) => {
    ;(node as any).isConnected = true
  })
  roCallback!(
    nodes.map(
      (node) =>
        ({
          target: node,
          contentRect: { height: 60, width: 400 } as DOMRectReadOnly,
          borderBoxSize: [{ blockSize: 60, inlineSize: 400 }],
          contentBoxSize: [{ blockSize: 60, inlineSize: 400 }],
          devicePixelContentBoxSize: [{ blockSize: 60, inlineSize: 400 }],
        }) as ResizeObserverEntry,
    ),
    {} as ResizeObserver,
  )

  expect(
    virtualizer
      .getVirtualItems()
      .slice(0, 3)
      .map((item) => item.start),
  ).toEqual([0, 60, 120])
})

test('RO callback should not delete cache entry if node was replaced by React', () => {
  // Edge case: if React unmounts node A and mounts node B for the same key,
  // a delayed RO callback for the now-disconnected node A must not delete
  // the entry that now points to node B.
  let roCallback: ResizeObserverCallback | null = null
  const MockResizeObserver = vi.fn(function (cb: ResizeObserverCallback) {
    roCallback = cb
    return {
      observe: vi.fn(),
      unobserve: vi.fn(),
      disconnect: vi.fn(),
    }
  })

  const mockWindow = {
    requestAnimationFrame: vi.fn(),
    cancelAnimationFrame: vi.fn(),
    performance: { now: () => Date.now() },
    ResizeObserver: MockResizeObserver,
  }

  const mockScrollElement = {
    scrollTop: 0,
    scrollLeft: 0,
    scrollWidth: 1000,
    scrollHeight: 5000,
    offsetWidth: 400,
    offsetHeight: 600,
    ownerDocument: { defaultView: mockWindow },
  } as unknown as HTMLDivElement

  const virtualizer = new Virtualizer({
    count: 10,
    estimateSize: () => 50,
    getScrollElement: () => mockScrollElement,
    scrollToFn: vi.fn(),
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

  // Mount nodeA at index 3
  const nodeA = {
    getAttribute: () => '3',
    getBoundingClientRect: () => ({ height: 50, width: 400 }),
    isConnected: true,
    setAttribute: vi.fn(),
  } as unknown as HTMLElement
  virtualizer.measureElement(nodeA)
  expect(virtualizer.elementsCache.get(3)).toBe(nodeA)

  // Mount nodeB for the same index — replaces nodeA in elementsCache
  const nodeB = {
    getAttribute: () => '3',
    getBoundingClientRect: () => ({ height: 50, width: 400 }),
    isConnected: true,
    setAttribute: vi.fn(),
  } as unknown as HTMLElement
  virtualizer.measureElement(nodeB)
  expect(virtualizer.elementsCache.get(3)).toBe(nodeB)

  // Now fire a delayed RO callback for the now-disconnected nodeA.
  // This must NOT delete elementsCache[3] (which points to nodeB).
  ;(nodeA as any).isConnected = false
  roCallback!(
    [
      {
        target: nodeA,
        contentRect: { height: 50, width: 400 } as DOMRectReadOnly,
        borderBoxSize: [{ blockSize: 50, inlineSize: 400 }],
        contentBoxSize: [{ blockSize: 50, inlineSize: 400 }],
        devicePixelContentBoxSize: [{ blockSize: 50, inlineSize: 400 }],
      } as ResizeObserverEntry,
    ],
    {} as ResizeObserver,
  )

  expect(virtualizer.elementsCache.get(3)).toBe(nodeB)
})

// A ResizeObserver mock that follows the spec where these tests need it:
// observing a new element queues one initial entry, observing an element that
// is already observed does nothing, and unobserving drops any queued entry.
function createMovedNodeHarness(
  options: { getItemKey?: (index: number) => number | string } = {},
) {
  const observed = new Set<HTMLElement>()
  const queued = new Set<HTMLElement>()
  let roCallback: ResizeObserverCallback | null = null
  const MockResizeObserver = vi.fn(function (cb: ResizeObserverCallback) {
    roCallback = cb
    return {
      observe: (el: HTMLElement) => {
        if (!observed.has(el)) {
          observed.add(el)
          queued.add(el)
        }
      },
      unobserve: (el: HTMLElement) => {
        observed.delete(el)
        queued.delete(el)
      },
      disconnect: () => {
        observed.clear()
        queued.clear()
      },
    }
  })

  const mockWindow = {
    requestAnimationFrame: vi.fn(),
    cancelAnimationFrame: vi.fn(),
    performance: { now: () => Date.now() },
    ResizeObserver: MockResizeObserver,
  }

  const mockScrollElement = {
    scrollTop: 0,
    scrollLeft: 0,
    scrollWidth: 1000,
    scrollHeight: 5000,
    offsetWidth: 400,
    offsetHeight: 600,
    ownerDocument: { defaultView: mockWindow },
  } as unknown as HTMLDivElement

  const virtualizer = new Virtualizer<HTMLDivElement, HTMLElement>({
    count: 10,
    // Differs from every node height below, so each first measurement is stored.
    estimateSize: () => 50,
    getScrollElement: () => mockScrollElement,
    scrollToFn: vi.fn(),
    observeElementRect: (_inst, cb) => {
      cb({ width: 400, height: 600 })
      return () => {}
    },
    observeElementOffset: (_inst, cb) => {
      cb(0, false)
      return () => {}
    },
    ...options,
  })

  virtualizer._willUpdate()

  const createNode = (index: number, height: number) => {
    const node = {
      index,
      offsetHeight: height,
      isConnected: true,
      getAttribute: () => String(node.index),
    }
    return node as unknown as HTMLElement & { index: number }
  }

  // Deliver the queued entries the way the browser would on the next frame.
  const flushResizeObserver = () => {
    const entries = [...queued].map(
      (target) =>
        ({
          target,
          borderBoxSize: [{ blockSize: target.offsetHeight, inlineSize: 400 }],
        }) as unknown as ResizeObserverEntry,
    )
    queued.clear()
    if (entries.length) {
      roCallback!(entries, {} as ResizeObserver)
    }
  }

  // Change a node's height; only an observed node gets an entry for it.
  const resizeNode = (node: HTMLElement, height: number) => {
    ;(node as any).offsetHeight = height
    if (observed.has(node)) {
      queued.add(node)
    }
  }

  return { virtualizer, observed, createNode, resizeNode, flushResizeObserver }
}

test('measureElement keeps observing nodes that trade indexes (index keys)', () => {
  // Rows are keyed by item in the framework and by index in the virtualizer.
  // After a reorder the same two DOM nodes come back with each other's index.
  const { virtualizer, observed, createNode, flushResizeObserver } =
    createMovedNodeHarness()

  const nodeA = createNode(1, 40)
  const nodeB = createNode(2, 100)
  virtualizer.measureElement(nodeA)
  virtualizer.measureElement(nodeB)
  flushResizeObserver()
  expect(virtualizer.itemSizeCache.get(1)).toBe(40)
  expect(virtualizer.itemSizeCache.get(2)).toBe(100)

  nodeB.index = 1
  nodeA.index = 2
  virtualizer.measureElement(nodeB)
  virtualizer.measureElement(nodeA)
  flushResizeObserver()

  expect(virtualizer.elementsCache.get(1)).toBe(nodeB)
  expect(virtualizer.elementsCache.get(2)).toBe(nodeA)
  expect(observed.has(nodeA)).toBe(true)
  expect(observed.has(nodeB)).toBe(true)
  expect(virtualizer.itemSizeCache.get(1)).toBe(100)
  expect(virtualizer.itemSizeCache.get(2)).toBe(40)
})

test('measureElement keeps observing nodes whose keys trade places (item keys)', () => {
  // Rows are keyed by index in the framework and by item in the virtualizer.
  // After a reorder each DOM node keeps its index but stands for the other key.
  let order = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j']
  const { virtualizer, observed, createNode, resizeNode, flushResizeObserver } =
    createMovedNodeHarness({ getItemKey: (index) => order[index]! })

  const node0 = createNode(0, 40)
  const node1 = createNode(1, 100)
  virtualizer.measureElement(node0)
  virtualizer.measureElement(node1)
  flushResizeObserver()
  expect(virtualizer.itemSizeCache.get('a')).toBe(40)
  expect(virtualizer.itemSizeCache.get('b')).toBe(100)

  order = ['b', 'a', ...order.slice(2)]
  virtualizer.setOptions({ ...virtualizer.options })
  virtualizer.measureElement(node0)
  virtualizer.measureElement(node1)
  flushResizeObserver()

  expect(virtualizer.elementsCache.get('b')).toBe(node0)
  expect(virtualizer.elementsCache.get('a')).toBe(node1)
  expect(observed.has(node0)).toBe(true)
  expect(observed.has(node1)).toBe(true)

  // node0 now renders item b and grows; the resize must still reach the cache.
  resizeNode(node0, 220)
  flushResizeObserver()
  expect(virtualizer.itemSizeCache.get('b')).toBe(220)
})

test('measureElement drops the old key of a node that moved to a new index', () => {
  // The row above was removed: the surviving node moves up one index and a
  // new node later mounts at the index it left.
  const { virtualizer, observed, createNode, flushResizeObserver } =
    createMovedNodeHarness()

  const nodeA = createNode(1, 40)
  const nodeB = createNode(2, 100)
  virtualizer.measureElement(nodeA)
  virtualizer.measureElement(nodeB)
  flushResizeObserver()
  ;(nodeA as any).isConnected = false
  virtualizer.measureElement(null)
  nodeB.index = 1
  virtualizer.measureElement(nodeB)

  const nodeC = createNode(2, 70)
  virtualizer.measureElement(nodeC)
  flushResizeObserver()

  expect(observed.has(nodeA)).toBe(false)
  expect(observed.has(nodeB)).toBe(true)
  expect(observed.has(nodeC)).toBe(true)
  expect(virtualizer.elementsCache.get(1)).toBe(nodeB)
  expect(virtualizer.elementsCache.get(2)).toBe(nodeC)
  expect(virtualizer.itemSizeCache.get(1)).toBe(100)
  expect(virtualizer.itemSizeCache.get(2)).toBe(70)
})

test('ignores connected stale ref and ResizeObserver measurements after count shrinks', () => {
  let roCallback: ResizeObserverCallback | null = null
  const MockResizeObserver = vi.fn(function (cb: ResizeObserverCallback) {
    roCallback = cb
    return {
      observe: vi.fn(),
      unobserve: vi.fn(),
      disconnect: vi.fn(),
    }
  })
  const mockWindow = {
    requestAnimationFrame: vi.fn(),
    cancelAnimationFrame: vi.fn(),
    performance: { now: () => Date.now() },
    ResizeObserver: MockResizeObserver,
  }
  const mockScrollElement = {
    scrollTop: 0,
    scrollLeft: 0,
    scrollWidth: 1000,
    scrollHeight: 5000,
    offsetWidth: 400,
    offsetHeight: 600,
    ownerDocument: { defaultView: mockWindow },
  } as unknown as HTMLDivElement

  let virtualizer: Virtualizer<HTMLDivElement, HTMLElement>
  const getItemKey = vi.fn((index: number) => {
    if (index < 0 || index >= virtualizer.options.count) {
      throw new Error(`getItemKey received stale index ${index}`)
    }
    return index
  })
  virtualizer = new Virtualizer({
    count: 22,
    estimateSize: () => 50,
    getItemKey,
    useCachedMeasurements: true,
    getScrollElement: () => mockScrollElement,
    scrollToFn: vi.fn(),
    observeElementRect: (_instance, cb) => {
      cb({ width: 400, height: 600 })
      return () => {}
    },
    observeElementOffset: (_instance, cb) => {
      cb(0, false)
      return () => {}
    },
  })
  virtualizer._willUpdate()

  const staleNode = {
    getAttribute: () => '21',
    getBoundingClientRect: () => ({ height: 50, width: 400 }),
    isConnected: true,
    setAttribute: vi.fn(),
  } as unknown as HTMLElement
  virtualizer.measureElement(staleNode)

  virtualizer.setOptions({ ...virtualizer.options, count: 1 })
  getItemKey.mockClear()

  expect(() => virtualizer.measureElement(staleNode)).not.toThrow()
  expect(getItemKey).not.toHaveBeenCalled()

  getItemKey.mockClear()
  expect(roCallback).not.toBeNull()
  expect(() => {
    roCallback!(
      [
        {
          target: staleNode,
          contentRect: { height: 50, width: 400 } as DOMRectReadOnly,
          borderBoxSize: [{ blockSize: 50, inlineSize: 400 }],
          contentBoxSize: [{ blockSize: 50, inlineSize: 400 }],
          devicePixelContentBoxSize: [{ blockSize: 50, inlineSize: 400 }],
        } as ResizeObserverEntry,
      ],
      {} as ResizeObserver,
    )
  }).not.toThrow()
  expect(getItemKey).not.toHaveBeenCalled()
})

// ─── pending min pointer for measure storms ──────────────────────────────────

test('resizeItem random order should rebuild from earliest dirty index', () => {
  // This pins down the min-of-pending-indices behavior. If indices 5, 0, 8 are
  // dirtied in that order, getMeasurements must rebuild from index 0 onward so
  // all later items have correct offsets.
  const N = 20
  const virtualizer = new Virtualizer({
    count: N,
    estimateSize: () => 10,
    getScrollElement: () => null,
    scrollToFn: vi.fn(),
    observeElementRect: vi.fn(),
    observeElementOffset: vi.fn(),
  })

  virtualizer['getMeasurements']()

  virtualizer.resizeItem(5, 50)
  virtualizer.resizeItem(0, 30)
  virtualizer.resizeItem(8, 70)
  virtualizer.resizeItem(15, 100)
  virtualizer.resizeItem(3, 40)

  const measurements = virtualizer['getMeasurements']()
  // Sizes
  expect(measurements[0]!.size).toBe(30)
  expect(measurements[3]!.size).toBe(40)
  expect(measurements[5]!.size).toBe(50)
  expect(measurements[8]!.size).toBe(70)
  expect(measurements[15]!.size).toBe(100)

  // Verify start/end are correct (prefix-sum invariant) for ALL items,
  // even those that were not resized — they must have absorbed the shifts
  // from earlier resized items.
  let runningStart = 0
  for (let i = 0; i < N; i++) {
    expect(measurements[i]!.start).toBe(runningStart)
    runningStart += measurements[i]!.size
  }
})

test('resizeItem in massive storm (10k items) does not crash on min lookup', () => {
  // Regression: Math.min(...arr) spreads the array onto the call stack.
  // V8's argument-list limit is around 125k. With many pending indices,
  // this can throw RangeError. We test 10k to be well within range but
  // catch any regression in the running-min mechanism.
  const N = 10_000
  const virtualizer = new Virtualizer({
    count: N,
    estimateSize: () => 10,
    getScrollElement: () => null,
    scrollToFn: vi.fn(),
    observeElementRect: vi.fn(),
    observeElementOffset: vi.fn(),
  })

  virtualizer['getMeasurements']()

  // Resize every item before reading measurements — accumulates N pending indices
  for (let i = 0; i < N; i++) {
    virtualizer.resizeItem(i, 20 + (i % 13))
  }

  expect(() => virtualizer['getMeasurements']()).not.toThrow()
  const measurements = virtualizer['getMeasurements']()
  expect(measurements.length).toBe(N)
  // Verify last item has correct prefix-sum
  let expected = 0
  for (let i = 0; i < N; i++) expected += 20 + (i % 13)
  expect(measurements[N - 1]!.start + measurements[N - 1]!.size).toBe(expected)
})

test('changing gap invalidates cached measurements', () => {
  const baseOptions = {
    count: 5,
    estimateSize: () => 50,
    getScrollElement: () => null,
    scrollToFn: vi.fn(),
    observeElementRect: vi.fn(),
    observeElementOffset: vi.fn(),
  }
  const v = new Virtualizer({ ...baseOptions, gap: 0 })
  let m = v['getMeasurements']()
  expect(m[1]!.start).toBe(50)
  expect(v.getTotalSize()).toBe(250)

  v.setOptions({ ...baseOptions, gap: 40 })
  m = v['getMeasurements']()
  // start(i) = i * (size + gap); previously stale starts survived a gap-only
  // change because gap was missing from the measurement memo dependencies
  expect(m[1]!.start).toBe(90)
  expect(m[2]!.start).toBe(180)
  expect(v.getTotalSize()).toBe(410)
})

test('changing gap invalidates cached measurements (multi-lane)', () => {
  const baseOptions = {
    count: 4,
    lanes: 2,
    estimateSize: () => 50,
    getScrollElement: () => null,
    scrollToFn: vi.fn(),
    observeElementRect: vi.fn(),
    observeElementOffset: vi.fn(),
  }
  const v = new Virtualizer({ ...baseOptions, gap: 0 })
  let m = v['getMeasurements']()
  expect(m[2]!.start).toBe(50)

  v.setOptions({ ...baseOptions, gap: 40 })
  m = v['getMeasurements']()
  // second row in each lane starts at prevInLane.end + gap
  expect(m[2]!.start).toBe(90)
  expect(m[3]!.start).toBe(90)
})

// ─── ResizeObserver batching ─────────────────────────────────────────────────

function setupResizeBatch(
  onChange: (instance: any, sync: boolean) => void,
  options: {
    lanes?: number
    laneAssignmentMode?: 'estimate' | 'measured'
    count?: number
    maxScrollSize?: number
    anchorTo?: 'end'
  } = {},
) {
  let roCallback: ResizeObserverCallback | null = null
  const observe = vi.fn()
  const unobserve = vi.fn()
  const frames = new Map<number, FrameRequestCallback>()
  let frameId = 0
  const mockWindow = {
    requestAnimationFrame: vi.fn((callback: FrameRequestCallback) => {
      frames.set(++frameId, callback)
      return frameId
    }),
    cancelAnimationFrame: vi.fn((id: number) => frames.delete(id)),
    performance: { now: () => Date.now() },
    ResizeObserver: vi.fn(function (cb: ResizeObserverCallback) {
      roCallback = cb
      return { observe, unobserve, disconnect: vi.fn() }
    }),
  }
  const el = {
    scrollTop: 0,
    scrollLeft: 0,
    scrollWidth: 400,
    scrollHeight: 100000,
    offsetWidth: 400,
    offsetHeight: 300,
    clientHeight: 300,
    ownerDocument: { defaultView: mockWindow },
  } as unknown as HTMLDivElement
  const sizes = new Map<number, number>()
  let setOffset: (offset: number, isScrolling: boolean) => void = () => {}
  const virtualizer = new Virtualizer({
    count: 20,
    estimateSize: () => 90,
    overscan: 0,
    getScrollElement: () => el,
    scrollToFn: (offset, { adjustments }) => {
      el.scrollTop = offset + (adjustments ?? 0)
    },
    measureElement: (node) =>
      sizes.get(Number((node as any).getAttribute('data-index')))!,
    observeElementRect: (_instance, cb) => {
      cb({ width: 400, height: 300 })
      return () => {}
    },
    observeElementOffset: (_instance, cb) => {
      setOffset = cb
      cb(0, false)
      return () => {}
    },
    onChange,
    ...options,
  })
  virtualizer._willUpdate()
  virtualizer.getVirtualItems()

  const nodes = new Map<number, any>()
  const node = (i: number) => {
    if (!nodes.has(i)) {
      nodes.set(i, {
        getAttribute: (name: string) =>
          name === 'data-index' ? String(i) : null,
        isConnected: true,
      })
    }
    return nodes.get(i)
  }
  // Measure items 0..9 at 100px while at offset 0, then scroll to 450:
  // item 3 spans 300..400 (entirely above), item 4 spans 400..500 (across
  // the fold).
  for (let i = 0; i < 10; i++) {
    sizes.set(i, 100)
    virtualizer.measureElement(node(i))
  }
  el.scrollTop = 450
  setOffset(450, false)
  virtualizer._willUpdate()
  virtualizer.getVirtualItems()

  const deliver = (indexes: Array<number>) =>
    roCallback!(
      indexes.map(
        (i) => ({ target: node(i) }) as unknown as ResizeObserverEntry,
      ),
      {} as ResizeObserver,
    )
  const flush = () => {
    const queued = [...frames.values()]
    frames.clear()
    queued.forEach((callback) => callback(0))
  }
  return {
    virtualizer,
    sizes,
    node,
    deliver,
    el,
    setOffset,
    observe,
    unobserve,
    frames,
    flush,
  }
}

test('ResizeObserver batch: later entries see starts updated by earlier ones (#1218)', () => {
  const { virtualizer, sizes, deliver } = setupResizeBatch((instance) => {
    instance.getVirtualItems()
  })
  expect(virtualizer.getMeasurements()[4]!.start).toBe(400)

  // Item 3 grows above the fold: compensated (+100). Item 4 spans the fold,
  // so its growth happens below the anchor point and must not move scroll.
  sizes.set(3, 200)
  sizes.set(4, 150)
  deliver([3, 4])

  expect(virtualizer.scrollOffset).toBe(550)
})

test('a custom shouldAdjust sees the current size of a row resized twice before a rebuild', () => {
  const sizes: Array<number> = []
  const virtualizer = new Virtualizer({
    count: 20,
    estimateSize: () => 100,
    getScrollElement: () => null,
    scrollToFn: vi.fn(),
    observeElementRect: vi.fn(),
    observeElementOffset: vi.fn(),
  })
  virtualizer['getMeasurements']()
  virtualizer.shouldAdjustScrollPositionOnItemSizeChange = (item) => {
    sizes.push(item.size)
    return false
  }

  virtualizer.resizeItem(10, 200)
  virtualizer.resizeItem(10, 250)

  expect(sizes).toEqual([100, 200])
})

test('ResizeObserver batch: a custom shouldAdjust sees shifted starts without a rebuild per entry', () => {
  const { virtualizer, sizes, deliver } = setupResizeBatch(() => {})
  const seen: Array<{ index: number; start: number; built: number }> = []
  // Same rule as the default for a re-measurement at rest.
  virtualizer.shouldAdjustScrollPositionOnItemSizeChange = (
    item,
    _delta,
    instance,
  ) => {
    seen.push({
      index: item.index,
      start: item.start,
      built: (instance as any).builtItemSizeCacheVersion,
    })
    return item.end <= instance.getScrollOffset()
  }
  const built = (virtualizer as any).builtItemSizeCacheVersion

  sizes.set(3, 200)
  sizes.set(4, 150)
  deliver([3, 4])

  // Item 3 grew by 100 above item 4, so item 4 now starts at 500. The batch
  // reads that from the pending resizes instead of rebuilding the layout.
  expect(seen).toEqual([
    { index: 3, start: 300, built },
    { index: 4, start: 500, built },
  ])
  expect(virtualizer.scrollOffset).toBe(550)
})

test('ResizeObserver batch: multi-lane entries see starts shifted only by their own lane', () => {
  const { virtualizer, sizes, deliver } = setupResizeBatch(() => {}, {
    lanes: 2,
  })
  const seen: Array<{ index: number; start: number; built: number }> = []
  virtualizer.shouldAdjustScrollPositionOnItemSizeChange = (
    item,
    _delta,
    instance,
  ) => {
    seen.push({
      index: item.index,
      start: item.start,
      built: (instance as any).builtItemSizeCacheVersion,
    })
    return item.end < instance.getScrollOffset()
  }
  const built = (virtualizer as any).builtItemSizeCacheVersion
  const lanes = virtualizer.getMeasurements().map((item) => item.lane)
  expect(lanes.slice(6, 9)).toEqual([0, 1, 0])

  sizes.set(6, 200)
  sizes.set(7, 150)
  sizes.set(8, 150)
  deliver([6, 7, 8])

  // Item 6 grew by 100 in lane 0, so item 8 below it now starts at 500.
  // Item 7 is in lane 1 and keeps its start. No entry rebuilds the layout.
  expect(seen).toEqual([
    { index: 6, start: 300, built },
    { index: 7, start: 300, built },
    { index: 8, start: 500, built },
  ])
  expect(virtualizer.scrollOffset).toBe(600)
  const measurements = virtualizer.getMeasurements()
  expect(measurements[8]!.start).toBe(500)
  expect(measurements[9]!.start).toBe(450)
})

test('ResizeObserver batch: a sync re-render does not drop queued entries (#1036)', () => {
  const notifies: Array<boolean> = []
  const { virtualizer, sizes, node, deliver } = setupResizeBatch(
    (instance, sync) => {
      notifies.push(sync)
      // A synchronous render that moves the range unmounts item 5.
      if (sync) node(5).isConnected = false
      instance.getVirtualItems()
    },
  )

  notifies.length = 0
  sizes.set(3, 200)
  sizes.set(5, 140)
  deliver([3, 5])

  // Both entries are measured before the single (sync) notify.
  expect(virtualizer.getMeasurements()[5]!.size).toBe(140)
  expect(notifies).toEqual([true])
})

test('unobserves rows detached by a synchronous resize render before delivery ends', () => {
  const { virtualizer, sizes, node, deliver, unobserve } = setupResizeBatch(
    (instance, sync) => {
      if (!sync) return
      // React calls the ref with null before removing the host element.
      instance.measureElement(null)
      node(5).isConnected = false
    },
  )
  sizes.set(3, 200)
  deliver([3])
  expect(unobserve).toHaveBeenCalledWith(node(5))
  expect(virtualizer.elementsCache.has(5)).toBe(false)
})

test('measures new rows synchronously but observes them after resize delivery', () => {
  const { virtualizer, sizes, node, deliver, observe, frames, flush } =
    setupResizeBatch((instance, sync) => {
      if (sync) {
        instance.measureElement(node(10))
        instance.measureElement(node(11))
      }
    })
  sizes.set(10, 120)
  sizes.set(11, 130)
  sizes.set(3, 200)
  deliver([3])
  expect(virtualizer.getMeasurements()[10]!.size).toBe(120)
  expect(virtualizer.getMeasurements()[11]!.size).toBe(130)
  expect(observe.mock.calls.map(([target]) => target)).not.toContain(node(10))
  expect(observe.mock.calls.map(([target]) => target)).not.toContain(node(11))
  expect(frames.size).toBe(1)
  flush()
  expect(observe).toHaveBeenCalledWith(node(10), { box: 'border-box' })
  expect(observe).toHaveBeenCalledWith(node(11), { box: 'border-box' })
})

test('observes a row whose index is set after its ref after resize delivery', async () => {
  let lateIndex: string | null = null
  const late = {
    getAttribute: (name: string) => (name === 'data-index' ? lateIndex : null),
    isConnected: false,
  }
  const { virtualizer, sizes, deliver, observe, flush } = setupResizeBatch(
    (instance, sync) => {
      if (sync && !late.isConnected) {
        // Solid calls the ref before its render effects set `data-index`.
        instance.measureElement(late)
        lateIndex = '12'
        late.isConnected = true
      }
    },
  )
  sizes.set(12, 140)
  sizes.set(3, 200)
  deliver([3])
  await flushMicrotasks()
  expect(virtualizer.getMeasurements()[12]!.size).toBe(140)
  expect(observe.mock.calls.map(([target]) => target)).not.toContain(late)
  flush()
  expect(observe).toHaveBeenCalledWith(late, { box: 'border-box' })
})

test.each(['removed', 'replaced', 'disconnected'] as const)(
  'does not register a deferred row after it is %s',
  (action) => {
    const { virtualizer, sizes, node, deliver, observe, flush } =
      setupResizeBatch((instance, sync) => {
        if (sync) instance.measureElement(node(10))
      })
    sizes.set(10, 120)
    sizes.set(3, 200)
    deliver([3])
    expect(observe.mock.calls.map(([target]) => target)).not.toContain(node(10))

    if (action === 'removed') {
      node(10).isConnected = false
      virtualizer.measureElement(null)
    } else if (action === 'replaced') {
      const replacement = { ...node(10) }
      virtualizer.measureElement(replacement)
      expect(observe).toHaveBeenCalledWith(replacement, { box: 'border-box' })
    } else {
      virtualizer._didMount()()
    }
    flush()
    expect(observe.mock.calls.map(([target]) => target)).not.toContain(node(10))
  },
)

// ─── Remounted rows ──────────────────────────────────────────────────────────

// Rows are mounted with a new node each time, measured by the default
// `measureElement` (which answers a mount from the cache, #1183) and reported
// by a ResizeObserver with border-box sizes. A removed row is reported once
// more, as browsers do, which drops it from `elementsCache`.
function setupRemount(overscan = 0) {
  let roCallback: ResizeObserverCallback | null = null
  const mockWindow = {
    requestAnimationFrame: vi.fn(() => 0),
    cancelAnimationFrame: vi.fn(),
    performance: { now: () => Date.now() },
    ResizeObserver: vi.fn(function (cb: ResizeObserverCallback) {
      roCallback = cb
      return { observe: vi.fn(), unobserve: vi.fn(), disconnect: vi.fn() }
    }),
  }
  const el = {
    scrollTop: 0,
    scrollLeft: 0,
    scrollWidth: 400,
    scrollHeight: 100000,
    offsetWidth: 400,
    offsetHeight: 300,
    clientHeight: 300,
    ownerDocument: { defaultView: mockWindow },
  } as unknown as HTMLDivElement
  let setOffset: (offset: number, isScrolling: boolean) => void = () => {}
  const virtualizer = new Virtualizer({
    count: 100,
    estimateSize: () => 50,
    overscan,
    getScrollElement: () => el,
    scrollToFn: (offset, { adjustments }) => {
      el.scrollTop = offset + (adjustments ?? 0)
    },
    observeElementRect: (_instance, cb) => {
      cb({ width: 400, height: 300 })
      return () => {}
    },
    observeElementOffset: (_instance, cb) => {
      setOffset = cb
      cb(0, false)
      return () => {}
    },
  })
  virtualizer._willUpdate()
  virtualizer.getVirtualItems()

  type Row = { index: number; isConnected: boolean; offsetHeight: number }
  const mount = (index: number, height: number): Row => {
    const node = {
      index,
      getAttribute: (name: string) =>
        name === 'data-index' ? String(node.index) : null,
      isConnected: true,
      offsetHeight: height,
    }
    virtualizer.measureElement(node as unknown as HTMLDivElement)
    return node
  }
  const deliver = (node: Row, height: number) =>
    roCallback!(
      [
        {
          target: node,
          borderBoxSize: [{ blockSize: height, inlineSize: 400 }],
        } as unknown as ResizeObserverEntry,
      ],
      {} as ResizeObserver,
    )
  const unmount = (node: Row) => {
    node.isConnected = false
    deliver(node, 0)
  }
  const scroll = (offset: number, isScrolling = true) => {
    el.scrollTop = offset
    setOffset(offset, isScrolling)
    virtualizer.getVirtualItems()
  }
  // Where row `index` is drawn in the viewport.
  const top = (index: number) =>
    virtualizer.getMeasurements()[index]!.start - virtualizer.scrollOffset!

  // Rows 0..19 mounted and measured at 100px; row 4 is at 400..500. Then the
  // list scrolls away and rows 0..9 leave the range.
  const rows: Array<Row> = []
  for (let i = 0; i < 20; i++) {
    rows[i] = mount(i, 100)
    deliver(rows[i]!, 100)
  }
  const leave = () => {
    scroll(1500, false)
    for (let i = 0; i < 10; i++) unmount(rows[i]!)
  }

  return { virtualizer, rows, mount, deliver, scroll, leave, top }
}

test('a row that changed while out of the range is corrected when it remounts above the viewport, also while scrolling backward', () => {
  const { mount, deliver, scroll, leave, top } = setupRemount()
  leave()

  // Scrolling back up; row 4 grew to 300px while it was not rendered.
  scroll(1000)
  scroll(520)
  const before = top(6)
  // While the user scrolls, the mount is not measured synchronously.
  deliver(mount(4, 300), 300)

  expect(top(6)).toBe(before)
})

test('a row that changed while out of the range is corrected when it remounts across the fold', () => {
  const { mount, deliver, scroll, leave, top } = setupRemount()
  leave()
  // At rest at 450, row 4 (400..500) spans the fold.
  scroll(450, false)
  const before = top(5)
  // Mounted while idle: measured right away, from the cache (100px).
  const row4 = mount(4, 300)
  expect(top(5)).toBe(before)
  deliver(row4, 300)

  expect(top(5)).toBe(before)
})

test('a remounted row measures as a first measurement only once', () => {
  const { virtualizer, mount, deliver, scroll, leave, top } = setupRemount()
  leave()
  scroll(520)
  const row4 = mount(4, 100)
  deliver(row4, 100)
  const offset = virtualizer.scrollOffset

  // Later growth of the mounted row is a re-measurement: row 4 is entirely
  // above the viewport and the scroll is backward, so it is not corrected.
  scroll(510)
  const before = top(6)
  deliver(row4, 300)

  expect(offset).toBe(520)
  expect(top(6)).toBe(before + 200)
})

test('a remounted row whose first entry is skipped during a smooth scroll is re-measured afterwards', () => {
  const { virtualizer, mount, deliver, scroll, leave } = setupRemount()
  leave()
  const row4 = mount(4, 100)
  // Far from the smooth scroll's target, the entry is not measured.
  virtualizer.scrollToIndex(90, { behavior: 'smooth' })
  deliver(row4, 100)
  virtualizer.cancelScroll()
  // The cancel observes the row again, and its entry is the remount's first.
  deliver(row4, 100)

  // At rest, row 4 spans the fold and grows at its bottom (#1218).
  scroll(450, false)
  deliver(row4, 300)

  expect(virtualizer.scrollOffset).toBe(450)
})

test('a node that replaces another for the same key is a re-measurement (#1218)', () => {
  const { virtualizer, rows, mount, deliver, scroll } = setupRemount()
  // At rest, row 4 (400..500) spans the fold.
  scroll(420, false)

  // The framework swaps the row's node in one commit (an expanded variant):
  // it clears the old ref while the node is still attached, detaches it, and
  // sets the new ref before the queued drop runs.
  virtualizer.measureElement(null)
  rows[4]!.isConnected = false
  const row4 = mount(4, 300)
  deliver(row4, 300)

  expect(virtualizer.scrollOffset).toBe(420)
})

test('mounted nodes that trade indexes are re-measurements', () => {
  const { virtualizer, rows, deliver, scroll } = setupRemount(1)
  // Scrolling back up; at 520 the range with overscan is rows 4..9, and row 4
  // (400..500) is entirely above the viewport.
  scroll(1000)
  scroll(520)

  // A reorder: the framework keeps both nodes and swaps their indexes. The
  // first registration drops row 4's entry, so row 4's new node looks like a
  // node for a key without one.
  rows[4]!.index = 5
  rows[5]!.index = 4
  virtualizer.measureElement(rows[4] as unknown as HTMLDivElement)
  virtualizer.measureElement(rows[5] as unknown as HTMLDivElement)
  deliver(rows[5]!, 300)

  expect(virtualizer.scrollOffset).toBe(520)
})

test('a remounted node that moves to another key before its first report is a re-measurement', () => {
  const { virtualizer, mount, deliver, scroll, leave } = setupRemount(1)
  leave()
  scroll(1000)
  scroll(520)
  // Row 5 remounts and reports; row 4's new node has not reported yet.
  const row5 = mount(5, 100)
  deliver(row5, 100)
  const row4 = mount(4, 100)

  // A reorder swaps the two nodes. Row 5's size was just measured, so the
  // next report for it is a re-measurement. Row 5 (500..600) spans the top
  // of the viewport, so it is not corrected (#1218).
  row4.index = 5
  row5.index = 4
  virtualizer.measureElement(row4 as unknown as HTMLDivElement)
  virtualizer.measureElement(row5 as unknown as HTMLDivElement)
  deliver(row4, 300)

  expect(virtualizer.scrollOffset).toBe(520)
})

test('a new row that grows before its first ResizeObserver entry is a re-measurement (#1218)', () => {
  const { virtualizer, mount, deliver, scroll } = setupRemount()
  // Rows 20..29 are new. Row 24 starts at 2200 and spans the fold at 2220.
  scroll(2220, false)

  // Mounted while idle, so measured right away (a first measurement).
  const row24 = mount(24, 50)
  const offset = virtualizer.scrollOffset!
  // It grows at its bottom before the ResizeObserver reports it.
  deliver(row24, 300)

  expect(virtualizer.scrollOffset).toBe(offset)
})

// ─── Rows that a render detaches in a microtask of a delivery ────────────────

// The microtasks of a delivery all run before the browser gathers the next
// observations, so `flushMicrotasks` stands for that moment.
const flushMicrotasks = () => new Promise((resolve) => setTimeout(resolve))

// A framework that renders in a microtask after `onChange`, as Vue does, and
// unmounts a row as React and Vue do: the ref gets null first, the element
// leaves the document after. With `syncWithoutNullRef` it renders inside
// `onChange` and never gives the ref null, as Solid does.
function setupMicrotaskRender({ syncWithoutNullRef = false } = {}) {
  const observers: Array<{
    callback: ResizeObserverCallback
    targets: Set<any>
  }> = []
  const mockWindow = {
    requestAnimationFrame: vi.fn(),
    cancelAnimationFrame: vi.fn(),
    performance: { now: () => Date.now() },
    ResizeObserver: vi.fn(function (callback: ResizeObserverCallback) {
      const targets = new Set<any>()
      observers.push({ callback, targets })
      return {
        observe: (target: any) => targets.add(target),
        unobserve: (target: any) => targets.delete(target),
        disconnect: () => targets.clear(),
      }
    }),
  }
  const el = {
    scrollTop: 0,
    scrollLeft: 0,
    scrollWidth: 400,
    scrollHeight: 5000,
    clientWidth: 400,
    clientHeight: 500,
    isConnected: true,
    ownerDocument: { defaultView: mockWindow },
  }
  const nodes = new Map<number, any>()
  const node = (i: number) => {
    if (!nodes.has(i)) {
      nodes.set(i, {
        getAttribute: (name: string) =>
          name === 'data-index' ? String(i) : null,
        isConnected: true,
      })
    }
    return nodes.get(i)
  }
  const mounted = new Set<number>()
  const render = () => {
    const wanted = virtualizer.getVirtualItems().map((item) => item.index)
    for (const index of [...mounted]) {
      if (wanted.includes(index)) continue
      if (!syncWithoutNullRef) virtualizer.measureElement(null)
      node(index).isConnected = false
      mounted.delete(index)
    }
    for (const index of wanted) {
      if (mounted.has(index)) continue
      mounted.add(index)
      virtualizer.measureElement(node(index))
    }
  }
  const virtualizer = new Virtualizer({
    count: 100,
    estimateSize: () => 50,
    overscan: 0,
    getScrollElement: () => el as unknown as HTMLDivElement,
    scrollToFn: vi.fn(),
    measureElement: () => 50,
    observeElementRect,
    observeElementOffset: (_instance, cb) => {
      cb(0, false)
      return () => {}
    },
    onChange: () => (syncWithoutNullRef ? render() : queueMicrotask(render)),
  })
  virtualizer._willUpdate()
  render()

  const observed = () => observers.flatMap(({ targets }) => [...targets])
  const detachedObserved = () =>
    observed().filter((target) => !target.isConnected)
  return {
    virtualizer,
    el,
    node,
    mounted,
    observers,
    observed,
    detachedObserved,
  }
}

test('stops observing rows that a microtask render detaches in a scroll element delivery', async () => {
  const { el, node, mounted, observers, observed, detachedObserved } =
    setupMicrotaskRender()
  expect([...mounted]).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])

  el.clientHeight = 200
  observers.find(({ targets }) => targets.has(el))!.callback([], {} as any)
  await flushMicrotasks()

  expect([...mounted]).toEqual([0, 1, 2, 3])
  expect(detachedObserved()).toEqual([])
  expect(observed()).toContain(node(3))
})

test('stops observing rows that a sync render detaches in a scroll element delivery without clearing their refs', () => {
  const {
    virtualizer,
    el,
    node,
    mounted,
    observers,
    observed,
    detachedObserved,
  } = setupMicrotaskRender({ syncWithoutNullRef: true })
  expect([...mounted]).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])

  el.clientHeight = 200
  observers.find(({ targets }) => targets.has(el))!.callback([], {} as any)

  expect([...mounted]).toEqual([0, 1, 2, 3])
  expect(detachedObserved()).toEqual([])
  expect([...virtualizer.elementsCache.keys()]).toEqual([0, 1, 2, 3])
  expect(observed()).toContain(node(3))
})

test('keeps rows that are not attached yet when the scroll element is first read', () => {
  const observe = vi.fn()
  const mockWindow = {
    requestAnimationFrame: vi.fn(),
    cancelAnimationFrame: vi.fn(),
    performance: { now: () => Date.now() },
    ResizeObserver: vi.fn(function () {
      return { observe, unobserve: vi.fn(), disconnect: vi.fn() }
    }),
  }
  const el = {
    scrollTop: 0,
    scrollLeft: 0,
    scrollWidth: 400,
    scrollHeight: 5000,
    clientWidth: 400,
    clientHeight: 500,
    ownerDocument: { defaultView: mockWindow },
  } as unknown as HTMLDivElement
  const virtualizer = new Virtualizer({
    count: 100,
    estimateSize: () => 50,
    initialRect: { width: 400, height: 500 },
    getScrollElement: () => el,
    scrollToFn: vi.fn(),
    observeElementRect,
    observeElementOffset: (_instance, cb) => {
      cb(0, false)
      return () => {}
    },
  })
  const row = {
    getAttribute: (name: string) => (name === 'data-index' ? '0' : null),
    isConnected: false,
  } as unknown as HTMLElement

  virtualizer.measureElement(row)
  virtualizer._willUpdate()

  expect(virtualizer.elementsCache.get(0)).toBe(row)
  expect(observe).toHaveBeenCalledWith(row, { box: 'border-box' })
})

test('stops observing rows that a microtask render detaches in a row delivery', async () => {
  const { virtualizer, unobserve, node, sizes, deliver } = setupResizeBatch(
    (instance, sync) => {
      if (!sync) return
      queueMicrotask(() => {
        instance.measureElement(null)
        node(5).isConnected = false
      })
    },
  )
  sizes.set(3, 200)
  deliver([3])
  await flushMicrotasks()

  expect(unobserve).toHaveBeenCalledWith(node(5))
  expect(virtualizer.elementsCache.has(5)).toBe(false)
})

test.each([
  ['one microtask', 1],
  ['several microtasks', 5],
])(
  'observes rows that a render mounts %s after a row delivery in the next frame (#1501)',
  async (_name, hops) => {
    let rendering = false
    const { virtualizer, sizes, node, deliver, observe, flush } =
      setupResizeBatch((instance) => {
        if (!rendering) return
        let render = Promise.resolve()
        for (let i = 1; i < hops; i++) render = render.then(() => {})
        render.then(() => instance.measureElement(node(10)))
      })
    const observed = () => observe.mock.calls.map(([target]) => target)
    sizes.set(10, 120)
    sizes.set(3, 20)
    rendering = true
    deliver([3])
    await flushMicrotasks()

    expect(observed()).not.toContain(node(10))
    flush()
    expect(observed()).toContain(node(10))

    // A task ends the delivery: a later mount is observed at once.
    await flushMicrotasks()
    sizes.set(11, 130)
    rendering = false
    virtualizer.measureElement(node(11))
    expect(observed()).toContain(node(11))
  },
)

test('queues one microtask for any number of null refs', async () => {
  const { virtualizer } = setupMicrotaskRender()
  await flushMicrotasks()
  const queue = vi.spyOn(globalThis, 'queueMicrotask')
  try {
    for (let i = 0; i < 5; i++) virtualizer.measureElement(null)
    expect(queue).toHaveBeenCalledTimes(1)
    await flushMicrotasks()
    virtualizer.measureElement(null)
    expect(queue).toHaveBeenCalledTimes(2)
  } finally {
    queue.mockRestore()
  }
})

// ─── useAnimationFrameWithResizeObserver: frames of the scroll element's window

// A window other than the global one, as for a list rendered into a
// `window.open` popup of the same realm. Its frames run only on `flush`.
function createOwnWindow() {
  const frames = new Map<number, FrameRequestCallback>()
  let nextId = 0
  let roCallback: ResizeObserverCallback | null = null
  const ownWindow = {
    requestAnimationFrame: vi.fn((cb: FrameRequestCallback) => {
      frames.set(++nextId, cb)
      return nextId
    }),
    cancelAnimationFrame: vi.fn((id: number) => {
      frames.delete(id)
    }),
    performance: { now: () => Date.now() },
    ResizeObserver: vi.fn(function (cb: ResizeObserverCallback) {
      roCallback = cb
      return { observe: vi.fn(), unobserve: vi.fn(), disconnect: vi.fn() }
    }),
  }
  const flush = () => {
    const queued = [...frames.values()]
    frames.clear()
    queued.forEach((cb) => cb(0))
  }
  const resize = (target: Element, blockSize: number) => {
    Object.assign(target, { clientHeight: blockSize })
    roCallback!(
      [
        {
          target,
          borderBoxSize: [{ blockSize, inlineSize: 400 }],
        } as unknown as ResizeObserverEntry,
      ],
      {} as ResizeObserver,
    )
  }
  const el = {
    clientWidth: 400,
    clientHeight: 600,
    scrollTop: 0,
    scrollLeft: 0,
    scrollWidth: 400,
    scrollHeight: 5000,
    offsetWidth: 400,
    offsetHeight: 600,
    ownerDocument: { defaultView: ownWindow },
  } as unknown as HTMLDivElement
  return { ownWindow, frames, flush, resize, el }
}

function withGlobalRaf(fn: (globalRaf: ReturnType<typeof vi.fn>) => void) {
  const globalRaf = vi.fn()
  vi.stubGlobal('requestAnimationFrame', globalRaf)
  try {
    fn(globalRaf)
  } finally {
    vi.unstubAllGlobals()
  }
}

function createDeferredVirtualizer(el: HTMLDivElement) {
  const virtualizer = new Virtualizer({
    count: 10,
    estimateSize: () => 50,
    getScrollElement: () => el,
    scrollToFn: vi.fn(),
    useAnimationFrameWithResizeObserver: true,
    observeElementRect: (_instance, cb) => {
      cb({ width: 400, height: 600 })
      return () => {}
    },
    observeElementOffset: (_instance, cb) => {
      cb(0, false)
      return () => {}
    },
  })
  virtualizer._willUpdate()
  virtualizer.getVirtualItems()
  const node = {
    getAttribute: (name: string) => (name === 'data-index' ? '3' : null),
    getBoundingClientRect: () => ({ height: 50, width: 400 }),
    isConnected: true,
  } as unknown as HTMLElement
  virtualizer.measureElement(node)
  return { virtualizer, node }
}

test('deferred item measurements wait for a frame of the scroll element window', () => {
  withGlobalRaf((globalRaf) => {
    const { ownWindow, flush, resize, el } = createOwnWindow()
    const { virtualizer, node } = createDeferredVirtualizer(el)
    expect(virtualizer.getTotalSize()).toBe(500)

    resize(node, 80)
    expect(ownWindow.requestAnimationFrame).toHaveBeenCalledTimes(1)
    expect(globalRaf).not.toHaveBeenCalled()
    expect(virtualizer.getTotalSize()).toBe(500)

    flush()
    expect(virtualizer.getTotalSize()).toBe(530)
  })
})

test('cleanup cancels a deferred item measurement still waiting for its frame', () => {
  const { ownWindow, frames, flush, resize, el } = createOwnWindow()
  const { virtualizer, node } = createDeferredVirtualizer(el)
  const unmount = virtualizer._didMount()

  resize(node, 80)
  expect(frames.size).toBe(1)

  unmount()
  expect(ownWindow.cancelAnimationFrame).toHaveBeenCalledTimes(1)
  expect(frames.size).toBe(0)
  flush()
  expect(virtualizer.getTotalSize()).toBe(500)
})

test('observeElementRect defers to a frame of the scroll element window and cancels it on unsubscribe', () => {
  withGlobalRaf((globalRaf) => {
    const { frames, flush, resize, el } = createOwnWindow()
    const instance = {
      scrollElement: el,
      targetWindow: el.ownerDocument.defaultView,
      options: { useAnimationFrameWithResizeObserver: true },
    } as unknown as Virtualizer<HTMLDivElement, Element>
    const cb = vi.fn()

    const unsubscribe = observeElementRect(instance, cb)!
    expect(cb).toHaveBeenLastCalledWith({ width: 400, height: 600 })

    resize(el, 700)
    expect(cb).toHaveBeenCalledTimes(1)
    flush()
    expect(cb).toHaveBeenCalledTimes(2)
    expect(cb).toHaveBeenLastCalledWith({ width: 400, height: 700 })

    resize(el, 800)
    unsubscribe()
    expect(frames.size).toBe(0)
    flush()
    expect(cb).toHaveBeenCalledTimes(2)
    expect(globalRaf).not.toHaveBeenCalled()
  })
})

test.each([false, true])(
  'viewport measurements exclude borders and scrollbars (horizontal: %s)',
  (horizontal) => {
    const { el, resize } = createOwnWindow()
    Object.assign(el, {
      clientWidth: 370,
      clientHeight: 570,
      scrollWidth: 5000,
    })
    const virtualizer = new Virtualizer({
      count: 100,
      horizontal,
      estimateSize: () => 50,
      getScrollElement: () => el,
      scrollToFn: vi.fn(),
      observeElementRect,
      observeElementOffset: (_instance, cb) => {
        cb(0, false)
      },
    })
    virtualizer._willUpdate()
    expect(virtualizer.scrollRect).toEqual({ width: 370, height: 570 })
    expect(virtualizer.getOffsetForIndex(10, 'end')?.[0]).toBe(
      horizontal ? 180 : 0,
    )
    resize(el, 470)
    expect(virtualizer.scrollRect).toEqual({ width: 370, height: 470 })
    expect(virtualizer.getOffsetForIndex(10, 'end')?.[0]).toBe(
      horizontal ? 180 : 80,
    )
    virtualizer._didMount()()
  },
)

test('refreshes horizontal end alignment when a scrollbar toggles', () => {
  const { el } = createOwnWindow()
  let deliverResize: ResizeObserverCallback
  let observedBox: ResizeObserverBoxOptions | undefined
  el.ownerDocument.defaultView!.ResizeObserver = vi.fn(function (cb) {
    deliverResize = cb
    return {
      observe: (_target: Element, options?: ResizeObserverOptions) => {
        observedBox = options?.box
      },
      unobserve: vi.fn(),
      disconnect: vi.fn(),
    }
  }) as unknown as typeof ResizeObserver
  Object.assign(el, { scrollWidth: 5000 })
  const virtualizer = new Virtualizer({
    count: 100,
    horizontal: true,
    estimateSize: () => 50,
    getScrollElement: () => el,
    scrollToFn: vi.fn(),
    observeElementRect,
    observeElementOffset: (_instance, cb) => {
      cb(0, false)
    },
  })
  virtualizer._willUpdate()
  expect(virtualizer.getOffsetForIndex(10, 'end')?.[0]).toBe(150)
  for (const width of [385, 400]) {
    // A classic scrollbar changes the content box, leaving the border box fixed.
    Object.assign(el, { clientWidth: width })
    if (observedBox !== 'border-box') {
      deliverResize!(
        [{ target: el } as ResizeObserverEntry],
        {} as ResizeObserver,
      )
    }
    expect(el.offsetWidth).toBe(400)
    expect(virtualizer.scrollRect?.width).toBe(width)
    expect(virtualizer.getOffsetForIndex(10, 'end')?.[0]).toBe(550 - width)
  }
  virtualizer._didMount()()
})

// ─── indexAttribute ──────────────────────────────────────────────────────────

test('indexAttribute lets a row and a column virtualizer measure the same cell', () => {
  const createVirtualizer = (horizontal: boolean, indexAttribute?: string) => {
    const virtualizer = new Virtualizer({
      count: 10,
      horizontal,
      indexAttribute,
      estimateSize: () => 50,
      getScrollElement: () => null,
      scrollToFn: vi.fn(),
      observeElementRect: (_instance, cb) => {
        cb({ width: 400, height: 400 })
        return () => {}
      },
      observeElementOffset: (_instance, cb) => {
        cb(0, false)
        return () => {}
      },
    })
    virtualizer._willUpdate()
    // Seed the measurements, as a render does before refs call measureElement.
    virtualizer['getMeasurements']()
    return virtualizer
  }

  const rows = createVirtualizer(false, 'data-row-index')
  const columns = createVirtualizer(true, 'data-column-index')

  // A grid cell at row 2, column 5. A single `data-index` could not carry both.
  const attributes: Record<string, string> = {
    'data-row-index': '2',
    'data-column-index': '5',
  }
  const cell = {
    getAttribute: (name: string) => attributes[name] ?? null,
    offsetHeight: 80,
    offsetWidth: 120,
    isConnected: true,
  } as unknown as HTMLElement

  rows.measureElement(cell)
  columns.measureElement(cell)

  expect(rows.elementsCache.get(2)).toBe(cell)
  expect(columns.elementsCache.get(5)).toBe(cell)
  const rowMeasurements = rows['getMeasurements']()
  const columnMeasurements = columns['getMeasurements']()
  expect(rowMeasurements[2]!.size).toBe(80)
  expect(columnMeasurements[5]!.size).toBe(120)
  // Neither virtualizer touched the other's index.
  expect(rowMeasurements[5]!.size).toBe(50)
  expect(columnMeasurements[2]!.size).toBe(50)
})

test('indexAttribute defaults to data-index and warns when the attribute is missing', () => {
  const virtualizer = new Virtualizer({
    count: 3,
    estimateSize: () => 50,
    getScrollElement: () => null,
    scrollToFn: vi.fn(),
    observeElementRect: vi.fn(),
    observeElementOffset: vi.fn(),
  })
  const node = {
    getAttribute: (name: string) => (name === 'data-index' ? '1' : null),
  } as unknown as HTMLElement
  expect(virtualizer.indexFromElement(node)).toBe(1)

  const custom = new Virtualizer({
    ...virtualizer.options,
    indexAttribute: 'data-row-index',
  })
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  expect(custom.indexFromElement(node)).toBe(-1)
  expect(warn).toHaveBeenCalledWith(
    "Missing attribute name 'data-row-index={index}' on measured element.",
  )
  warn.mockRestore()
})

test.each([
  { attribute: '3', observed: true },
  { attribute: null, observed: false },
])(
  'reads the index of a row that is not attached yet after its ref: %o',
  async ({ attribute, observed }) => {
    const observe = vi.fn()
    const mockWindow = {
      requestAnimationFrame: vi.fn(),
      cancelAnimationFrame: vi.fn(),
      performance: { now: () => Date.now() },
      ResizeObserver: vi.fn(function () {
        return { observe, unobserve: vi.fn(), disconnect: vi.fn() }
      }),
    }
    const el = {
      scrollTop: 0,
      scrollLeft: 0,
      scrollHeight: 5000,
      clientHeight: 400,
      ownerDocument: { defaultView: mockWindow },
    } as unknown as HTMLDivElement
    const virtualizer = new Virtualizer({
      count: 10,
      estimateSize: () => 50,
      getScrollElement: () => el,
      scrollToFn: vi.fn(),
      observeElementRect: (_instance, cb) => {
        cb({ width: 400, height: 400 })
        return () => {}
      },
      observeElementOffset: (_instance, cb) => {
        cb(0, false)
        return () => {}
      },
    })
    virtualizer._willUpdate()

    const attributes: Record<string, string> = {}
    const row = {
      getAttribute: (name: string) => attributes[name] ?? null,
      isConnected: false,
    } as unknown as HTMLElement
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      // Solid calls the ref before its render effects set `data-index`.
      virtualizer.measureElement(row)
      if (attribute !== null) attributes['data-index'] = attribute
      expect(warn).not.toHaveBeenCalled()
      await flushMicrotasks()

      if (observed) {
        expect(warn).not.toHaveBeenCalled()
        expect(virtualizer.elementsCache.get(3)).toBe(row)
        expect(observe).toHaveBeenCalledWith(row, { box: 'border-box' })
      } else {
        expect(warn).toHaveBeenCalledTimes(1)
        expect(virtualizer.elementsCache.size).toBe(0)
        expect(observe).not.toHaveBeenCalled()
      }
    } finally {
      warn.mockRestore()
    }
  },
)

test('useCachedMeasurements keeps the viewport size while the list is hidden (#823)', () => {
  let setRect: (rect: { width: number; height: number }) => void = () => {}
  const options = {
    count: 100,
    estimateSize: () => 50,
    getScrollElement: () => ({}) as HTMLDivElement,
    scrollToFn: vi.fn(),
    observeElementRect: (
      _instance: unknown,
      cb: (rect: { width: number; height: number }) => void,
    ) => {
      setRect = cb
      cb({ width: 400, height: 600 })
      return () => {}
    },
    observeElementOffset: (
      _instance: unknown,
      cb: (offset: number, isScrolling: boolean) => void,
    ) => {
      cb(0, false)
      return () => {}
    },
  }
  const virtualizer = new Virtualizer<HTMLDivElement, HTMLElement>(options)
  virtualizer._willUpdate()
  expect(virtualizer.getVirtualIndexes()).toHaveLength(12 + 1)

  virtualizer.setOptions({ ...options, useCachedMeasurements: true })
  setRect({ width: 0, height: 0 })
  expect(virtualizer.scrollRect).toEqual({ width: 400, height: 600 })
  expect(virtualizer.getVirtualIndexes()).toHaveLength(12 + 1)

  setRect({ width: 400, height: 300 })
  expect(virtualizer.scrollRect).toEqual({ width: 400, height: 600 })

  virtualizer.setOptions({ ...options, useCachedMeasurements: false })
  setRect({ width: 0, height: 0 })
  expect(virtualizer.getVirtualIndexes()).toHaveLength(0)
})

test('useCachedMeasurements uses initialRect when nothing was measured', () => {
  let setRect: (rect: { width: number; height: number }) => void = () => {}
  const options = {
    count: 100,
    estimateSize: () => 50,
    initialRect: { width: 400, height: 300 },
    useCachedMeasurements: true,
    getScrollElement: () => ({}) as HTMLDivElement,
    scrollToFn: vi.fn(),
    observeElementRect: (
      _instance: unknown,
      cb: (rect: { width: number; height: number }) => void,
    ) => {
      setRect = cb
      cb({ width: 0, height: 0 })
      return () => {}
    },
    observeElementOffset: (
      _instance: unknown,
      cb: (offset: number, isScrolling: boolean) => void,
    ) => {
      cb(0, false)
      return () => {}
    },
  }
  const virtualizer = new Virtualizer<HTMLDivElement, HTMLElement>(options)
  virtualizer._willUpdate()
  expect(virtualizer.getVirtualIndexes()).toHaveLength(6 + 1)

  // `initialRect` is the size it holds while the option is on.
  setRect({ width: 400, height: 600 })
  expect(virtualizer.getVirtualIndexes()).toHaveLength(6 + 1)

  virtualizer.setOptions({ ...options, useCachedMeasurements: false })
  setRect({ width: 400, height: 600 })
  expect(virtualizer.getVirtualIndexes()).toHaveLength(12 + 1)
})

test('resizing rows at a capped end notifies once for the whole batch', () => {
  const onChange = vi.fn()
  const { virtualizer, el, setOffset, sizes, deliver } = setupResizeBatch(
    onChange,
    {
      count: 2000,
      anchorTo: 'end',
      maxScrollSize: 100_000,
    },
  )
  virtualizer.getTotalSize()
  el.scrollTop = 99_700
  setOffset(el.scrollTop, true)
  const before = virtualizer.scrollOffset!
  onChange.mockClear()
  sizes.set(1998, 120)
  sizes.set(1999, 120)
  deliver([1998, 1999])
  expect(onChange).toHaveBeenCalledTimes(1)
  expect(virtualizer.scrollOffset).toBe(before + 60)
})
