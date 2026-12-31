// Differential ("oracle") test for the multi-lane lane-assignment optimization.
//
// The old code placed an uncached item by scanning `measurements` backward for
// the shortest lane's furthest item; that scan is now an O(lanes) argmin over a
// running `laneEnds` array. The reference below is a verbatim port of the *old*
// algorithm (not a reuse of the real source — that would be tautological), and
// each test compares the real Virtualizer against it. Verify the port by
// diffing against its origin at commit 850947a4:
//   getFurthestMeasurement (backward scan): src/index.ts#L1085
//   getMeasurements placement loop:         src/index.ts#L1278
//   https://github.com/TanStack/virtual/blob/850947a42dc322ac1dd0328a15ed344763932b60/packages/virtual-core/src/index.ts

import { describe, expect, it, vi } from 'vitest'
import { Virtualizer } from '../src/index'

type RefItem = {
  index: number
  start: number
  size: number
  end: number
  lane: number
}

// Removed Virtualizer.getFurthestMeasurement, ported verbatim: the shortest
// lane's furthest item (tie-break end, then index), or undefined until every
// lane has been seen.
function getFurthestMeasurement(
  measurements: Array<RefItem>,
  index: number,
  lanes: number,
) {
  const found = new Map<number, true>()
  const furthest = new Map<number, RefItem>()
  for (let m = index - 1; m >= 0; m--) {
    const meas = measurements[m]!
    if (found.has(meas.lane)) continue
    const prev = furthest.get(meas.lane)
    if (prev == null || meas.end > prev.end) {
      furthest.set(meas.lane, meas)
    } else if (meas.end < prev.end) {
      found.set(meas.lane, true)
    }
    if (found.size === lanes) break
  }
  return furthest.size === lanes
    ? Array.from(furthest.values()).sort((a, b) =>
        a.end === b.end ? a.index - b.index : a.end - b.end,
      )[0]
    : undefined
}

// Deterministic LCG so failures reproduce.
function makeRng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 0x100000000
  }
}

// Verbatim port of the old getMeasurements placement loop (lanes > 1). Without
// resizeItem() it is a plain fresh build (argmin path); with resizeItem() it
// also covers incremental rebuilds (min > 0, prefix seeding) and cached/uncached
// mixing. Caches key by index, matching the real Virtualizer's default key.
class ReferenceVirtualizer {
  private measurements: Array<RefItem> = []
  private itemSizeCache = new Map<number, number>()
  private laneAssignments = new Map<number, number>()
  private pendingMin: number | null = null

  constructor(
    private opts: {
      count: number
      lanes: number
      gap: number
      paddingStart: number
      scrollMargin: number
      laneAssignmentMode: 'estimate' | 'measured'
      estimateSize: (i: number) => number
    },
  ) {}

  // Mirrors Virtualizer.resizeItem: on a real delta, dirty pendingMin and
  // record the measured size.
  resizeItem(index: number, size: number) {
    const item = this.measurements[index]
    if (!item) return
    const itemSize = this.itemSizeCache.get(index) ?? item.size
    if (size === itemSize) return
    if (this.pendingMin === null || index < this.pendingMin) {
      this.pendingMin = index
    }
    this.itemSizeCache.set(index, size)
  }

  build() {
    const {
      count,
      lanes,
      gap,
      paddingStart,
      scrollMargin,
      laneAssignmentMode,
      estimateSize,
    } = this.opts
    const min = this.pendingMin ?? 0
    this.pendingMin = null
    const measurements = this.measurements.slice(0, min)

    // Seed per-lane last-item index from the retained prefix (before min).
    const laneLastIndex: Array<number | undefined> = new Array(lanes).fill(
      undefined,
    )
    for (let m = 0; m < min; m++) {
      const item = measurements[m]
      if (item) laneLastIndex[item.lane] = m
    }

    for (let i = min; i < count; i++) {
      const cachedLane = this.laneAssignments.get(i)
      let lane: number
      let start: number

      const shouldCacheLane =
        laneAssignmentMode === 'estimate' || this.itemSizeCache.has(i)

      if (cachedLane !== undefined && lanes > 1) {
        // Cached lane: O(1) continue from the lane's previous item.
        lane = cachedLane
        const prevIndex = laneLastIndex[lane]
        const prevInLane =
          prevIndex !== undefined ? measurements[prevIndex] : undefined
        start = prevInLane ? prevInLane.end + gap : paddingStart + scrollMargin
      } else {
        // No cache: find the shortest lane via the backward scan.
        const furthest =
          lanes === 1
            ? measurements[i - 1]
            : getFurthestMeasurement(measurements, i, lanes)
        start = furthest ? furthest.end + gap : paddingStart + scrollMargin
        lane = furthest ? furthest.lane : i % lanes
        if (lanes > 1 && shouldCacheLane) {
          this.laneAssignments.set(i, lane)
        }
      }

      const measuredSize = this.itemSizeCache.get(i)
      const size =
        typeof measuredSize === 'number' ? measuredSize : estimateSize(i)
      const end = start + size
      measurements[i] = { index: i, start, size, end, lane }
      laneLastIndex[lane] = i
    }

    this.measurements = measurements
    return measurements
  }
}

describe('multi-lane placement equivalence with the original backward scan', () => {
  const laneCounts = [2, 3, 4, 5, 8]

  for (const lanes of laneCounts) {
    it(`matches reference for lanes=${lanes} across random size distributions`, () => {
      for (let seed = 1; seed <= 20; seed++) {
        const rng = makeRng(seed * 7919 + lanes)
        const count = 200 + Math.floor(rng() * 800)
        const gap = Math.floor(rng() * 12) // 0..11
        const paddingStart = Math.floor(rng() * 40)
        const scrollMargin = Math.floor(rng() * 40)
        // Varied sizes so lanes diverge and tie-breaks actually get exercised;
        // occasional equal sizes to force `end` ties.
        const sizes = Array.from({ length: count }, () =>
          rng() < 0.25 ? 30 : 10 + Math.floor(rng() * 100),
        )
        const sizeOf = (i: number) => sizes[i]!

        // Fresh build (no resizeItem): drives the shortest-lane argmin at
        // min = 0. The cached-lane branch stays dormant here (a cache written
        // this build is only read on a later one) — covered by the suite below.
        const expected = new ReferenceVirtualizer({
          count,
          lanes,
          gap,
          paddingStart,
          scrollMargin,
          laneAssignmentMode: 'estimate',
          estimateSize: sizeOf,
        }).build()

        const v = new Virtualizer({
          count,
          lanes,
          gap,
          paddingStart,
          scrollMargin,
          estimateSize: sizeOf,
          getScrollElement: () => null,
          scrollToFn: vi.fn(),
          observeElementRect: vi.fn(),
          observeElementOffset: vi.fn(),
        })
        const actual = (v as any).getMeasurements() as Array<any>

        expect(actual.length).toBe(expected.length)
        for (let i = 0; i < count; i++) {
          const a = actual[i]
          const e = expected[i]!
          // Compare the geometry-defining fields explicitly for a precise diff.
          expect({
            index: a.index,
            lane: a.lane,
            start: a.start,
            size: a.size,
            end: a.end,
          }).toEqual({
            index: e.index,
            lane: e.lane,
            start: e.start,
            size: e.size,
            end: e.end,
          })
        }
      }
    })
  }

  // Uniform sizes make every lane's ends equal at each row, so every
  // shortest-lane pick is an `end` tie resolved purely by the last-item-index
  // tie-break — the common same-height-grid case, and the hardest exercise of
  // that tie-break. Split out because the randomized suite above rarely yields
  // all-equal rows.
  it('matches reference for uniform sizes (every placement is an end-tie)', () => {
    for (const lanes of [2, 3, 4, 5, 8]) {
      for (const gap of [0, 4, 10]) {
        const count = 500
        const sizeOf = () => 42

        const expected = new ReferenceVirtualizer({
          count,
          lanes,
          gap,
          paddingStart: 0,
          scrollMargin: 0,
          laneAssignmentMode: 'estimate',
          estimateSize: sizeOf,
        }).build()

        const v = new Virtualizer({
          count,
          lanes,
          gap,
          estimateSize: sizeOf,
          getScrollElement: () => null,
          scrollToFn: vi.fn(),
          observeElementRect: vi.fn(),
          observeElementOffset: vi.fn(),
        })
        const actual = (v as any).getMeasurements() as Array<any>

        for (let i = 0; i < count; i++) {
          const a = actual[i]
          const e = expected[i]!
          expect(
            { lane: a.lane, start: a.start, size: a.size, end: a.end },
            `lanes=${lanes} gap=${gap} item ${i}`,
          ).toEqual({ lane: e.lane, start: e.start, size: e.size, end: e.end })
        }
      }
    }
  })
})

// `measured` mode with interleaved resizeItem() calls, covering the paths the
// fresh-build suite can't: incremental rebuilds with min > 0 (prefix seeding the
// argmin reads from) and the cached-lane branch mixing with uncached items.
describe('multi-lane placement equivalence under measured-mode rebuilds', () => {
  const laneCounts = [2, 3, 4, 5]

  for (const lanes of laneCounts) {
    it(`matches reference across resize-driven rebuilds for lanes=${lanes}`, () => {
      for (let seed = 1; seed <= 12; seed++) {
        const rng = makeRng(seed * 104729 + lanes)
        const count = 120 + Math.floor(rng() * 380)
        const gap = Math.floor(rng() * 10)
        const paddingStart = Math.floor(rng() * 30)
        const scrollMargin = Math.floor(rng() * 30)
        // Fractional, so a measurement below never equals its estimate.
        const estimateSize = (i: number) => 20.5 + ((i * 37) % 90)

        const reference = new ReferenceVirtualizer({
          count,
          lanes,
          gap,
          paddingStart,
          scrollMargin,
          laneAssignmentMode: 'measured',
          estimateSize,
        })

        const v = new Virtualizer({
          count,
          lanes,
          gap,
          paddingStart,
          scrollMargin,
          laneAssignmentMode: 'measured',
          estimateSize,
          getScrollElement: () => null,
          scrollToFn: vi.fn(),
          observeElementRect: vi.fn(),
          observeElementOffset: vi.fn(),
        })

        const assertEquivalent = (label: string) => {
          const expected = reference.build()
          const actual = (v as any).getMeasurements() as Array<any>
          expect(actual.length, `${label}: length`).toBe(expected.length)
          for (let i = 0; i < count; i++) {
            const a = actual[i]
            const e = expected[i]!
            expect(
              { lane: a.lane, start: a.start, size: a.size, end: a.end },
              `${label}: item ${i}`,
            ).toEqual({
              lane: e.lane,
              start: e.start,
              size: e.size,
              end: e.end,
            })
          }
        }

        // Initial estimate-only build (nothing measured yet).
        assertEquivalent('initial')

        // Measure a random subset, then rebuild — the min(i) dirties pendingMin
        // so rebuilds start from min > 0 and reuse the cached prefix.
        for (let round = 0; round < 4; round++) {
          const measures = 5 + Math.floor(rng() * 15)
          for (let k = 0; k < measures; k++) {
            const index = Math.floor(rng() * count)
            const size = 15 + Math.floor(rng() * 140)
            reference.resizeItem(index, size)
            ;(v as any).resizeItem(index, size)
          }
          assertEquivalent(`round ${round}`)
        }
      }
    })
  }
})

describe('multi-lane lazy layout', () => {
  type Options = Partial<
    ConstructorParameters<typeof Virtualizer<HTMLDivElement, HTMLDivElement>>[0]
  >
  const create = (options: Options = {}) =>
    new Virtualizer<HTMLDivElement, HTMLDivElement>({
      count: 200,
      lanes: 3,
      gap: 4,
      paddingStart: 7,
      estimateSize: (i) => 20.3 + ((i * 37) % 90),
      getScrollElement: () => null,
      scrollToFn: vi.fn(),
      observeElementRect: vi.fn(),
      observeElementOffset: vi.fn(),
      ...options,
    })
  type V = ReturnType<typeof create>
  const getItemKey = (index: number) => `row-${index}`
  const layout = (v: V) =>
    Array.from(v['getMeasurements'](), (item) => ({ ...item }))
  const builtCount = (v: V) =>
    v['_layout']!.items.filter((i) => typeof i === 'object').length
  const update = (v: V, options: Options) =>
    v.setOptions({ ...v.options, ...options })

  it('builds only the items that are read', () => {
    const v = create({ count: 10_000 })
    v.getTotalSize()
    v.resizeItem(5000, 300)
    v.getTotalSize()
    v.scrollRect = { width: 400, height: 400 }
    v.scrollOffset = 50_000
    expect(v.calculateRange()).not.toBe(null)
    expect(builtCount(v)).toBe(0)

    expect(v['getMeasurements']()[5000]).toMatchObject({
      index: 5000,
      size: 300,
    })
    expect(v.takeSnapshot()).toHaveLength(1)
    expect(builtCount(v)).toBe(1)
  })

  it.each([
    ['estimate', 'default'],
    ['estimate', 'custom'],
    ['measured', 'default'],
  ] as const)(
    "matches a full rebuild for random resizes in '%s' mode with %s keys",
    (laneAssignmentMode, keys) => {
      for (let seed = 1; seed <= 40; seed++) {
        const rng = makeRng(seed)
        const int = (max: number) => Math.floor(rng() * max)
        const options = {
          count: 1 + int(200),
          lanes: 2 + int(4),
          laneAssignmentMode,
          ...(keys === 'custom' && { getItemKey }),
        }
        const shifted = create(options)
        const rebuilt = create(options)
        layout(rebuilt)
        shifted.getTotalSize()

        for (let step = 0; step < 20; step++) {
          for (let k = int(4); k >= 0; k--) {
            const index = int(options.count)
            // Fractional sizes: the starts have to add up in the same order.
            const size = int(8) === 0 ? 0 : rng() * 150
            shifted.resizeItem(index, size)
            rebuilt.resizeItem(index, size)
          }
          // An item read before a resize must not keep its old position.
          void shifted['getMeasurements']()[int(options.count)]!.start
          rebuilt.measure({ keepMeasured: true })

          expect(shifted.getTotalSize()).toBe(rebuilt.getTotalSize())
          expect(shifted.takeSnapshot()).toEqual(rebuilt.takeSnapshot())
          if (step % 5 === 4) {
            expect(layout(shifted), `seed ${seed}`).toEqual(layout(rebuilt))
          }
        }
      }
    },
  )

  it("does not lay out every item again after a resize in 'estimate' mode", () => {
    for (const options of [{}, { getItemKey }]) {
      const estimateSize = vi.fn(() => 20)
      const v = create({ estimateSize, ...options })
      v.getTotalSize()
      estimateSize.mockClear()

      v.resizeItem(10, 300)

      expect(v['getMeasurements']()[10]!.size).toBe(300)
      expect(estimateSize).not.toHaveBeenCalled()
    }
  })

  // A resize checks only the keys of the resized rows, with lanes or without.
  describe.each([1, 2])(
    'with %i lane(s) and keys that change under the same options',
    (lanes) => {
      const createKeyed = (keys: Array<string>) =>
        new Virtualizer<HTMLDivElement, HTMLDivElement, string>({
          count: keys.length,
          lanes,
          estimateSize: () => 20,
          getItemKey: (i) => keys[i]!,
          getScrollElement: () => null,
          scrollToFn: vi.fn(),
          observeElementRect: vi.fn(),
          observeElementOffset: vi.fn(),
          measureElement: () => 80,
        })

      it('keeps the measured size of a replaced row after another row resized', () => {
        const keys = ['a', 'b', 'c', 'd', 'e', 'f']
        const v = createKeyed(keys)
        v['getMeasurements']()

        keys[2] = 'new'
        v.resizeItem(0, 30)
        v['getMeasurements']()
        const node = document.createElement('div')
        node.setAttribute('data-index', '2')
        document.body.append(node)
        v.measureElement(node)
        node.remove()

        expect(v['getMeasurements']()[2]).toMatchObject({
          key: 'new',
          size: 80,
        })
        expect(v.getTotalSize()).toBe(lanes === 1 ? 190 : 130)
        expect(v.takeSnapshot().map((item) => item.key)).toEqual(['a', 'new'])
      })

      it('gives a size to the current key at the index when rows were prepended since', () => {
        const keys = ['a', 'b', 'c', 'd', 'e', 'f']
        const v = createKeyed(keys)
        v['getMeasurements']()

        keys.unshift('x')
        v.resizeItem(2, 80) // 'c' in the last build, 'b' now
        v.setOptions({ ...v.options, count: 7 })

        expect(v.takeSnapshot()).toMatchObject([
          { key: 'b', index: 2, size: 80 },
        ])
      })
    },
  )

  it.each([1.5, NaN, -1, 6])('ignores a resize of index %s', (index) => {
    for (const lanes of [1, 2]) {
      const untouched = create({ count: 6, lanes })
      const v = create({ count: 6, lanes })
      v.getTotalSize()

      v.resizeItem(index, 111)

      expect(v.getTotalSize()).toBe(untouched.getTotalSize())
      expect(layout(v)).toEqual(layout(untouched))
      expect(v.takeSnapshot()).toEqual([])
    }
  })

  it("keeps 'estimate' lanes by index when the count changes", () => {
    const v = create({ count: 20 })
    const before = layout(v).map((item) => item.lane)
    for (let i = 0; i < 20; i++) v.resizeItem(i, 10 + ((i * 53) % 70))

    // Rows that come back after a shrink are placed again.
    update(v, { count: 8 })
    expect(layout(v).map((item) => item.lane)).toEqual(before.slice(0, 8))
    expect(v['_layout']!.lanesCached).toBe(8)

    update(v, { count: 400 })
    const grown = layout(v).map((item) => item.lane)
    expect(grown.slice(0, 8)).toEqual(before.slice(0, 8))
    expect(grown.slice(8, 20)).not.toEqual(before.slice(8, 20))
  })

  it("keeps a 'measured' lane when the list grows in 'estimate' mode", () => {
    const keys = [0, 1, 10, 3]
    const v = create({
      count: 3,
      lanes: 2,
      gap: 0,
      paddingStart: 0,
      laneAssignmentMode: 'measured',
      estimateSize: () => 20,
      getItemKey: (i) => keys[i]!,
    })
    layout(v)
    v.resizeItem(2, 20)
    v.resizeItem(0, 100)
    layout(v)

    for (const options of [
      { laneAssignmentMode: 'estimate' },
      { count: 4 },
      { laneAssignmentMode: 'measured' },
    ] as const) {
      update(v, options)
      layout(v)
    }

    expect(layout(v)[2]).toMatchObject({ key: 10, lane: 0, start: 100 })
    expect(v.getTotalSize()).toBe(120)
  })

  it('gives every lane count the layout of a fresh list', () => {
    const v = create({ lanes: 2 })
    layout(v)
    for (const lanes of [4, 1, 3]) {
      v.resizeItem(5, 250)
      update(v, { lanes })
      expect(layout(v), `lanes ${lanes}`).toEqual(layout(create({ lanes })))
      // The first rebuild after a lane change still settles.
      v.resizeItem(6, 130)
      v.getTotalSize()
      expect(layout(v)[6]!.size).toBe(130)
    }
  })

  it.each(['estimate', 'measured'] as const)(
    "restores the layout from takeSnapshot in '%s' mode",
    (laneAssignmentMode) => {
      const v = create({ laneAssignmentMode })
      layout(v)
      for (let i = 0; i < 30; i++) v.resizeItem(i, 15 + ((i * 71) % 120))
      const before = layout(v)
      const snapshot = v.takeSnapshot()
      expect(snapshot).toEqual(before.slice(0, 30))

      const restored = create({
        laneAssignmentMode,
        initialMeasurementsCache: JSON.parse(JSON.stringify(snapshot)),
      })
      expect(layout(restored).slice(0, 30)).toEqual(before.slice(0, 30))
      expect(restored['laneAssignments'].size).toBe(
        laneAssignmentMode === 'estimate' ? 0 : 30,
      )

      restored.resizeItem(2, 400)
      v.resizeItem(2, 400)
      expect(layout(restored).slice(0, 30)).toEqual(layout(v).slice(0, 30))
    },
  )

  it('ignores snapshot lanes that do not fit the list', () => {
    const plain = { key: 5, index: 5, start: 0, size: 60, end: 60 }
    const expected = layout(
      create({ initialMeasurementsCache: [{ ...plain, lane: 9 }] }),
    )
    for (const item of [
      { ...plain, lane: -1 },
      { ...plain, lane: 1.5 },
    ]) {
      expect(layout(create({ initialMeasurementsCache: [item] }))).toEqual(
        expected,
      )
    }
  })
})
