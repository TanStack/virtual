import { expect, test, vi } from 'vitest'
import { Virtualizer, elementScroll, windowScroll } from '../src/index'
import { makeMockScrollElement, withFakeIOSUserAgent } from './helpers'

function makeHarness({
  count = 100,
  viewport = 300,
  scrollHeight = 5000,
  initialOffset = 0,
  anchorTo,
  useWindow = false,
  ios = false,
  lanes = 1,
}: {
  count?: number
  viewport?: number
  scrollHeight?: number
  initialOffset?: number
  anchorTo?: 'start' | 'end'
  useWindow?: boolean
  ios?: boolean
  lanes?: number
} = {}) {
  const rafCallbacks: Array<FrameRequestCallback> = []
  const timers = new Map<number, () => void>()
  let timerId = 0
  let now = 0

  const scrollToCalls: Array<ScrollToOptions> = []

  const mockWindow: any = {
    requestAnimationFrame: (cb: FrameRequestCallback) => {
      rafCallbacks.push(cb)
      return rafCallbacks.length
    },
    cancelAnimationFrame: () => {
      rafCallbacks.length = 0
    },
    setTimeout: (fn: () => void) => {
      timers.set(++timerId, fn)
      return timerId
    },
    clearTimeout: (id: number) => timers.delete(id),
    performance: { now: () => now },
    innerHeight: viewport,
    innerWidth: 400,
    scrollY: initialOffset,
    scrollX: 0,
    document: {
      documentElement: {
        scrollHeight,
        scrollWidth: 400,
        clientHeight: viewport,
        clientWidth: 400,
      },
    },
    scrollTo: (opts: ScrollToOptions) => {
      scrollToCalls.push(opts)
      const max = Math.max(
        mockWindow.document.documentElement.scrollHeight -
          mockWindow.innerHeight,
        0,
      )
      mockWindow.scrollY = Math.max(0, Math.min(max, opts.top ?? 0))
    },
  }

  const el = makeMockScrollElement({
    scrollTop: initialOffset,
    scrollLeft: 0,
    scrollHeight,
    scrollWidth: 400,
    clientHeight: viewport,
    clientWidth: 400,
    offsetHeight: viewport,
    offsetWidth: 400,
    ownerDocument: { defaultView: mockWindow },
    scrollTo: (opts: ScrollToOptions) => {
      scrollToCalls.push(opts)
      const max = Math.max(el.scrollHeight - el.clientHeight, 0)
      el.scrollTop = Math.max(0, Math.min(max, opts.top ?? 0))
    },
  })

  let emitOffset: ((offset: number, isScrolling: boolean) => void) | null = null
  const run = <T>(fn: () => T) => (ios ? withFakeIOSUserAgent(fn) : fn())

  const scrollToFn = useWindow ? windowScroll : elementScroll
  const scrollTarget = useWindow ? mockWindow : el

  const v = run(() => {
    const instance = new Virtualizer<any, any>({
      count,
      estimateSize: () => 50,
      initialOffset,
      anchorTo,
      lanes,
      getScrollElement: () => scrollTarget,
      scrollToFn,
      observeElementRect: (_inst, cb) => {
        cb({ width: 400, height: viewport })
        return () => {}
      },
      observeElementOffset: (_inst, cb) => {
        emitOffset = cb
        cb(initialOffset, false)
        return () => {}
      },
    })
    instance._willUpdate()
    instance.getMeasurements()
    return instance
  })

  return {
    v,
    el,
    win: mockWindow,
    run,
    scrollToCalls,
    emitScroll: (offset: number, isScrolling = false) => {
      if (useWindow) mockWindow.scrollY = offset
      else el.scrollTop = offset
      emitOffset!(offset, isScrolling)
    },
    frame: () => {
      now += 16
      rafCallbacks.splice(0).forEach((cb) => cb(now))
    },
    expireTimers: () => {
      run(() => {
        const fns = [...timers.values()]
        timers.clear()
        fns.forEach((fn) => fn())
      })
    },
  }
}

test('internal maintenance writes pass behavior instant to element.scrollTo and window.scrollTo', () => {
  // 1) Mount initialOffset write, above-viewport resize, prepend anchor, clamped retry
  const h = makeHarness({ initialOffset: 1000, anchorTo: 'end' })
  // Initial mount write
  expect(h.scrollToCalls.at(-1)).toEqual({ top: 1000, behavior: 'instant' })

  // Above-viewport resize adjustment (+200px)
  h.v.resizeItem(5, 250)
  expect(h.scrollToCalls.at(-1)).toEqual({ top: 1200, behavior: 'instant' })

  // Prepend anchor sync (+500px) when sizer hasn't grown yet (clamps, then retries)
  h.el.scrollHeight = 1500 // max 1200 -> prepend to 1700 clamps, then retries when sizer grows
  const ids = Array.from({ length: 100 }, (_, i) => `id-${i}`)
  h.v.setOptions({ ...h.v.options, getItemKey: (i) => ids[i]! })
  h.v._willUpdate()
  h.scrollToCalls.length = 0

  const prepended = [
    ...Array.from({ length: 10 }, (_, i) => `pre-${i}`),
    ...ids,
  ]
  h.v.setOptions({
    ...h.v.options,
    count: prepended.length,
    getItemKey: (i) => prepended[i]!,
  })
  h.v._willUpdate()
  expect(h.scrollToCalls.at(-1)).toEqual({ top: 1700, behavior: 'instant' })

  // Grow sizer and flush clamped adjustment retry
  h.scrollToCalls.length = 0
  h.el.scrollHeight = 5700
  h.v._willUpdate()
  expect(h.scrollToCalls.at(-1)).toEqual({ top: 1700, behavior: 'instant' })

  // 2) Window resize adjustment
  const hw = makeHarness({ initialOffset: 1000, useWindow: true })
  expect(hw.scrollToCalls.at(-1)).toEqual({ top: 1000, behavior: 'instant' })
  hw.v.resizeItem(5, 250)
  expect(hw.scrollToCalls.at(-1)).toEqual({ top: 1200, behavior: 'instant' })

  // 3) Deferred iOS hold flush
  const hi = makeHarness({ initialOffset: 1000, ios: true })
  hi.run(() => {
    hi.el._dispatch('touchstart')
    hi.emitScroll(1020, true)
    hi.el._dispatch('touchend')
    hi.emitScroll(1040, true)
    hi.scrollToCalls.length = 0
    hi.v.resizeItem(5, 250) // held during momentum fling
    expect(hi.scrollToCalls).toHaveLength(0)
  })
  hi.expireTimers()
  expect(hi.scrollToCalls.at(-1)).toEqual({ top: 1240, behavior: 'instant' })
})

test('reconcileScroll retarget uses behavior instant for built-in scrollToFn', async () => {
  const h = makeHarness({ count: 100, viewport: 300, scrollHeight: 6000 })
  const onSettled = vi.fn()

  h.v.scrollToIndex(50, { align: 'start', behavior: 'instant', onSettled })
  expect(h.scrollToCalls.at(-1)).toEqual({ top: 2500, behavior: 'instant' })
  h.emitScroll(2500, false)

  // Measuring a row above target shifts target from 2500 to 2570
  h.v.resizeItem(48, 120)
  h.frame()

  expect(h.scrollToCalls.at(-1)).toEqual({ top: 2570, behavior: 'instant' })

  h.emitScroll(2570, false)
  h.frame()
  h.frame()
  await Promise.resolve()
  expect(onSettled).toHaveBeenCalledWith(true)
})

test('reconcileScroll keeps smooth while far and switches to instant on final approach', () => {
  const h = makeHarness({ count: 200, viewport: 300, scrollHeight: 15000 })

  h.v.scrollToIndex(100, { align: 'start', behavior: 'smooth' })
  expect(h.scrollToCalls.at(-1)).toEqual({ top: 5000, behavior: 'smooth' })

  // Still far away (> 300px viewport): retarget keeps smooth
  h.emitScroll(1000, true)
  h.v.resizeItem(20, 120)
  h.frame()
  expect(h.scrollToCalls.at(-1)).toEqual({ top: 5070, behavior: 'smooth' })

  // Within one viewport (<= 300px): final approach retarget switches to instant
  h.emitScroll(4900, true)
  h.v.resizeItem(98, 120)
  h.frame()
  expect(h.scrollToCalls.at(-1)).toEqual({ top: 5140, behavior: 'instant' })
})

test('reconcileScroll final exact landing write uses behavior instant', async () => {
  const h = makeHarness({ count: 100, viewport: 300, scrollHeight: 6000 })
  const onSettled = vi.fn()

  h.v.scrollToIndex(20, { align: 'start', behavior: 'instant', onSettled })
  // Browser rounds scrollTop by 0.5px (within 1.01px approxEqual tolerance)
  h.emitScroll(999.5, false)
  // After readBack adopts 1000, simulate a 0.5px drift reported at rest so
  // reconcileScroll sees approxEqual(1000, 999.5) with getScrollOffset() !== 1000.
  h.emitScroll(999.5, false)

  h.scrollToCalls.length = 0
  h.frame()
  h.frame()

  expect(h.scrollToCalls.at(-1)).toEqual({ top: 1000, behavior: 'instant' })
  await Promise.resolve()
  expect(onSettled).toHaveBeenCalledWith(true)
})

test('reconcileScroll instant off-target correction uses behavior instant', () => {
  const h = makeHarness({
    count: 100,
    viewport: 300,
    scrollHeight: 6000,
    lanes: 2,
  })

  h.v.scrollToIndex(20, { align: 'start', behavior: 'instant' })
  const target = h.scrollToCalls.at(-1)!.top!
  h.emitScroll(target, false)

  // A resize in the other lane (lane 1, while index 20 is in lane 0) shifts
  // scrollOffset via compensation without changing index 20's target offset.
  h.v.resizeItem(1, 150)
  h.emitScroll(h.el.scrollTop, false)

  h.scrollToCalls.length = 0
  h.frame()

  expect(h.scrollToCalls.at(-1)).toEqual({ top: target, behavior: 'instant' })
})

test('custom scrollToFn keeps auto on reconcile and undefined on internal maintenance writes', async () => {
  const h = makeHarness({ count: 100, viewport: 300, scrollHeight: 6000 })
  const seenBehaviors: Array<ScrollBehavior | undefined> = []
  h.v.setOptions({
    ...h.v.options,
    // Custom scrollToFn handling only the documented 'auto' and 'smooth' branches.
    scrollToFn: (offset, { adjustments = 0, behavior }) => {
      seenBehaviors.push(behavior)
      if (behavior === 'auto' || behavior === 'smooth' || behavior == null) {
        const next = Math.max(0, offset + adjustments)
        h.el.scrollTop = next
      }
    },
  })

  const onSettled = vi.fn()
  h.v.scrollToIndex(50, { align: 'start', onSettled })
  expect(h.el.scrollTop).toBe(2500)
  h.emitScroll(2500, false)

  // Resize row above target so reconcileScroll retargets
  h.v.resizeItem(48, 120)
  h.frame()
  expect(seenBehaviors.at(-1)).toBe('auto')
  expect(h.el.scrollTop).toBe(2570)
  h.emitScroll(2570, false)

  h.frame()
  h.frame()
  await Promise.resolve()
  expect(onSettled).toHaveBeenCalledWith(true)

  // Internal maintenance write still passes behavior: undefined to custom scrollToFn
  seenBehaviors.length = 0
  h.v.resizeItem(5, 250)
  expect(seenBehaviors.at(-1)).toBeUndefined()
  expect(h.el.scrollTop).toBe(2770)
})

test('public scroll commands preserve explicit and default behavior on initial write', () => {
  const h = makeHarness({ count: 100, viewport: 300, scrollHeight: 5000 })

  h.v.scrollToIndex(10)
  expect(h.scrollToCalls.at(-1)?.behavior).toBe('auto')

  h.v.scrollToOffset(200, { behavior: 'auto' })
  expect(h.scrollToCalls.at(-1)?.behavior).toBe('auto')

  h.v.scrollBy(100, { behavior: 'smooth' })
  expect(h.scrollToCalls.at(-1)?.behavior).toBe('smooth')

  h.v.scrollToEnd({ behavior: 'instant' })
  expect(h.scrollToCalls.at(-1)?.behavior).toBe('instant')
})
