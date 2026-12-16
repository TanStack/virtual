// Shared scenario definitions used by every library page + the Playwright runner.
// JSON-serializable so the runner can pass them as JS args via page.evaluate().

import { LIB_SCENARIO_EXCLUSIONS as LIB_SCENARIO_EXCLUSIONS_RAW } from './libScenarioExclusions.mjs'

export type LibraryName =
  | 'tanstack'
  | 'tanstack-direct'
  | 'tanstack-rac'
  | 'virtua'
  | 'virtuoso'
  | 'window'
  | 'rac'
  | 'rac-listbox'

/** Scenarios skipped for specific libraries (e.g. non-virtualized RAC at 100k). */
export const LIB_SCENARIO_EXCLUSIONS: Partial<
  Record<LibraryName, ReadonlyArray<string>>
> = LIB_SCENARIO_EXCLUSIONS_RAW

export interface ScenarioInput {
  /** Stable id used for table keys and result filenames. */
  id: string
  /** Number of items to render. */
  count: number
  /** Fixed item size in px (lower bound used as estimate when dynamic). */
  itemSize: number
  /** If true, items vary in height by content; forces ResizeObserver storms. */
  dynamic: boolean
  /** Render each row as a feed-style component (`HeavyRow`) instead of text. */
  heavy?: boolean
  /** Which scripted action to run after mount. */
  action:
    | 'idle'
    | 'scroll-to-bottom'
    | 'jump-to-end'
    | 'jump-to-middle-accuracy'
    | 'jump-to-last-accuracy'
    | 'jump-while-measuring-accuracy'
    | 'jump-wide-variance-accuracy'
    | 'wait-dynamic-measure'
    | 'scroll-up'
    | 'scroll-down'
}

export interface ScenarioMetrics {
  /** ms from React.render call to "list is mounted" (first item rendered). */
  mountMs: number
  /** ms from React.render to a fully painted first frame. */
  firstPaintMs: number
  /** Action-specific. For scroll-to-bottom: total animation ms. For wait-dynamic-measure: total ms. */
  actionMs: number | null
  /** FPS averaged during the scripted action (scroll), or null. */
  scrollFps: number | null
  /** Number of dropped frames during the action (frames longer than 32ms). */
  longFrames: number | null
  /** Sum of frame durations > 50ms ("long tasks") during the action, in ms. */
  jankMs: number | null
  /** Heap snapshot after mount (Chromium only; null elsewhere). */
  memoryBytes: number | null
  /** Accuracy metric for jump-to-middle: |actual landing position - target| in pixels.
   * Lower is better. Null for scenarios that don't measure accuracy. */
  landingErrorPx: number | null
  /** scroll-up / scroll-down only: total on-screen movement of the row at the viewport's
   * center that the scroll input did not cause, in px. Re-renders, late
   * measurements and scroll corrections all show up here. 0 means no row
   * visibly jumped. */
  shiftPx: number | null
  /** scroll-up / scroll-down only: frames with no row under the viewport's center. */
  blankFrames: number | null
  /** scroll-up / scroll-down only: average main-thread time per frame, from the frame's
   * start to a task after it rendered. Covers scroll handlers, re-renders,
   * layout, ResizeObserver callbacks and paint. */
  frameWorkMs: number | null
  /** Heavy scroll-up only: `HeavyRow` renders during the scroll. Fewer means
   * the library re-rendered fewer rows that were already on screen. */
  rowRenders: number | null
}

export interface ScenarioResult {
  library: LibraryName
  scenario: ScenarioInput
  metrics: ScenarioMetrics
  /** ISO timestamp the scenario ran. */
  ranAt: string
  /** Notes from the page (e.g. opt-outs, library-specific caveats). */
  notes?: string
}

// The fixed scenarios all libraries run. Adding scenarios here surfaces them
// in the runner without further plumbing.
export const SCENARIOS: Array<ScenarioInput> = [
  {
    id: 'mount-fixed-1k',
    count: 1_000,
    itemSize: 30,
    dynamic: false,
    action: 'idle',
  },
  {
    id: 'mount-fixed-10k',
    count: 10_000,
    itemSize: 30,
    dynamic: false,
    action: 'idle',
  },
  {
    id: 'mount-fixed-100k',
    count: 100_000,
    itemSize: 30,
    dynamic: false,
    action: 'idle',
  },
  {
    id: 'mount-dynamic-1k',
    count: 1_000,
    itemSize: 30,
    dynamic: true,
    action: 'wait-dynamic-measure',
  },
  {
    id: 'mount-dynamic-10k',
    count: 10_000,
    itemSize: 30,
    dynamic: true,
    action: 'wait-dynamic-measure',
  },
  {
    id: 'scroll-to-bottom-10k',
    count: 10_000,
    itemSize: 30,
    dynamic: false,
    action: 'scroll-to-bottom',
  },
  {
    id: 'fast-scroll-dynamic-10k',
    count: 10_000,
    itemSize: 30,
    dynamic: true,
    action: 'scroll-to-bottom',
  },
  {
    id: 'jump-to-end-dynamic-10k',
    count: 10_000,
    itemSize: 30,
    dynamic: true,
    action: 'jump-to-end',
  },
  {
    id: 'jump-to-middle-accuracy-dynamic-10k',
    count: 10_000,
    itemSize: 30,
    dynamic: true,
    action: 'jump-to-middle-accuracy',
  },
  {
    // End-alignment edge case: scrollToIndex(last, { align: 'end' }) should
    // pin the last item to the bottom of the viewport. The cumulative size
    // sum on dynamic items can drift from estimates, and end-alignment
    // amplifies any prefix-sum error.
    id: 'jump-to-last-accuracy-dynamic-10k',
    count: 10_000,
    itemSize: 30,
    dynamic: true,
    action: 'jump-to-last-accuracy',
  },
  {
    // Race condition: scrollToIndex called BEFORE the visible items have
    // measured. Tests how each library handles target drift while
    // simultaneous measurements come in.
    id: 'jump-while-measuring-accuracy-dynamic-10k',
    count: 10_000,
    itemSize: 30,
    dynamic: true,
    action: 'jump-while-measuring-accuracy',
  },
  {
    // Wide size variance: items range 30..500px. estimateSize stays at 30.
    // The 16x gap between estimate and actual exaggerates the running
    // prefix-sum error that scrollToIndex relies on.
    id: 'jump-wide-variance-accuracy-10k',
    count: 10_000,
    itemSize: 30,
    dynamic: true,
    action: 'jump-wide-variance-accuracy',
  },
  {
    // Jump to the end, then scroll up through rows that were never measured,
    // the way a wheel does (relative steps). Each row above the viewport is
    // measured as it comes in, and any difference from the estimate has to be
    // corrected, or the visible rows jump.
    id: 'scroll-up-dynamic-100k',
    count: 100_000,
    itemSize: 30,
    dynamic: true,
    action: 'scroll-up',
  },
  {
    // Same scroll-up, with rows that cost about what a real app row costs to
    // render, so re-renders a library triggers show up in frameWorkMs.
    id: 'scroll-up-heavy-100k',
    count: 100_000,
    itemSize: 30,
    dynamic: true,
    heavy: true,
    action: 'scroll-up',
  },
  {
    // Scroll down from the top: every row measured near the top shifts the
    // offsets of everything after it, so the cost of that update grows with
    // the item count.
    id: 'scroll-down-dynamic-100k',
    count: 100_000,
    itemSize: 30,
    dynamic: true,
    action: 'scroll-down',
  },
  {
    id: 'scroll-down-dynamic-1m',
    count: 1_000_000,
    itemSize: 30,
    dynamic: true,
    action: 'scroll-down',
  },
]
