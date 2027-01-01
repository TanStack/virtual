import { describe, expect, test } from 'vitest'
import { Virtualizer, _resetIOSDetectionForTests } from '../src/index'
import type { ScrollToOptions, VirtualizerOptions } from '../src/index'

type ScrollAlignment = NonNullable<ScrollToOptions['align']>

// Behaviour snapshot for refactors of the scroll machinery.
//
// Seeded random event sequences (scroll commands, read-backs, smooth
// animation steps, content resizes delivered by ResizeObserver, prepends,
// user drags that rubber-band past an edge, touches, wheel events, renders,
// frames, waits that fire due timers, the reconcile safety valve)
// run against a simulated browser, on iOS 26 and earlier, iOS 27, desktop
// Safari and other browsers, across a set of layout
// options. Each sequence records only what a consumer can observe: every
// write to the element, where it rests after each step, and what the adapter
// renders. The traces are hashed per seed and compared with the committed
// snapshot.
//
// A refactor with no behaviour change leaves the snapshot untouched. A fix
// that changes behaviour updates it (`vitest -u`), and the snapshot diff shows
// which configurations and seeds moved. To read one trace in full:
//
//   SCROLL_TRACE=lanes/ios/17 pnpm vitest run tests/scroll-trace.test.ts
//
// Private state is deliberately not recorded: it is what refactors change.
//
// Platforms: `web` takes every write; `ios` (26 and earlier) ignores a write
// under a dragging finger and a write cancels momentum; `ios27` additionally
// runs a fling on its own path after touchend, which a write interrupts for
// one frame only (measured on the 27.0 simulator in #1307: `scrollToIndex`
// mid-fling shows its target, then the fling carries on and ends where it
// would have). On `ios27` the virtualizer sees `CSS.supports('overflow-anchor:
// auto')` as true, which is how it tells 27 apart.
//
// `safari` is desktop Safari, with a wheel in place of touches. Only it gets
// wheel steps, so the other platforms' sequences do not depend on them. Its
// wheel does what was measured:
// - a wheel event in the frame after a write scrolls nothing, one a frame
//   later does (Playwright WebKit, events 16ms and 33ms apart, #1400);
// - a trackpad pulls the element past the top and it bounces back, a mouse
//   wheel stops there (Safari 26.5.2, #1400);
// - a smooth scroll carries on under it (Playwright WebKit, #1408; not
//   checked with a real trackpad).
// The end is taken to work like the top. Not simulated: WebKit undoing a
// prepend's write whole (#1398), which came in some runs and not in others,
// and WebKit 26.0 applying a write about two frames late while the element
// still moves (#1400; not seen in 27.2).
// Its traces also have whether the render before a write was synchronous, and
// the listeners on the element, which the older snapshots leave out.

type Behavior = 'auto' | 'smooth'
type Platform = 'web' | 'ios' | 'ios27' | 'safari'
const PLATFORMS: Array<Platform> = ['web', 'ios', 'ios27', 'safari']

type Step =
  | { t: 'index'; i: number; align: ScrollAlignment; behavior: Behavior }
  | { t: 'offset'; to: number; behavior: Behavior }
  | { t: 'by'; d: number; behavior: Behavior }
  | { t: 'end'; behavior: Behavior }
  | { t: 'cancel' }
  // Content changes size. `pick` chooses among the rendered rows; the
  // ResizeObserver delivers all of a step's rows in one callback.
  | { t: 'resize'; picks: Array<number>; sizes: Array<number> }
  // `wheel`: a wheel event comes between the render and its commit.
  | { t: 'prepend'; n: number; wheel?: boolean }
  | { t: 'append'; n: number }
  | { t: 'render' } // the adapter re-renders after onChange
  | { t: 'event' } // a scroll event reporting the element, still scrolling
  | { t: 'idle' } // a scroll event reporting the element at rest
  | { t: 'anim' } // one frame of a native smooth scroll animation
  | { t: 'drag'; d: number } // native scroll by the user
  | { t: 'touchstart' }
  | { t: 'touchend' }
  | { t: 'touchcancel' }
  // One wheel event and the distance it scrolls, or where it ends up from the
  // top of the list.
  | { t: 'wheel'; d: number; trackpad: boolean }
  | { t: 'wheelTop'; at: number; trackpad: boolean }
  // The list lets go of its element and takes it back, as in React's
  // StrictMode and `<Activity>`.
  | { t: 'reattach' }
  | { t: 'frame' }
  | { t: 'wait'; ms: number } // time passes: timeouts due by then fire
  | { t: 'valve' } // jump past the reconcile safety valve, then a frame

type Options = Partial<VirtualizerOptions<any, any>>

type Config = {
  name: string
  options?: Options
  setup?: (v: Virtualizer<any, any>) => void
  // Share of scroll commands issued with `behavior: 'smooth'`.
  smooth?: number
  // The adapter sizes the container from `onChange` (react-virtual's
  // `directDomUpdates`), and the ResizeObserver reports each resized row in
  // its own callback, so the sizer commits, and can clamp, per row.
  commitPerRow?: boolean
  // Step weights in place of the defaults in `makeSteps`.
  weights?: { end?: number; resizeMany?: number }
  // Rows to start with, 100 by default.
  rows?: number
  platforms?: Array<Platform>
}

const IOS_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X)'
const SAFARI_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15'
const VIEWPORT = 200
const SEEDS = 60
const STEPS = 50
const FRAME = 16

const configs: Array<Config> = [
  { name: 'base' },
  {
    name: 'variable',
    options: { estimateSize: (i) => 30 + (i % 5) * 15 },
  },
  { name: 'lanes', options: { lanes: 2 } },
  {
    name: 'padding',
    options: {
      paddingStart: 30,
      paddingEnd: 40,
      scrollPaddingStart: 20,
      scrollPaddingEnd: 10,
      gap: 5,
    },
  },
  { name: 'margin', options: { scrollMargin: 100 } },
  { name: 'anchorEnd', options: { anchorTo: 'end' } },
  {
    name: 'predicate',
    setup: (v) => {
      v.shouldAdjustScrollPositionOnItemSizeChange = (_item, delta) => delta > 0
    },
  },
  { name: 'horizontal', options: { horizontal: true } },
  { name: 'smooth', smooth: 0.8 },
  // Instant scrolls to the end and resizes of several rows, so rows shrink
  // and grow back under a write that has not been reported yet: the browser
  // clamps it at a max the sizer has left by the read-back.
  {
    name: 'commitPerRow',
    commitPerRow: true,
    weights: { end: 12, resizeMany: 14 },
  },
  // Starts shorter than the viewport, where a clamped and a held correction
  // can wait together at the top. In a longer list the scroll up to there
  // drops the clamped one.
  {
    name: 'short',
    options: { anchorTo: 'end' },
    rows: 2,
    platforms: ['safari'],
  },
]

// mulberry32
function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// FNV-1a, 32 bit
function hash(s: string) {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

// A row's size before any content change: fixed per key, unknown to the
// virtualizer until it is measured.
const naturalSize = (key: number) =>
  25 + (Math.abs(Math.imul(key + 7, 0x9e3779b1)) % 90)

const ALIGNS: Array<ScrollAlignment> = ['start', 'center', 'end', 'auto']

// What random steps rarely line up: a correction waits for the wheel,
// something else happens meanwhile, and the wait ends. The nth of the 192
// combinations: `n` is read like a number with one digit per list.
function wheelWait(n: number, r: () => number, trackpad: boolean): Array<Step> {
  const pick = <T>(of: Array<T>) => {
    const picked = of[n % of.length]!
    n = Math.floor(n / of.length)
    return picked
  }
  const resizeFirst = (size: number): Step => ({
    t: 'resize',
    picks: [0],
    sizes: [size],
  })
  const goTo = (i: number, behavior: Behavior = 'auto'): Step => ({
    t: 'index',
    i,
    align: 'start',
    behavior,
  })
  const before = pick<Array<Step>>([
    // Somewhere in the list.
    [goTo(30), { t: 'event' }, { t: 'render' }],
    // A smooth command on its way to the top (#1406).
    [goTo(30), { t: 'event' }, goTo(0, 'smooth'), { t: 'anim' }],
    // At the end, with a correction clamped there that waits as well.
    [{ t: 'drag', d: 10000 }, { t: 'idle' }, resizeFirst(150), { t: 'render' }],
  ])
  const correction = pick<Array<Step>>([
    [resizeFirst(180)],
    [resizeFirst(10)],
    [{ t: 'prepend', n: 3 }],
    [],
  ])
  const meanwhile = pick<Array<Step>>([
    [{ t: 'render' }],
    // Scrolling on without the wheel, for longer than the hold.
    Array.from({ length: 12 }, () => ({ t: 'drag', d: -20 })),
    [goTo(5)],
    // Let go of the element, and hold again before the old frame would run.
    [
      { t: 'wheelTop', at: 0, trackpad },
      { t: 'reattach' },
      { t: 'prepend', n: 3, wheel: true },
      { t: 'frame' },
    ],
  ])
  const bounce: Array<Step> = [{ t: 'wheelTop', at: -300, trackpad: true }]
  const end = pick<Array<Step>>([
    // Then a render finds a hold that a smooth command kept back.
    [{ t: 'wait', ms: 160 }, { t: 'cancel' }, { t: 'render' }],
    // At the top, or where a negative correction gets there first.
    [
      { t: 'wheelTop', at: r() < 0.5 ? 0 : 10, trackpad },
      { t: 'wheel', d: 0, trackpad },
    ],
    // In a bounce, by the timer or by the two frames (#1410).
    [...bounce, { t: 'wait', ms: 160 }, { t: 'idle' }, { t: 'render' }],
    [...bounce, { t: 'frame' }, { t: 'idle' }, { t: 'render' }],
  ])
  return [
    ...before,
    { t: 'wheel', d: 0, trackpad },
    ...correction,
    ...meanwhile,
    ...end,
  ]
}

function makeSteps(
  seed: number,
  platform: Platform,
  smooth: number,
  weights: Config['weights'] = {},
): Array<Step> {
  const safari = platform === 'safari'
  const r = rng(seed)
  const int = (n: number) => Math.floor(r() * n)
  const behavior = (): Behavior => (r() < smooth ? 'smooth' : 'auto')
  const resize = (n: number): Step => ({
    t: 'resize',
    picks: Array.from({ length: n }, () => r()),
    sizes: Array.from({ length: n }, () => 20 + int(100)),
  })
  const trackpad = safari && r() < 0.5
  // [weight, make]
  const table: Array<[number, () => Step]> = [
    [
      6,
      () => ({
        t: 'index',
        i: int(100),
        align: ALIGNS[int(4)]!,
        behavior: behavior(),
      }),
    ],
    [2, () => ({ t: 'offset', to: int(5200), behavior: behavior() })],
    [3, () => ({ t: 'by', d: int(1200) - 600, behavior: behavior() })],
    [weights.end ?? 2, () => ({ t: 'end', behavior: behavior() })],
    [1, () => ({ t: 'cancel' })],
    [10, () => resize(1)],
    [weights.resizeMany ?? 4, () => resize(2 + int(3))],
    [safari ? 3 : 1, () => ({ t: 'prepend', n: 1 + int(5) })],
    [1, () => ({ t: 'append', n: 1 + int(5) })],
    [10, () => ({ t: 'render' })],
    [10, () => ({ t: 'event' })],
    [4, () => ({ t: 'idle' })],
    [6, () => ({ t: 'anim' })],
    [6, () => ({ t: 'drag', d: int(800) - 400 })],
    [safari ? 0 : 2, () => ({ t: 'touchstart' })],
    [safari ? 0 : 3, () => ({ t: 'touchend' })],
    [safari ? 0 : 1, () => ({ t: 'touchcancel' })],
    [12, () => ({ t: 'frame' })],
    // Either side of the 150ms post-touch tail.
    [safari ? 8 : 2, () => ({ t: 'wait', ms: [40, 100, 160, 400][int(4)]! })],
    [1, () => ({ t: 'valve' })],
  ]
  if (safari) {
    table.push(
      [12, () => ({ t: 'wheel', d: int(700) - 500, trackpad })],
      // Sideways, or over a nested scroller: this element does not move.
      [6, () => ({ t: 'wheel', d: 0, trackpad })],
      // Past the end, to the top, just short of it and past it.
      [4, () => ({ t: 'wheel', d: 10000, trackpad })],
      [10, () => ({ t: 'wheelTop', at: [0, 0, 30, -300][int(4)]!, trackpad })],
      [4, () => ({ t: 'reattach' })],
    )
  }
  const total = table.reduce((sum, [w]) => sum + w, 0)
  // Four waits per seed, so that the 60 seeds have every combination.
  const steps = safari
    ? [0, 1, 2, 3].flatMap((k) => wheelWait(seed + k * SEEDS, r, trackpad))
    : []
  for (let n = 0; n < STEPS; n++) {
    let pick = r() * total
    for (const [w, make] of table) {
      pick -= w
      if (pick < 0) {
        steps.push(make())
        break
      }
    }
  }
  return steps
}

function runTrace(
  config: Config,
  platform: Platform,
  seed: number,
): Array<string> {
  if (platform !== 'web') {
    Object.defineProperty(navigator, 'userAgent', {
      value: platform === 'safari' ? SAFARI_UA : IOS_UA,
      configurable: true,
    })
  }
  if (platform === 'ios27') {
    ;(globalThis as any).CSS = {
      supports: (query: string) => query === 'overflow-anchor: auto',
    }
  }
  _resetIOSDetectionForTests()
  try {
    return simulate(
      config,
      platform,
      makeSteps(seed, platform, config.smooth ?? 0.3, config.weights),
      key(config, platform, seed),
    )
  } finally {
    delete (navigator as any).userAgent
    delete (globalThis as any).CSS
    _resetIOSDetectionForTests()
  }
}

// ─── What a detach leaves behind ─────────────────────────────────────────────
//
// After each detach every field is back to what a fresh instance has, so the
// next element starts clean. These are the ones that stay, and why. A new
// field fails here until `cleanup` resets it or it is added with its reason.
const SURVIVES: Record<string, string> = {
  // Coming back to an element.
  _detachedFrom: 'tells the same element from a new one on attach',
  _lastSeenOffset: 'tells on attach whether that element moved meanwhile',
  scrollOffset: 'the position an attach goes back to',
  scrollRect: 'the rows render for it until the next element reports its own',
  range: 'the rows at that position, for a render in between',
  elementsCache: 'the mounted rows, which an attach observes again',

  // The rows and their sizes, kept whatever the element.
  itemSizeCache: 'the measured sizes',
  itemSizeCacheVersion: 'counts the changes to them',
  measurementsCache: 'the layout built from them',
  _singleLaneMeasurements: 'the same layout as a flat buffer',
  builtMeasurementOptions: 'the options that layout was built with',
  builtItemSizeCacheVersion: 'the sizes that layout was built with',
  pendingResizes: 'sizes measured since, which the next build takes in',
  pendingMin: 'the first row that build starts from',
  laneAssignments: 'the lane each row is in',
  laneLastIndex: 'the last row of each lane in that layout',
  prevLanes: 'the lane count last seen, to notice a change',
  initialMeasurementsCacheApplied: 'that snapshot is read once',

  // Not tied to the element.
  _ownInitialOffset: 'whether the last `setOptions` had an `initialOffset`',
  _drawnListEnd: 'the last draw, which can come before the first attach',
  _dropQueued: 'its own microtask resets it, and none runs inside a trace',

  // Read only while a command waits for a fling. That takes a scroll event
  // from the new element, which has replaced it by then.
  _lastElementOffset: 'never read before it is replaced',
}

// Each instance makes its own functions, so any two count as equal. What one
// closes over (the result a memo keeps) cannot be seen here, and neither can
// what is in a WeakMap or WeakSet.
expect.addEqualityTesters([
  (a, b) =>
    typeof a === 'function' && typeof b === 'function' ? true : undefined,
])

function expectDetached(
  v: Virtualizer<any, any>,
  config: Config,
  where: string,
) {
  const fresh = new Virtualizer<any, any>(v.options)
  config.setup?.(fresh)
  const reset = (of: Virtualizer<any, any>) =>
    Object.fromEntries(
      Object.entries(of).filter(([field]) => !(field in SURVIVES)),
    )
  expect(reset(v), `detached in ${where}`).toEqual(reset(fresh))
}

type Row = {
  index: number
  isConnected: boolean
  getAttribute: (name: string) => string | null
}

function simulate(
  config: Config,
  platform: Platform,
  steps: Array<Step>,
  name: string,
): Array<string> {
  const ios = platform === 'ios' || platform === 'ios27'
  const ios27 = platform === 'ios27'
  const safari = platform === 'safari'
  const options = config.options ?? {}
  const rafs = new Map<number, FrameRequestCallback>()
  let rafId = 0
  const timers = new Map<number, { fn: () => void; due: number }>()
  let timerId = 0
  let clock = 0
  // The ResizeObserver callback the virtualizer registers.
  // A browser reports every newly observed element once, in the next frame,
  // after its animation frame callbacks.
  const observed = new Set<Row>()
  const ro: { deliver: ((rows: Array<Row>) => void) | null } = {
    deliver: null,
  }
  const win = {
    requestAnimationFrame: (cb: FrameRequestCallback) => {
      rafs.set(++rafId, cb)
      return rafId
    },
    // The other platforms still run a cancelled frame: about 70 of their
    // traces depend on it.
    cancelAnimationFrame: (id: number) => {
      if (safari) rafs.delete(id)
    },
    setTimeout: (fn: () => void, ms = 0) => {
      timers.set(++timerId, { fn, due: clock + ms })
      return timerId
    },
    clearTimeout: (id: number) => timers.delete(id),
    performance: { now: () => clock },
    ResizeObserver: class {
      constructor(cb: (entries: Array<{ target: Row }>) => void) {
        ro.deliver = (rows) => cb(rows.map((target) => ({ target })))
      }
      observe(target: Row) {
        observed.add(target)
      }
      unobserve(target: Row) {
        observed.delete(target)
      }
      disconnect() {
        observed.clear()
      }
    },
  }
  let listeners: Array<{
    type: string
    fn: () => void
    capture: boolean
    name: string
  }> = []
  const listening = () =>
    listeners
      .map((l) => l.name)
      .sort()
      .join()
  // Both axes mirror each other, so `horizontal` runs the same scenario.
  const el = {
    pos: 0,
    size: 0,
    get scrollTop() {
      return this.pos
    },
    set scrollTop(v: number) {
      this.pos = v
    },
    get scrollLeft() {
      return this.pos
    },
    set scrollLeft(v: number) {
      this.pos = v
    },
    get scrollHeight() {
      return this.size
    },
    get scrollWidth() {
      return this.size
    },
    clientHeight: VIEWPORT,
    clientWidth: VIEWPORT,
    offsetHeight: VIEWPORT,
    offsetWidth: VIEWPORT,
    ownerDocument: { defaultView: win },
    addEventListener: (
      type: string,
      fn: () => void,
      { capture = false, passive = false } = {},
    ) => {
      const name = `${type}${capture ? ' capture' : ''}${passive ? '' : ' blocking'}`
      listeners.push({ type, fn, capture, name })
    },
    // As in a browser, `capture` has to match.
    removeEventListener: (
      type: string,
      fn: () => void,
      { capture = false } = {},
    ) => {
      listeners = listeners.filter(
        (l) => l.type !== type || l.fn !== fn || l.capture !== capture,
      )
    },
  }
  const max = () => Math.max(0, el.size - VIEWPORT)
  // The browser keeps whole pixels, so a read-back can differ from a
  // fractional write.
  const clamp = (x: number) => Math.round(Math.max(0, Math.min(x, max())))
  // A drag past an edge rubber-bands by a share of the excess; each
  // following frame springs half way back, and a rest report lands on the
  // edge. WebKit discards a write made while the element is overscrolled and
  // the bounce stalls: no scroll event comes until the user scrolls again
  // (#1287).
  const overscrolled = () => el.pos < 0 || el.pos > max()
  let stalled = false
  const rubberBand = (to: number) =>
    to < 0
      ? -Math.min(Math.round(-to / 3), 100)
      : to > max()
        ? max() + Math.min(Math.round((to - max()) / 3), 100)
        : to
  const spring = () => {
    if (el.pos < 0) el.pos = Math.ceil(el.pos / 2)
    else if (el.pos > max()) el.pos = max() + Math.floor((el.pos - max()) / 2)
  }
  let ids = Array.from({ length: config.rows ?? 100 }, (_, i) => i)
  let nextId = 100
  const content = new Map<number, number>()
  const sizeOf = (index: number) => {
    const key = ids[index]!
    return content.get(key) ?? naturalSize(key)
  }
  const rows = new Map<number, Row>()
  let scrollCallback: ((offset: number, isScrolling: boolean) => void) | null =
    null
  let touching = false
  // The finger has moved the content since it touched down.
  let dragged = false
  // iOS 27: a fling after a drag runs on its own path until it rests or a
  // finger stops it. A write shows until the next fling frame, which puts the
  // element back on the path; a smooth write never shows at all.
  let momentum = false
  let pathPos = 0
  // A native smooth scroll in flight, and a frame of it computed before an
  // instant write replaced it, which WebKit can still apply and report.
  let smoothTarget: number | null = null
  let lateFrame: number | null = null
  // When an instant write last moved the element.
  let writtenAt = -Infinity
  let writes: Array<string> = []
  // `!` after a write: the last `onChange` before it asked for a synchronous
  // render. `?`: it did not (#1227).
  let notified = ''
  let rendered: Array<number> = []
  // Size the container to the total. One that shrinks under the position
  // clamps it; the scroll event for that comes with the next event step. A
  // bounce past the top is left alone: the content cannot clamp it.
  const commitSizer = () => {
    el.size = v.getTotalSize() + (v.options.scrollMargin ?? 0)
    el.pos = Math.min(el.pos, max())
  }

  const v = new Virtualizer({
    count: ids.length,
    estimateSize: () => 50,
    getItemKey: (i) => ids[i]!,
    getScrollElement: () => el as any,
    measureElement: (node) => sizeOf((node as unknown as Row).index),
    scrollToFn: (offset, { adjustments = 0, behavior }) => {
      const to = offset + adjustments
      writes.push(`${behavior === 'smooth' ? 's' : 'w'}${to}${notified}`)
      notified = ''
      // iOS ignores a programmatic write while a finger drags; under a
      // finger resting on the content the write lands.
      if (ios && touching && dragged) return
      if (overscrolled()) {
        stalled = true
        return
      }
      // A write that lands is reported like any other move.
      stalled = false
      if (behavior === 'smooth') {
        if (momentum) return
        smoothTarget = clamp(to)
        lateFrame = null
      } else {
        if (smoothTarget !== null) {
          lateFrame = Math.round((el.pos + smoothTarget) / 2)
        }
        smoothTarget = null
        if (el.pos !== clamp(to)) writtenAt = clock
        el.pos = clamp(to)
      }
    },
    observeElementRect: (_inst, cb) => {
      cb({ width: VIEWPORT, height: VIEWPORT })
      return () => {}
    },
    observeElementOffset: (_inst, cb) => {
      scrollCallback = cb
      cb(el.pos, false)
      return () => {}
    },
    onChange: (_inst, sync) => {
      if (safari) notified = sync ? '!' : '?'
      if (config.commitPerRow) commitSizer()
    },
    ...options,
  })
  config.setup?.(v)
  let unmount = v._didMount()
  const detach = () => {
    unmount()
    expectDetached(v, config, name)
  }

  // What a framework adapter does on render: read the items, mount and
  // measure their rows, run the update hook, and size the container.
  const render = () => {
    const items = v.getVirtualItems()
    rendered = items.map((item) => item.index)
    const mounted = new Set<number>()
    for (const item of items) {
      const key = ids[item.index]!
      mounted.add(key)
      let row = rows.get(key)
      if (!row) {
        const node: Row = {
          index: item.index,
          isConnected: true,
          getAttribute: (name) =>
            name === 'data-index' ? String(node.index) : null,
        }
        row = node
        rows.set(key, row)
      }
      row.index = item.index
      row.isConnected = true
      v.measureElement(row as any)
    }
    let unmounted = false
    for (const [key, row] of rows) {
      if (!mounted.has(key)) {
        row.isConnected = false
        rows.delete(key)
        unmounted = true
      }
    }
    if (unmounted) v.measureElement(null)
    // react-virtual sizes the container before its update hook runs.
    if (config.commitPerRow) commitSizer()
    v._willUpdate()
    commitSizer()
    // The first row's exposed start as well as its index: a correction held
    // while a write is impossible shifts what the rows render at, not which
    // rows render, and this is where that shows.
    return `r${rendered[0] ?? '-'}@${items[0]?.start ?? '-'}-${rendered[rendered.length - 1] ?? '-'}/${el.size}`
  }
  // A stalled bounce reports nothing.
  const scroll = (isScrolling: boolean) => {
    if (!stalled) scrollCallback!(el.pos, isScrolling)
  }
  const frame = () => {
    const due = [...rafs]
    due.forEach(([id, cb]) => {
      // A callback can cancel a later one of the same frame.
      if (rafs.delete(id)) cb(clock)
    })
    if (observed.size > 0) {
      const rows = [...observed]
      observed.clear()
      ro.deliver?.(rows)
    }
  }
  // Move the clock forward, firing each timeout at its due time in order.
  const advance = (ms: number) => {
    const until = clock + ms
    for (;;) {
      let next: [number, { fn: () => void; due: number }] | undefined
      for (const entry of timers) {
        if (entry[1].due <= until && (!next || entry[1].due < next[1].due)) {
          next = entry
        }
      }
      if (!next) break
      timers.delete(next[0])
      clock = Math.max(clock, next[1].due)
      next[1].fn()
    }
    clock = until
  }
  const fire = (type: string) =>
    listeners.filter((l) => l.type === type).forEach((l) => l.fn())

  const trace: Array<string> = []
  const record = (label: string, extra = '') => {
    trace.push(
      `${label} ${writes.join(',')} @${el.pos}${extra ? ' ' + extra : ''}`,
    )
    writes = []
    notified = ''
  }

  // An adapter renders before mount (nothing to show yet) and again after.
  render()
  record('init', render())

  for (const step of steps) {
    let extra = ''
    switch (step.t) {
      case 'index':
        v.scrollToIndex(step.i % v.options.count, {
          align: step.align,
          behavior: step.behavior,
        })
        break
      case 'offset':
        v.scrollToOffset(step.to, { behavior: step.behavior })
        break
      case 'by':
        v.scrollBy(step.d, { behavior: step.behavior })
        break
      case 'end':
        v.scrollToEnd({ behavior: step.behavior })
        break
      case 'cancel':
        v.cancelScroll()
        break
      case 'resize': {
        const changed: Array<Row> = []
        step.picks.forEach((pick, k) => {
          const index = rendered[Math.floor(pick * rendered.length)]
          if (index === undefined) return
          content.set(ids[index]!, step.sizes[k]!)
          const row = rows.get(ids[index]!)
          if (row && !changed.includes(row)) changed.push(row)
        })
        if (config.commitPerRow) changed.forEach((row) => ro.deliver?.([row]))
        else if (changed.length > 0) ro.deliver?.(changed)
        extra = changed.map((row) => `#${row.index}`).join('')
        break
      }
      case 'prepend':
        ids = [...Array.from({ length: step.n }, () => -++nextId), ...ids]
        v.setOptions({ ...v.options, count: ids.length })
        if (step.wheel) fire('wheel')
        extra = render()
        break
      case 'append':
        ids = [...ids, ...Array.from({ length: step.n }, () => ++nextId)]
        v.setOptions({ ...v.options, count: ids.length })
        extra = render()
        break
      case 'render':
        extra = render()
        break
      case 'event':
        // A fling frame reports the path, not a write made since.
        if (momentum) el.pos = pathPos
        spring()
        if (momentum) pathPos = el.pos
        scroll(true)
        break
      case 'idle':
        if (momentum) el.pos = pathPos
        momentum = false
        el.pos = clamp(el.pos)
        scroll(false)
        break
      case 'anim':
        if (stalled || momentum) break
        if (lateFrame !== null) {
          el.pos = clamp(lateFrame)
          lateFrame = null
          scroll(true)
        } else if (smoothTarget !== null) {
          const remaining = smoothTarget - el.pos
          el.pos =
            Math.abs(remaining) <= 40
              ? smoothTarget
              : Math.round(el.pos + remaining / 2)
          if (el.pos === smoothTarget) smoothTarget = null
          scroll(true)
        }
        break
      case 'drag': {
        // A user scroll stops a native smooth animation.
        smoothTarget = null
        lateFrame = null
        if (touching) dragged = true
        // The user scrolls: a stalled bounce reports again.
        stalled = false
        // After a touch on iOS 27 this is a fling frame, on its own path.
        el.pos = rubberBand((momentum ? pathPos : el.pos) + step.d)
        if (momentum) pathPos = el.pos
        scroll(true)
        break
      }
      case 'wheel':
      case 'wheelTop': {
        // It fires before it scrolls, and also with nothing to scroll.
        fire('wheel')
        const from = el.pos
        const to =
          step.t === 'wheel' ? from + step.d : v.options.scrollMargin + step.at
        const discarded = clock - writtenAt <= FRAME
        if (!discarded && to !== from) {
          lateFrame = null
          stalled = false
          el.pos = step.trackpad ? rubberBand(to) : clamp(to)
        }
        // The event after a write reports that write.
        if (discarded || el.pos !== from) scroll(true)
        // A wheel sends an event per frame.
        frame()
        break
      }
      case 'reattach':
        detach()
        extra = `[${listening()}]`
        unmount = v._didMount()
        extra += ` ${render()} [${listening()}]`
        break
      case 'touchstart':
        touching = true
        dragged = false
        momentum = false
        smoothTarget = null
        lateFrame = null
        fire('touchstart')
        break
      case 'touchend':
        touching = false
        if (ios27 && dragged) {
          momentum = true
          pathPos = el.pos
        }
        fire('touchend')
        break
      case 'touchcancel':
        touching = false
        fire('touchcancel')
        break
      case 'frame':
        frame()
        break
      case 'wait':
        advance(step.ms)
        break
      case 'valve':
        advance(6000)
        frame()
        break
    }
    advance(FRAME)
    record(step.t, extra)
  }

  // Settle: the finger lifts, any animation finishes, reconcile runs while
  // the element reports motion, then rest, timers, and reconcile at rest.
  if (touching) {
    touching = false
    fire('touchend')
  }
  // A fling in progress ends where its path is.
  if (momentum) {
    el.pos = pathPos
    momentum = false
  }
  lateFrame = null
  if (smoothTarget !== null) {
    el.pos = smoothTarget
    smoothTarget = null
    scroll(true)
  }
  // On Safari a fixed number of passes, so that a pending frame that does
  // nothing cannot change the trace.
  for (let i = 0; i < 20 && (safari || rafs.size > 0); i++) {
    frame()
    render()
    spring()
    scroll(true)
  }
  el.pos = clamp(el.pos)
  scroll(false)
  advance(1000)
  for (let i = 0; i < 20 && (safari || rafs.size > 0); i++) {
    frame()
    render()
    scroll(false)
  }
  record('settled', render())
  detach()
  return trace
}

const key = (config: Config, platform: Platform, seed: number) =>
  `${config.name}/${platform}/${seed}`

const only = process.env.SCROLL_TRACE

describe.skipIf(!!only)('scroll behaviour snapshot', () => {
  for (const config of configs) {
    for (const platform of config.platforms ?? PLATFORMS) {
      test(`${config.name} ${platform}`, () => {
        const hashes: Array<string> = []
        for (let seed = 0; seed < SEEDS; seed++) {
          hashes.push(hash(runTrace(config, platform, seed).join('\n')))
        }
        // Ten per row so a diff points at the seeds that moved.
        const rows: Array<string> = []
        for (let k = 0; k < hashes.length; k += 10) {
          rows.push(`${k}: ${hashes.slice(k, k + 10).join(' ')}`)
        }
        expect(rows).toMatchSnapshot()
      })
    }
  }
})

describe.runIf(!!only)('scroll trace', () => {
  test(`${only}`, () => {
    const [name, platform, seed] = only!.split('/')
    const config = configs.find((c) => c.name === name)
    if (!config) throw new Error(`unknown config ${name}`)
    if (!PLATFORMS.includes(platform as Platform)) {
      throw new Error(`unknown platform ${platform}`)
    }
    const trace = runTrace(config, platform as Platform, Number(seed))
    // Vitest captures console output; write straight to stderr.
    process.stderr.write(
      `${key(config, platform as Platform, Number(seed))}\n${trace.join('\n')}\n`,
    )
  })
})
