import { expect, test, vi } from 'vitest'
import { _resetIOSDetectionForTests, Virtualizer } from '../src/index'
import { makeMockScrollElement, withFakeIOSUserAgent } from './helpers'
import type { VirtualItem, VirtualizerOptions } from '../src/index'

// Lists longer than their scroll element (`maxScrollSize`). A row is where the
// reader sees it at `start - scrollTop`, whatever the two are.

const SAFARI =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15'
const ANDROID =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36'

function withUserAgent(userAgent: string, fn: () => void) {
  Object.defineProperty(navigator, 'userAgent', {
    value: userAgent,
    configurable: true,
  })
  _resetIOSDetectionForTests()
  try {
    fn()
  } finally {
    delete (navigator as any).userAgent
    _resetIOSDetectionForTests()
  }
}

// 10,000 rows of 50px on a 100,000px spacer. Writes are rounded and clamped
// like the DOM does, and only actual movement is reported.
function makeLargeList(
  options: Partial<VirtualizerOptions<HTMLDivElement, HTMLDivElement>> = {},
  {
    // Whether a write reports its scroll event at once.
    synchronous = false,
    // The tallest the browser makes an element.
    limit = Infinity,
    // The content above the list.
    header = options.scrollMargin ?? 0,
  } = {},
) {
  const frames: Array<FrameRequestCallback> = []
  const timers = new Map<number, () => void>()
  const writes: Array<number> = []
  let timer = 0
  let observe: (offset: number, moving: boolean) => void = () => {}
  let reported = 0
  const el = makeMockScrollElement({
    scrollTop: 0,
    clientHeight: options.initialRect?.height || 500,
    scrollHeight: 500,
    ownerDocument: {
      defaultView: {
        requestAnimationFrame: (cb: FrameRequestCallback) => frames.push(cb),
        cancelAnimationFrame: () => {},
        setTimeout: (cb: () => void) => {
          timers.set(++timer, cb)
          return timer
        },
        clearTimeout: (id: number) => timers.delete(id),
      },
    },
  })
  const move = (offset: number) => {
    el.scrollTop = Math.max(
      0,
      Math.min(Math.round(offset), el.scrollHeight - el.clientHeight),
    )
  }
  // Moved in the DOM: back at 0 without a scroll event.
  const reset = () => {
    el.scrollTop = reported = 0
  }
  // Without the clamp: a bounce.
  const report = (offset: number) => {
    el.scrollTop = reported = offset
    observe(offset, true)
  }
  const scroll = (offset: number) => {
    move(offset)
    if (el.scrollTop !== reported) report(el.scrollTop)
  }
  const v = new Virtualizer<HTMLDivElement, HTMLDivElement>({
    count: 10_000,
    estimateSize: () => 50,
    maxScrollSize: 100_000,
    overscan: 0,
    getScrollElement: () => el,
    observeElementRect: (_, cb) => cb({ width: 300, height: el.clientHeight }),
    observeElementOffset: (_, cb) => {
      observe = cb
    },
    scrollToFn: (offset, { adjustments = 0 }) => {
      writes.push(offset + adjustments)
      ;(synchronous ? scroll : move)(offset + adjustments)
    },
    ...options,
  })
  const draw = () => {
    const height = v.getTotalSize() + header
    // `height: NaNpx` changes nothing.
    if (!Number.isNaN(height)) {
      el.scrollHeight = Math.max(el.clientHeight, Math.min(limit, height))
    }
    if (v.options.enabled) move(el.scrollTop)
  }
  const commit = (beforeDraw = false) => {
    if (beforeDraw) v._willUpdate()
    draw()
    if (!beforeDraw) v._willUpdate()
  }
  const frame = () => {
    scroll(el.scrollTop)
    frames.splice(0).forEach((cb) => cb(0))
  }
  const settle = () => {
    for (let i = 0; i < 5; i++) {
      frame()
      commit()
    }
  }
  const expire = () => {
    const due = [...timers.values()]
    timers.clear()
    due.forEach((fn) => fn())
  }
  // The rows at the edges of the viewport, and where.
  const view = () => {
    const rows = v.getVirtualItems()
    const last = rows.at(-1)!
    return {
      first: rows[0]!.key,
      top: rows[0]!.start - el.scrollTop,
      last: last.key,
      bottom: last.end - el.scrollTop,
    }
  }
  // Hidden, an element has no size and no range, and ignores every write. Shown
  // again, it is back where it was.
  const hide = () => {
    const keys = ['scrollTop', 'scrollHeight', 'clientHeight'] as const
    const box = keys.map((key) => el[key])
    for (const key of keys) {
      Object.defineProperty(el, key, {
        configurable: true,
        get: () => 0,
        set: () => {},
      })
    }
    return () =>
      keys.forEach((key, i) =>
        Object.defineProperty(el, key, {
          configurable: true,
          writable: true,
          value: box[i],
        }),
      )
  }
  commit()
  return {
    v,
    el,
    hide,
    reset,
    rest: () => observe(el.scrollTop, false),
    writes,
    draw,
    commit,
    report,
    scroll,
    frame,
    settle,
    expire,
    view,
  }
}

// ─── rows and scrolling ────────────────────────────────────────────────────────

test('a capped list fills the viewport without gaps or overlapping items', () => {
  const { v, el, scroll } = makeLargeList({ count: 100, maxScrollSize: 2000 })
  expect(v.getTotalSize()).toBe(2000)
  for (const top of [0, 400, 1500, 750]) {
    scroll(top)
    const items = v.getVirtualItems()
    expect(items[0]!.start).toBeLessThanOrEqual(el.scrollTop)
    expect(items.at(-1)!.end).toBeGreaterThanOrEqual(el.scrollTop + 500)
    for (const [i, item] of items.entries()) {
      expect(item.size).toBe(50)
      expect(item.end).toBe(item.start + 50)
      if (i) expect(item.start).toBe(items[i - 1]!.end)
    }
    if (top === 1500) expect(items.at(-1)!.index).toBe(99)
  }
})

test('a wheel moves a capped list by its own distance, the thumb through all of it', () => {
  const { v, el, scroll, rest, view } = makeLargeList()
  // Halfway.
  scroll(49_750)
  expect(v.scrollOffset).toBe(249_750)
  for (const delta of [100, 3, -50, 450, -450]) {
    const prev = v.scrollOffset!
    scroll(el.scrollTop + delta)
    expect(v.scrollOffset).toBe(prev + delta)
  }
  // At rest the thumb goes where the row is in the list.
  for (let i = 0; i < 20; i++) scroll(el.scrollTop + 500)
  expect(el.scrollTop).toBe(59_803)
  const before = { ...view(), offset: v.scrollOffset }
  rest()
  expect({ ...view(), offset: v.scrollOffset }).toEqual(before)
  expect(el.scrollTop).toBe(51_688)
})

test('a wheel gets through all of a capped list, and back, without a jump', () => {
  const { v, el, scroll, rest } = makeLargeList({ count: 4000 })
  for (const by of [400, -400]) {
    for (let i = 0; i < 498; i++) {
      const before = v.scrollOffset!
      scroll(el.scrollTop + by)
      expect(v.scrollOffset).toBe(before + by)
      if (i % 5 === 0) rest()
    }
    scroll(el.scrollTop + by)
    expect(v.scrollOffset).toBe(by > 0 ? 199_500 : 0)
    rest()
  }
})

// Each event comes `after` ms later than the last one.
function makeWheel(el: ReturnType<typeof makeLargeList>['el']) {
  let timeStamp = 1000
  return (event: Partial<WheelEvent>, after = 16) => {
    timeStamp += after
    const still = { deltaX: 0, deltaY: 0, deltaMode: 0 }
    el._dispatch('wheel', { ...still, timeStamp, ...event })
  }
}

// What a busy page reports at once is as far as the thumb can go.
test.each([
  ['pixels', 3000, 0],
  ['lines', 75, 1],
  ['pages', 6, 2],
])(
  'a wheel owns a scroll as far as it turned (%s), the thumb the next',
  (_, turned, deltaMode) => {
    const { v, el, scroll, rest } = makeLargeList()
    const wheel = makeWheel(el)
    v.scrollToOffset(250_000)
    for (const by of [9000, -9000]) {
      const before = v.scrollOffset!
      const turn = { deltaY: turned * Math.sign(by), deltaMode }
      wheel(turn)
      scroll(el.scrollTop + by / 9)
      // A busy page has yet to report the rest of it, also when it comes to
      // rest in between.
      wheel(turn, 1200)
      rest()
      wheel(turn, 200)
      scroll(el.scrollTop + (by * 8) / 9)
      expect(v.scrollOffset).toBe(before + by)
      // No pause in between.
      const place = el.scrollTop + by
      scroll(place)
      expect(Math.abs(v.scrollOffset! - place * 5)).toBeLessThan(10_000)
      expect(Math.abs(v.scrollOffset! - before - by)).toBeGreaterThan(9500)
    }
  },
)

test('a wheel is followed when the cap is set late, and when the app stops its event', () => {
  const { v, el, scroll, commit, settle } = makeLargeList({
    maxScrollSize: undefined,
  })
  const listen = vi.spyOn(el, 'addEventListener')
  v.setOptions({ ...v.options, maxScrollSize: 100_000 })
  commit()
  const ours = listen.mock.calls.filter(([type]) => type === 'wheel')
  expect(ours).toEqual([
    ['wheel', expect.any(Function), { capture: true, passive: true }],
  ])
  v.scrollToOffset(250_000)
  settle()
  makeWheel(el)({ deltaY: 9000 })
  scroll(el.scrollTop + 9000)
  expect(v.scrollOffset).toBe(259_000)
  // A new element starts without it.
  v._didMount()()
  expect(el._hasListener('wheel')).toBe(false)
  expect(v['_wheelLeft']).toBeUndefined()
})

test('the thumb moves the rows of a capped list within the same range too', () => {
  let rows: Array<VirtualItem> = []
  const onChange = vi.fn(
    (list: Virtualizer<HTMLDivElement, HTMLDivElement>) => {
      rows = list.getVirtualItems()
    },
  )
  const { v, el, scroll, settle } = makeLargeList({ onChange })
  v.scrollToOffset(312_025)
  settle()
  const place = el.scrollTop
  v.scrollToOffset(300_025)
  settle()
  // The wheel gets there first, from a place it leaves the thumb at.
  makeWheel(el)({ deltaY: 12_000 })
  scroll(el.scrollTop + 12_000)
  const { range } = v
  onChange.mockClear()
  scroll(place)
  expect(v.range).toEqual(range)
  expect(onChange).toHaveBeenCalledTimes(1)
  expect(rows[0]!.start - el.scrollTop).toBeLessThanOrEqual(0)
  expect(rows.at(-1)!.end - el.scrollTop).toBeGreaterThanOrEqual(500)
})

// A zoom, a wheel the app prevents, one turned sideways or over a scroller in a
// row: the list hears it and does not move.
test.each<[string, Partial<WheelEvent>]>([
  ['down', { deltaY: 100 }],
  ['sideways', { deltaX: 100 }],
])('a wheel (%s) that scrolls something else leaves the thumb', (_, turned) => {
  const { v, el, scroll, rest } = makeLargeList()
  const wheel = makeWheel(el)
  v.scrollToOffset(250_000)
  rest()
  for (let i = 0; i < 40; i++) wheel(turned, i % 4 === 0 ? 1200 : 16)
  scroll(el.scrollTop + 1000)
  expect(v.scrollOffset).toBeGreaterThan(254_000)
})

// From the middle, and close to the end after a wheel that never paused.
test.each([
  ['Home', -100],
  ['End', 100],
  ['Home', -3_997_000],
  ['End', 3_997_000],
])('%s right after a wheel gets there (%ipx turned)', (key, turned) => {
  const { v, el, scroll, view } = makeLargeList({
    count: 1_000_000,
    maxScrollSize: 8_000_000,
  })
  v.scrollToOffset(25_000_000)
  makeWheel(el)({ deltaY: turned })
  scroll(el.scrollTop + turned)
  expect(v.scrollOffset).toBe(25_000_000 + turned)
  scroll(key === 'Home' ? 0 : Infinity)
  expect(view()).toMatchObject(
    key === 'Home' ? { first: 0, top: 0 } : { last: 999_999, bottom: 500 },
  )
})

test('only a wheel goes on where the spacer ends', () => {
  const { v, el, scroll, rest, commit, view } = makeLargeList()
  v.scrollToOffset(250_000)
  makeWheel(el)({ deltaY: 100 })
  scroll(el.scrollTop + 100)
  rest()
  // The app scrolls there in small steps.
  for (let i = 0; i < 125; i++) scroll(el.scrollTop + 400)
  expect(view()).toMatchObject({ last: 9999, bottom: 500 })
  // Rows that load then come after the ones on screen.
  v.setOptions({ ...v.options, count: 20_000 })
  commit()
  rest()
  expect(view()).toMatchObject({ last: 9999, bottom: 500 })
})

test.each([
  ['down', 'Chromium', ''],
  ['up', 'Chromium', ''],
  ['down', 'WebKit', SAFARI],
  ['up', 'WebKit', SAFARI],
])('a wheel through rows that load (%s, %s)', (where, _, userAgent) => {
  withUserAgent(userAgent, () => {
    const by = where === 'down' ? 100 : -100
    let first = 0
    const { v, el, scroll, frame, commit, settle, view } = makeLargeList({
      anchorTo: by < 0 ? 'end' : 'start',
      getItemKey: (index) => first + index,
    })
    const wheel = makeWheel(el)
    v.scrollToIndex(by < 0 ? 50 : 9900, { align: 'start' })
    settle()
    const start = view().first as number
    let loads = 0
    for (let i = 0; i < 1000; i++) {
      wheel({ deltaY: by })
      scroll(el.scrollTop + by)
      const { startIndex, endIndex } = v.range!
      if (by < 0 ? startIndex < 20 : endIndex > v.options.count - 20) {
        loads++
        if (by < 0) first -= 200
        v.setOptions({
          ...v.options,
          getItemKey: (index) => first + index,
          count: v.options.count + 200,
        })
      }
      commit()
      frame()
    }
    expect(view().first).toBe(start + (1000 * by) / 50)
    expect(loads).toBe(10)
  })
})

test('a letter index under a finger moves through all of a capped list', () => {
  const { v, el, scroll, expire, rest, view } = makeLargeList()
  el._dispatch('touchstart')
  for (const offset of [25_000, 50_000, 99_500]) scroll(offset)
  expect(view()).toMatchObject({ last: 9999, bottom: 500 })
  scroll(49_750)
  expect(v.scrollOffset).toBeCloseTo(249_750, -2)
  // Lifted from the glass in a fling, the content moves by its own distance.
  el._dispatch('touchend')
  scroll(51_750)
  expect(v.scrollOffset).toBeCloseTo(251_750, -2)
  expire()
  rest()
})

test('a capped list at rest is written only where the thumb would show it', () => {
  const { v, el, scroll, rest, settle, view, writes } = makeLargeList()
  v.scrollToOffset(250_000)
  settle()
  rest()
  writes.length = 0
  // Half of what a pixel of the thumb covers is 99.5px here.
  for (let i = 0; i < 2; i++) {
    scroll(el.scrollTop + 30)
    rest()
    v.setOptions({ ...v.options, count: v.options.count + 1 })
    settle()
  }
  expect(writes).toEqual([])
  const before = view()
  scroll(el.scrollTop + 90)
  rest()
  expect(writes).toHaveLength(1)
  expect(v.scrollOffset).toBe(250_150)
  expect(view().top).toBe(before.top + 10)
  // Near an end it has to be exact.
  v.scrollToOffset(2100)
  settle()
  scroll(el.scrollTop - 200)
  rest()
  expect(v['_holdOffset']).toBe(0)
})

test.each(['before', 'after'])(
  'content %s a capped list is read at its real size',
  (where) => {
    const isBefore = where === 'before'
    const { v, el, scroll, rest, settle, commit, view } = makeLargeList(
      isBefore ? { scrollMargin: 60_000 } : {},
      { header: 60_000 },
    )
    const end = el.scrollHeight - 500
    if (!isBefore) scroll(end)
    const shift = v['_holdOffset']
    expect(shift).toBe(isBefore ? 0 : 400_000)
    for (let read = 400; read < 59_000; read += 400) {
      const offset = isBefore ? read : end - read
      scroll(offset)
      rest()
      commit()
      expect([el.scrollTop, v['_holdOffset']]).toEqual([offset, shift])
    }
    // From the middle of the list without a pause.
    v.scrollToOffset(300_000)
    settle()
    rest()
    for (let i = 0; i < 2000 && v['_holdOffset'] !== shift; i++) {
      scroll(el.scrollTop + (isBefore ? -90 : 90))
    }
    if (isBefore) {
      expect(el.scrollTop).toBeGreaterThan(59_900)
      expect(view()).toMatchObject({ first: 0 })
    } else {
      expect(el.scrollTop).toBeLessThan(99_600)
      expect(view()).toMatchObject({ last: 9999 })
    }
  },
)

test('page keys reported together do not count as a drag of the thumb', () => {
  const { v, scroll } = makeLargeList({
    count: 200_000,
    maxScrollSize: 8_000_000,
  })
  scroll(4_000_000)
  const before = v.scrollOffset!
  scroll(4_000_000 + 1500)
  expect(v.scrollOffset).toBe(before + 1500)
})

test('a capped horizontal list scrolls to its end from right to left', () => {
  // `scrollLeft` counts down from 0.
  let x = 0
  let observe!: (offset: number, moving: boolean) => void
  const el = makeMockScrollElement({
    clientWidth: 500,
    scrollWidth: 100_000,
    scrollTop: 0,
    scrollHeight: 300,
    ownerDocument: {
      defaultView: {
        requestAnimationFrame: () => 0,
        cancelAnimationFrame: () => {},
      },
    },
  })
  Object.defineProperty(el, 'scrollLeft', { get: () => -x })
  const v = new Virtualizer<HTMLDivElement, HTMLDivElement>({
    count: 10_000,
    estimateSize: () => 50,
    maxScrollSize: 100_000,
    horizontal: true,
    isRtl: true,
    overscan: 0,
    getScrollElement: () => el,
    observeElementRect: (_, cb) => cb({ width: 500, height: 300 }),
    observeElementOffset: (_, cb) => {
      observe = cb
    },
    scrollToFn: (offset) => {
      x = Math.max(0, Math.min(offset, 99_500))
    },
  })
  v.getTotalSize()
  v._willUpdate()
  v.scrollToIndex(9999)
  observe(x, true)
  expect(v.scrollOffset).toBe(499_500)
  expect(v.getVirtualItems().at(-1)!.end - x).toBe(500)
  x -= 100
  observe(x, true)
  expect(v.scrollOffset).toBe(499_400)
  // A wheel to the right, and then the thumb.
  makeWheel(el)({ deltaX: 9000 })
  x -= 9000
  observe(x, true)
  expect(v.scrollOffset).toBe(490_400)
  x -= 9000
  observe(x, true)
  expect(v.scrollOffset).toBeLessThan(430_000)
})

// The page moves the element itself: "Back to top" and "Jump to bottom". The tap
// on the button opens the same tail as a fling.
test.each([
  ['top', 'instant'],
  ['top', 'smooth'],
  ['bottom', 'instant'],
  ['bottom', 'smooth'],
  ['middle', 'instant'],
])('a tapped jump to the %s of a capped list (%s)', (end, behavior) => {
  withUserAgent(ANDROID, () => {
    const { v, el, scroll, settle, view } = makeLargeList()
    v.scrollToOffset(250_000)
    settle()
    el._dispatch('touchstart')
    el._dispatch('touchend')
    const from = el.scrollTop
    const to = { top: 0, middle: 40_000, bottom: 99_500 }[end]!
    const steps = behavior === 'smooth' ? 40 : 1
    for (let i = 1; i <= steps; i++) scroll(from + ((to - from) * i) / steps)
    settle()
    expect(v.scrollOffset).toBe(
      { top: 0, middle: 199_171, bottom: 499_500 }[end],
    )
    expect(view().top).toBeLessThanOrEqual(0)
    expect(view().bottom).toBeGreaterThanOrEqual(500)
  })
})

test.each([100_000, 600_000])(
  'WebKit: a wheel away from a command is not taken back to it (cap %i)',
  (maxScrollSize) => {
    withUserAgent(SAFARI, () => {
      const list = makeLargeList({ maxScrollSize })
      const { v, el, scroll, settle, rest, expire, commit } = list
      v.scrollToOffset(300_000)
      settle()
      v.scrollToOffset(200_000)
      const wheel = (times: number) => {
        for (let i = 0; i < times; i++) {
          el._dispatch('wheel')
          scroll(el.scrollTop + 60)
          commit()
        }
      }
      wheel(10)
      // Held back: a wheel in WebKit would undo the write.
      v.resizeItem(5, 90)
      wheel(3)
      const row = v.getVirtualItemForOffset(v.scrollOffset!)!.index
      rest()
      expire()
      settle()
      expect(v.getVirtualItemForOffset(v.scrollOffset!)!.index).toBe(row)
    })
  },
)

test('a capped list with lanes reaches its last rows and corrects a resize', () => {
  const { v, el, scroll, settle, view } = makeLargeList({
    count: 20_000,
    lanes: 2,
  })
  expect(v.getTotalSize()).toBe(100_000)
  v.scrollToIndex(19_999)
  settle()
  expect(view()).toMatchObject({ last: 19_999, bottom: 500 })
  expect(view().top).toBeLessThanOrEqual(0)
  scroll(50_000)
  const at = (index: number) =>
    v.getVirtualItems().find((row) => row.index === index)!.start - el.scrollTop
  const { index } = v.getVirtualItems()[0]!
  const [left, right] = [at(index), at(index + 1)]
  // The left lane alone grows above the reader, who stays on it.
  v.resizeItem(0, 90)
  settle()
  expect(at(index)).toBe(left)
  expect(at(index + 1)).toBe(right - 40)
})

test('a bounce past the end of a capped list renders nothing and keeps its direction', () => {
  withUserAgent(SAFARI, () => {
    const onChange = vi.fn()
    const { v, el, settle, report } = makeLargeList({ onChange })
    v.scrollToEnd()
    settle()
    const end = el.scrollTop
    report(end + 10)
    onChange.mockClear()
    for (const by of [30, 60]) report(end + by)
    expect(v.scrollDirection).toBe('forward')
    expect(v.scrollOffset).toBe(499_560)
    for (const by of [40, 5]) report(end + by)
    expect(v.scrollDirection).toBe('backward')
    expect(onChange).not.toHaveBeenCalled()
  })
})

test.each([true, false])(
  'an empty capped list gets its rows without a scroll event (drawn before a command: %s)',
  (drawFirst) => {
    const { v, el, draw, frame, view } = makeLargeList({ count: 0 })
    v.setOptions({ ...v.options, count: 10_000 })
    v.getTotalSize()
    v._willUpdate()
    if (drawFirst) draw()
    v.scrollToIndex(5000, { align: 'start' })
    draw()
    for (let i = 0; i < 3; i++) frame()
    // The thumb too: at 0 nobody could scroll back.
    expect(el.scrollTop).toBeGreaterThan(40_000)
    expect(view()).toMatchObject({ first: 5000, top: 0 })
  },
)

test('a scrollMargin larger than the content above a capped list', () => {
  const { v, el, scroll, settle, view } = makeLargeList(
    { scrollMargin: 305 },
    { header: 300 },
  )
  v.scrollToIndex(9999)
  settle()
  expect(view()).toMatchObject({ last: 9999, bottom: 500 })
  expect(v['scrollState']).toBeNull()
  const before = v.scrollOffset!
  scroll(el.scrollTop - 100)
  expect(v.scrollOffset).toBe(before - 100)
})

// ─── the option ────────────────────────────────────────────────────────────────

test('a cap above the total size changes no write or notification', () => {
  const run = (maxScrollSize?: number) => {
    const onChange = vi.fn()
    const list = makeLargeList({ maxScrollSize, onChange, anchorTo: 'end' })
    const { v, scroll, settle, hide, writes, view } = list
    v.scrollToIndex(5000)
    settle()
    scroll(100_000)
    v.resizeItem(3, 90)
    settle()
    const show = hide()
    v.scrollToOffset(300_000)
    v.setOptions({ ...v.options, count: 10_020, getItemKey: (i) => i - 20 })
    settle()
    show()
    settle()
    return [writes, onChange.mock.calls.length, view(), v.scrollOffset]
  }
  expect(run(600_000)).toEqual(run(Infinity))
})

test('the row stays when a list gets longer than the cap, or fits again', () => {
  const { v, el, rest, commit, settle, view } = makeLargeList({ count: 1000 })
  v.scrollToOffset(30_020)
  settle()
  rest()
  const before = view()
  for (const [options, scrollTop] of [
    [{ count: 10_000 }, 7393],
    [{ count: 1000 }, 30_020],
    [{ maxScrollSize: 40_000 }, 23_920],
    [{ maxScrollSize: Infinity }, 30_020],
  ] as const) {
    v.setOptions({ ...v.options, ...options })
    commit()
    settle()
    rest()
    expect(el.scrollTop).toBe(scrollTop)
    expect(view()).toEqual(before)
  }
})

test('a browser that makes the spacer shorter than the cap still shows every row', () => {
  const { v, el, scroll, settle, view } = makeLargeList({}, { limit: 80_000 })
  v.scrollToIndex(9999)
  settle()
  expect(view()).toMatchObject({ last: 9999, bottom: 500 })
  const before = v.scrollOffset!
  scroll(el.scrollTop - 100)
  expect(v.scrollOffset).toBe(before - 100)
  scroll(0)
  expect(view()).toMatchObject({ first: 0, top: 0 })
  scroll(el.scrollHeight)
  expect(view()).toMatchObject({ last: 9999, bottom: 500 })
})

// ─── mounting ──────────────────────────────────────────────────────────────────

test('a capped list mounts at its initialOffset with one write', () => {
  const { v, writes, settle, view } = makeLargeList({
    initialRect: { width: 0, height: 0 },
    initialOffset: 250_000,
  })
  settle()
  expect(writes).toHaveLength(1)
  expect(v.scrollOffset).toBe(250_000)
  expect(view()).toMatchObject({ first: 5000, top: 0 })
})

test('a capped list without initialOffset starts where its element is', () => {
  const { v, el, commit, settle } = makeLargeList()
  v.scrollToOffset(250_020)
  settle()
  const { scrollTop } = el
  for (const enabled of [false, true]) {
    v.setOptions({ ...v.options, initialOffset: undefined, enabled })
    v.getVirtualItems()
    commit()
  }
  settle()
  expect(el.scrollTop).toBe(scrollTop)
  // What a pixel of the element stands for.
  expect(Math.abs(v.scrollOffset! - 250_020)).toBeLessThan(5)
})

test('a capped list with the initialOffset of its element starts where that is', () => {
  // As a window list does on a reload.
  const el = makeMockScrollElement({
    scrollTop: 49_750,
    clientHeight: 500,
    scrollHeight: 100_000,
  })
  let isMounted = false
  const { v } = makeLargeList({
    getScrollElement: () => (isMounted ? el : null),
    initialOffset: () => el.scrollTop,
  })
  v.getVirtualItems()
  isMounted = true
  v._willUpdate()
  expect(v.scrollOffset).toBe(249_750)
})

test('a numeric initialOffset of a capped list is a place in the list, also where its element is', () => {
  const el = makeMockScrollElement({
    scrollTop: 10_000,
    clientHeight: 500,
    scrollHeight: 100_000,
  })
  let isMounted = false
  const { v } = makeLargeList({
    getScrollElement: () => (isMounted ? el : null),
    initialOffset: 10_000,
  })
  v.getVirtualItems()
  isMounted = true
  v._willUpdate()
  expect(v.scrollOffset).toBe(10_000)
})

test('a capped list starts where its element was scrolled while away, also at its initialOffset', () => {
  const { v, el, commit, settle, view } = makeLargeList({
    initialOffset: 10_000,
  })
  v.scrollToOffset(250_020)
  settle()
  v._didMount()()
  el.scrollTop = 10_000
  commit()
  settle()
  expect(el.scrollTop).toBe(10_000)
  expect(view()).toMatchObject({ first: 870 })
})

// ─── commands ──────────────────────────────────────────────────────────────────

test.each([undefined, 0])(
  'a capped list keeps its row through a detach (initialOffset: %s)',
  (initialOffset) => {
    const list = makeLargeList({ initialOffset })
    const { v, el, scroll, rest, draw, commit, settle, view, writes } = list
    v.scrollToIndex(5000, { align: 'start' })
    settle()
    rest()
    scroll(el.scrollTop + 60)
    const before = view()
    const at = el.scrollTop
    const release = v._didMount()
    for (let i = 0; i < 3; i++) {
      // Suspended: React runs the cleanup and keeps the instance.
      release()
      // (Drawn at their place in the layout, the rows would stretch the
      // element.)
      expect(view()).toEqual(before)
      draw()
      commit()
      settle()
      expect(view()).toEqual(before)
    }
    expect(el.scrollTop).toBe(at)
    expect(new Set(writes.slice(-3))).toEqual(new Set([at]))
    // Scrolled while it was away.
    release()
    el.scrollTop = 0
    commit()
    settle()
    expect(view()).toMatchObject({ first: 0, top: 0 })
  },
)

test('a capped list takes no room while it is disabled', () => {
  const { v, settle } = makeLargeList()
  v.scrollToOffset(250_000)
  settle()
  v.setOptions({ ...v.options, enabled: false })
  expect(v.getTotalSize()).toBe(0)
})

test('a capped list that its onChange unmounts writes nothing more', () => {
  let armed = false
  const { v, el, scroll, rest, settle, writes } = makeLargeList({
    onChange: (list) => {
      if (armed) list._didMount()()
    },
  })
  v.scrollToOffset(250_000)
  settle()
  scroll(el.scrollTop + 400)
  armed = true
  writes.length = 0
  rest()
  expect(writes).toEqual([])
})

test('index alignment and relative commands use layout pixels with a capped spacer', async () => {
  const { v, el, settle } = makeLargeList()
  for (const [align, top] of [
    ['start', 0],
    ['center', 225],
    ['end', 450],
  ] as const) {
    const onSettled = vi.fn()
    v.scrollToIndex(5001, { align, onSettled })
    settle()
    await Promise.resolve()
    expect(onSettled).toHaveBeenCalledWith(true)
    expect(
      v.getVirtualItems().find((item) => item.index === 5001)!.start -
        el.scrollTop,
    ).toBe(top)
    expect(v.scrollOffset).toBe(5001 * 50 - top)
  }
  v.scrollToOffset(280_000)
  v.scrollBy(10)
  settle()
  expect(v.scrollOffset).toBe(280_010)
  v.scrollToEnd()
  settle()
  expect(v.scrollOffset).toBe(499_500)
  expect(v.isAtEnd()).toBe(true)
})

test('a smooth command in a capped list lands at once and leaves the reader free', () => {
  const behaviors = new Set<ScrollBehavior | undefined>()
  const { v, el, scroll, settle, rest, view } = makeLargeList({
    scrollToFn: (offset, options, list) => {
      behaviors.add(options.behavior)
      list.scrollElement!.scrollTop = offset
    },
  })
  v.scrollToIndex(5000, { align: 'start' })
  settle()
  rest()
  v.scrollToIndex(5060, { align: 'start', behavior: 'smooth' })
  expect(view()).toMatchObject({ first: 5060, top: 0 })
  // Home, with the command still to be settled.
  scroll(el.scrollTop)
  scroll(0)
  expect(view()).toMatchObject({ first: 0, top: 0 })
  settle()
  rest()
  expect(view()).toMatchObject({ first: 0, top: 0 })
  v.scrollToEnd({ behavior: 'smooth' })
  expect(view()).toMatchObject({ last: 9999, bottom: 500 })
  expect(behaviors).not.toContain('smooth')
})

test('a smooth scroll lands when the list gets longer than the cap on its way', () => {
  const { v, el, scroll, commit, settle, rest, view } = makeLargeList({
    count: 1900,
    scrollToFn: (offset, { behavior }, list) => {
      if (behavior !== 'smooth') list.scrollElement!.scrollTop = offset
    },
  })
  v.scrollToIndex(1800, { align: 'start', behavior: 'smooth' })
  scroll(30_000)
  v.setOptions({ ...v.options, count: 10_000 })
  commit()
  for (const offset of [60_000, 80_000, 90_000]) scroll(offset)
  rest()
  settle()
  scroll(el.scrollTop)
  rest()
  settle()
  expect(view()).toMatchObject({ first: 1800, top: 0 })
})

test('the rows are drawn where a command or the mount puts the element', () => {
  let drawn: number | undefined
  const { v, el, view } = makeLargeList({
    initialOffset: 450_000,
    onChange: (list) => {
      drawn = list.getVirtualItems()[0]?.start
    },
  })
  expect(drawn! - el.scrollTop).toBe(0)
  v.scrollToIndex(5000, { align: 'start' })
  expect(drawn! - el.scrollTop).toBe(0)
  expect(view()).toMatchObject({ first: 5000, top: 0 })
})

test.each([false, true])(
  'a capped list hidden and shown again, nothing rendered on show (measured anew: %s)',
  (commitOnShow) => {
    for (const change of ['render', 'append', 'prepend', 'command'] as const) {
      const list = makeLargeList({ anchorTo: 'end' })
      const { v, el, hide, scroll, commit, settle, view } = list
      v.scrollToOffset(450_000)
      settle()
      const show = hide()
      const shift = change === 'prepend' ? 20 : 0
      if (change === 'command') v.scrollToOffset(375_000)
      else {
        v.setOptions({
          ...v.options,
          count: v.options.count + (change === 'render' ? 0 : 20),
          getItemKey: (i) => i - shift,
        })
      }
      // (A hidden element ignores the height too: `draw` comes after.)
      v.getTotalSize()
      v._willUpdate()
      show()
      if (commitOnShow) {
        commit()
        settle()
      }
      expect(view()).toMatchObject({ first: 9000, top: 0, last: 9009 })
      const before = v.scrollOffset!
      scroll(el.scrollTop + 100)
      expect(v.scrollOffset).toBe(before + 100)
    }
  },
)

test('a capped command follows the last row through a shrink and then growth', async () => {
  const { v, el, commit, settle } = makeLargeList({}, { synchronous: true })
  const onSettled = vi.fn()
  v.scrollToIndex(9999, { onSettled })
  v.resizeItem(9989, 25)
  for (let i = 9990; i < 10_000; i++) v.resizeItem(i, 88)
  commit()
  settle()
  expect(v.getVirtualItems().at(-1)!.end - el.scrollTop).toBe(500)
  expect(v.getVirtualItems().at(-1)!.index).toBe(9999)
  await Promise.resolve()
  expect(onSettled).toHaveBeenCalledWith(true)
})

test('a capped correction still recognizes its scroll event after another measurement', async () => {
  const { v, el, scroll, settle } = makeLargeList({ overscan: 1 })
  const onSettled = vi.fn()
  v.scrollToIndex(9999, { onSettled })
  scroll(el.scrollTop)
  v.resizeItem(9999, 90)
  // The overscan row mounts before the previous write reports back.
  v.resizeItem(9989, 100)
  settle()
  expect(v.getVirtualItems().at(-1)!.end - el.scrollTop).toBe(500)
  await Promise.resolve()
  expect(onSettled).toHaveBeenCalledWith(true)
})

test('a capped command waits for the fling it was given in', () => {
  withUserAgent(ANDROID, () => {
    const list = makeLargeList()
    const { v, el, scroll, report, writes, expire, settle, view } = list
    scroll(50_000)
    settle()
    writes.length = 0
    el._dispatch('touchstart')
    report(50_100)
    el._dispatch('touchend')
    report(50_400)
    report(50_700)
    v.scrollToIndex(9000, { align: 'start' })
    report(50_950)
    v._willUpdate()
    expect(writes).toEqual([])
    expire()
    expect(view()).toMatchObject({ first: 9000, top: 0 })
    settle()
    expect(v.scrollOffset).toBe(450_000)
  })
})

// The finger can be ahead of the last scroll event.
test.each([0, 10])(
  'a command ignored during a drag leaves the finger on the same rows (%ipx ahead)',
  (ahead) => {
    withFakeIOSUserAgent(() => {
      const { v, el, scroll, view } = makeLargeList({ scrollToFn: vi.fn() })
      scroll(50_000)
      el._dispatch('touchstart')
      scroll(50_050)
      const before = v.scrollOffset!
      el.scrollTop += ahead
      const { first } = view()
      v.scrollToIndex(9999)
      expect(view()).toMatchObject({ first })
      scroll(50_100)
      expect(v.scrollOffset).toBe(before + 50)
    })
  },
)

test('a capped command under a resting finger can still land', () => {
  withFakeIOSUserAgent(() => {
    const { v, el, settle } = makeLargeList()
    el._dispatch('touchstart')
    v.scrollToIndex(9999)
    settle()
    expect(v.scrollOffset).toBe(499_500)
  })
})

// ─── changing sizes and counts ─────────────────────────────────────────────────

test('a prepend to a capped list moves the rows, not the element', () => {
  const onChange = vi.fn()
  const { v, el, commit, settle, view, writes } = makeLargeList({
    anchorTo: 'end',
    onChange,
  })
  v.scrollToOffset(250_020)
  settle()
  const before = view()
  const { scrollTop } = el
  writes.length = 0
  for (const added of [200, 400]) {
    v.setOptions({
      ...v.options,
      count: 10_000 + added,
      getItemKey: (i) => i - added,
    })
    // What the consumer draws: no scroll event has come yet.
    expect(view()).toEqual(before)
    commit()
    expect(view()).toEqual(before)
  }
  expect(Math.abs(el.scrollTop - scrollTop)).toBeLessThan(4000)
})

test.each([1000, -4300])(
  'a capped list keeps its row through a change of %i rows above it',
  (delta) => {
    const count = delta > 0 ? 1800 : 10_000
    const { v, commit, settle, view } = makeLargeList({
      count,
      anchorTo: 'end',
    })
    v.scrollToOffset(delta > 0 ? 80_000 : 250_000)
    settle()
    const before = view()
    v.setOptions({
      ...v.options,
      count: count + delta,
      getItemKey: (i) => i - delta,
    })
    commit()
    settle()
    expect(view()).toEqual(before)
  },
)

test('rows above the viewport of a capped list are measured without a write or a rebuild', () => {
  const { v, scroll, settle, view, writes } = makeLargeList()
  scroll(49_750)
  settle()
  const before = view()
  const cache = v.measurementsCache
  writes.length = 0
  for (const index of [0, 1, 2]) v.resizeItem(index, 80)
  expect(writes).toEqual([])
  expect(v.measurementsCache).toBe(cache)
  expect(view()).toEqual(before)
  expect(v.scrollOffset).toBe(249_750 + 90)
})

test.each([
  ['a list that fits', 600_000],
  ['a capped list near its start', 100_000],
])('rows of %s are measured without a rebuild', (_, maxScrollSize) => {
  const { v } = makeLargeList({ maxScrollSize })
  const cache = v.measurementsCache
  for (const index of [0, 1, 2, 3]) v.resizeItem(index, 80)
  expect(v.measurementsCache).toBe(cache)
  expect(v.getTotalSize()).toBe(Math.min(maxScrollSize, 500_120))
})

test('a capped list that gets shorter renders its last rows in the same render', () => {
  const { v, settle, view } = makeLargeList()
  v.scrollToEnd()
  settle()
  v.setOptions({ ...v.options, count: 5000 })
  expect(view()).toMatchObject({ last: 4999, bottom: 500 })
})

// The browser moves the element itself, and reports it later.
test('a capped list leaves a move of the browser alone that is still to be reported', () => {
  const { v, el, commit, rest, scroll, settle, view } = makeLargeList()
  v.scrollToOffset(250_020)
  settle()
  rest()
  const before = view()
  // Its scroll anchoring, as a header above the list grows.
  const { scrollTop } = el
  v.setOptions({ ...v.options, scrollMargin: 400 })
  el.scrollTop += 400
  commit()
  expect(el.scrollTop).toBe(scrollTop + 400)
  scroll(el.scrollTop)
  rest()
  settle()
  expect(view()).toEqual(before)
  // The end, in a viewport that gets taller.
  v.scrollToEnd()
  settle()
  el.scrollTop -= 200
  v.setOptions({ ...v.options, count: 9996 })
  commit()
  scroll(el.scrollTop)
  settle()
  expect(v.scrollOffset).toBe(9996 * 50 + 400 - 500)
})

test.each([
  // The animation goes on to the index.
  [600_000, 4993],
  // Landed, so the row stays.
  [100_000, 5020],
])('a prepend during a smooth scroll (cap %i)', (maxScrollSize, first) => {
  const list = makeLargeList({ anchorTo: 'end', maxScrollSize })
  const { v, commit, settle, rest, view } = list
  v.scrollToIndex(5000, { align: 'start' })
  settle()
  rest()
  v.scrollToIndex(5020, { align: 'start', behavior: 'smooth' })
  v.setOptions({
    ...v.options,
    count: 10_027,
    getItemKey: (i) => i - 27,
  })
  commit()
  settle()
  expect(view()).toMatchObject({ first, top: 0 })
  expect(v['scrollState']).toBeNull()
})

test('content after a capped list can grow without a render', () => {
  const list = makeLargeList()
  const { v, el, scroll, settle } = list
  el.scrollHeight += 100
  v.scrollToEnd()
  settle()
  expect(v.isAtEnd()).toBe(true)
  el.scrollHeight += 400
  scroll(el.scrollTop)
  expect(v.isAtEnd()).toBe(false)
  expect(v.getDistanceFromEnd()).toBe(400)
})

test.each(['instant', 'smooth'] as const)(
  'a capped list can get shorter during scrollBy (%s)',
  (behavior) => {
    const { v, commit, settle, view } = makeLargeList()
    v.scrollToOffset(250_000)
    settle()
    v.scrollBy(400, { behavior })
    v.setOptions({ ...v.options, count: 3000 })
    commit()
    settle()
    expect(v.scrollOffset).toBe(149_500)
    expect(view()).toMatchObject({ last: 2999, bottom: 500 })
  },
)

test('a capped list follows appends without a scroll event and clamps on a trim', () => {
  const { v, el, commit, settle } = makeLargeList({
    anchorTo: 'end',
    followOnAppend: 'smooth',
  })
  v.scrollToEnd()
  settle()
  expect(el.scrollTop).toBe(99_500)
  for (const count of [10_001, 5000, 1500]) {
    v.setOptions({ ...v.options, count })
    commit()
    settle()
    const last = v.getVirtualItems().at(-1)!
    expect(last.index).toBe(count - 1)
    expect(last.end).toBe(el.scrollTop + 500)
    expect(v.scrollOffset).toBe(count * 50 - 500)
    expect(v.isAtEnd()).toBe(true)
  }
})

test('a capped list moved in the DOM starts at its first row again', () => {
  const { v, scroll, rest, reset, commit, settle, view } = makeLargeList()
  scroll(50_000)
  rest()
  commit()
  expect(view().first).toBeGreaterThan(4000)
  reset()
  commit()
  expect(v.scrollOffset).toBe(0)
  settle()
  expect(view()).toMatchObject({ first: 0, top: 0 })
})

test.each([true, false])(
  'a capped list anchored to the end and moved in the DOM (at the end: %s)',
  (atEnd) => {
    const { v, scroll, rest, reset, commit, settle, view } = makeLargeList({
      anchorTo: 'end',
    })
    if (atEnd) {
      v.scrollToEnd()
    } else {
      scroll(50_000)
    }
    settle()
    rest()
    commit()
    reset()
    commit()
    settle()
    expect(view()).toMatchObject(
      atEnd ? { last: 9999, bottom: 500 } : { first: 0, top: 0 },
    )
  },
)

test.each(['start', 'end'] as const)(
  'a capped list moved in the DOM draws its only visible row again (anchorTo: %s)',
  (anchorTo) => {
    let drawn: number | undefined
    const { v, scroll, rest, reset, commit, settle } = makeLargeList({
      anchorTo,
      count: 100,
      estimateSize: (i) => (i === 0 ? 20_000 : 2_000),
      onChange: (instance) => {
        drawn = instance.getVirtualItems()[0]?.start
      },
    })
    commit()
    scroll(4_000)
    rest()
    commit()
    expect(drawn).toBeLessThan(0)
    reset()
    commit()
    settle()
    expect(v.getVirtualItems()).toHaveLength(1)
    expect(drawn).toBe(0)
  },
)

test.each([80, 30])(
  'the last rows measured at %ipx during a touch stay together',
  (size) => {
    withFakeIOSUserAgent(() => {
      const { v, el, scroll, commit, settle } = makeLargeList()
      let release!: () => void
      el.ownerDocument.defaultView.setTimeout = (fn: () => void) => {
        release = fn
        return 1
      }
      scroll(98_500)
      el._dispatch('touchstart')
      for (let i = 9980; i < 10_000; i++) v.resizeItem(i, size)
      commit()
      const first = v.getVirtualItems()[0]!
      expect(first.index).toBe(9970)
      expect(first.start - el.scrollTop).toBe(0)
      scroll(99_500)
      const rows = v.getVirtualItems()
      expect(rows[0]!.start).toBeLessThanOrEqual(el.scrollTop)
      expect(rows.at(-1)!.end).toBeGreaterThanOrEqual(el.scrollTop + 500)
      for (const [i, row] of rows.entries()) {
        if (i) expect(row.start).toBe(rows[i - 1]!.end)
      }
      const top = rows[0]!.start - el.scrollTop
      el._dispatch('touchend')
      release()
      // Vue draws after the notify without another _willUpdate.
      el.scrollHeight = v.getTotalSize()
      settle()
      expect(v.getVirtualItems()[0]!.start - el.scrollTop).toBe(top)
    })
  },
)

test('a row that shrinks keeps a capped viewport full when nothing renders after it', () => {
  let rows: Array<VirtualItem> = []
  const { v, el, settle } = makeLargeList({
    onChange: (list) => {
      rows = list.getVirtualItems()
    },
  })
  v.resizeItem(9990, 5000)
  v.scrollToOffset(9990 * 50 + 4000)
  settle()
  v.resizeItem(9990, 50)
  expect(rows.at(-1)).toMatchObject({ index: 9999 })
  expect(rows.at(-1)!.end - el.scrollTop).toBe(500)
})

test('measure() keeps a capped viewport full when nothing renders after it', () => {
  // Direct DOM updates draw in `onChange`.
  let draw = () => {}
  const list = makeLargeList({ onChange: () => draw() })
  const { v, settle, view, frame } = list
  draw = list.draw
  for (let i = 0; i < 200; i++) v.resizeItem(i, 1000)
  v.scrollToEnd()
  settle()
  v.measure()
  frame()
  expect(view().last).toBe(9999)
  expect(view().bottom).toBe(500)
})
