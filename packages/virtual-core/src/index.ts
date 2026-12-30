import {
  createLazyMeasurementsView,
  getMeasurementKey,
} from './lazy-measurements'
import { approxEqual, debounce, memo, notUndefined } from './utils'
import {
  classifyScrollEvent,
  externalRetiresCommand,
  flingCaught,
  flingSpedUp,
} from './scroll-classifier'
import {
  IosGesture,
  isIOSWebKit,
  isWebKit,
  momentumOverridesWrites,
} from './ios-gesture'
import type { ScrollPhase, ScrollSample } from './scroll-classifier'

export { _resetIOSDetectionForTests } from './ios-gesture'
export { approxEqual, debounce, memo, notUndefined } from './utils'
export type { NoInfer, PartialKeys } from './utils'

//

type ScrollDirection = 'forward' | 'backward'

type ScrollAlignment = 'start' | 'center' | 'end' | 'auto'

type ScrollBehavior = 'auto' | 'smooth' | 'instant'

type ScrollAnchor = 'start' | 'end'

type FollowOnAppend = boolean | ScrollBehavior

export interface ScrollToOptions {
  align?: ScrollAlignment
  behavior?: ScrollBehavior
  /**
   * Called once when this scroll command is over. `reached` is `true` when
   * the virtualizer arrived at the target: at that moment `scrollOffset` is
   * within a pixel of it, and `getVirtualItems()` returns the items for it.
   * It is `false` when the command ended any other way: the user
   * scrolled, another command replaced it, `cancelScroll()`, the scroll
   * element went away (which includes an unmount), or the target was not
   * reached in time. Runs in a microtask, never inside the call that started
   * the command, so a command started in the same task as the one that ended
   * can have moved the list again by then.
   */
  onSettled?: (reached: boolean) => void
}

type ScrollToOffsetOptions = ScrollToOptions

type ScrollToIndexOptions = ScrollToOptions

type ScrollToEndOptions = Pick<ScrollToOptions, 'behavior' | 'onSettled'>

export interface Range {
  startIndex: number
  endIndex: number
  overscan: number
  count: number
  /**
   * Lane count of the virtualizer. When greater than 1, `overscan` counts
   * rows of `lanes` items rather than single items.
   */
  lanes?: number
}

export type Key = number | string | bigint

export interface VirtualItem<TKey extends Key = Key> {
  key: TKey
  index: number
  start: number
  end: number
  size: number
  lane: number
}

export interface Rect {
  width: number
  height: number
}

//

const getRect = (element: HTMLElement): Rect => {
  const { clientWidth, clientHeight } = element
  return { width: clientWidth, height: clientHeight }
}

// Animation frames for `useAnimationFrameWithResizeObserver`, requested from
// the scroll element's own window rather than the global one.
const createFrameQueue = (targetWindow: Window) => {
  const ids = new Set<number>()
  return {
    schedule: (fn: () => void) => {
      const id = targetWindow.requestAnimationFrame(() => {
        ids.delete(id)
        fn()
      })
      ids.add(id)
    },
    cancel: () => {
      ids.forEach((id) => targetWindow.cancelAnimationFrame(id))
      ids.clear()
    },
  }
}

export const defaultKeyExtractor = (index: number) => index

export const defaultRangeExtractor = (range: Range) => {
  // With lanes, the visible range is already aligned to whole rows; overscan
  // by whole rows too, so every lane gets the same number of items rendered
  // (and measured). Overscanning single items leaves partial rows, letting one
  // lane collect more measured sizes than the others and drift (#1036).
  const overscan = range.overscan * Math.max(range.lanes ?? 1, 1)
  const start = Math.max(range.startIndex - overscan, 0)
  const end = Math.min(range.endIndex + overscan, range.count - 1)
  const len = end - start + 1

  const arr = new Array<number>(len)
  for (let i = 0; i < len; i++) {
    arr[i] = start + i
  }
  return arr
}

export const observeElementRect = <T extends Element>(
  instance: Virtualizer<T, any, any>,
  cb: (rect: Rect) => void,
) => {
  const element = instance.scrollElement
  if (!element) {
    return
  }
  const targetWindow = instance.targetWindow
  if (!targetWindow) {
    return
  }

  const handler = (rect: Rect) => {
    const { width, height } = rect
    cb({ width: Math.round(width), height: Math.round(height) })
  }

  handler(getRect(element as unknown as HTMLElement))

  if (!targetWindow.ResizeObserver) {
    return () => {}
  }

  const frames = createFrameQueue(targetWindow)
  const observer = new targetWindow.ResizeObserver(() => {
    const run = () => {
      handler(getRect(element as unknown as HTMLElement))
    }

    instance.options.useAnimationFrameWithResizeObserver
      ? frames.schedule(run)
      : run()
  })

  observer.observe(element, { box: 'content-box' })

  return () => {
    observer.unobserve(element)
    frames.cancel()
  }
}

const addEventListenerOptions = {
  passive: true,
}

export const observeWindowRect = (
  instance: Virtualizer<Window, any, any>,
  cb: (rect: Rect) => void,
) => {
  const element = instance.scrollElement
  if (!element) {
    return
  }

  const handler = () => {
    cb({ width: element.innerWidth, height: element.innerHeight })
  }
  handler()

  element.addEventListener('resize', handler, addEventListenerOptions)

  return () => {
    element.removeEventListener('resize', handler)
  }
}

type ObserveOffsetCallBack = (offset: number, isScrolling: boolean) => void

// Shared core: both element and window variants attach scroll/scrollend
// listeners with the same lifecycle; they only differ in how to read the
// current offset from the scroll target.
const observeOffset = <T extends Element | Window>(
  instance: Virtualizer<T, any, any>,
  cb: ObserveOffsetCallBack,
  readOffset: (target: T) => number,
) => {
  const element = instance.scrollElement
  if (!element) {
    return
  }
  const targetWindow = instance.targetWindow
  if (!targetWindow) {
    return
  }

  const registerScrollendEvent =
    instance.options.useScrollendEvent && 'onscrollend' in element

  let offset = 0
  const fallback = registerScrollendEvent
    ? null
    : debounce(
        targetWindow,
        () => cb(readOffset(element), false),
        instance.options.isScrollingResetDelay,
      )

  const createHandler = (isScrolling: boolean) => () => {
    offset = readOffset(element)
    fallback?.()
    cb(offset, isScrolling)
  }
  const handler = createHandler(true)
  const endHandler = createHandler(false)

  element.addEventListener('scroll', handler, addEventListenerOptions)
  if (registerScrollendEvent) {
    element.addEventListener('scrollend', endHandler, addEventListenerOptions)
  }
  return () => {
    element.removeEventListener('scroll', handler)
    if (registerScrollendEvent) {
      element.removeEventListener('scrollend', endHandler)
    }
    // Removing the listener doesn't retract a reset already queued by the
    // last scroll, and that call would land on a virtualizer that has been
    // torn down — in React, a dispatch into an unmounted tree.
    fallback?.cancel()
  }
}

export const observeElementOffset = <T extends Element>(
  instance: Virtualizer<T, any, any>,
  cb: ObserveOffsetCallBack,
) =>
  observeOffset(instance, cb, (el) => {
    const { horizontal, isRtl } = instance.options
    return horizontal ? el.scrollLeft * ((isRtl && -1) || 1) : el.scrollTop
  })

export const observeWindowOffset = (
  instance: Virtualizer<Window, any, any>,
  cb: ObserveOffsetCallBack,
) =>
  observeOffset(instance, cb, (win) => {
    const { horizontal, isRtl } = instance.options
    return horizontal ? win.scrollX * ((isRtl && -1) || 1) : win.scrollY
  })

export const measureElement = <TItemElement extends Element>(
  element: TItemElement,
  entry: ResizeObserverEntry | undefined,
  instance: Virtualizer<any, TItemElement, any>,
) => {
  // When useCachedMeasurements is enabled, return the cached size
  // (or estimateSize as fallback) instead of measuring the DOM.
  if (instance.options.useCachedMeasurements) {
    const index = instance.indexFromElement(element)
    const key = instance.options.getItemKey(index)
    return (
      instance.itemSizeCache.get(key) ?? instance.options.estimateSize(index)
    )
  }

  if (entry?.borderBoxSize) {
    const box = entry.borderBoxSize[0]
    if (box) {
      const size = Math.round(
        box[instance.options.horizontal ? 'inlineSize' : 'blockSize'],
      )
      return size
    }
  }

  // When called without a ResizeObserverEntry (sync measurement path),
  // return the previously measured size if available. This avoids a
  // synchronous layout read (offsetWidth/offsetHeight) on re-renders.
  // The ResizeObserver is already observing the element and will deliver
  // the accurate size asynchronously if it changed.
  // Users who need synchronous DOM reads can provide a custom measureElement.
  if (!entry) {
    const index = instance.indexFromElement(element)
    const key = instance.options.getItemKey(index)
    const cachedSize = instance.itemSizeCache.get(key)
    if (cachedSize !== undefined) {
      return cachedSize
    }
  }

  const offsetSize = (element as unknown as Partial<HTMLElement>)[
    instance.options.horizontal ? 'offsetWidth' : 'offsetHeight'
  ]
  if (typeof offsetSize === 'number') {
    return offsetSize
  }

  return Math.round(
    element.getBoundingClientRect()[
      instance.options.horizontal ? 'width' : 'height'
    ],
  )
}

const scrollWithAdjustments = <
  TScrollElement extends Element | Window,
  TItemElement extends Element,
>(
  offset: number,
  {
    adjustments = 0,
    behavior,
  }: { adjustments?: number; behavior?: ScrollBehavior },
  instance: Virtualizer<TScrollElement, TItemElement>,
) => {
  const { scrollElement, options } = instance
  const adjustedOffset = offset + adjustments
  const isRtl = options.horizontal && options.isRtl

  scrollElement?.scrollTo?.({
    [options.horizontal ? 'left' : 'top']: isRtl
      ? -adjustedOffset
      : adjustedOffset,
    behavior,
  })
}

export const windowScroll: <T extends Window>(
  offset: number,
  options: { adjustments?: number; behavior?: ScrollBehavior },
  instance: Virtualizer<T, any, any>,
) => void = scrollWithAdjustments

export const elementScroll: <T extends Element>(
  offset: number,
  options: { adjustments?: number; behavior?: ScrollBehavior },
  instance: Virtualizer<T, any, any>,
) => void = scrollWithAdjustments

type LaneAssignmentMode = 'estimate' | 'measured'

export interface VirtualizerOptions<
  TScrollElement extends Element | Window,
  TItemElement extends Element,
  TKey extends Key = Key,
> {
  // Required from the user
  count: number
  getScrollElement: () => TScrollElement | null
  estimateSize: (index: number) => number

  // Required from the framework adapter (but can be overridden)
  scrollToFn: (
    offset: number,
    options: { adjustments?: number; behavior?: ScrollBehavior },
    instance: Virtualizer<TScrollElement, TItemElement, TKey>,
  ) => void
  observeElementRect: (
    instance: Virtualizer<TScrollElement, TItemElement, TKey>,
    cb: (rect: Rect) => void,
  ) => void | (() => void)
  observeElementOffset: (
    instance: Virtualizer<TScrollElement, TItemElement, TKey>,
    cb: ObserveOffsetCallBack,
  ) => void | (() => void)
  // Optional
  debug?: boolean
  initialRect?: Rect
  onChange?: (
    instance: Virtualizer<TScrollElement, TItemElement, TKey>,
    sync: boolean,
  ) => void
  measureElement?: (
    element: TItemElement,
    entry: ResizeObserverEntry | undefined,
    instance: Virtualizer<TScrollElement, TItemElement, TKey>,
  ) => number
  overscan?: number
  horizontal?: boolean
  paddingStart?: number
  paddingEnd?: number
  scrollPaddingStart?: number
  scrollPaddingEnd?: number
  initialOffset?:
    | number
    | ((instance: Virtualizer<TScrollElement, TItemElement, TKey>) => number)
  // Not inferred from getItemKey or initialMeasurementsCache: TKey narrows
  // only when passed explicitly, so existing code keeps the default `Key` type.
  getItemKey?: (index: number) => [TKey][TKey extends any ? 0 : never]
  rangeExtractor?: (range: Range) => Array<number>
  scrollMargin?: number
  gap?: number
  indexAttribute?: string
  initialMeasurementsCache?: Array<
    VirtualItem<[TKey][TKey extends any ? 0 : never]>
  >
  lanes?: number
  anchorTo?: ScrollAnchor
  followOnAppend?: FollowOnAppend
  scrollEndThreshold?: number
  isScrollingResetDelay?: number
  useScrollendEvent?: boolean
  enabled?: boolean
  isRtl?: boolean
  useAnimationFrameWithResizeObserver?: boolean
  laneAssignmentMode?: LaneAssignmentMode
  useCachedMeasurements?: boolean
}

type ScrollState = {
  // what we want
  index: number | null
  // The alignment as asked for.
  align: ScrollAlignment
  // For `auto`: the edge of the viewport the item was past when the command
  // was written, so the edge it is brought to. Unset while the item is in
  // view. The alignment is worked out from it and the item's size each frame.
  autoEdge?: 'start' | 'end'
  // scrollToEnd. With a last item (`index`), track the DOM max scroll offset
  // instead of the item's offset.
  toEnd?: boolean

  // lifecycle
  startedAt: number
  // how the command was asked to scroll; a queued command writes with it
  behavior: ScrollBehavior

  // target tracking
  lastTargetOffset: number
  // The target was clamped by a sizer shorter than the layout.
  targetClamped?: boolean

  // settling
  stableFrames: number
  phase: ScrollPhase

  // `ScrollToOptions.onSettled`, and what to call it with: `reached` is set where
  // a command is retired at its target, and is false for every other end.
  onSettled?: (reached: boolean) => void
  reached?: boolean

  // A `queued` command's view of the fling it waits for: the scroll events
  // since it was queued, at most the last 200ms (`flingSpedUp`,
  // `flingCaught`). Read only while `queued`.
  samples?: Array<ScrollSample>
}

const initialScrollPhase = (
  behavior: ScrollBehavior,
  atTarget: boolean,
): ScrollPhase =>
  behavior === 'smooth' ? (atTarget ? 'smoothLanded' : 'smooth') : 'instant'

// A smooth scroll owns the position: size compensation and the prepend
// anchor sync hold off until it switches to instant writes. Far measurements
// hold off only while it travels (`shouldMeasureDuringScroll`).
const isSmoothScroll = (state: ScrollState | null): state is ScrollState =>
  state?.phase === 'smooth' || state?.phase === 'smoothLanded'

type MemoizedFunction<TDeps extends Array<any>, TResult> = {
  (): TResult
  // A method, as `memo` has it: a property would compare `TKey` more strictly.
  // eslint-disable-next-line @typescript-eslint/method-signature-style
  updateDeps(newDeps: TDeps): void
}

// `memo` for the calls every scroll event makes. `update` compares the current
// deps with `deps`, stores them there and returns whether any changed, so a
// call allocates nothing. The deps are stored before `fn` runs, as in `memo`.
// `updateDeps` takes them in the order `deps` declares them.
function memoInPlace<TDeps extends object, TResult>(
  deps: TDeps,
  update: (last: TDeps) => boolean,
  fn: (deps: TDeps) => TResult,
  opts: { key: false | string; debug: () => boolean },
) {
  let result: TResult
  // Read once: outside a bundler each `process.env` read is a slow call.
  const debug = process.env.NODE_ENV !== 'production' && opts.debug
  const memoizedFunction = (): TResult => {
    if (debug && debug()) {
      // A one-off `memo` logs the timings. No deps match its initial ones, so
      // it runs only when a dep changed.
      memo<Array<TDeps>, TResult>(
        () => (update(deps) ? [deps] : []),
        () => (result = fn(deps)),
        opts,
      )()
    } else if (update(deps)) {
      result = fn(deps)
    }
    return result
  }
  memoizedFunction.updateDeps = (newDeps: Array<any>) => {
    Object.keys(deps).forEach((key, index) => {
      deps[key as keyof TDeps] = newDeps[index]
    })
  }
  return memoizedFunction
}

// What `setOptions` decided about the scroll position for `_willUpdate` to
// carry out once the consumer has rendered: keep the reading anchor in place
// after a prepend (`scrollOffset` already moved by `delta`, the element has
// not), or follow an append to the end. A prepend that qualifies for both
// only follows.
type PendingScrollAnchor =
  | { kind: 'anchor'; delta: number }
  | { kind: 'follow'; behavior: ScrollBehavior }

function isAppendWithTrim(
  prevCount: number,
  nextCount: number,
  getPreviousKey: (index: number) => Key,
  getNextKey: (index: number) => Key,
): boolean {
  if (nextCount === 0) return false

  const firstKey = getNextKey(0)
  const removedKeys = new Set<Key>()
  let removedCount = 0
  while (removedCount < prevCount) {
    const key = getPreviousKey(removedCount)
    if (key === firstKey) break
    removedKeys.add(key)
    removedCount++
  }

  const retainedCount = prevCount - removedCount
  if (retainedCount === 0 || retainedCount >= nextCount) return false

  for (let i = 0; i < retainedCount; i++) {
    if (getNextKey(i) !== getPreviousKey(removedCount + i)) return false
  }
  for (let i = retainedCount; i < nextCount; i++) {
    if (removedKeys.has(getNextKey(i))) return false
  }
  return true
}

export class Virtualizer<
  TScrollElement extends Element | Window,
  TItemElement extends Element,
  TKey extends Key = Key,
> {
  private unsubs: Array<void | (() => void)> = []
  options!: Required<VirtualizerOptions<TScrollElement, TItemElement, TKey>>
  private _ownInitialOffset = false
  // The element `cleanup` let go of, to tell a reattach to it from a new one.
  private _detachedFrom: TScrollElement | null = null
  // Where the element was the last time the virtualizer saw it: read right
  // after each write and at each scroll event. A reattach compares the
  // element with it.
  private _lastSeenOffset: number | null = null
  scrollElement: TScrollElement | null = null
  targetWindow: (Window & typeof globalThis) | null = null
  isScrolling = false
  private _scrollState: ScrollState | null = null
  // The in-flight command. Assigning here is the one way a command ends,
  // whichever code path ends it, so its `onSettled` is called from the setter. A
  // microtask keeps it out of the operation that ended the command, which
  // may still be updating the position or about to notify.
  private get scrollState(): ScrollState | null {
    return this._scrollState
  }
  private set scrollState(next: ScrollState | null) {
    const prev = this._scrollState
    this._scrollState = next
    if (prev?.phase === 'smooth' && next?.phase !== 'smooth') {
      this.remeasureMountedRows()
    }
    if (prev !== null && prev !== next && prev.onSettled) {
      const { onSettled, reached = false } = prev
      queueMicrotask(() => onSettled(reached))
    }
  }
  measurementsCache: Array<VirtualItem<TKey>> = []
  // Keys belong to the layout build, even when VirtualItems are read later.
  // The flat [start, size, ...] buffer is reused across builds.
  private _singleLaneMeasurements: {
    flat: Float64Array
    items: Array<TKey | VirtualItem<TKey>>
    // Indices of `items` holding a VirtualItem instead of a key.
    built: Array<number>
  } | null = null
  itemSizeCache = new Map<TKey, number>()
  private elementKeys = new WeakMap<TItemElement, TKey>()
  private itemSizeCacheVersion = 0
  private builtMeasurementOptions: object | null = null
  private builtItemSizeCacheVersion = -1
  private pendingResizes: Array<{
    index: number
    delta: number
    lane: number
  }> = []
  private laneAssignments = new Map<TKey | number, number>() // see laneKey
  // Index of each lane's last item in the lanes > 1 build, so a lane with no
  // more items doesn't send the range or total size through the whole list.
  private laneLastIndex: Array<number | undefined> = []
  // Earliest index dirtied since last getMeasurements() rebuild, or null.
  private pendingMin: number | null = null
  private prevLanes: number | undefined = undefined
  private lanesChangedFlag = false
  private lanesSettling = false
  // Whether `initialMeasurementsCache` has seeded `itemSizeCache`. It is
  // read once: a list that empties and refills keeps the sizes measured
  // since, rather than going back to the snapshot's. `enabled: false`
  // resets it along with the sizes.
  private initialMeasurementsCacheApplied = false
  private pendingScrollAnchor: PendingScrollAnchor | null = null
  scrollRect: Rect | null = null
  /**
   * The scroll position in the list's layout, consistent with
   * `getOffsetForIndex`, `scrollToOffset` and `initialOffset`. While a
   * correction is held (`_holdOffset`), `getVirtualItems()` and
   * `getTotalSize()` describe what is rendered, shifted by the held amount;
   * this stays the layout position.
   */
  scrollOffset: number | null = null
  scrollDirection: ScrollDirection | null = null
  /**
   * @deprecated Always 0: a scroll correction is folded into `scrollOffset`
   * at once, so there is never an outstanding adjustment to add to it. Read
   * `scrollOffset` alone.
   */
  get scrollAdjustments() {
    return 0
  }
  // Scroll corrections (a prepend's anchor delta, size changes above the
  // viewport) that could not be written to the element because a write was
  // impossible at the time (see `_canWriteScroll`): the difference between
  // `scrollOffset`, which always carries the corrected layout position, and
  // where the element is. While it is non-zero the rows and the total size
  // are exposed shifted by `-_holdOffset`, so every adapter renders the
  // reader's row where it was, writes subtract it (`_scrollToOffset`) and
  // scroll events add it back (the handler in `_willUpdate`). Released by
  // `_flushHoldIfReady`: the rows re-render in layout coordinates and the
  // element moves by the same amount in one paint.
  private _holdOffset = 0
  // Set in WebKit from a wheel event until 150ms pass without one, whether
  // or not that event scrolled this element. Corrections are held meanwhile
  // (see `_canWriteScroll`).
  private _wheelTimer: number | null = null
  // The frame a hold at the top is written in (`_flushHoldAtTop`).
  private _edgeFlushFrame: number | null = null
  // Whether the element's last scroll event reported a position past either
  // edge (the rubber-band bounce). Judged at report time against the
  // element's own max, with a 1px tolerance for a fractional scrollTop: a
  // sizer that shrinks after the report (a trim) is not a bounce, and
  // `scrollOffset` is no judge either, since an eager bump past the max while
  // the sizer has not grown yet (#1258) is not one.
  //
  // Stored rather than read from the element when a write is decided. The
  // two differ once a write has landed but not been reported back, and in
  // that window the element reads in bounds while `scrollOffset` is still
  // the pre-write value. With the anchor sync now skipped in that window
  // (`_awaitingCommandReadBack`), the remaining difference is the trim: a
  // list that shrank under the position reads past the element's max until
  // the browser clamps it, which is where the anchor's write has to go
  // (`followOnAppend does not follow 'trim only'`; reading the element at
  // write time still moves 49 of 1080 snapshot seeds).
  private _reportedOverscroll = false
  // How far the scroll element extends past the end of the list: other
  // content that shares it (#1371). Read with the element's scroll range on
  // scroll reports and on attach, against the sizer the element has (the
  // last `getTotalSize()` an adapter drew), not a layout that measurements
  // moved since.
  private _trailing = 0
  private _drawnListEnd = Infinity
  // The touch gesture in progress (see `IosGesture`). Its tail closing on
  // its own makes a write possible again: the last momentum frame may have
  // come before the timer. The hold is released first, so a command that
  // waited for the tail is written over rows already back in layout
  // coordinates.
  private _iosGesture = new IosGesture({
    getWindow: () => this.targetWindow,
    now: () => this.now(),
    // The end of a fling can move less than a pixel per scroll event, so
    // events can stop for 150ms while the fling is still running (seen on
    // an iPhone, 27.0.1). A command waiting for it would then be written
    // into the fling and overridden. The element having moved since the
    // last event means it has not ended: wait again. Not while our own
    // write has yet to report: that moved it.
    tailStillMoving: () => {
      const state = this.scrollState
      if (state?.phase !== 'queued' || this.pendingWrite !== null) {
        return false
      }
      const now = this._readElementOffset()
      if (
        now === null ||
        this._lastElementOffset === null ||
        Math.abs(now - this._lastElementOffset) < 1
      ) {
        return false
      }
      this._lastElementOffset = now
      // It moved with no event: a sample, so the speed `flingCaught` reads
      // when it stops is not the one from before the silence.
      state.samples = [...(state.samples ?? []), { t: this.now(), offset: now }]
      return true
    },
    onTailClosed: () => {
      // A fling that stopped at speed was caught by a finger that is still
      // down, with no touch events: the user has taken over, as with a
      // drag, and iOS would undo the write anyway.
      const state = this.scrollState
      if (state?.phase === 'queued' && flingCaught(state.samples ?? [])) {
        this.scrollState = null
      }
      this._flushHoldIfReady(true)
      this._writeAwaitingCommand()
      // A clamped write the touch held back; a command written above has
      // cleared it.
      this._retryClampedAdjustment()
    },
  })
  // The last position the scroll handler was given, in the element's own
  // coordinates. The tail compares it with the element (`tailStillMoving`
  // above).
  private _lastElementOffset: number | null = null
  // Our last write to the element, from `_scrollToOffset` until the next
  // scroll event reports it (the only place it is cleared). Until then
  // `scrollOffset` may still hold the old position.
  //
  // - `target`: where the write puts the element (offset + the adjustment
  //   passed to `scrollToFn`).
  //   Safari (and Chrome/Firefox under certain DPRs) round writes to whole
  //   pixels: wrote 12345.5, read back 12346. A read-back within 1.5px of
  //   `target` is taken as our own and adopts the exact value, so reconcile
  //   does not see a moved target and write again; a user scroll has moved
  //   further by the time it reports.
  // - `smooth`: the write animates, so until it lands the element is
  //   somewhere between the old offset and `target`.
  // - `lowMaxes`: for a command's instant write, each scroll max below
  //   `target` the element had since the write. A command's target is
  //   clamped to the max at the write, but the sizer can shrink under it
  //   before the report (rows measured smaller, a count change) and grow
  //   back, so the read-back is the max the browser clamped to then rather
  //   than the element's current one. Read wherever the sizer can have
  //   been committed (`_noteClampMax`).
  private pendingWrite: {
    target: number
    smooth: boolean
    lowMaxes?: Array<number>
  } | null = null
  // Where the last scroll event reported our own write, until a report
  // anywhere else. The browser reports the write again when the element
  // comes to rest (`restEcho`).
  private _ownWriteAt: number | null = null
  // A compensation write from `applyScrollAdjustment` whose target exceeded
  // the element's scroll max at the moment of the write. The browser clamps
  // such a write because the consumer's sizer has not grown yet: an
  // end-anchored item growing at the bottom only extends `scrollHeight` to
  // its own end, so with `paddingEnd > 0` the clamp lands exactly
  // `paddingEnd` short of the target (#1258). `_willUpdate` re-issues the
  // write once the sizer has caught up; the clamped read-back keeps it
  // pending, any other scroll event (a real gesture) cancels it.
  private _clampedAdjustment: { target: number; maxAtWrite: number } | null =
    null
  shouldAdjustScrollPositionOnItemSizeChange:
    | undefined
    | ((
        item: VirtualItem<TKey>,
        delta: number,
        instance: Virtualizer<TScrollElement, TItemElement, TKey>,
      ) => boolean)
  elementsCache = new Map<TKey, TItemElement>()
  // Set while a ResizeObserver callback measures its entries; `resizeItem`
  // records the pending notify here instead of firing it per entry.
  private _resizeBatch: { sync: boolean; notify?: boolean } | null = null
  // Set while a microtask waits to run `dropDisconnected` again.
  private _dropQueued = false
  // Nodes mounted for a key that already has a cached size but no node, until
  // their first measured ResizeObserver entry. The cached size can be from before the
  // row left the range, and the mount-time measurement answers from it
  // (#1183), so that entry is measured as a first one. A node that replaces
  // another for the same key, or a node that moves to another key, is a row
  // that stayed in the range.
  private _remountedNodes = new WeakSet<Element>()
  // Set while `resizeItem` measures such an entry.
  private _measuringRemount = false
  private now = () => this.targetWindow?.performance?.now?.() ?? Date.now()
  private observer = (() => {
    let _ro: ResizeObserver | null = null
    let _frames: ReturnType<typeof createFrameQueue> | null = null
    let delivering = false
    let observeQueued = false
    const pendingObservations = new Set<Element>()

    const get = () => {
      if (_ro) {
        return _ro
      }

      const targetWindow = this.targetWindow
      if (!targetWindow || !targetWindow.ResizeObserver) {
        return null
      }

      const frames = (_frames = createFrameQueue(targetWindow))
      return (_ro = new targetWindow.ResizeObserver((entries) => {
        const run = () => {
          // Measure every entry before notifying. A notify that adjusted
          // scroll re-renders synchronously, and that render can unmount
          // nodes whose entries are still queued here, leaving them
          // unmeasured. With lanes, a half-measured row lets one lane drift
          // away from the others (#1036).
          const batch: { sync: boolean; notify?: boolean } = { sync: false }
          this._resizeBatch = batch
          try {
            entries.forEach(measureEntry)
          } finally {
            this._resizeBatch = null
            if (batch.notify) {
              this.notify(batch.sync)
              this._noteClampMax()
              this._flushHoldIfReady(true)
              this._retryClampedAdjustment()
              // Ref-null callbacks run before the host nodes are detached.
              // Drop them after the sync renders, before the browser gathers
              // another round of ResizeObserver entries at their new depth.
              this.measureElement(null)
            }
          }
        }
        if (this.options.useAnimationFrameWithResizeObserver) {
          frames.schedule(run)
        } else {
          // A render that the notify queues in microtasks (Vue and Lit do this)
          // also mounts rows inside this delivery. The browser gathers the
          // next observations after all of them, so only a task ends it (#1501).
          queueMicrotask(() => {
            delivering = true
            setTimeout(() => {
              delivering = false
            })
          })
          delivering = true
          try {
            run()
          } finally {
            delivering = false
          }
        }
      }))
    }

    const measureEntry = (entry: ResizeObserverEntry) => {
      const node = entry.target as TItemElement
      const index = this.indexFromElement(node)

      if (!node.isConnected) {
        this.observer.unobserve(node)
        // Remove the cache entry pointing to this exact node, found by the
        // key it was cached under. We can't call getItemKey(index) here
        // because items may have been removed since this node was rendered
        // — the index could be stale and out-of-bounds in the user's data
        // array (regression test in e2e/.../stale-index.spec.ts, fix #1148).
        // The === comparison handles the React-replaced-a-node-for-the-
        // same-key case: that entry now points to a different node.
        const cacheKey = this.elementKeys.get(node)
        if (
          cacheKey !== undefined &&
          this.elementsCache.get(cacheKey) === node
        ) {
          this.elementsCache.delete(cacheKey)
        }
        return
      }

      if (!this.isIndexInRange(index)) return

      // Only the first measured entry counts. A skipped one leaves the mark
      // for the entry a smooth scroll replays when it stops travelling.
      if (this.shouldMeasureDuringScroll(index)) {
        this._measuringRemount = this._remountedNodes.delete(node)
        try {
          this.resizeItem(index, this.options.measureElement(node, entry, this))
        } finally {
          this._measuringRemount = false
        }
      }
    }

    return {
      disconnect: () => {
        get()?.disconnect()
        _frames?.cancel()
        pendingObservations.clear()
        observeQueued = false
        _ro = null
        _frames = null
      },
      observe: (target: Element) => {
        const observer = get()
        if (!observer) return
        if (!delivering) {
          observer.observe(target, { box: 'border-box' })
          return
        }
        // A sync render can also mount rows at the depth being delivered.
        // A microtask is still inside that delivery: register next frame,
        // while measureElement continues to measure the new row immediately.
        pendingObservations.add(target)
        if (!observeQueued) {
          observeQueued = true
          _frames?.schedule(() => {
            observeQueued = false
            pendingObservations.forEach((node) => {
              if (node.isConnected) _ro?.observe(node, { box: 'border-box' })
            })
            pendingObservations.clear()
          })
        }
      },
      unobserve: (target: Element) => {
        pendingObservations.delete(target)
        get()?.unobserve(target)
      },
      isDelivering: () => delivering,
      asDelivery: (fn: () => void) => {
        const prev = delivering
        delivering = true
        try {
          fn()
        } finally {
          delivering = prev
        }
      },
    }
  })()
  range: { startIndex: number; endIndex: number } | null = null

  constructor(opts: VirtualizerOptions<TScrollElement, TItemElement, TKey>) {
    this.setOptions(opts)
  }

  setOptions = (
    opts: VirtualizerOptions<TScrollElement, TItemElement, TKey>,
  ) => {
    // Skip `{...defaults, ...opts}` because explicit `undefined` values in
    // opts would override defaults with `undefined`.
    const merged = {
      debug: false,
      initialOffset: 0,
      overscan: 1,
      paddingStart: 0,
      paddingEnd: 0,
      scrollPaddingStart: 0,
      scrollPaddingEnd: 0,
      horizontal: false,
      getItemKey: defaultKeyExtractor as (index: number) => TKey,
      rangeExtractor: defaultRangeExtractor,
      onChange: () => {},
      measureElement,
      initialRect: { width: 0, height: 0 },
      scrollMargin: 0,
      gap: 0,
      indexAttribute: 'data-index',
      initialMeasurementsCache: [],
      lanes: 1,
      anchorTo: 'start',
      followOnAppend: false,
      scrollEndThreshold: 1,
      isScrollingResetDelay: 150,
      enabled: true,
      isRtl: false,
      useScrollendEvent: false,
      useAnimationFrameWithResizeObserver: false,
      laneAssignmentMode: 'estimate',
      useCachedMeasurements: false,
    } as unknown as Required<
      VirtualizerOptions<TScrollElement, TItemElement, TKey>
    >

    for (const key in opts) {
      const v = (opts as any)[key]
      if (v !== undefined) (merged as any)[key] = v
    }
    this._ownInitialOffset = opts.initialOffset !== undefined

    const prevOptions = this.options as
      | Required<VirtualizerOptions<TScrollElement, TItemElement, TKey>>
      | undefined
    let anchor:
      | [key: TKey, offsetInRow: number, start: number, index: number]
      | null = null
    let followOnAppend: ScrollBehavior | null = null
    let edgeKeysChanged = false

    if (
      prevOptions !== undefined &&
      prevOptions.enabled &&
      merged.enabled &&
      merged.anchorTo === 'end' &&
      this.scrollElement !== null
    ) {
      const prevCount = prevOptions.count
      const nextCount = merged.count
      // getItemKey may already return the new keys. With only resizes since
      // the last build, read the previous layout from that build and the
      // pending resizes: a rebuild now would give the old count the new keys.
      const fromPending =
        prevOptions.lanes === 1 && this.canShiftFromPendingResizes()
      const measurements = fromPending
        ? this.measurementsCache
        : this.getMeasurements()
      const previousItems = this._singleLaneMeasurements?.items ?? measurements
      const getPreviousKey = (index: number) =>
        getMeasurementKey(previousItems[index]!)
      const prevFirstKey = prevCount > 0 ? getPreviousKey(0) : null
      const prevLastKey = prevCount > 0 ? getPreviousKey(prevCount - 1) : null
      const didCountChange = nextCount !== prevCount
      const didEdgeKeysChange =
        didCountChange ||
        (prevCount > 0 &&
          nextCount > 0 &&
          (merged.getItemKey(0) !== prevFirstKey ||
            merged.getItemKey(nextCount - 1) !== prevLastKey))

      // A paddingStart change shifts every item by the same delta without
      // touching the edge keys, so it needs the same anchor to keep the item
      // at the scroll offset in place (#1366). Not scrollMargin: the content
      // it measures is outside the sizer, and Chromium and Firefox scroll
      // anchoring already moves the element for it, so anchoring here too
      // shifts the rows twice once that scroll event is in.
      const didPaddingStartChange =
        merged.paddingStart !== prevOptions.paddingStart

      // A new `getItemKey` rebuilds the layout from the first row: sizes are
      // looked up under the new keys, and every row without a measured size
      // reads `estimateSize` again, so rows above the reader can come back a
      // different size with the count and the edge keys unchanged. Only
      // where nothing else owns the position: a scrollMargin change is the
      // browser's to anchor (see above), and a scroll command, an anchor or
      // a follow waiting for its commit, or a clamped compensation waiting
      // for its retry (#1258) each leave this render as it was.
      const didGetItemKeyChange =
        merged.getItemKey !== prevOptions.getItemKey &&
        merged.scrollMargin === prevOptions.scrollMargin &&
        this.scrollState === null &&
        this.pendingScrollAnchor === null &&
        this._clampedAdjustment === null

      if (didEdgeKeysChange || didPaddingStartChange || didGetItemKeyChange) {
        edgeKeysChanged = didEdgeKeysChange
        let item =
          prevCount > 0
            ? fromPending
              ? this.pendingItemForOffset(this.getScrollOffset())
              : (this.getVirtualItemForOffset(this.getScrollOffset()) ??
                measurements[0])
            : null
        // A row with no height is not what the reader sees: when rows folded
        // to 0 share the offset's start, anchor the row with a height after
        // them, so they unfold above the reader. `pendingItemForOffset` does
        // the same.
        while (
          item &&
          !fromPending &&
          measurements[item.index]!.size === 0 &&
          measurements[item.index + 1]?.start === item.start
        ) {
          item = measurements[item.index + 1]!
        }

        if (item) {
          anchor = [
            item.key,
            this.getScrollOffset() - item.start,
            item.start,
            item.index,
          ]
        }

        const behavior =
          merged.followOnAppend === true
            ? 'auto'
            : merged.followOnAppend || null

        if (
          behavior &&
          nextCount > 0 &&
          // The key check first: `isAtEnd` reads the element's layout, and
          // a new `getItemKey` brings every render here.
          (prevCount === 0 ||
            merged.getItemKey(nextCount - 1) !== prevLastKey) &&
          this.isAtEnd(prevOptions.scrollEndThreshold)
        ) {
          if (
            nextCount > prevCount ||
            isAppendWithTrim(
              prevCount,
              nextCount,
              getPreviousKey,
              merged.getItemKey,
            )
          ) {
            followOnAppend = behavior
          }
        }
      }
    }

    this.options = merged

    // When edge keys changed (prepend, trim, reorder, etc.) the key→index
    // mapping has shifted. Force a full measurement rebuild so the anchor
    // resolution below reads positions from the new layout, not the stale
    // memoised cache. Without this, a stable `getItemKey` reference +
    // unchanged `count` would let getMeasurements() return the old layout.
    if (edgeKeysChanged) {
      this.pendingMin = 0
      this.itemSizeCacheVersion++
    }

    // Eagerly adjust scrollOffset so the virtualizer computes the correct
    // visible range during the current render pass — before _willUpdate
    // syncs the DOM scroll position in a layout effect. Without this,
    // the virtualizer would render the wrong items for one frame (the
    // estimate-based positions are stale) and then correct in the next
    // frame, producing a visible "jump" on prepend with dynamic sizes.
    // Not before a scroll command's write has been read back: `scrollOffset`
    // is still the pre-command position, so the anchor would be resolved
    // against rows that are no longer where the command put the element, and
    // the sync would write that stale offset over the command. Reconcile
    // retargets an index or end command from the new layout; an offset
    // command lands where it was written (#1307, step 5).
    let anchorDelta: number | null = null
    if (
      anchor &&
      this.scrollOffset !== null &&
      !this._awaitingCommandReadBack()
    ) {
      const [anchorKey, anchorOffset, anchorStart, anchorIndex] = anchor
      const newMeasurements = this.getMeasurements()
      const { count, getItemKey } = this.options
      // The row is at its old index unless rows before it came or went.
      let idx =
        anchorIndex < count && getItemKey(anchorIndex) === anchorKey
          ? anchorIndex
          : 0
      while (idx < count && getItemKey(idx) !== anchorKey) {
        idx++
      }
      if (idx < count) {
        const anchorItem = newMeasurements[idx]
        // A rebuild that left the row where it was (an inline `getItemKey`
        // on an unchanged render) changes nothing; resolving it anyway
        // would clamp a rubber-band offset to 0 on every render. Not an exact
        // compare: a start from pending resizes or shifted offsets can differ
        // from the rebuilt one by float noise with fractional sizes.
        if (
          anchorItem &&
          (edgeKeysChanged || Math.abs(anchorItem.start - anchorStart) > 0.01)
        ) {
          // Clamp to the reachable range's lower bound — anchorOffset may
          // have been derived from a transiently negative scrollOffset
          // (rubber-band), and a negative tracked offset never self-heals
          // when the element cannot scroll (#1229).
          const newOffset = Math.max(0, anchorItem.start + anchorOffset)
          // A no-op end scroll emits no event to correct a reading-anchor offset.
          if (!followOnAppend && newOffset !== this.scrollOffset) {
            anchorDelta = newOffset - this.scrollOffset
            this.scrollOffset = newOffset
          }
        }
      }
    }

    if (followOnAppend) {
      this.pendingScrollAnchor = { kind: 'follow', behavior: followOnAppend }
    } else if (anchorDelta !== null) {
      if (this._canWriteScroll()) {
        this.pendingScrollAnchor = { kind: 'anchor', delta: anchorDelta }
      } else {
        // The element cannot take the write (a touch owns it on iOS, it is
        // overscrolled, or wheel input runs in WebKit). Hold the delta
        // instead: this render already exposes the rows and the total
        // shifted back by it, so the reader's row stays put, and the flush
        // writes it once a write is possible.
        this._holdOffset += anchorDelta
        this._followAnchor(anchorDelta)
      }
    }
  }

  private notify = (sync: boolean) => {
    this.options.onChange?.(this, sync)
  }

  // Returns `true` when it performed a synchronous `scrollTop` write this
  // tick, `false` when the delta was zero or the write was deferred (iOS).
  // `resizeItem` uses that to decide whether the follow-up `notify` must be
  // synchronous so the grown transforms commit in the same paint (#1227).
  private applyScrollAdjustment(
    delta: number,
    behavior?: ScrollBehavior,
  ): boolean {
    if (delta === 0) return false

    if (process.env.NODE_ENV !== 'production' && this.options.debug) {
      console.info('correction', delta)
    }

    // The correction moves the content the viewport is on; an offset target
    // moves with it, or reconcile would wait for a position it can never see.
    this._followOffsetTarget(delta)

    if (!this._canWriteScroll()) {
      // Hold the correction: `scrollOffset` takes it as if written, the rows
      // are exposed shifted back by it. The notify must be synchronous like
      // a write's, so the shifted rows commit in the same paint as the
      // content change that caused the correction.
      this._holdOffset += delta
      if (this.scrollOffset !== null) this.scrollOffset += delta
      return true
    } else {
      const offset = this.getScrollOffset()
      this._clampedAdjustment = this._clampedBy(offset + delta)
      const write = this._scrollToOffset(offset, {
        adjustments: delta,
        behavior,
      })
      // A write past the top is clamped to 0 by the browser, and from an
      // element already there no scroll event follows (#1229): record what
      // the element can report back, as `scrollOffset` is clamped below, or
      // the write would look like an unreported one for as long as a
      // command is in flight.
      if (write.target < 0) write.target = 0
      // The same for an offset command's target, which moved with the
      // correction (`_followOffsetTarget`): below 0 reconcile would wait at
      // the top for it until the safety valve.
      const state = this.scrollState
      if (state !== null && state.index == null && state.lastTargetOffset < 0) {
        state.lastTargetOffset = 0
      }
      // Eagerly carry the intended target in `scrollOffset` so callers that
      // read it before the next scroll event — notably the next `resizeItem`
      // tick's `getVirtualDistanceFromEnd()` / `wasAtEnd` check — see the
      // post-adjustment position even when the DOM `scrollTop` write was
      // clamped because the consumer hasn't grown the sizer yet (`notify()`
      // runs after this in `resizeItem`). Same idea as the eager
      // `scrollOffset` adjustment for prepend in `setOptions` (#1176). A
      // `scrollToFn` that reports the write synchronously has already set
      // `scrollOffset` to the read-back (and cleared `pendingWrite`).
      if (this.scrollOffset !== null) {
        if (this.pendingWrite === write) this.scrollOffset += delta
        // Clamp only the lower bound: a negative offset is unreachable, and
        // on an unscrollable element (content fits the viewport) no scroll
        // event ever fires to correct it, permanently skewing
        // getDistanceFromEnd() and wedging the hold flush (#1229).
        // Upper-bound overflow stays untouched — it is transiently
        // legitimate mid-prepend while the consumer's sizer catches up.
        if (this.scrollOffset < 0) this.scrollOffset = 0
      }
      return true
    }
  }

  // What the consumer last read (`getVirtualIndexes`) or was notified of.
  private _notified = {
    isScrolling: false,
    startIndex: null as number | null,
    endIndex: null as number | null,
  }

  // Records the current state in `_notified`, and returns whether it differs.
  private _updateNotified = (
    range: { startIndex: number; endIndex: number } | null,
  ) => {
    const last = this._notified
    const isScrolling = this.isScrolling
    const startIndex = range ? range.startIndex : null
    const endIndex = range ? range.endIndex : null
    if (
      last.isScrolling === isScrolling &&
      last.startIndex === startIndex &&
      last.endIndex === endIndex
    ) {
      return false
    }
    last.isScrolling = isScrolling
    last.startIndex = startIndex
    last.endIndex = endIndex
    return true
  }

  private maybeNotify = memoInPlace(
    this._notified,
    () => {
      this.calculateRange()
      return this._updateNotified(this.range)
    },
    ({ isScrolling }) => {
      this.notify(isScrolling)
    },
    {
      key: process.env.NODE_ENV !== 'production' && 'maybeNotify',
      debug: () => this.options.debug,
    },
  )

  private cleanup = () => {
    this.unsubs.filter(Boolean).forEach((d) => d!())
    this.unsubs = []
    // Ended before the disconnect: ending a smooth command observes the rows.
    this.scrollState = null
    this.observer.disconnect()
    if (this.rafId != null && this.targetWindow) {
      this.targetWindow.cancelAnimationFrame(this.rafId)
      this.rafId = null
    }
    // The element is let go of: give it back its overflow now. A stop the
    // next element needs starts afresh.
    this._momentumStop?.restore()
    this._momentumStop = null
    // The debounce cancelled above is the only thing that writes `isScrolling`
    // back to false, so a cleanup inside the reset window would strand it, and
    // the direction derived from it, as true. That matters because `cleanup`
    // also runs when the scroll element changes or `enabled` goes false, where
    // the instance lives on.
    this.isScrolling = false
    this.scrollDirection = null
    // The iOS gesture/deferral state is scoped to the current scroll
    // element: the touch listeners that maintain it were just removed, and
    // an in-flight touch keeps targeting the old element (implicit touch
    // capture), so the new element never reports it. Carrying the state
    // over would replay a stale deferred delta on the new element's first
    // flush, and a cleanup that lands mid-touch or inside the post-touchend
    // grace window would strand the gesture (the listeners that end it were
    // just removed), deferring every adjustment on the new element until
    // its next touch cycle.
    this._holdOffset = 0
    if (this.targetWindow) {
      if (this._wheelTimer !== null) {
        this.targetWindow.clearTimeout(this._wheelTimer)
      }
      if (this._edgeFlushFrame !== null) {
        this.targetWindow.cancelAnimationFrame(this._edgeFlushFrame)
      }
    }
    this._wheelTimer = null
    this._edgeFlushFrame = null
    this._reportedOverscroll = false
    this._trailing = 0
    // (The gesture was ended with its listeners, in the unsubs above.)
    this._clampedAdjustment = null
    // A write to the old element will never be read back.
    this.pendingWrite = null
    this._ownWriteAt = null
    // An attach runs `cleanup` too, with nothing attached: keep the record.
    if (this.scrollElement !== null) this._detachedFrom = this.scrollElement
    this.scrollElement = null
    this.targetWindow = null
  }

  _didMount = () => {
    return () => {
      this.cleanup()
    }
  }

  _willUpdate = () => {
    const scrollElement = this.options.enabled
      ? this.options.getScrollElement()
      : null

    if (this.scrollElement !== scrollElement) {
      this.cleanup()

      if (!scrollElement) {
        this.maybeNotify()
        return
      }

      this.scrollElement = scrollElement

      if (this.scrollElement && 'ownerDocument' in this.scrollElement) {
        this.targetWindow = this.scrollElement.ownerDocument.defaultView
      } else {
        this.targetWindow = this.scrollElement?.window ?? null
      }

      // Start where the element already is (#1479). A render can read the
      // default `initialOffset` before the element attaches, and the mount
      // write below would send the element back to it.
      if (!this._ownInitialOffset) {
        const offset = this._readElementOffset()
        if (offset !== null) this.scrollOffset = offset
      } else if (
        scrollElement === this._detachedFrom &&
        this.scrollOffset !== null
      ) {
        // Back on the element it let go of, as React StrictMode does right
        // after the mount. Something can scroll it in between (Next.js resets
        // the window on navigation, #646): start there. An element still
        // where it was last seen did not move, and the cached offset stays:
        // a clamped mount write, or a correction held back for a touch.
        const offset = this._readElementOffset()
        if (
          offset !== null &&
          this._lastSeenOffset !== null &&
          Math.abs(offset - this._lastSeenOffset) > 1
        ) {
          this.scrollOffset = offset
        }
      }
      this._detachedFrom = null

      this.elementsCache.forEach((cached) => {
        this.observer.observe(cached)
      })

      let observing = false
      this.unsubs.push(
        this.options.observeElementRect(this, (rect) => {
          // A list hidden with `display: none` reports 0x0. Under
          // useCachedMeasurements keep the size it holds, or `initialRect`, so
          // its rows stay (#823), as rows keep theirs, or `estimateSize`.
          if (this.options.useCachedMeasurements) return
          this.scrollRect = rect
          this.maybeNotify()
          // A render inside a delivery can detach rows without a ref-null
          // callback (Solid never makes one). Drop them as the row observer
          // does. The first call is the initial read, not a delivery, and
          // rows that are not attached yet stay observed through it.
          if (observing) this.measureElement(null)
        }),
      )
      observing = true

      this.unsubs.push(
        this.options.observeElementOffset(this, (offset, isScrolling) => {
          // Past the top is never a resting position. Past the bottom is
          // judged only while scrolling: at rest the element has clamped,
          // and a stale sizer makes no bounce.
          const elementMax = isScrolling ? this._elementMaxScrollOffset() : null
          this._readTrailing(elementMax)
          const wasOverscrolled = this._reportedOverscroll
          this._reportedOverscroll =
            offset < 0 || (elementMax !== null && offset > elementMax + 1)
          const elementOffset = offset
          this._lastElementOffset = elementOffset
          // Read, not `offset`: a custom observer can report another position.
          this._lastSeenOffset = this._readElementOffset()
          // Everything below works in layout coordinates.
          offset = this._toLayoutOffset(offset)

          const kind = this._classifyScrollEvent(
            offset,
            isScrolling,
            elementMax,
          )
          if (kind === 'spurious') return

          if (kind === 'readBack') {
            // Adopt the exact target over the browser's rounded value (see
            // `pendingWrite`).
            offset = this.pendingWrite!.target
          } else if (
            kind === 'clampedReadBack' &&
            this.scrollState?.index != null &&
            // Not `elementMax`: an adapter can report the read-back at rest.
            offset < this.getMaxScrollOffset() - 1.5
          ) {
            // Our write, clamped at a max the sizer has since grown back
            // from: reconcile writes the target again, even when the layout
            // came back to the same end.
            this.scrollState.lastTargetOffset = offset
            this.scrollState.targetClamped = true
          } else if (
            externalRetiresCommand({
              kind,
              offset,
              command: this.scrollState,
              target: () => this.getScrollStateTarget(this.scrollState!),
              prevOffset: this.getScrollOffset(),
              maxOffset: () => this.getMaxScrollOffset(),
            })
          ) {
            this.scrollState = null
          }
          this.pendingWrite = null
          // Remember where our own write was reported. Its echo at rest
          // leaves that as it is; any other report clears it.
          if (
            kind === 'readBack' ||
            kind === 'clampedReadBack' ||
            kind === 'clampedEcho'
          ) {
            this._ownWriteAt = offset
          } else if (kind !== 'restEcho') {
            this._ownWriteAt = null
          }

          // A pending clamped compensation write (#1258) survives only its
          // own read-back, which the browser reports at the scroll max we
          // saw at write time. Anything else is a real gesture (or the write
          // landing after all), so drop it rather than yank the user later.
          // Not `kind !== 'clampedEcho'`: the classifier ranks `readBack` and
          // `clampedReadBack` first, and either can also sit at that max, so
          // the record must survive them too.
          if (
            this._clampedAdjustment !== null &&
            Math.abs(offset - this._clampedAdjustment.maxAtWrite) >= 1.5
          ) {
            this._clampedAdjustment = null
          }

          // If the offset hasn't moved, this is the echo of our own
          // adjustment write — `applyScrollAdjustment` already folded it
          // into `scrollOffset`. There's no direction to infer, so leave
          // it alone; a real gesture always moves the offset.
          const prevOffset = this.getScrollOffset()
          const prevDirection = this.scrollDirection
          this.scrollDirection = isScrolling
            ? prevOffset === offset
              ? this.scrollDirection
              : prevOffset < offset
                ? 'forward'
                : 'backward'
            : null
          this.scrollOffset = offset
          this.isScrolling = isScrolling

          // A finger that lands on a fling fires no touch events (#1307), so
          // while a command waits for the fling, the scroll events are all
          // that show the user taking over: the scroll turns back, or speeds
          // up (`flingSpedUp`). Momentum does neither inside the scroll
          // range; a bounce does both, so no part of one counts.
          const queued = this.scrollState
          if (
            queued?.phase === 'queued' &&
            kind === 'external' &&
            isScrolling
          ) {
            if (wasOverscrolled || this._reportedOverscroll) {
              queued.samples = []
            } else {
              const t = this.now()
              queued.samples = [
                ...(queued.samples ?? []).filter(
                  (sample) => t - sample.t <= 200,
                ),
                { t, offset: elementOffset },
              ]
              if (
                (prevDirection !== null &&
                  this.scrollDirection !== prevDirection) ||
                flingSpedUp(queued.samples)
              ) {
                this.scrollState = null
              }
            }
          }
          if (
            this._iosGesture.onScroll({
              isScrolling,
              ownReadBack: kind === 'readBack',
              moved: offset !== prevOffset,
              // Neither our write's read-back nor a frame of our smooth
              // animation: the user or a fling moved it.
              external:
                kind === 'external' &&
                this.scrollState?.phase !== 'smooth' &&
                this.scrollState?.phase !== 'smoothFinishing',
            }) &&
            // The user scrolls: a command still waiting for the tail is
            // theirs to override, like a written one would be.
            this.scrollState?.phase === 'queued'
          ) {
            this.scrollState = null
          }

          // A held correction is written once a write is possible.
          this._flushHoldIfReady(true)
          this._flushHoldAtTop()

          if (this.scrollState) {
            this.scheduleScrollReconcile()
          }
          this.maybeNotify()
        }),
      )

      // Touch event listeners (iOS-aware deferral).
      if ('addEventListener' in this.scrollElement) {
        const target = this.scrollElement as unknown as EventTarget
        this.unsubs.push(this._iosGesture.listen(target))
        if (isWebKit()) {
          const onWheel = () => {
            const win = this.targetWindow
            if (win === null) return
            if (this._wheelTimer !== null) win.clearTimeout(this._wheelTimer)
            this._wheelTimer = win.setTimeout(() => {
              this._wheelTimer = null
              this._flushHoldIfReady(true)
              this._retryClampedAdjustment()
            }, 150)
            // At the top the element stops moving, so no scroll event comes.
            this._flushHoldAtTop()
          }
          target.addEventListener('wheel', onWheel, addEventListenerOptions)
          this.unsubs.push(() => target.removeEventListener('wheel', onWheel))
        }
      }

      this._scrollToOffset(this.getScrollOffset())
      // The rect observer has notified already; reading what follows the
      // list can change the range again.
      this._readTrailing(this._elementMaxScrollOffset())
      this.maybeNotify()
    } else if (!this.isScrolling && this.options.anchorTo !== 'end') {
      // A list anchored to the end goes back there at its next append.
      this._adoptSilentReset()
    }

    // The consumer has committed the sizer.
    this._noteClampMax()

    const anchor = this.pendingScrollAnchor
    this.pendingScrollAnchor = null

    if (anchor && this.scrollElement && this.options.enabled) {
      if (anchor.kind === 'anchor') {
        // A clamp retry pending from before this anchor was recorded
        // against the old layout: retarget it at the anchored offset (or
        // retire it when that offset needs no retry), so it cannot undo
        // the correction below.
        this._clampedAdjustment = this._clampedBy(this.getScrollOffset())
        // scrollOffset was eagerly adjusted in setOptions so the
        // virtualizer already computed the correct range during render.
        // Now sync the browser's actual scroll position to match.
        //
        // `setOptions` found the element writable; a scroll event between
        // it and this commit (a concurrent render) can have changed that.
        // Hold the delta after all and have the rows re-rendered shifted;
        // an update scheduled from a layout effect commits before paint.
        if (!this._canWriteScroll()) {
          this._holdOffset += anchor.delta
          this._followAnchor(anchor.delta)
          this.notify(false)
        } else if (
          isSmoothScroll(this.scrollState) &&
          !this._landedBeforeAnchor(this.scrollState, anchor.delta)
        ) {
          // A smooth programmatic scroll is still travelling. Writing scrollTop
          // here would cancel the browser's animation, and Chromium drops a
          // smooth request re-issued in the frame right after that cancel, so
          // the journey would be stranded. The target is index-based and
          // recomputes against the new layout in reconcileScroll, so let the
          // animation run; the next scroll event re-syncs the tracked offset.
          // A smooth scroll that has already landed (reconcile not yet
          // retired it) still gets the anchor sync.
          // The clamp retry recorded above would write over the animation.
          this._clampedAdjustment = null
        } else {
          this._followAnchor(anchor.delta)
          this._scrollToOffset(this.getScrollOffset())
        }
      } else {
        // The follow replaces any command in flight. For one already heading
        // to the end it is the same journey, so it takes over that command's
        // `onSettled` rather than reporting it as not reached.
        const replaced = this.scrollState
        const onSettled = replaced?.toEnd ? replaced.onSettled : undefined
        if (replaced && onSettled) replaced.onSettled = undefined
        this.scrollToEnd({ behavior: anchor.behavior, onSettled })
      }
    }

    // A hold whose cause has passed without a scroll event (the sizer caught
    // up with a position that read as overscrolled) is written here. An
    // update scheduled from a layout effect commits before paint, so the
    // notify need not be synchronous.
    this._flushHoldIfReady(false)
    // The consumer has committed the new total size by now, so a clamped
    // compensation write may have room (#1258).
    this._retryClampedAdjustment(true)
  }

  // Classify a scroll event (see `ScrollEventKind`) from the state as it was
  // before the event. `offset` is the reported position in layout
  // coordinates; `elementMax` is the element's own max, read only while
  // scrolling (null otherwise).
  private _classifyScrollEvent = (
    offset: number,
    isScrolling: boolean,
    elementMax: number | null,
  ) =>
    classifyScrollEvent({
      offset,
      isScrolling,
      elementMax,
      holdOffset: this._holdOffset,
      scrollOffset: this.scrollOffset,
      pendingWrite: this.pendingWrite,
      clampedMaxAtWrite: this._clampedAdjustment?.maxAtWrite ?? null,
      ownWriteAt: this._ownWriteAt,
    })

  // Re-issue a compensation write the browser clamped because the sizer had
  // not grown yet (#1258, #1266). Called after `notify` in `resizeItem`,
  // which covers consumers that size the container synchronously inside
  // `onChange` (direct DOM updates, flushSync renders — where no re-render
  // may follow at all), and from `_willUpdate` for consumers that size it
  // during an asynchronous render. Both the clamped read-back and the
  // absence of one leave `_clampedAdjustment` set, so timing does not matter.
  // While the element cannot take a write (`_canWriteScroll`) the record is
  // kept for the next opportunity, the latest being the tail closing.
  private _retryClampedAdjustment = (committed = false) => {
    if (
      !this.scrollElement ||
      !this.options.enabled ||
      !this._canWriteScroll()
    ) {
      return
    }
    const clamped = this._clampedAdjustment
    if (clamped !== null) {
      const { target, maxAtWrite } = clamped
      const max = this.getMaxScrollOffset()
      if (max > maxAtWrite + 0.5) {
        // Still short (the sizer grew only partially): stay pending against
        // the new max so the next opportunity retries.
        this._clampedAdjustment =
          target > max + 0.5 ? { target, maxAtWrite: max } : null
        this._scrollToOffset(target)
        return
      }
    }
    // A position past the end of a list that fits can also have no record:
    // the attach write of an offset that rows measured before the attach
    // moved (there was no element to record against), or a correction whose
    // record a command dropped (a follow on append). Not while a correction
    // is held: the layout position is then the element's 0 plus the hold.
    const target = clamped?.target ?? this.scrollOffset
    if (
      committed &&
      target !== null &&
      (clamped !== null || (target > 0 && this._holdOffset === 0)) &&
      this._isUnscrollable()
    ) {
      // The sizer is committed and did not grow, nor will it: the layout
      // fits the viewport, so the element's one position is 0. The browser
      // clamped the write there and, from an element already at 0, reported
      // no scroll event (#1229 at the other edge). Adopt it: otherwise
      // `scrollOffset` keeps the clamped target until some unrelated scroll
      // event, and a command written to 0 afterwards can never read back, its
      // target being where the element already is.
      this._clampedAdjustment = null
      const moved = this.scrollOffset !== null && this.scrollOffset > 0
      if (moved) {
        this.scrollOffset = 0
      }
      if (
        this.pendingWrite !== null &&
        approxEqual(this.pendingWrite.target, target)
      ) {
        this.pendingWrite.target = 0
      }
      // An offset command's target moved with the correction
      // (`_followOffsetTarget`). Left there, reconcile would wait at 0 for
      // it until the safety valve. An index or end target is worked out from
      // the layout each frame.
      if (this.scrollState !== null && this.scrollState.index == null) {
        this.scrollState.lastTargetOffset = 0
      }
      // The last notify carried the clamped target; no scroll event will
      // report 0.
      if (moved) this.notify(false)
    }
  }

  // Write the command that `_startScroll` left waiting for the momentum
  // tail, against the layout as it is now (rows measured during the fling
  // have moved an index target).
  private _writeAwaitingCommand = () => {
    const state = this.scrollState
    if (state === null || state.phase !== 'queued') return
    const { behavior } = state
    this.getMeasurements()
    // The fling has left the position at the call behind: an `auto` index
    // target takes its edge from the position the command is written at.
    if (state.index != null && state.align === 'auto') {
      state.autoEdge = this.getAutoEdge(state.index)
    }
    const offset = this.getScrollStateTarget(state)
    state.lastTargetOffset = offset
    state.targetClamped = this._isShortOfLayout(state, offset)
    // The hold flushed just before can leave a clamp retry (#1258); it
    // would write its old target over this command.
    this._clampedAdjustment = null
    state.phase = initialScrollPhase(
      behavior,
      state.index != null && approxEqual(offset, this.getScrollOffset()),
    )
    this._scrollToOffset(offset, { behavior })
    this.scheduleScrollReconcile()
  }

  // The element's position as the offset observers report it, or null for a
  // scroll element that is neither an element nor a window.
  private _readElementOffset = (): number | null => {
    const el = this.scrollElement as unknown as Partial<
      Element & Pick<Window, 'scrollX' | 'scrollY'>
    > | null
    if (el == null) return null
    const { horizontal, isRtl } = this.options
    if (typeof el.scrollTop === 'number') {
      return horizontal ? el.scrollLeft! * ((isRtl && -1) || 1) : el.scrollTop
    }
    if (typeof el.scrollY === 'number') {
      return horizontal ? el.scrollX! * ((isRtl && -1) || 1) : el.scrollY
    }
    return null
  }

  // Moving the scroll element in the DOM, as React does to reorder keyed
  // siblings, puts it back at 0 without a scroll event, and the rows of the
  // old position stay rendered out of view. Start from 0 then. With no
  // room to scroll, it is clamped and reports that itself, or it is hidden
  // and gets its position back when it shows.
  private _adoptSilentReset = () => {
    if (
      (this._lastSeenOffset ?? 0) <= 1 ||
      this._readElementOffset() !== 0 ||
      (this._elementMaxScrollOffset() ?? 0) <= 0
    ) {
      return
    }
    this._lastSeenOffset = 0
    this.scrollOffset = this._toLayoutOffset(0)
    this.maybeNotify()
  }

  // Whether a scrollTop write made now would reach the element and stay:
  // - not on iOS while a touch gesture owns the scroll (`IosGesture`): a
  //   dragging finger ignores the write, momentum is cancelled by it on
  //   iOS 26 and earlier and overrides it within a frame on 27 (#884,
  //   #1307), so a correction is held through the tail on every version;
  // - not while the element is overscrolled past either edge (the
  //   rubber-band bounce): WebKit discards the write and the bounce can
  //   stall where it was (#1287);
  // - not in WebKit within 150ms of a wheel event: the write lands, but
  //   WebKit then discards the distance of the next wheel event, and a list
  //   of rows measured on the way up writes on most frames. In Playwright
  //   WebKit 26.0 a wheel event per frame lost about a third of its
  //   distance that way (#1398, #1400); a prepend's anchor write could be
  //   undone whole. With the hold, Safari 26.5.2 itself lost nothing on
  //   trackpad momentum and about 2.5% on a continuous mouse wheel, at the
  //   writes at the top (#1400); without it only Playwright is measured.
  // A write that is unwanted for another reason (a travelling smooth scroll
  // owns the position) is a separate check at the call sites.
  private _canWriteScroll = () =>
    !(isIOSWebKit() && this._iosGesture.inMotion()) &&
    !this._reportedOverscroll &&
    this._wheelTimer === null

  // A hold shifts the rows and leaves the element where it is, so the
  // element reaches its top while the layout has `_holdOffset` further to
  // go (or, for a negative hold, the layout reaches the top first). Wheel
  // input that never pauses would park the reader there, so there the wheel
  // hold ends early and the hold is written, two frames later (a prepend's
  // anchor written at once can be undone, #1398). The next wheel event
  // starts the wheel hold again. Not before the top: while the element
  // still moves, WebKit applies the write about two frames after the rows
  // have gone back to layout coordinates, and they show `_holdOffset` away
  // for those frames (measured with a 1200px and a one-viewport margin in
  // Playwright WebKit 26.0; not seen in 27.2, #1400). The list's top is
  // `scrollMargin` down the element, where held rows would be drawn over
  // what is above the list; the element still moves there, so those frames
  // are the lesser evil. Past the top (a bounce) the write waits: the next
  // wheel or scroll event tries again.
  // The end needs none of this: the total size is exposed short by the
  // hold, so the element and the layout reach it together.
  private _holdAtTop = () => {
    if (this._holdOffset === 0) return false
    const offset = this._readElementOffset()
    // 1px for a fractional scrollTop.
    return (
      offset !== null &&
      Math.min(offset, offset + this._holdOffset) <
        this.options.scrollMargin + 1
    )
  }
  private _flushHoldAtTop = () => {
    const win = this.targetWindow
    if (
      win === null ||
      this._wheelTimer === null ||
      this._edgeFlushFrame !== null ||
      !this._holdAtTop()
    ) {
      return
    }
    this._edgeFlushFrame = win.requestAnimationFrame(() => {
      this._edgeFlushFrame = win.requestAnimationFrame(() => {
        this._edgeFlushFrame = null
        // The reader can have turned back within the two frames.
        if (this._wheelTimer === null || !this._holdAtTop()) return
        win.clearTimeout(this._wheelTimer)
        this._wheelTimer = null
        this._flushHoldIfReady(true)
        this._retryClampedAdjustment()
      })
    })
  }

  // Write a held correction once a write is possible, from the scroll
  // handler, the touch tail timer, the wheel timer, the frame at the top
  // (`_flushHoldAtTop`), a command's start, `_willUpdate` and a resize
  // notify. The rows go back to layout coordinates and the total grows by
  // the hold in a notify issued before the write, so the sizer can take the
  // position and both commit in the paint the write lands in. `sync` is
  // false only where the caller already runs inside the consumer's commit
  // (`_willUpdate`), where an update it schedules commits before paint
  // anyway. A command's start passes true, although `_willUpdate` can reach
  // it too (a follow on append).
  private _flushHoldIfReady = (sync: boolean) => {
    if (this._holdOffset === 0) return
    if (!this.scrollElement || !this.options.enabled) return
    if (!this._canWriteScroll()) return
    // Let a travelling smooth scroll land first (see `_willUpdate`).
    if (this.scrollState?.phase === 'smooth') return
    this._holdOffset = 0
    // A held shrink can leave the layout position above the top; the
    // element clamps that to 0 without an event to say so (#1229).
    if (this.scrollOffset !== null && this.scrollOffset < 0) {
      this.scrollOffset = 0
    }
    this.notify(sync)
    // A command whose write has not been reported back yet owns the target:
    // `scrollOffset` is still the pre-command position until its read-back,
    // and a command that closes the touch tail makes a write possible with
    // no scroll event in between, so this flush can run first.
    const target = this.getCommandWrittenOffset() ?? this.getScrollOffset()
    // A consumer that sizes the container after this write gets the retry
    // (#1258).
    this._clampedAdjustment = this._clampedBy(target)
    this._scrollToOffset(target)
  }

  private rafId: number | null = null
  private scheduleScrollReconcile() {
    if (!this.targetWindow) {
      this.scrollState = null
      return
    }
    if (this.rafId != null) return
    this.rafId = this.targetWindow.requestAnimationFrame(() => {
      this.rafId = null
      this.reconcileScroll()
    })
  }
  private getScrollStateTarget(state: ScrollState) {
    if (state.index == null) return state.lastTargetOffset
    if (state.toEnd) return Math.max(this.getMaxScrollOffset(), 0)
    return (
      this._getOffsetForIndex(state.index, state.align, state.autoEdge)
        ?.offset ?? state.lastTargetOffset
    )
  }
  private reconcileScroll() {
    if (!this.scrollState) return

    const el = this.scrollElement
    if (!el) return

    // An empty list still has an end, but no row to reach. The last
    // target offset may now be unreachable or match 0 by coincidence.
    if (
      this.options.count === 0 &&
      this.scrollState.index != null &&
      !this.scrollState.toEnd
    ) {
      this.scrollState = null
      return
    }

    // Safety valve: bail out if reconciliation has been running too long
    const MAX_RECONCILE_MS = 5000
    if (this.now() - this.scrollState.startedAt > MAX_RECONCILE_MS) {
      this.scrollState = null
      return
    }

    // Nothing to reconcile until the tail closes and the command is written;
    // only the safety valve above applies.
    if (this.scrollState.phase === 'queued') {
      this.scheduleScrollReconcile()
      return
    }

    // A `scrollToEnd` made on an empty list had no last item to aim at. Rows
    // have arrived since without a follow taking it over, so it becomes a
    // command to the last one rather than retiring as reached at offset 0.
    if (
      this.scrollState.toEnd &&
      this.scrollState.index == null &&
      this.options.count > 0
    ) {
      this.scrollState.index = this.options.count - 1
      this.scrollState.align = 'end'
    }

    // A resize since the last render leaves measurementsCache stale until
    // something reads getMeasurements(); rebuild it (memoized) so an index
    // target reflects it even when no render ran in between.
    this.getMeasurements()
    const targetOffset = this.getScrollStateTarget(this.scrollState)

    // Index targets can still depend on cached sizes during the first rAF,
    // which runs before ResizeObserver delivers pending measurements. Wait
    // another frame (two when measurements are themselves deferred to rAF)
    // before retiring an index scroll. Absolute offsets don't need this wait.
    const STABLE_FRAMES =
      this.scrollState.index == null
        ? 1
        : this.options.useAnimationFrameWithResizeObserver
          ? 3
          : 2

    const targetChanged = targetOffset !== this.scrollState.lastTargetOffset

    if (!targetChanged && approxEqual(targetOffset, this.getScrollOffset())) {
      // At the target: a travelling smooth scroll has landed, and a
      // finishing one is now an instant scroll.
      if (this.scrollState.phase === 'smooth') {
        this.scrollState.phase = 'smoothLanded'
        this.remeasureMountedRows()
      } else if (this.scrollState.phase === 'smoothFinishing') {
        this.scrollState.phase = 'instant'
      }
      this.scrollState.stableFrames++
      if (this.scrollState.stableFrames >= STABLE_FRAMES) {
        // Final-pass exact landing. The reconcile-stable check uses a 1.01px
        // tolerance (approxEqual) so we don't fight subpixel browser rounding
        // during the converging phase. Once we're definitively settled,
        // commit the exact target so consumers calling scrollToIndex(N)
        // end up at the EXACT computed position of item N — matching
        // virtuoso's 0px landing accuracy rather than our prior 0.5-1px.
        // The write below can end or replace the command where scroll events
        // are delivered synchronously, so it is retired through `state`.
        const state = this.scrollState
        state.reached = true
        if (this.getScrollOffset() !== targetOffset) {
          this._scrollToOffset(targetOffset, { behavior: 'auto' })
        }
        if (this.scrollState === state) this.scrollState = null
        return
      }
    } else {
      this.scrollState.stableFrames = 0

      if (targetChanged) {
        // When the target moves during smooth scroll (because items came into
        // view and got measured, shifting positions), the original logic was
        // to immediately snap to 'auto' — visibly jarring on long
        // scroll-to-index calls. Now: keep smooth while we're still far
        // (more than a viewport) from the new target. Only fall back to
        // 'auto' for the final approach, so the user sees one continuous
        // motion that smoothly adjusts its endpoint as measurements arrive.
        const viewport = this.getSize() || 600
        const distance = Math.abs(targetOffset - this.getScrollOffset())
        const keepSmooth =
          isSmoothScroll(this.scrollState) && distance > viewport

        this.scrollState.lastTargetOffset = targetOffset
        this.scrollState.targetClamped = this._isShortOfLayout(
          this.scrollState,
          targetOffset,
        )
        if (keepSmooth) {
          // A smooth retarget travels again, so its intermediate scroll
          // events must not read as an external scroll away from the target.
          this.scrollState.phase = 'smooth'
        } else if (this.scrollState.phase === 'smooth') {
          // The final approach is instant, but the animation can still report.
          this.scrollState.phase = 'smoothFinishing'
          this.remeasureMountedRows()
        } else if (this.scrollState.phase === 'smoothLanded') {
          this.scrollState.phase = 'instant'
        }
        // 'smoothFinishing' stays as it is (its animation may still report)
        // until reconcile sees it at the target; 'instant' stays instant.

        // A clamp retry recorded before this write would write its old
        // target over it.
        this._clampedAdjustment = null
        this._scrollToOffset(targetOffset, {
          behavior: keepSmooth ? 'smooth' : 'auto',
        })
      } else if (
        // A correction moved the element and not the target: a row in
        // another lane, or deltas that cancel out at the target. Nothing
        // else would bring the element back.
        this.scrollState.index != null &&
        this.scrollState.phase === 'instant' &&
        this.pendingWrite === null &&
        this._canWriteScroll()
      ) {
        this._clampedAdjustment = null
        this._scrollToOffset(targetOffset, { behavior: 'auto' })
      }
    }

    // Always reschedule while scrollState is active to guarantee
    // the safety valve timeout runs even if no scroll events fire
    // (e.g. no-op scrollToFn, detached element)
    this.scheduleScrollReconcile()
  }

  private getSize = () => {
    if (!this.options.enabled) {
      this.scrollRect = null
      return 0
    }

    this.scrollRect = this.scrollRect ?? this.options.initialRect

    return this.scrollRect[this.options.horizontal ? 'width' : 'height']
  }

  private getScrollOffset = () => {
    if (!this.options.enabled) {
      this.scrollOffset = null
      return 0
    }

    this.scrollOffset =
      this.scrollOffset ??
      (typeof this.options.initialOffset === 'function'
        ? this.options.initialOffset(this)
        : this.options.initialOffset)

    return this.scrollOffset
  }

  private _measurementOptions: Pick<
    Required<VirtualizerOptions<TScrollElement, TItemElement, TKey>>,
    | 'count'
    | 'paddingStart'
    | 'scrollMargin'
    | 'getItemKey'
    | 'enabled'
    | 'lanes'
    | 'laneAssignmentMode'
    | 'gap'
  > | null = null

  // The same object until one of the options changes.
  private getMeasurementOptions = () => {
    const last = this._measurementOptions
    const {
      count,
      paddingStart,
      scrollMargin,
      getItemKey,
      enabled,
      lanes,
      laneAssignmentMode,
      gap,
    } = this.options
    if (
      last !== null &&
      last.count === count &&
      last.paddingStart === paddingStart &&
      last.scrollMargin === scrollMargin &&
      last.getItemKey === getItemKey &&
      last.enabled === enabled &&
      last.lanes === lanes &&
      last.laneAssignmentMode === laneAssignmentMode &&
      last.gap === gap
    ) {
      return last
    }

    const lanesChanged =
      this.prevLanes !== undefined && this.prevLanes !== lanes

    if (lanesChanged) {
      // Set flag for getMeasurements to handle
      this.lanesChangedFlag = true
    }

    this.prevLanes = lanes
    this.pendingMin = null

    return (this._measurementOptions = {
      count,
      paddingStart,
      scrollMargin,
      getItemKey,
      enabled,
      lanes,
      laneAssignmentMode,
      gap,
    })
  }

  // A 'measured' lane is cached once its item is measured, so it follows the
  // item's key like its size does and stays with it when indexes shift. An
  // 'estimate' lane is picked from estimateSize(index) and stays with the index.
  private laneKey = (index: number, key: TKey): TKey | number =>
    this.options.laneAssignmentMode === 'measured' ? key : index

  private isIndexInRange = (index: number): boolean =>
    index >= 0 && index < this.options.count

  private getMeasurements = memoInPlace(
    {
      options: null as ReturnType<typeof this.getMeasurementOptions> | null,
      itemSizeCacheVersion: 0,
    },
    (last) => {
      const options = this.getMeasurementOptions()
      const itemSizeCacheVersion = this.itemSizeCacheVersion
      if (
        last.options === options &&
        last.itemSizeCacheVersion === itemSizeCacheVersion
      ) {
        return false
      }
      last.options = options
      last.itemSizeCacheVersion = itemSizeCacheVersion
      return true
    },
    (deps): Array<VirtualItem<TKey>> => {
      // It is for the last layout, and would keep that one in memory.
      this._singleLaneRange = null
      const measurementOptions = deps.options!
      const itemSizeCacheVersion = deps.itemSizeCacheVersion
      const {
        count,
        paddingStart,
        scrollMargin,
        getItemKey,
        enabled,
        lanes,
        laneAssignmentMode,
        gap,
      } = measurementOptions
      // Only resizeItem() ran since the last single-lane build: the built
      // offsets plus the pending deltas are the new layout, so shift them
      // instead of rebuilding every item after the first resize. resizeItem()
      // caches the size under the current key, so a resized row whose key
      // changed under the same options needs the rebuild.
      const shiftResizes =
        lanes === 1 &&
        this.pendingResizes.length > 0 &&
        this.canShiftFromPendingResizes() &&
        this.pendingResizes.every(
          ({ index }) =>
            getMeasurementKey(this._singleLaneMeasurements!.items[index]!) ===
            getItemKey(index),
        )
          ? this.pendingResizes
          : null
      this.builtMeasurementOptions = measurementOptions
      this.builtItemSizeCacheVersion = itemSizeCacheVersion
      this.pendingResizes = []
      const itemSizeCache = this.itemSizeCache
      if (!enabled) {
        this.measurementsCache = []
        this._singleLaneMeasurements = null
        this.itemSizeCache.clear()
        this.laneAssignments.clear()
        this.initialMeasurementsCacheApplied = false
        return []
      }

      // Clean up stale lane cache entries when count decreases. 'measured'
      // lanes are kept by key, like the sizes in itemSizeCache.
      if (
        laneAssignmentMode === 'estimate' &&
        this.laneAssignments.size > count
      ) {
        for (const index of this.laneAssignments.keys()) {
          if (typeof index === 'number' && index >= count) {
            this.laneAssignments.delete(index)
          }
        }
      }

      // ✅ Force complete recalculation when lanes change
      if (this.lanesChangedFlag) {
        this.lanesChangedFlag = false // Reset immediately
        this.lanesSettling = true // Start settling period
        this.measurementsCache = []
        this._singleLaneMeasurements = null
        this.itemSizeCache.clear()
        this.laneAssignments.clear() // Clear lane cache for new lane count
        // Force min = 0 on the rebuild
        this.pendingMin = null
      }

      // Don't restore from initialMeasurementsCache during lane changes
      // as it contains stale lane assignments from the previous lane count
      if (
        !this.initialMeasurementsCacheApplied &&
        this.measurementsCache.length === 0 &&
        !this.lanesSettling
      ) {
        this.initialMeasurementsCacheApplied = true
        this.measurementsCache = this.options.initialMeasurementsCache
        this.measurementsCache.forEach((item) => {
          this.itemSizeCache.set(item.key, item.size)
          // Keep the item's lane too: in 'estimate' mode it was picked before
          // this size was known. Skip the 'estimate' first row, which always
          // fills lanes in order, and lanes that don't fit this list or lane
          // count.
          if (
            lanes > 1 &&
            (laneAssignmentMode === 'measured' || item.index >= lanes) &&
            item.index < count &&
            Number.isInteger(item.lane) &&
            item.lane >= 0 &&
            item.lane < lanes &&
            getItemKey(item.index) === item.key
          ) {
            this.laneAssignments.set(
              this.laneKey(item.index, item.key),
              item.lane,
            )
          }
        })
      }

      // During lanes settling, ignore pendingMin to prevent repositioning
      const min = this.lanesSettling ? 0 : (this.pendingMin ?? 0)
      this.pendingMin = null

      // ✅ End settling period when cache is fully built
      if (this.lanesSettling && this.measurementsCache.length === count) {
        this.lanesSettling = false
      }

      // ─── Fast path: single-lane lazy materialization ────────────────────
      // For lanes === 1 (the default and most common case), skip the
      // per-item VirtualItem object allocation. We write start/size pairs
      // into a Float64Array and return a Proxy that builds VirtualItem
      // objects on demand (only the indices a consumer actually reads).
      if (lanes === 1 && shiftResizes) {
        const { flat, items, built } = this._singleLaneMeasurements!
        // Read each resized size the way the rebuild below does, so a size
        // the cache can't use falls back to the estimate there too.
        const indices = Array.from(
          new Set(shiftResizes.map((resize) => resize.index)),
        ).sort((a, b) => a - b)
        const deltas = indices.map((index) => {
          const measured = itemSizeCache.get(getMeasurementKey(items[index]!))
          const size =
            typeof measured === 'number'
              ? measured
              : this.options.estimateSize(index)
          const delta = size - flat[index * 2 + 1]!
          flat[index * 2 + 1] = size
          return delta
        })
        // A start moves by the deltas of the resized items before it.
        let shift = 0
        for (let k = 0; k < indices.length; k++) {
          shift += deltas[k]!
          if (shift === 0) continue
          const end = k + 1 < indices.length ? indices[k + 1]! + 1 : count
          for (let i = indices[k]! + 1; i < end; i++) flat[i * 2]! += shift
        }
        // VirtualItems built from the old offsets go back to their keys. Every
        // view over `items`, the previous ones too, records into `built`.
        let kept = 0
        for (const index of built) {
          if (index < indices[0]!) built[kept++] = index
          else items[index] = getMeasurementKey(items[index]!)
        }
        built.length = kept

        this._singleLaneMeasurements = { flat, items, built }
        const view = createLazyMeasurementsView(items, flat, built)
        this.measurementsCache = view
        return view
      }

      if (lanes === 1) {
        // Reuse flat backing if large enough; else grow (preserving data
        // before `min` to mirror the slice-and-rebuild contract).
        const need = count * 2
        let flat = this._singleLaneMeasurements?.flat
        if (!flat || flat.length < need) {
          const next = new Float64Array(need)
          if (flat && min > 0) next.set(flat.subarray(0, min * 2))
          flat = next
        }

        const items: Array<TKey | VirtualItem<TKey>> =
          min === 0
            ? new Array(count)
            : this._singleLaneMeasurements!.items.slice()

        let runningStart: number
        if (min === 0) {
          runningStart = paddingStart + scrollMargin
        } else {
          // Continue from where we left off
          const prevIdx = min - 1
          runningStart = flat[prevIdx * 2]! + flat[prevIdx * 2 + 1]! + gap
        }

        for (let i = min; i < count; i++) {
          const key = getItemKey(i)
          items[i] = key
          const measuredSize = itemSizeCache.get(key)
          const size =
            typeof measuredSize === 'number'
              ? measuredSize
              : this.options.estimateSize(i)
          flat[i * 2] = runningStart
          flat[i * 2 + 1] = size
          runningStart += size + gap
        }

        const built =
          min === 0
            ? []
            : this._singleLaneMeasurements!.built.filter((index) => index < min)
        this._singleLaneMeasurements = { flat, items, built }
        const view = createLazyMeasurementsView(items, flat, built)
        this.measurementsCache = view
        return view
      }

      const measurements = this.measurementsCache.slice(0, min)

      // ✅ Performance: Track last item index per lane for O(1) lookup
      const laneLastIndex: Array<number | undefined> = new Array(lanes).fill(
        undefined,
      )
      // Running end position of each lane's last item, so the shortest lane
      // can be found with an O(lanes) argmin instead of the old backward walk
      // through `measurements` (getFurthestMeasurement). `filledLanes` tracks
      // how many lanes have at least one item, mirroring the previous
      // "all lanes seen → shortest lane, else i % lanes" branch.
      const laneEnds = new Float64Array(lanes)
      let filledLanes = 0

      // Initialize from existing measurements (before min)
      for (let m = 0; m < min; m++) {
        const item = measurements[m]
        if (item) {
          if (laneLastIndex[item.lane] === undefined) filledLanes++
          laneLastIndex[item.lane] = m
          laneEnds[item.lane] = item.end
        }
      }

      for (let i = min; i < count; i++) {
        const key = getItemKey(i)

        // Check for cached lane assignment
        const laneKey = this.laneKey(i, key)
        const cachedLane = this.laneAssignments.get(laneKey)
        let lane: number
        let start: number

        const shouldCacheLane =
          laneAssignmentMode === 'estimate' || itemSizeCache.has(key)

        if (cachedLane !== undefined && this.options.lanes > 1) {
          // Use cached lane - O(1) lookup for previous item in same lane
          lane = cachedLane
          const prevIndex = laneLastIndex[lane]
          const prevInLane =
            prevIndex !== undefined ? measurements[prevIndex] : undefined
          start = prevInLane
            ? prevInLane.end + gap
            : paddingStart + scrollMargin
        } else if (filledLanes === lanes) {
          // No cache, every lane seeded: place in the shortest lane.
          // Read the running per-lane ends (O(lanes) argmin) instead of the
          // old backward scan. Tie-break on the lane's last-item index to
          // preserve the previous sort-by-(end, index) placement exactly.
          let bestLane = 0
          let bestEnd = laneEnds[0]!
          let bestIdx = laneLastIndex[0]!
          for (let l = 1; l < lanes; l++) {
            const e = laneEnds[l]!
            if (e < bestEnd || (e === bestEnd && laneLastIndex[l]! < bestIdx)) {
              bestLane = l
              bestEnd = e
              bestIdx = laneLastIndex[l]!
            }
          }
          lane = bestLane
          start = bestEnd + gap

          if (shouldCacheLane) {
            this.laneAssignments.set(laneKey, lane)
          }
        } else {
          // No cache and not every lane seeded yet — seed the first empty
          // lane. A 'measured' lane cached by key may have taken another one.
          lane = laneLastIndex.indexOf(undefined)
          start = paddingStart + scrollMargin

          if (shouldCacheLane) {
            this.laneAssignments.set(laneKey, lane)
          }
        }

        const measuredSize = itemSizeCache.get(key)
        const size =
          typeof measuredSize === 'number'
            ? measuredSize
            : this.options.estimateSize(i)

        const end = start + size

        measurements[i] = {
          index: i,
          start,
          size,
          end,
          key,
          lane,
        }

        // ✅ Performance: Update lane's last item index + running end
        if (laneLastIndex[lane] === undefined) filledLanes++
        laneLastIndex[lane] = i
        laneEnds[lane] = end
      }

      this.measurementsCache = measurements
      this.laneLastIndex = laneLastIndex

      return measurements
    },
    {
      key: process.env.NODE_ENV !== 'production' && 'getMeasurements',
      debug: () => this.options.debug,
    },
  )

  private _singleLaneRange: SingleLaneRange | null = null

  calculateRange: MemoizedFunction<
    [Array<VirtualItem<TKey>>, number, number, number, number, number],
    { startIndex: number; endIndex: number } | null
  > = memoInPlace(
    {
      measurements: null as Array<VirtualItem<TKey>> | null,
      outerSize: 0,
      scrollOffset: 0,
      lanes: 0,
      listEnd: 0,
      trailing: 0,
    },
    (last) => {
      const measurements = this.getMeasurements()
      const outerSize = this.getSize()
      const readsInitialOffset = this.scrollOffset === null
      const scrollOffset = this.getScrollOffset()
      const lanes = this.options.lanes
      // scrollOffset is measured in the scroll element and the layout total
      // from the list start, so the list ends scrollMargin further down.
      // An `initialOffset` callback can change the layout (`measure()`), so the
      // measurements are read again after it.
      const listEnd =
        this._getLayoutTotalSize(
          readsInitialOffset ? this.getMeasurements() : measurements,
        ) + this.options.scrollMargin
      const trailing = this._trailing
      if (
        last.measurements === measurements &&
        last.outerSize === outerSize &&
        last.scrollOffset === scrollOffset &&
        last.lanes === lanes &&
        last.listEnd === listEnd &&
        last.trailing === trailing
      ) {
        return false
      }
      last.measurements = measurements
      last.outerSize = outerSize
      last.scrollOffset = scrollOffset
      last.lanes = lanes
      last.listEnd = listEnd
      last.trailing = trailing
      return true
    },
    (deps) => {
      const { outerSize, scrollOffset, lanes, listEnd, trailing } = deps
      const measurements = deps.measurements!
      const singleLane = lanes === 1 ? this._singleLaneMeasurements : null
      const count = (singleLane?.items ?? measurements).length
      if (count === 0 || outerSize === 0) {
        this.range = null
        return null
      }
      // Until the element reports a clamped position (the list shrank, a
      // rubber-band bounce), the offset can sit past the last row, which
      // would leave only that row in the range. The element ends `trailing`
      // past the list where other content follows it, and an offset up to
      // there is where the element is.
      const maxScrollOffset = Math.max(listEnd + trailing - outerSize, 0)
      const offset = Math.min(scrollOffset, maxScrollOffset)
      if (singleLane !== null) {
        // Most scroll events stay within the same rows.
        if (
          !isInSingleLaneRange(
            this._singleLaneRange,
            measurements,
            offset,
            offset + outerSize,
          )
        ) {
          this._singleLaneRange = findSingleLaneRange(
            measurements,
            singleLane.flat,
            count - 1,
            offset,
            offset + outerSize,
          )
        }
        this.range = this._singleLaneRange!.range
      } else {
        this.range = calculateRangeImpl(
          measurements,
          outerSize,
          offset,
          lanes,
          this.laneLastIndex,
        )
      }
      return this.range
    },
    {
      key: process.env.NODE_ENV !== 'production' && 'calculateRange',
      debug: () => this.options.debug,
    },
  )

  getVirtualIndexes: MemoizedFunction<
    [
      (range: Range) => Array<number>,
      number,
      number,
      number | null,
      number | null,
      number,
    ],
    Array<number>
  > = memoInPlace(
    {
      rangeExtractor: null as ((range: Range) => Array<number>) | null,
      overscan: 0,
      count: 0,
      startIndex: null as number | null,
      endIndex: null as number | null,
      lanes: 0,
    },
    (last) => {
      const range = this.calculateRange()
      this._updateNotified(range)
      const startIndex = range ? range.startIndex : null
      const endIndex = range ? range.endIndex : null
      const { rangeExtractor, overscan, count, lanes } = this.options
      if (
        last.rangeExtractor === rangeExtractor &&
        last.overscan === overscan &&
        last.count === count &&
        last.startIndex === startIndex &&
        last.endIndex === endIndex &&
        last.lanes === lanes
      ) {
        return false
      }
      last.rangeExtractor = rangeExtractor
      last.overscan = overscan
      last.count = count
      last.startIndex = startIndex
      last.endIndex = endIndex
      last.lanes = lanes
      return true
    },
    ({ rangeExtractor, overscan, count, startIndex, endIndex, lanes }) => {
      return startIndex === null || endIndex === null
        ? []
        : rangeExtractor!({
            startIndex,
            endIndex,
            overscan,
            count,
            lanes,
          })
    },
    {
      key: process.env.NODE_ENV !== 'production' && 'getVirtualIndexes',
      debug: () => this.options.debug,
    },
  )

  indexFromElement = (node: TItemElement) => {
    const attributeName = this.options.indexAttribute
    const indexStr = node.getAttribute(attributeName)

    if (!indexStr) {
      console.warn(
        `Missing attribute name '${attributeName}={index}' on measured element.`,
      )
      return -1
    }

    return parseInt(indexStr, 10)
  }

  /**
   * Determines if an item at the given index should be measured during smooth scroll.
   * While a smooth scroll travels, only items within a buffer range around the target
   * are measured to prevent items far from the target from pushing it away.
   */
  private shouldMeasureDuringScroll = (index: number): boolean => {
    // No scroll state or not travelling smoothly - always allow measurements
    if (this.scrollState?.phase !== 'smooth') {
      return true
    }

    const scrollIndex =
      this.scrollState.index ??
      this.getVirtualItemForOffset(this.scrollState.lastTargetOffset)?.index

    if (scrollIndex !== undefined && this.range) {
      // Allow measurements within a buffer range around the scroll target
      const bufferSize = Math.max(
        this.options.overscan,
        Math.ceil((this.range.endIndex - this.range.startIndex) / 2),
      )
      const minIndex = Math.max(0, scrollIndex - bufferSize)
      const maxIndex = Math.min(
        this.options.count - 1,
        scrollIndex + bufferSize,
      )
      return index >= minIndex && index <= maxIndex
    }

    return true
  }

  // The rows `shouldMeasureDuringScroll` skipped while a smooth scroll
  // travelled had their only ResizeObserver entry ignored. Observe the
  // mounted rows again once it stops travelling, so each reports its size.
  private remeasureMountedRows = () => {
    this.elementsCache.forEach((node) => {
      this.observer.unobserve(node)
      this.observer.observe(node)
    })
  }

  private dropDisconnected = () => {
    this.elementsCache.forEach((cached, key) => {
      if (!cached.isConnected) {
        this.observer.unobserve(cached)
        this.elementsCache.delete(key)
      }
    })
  }

  measureElement = (node: TItemElement | null) => {
    if (!node) {
      this.dropDisconnected()
      // A framework clears the ref before it detaches the element, so the row
      // that is unmounting is still connected here. A render in a microtask of
      // a ResizeObserver delivery (Vue does this) detaches it before the
      // browser gathers the next observations, and a detached row that is
      // still observed at that point makes the browser report a loop error.
      // Check again once the render is done.
      if (!this._dropQueued) {
        this._dropQueued = true
        queueMicrotask(() => {
          this._dropQueued = false
          this.dropDisconnected()
        })
      }
      return
    }

    // Solid calls the ref before its render effects set the index attribute,
    // and inserts the row after them. Read the index once they have run.
    // A row mounted during a resize delivery is still registered next frame.
    if (!node.isConnected && !node.getAttribute(this.options.indexAttribute)) {
      const delivering = this.observer.isDelivering()
      queueMicrotask(() => {
        if (!node.getAttribute(this.options.indexAttribute)) {
          this.indexFromElement(node)
        } else if (delivering) {
          this.observer.asDelivery(() => this.measureElement(node))
        } else {
          this.measureElement(node)
        }
      })
      return
    }

    const index = this.indexFromElement(node)
    if (!this.isIndexInRange(index)) return

    const key = this.options.getItemKey(index)
    const prevNode = this.elementsCache.get(key)

    if (prevNode !== node) {
      if (prevNode) {
        this.observer.unobserve(prevNode)
      }
      // The node may still be registered under another key: rows were
      // reordered and the framework kept the DOM node but gave it a new index
      // (or getItemKey now returns a different key for its index). Drop the
      // old entry so a later node for that key does not unobserve this one,
      // and unobserve it first so the observe() below delivers a fresh size
      // for the new key instead of being a no-op.
      const prevKey = this.elementKeys.get(node)
      if (prevKey !== undefined && this.elementsCache.get(prevKey) === node) {
        this.elementsCache.delete(prevKey)
        this.observer.unobserve(node)
      }
      this.observer.observe(node)
      this.elementsCache.set(key, node)
      this.elementKeys.set(node, key)
      if (prevKey !== undefined) {
        this._remountedNodes.delete(node)
      } else if (prevNode === undefined && this.itemSizeCache.has(key)) {
        this._remountedNodes.add(node)
      }
    }

    // Sync-measure when idle (initial render) or during programmatic scrolling
    // (scrollToIndex/scrollToOffset) where reconcileScroll needs sizes in the same frame.
    // During normal user scrolling, skip sync measurement — the RO callback handles it async.
    // Skip nodes that aren't attached yet: they have no layout and would be
    // cached as 0. Vue calls function refs during patch, before the parent is
    // inserted. The node is observed above, so the RO reports its size once
    // it's connected.
    if (
      node.isConnected &&
      (!this.isScrolling || this.scrollState) &&
      this.shouldMeasureDuringScroll(index) &&
      // SVG and MathML have no offset size. Let the RO give the first size.
      (this.options.measureElement !== measureElement ||
        (this.options.horizontal ? 'offsetWidth' : 'offsetHeight') in node)
    ) {
      this.resizeItem(index, this.options.measureElement(node, undefined, this))
    }
  }

  // Every resizeItem() since the last getMeasurements() bumped the version
  // once and queued one pending resize. Any other bump (measure(), edge keys
  // change) means the built layout no longer matches itemSizeCache.
  private onlyPendingResizesSinceBuild = (): boolean =>
    this.itemSizeCacheVersion ===
    this.builtItemSizeCacheVersion + this.pendingResizes.length

  // 'estimate' mode caches every item's lane, so a resize moves only the
  // later items of its own lane, and a rebuild keeps every lane as it is.
  private canShiftFromPendingResizes = (): boolean =>
    (this.options.lanes === 1
      ? this._singleLaneMeasurements !== null
      : this.options.laneAssignmentMode === 'estimate') &&
    !this.lanesChangedFlag &&
    !this.lanesSettling &&
    this.getMeasurementOptions() === this.builtMeasurementOptions &&
    this.onlyPendingResizesSinceBuild()

  private callbackItem = (
    index: number,
    key: TKey,
    start: number,
    size: number,
  ): VirtualItem<TKey> => {
    const cached = this.measurementsCache[index]
    if (cached && cached.start === start && cached.size === size) return cached
    return {
      index,
      key,
      start,
      size,
      end: start + size,
      lane: cached?.lane ?? 0,
    }
  }

  resizeItem = (index: number, size: number) => {
    if (!this.isIndexInRange(index)) return

    // Options or the size cache (measure()) can change before the next render
    // rebuilds the measurements. Rebuild so this resize is compared with the
    // current position and estimate, also when deciding whether it needs a
    // scroll correction.
    if (
      this.getMeasurementOptions() !== this.builtMeasurementOptions ||
      !this.onlyPendingResizesSinceBuild()
    ) {
      this.getMeasurements()
    }

    // An earlier entry in this ResizeObserver batch moved `scrollOffset`.
    // Outside a batch its sync notify would have re-rendered and rebuilt the
    // caches read below; rebuild them here so the anchoring check compares
    // this item's current start, not a stale one, against the adjusted
    // offset (#1218). Without a scroll move, the caches are exactly as stale
    // as they were before batching, so skip the rebuild.
    let startShift = 0
    const lane =
      this.options.lanes === 1 ? 0 : (this.measurementsCache[index]?.lane ?? 0)
    // With anchorTo 'end', the at-end check below reads the total size, which
    // used to rebuild the layout for every resized row. A single lane's total
    // moves by exactly the pending deltas, so read it, and this row's current
    // start, from them instead.
    const endFromPending =
      this.options.anchorTo === 'end' &&
      this.options.lanes === 1 &&
      !isSmoothScroll(this.scrollState) &&
      this.canShiftFromPendingResizes()
    let pendingDelta = 0
    if (this._resizeBatch?.sync || endFromPending) {
      if (this.canShiftFromPendingResizes()) {
        for (const resize of this.pendingResizes) {
          if (resize.index < index && resize.lane === lane) {
            startShift += resize.delta
          }
          pendingDelta += resize.delta
        }
      } else {
        this.getMeasurements()
      }
    }

    // Fast field reads. For lanes===1 we read raw start/size from the flat
    // typed array, avoiding a Proxy.get + VirtualItem allocation per call.
    // For lanes>1 we fall back to the cached VirtualItem array.
    let cachedSize: number
    let itemStart: number
    let key: TKey
    const flat = this._singleLaneMeasurements?.flat
    if (this.options.lanes === 1 && flat != null) {
      key = this.options.getItemKey(index)
      itemStart = flat[index * 2]! + startShift
      cachedSize = flat[index * 2 + 1]!
    } else {
      const item = this.measurementsCache[index]
      if (!item) return
      key = item.key
      itemStart = item.start + startShift
      cachedSize = item.size
    }

    const itemSize = this.itemSizeCache.get(key) ?? cachedSize
    const delta = size - itemSize

    if (delta !== 0) {
      const pendingTotalSize = endFromPending
        ? this.singleLaneTotalSize(pendingDelta)
        : undefined
      const wasAtEnd =
        this.options.anchorTo === 'end' &&
        !isSmoothScroll(this.scrollState) &&
        this.getVirtualDistanceFromEnd(pendingTotalSize) <=
          this.options.scrollEndThreshold
      const prevTotalSize = wasAtEnd
        ? (pendingTotalSize ?? this._getLayoutTotalSize())
        : 0
      // Read now: a custom predicate below may rebuild the layout and clear
      // the pending resizes that `pendingDelta` sums.
      const nextTotalSize =
        wasAtEnd && endFromPending
          ? this.singleLaneTotalSize(pendingDelta + delta)
          : undefined
      // Default anchoring predicate (used unless the consumer supplies a
      // custom shouldAdjustScrollPositionOnItemSizeChange).
      const scrollOffset = this.getScrollOffset()
      const isFirstMeasure =
        this._measuringRemount || !this.itemSizeCache.has(key)
      const defaultShouldAdjust = isFirstMeasure
        ? // First measurement: compensate any item whose top sits above the
          // fold — the estimate→actual delta must be corrected regardless of
          // scroll direction, since the whole estimated block was above it.
          // The same holds for a remounted row: the cached size is all the
          // layout had for it while it was out of the range.
          itemStart < scrollOffset
        : // Re-measurement: only compensate an item that is ENTIRELY above the
          // fold. An item that merely *spans* the fold (top above, bottom
          // below — e.g. a streaming chat message growing at its bottom)
          // changes size *below* the anchor point, so shifting scrollTop by the
          // delta would drag the viewport downward on every growth (#1218).
          // Also skip during backward scroll to avoid the "items jump while
          // scrolling up" cascade.
          itemStart + itemSize <= scrollOffset &&
          this.scrollDirection !== 'backward'
      const shouldAdjustScroll =
        !isSmoothScroll(this.scrollState) &&
        (this.shouldAdjustScrollPositionOnItemSizeChange !== undefined
          ? this.shouldAdjustScrollPositionOnItemSizeChange(
              // The callback expects a VirtualItem; build one lazily only
              // when the consumer actually supplied a custom predicate. The
              // cached one is stale once an earlier entry of this batch
              // shifted it, or this row was resized since the last build.
              this.callbackItem(index, key, itemStart, itemSize),
              delta,
              this,
            )
          : defaultShouldAdjust)

      if (this.pendingMin === null || index < this.pendingMin) {
        this.pendingMin = index
      }
      this.itemSizeCache.set(key, size)
      this.itemSizeCacheVersion++
      this.pendingResizes.push({ index, delta, lane })

      // Before a command's read-back, an index or end target is retargeted
      // from fresh measurements by reconcileScroll next frame; an offset
      // target lands where it was written and the delta is not applied.
      let adjustedSync = false
      if (!this._awaitingCommandReadBack()) {
        if (wasAtEnd) {
          adjustedSync = this.applyScrollAdjustment(
            (nextTotalSize ?? this._getLayoutTotalSize()) - prevTotalSize,
          )
        } else if (shouldAdjustScroll) {
          adjustedSync = this.applyScrollAdjustment(delta)
        }
      }

      // When we just moved `scrollTop` to compensate for an above-viewport
      // resize, the grown item transforms must commit in the SAME frame as
      // that write. `applyScrollAdjustment` writes `scrollTop` synchronously
      // inside this ResizeObserver callback, but an async `notify` schedules
      // the transform render for a later commit — so the browser can paint
      // one frame with the new `scrollTop` and the old positions, and the
      // viewport visibly jumps by `delta` before snapping back (#1227). A
      // synchronous notify flushes the render in this same callback, so both
      // land in one paint. When nothing moved (or the write was deferred on
      // iOS), keep the cheaper async notify.
      if (this._resizeBatch) {
        // Inside a ResizeObserver callback: notify once after every entry
        // is measured, synchronously if any of them moved `scrollTop`.
        this._resizeBatch.notify = true
        this._resizeBatch.sync ||= adjustedSync
        return
      }
      this.notify(adjustedSync)
      this._noteClampMax()
      // A consumer that grows the sizer synchronously inside `onChange`
      // (direct DOM updates) may never re-render when the range is
      // unchanged, so retry a clamped write here rather than only in
      // `_willUpdate` (#1266).
      this._flushHoldIfReady(true)
      this._retryClampedAdjustment()
    } else if (!this.options.useCachedMeasurements) {
      // Measured at its estimate. The layout doesn't change, but record the
      // measurement, or a later resize is taken for the first one. A size
      // under useCachedMeasurements is not a measurement.
      if (!this.itemSizeCache.has(key)) this.itemSizeCache.set(key, size)

      // No rebuild will cache its lane either. A single lane has none to
      // cache, and a lane already cached (as always in 'estimate' mode) must
      // not change.
      const laneKey = this.laneKey(index, key)
      if (this.options.lanes > 1 && !this.laneAssignments.has(laneKey)) {
        const item = this.getMeasurements()[index]
        if (item) this.laneAssignments.set(laneKey, item.lane)
      }
    }
  }

  getVirtualItems: MemoizedFunction<
    [Array<number>, Array<VirtualItem<TKey>>, number],
    Array<VirtualItem<TKey>>
  > = memoInPlace(
    {
      indexes: null as Array<number> | null,
      measurements: null as Array<VirtualItem<TKey>> | null,
      hold: 0,
    },
    (last) => {
      const indexes = this.getVirtualIndexes()
      const measurements = this.getMeasurements()
      const hold = this._holdOffset
      if (
        last.indexes === indexes &&
        last.measurements === measurements &&
        last.hold === hold
      ) {
        return false
      }
      last.indexes = indexes
      last.measurements = measurements
      last.hold = hold
      return true
    },
    (deps) => {
      const indexes = deps.indexes!
      const measurements = deps.measurements!
      const hold = deps.hold
      // Items already built are read past the lazy view's Proxy.
      const lazyItems = this._singleLaneMeasurements?.items
      const virtualItems: Array<VirtualItem<TKey>> = []

      for (let k = 0, len = indexes.length; k < len; k++) {
        const i = indexes[k]!
        const lazyItem = lazyItems?.[i]
        const measurement =
          typeof lazyItem === 'object' ? lazyItem : measurements[i]!

        // A held correction is exposed as a shift of every row (see
        // `_holdOffset`); the layout itself is untouched.
        virtualItems.push(
          hold === 0
            ? measurement
            : {
                ...measurement,
                start: measurement.start - hold,
                end: measurement.end - hold,
              },
        )
      }

      return virtualItems
    },
    {
      key: process.env.NODE_ENV !== 'production' && 'getVirtualItems',
      debug: () => this.options.debug,
    },
  )

  getVirtualItemForOffset = (offset: number) => {
    const measurements = this.getMeasurements()
    if (measurements.length === 0) {
      return undefined
    }
    // Same fast-path as calculateRange: read start values directly from the
    // typed array during binary search to skip the Proxy.get materialization
    // per probe.
    const flat = this._singleLaneMeasurements?.flat
    const useFlat = this.options.lanes === 1 && flat != null
    const idx = findNearestBinarySearch(
      0,
      measurements.length - 1,
      useFlat
        ? (i: number) => flat[i * 2]!
        : (i: number) => notUndefined(measurements[i]).start,
      offset,
    )
    return notUndefined(measurements[idx])
  }

  // Record the element's max, in layout coordinates, as one a command's
  // pending instant write may be clamped to (see `lowMaxes` on
  // `pendingWrite`). Called where the sizer can have been committed: after
  // a notify, for a consumer that sizes it in `onChange`, and in
  // `_willUpdate`. The element cannot clamp below its own 0, which is the
  // hold in layout coordinates.
  private _noteClampMax = () => {
    if (!this._awaitingCommandReadBack()) return
    const elementMax = this._elementMaxScrollOffset()
    if (elementMax === null) return
    const write = this.pendingWrite!
    const max = Math.max(elementMax, 0) + this._holdOffset
    if (max >= write.target) return
    const lowMaxes = (write.lowMaxes ??= [])
    if (lowMaxes[lowMaxes.length - 1] !== max) lowMaxes.push(max)
  }

  // The element's scroll range in layout coordinates: while a correction is
  // held the sizer is short by the hold, so the element's own max is too.
  private getMaxScrollOffset = () =>
    (this._elementMaxScrollOffset() ?? 0) + this._holdOffset

  // An element position in layout coordinates: how far the layout position
  // is ahead of the element. The element is `_holdOffset` behind while a
  // correction is held, and a prepend's anchor delta behind from
  // `setOptions` (which moved `scrollOffset` by it) until `_willUpdate`
  // writes or holds it. Writes (`_scrollToOffset`) and the clamp record
  // (`_clampedBy`) deliberately subtract the hold alone, not this whole
  // lead: by the time they run, the anchor delta is already in
  // `scrollOffset`, and writing that layout position is what closes it.
  private _toLayoutOffset = (elementOffset: number) => {
    let offset = elementOffset + this._holdOffset
    if (this.pendingScrollAnchor?.kind === 'anchor') {
      offset += this.pendingScrollAnchor.delta
    }
    return offset
  }

  private _readTrailing = (elementMax: number | null) => {
    if (elementMax === null) return
    const trailing = elementMax + this.getSize() - this._drawnListEnd
    this._trailing = trailing > 0 ? trailing : 0
  }

  // The element's own scroll range, or null where it cannot be read (no
  // element, or a bare test double without `scrollHeight` / `document`).
  private _elementMaxScrollOffset = (): number | null => {
    const el = this.scrollElement
    if (el === null) return null
    if ('scrollHeight' in el) {
      return this.options.horizontal
        ? el.scrollWidth - el.clientWidth
        : el.scrollHeight - el.clientHeight
    }
    if ('document' in el) {
      const doc = el.document.documentElement
      return this.options.horizontal
        ? doc.scrollWidth - el.innerWidth
        : doc.scrollHeight - el.innerHeight
    }
    return null
  }

  // Stop a running fling, then call `done`: the momentum does not survive
  // the element losing its overflow for a frame. Hidden and restored within
  // one task, iOS never sees the change and the fling carries on (27.0.1
  // iPhone); hidden for two frames, it stops at once, there and in Chrome on
  // Android. Nothing moves on screen. A second call while one is in progress
  // waits for the same frames. The app's inline value comes back, unless the
  // app set a new one meanwhile; `done` is then not called.
  private _momentumStop: { restore: () => boolean; done: () => void } | null =
    null
  private _stopMomentum = (done: () => void) => {
    const el = this.scrollElement
    const win = this.targetWindow
    if (el === null || win === null) return
    const scroller = (
      'document' in el ? el.document.scrollingElement : el
    ) as HTMLElement | null
    // A test double may have no style to change.
    if (!scroller?.style) return
    if (this._momentumStop) {
      this._momentumStop.done = done
      return
    }
    const { style } = scroller
    const property = this.options.horizontal ? 'overflow-x' : 'overflow-y'
    const value = style.getPropertyValue(property)
    const priority = style.getPropertyPriority(property)
    const crossSize = () =>
      this.options.horizontal ? scroller.clientHeight : scroller.clientWidth
    const crossSizeBefore = crossSize()
    style.setProperty(property, 'hidden', 'important')
    // A classic scrollbar takes layout space, so hiding it would reflow the
    // content for two frames (a touchscreen laptop). Put it back before
    // anything paints and leave the command to the tail, as without a style.
    if (crossSize() !== crossSizeBefore) {
      style.setProperty(property, value, priority)
      return
    }
    const stop = {
      // False when the app replaced the hidden value: the fling may not
      // have stopped.
      restore: () => {
        if (
          style.getPropertyValue(property) !== 'hidden' ||
          style.getPropertyPriority(property) !== 'important'
        ) {
          return false
        }
        style.setProperty(property, value, priority)
        return true
      },
      done,
    }
    this._momentumStop = stop
    win.requestAnimationFrame(() =>
      win.requestAnimationFrame(() => {
        // Already restored by `cleanup`, which also drops its command.
        if (this._momentumStop !== stop) return
        this._momentumStop = null
        // The command waits for the tail, as without the stop.
        if (stop.restore()) stop.done()
      }),
    )
  }

  // The layout fits the viewport and the element has no scroll range: its
  // one position is 0, and no scroll event will ever report another.
  private _isUnscrollable = () => {
    const layoutMax =
      this._getLayoutTotalSize() + this.options.scrollMargin - this.getSize()
    if (layoutMax > 0) return false
    // The range read below is the committed sizer's only if the adapter drew
    // this layout. An adapter that calls `_willUpdate` before it draws (Solid
    // in `onChange`, Vue and Lit from `setOptions`) still has the old sizer,
    // and other content after the list can give the new one a range.
    if (
      this._drawnListEnd !==
      Math.max(this._getLayoutTotalSize() - this._holdOffset, 0) +
        this.options.scrollMargin
    ) {
      return false
    }
    const elementMax = this._elementMaxScrollOffset()
    return elementMax !== null && elementMax <= 0.5
  }

  // A compensation write past the element's current max (the sizer has not
  // grown yet) is clamped by the browser; record it for the retry (#1258).
  private _clampedBy = (target: number) => {
    const elementMax = this._elementMaxScrollOffset()
    if (elementMax === null) return null
    const maxAtWrite = elementMax + this._holdOffset
    return target > maxAtWrite + 0.5 ? { target, maxAtWrite } : null
  }

  private getVirtualDistanceFromEnd = (
    totalSize = this._getLayoutTotalSize(),
  ) => {
    // `_getLayoutTotalSize()` measures the sizer, which starts `scrollMargin`
    // into the scroll content, while `getScrollOffset()` is measured from the
    // top of that content. Lift the total into the element's space before
    // subtracting, or the viewport reads `scrollMargin` px closer to the end
    // than it is and `getDistanceFromEnd()` disagrees by that much.
    return Math.max(
      totalSize +
        this.options.scrollMargin -
        this.getSize() -
        this.getScrollOffset(),
      0,
    )
  }

  getDistanceFromEnd = () => {
    return Math.max(this.getMaxScrollOffset() - this.getScrollOffset(), 0)
  }

  isAtEnd = (threshold = this.options.scrollEndThreshold) => {
    return this.getDistanceFromEnd() <= threshold
  }

  // The offset an alignment asks for before the sizer clamps it, and the
  // offset written.
  private _getAlignedOffset = (
    toOffset: number,
    align: ScrollAlignment,
    itemSize = 0,
  ) => {
    const size = this.getSize()

    if (align === 'auto') {
      align = toOffset >= this.getScrollOffset() + size ? 'end' : 'start'
    }

    if (align === 'center') {
      // When aligning to a particular item (e.g. with scrollToIndex),
      // adjust offset by the size of the item to center on the item
      toOffset += (itemSize - size) / 2
    } else if (align === 'end') {
      toOffset -= size
    }

    const maxOffset = this.getMaxScrollOffset()

    return {
      offset: Math.max(Math.min(maxOffset, toOffset), 0),
      natural: toOffset,
    }
  }

  getOffsetForAlignment = (
    toOffset: number,
    align: ScrollAlignment,
    itemSize = 0,
  ) => {
    if (!this.scrollElement) return 0
    return this._getAlignedOffset(toOffset, align, itemSize).offset
  }

  // The edge of the viewport an item is past, which is the edge `auto`
  // brings it to. None for an item in view, or one that fills the viewport.
  private getAutoEdge(index: number) {
    const item =
      this.getMeasurements()[
        Math.max(0, Math.min(index, this.options.count - 1))
      ]
    if (!item) return
    const size = this.getSize()
    const scrollOffset = this.getScrollOffset()
    const viewStart = scrollOffset + this.options.scrollPaddingStart
    const viewEnd = scrollOffset + size - this.options.scrollPaddingEnd
    // Like `scrollIntoView({ block: 'nearest' })`, an item larger than the
    // viewport stays where it is when it fills it.
    const isLarger = size > 0 && item.size > viewEnd - viewStart
    if (isLarger && item.start <= viewStart && item.end >= viewEnd) return
    if (item.end >= viewEnd) return 'end'
    if (item.start <= viewStart) return 'start'
    return
  }

  getOffsetForIndex = (index: number, align: ScrollAlignment = 'auto') => {
    const target = this._getOffsetForIndex(index, align)
    return target ? ([target.offset, target.align] as const) : undefined
  }

  // `autoEdge`: the edge an in-flight `auto` command brings the item to (see
  // `ScrollState`), in place of the one the current position gives. `natural`
  // is the alignment target before the sizer clamps it.
  private _getOffsetForIndex(
    index: number,
    align: ScrollAlignment,
    autoEdge = align === 'auto' ? this.getAutoEdge(index) : undefined,
  ): { offset: number; align: ScrollAlignment; natural: number } | undefined {
    index = Math.max(0, Math.min(index, this.options.count - 1))

    const size = this.getSize()
    const scrollOffset = this.getScrollOffset()

    // Not `measurementsCache`: that field is only rebuilt by getMeasurements,
    // so it lags a size change until the next render reads the items.
    const item = this.getMeasurements()[index]
    if (!item) return

    if (align === 'auto') {
      if (autoEdge === undefined) {
        return { offset: scrollOffset, align, natural: scrollOffset }
      }
      // An item larger than the viewport shows its start.
      const fits =
        size <= 0 ||
        item.size <=
          size - this.options.scrollPaddingStart - this.options.scrollPaddingEnd
      align = autoEdge === 'end' && fits ? 'end' : 'start'
    }

    // For the last item with 'end' alignment, use browser's actual max scroll
    // to account for borders/padding that aren't in our measurements (#1001),
    // but swap paddingEnd for scrollPaddingEnd so the last item lands where
    // any other end-aligned item would instead of overshooting past it (#1257).
    if (align === 'end' && index === this.options.count - 1) {
      const maxOffset = this.getMaxScrollOffset()
      const {
        lanes,
        paddingEnd,
        scrollMargin,
        scrollPaddingStart,
        scrollPaddingEnd,
      } = this.options
      const ownEnd = item.end + scrollPaddingEnd - size
      let toOffset = maxOffset - paddingEnd + scrollPaddingEnd
      // If the tallest lane would push the last item above the viewport,
      // subtract only the difference between lane ends, keeping DOM padding.
      if (
        lanes > 1 &&
        Math.min(toOffset, maxOffset) + scrollPaddingStart > item.start
      ) {
        const tallestEnd =
          this._getLayoutTotalSize() + scrollMargin - paddingEnd
        // Never past the item's own end alignment, even before the DOM
        // height catches up with a resize.
        toOffset = Math.max(toOffset - (tallestEnd - item.end), ownEnd)
      }
      toOffset = Math.min(toOffset, maxOffset)
      // The DOM max also counts content after the list, like a footer. If
      // it would leave the item wholly above the viewport, the extra is not
      // unmeasured borders or padding: align to the item's own end (#1459).
      if (toOffset + scrollPaddingStart >= item.end) toOffset = ownEnd
      return {
        offset: Math.max(Math.min(toOffset, maxOffset), 0),
        align,
        natural: ownEnd,
      }
    }

    const { scrollPaddingStart, scrollPaddingEnd } = this.options
    // Center in the area the scroll paddings leave free, like CSS
    // `scroll-padding`, so a sticky header or footer does not push the item
    // off center. When they leave none, the center goes to the start padding.
    const freeSize = Math.max(size - scrollPaddingStart - scrollPaddingEnd, 0)
    const toOffset =
      align === 'end'
        ? item.end + scrollPaddingEnd
        : align === 'center'
          ? item.start - scrollPaddingStart + (size - freeSize) / 2
          : item.start - scrollPaddingStart

    if (!this.scrollElement) return { offset: 0, align, natural: 0 }
    return {
      ...this._getAlignedOffset(toOffset, align, item.size),
      align,
    }
  }

  private _isShortOfLayout = (
    target: Pick<ScrollState, 'index' | 'align' | 'autoEdge' | 'toEnd'>,
    offset: number,
  ) => {
    if (target.index == null || target.toEnd) return false
    if (this._elementMaxScrollOffset() === null) return false
    const info = this._getOffsetForIndex(
      target.index,
      target.align,
      target.autoEdge,
    )
    if (info === undefined) return false
    const layoutMax = Math.max(
      this._getLayoutTotalSize() + this.options.scrollMargin - this.getSize(),
      0,
    )
    return offset < Math.min(info.natural, layoutMax) - 1
  }

  scrollToOffset = (
    toOffset: number,
    {
      align = 'start',
      behavior = 'auto',
      onSettled,
    }: ScrollToOffsetOptions = {},
  ) => {
    this._startScroll(
      { index: null, align },
      this.getOffsetForAlignment(toOffset, align),
      behavior,
      'absolute',
      onSettled,
    )
  }

  scrollToIndex = (
    index: number,
    {
      align: initialAlign = 'auto',
      behavior = 'auto',
      onSettled,
    }: ScrollToIndexOptions = {},
  ) => {
    index = Math.max(0, Math.min(index, this.options.count - 1))

    const offsetInfo = this.getOffsetForIndex(index, initialAlign)
    // No target (an empty list), so nothing is written.
    if (!offsetInfo) {
      if (onSettled) queueMicrotask(() => onSettled(false))
      return
    }
    const [offset] = offsetInfo
    const autoEdge =
      initialAlign === 'auto' ? this.getAutoEdge(index) : undefined

    this._startScroll(
      { index, align: initialAlign, autoEdge },
      offset,
      behavior,
      'absolute',
      onSettled,
    )
  }

  scrollBy = (
    delta: number,
    { behavior = 'auto', onSettled }: ScrollToOffsetOptions = {},
  ) => {
    // Build on a position we just wrote even before its scroll event arrives.
    // Clamp: a write past either edge that leaves the element where it was
    // fires no scroll event, so nothing would clear an unreachable offset.
    const offset = this.getOffsetForAlignment(
      (this.getCommandWrittenOffset() ?? this.getScrollOffset()) + delta,
      'start',
    )

    this._startScroll(
      { index: null, align: 'start' },
      offset,
      behavior,
      'relative',
      onSettled,
    )
  }

  scrollToEnd = ({ behavior = 'auto', onSettled }: ScrollToEndOptions = {}) => {
    if (this.options.count > 0) {
      // Target the browser's max scroll rather than the last item's end-align
      // offset, so paddingEnd is included and isAtEnd() holds afterwards.
      this._startScroll(
        { index: this.options.count - 1, align: 'end', toEnd: true },
        Math.max(this.getMaxScrollOffset(), 0),
        behavior,
        'absolute',
        onSettled,
      )
      return
    }

    // No last item to aim at, so an offset command. Still an end command:
    // a follow on append takes it over along with its `onSettled`, and reconcile
    // aims it at the last item if rows arrive without one.
    this._startScroll(
      { index: null, align: 'start', toEnd: true },
      this.getOffsetForAlignment(
        Math.max(this.getTotalSize() - this.getSize(), 0),
        'start',
      ),
      behavior,
      'absolute',
      onSettled,
    )
  }

  // Every scroll command starts here: it becomes the in-flight command,
  // writes its first target and leaves reconcile to retarget and retire it.
  //
  // Targets are layout offsets. A correction held for the wheel is written
  // before the command (below). One held for a touch or a bounce is not
  // dropped by a command: the write lands the element `_holdOffset` short
  // of the target, under the rows exposed shifted by the same amount, and
  // the flush moves both together once a write is possible. Unless the
  // target is less than the hold (below).
  //
  // An index or end target that is already at its offset starts a smooth
  // scroll as landed; an offset target never does, so its first scroll
  // event is read as the user's (see the scroll handler in `_willUpdate`).
  private _startScroll(
    target: Pick<ScrollState, 'index' | 'align' | 'toEnd' | 'autoEdge'>,
    offset: number,
    behavior: ScrollBehavior,
    kind: 'absolute' | 'relative',
    onSettled?: (reached: boolean) => void,
  ) {
    // The command takes over from the wheel: end the wheel hold and write
    // what it held first. The command is written `_holdOffset` short of its
    // target, so under a hold larger than the target the element clamps at
    // 0, the command never sees its target and the flush after it writes
    // the old position. The command this one replaces must not keep the
    // hold back (`_flushHoldIfReady` waits for a smooth one).
    if (this._wheelTimer !== null && this.targetWindow) {
      this.targetWindow.clearTimeout(this._wheelTimer)
      this._wheelTimer = null
      this.scrollState = null
      this._flushHoldIfReady(true)
    }
    // A new explicit command supersedes layout-driven work queued before it.
    // Clear both before any iOS deferral so a later commit/retry cannot
    // overwrite the user's newer scroll intent.
    this.pendingScrollAnchor = null
    this._clampedAdjustment = null

    const tail = this._iosGesture.tail()
    if (kind === 'absolute' && tail !== null) {
      if (tail === 'fling' && momentumOverridesWrites()) {
        // A write now would not end the fling: on iOS 27 it shows for one
        // frame and the fling carries on along its own path (#1307, step 3);
        // in Chrome on Android the fling carries on from the written
        // position. The command would be lost or overshot. Stop the fling
        // and write two frames later. Otherwise (no style to change, a
        // classic scrollbar, a finger down, a bounce) the tail stays open and
        // the command is written when it closes, ~150ms after the last
        // fling frame. The user taking over before the write (a drag, a
        // second flick, a finger stopping the fling) cancels the command
        // (see the scroll handler and `onTailClosed`). A relative command
        // (`scrollBy`) is not postponed: its target is taken from the
        // position at the call, which the fling leaves behind either way.
        this._stopMomentum(() => {
          const state = this.scrollState
          if (
            state?.phase !== 'queued' ||
            // A finger came down: it owns the scroll until it lifts.
            this._iosGesture.tail() !== 'fling' ||
            // In a bounce WebKit can drop the write (#1287): the tail
            // decides, as without the stop. (Not `flingCaught`: our stop
            // also ends the fling at speed, so a slow frame would read as
            // a catch and the tail would drop the command.)
            this._reportedOverscroll
          ) {
            return
          }
          this._iosGesture.end()
          this._flushHoldIfReady(true)
          this._writeAwaitingCommand()
        })
        this.scrollState = {
          ...target,
          startedAt: this.now(),
          lastTargetOffset: offset,
          targetClamped: this._isShortOfLayout(target, offset),
          stableFrames: 0,
          phase: 'queued',
          behavior,
          samples: [],
          onSettled,
        }
        this.scheduleScrollReconcile()
        return
      }
      // The command takes over the scroll, so close the tail: the landing's
      // corrections then apply before paint, even for a command issued from
      // a tap handler inside the tail (#1250). On iOS 26 and earlier the
      // write stops the momentum. With a finger down the user owns the
      // scroll: leave it.
      this._iosGesture.end()
    }
    // A target less than the hold is out of the element's reach: written
    // the hold short, the write clamps at the element's 0, and the read-back
    // looks like a scroll away from the target (#1405). Write the hold first
    // where a write is possible now (the command has closed a tap's tail),
    // as for the wheel above. Its clamp retry would write over the command.
    // The target was clamped to a max that included the hold; a consumer
    // that commits the sizer after the notify leaves the element its old
    // max, so clamp it again, as for a command issued now. Reconcile
    // retargets an index or end target once the sizer grows.
    if (offset < this._holdOffset && this._canWriteScroll()) {
      this.scrollState = null
      this._flushHoldIfReady(true)
      this._clampedAdjustment = null
      offset = Math.min(offset, Math.max(this.getMaxScrollOffset(), 0))
    }
    this.scrollState = {
      ...target,
      startedAt: this.now(),
      lastTargetOffset: offset,
      targetClamped: this._isShortOfLayout(target, offset),
      stableFrames: 0,
      behavior,
      phase: initialScrollPhase(
        behavior,
        target.index != null && approxEqual(offset, this.getScrollOffset()),
      ),
      onSettled,
    }
    this._scrollToOffset(offset, { behavior })
    this.scheduleScrollReconcile()
  }

  // Drops the target of an in-flight scrollToIndex / scrollToOffset /
  // scrollBy / scrollToEnd so a user gesture can take over the viewport.
  // The scroll position is left untouched: writing it would stop iOS
  // momentum, and a real gesture already interrupts a native smooth scroll.
  cancelScroll = () => {
    if (this.rafId != null && this.targetWindow) {
      this.targetWindow.cancelAnimationFrame(this.rafId)
      this.rafId = null
    }
    this.scrollState = null
  }

  // The size the consumer gives the container: the layout's total, short by
  // a held correction so the rows exposed shifted by it still fill it (see
  // `_holdOffset`).
  getTotalSize = () => {
    const total = Math.max(this._getLayoutTotalSize() - this._holdOffset, 0)
    this._drawnListEnd = total + this.options.scrollMargin
    return total
  }

  // The built single-lane item at `offset` once the pending resizes apply,
  // with its built key, read without rebuilding the layout.
  private pendingItemForOffset = (offset: number) => {
    const { flat, items } = this._singleLaneMeasurements!
    const start = (index: number) => {
      let shifted = flat[index * 2]!
      for (const resize of this.pendingResizes) {
        if (resize.index < index) shifted += resize.delta
      }
      return shifted
    }
    let index = findNearestBinarySearch(
      0,
      this.options.count - 1,
      start,
      offset,
    )
    // Past rows with no height at the offset (see the anchor in setOptions).
    while (
      index + 1 < this.options.count &&
      start(index + 1) === start(index)
    ) {
      index++
    }
    return {
      key: getMeasurementKey(items[index]!),
      start: start(index),
      index,
    }
  }

  // `_getLayoutTotalSize()` of the built single-lane layout once resizes
  // adding up to `pendingDelta` apply, without rebuilding it.
  private singleLaneTotalSize = (pendingDelta: number) => {
    const flat = this._singleLaneMeasurements!.flat
    const last = this.options.count - 1
    return Math.max(
      flat[last * 2]! +
        flat[last * 2 + 1]! +
        pendingDelta -
        this.options.scrollMargin +
        this.options.paddingEnd,
      0,
    )
  }

  private _getLayoutTotalSize = (measurements = this.getMeasurements()) => {
    const singleLane =
      this.options.lanes === 1 ? this._singleLaneMeasurements : null
    const count = (singleLane?.items ?? measurements).length

    let end: number
    // If there are no measurements, include the scroll origin and start padding
    // If there is only one lane, use the last measurement's end
    // Otherwise find the maximum end value among all measurements
    if (count === 0) {
      end = this.options.scrollMargin + this.options.paddingStart
    } else if (this.options.lanes === 1) {
      // Fast path: read last item's end directly from the flat typed array
      // when available; avoids a Proxy.get + VirtualItem materialization
      // just to call getTotalSize (which React renders trigger every commit).
      const lastIdx = count - 1
      const flat = singleLane?.flat
      if (flat != null) {
        end = flat[lastIdx * 2]! + flat[lastIdx * 2 + 1]!
      } else {
        end = measurements[lastIdx]?.end ?? 0
      }
    } else {
      // Each lane's last item ends lowest in that lane.
      end = -Infinity
      for (const index of this.laneLastIndex) {
        if (index !== undefined) end = Math.max(end, measurements[index]!.end)
      }
    }

    return Math.max(
      end - this.options.scrollMargin + this.options.paddingEnd,
      0,
    )
  }

  /**
   * Returns a snapshot of currently-measured items suitable for round-
   * tripping through state storage (sessionStorage, history, etc.) and
   * passing back as `initialMeasurementsCache` on remount. Pair with the
   * current `scrollOffset` to restore exact scroll position after navigation.
   *
   * Only items the consumer has actually rendered (and thus measured) appear
   * in the snapshot; unmeasured items will fall back to `estimateSize` on
   * restore. Returns an empty array if no items have been measured.
   */
  takeSnapshot = (): Array<VirtualItem<TKey>> => {
    const snapshot: Array<VirtualItem<TKey>> = []
    if (this.itemSizeCache.size === 0) return snapshot
    // Iterate measurementsCache only for indices whose key is in itemSizeCache
    // (i.e., have been measured). We build VirtualItem objects with the
    // current start/size/end so they can be persisted as plain data.
    const m = this.getMeasurements()
    // Check keys on the lazy path without reading the view: each read
    // builds and keeps a VirtualItem, so walking it would build all of them.
    const lazyItems =
      this.options.lanes === 1 ? this._singleLaneMeasurements?.items : null
    for (let i = 0; i < m.length; i++) {
      const key = lazyItems ? getMeasurementKey(lazyItems[i]!) : m[i]!.key
      if (this.itemSizeCache.has(key)) {
        const item = m[i]!
        snapshot.push({
          index: item.index,
          key: item.key,
          start: item.start,
          size: item.size,
          end: item.end,
          lane: item.lane,
        })
      }
    }
    return snapshot
  }

  private _scrollToOffset = (
    offset: number,
    {
      adjustments,
      behavior,
    }: { adjustments?: number; behavior?: ScrollBehavior } = {},
  ) => {
    const write = {
      target: offset + (adjustments ?? 0),
      smooth: behavior === 'smooth',
    }
    this.pendingWrite = write
    // The element sits `_holdOffset` behind the layout while a correction
    // is held; `target` and the read-back stay in layout coordinates.
    this.options.scrollToFn(
      offset - this._holdOffset,
      { behavior, adjustments },
      this,
    )
    // Where the write left the element: clamped, ignored, or not landed yet.
    const seen = this._readElementOffset()
    if (seen !== null) this._lastSeenOffset = seen
    return write
  }

  // Where the in-flight command's last instant write put the element, until
  // its scroll event arrives; the rows on screen are still the ones rendered
  // for the old `scrollOffset`. Null after a smooth write (the element is
  // somewhere on the way) and without a command, so a write the browser
  // ignored (no read-back) does not outlive its command.
  private getCommandWrittenOffset = () =>
    this.scrollState !== null &&
    this.pendingWrite !== null &&
    !this.pendingWrite.smooth
      ? this.pendingWrite.target
      : null

  // A scroll command (or reconcile) wrote a new position that neither a
  // scroll event nor an eager update has reflected in `scrollOffset` yet.
  // The rows on screen were rendered for the old position, so "above the
  // viewport" means nothing against either offset: a correction decided now
  // would be written over the command. Compensation writes and the prepend
  // anchor sync update `scrollOffset` eagerly, and the hold's flush writes
  // exactly `scrollOffset`, so none of them count. Under a dragging finger
  // iOS ignores the write, so no read-back will come and the hold takes the
  // correction instead.
  private _awaitingCommandReadBack = () => {
    const writtenOffset = this.getCommandWrittenOffset()
    return (
      !(isIOSWebKit() && this._iosGesture.dragging()) &&
      writtenOffset !== null &&
      !approxEqual(writtenOffset, this.getScrollOffset())
    )
  }

  // An offset target (scrollToOffset, scrollBy) is a layout position. A
  // correction for content above the viewport moves the viewport's layout
  // position by `delta`, and the target moves with it, so reconcile sees the
  // command reached rather than waiting for a position it can never see
  // (#1307, step 5). Index and end targets are recomputed from the layout.
  private _followOffsetTarget = (delta: number) => {
    if (this.scrollState !== null && this.scrollState.index == null) {
      this.scrollState.lastTargetOffset += delta
    }
  }

  // Whether a command had landed where a prepend's anchor (`delta`, already
  // in `getScrollOffset()`) found the viewport: it has written (a `queued`
  // command has not, wherever the fling is), and reconcile has seen it at
  // its target or the viewport is where it last wrote. A correction since
  // then can have moved the viewport and the target together.
  private _landedBeforeAnchor = (state: ScrollState, delta: number) =>
    state.phase !== 'queued' &&
    (state.stableFrames > 0 ||
      approxEqual(this.getScrollOffset() - delta, state.lastTargetOffset))

  // A prepend's anchor moves the viewport with the rows it shows. An offset
  // target moves with it. An index command that had landed is done: the
  // reader stays on the rows it was aimed at, and its index now names
  // others; one clamped short of its target reports that it was not reached.
  // An end target is still the end.
  private _followAnchor = (delta: number) => {
    this._followOffsetTarget(delta)
    const state = this.scrollState
    if (
      state?.index != null &&
      !state.toEnd &&
      this._landedBeforeAnchor(state, delta)
    ) {
      state.reached = !state.targetClamped
      this.scrollState = null
    }
  }

  measure = ({ keepMeasured = false }: { keepMeasured?: boolean } = {}) => {
    // Reset pendingMin so the next getMeasurements rebuilds from index 0.
    // Without this, a prior resizeItem() that left pendingMin > 0 would
    // cause the rebuild to preserve stale items before that index.
    this.pendingMin = null
    // keepMeasured: only the estimate changed, so measured sizes and lanes
    // stay; unmeasured items read the current estimateSize on the rebuild.
    if (!keepMeasured) {
      this.itemSizeCache.clear()
      this.laneAssignments.clear() // Clear lane cache for full re-layout
    }
    this.itemSizeCacheVersion++
    this.notify(false)
  }
}

const findNearestBinarySearch = (
  low: number,
  high: number,
  getCurrentValue: (i: number) => number,
  value: number,
) => {
  while (low <= high) {
    const middle = ((low + high) / 2) | 0
    const currentValue = getCurrentValue(middle)

    if (currentValue < value) {
      low = middle + 1
    } else if (currentValue > value) {
      high = middle - 1
    } else {
      return middle
    }
  }

  if (low > 0) {
    return low - 1
  } else {
    return 0
  }
}

// A single-lane range, with the scroll offsets that give the same one.
type SingleLaneRange = {
  measurements: Array<VirtualItem>
  range: { startIndex: number; endIndex: number }
  // The offset is between these two, both exclusive.
  offsetAfter: number
  offsetBefore: number
  // The viewport ends after `limitAfter`, and at most at `limitMax`.
  limitAfter: number
  limitMax: number
}

// Whether `findSingleLaneRange` would find the same range again. An offset
// between the same two starts the search read takes every turn the search took,
// so this holds whatever order the starts are in (a negative gap, rows with no
// height).
const isInSingleLaneRange = (
  last: SingleLaneRange | null,
  measurements: Array<VirtualItem>,
  offset: number,
  limit: number,
) =>
  last !== null &&
  last.measurements === measurements &&
  offset > last.offsetAfter &&
  offset < last.offsetBefore &&
  limit > last.limitAfter &&
  limit <= last.limitMax

// Single-lane hot path. Reads start/size directly from the Float64Array at
// stride 2: no closures, no Proxy traps.
function findSingleLaneRange(
  measurements: Array<VirtualItem>,
  flat: Float64Array,
  lastIndex: number,
  offset: number,
  limit: number,
): SingleLaneRange {
  let low = 0
  let high = lastIndex
  let offsetAfter = -Infinity
  let offsetBefore = Infinity
  let startIndex = -1
  while (low <= high) {
    const middle = ((low + high) / 2) | 0
    const start = flat[middle * 2]!

    if (start < offset) {
      low = middle + 1
      if (start > offsetAfter) offsetAfter = start
    } else if (start > offset) {
      high = middle - 1
      if (start < offsetBefore) offsetBefore = start
    } else {
      // Exactly on a start: another offset takes another turn here.
      startIndex = middle
      offsetAfter = offsetBefore = offset
      break
    }
  }
  if (startIndex < 0) startIndex = low > 0 ? low - 1 : 0

  let endIndex = startIndex
  let limitAfter = -Infinity
  let end = flat[endIndex * 2]! + flat[endIndex * 2 + 1]!
  while (endIndex < lastIndex && end < limit) {
    if (end > limitAfter) limitAfter = end
    endIndex++
    end = flat[endIndex * 2]! + flat[endIndex * 2 + 1]!
  }

  return {
    measurements,
    range: { startIndex, endIndex },
    offsetAfter,
    offsetBefore,
    limitAfter,
    limitMax: endIndex < lastIndex ? end : Infinity,
  }
}

function calculateRangeImpl(
  measurements: Array<VirtualItem>,
  outerSize: number,
  scrollOffset: number,
  lanes: number,
  laneLastIndex: Array<number | undefined>,
) {
  const lastIndex = measurements.length - 1

  // handle case when item count is less than or equal to lanes
  if (measurements.length <= lanes) {
    return { startIndex: 0, endIndex: lastIndex }
  }

  // lanes > 1, or no flat array: closure-based reads.
  const getStart = (index: number) => measurements[index]!.start
  let startIndex = findNearestBinarySearch(0, lastIndex, getStart, scrollOffset)
  let endIndex = startIndex

  if (lanes === 1) {
    while (
      endIndex < lastIndex &&
      measurements[endIndex]!.end < scrollOffset + outerSize
    ) {
      endIndex++
    }
  } else if (lanes > 1) {
    // Expand forward until we include the visible items from all lanes
    // which are closer to the end of the virtualizer window. A lane whose
    // last item is behind endIndex has nothing more to add.
    const endPerLane = Array(lanes).fill(0)
    while (
      endIndex < lastIndex &&
      endPerLane.some(
        (pos, lane) =>
          pos < scrollOffset + outerSize &&
          (laneLastIndex[lane] ?? -1) >= endIndex,
      )
    ) {
      const item = measurements[endIndex]!
      endPerLane[item.lane] = item.end
      endIndex++
    }

    // Expand backward until we include all lanes' visible items
    // closer to the top
    const startPerLane = Array(lanes).fill(scrollOffset + outerSize)
    while (startIndex >= 0 && startPerLane.some((pos) => pos >= scrollOffset)) {
      const item = measurements[startIndex]!
      startPerLane[item.lane] = item.start
      startIndex--
    }

    // Align startIndex to the beginning of its lane
    startIndex = Math.max(0, startIndex - (startIndex % lanes))
    // Align endIndex to the end of its lane
    endIndex = Math.min(lastIndex, endIndex + (lanes - 1 - (endIndex % lanes)))
  }

  return { startIndex, endIndex }
}
