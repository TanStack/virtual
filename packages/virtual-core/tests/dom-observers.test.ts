import { describe, expect, test, vi } from 'vitest'
import {
  Virtualizer,
  elementScroll,
  measureElement,
  observeElementOffset,
  observeElementRect,
  observeWindowOffset,
  windowScroll,
} from '../src/index'

// ─── elementScroll / windowScroll public exports ─────────────────────────────

function makeBaseInstance(scrollEl: any, opts: any = {}) {
  return {
    scrollElement: scrollEl,
    options: {
      horizontal: false,
      ...opts,
    },
  } as any
}

test('elementScroll: calls scrollTo with top + behavior on the scroll element', () => {
  const scrollTo = vi.fn()
  const scrollEl = { scrollTo }
  elementScroll(100, { behavior: 'smooth' }, makeBaseInstance(scrollEl) as any)
  expect(scrollTo).toHaveBeenCalledWith({ top: 100, behavior: 'smooth' })
})

test('elementScroll: forwards omitted and explicit behavior values unchanged', () => {
  const scrollTo = vi.fn()
  const scrollEl = { scrollTo }
  const instance = makeBaseInstance(scrollEl) as any

  elementScroll(100, {}, instance)
  expect(scrollTo).toHaveBeenLastCalledWith({ top: 100, behavior: undefined })

  elementScroll(100, { adjustments: 50 }, instance)
  expect(scrollTo).toHaveBeenLastCalledWith({ top: 150, behavior: undefined })

  elementScroll(100, { behavior: 'instant' }, instance)
  expect(scrollTo).toHaveBeenLastCalledWith({ top: 100, behavior: 'instant' })

  elementScroll(100, { behavior: 'auto' }, instance)
  expect(scrollTo).toHaveBeenLastCalledWith({ top: 100, behavior: 'auto' })
})

test('elementScroll: applies adjustments offset', () => {
  const scrollTo = vi.fn()
  const scrollEl = { scrollTo }
  elementScroll(
    100,
    { adjustments: 50, behavior: 'auto' },
    makeBaseInstance(scrollEl) as any,
  )
  expect(scrollTo).toHaveBeenCalledWith({ top: 150, behavior: 'auto' })
})

test('elementScroll: uses left when horizontal is true', () => {
  const scrollTo = vi.fn()
  const scrollEl = { scrollTo }
  elementScroll(
    100,
    { behavior: 'auto' },
    makeBaseInstance(scrollEl, { horizontal: true }) as any,
  )
  expect(scrollTo).toHaveBeenCalledWith({ left: 100, behavior: 'auto' })
})

// In a right-to-left element scrollLeft runs from 0 down to negative values,
// which is why observeElementOffset negates it under isRtl. The write has to
// convert back, or the browser clamps the positive value to 0.
test.each([
  { adjustments: 0, left: -100 },
  { adjustments: 25, left: -125 },
  { adjustments: -25, left: -75 },
])(
  'elementScroll: writes a negative left when horizontal and isRtl (adjustments: $adjustments)',
  ({ adjustments, left }) => {
    const scrollEl = document.createElement('div')
    const scrollTo = vi.fn()
    scrollEl.scrollTo = scrollTo
    elementScroll(
      100,
      { adjustments, behavior: 'auto' },
      makeBaseInstance(scrollEl, { horizontal: true, isRtl: true }) as any,
    )
    expect(scrollTo).toHaveBeenCalledWith({ left, behavior: 'auto' })
  },
)

test('elementScroll: isRtl does not change a vertical write', () => {
  const scrollEl = document.createElement('div')
  const scrollTo = vi.fn()
  scrollEl.scrollTo = scrollTo
  elementScroll(
    100,
    { behavior: 'auto' },
    makeBaseInstance(scrollEl, { horizontal: false, isRtl: true }) as any,
  )
  expect(scrollTo).toHaveBeenCalledWith({ top: 100, behavior: 'auto' })
})

test('elementScroll: reading back its own RTL write gives the written offset', () => {
  const scrollEl = document.createElement('div')
  scrollEl.scrollTo = ((options: ScrollToOptions) => {
    // A dir="rtl" scroller clamps scrollLeft to [-(scrollWidth - clientWidth), 0].
    scrollEl.scrollLeft = Math.min(0, Math.max(-9500, options.left!))
    scrollEl.dispatchEvent(new Event('scroll'))
  }) as typeof scrollEl.scrollTo
  const instance = makeObserveInstance(scrollEl, {
    horizontal: true,
    isRtl: true,
  })
  const cb = vi.fn()
  const cleanup = observeElementOffset(instance as any, cb)

  elementScroll(5000, { behavior: 'auto' }, instance as any)

  expect(scrollEl.scrollLeft).toBe(-5000)
  expect(cb).toHaveBeenLastCalledWith(5000, true)
  cleanup?.()
})

test('windowScroll: calls scrollTo with top + behavior on the window', () => {
  const scrollTo = vi.fn()
  const win = { scrollTo }
  windowScroll(250, { behavior: 'smooth' }, makeBaseInstance(win) as any)
  expect(scrollTo).toHaveBeenCalledWith({ top: 250, behavior: 'smooth' })
})

test('windowScroll: forwards omitted and explicit behavior values unchanged', () => {
  const scrollTo = vi.fn()
  const win = { scrollTo }

  windowScroll(250, {}, makeBaseInstance(win) as any)
  expect(scrollTo).toHaveBeenLastCalledWith({ top: 250, behavior: undefined })

  windowScroll(
    250,
    { adjustments: -10, behavior: undefined },
    makeBaseInstance(win, { horizontal: true }) as any,
  )
  expect(scrollTo).toHaveBeenLastCalledWith({ left: 240, behavior: undefined })

  windowScroll(250, { behavior: 'instant' }, makeBaseInstance(win) as any)
  expect(scrollTo).toHaveBeenLastCalledWith({ top: 250, behavior: 'instant' })

  windowScroll(250, { behavior: 'auto' }, makeBaseInstance(win) as any)
  expect(scrollTo).toHaveBeenLastCalledWith({ top: 250, behavior: 'auto' })
})

test('windowScroll: applies adjustments + horizontal', () => {
  const scrollTo = vi.fn()
  const win = { scrollTo }
  windowScroll(
    250,
    { adjustments: -10, behavior: 'auto' },
    makeBaseInstance(win, { horizontal: true }) as any,
  )
  expect(scrollTo).toHaveBeenCalledWith({ left: 240, behavior: 'auto' })
})

// A window in a dir="rtl" document scrolls like an RTL element: scrollX is 0
// at the start and negative towards the end.
test.each([
  { adjustments: 0, left: -250 },
  { adjustments: -10, left: -240 },
])(
  'windowScroll: writes a negative left when horizontal and isRtl (adjustments: $adjustments)',
  ({ adjustments, left }) => {
    const scrollTo = vi.fn()
    const win = { scrollTo }
    windowScroll(
      250,
      { adjustments, behavior: 'auto' },
      makeBaseInstance(win, { horizontal: true, isRtl: true }) as any,
    )
    expect(scrollTo).toHaveBeenCalledWith({ left, behavior: 'auto' })
  },
)

test('windowScroll: isRtl does not change a vertical write', () => {
  const scrollTo = vi.fn()
  const win = { scrollTo }
  windowScroll(
    250,
    { behavior: 'auto' },
    makeBaseInstance(win, { horizontal: false, isRtl: true }) as any,
  )
  expect(scrollTo).toHaveBeenCalledWith({ top: 250, behavior: 'auto' })
})

test('elementScroll / windowScroll: no-op when scrollElement is null', () => {
  expect(() =>
    elementScroll(100, {}, makeBaseInstance(null) as any),
  ).not.toThrow()
  expect(() =>
    windowScroll(100, {}, makeBaseInstance(null) as any),
  ).not.toThrow()
})

// ─── observeElementOffset / observeWindowOffset ──────────────────────────────

function makeObserveInstance(
  element: any,
  opts: {
    horizontal?: boolean
    isRtl?: boolean
    useScrollendEvent?: boolean
    isScrollingResetDelay?: number
  } = {},
  targetWindow: any = {
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
  },
) {
  return {
    scrollElement: element,
    targetWindow,
    options: {
      horizontal: false,
      isRtl: false,
      useScrollendEvent: false,
      isScrollingResetDelay: 150,
      ...opts,
    },
  } as any
}

test('observeElementOffset: returns undefined when scrollElement is null', () => {
  const cb = vi.fn()
  expect(
    observeElementOffset(makeObserveInstance(null) as any, cb),
  ).toBeUndefined()
  expect(cb).not.toHaveBeenCalled()
})

test('observeElementOffset: attaches scroll listener and fires callback with scrollTop', () => {
  const cb = vi.fn()
  const listeners = new Map<string, EventListener>()
  const el: any = {
    scrollTop: 50,
    scrollLeft: 0,
    addEventListener: (name: string, fn: any) => listeners.set(name, fn),
    removeEventListener: (name: string) => listeners.delete(name),
  }
  const cleanup = observeElementOffset(makeObserveInstance(el) as any, cb)
  expect(listeners.has('scroll')).toBe(true)
  // No scrollend listener by default
  expect(listeners.has('scrollend')).toBe(false)
  // Trigger scroll
  listeners.get('scroll')!({} as Event)
  expect(cb).toHaveBeenCalledWith(50, true)
  cleanup?.()
  expect(listeners.has('scroll')).toBe(false)
})

test.each([true, false])(
  'observeElementOffset: uses scrollend only when supported by the target (supported: %s)',
  (supported) => {
    vi.useFakeTimers()
    try {
      const cb = vi.fn()
      const el = Object.assign(new EventTarget(), { scrollTop: 50 })
      if (supported) {
        Object.assign(el, { onscrollend: null })
      }
      const cleanup = observeElementOffset(
        makeObserveInstance(el, { useScrollendEvent: true }),
        cb,
      )

      el.dispatchEvent(new Event('scroll'))
      expect(cb).toHaveBeenCalledWith(50, true)
      vi.advanceTimersByTime(150)
      if (supported) {
        expect(cb).toHaveBeenCalledTimes(1)
        el.dispatchEvent(new Event('scrollend'))
      }
      expect(cb).toHaveBeenCalledTimes(2)
      expect(cb).toHaveBeenLastCalledWith(50, false)
      cleanup?.()
    } finally {
      vi.useRealTimers()
    }
  },
)

test('observeElementOffset: fallback reads offset after programmatic changes', () => {
  vi.useFakeTimers()
  try {
    const cb = vi.fn()
    const listeners = new Map<string, EventListener>()
    const el: any = {
      scrollTop: 50,
      scrollLeft: 0,
      addEventListener: (name: string, fn: any) => listeners.set(name, fn),
      removeEventListener: (name: string) => listeners.delete(name),
    }
    observeElementOffset(makeObserveInstance(el) as any, cb)

    listeners.get('scroll')!({} as Event)
    el.scrollTop = 125
    vi.advanceTimersByTime(150)

    expect(cb).toHaveBeenLastCalledWith(125, false)
  } finally {
    vi.useRealTimers()
  }
})

// ─── cleanup resets the scroll flags ─────────────────────────────────────────
// The cancelled debounce is the only writer of `isScrolling = false`, and
// `cleanup()` also runs while the instance stays alive (element swap,
// `enabled: false`), so it has to reset the flags itself.

const makeScrollFlagsVirtualizer = () => {
  const MockResizeObserver = vi.fn(function () {
    return { observe: vi.fn(), unobserve: vi.fn(), disconnect: vi.fn() }
  })
  const mockWindow = {
    requestAnimationFrame: vi.fn(),
    cancelAnimationFrame: vi.fn(),
    ResizeObserver: MockResizeObserver,
  }
  const makeElement = () =>
    ({
      scrollTop: 0,
      scrollLeft: 0,
      scrollWidth: 1000,
      scrollHeight: 5000,
      offsetWidth: 400,
      offsetHeight: 600,
      ownerDocument: { defaultView: mockWindow },
    }) as unknown as HTMLDivElement

  const first = makeElement()
  const second = makeElement()
  let element: HTMLDivElement | null = first
  let emit: ((offset: number, isScrolling: boolean) => void) | null = null

  const virtualizer = new Virtualizer({
    count: 100,
    estimateSize: () => 50,
    getScrollElement: () => element,
    scrollToFn: vi.fn(),
    observeElementRect: (_instance, cb) => {
      cb({ width: 400, height: 600 })
      return () => {}
    },
    observeElementOffset: (_instance, cb) => {
      emit = cb
      return () => {}
    },
  })

  virtualizer._willUpdate()

  // Mid-scroll: this is the state the debounce used to clear on its own.
  emit!(500, true)

  return {
    virtualizer,
    swapElement: () => {
      element = second
      virtualizer._willUpdate()
    },
    disable: () => {
      element = null
      virtualizer._willUpdate()
    },
  }
}

test('cleanup resets the scroll flags when the scroll element is swapped', () => {
  const { virtualizer, swapElement } = makeScrollFlagsVirtualizer()

  expect(virtualizer.isScrolling).toBe(true)

  swapElement()

  expect(virtualizer.isScrolling).toBe(false)
  expect(virtualizer.scrollDirection).toBe(null)
})

test('cleanup resets the scroll flags when the scroll element goes away', () => {
  const { virtualizer, disable } = makeScrollFlagsVirtualizer()

  expect(virtualizer.isScrolling).toBe(true)

  disable()

  expect(virtualizer.isScrolling).toBe(false)
  expect(virtualizer.scrollDirection).toBe(null)
})

test('cleanup resets the scroll flags on unmount', () => {
  const { virtualizer } = makeScrollFlagsVirtualizer()

  expect(virtualizer.isScrolling).toBe(true)

  virtualizer._didMount()()

  expect(virtualizer.isScrolling).toBe(false)
  expect(virtualizer.scrollDirection).toBe(null)
})

type App = {
  el: HTMLElement | null
  options: { enabled?: boolean }
  update: () => void
  unmount: () => void
}

// The first size is read in the middle of an attach, and a custom observer or
// `scrollToFn` can report the offset there too. `onChange` runs in each.
describe.each(['size', 'offset', 'write'])(
  'letting go of the element in `onChange`, called by the first %s',
  (moment) => {
    function attach(letGo: (app: App) => void) {
      let acted = false
      // `onChange` calls since then.
      let notified = 0
      const live: Array<HTMLElement> = []
      const writes: Array<HTMLElement | null> = []
      const app: App = {
        el: document.createElement('div'),
        options: {},
        update: () => {
          v.setOptions({
            ...v.options,
            initialOffset: undefined,
            ...app.options,
          })
          v._willUpdate()
        },
        unmount: () => v._didMount()(),
      }
      // Each of them reports a change, which calls `onChange`.
      let now = ''
      const report = (from: string, change: () => void) => {
        now = from
        change()
        now = ''
      }
      const follow = (from: string, change: () => void) => {
        const el = v.scrollElement!
        live.push(el)
        report(from, change)
        return () => {
          live.splice(live.indexOf(el), 1)
        }
      }
      let scroll = (_offset: number) => {}
      const v: Virtualizer<HTMLElement, Element> = new Virtualizer({
        count: 100,
        estimateSize: () => 50,
        getScrollElement: () => app.el,
        observeElementRect: (_, cb) =>
          follow('size', () => cb({ width: 400, height: 400 })),
        observeElementOffset: ({ scrollElement }, cb) => {
          scroll = (offset) => {
            scrollElement!.scrollTop = offset
            cb(offset, true)
          }
          return follow('offset', () => scroll(500))
        },
        scrollToFn: (_offset, _options, instance) => {
          writes.push(instance.scrollElement)
          report('write', () => scroll(1000))
        },
        onChange: () => {
          if (acted) notified++
          if (acted || now !== moment) return
          acted = true
          letGo(app)
          notified = 0
        },
      })
      v._willUpdate()
      expect(acted).toBe(true)
      return { app, v, live, writes, notified: () => notified }
    }

    test.each<[string, (app: App) => void]>([
      ['unmounting', (app) => app.unmount()],
      [
        'disabling the list',
        (app) => {
          app.options.enabled = false
          app.update()
        },
      ],
      [
        'removing the element',
        (app) => {
          app.el = null
          app.update()
        },
      ],
    ])('%s leaves nothing attached', (_, letGo) => {
      const { v, live, writes, notified } = attach(letGo)
      expect(v.scrollElement).toBe(null)
      expect(live).toEqual([])
      // Only a write that came before it.
      expect(writes).toHaveLength(moment === 'write' ? 1 : 0)
      expect(notified()).toBe(0)
    })

    test.each<[string, (app: App) => void]>([
      [
        'changing the element',
        (app) => {
          app.el = document.createElement('div')
          app.update()
        },
      ],
      [
        'mounting again on the same element',
        (app) => {
          app.unmount()
          app.update()
        },
      ],
    ])('%s follows it once', (_, letGo) => {
      const { app, v, live, writes } = attach(letGo)
      expect(v.scrollElement).toBe(app.el)
      expect(live).toEqual([app.el, app.el])
      expect(writes.at(-1)).toBe(app.el)
      expect(writes).toHaveLength(moment === 'write' ? 2 : 1)

      app.unmount()
      expect(live).toEqual([])
    })
  },
)

// The append came with another element, which goes away while it attaches.
test.each(['unmount', 'disable', 'remove the element'])(
  'a follow does not outlive an attach that %s ended',
  (how) => {
    const make = (scrollTop: number) =>
      Object.assign(document.createElement('div'), { scrollTop })
    const [first, second, third] = [make(4800), make(200), make(700)]
    let el: HTMLElement | null = first
    let ended = false
    let scroll = (_offset: number) => {}
    const v: Virtualizer<HTMLElement, Element> = new Virtualizer({
      count: 100,
      estimateSize: () => 50,
      anchorTo: 'end',
      followOnAppend: true,
      getScrollElement: () => el,
      observeElementRect: (_, cb) => cb({ width: 400, height: 200 }),
      observeElementOffset: (_, cb) => {
        scroll = (offset) => cb(offset, true)
      },
      scrollToFn: (offset) => {
        el!.scrollTop = offset
        scroll(offset)
      },
      onChange: (_, sync) => {
        if (el !== second || !sync || ended) return
        ended = true
        if (how === 'unmount') return v._didMount()()
        if (how === 'remove the element') el = null
        update({ enabled: how !== 'disable' })
      },
    })
    const update = (options: Partial<typeof v.options>) => {
      v.setOptions({ ...v.options, initialOffset: undefined, ...options })
      v._willUpdate()
    }
    update({})
    el = second
    update({ count: 101 })
    expect(ended).toBe(true)

    el = third
    update({ enabled: true, followOnAppend: false })
    expect(third.scrollTop).toBe(700)
  },
)

test('observeElementOffset: cleanup drops the queued isScrolling reset', () => {
  vi.useFakeTimers()
  try {
    const cb = vi.fn()
    const listeners = new Map<string, EventListener>()
    const el: any = {
      scrollTop: 50,
      scrollLeft: 0,
      addEventListener: (name: string, fn: any) => listeners.set(name, fn),
      removeEventListener: (name: string) => listeners.delete(name),
    }
    const cleanup = observeElementOffset(makeObserveInstance(el) as any, cb)

    // Each scroll arms a debounce that resets isScrolling to false.
    listeners.get('scroll')!({} as Event)
    expect(cb).toHaveBeenCalledWith(50, true)
    cb.mockClear()

    // Tearing down inside that window must not leave the reset queued —
    // it would arrive after the consumer stopped listening.
    cleanup?.()
    vi.advanceTimersByTime(1000)

    expect(cb).not.toHaveBeenCalled()
  } finally {
    vi.useRealTimers()
  }
})

test('observeElementOffset: reads scrollLeft + applies isRtl when horizontal', () => {
  const cb = vi.fn()
  const listeners = new Map<string, EventListener>()
  const el: any = {
    scrollTop: 0,
    scrollLeft: 80,
    addEventListener: (name: string, fn: any) => listeners.set(name, fn),
    removeEventListener: (name: string) => listeners.delete(name),
  }
  observeElementOffset(
    makeObserveInstance(el, { horizontal: true, isRtl: true }) as any,
    cb,
  )
  listeners.get('scroll')!({} as Event)
  // isRtl flips sign
  expect(cb).toHaveBeenCalledWith(-80, true)
})

test('observeWindowOffset: returns undefined when scrollElement is null', () => {
  const cb = vi.fn()
  expect(
    observeWindowOffset(makeObserveInstance(null) as any, cb),
  ).toBeUndefined()
})

test('observeWindowOffset: attaches scroll listener and fires callback with scrollY', () => {
  const cb = vi.fn()
  const listeners = new Map<string, EventListener>()
  const win: any = {
    scrollX: 0,
    scrollY: 120,
    addEventListener: (name: string, fn: any) => listeners.set(name, fn),
    removeEventListener: (name: string) => listeners.delete(name),
  }
  const cleanup = observeWindowOffset(makeObserveInstance(win) as any, cb)
  expect(listeners.has('scroll')).toBe(true)
  listeners.get('scroll')!({} as Event)
  expect(cb).toHaveBeenCalledWith(120, true)
  cleanup?.()
  expect(listeners.has('scroll')).toBe(false)
})

test('observeWindowOffset: reads scrollX when horizontal', () => {
  const cb = vi.fn()
  const listeners = new Map<string, EventListener>()
  const win: any = {
    scrollX: 75,
    scrollY: 0,
    addEventListener: (name: string, fn: any) => listeners.set(name, fn),
    removeEventListener: (name: string) => listeners.delete(name),
  }
  observeWindowOffset(makeObserveInstance(win, { horizontal: true }) as any, cb)
  listeners.get('scroll')!({} as Event)
  expect(cb).toHaveBeenCalledWith(75, true)
})

test('observeWindowOffset: reads scrollX + applies isRtl when horizontal', () => {
  const cb = vi.fn()
  const listeners = new Map<string, EventListener>()
  const win: any = {
    scrollX: -75,
    scrollY: 0,
    addEventListener: (name: string, fn: any) => listeners.set(name, fn),
    removeEventListener: (name: string) => listeners.delete(name),
  }
  observeWindowOffset(
    makeObserveInstance(win, { horizontal: true, isRtl: true }) as any,
    cb,
  )
  listeners.get('scroll')!({} as Event)
  expect(cb).toHaveBeenCalledWith(75, true)
})

// ─── measureElement ──────────────────────────────────────────────────────────

function makeMeasureInstance(
  opts: {
    horizontal?: boolean
    useCachedMeasurements?: boolean
    cachedSize?: number
    estimate?: number
  } = {},
) {
  const itemSizeCache = new Map<number, number>()
  if (opts.cachedSize !== undefined) {
    itemSizeCache.set(3, opts.cachedSize)
  }
  return {
    options: {
      horizontal: opts.horizontal ?? false,
      useCachedMeasurements: opts.useCachedMeasurements ?? false,
      getItemKey: (index: number) => index,
      estimateSize: () => opts.estimate ?? 50,
    },
    itemSizeCache,
    indexFromElement: () => 3,
  } as any
}

test('measureElement: uses offsetHeight/offsetWidth for HTMLElement without reading bounding rect', () => {
  const getBoundingClientRect = vi.fn(() => ({ width: 999, height: 999 }))
  const el = {
    offsetWidth: 120,
    offsetHeight: 80,
    getBoundingClientRect,
  } as unknown as HTMLElement

  expect(measureElement(el, undefined, makeMeasureInstance())).toBe(80)
  expect(
    measureElement(el, undefined, makeMeasureInstance({ horizontal: true })),
  ).toBe(120)
  expect(getBoundingClientRect).not.toHaveBeenCalled()
})

test('measureElement: falls back to rounded getBoundingClientRect when offset size is missing', () => {
  const svgRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
  svgRect.getBoundingClientRect = () =>
    ({ width: 120.6, height: 80.4 }) as DOMRect

  expect(
    (svgRect as unknown as Partial<HTMLElement>).offsetHeight,
  ).toBeUndefined()
  expect(
    (svgRect as unknown as Partial<HTMLElement>).offsetWidth,
  ).toBeUndefined()
  expect(measureElement(svgRect, undefined, makeMeasureInstance())).toBe(80)
  expect(
    measureElement(
      svgRect,
      undefined,
      makeMeasureInstance({ horizontal: true }),
    ),
  ).toBe(121)
})

test('measureElement: falls back to getBoundingClientRect when ResizeObserverEntry has no borderBoxSize on SVGElement', () => {
  const svgRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
  const getBoundingClientRect = vi.fn(
    () => ({ width: 140.4, height: 64.6 }) as DOMRect,
  )
  svgRect.getBoundingClientRect = getBoundingClientRect

  const entryWithoutBox = { target: svgRect } as unknown as ResizeObserverEntry
  const entryWithEmptyBox = {
    target: svgRect,
    borderBoxSize: [],
  } as unknown as ResizeObserverEntry
  const entryWithBox = {
    target: svgRect,
    borderBoxSize: [{ inlineSize: 200.4, blockSize: 90.6 }],
  } as unknown as ResizeObserverEntry

  expect(measureElement(svgRect, entryWithoutBox, makeMeasureInstance())).toBe(
    65,
  )
  expect(
    measureElement(
      svgRect,
      entryWithEmptyBox,
      makeMeasureInstance({ horizontal: true }),
    ),
  ).toBe(140)
  expect(getBoundingClientRect).toHaveBeenCalledTimes(2)

  expect(measureElement(svgRect, entryWithBox, makeMeasureInstance())).toBe(91)
  expect(
    measureElement(
      svgRect,
      entryWithBox,
      makeMeasureInstance({ horizontal: true }),
    ),
  ).toBe(200)
  expect(getBoundingClientRect).toHaveBeenCalledTimes(2)
})

test('measureElement: preserves cached and useCachedMeasurements paths for non-HTMLElement', () => {
  const svgRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
  const getBoundingClientRect = vi.fn(
    () => ({ width: 200, height: 100 }) as DOMRect,
  )
  svgRect.getBoundingClientRect = getBoundingClientRect

  expect(
    measureElement(svgRect, undefined, makeMeasureInstance({ cachedSize: 72 })),
  ).toBe(72)
  expect(
    measureElement(
      svgRect,
      undefined,
      makeMeasureInstance({ useCachedMeasurements: true, estimate: 55 }),
    ),
  ).toBe(55)
  expect(getBoundingClientRect).not.toHaveBeenCalled()
})

function makeSvgMeasureVirtualizer(
  opts: {
    horizontal?: boolean
    initialOffset?: number
    estimate?: number
    measureElement?: (
      element: Element,
      entry: ResizeObserverEntry | undefined,
      instance: Virtualizer<HTMLDivElement, Element>,
    ) => number
    useCachedMeasurements?: boolean
  } = {},
) {
  const horizontal = opts.horizontal ?? false
  const initialOffset = opts.initialOffset ?? 500
  let roCallback: ResizeObserverCallback | null = null
  const observed = new Set<Element>()
  const MockResizeObserver = vi.fn(function (cb: ResizeObserverCallback) {
    roCallback = cb
    return {
      observe: vi.fn((el: Element) => {
        observed.add(el)
      }),
      unobserve: vi.fn((el: Element) => {
        observed.delete(el)
      }),
      disconnect: vi.fn(() => {
        observed.clear()
      }),
    }
  })
  const mockWindow = {
    requestAnimationFrame: vi.fn(),
    cancelAnimationFrame: vi.fn(),
    performance: { now: () => Date.now() },
    ResizeObserver: MockResizeObserver,
  }
  const scrollEl = {
    scrollTop: horizontal ? 0 : initialOffset,
    scrollLeft: horizontal ? initialOffset : 0,
    scrollWidth: horizontal ? 5000 : 400,
    scrollHeight: horizontal ? 400 : 5000,
    clientWidth: 400,
    clientHeight: 300,
    ownerDocument: { defaultView: mockWindow },
  } as unknown as HTMLDivElement

  const writes: Array<number> = []
  const virtualizer = new Virtualizer<HTMLDivElement, Element>({
    count: 100,
    horizontal,
    estimateSize: () => opts.estimate ?? 50,
    measureElement: opts.measureElement,
    useCachedMeasurements: opts.useCachedMeasurements,
    getScrollElement: () => scrollEl,
    scrollToFn: (offset, { adjustments = 0 }) => {
      writes.push(offset + adjustments)
      if (horizontal) {
        scrollEl.scrollLeft = offset + adjustments
      } else {
        scrollEl.scrollTop = offset + adjustments
      }
    },
    observeElementRect: (_inst, cb) => {
      cb({ width: 400, height: 300 })
      return () => {}
    },
    observeElementOffset: (_inst, cb) => {
      cb(initialOffset, false)
      return () => {}
    },
  })
  virtualizer._willUpdate()
  writes.length = 0

  const fireResize = (entries: Array<Partial<ResizeObserverEntry>>) => {
    roCallback!(entries as Array<ResizeObserverEntry>, {} as ResizeObserver)
  }

  return { virtualizer, scrollEl, writes, observed, fireResize }
}

test.each([
  { horizontal: false, rect: { width: 400, height: 80.4 } },
  { horizontal: true, rect: { width: 80.4, height: 400 } },
])(
  'Virtualizer.measureElement: skips sync measure for SVG/MathML and applies first size from ResizeObserver (horizontal: $horizontal)',
  ({ horizontal, rect }) => {
    const { virtualizer, writes, observed, fireResize } =
      makeSvgMeasureVirtualizer({ horizontal })

    const svgRect = document.createElementNS(
      'http://www.w3.org/2000/svg',
      'rect',
    )
    svgRect.setAttribute('data-index', '9')
    svgRect.getBoundingClientRect = () => rect as DOMRect
    Object.defineProperty(svgRect, 'isConnected', {
      value: true,
      configurable: true,
    })

    virtualizer.measureElement(svgRect)

    // Sync measure is skipped for SVGElement: scroll and cache stay untouched.
    expect(observed.has(svgRect)).toBe(true)
    expect(virtualizer.itemSizeCache.has(9)).toBe(false)
    expect(virtualizer.scrollOffset).toBe(500)
    expect(writes).toEqual([])

    // ResizeObserver delivers the first size in layout pixels.
    fireResize([
      {
        target: svgRect,
        borderBoxSize: [
          {
            inlineSize: rect.width,
            blockSize: rect.height,
          } as ResizeObserverSize,
        ],
      },
    ])

    expect(virtualizer.itemSizeCache.get(9)).toBe(80)
    expect(virtualizer.scrollOffset).toBe(530)
    expect(writes).toEqual([530])

    // MathMLElement also skips sync measure and falls back to getBoundingClientRect
    // when a ResizeObserverEntry omits borderBoxSize.
    const mathRow = document.createElementNS(
      'http://www.w3.org/1998/Math/MathML',
      'mrow',
    )
    mathRow.setAttribute('data-index', '8')
    mathRow.getBoundingClientRect = () =>
      (horizontal
        ? { width: 64.6, height: 400 }
        : { width: 400, height: 64.6 }) as DOMRect
    Object.defineProperty(mathRow, 'isConnected', {
      value: true,
      configurable: true,
    })

    virtualizer.measureElement(mathRow)
    expect(observed.has(mathRow)).toBe(true)
    expect(virtualizer.itemSizeCache.has(8)).toBe(false)

    fireResize([{ target: mathRow }])
    expect(virtualizer.itemSizeCache.get(8)).toBe(65)
    expect(virtualizer.scrollOffset).toBe(545)
    expect(writes).toEqual([530, 545])

    // A detached SVGElement must still skip caching 0, matching HTMLElement.
    const detachedSvg = document.createElementNS(
      'http://www.w3.org/2000/svg',
      'rect',
    )
    detachedSvg.setAttribute('data-index', '7')
    detachedSvg.getBoundingClientRect = () =>
      ({ width: 0, height: 0 }) as DOMRect
    virtualizer.measureElement(detachedSvg)
    expect(virtualizer.itemSizeCache.has(7)).toBe(false)
    expect(virtualizer.elementsCache.get(7)).toBe(detachedSvg)
  },
)

test('Virtualizer.measureElement: CSS-scaled SVG row crossing top edge uses RO layout size as first measure', () => {
  // Row 9 starts at 450 (estimate 50) and crosses the top edge at offset 470.
  // Inside a scale(0.5) parent, getBoundingClientRect reports 40 screen px
  // while ResizeObserver borderBoxSize reports 80 layout px.
  const { virtualizer, writes, fireResize } = makeSvgMeasureVirtualizer({
    horizontal: false,
    initialOffset: 470,
    estimate: 50,
  })

  const svgRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
  svgRect.setAttribute('data-index', '9')
  svgRect.getBoundingClientRect = () => ({ width: 200, height: 40 }) as DOMRect
  Object.defineProperty(svgRect, 'isConnected', {
    value: true,
    configurable: true,
  })

  virtualizer.measureElement(svgRect)

  // Must not record the scaled 40px rect as the first measure.
  expect(virtualizer.itemSizeCache.has(9)).toBe(false)
  expect(virtualizer.scrollOffset).toBe(470)
  expect(writes).toEqual([])

  // RO delivers the unscaled 80px layout size as the first measure, shifting
  // scrollOffset from 470 by +30 to 500 (instead of getting stuck at 460).
  fireResize([
    {
      target: svgRect,
      borderBoxSize: [{ inlineSize: 400, blockSize: 80 } as ResizeObserverSize],
    },
  ])

  expect(virtualizer.itemSizeCache.get(9)).toBe(80)
  expect(virtualizer.scrollOffset).toBe(500)
  expect(writes).toEqual([500])
})

test('Virtualizer.measureElement: custom measureElement still measures SVGElement synchronously', () => {
  const customMeasure = vi.fn(() => 80)
  const { virtualizer, writes } = makeSvgMeasureVirtualizer({
    measureElement: customMeasure,
  })

  const svgRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
  svgRect.setAttribute('data-index', '9')
  Object.defineProperty(svgRect, 'isConnected', {
    value: true,
    configurable: true,
  })

  virtualizer.measureElement(svgRect)

  expect(customMeasure).toHaveBeenCalledTimes(1)
  expect(customMeasure).toHaveBeenCalledWith(svgRect, undefined, virtualizer)
  expect(virtualizer.itemSizeCache.get(9)).toBe(80)
  expect(virtualizer.scrollOffset).toBe(530)
  expect(writes).toEqual([530])
})

test.each([{ horizontal: false }, { horizontal: true }])(
  'Virtualizer.measureElement: useCachedMeasurements does not read offset size on HTMLElement (horizontal: $horizontal)',
  ({ horizontal }) => {
    const { virtualizer } = makeSvgMeasureVirtualizer({
      horizontal,
      useCachedMeasurements: true,
    })

    const el = document.createElement('div')
    el.setAttribute('data-index', '9')
    const offsetHeightSpy = vi.fn(() => 80)
    const offsetWidthSpy = vi.fn(() => 120)
    Object.defineProperty(el, 'offsetHeight', {
      get: offsetHeightSpy,
      configurable: true,
    })
    Object.defineProperty(el, 'offsetWidth', {
      get: offsetWidthSpy,
      configurable: true,
    })
    Object.defineProperty(el, 'isConnected', {
      value: true,
      configurable: true,
    })

    virtualizer.measureElement(el)

    expect(offsetHeightSpy).not.toHaveBeenCalled()
    expect(offsetWidthSpy).not.toHaveBeenCalled()
  },
)
