import { describe, expect, it } from 'vitest'
import { Virtualizer } from '../src/index'
import type { VirtualizerOptions } from '../src/index'

// Single-lane builds after resizeItem() alone shift the built offsets instead
// of rebuilding them. Run random resize sequences on two virtualizers, one of
// them forced into a full rebuild before every read, and compare every item.

const lcg = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296
  return seed / 4294967296
}

type Layout = {
  count: number
  gap: number
  paddingStart: number
  paddingEnd: number
  scrollMargin: number
}

const create = (
  layout: Layout,
  estimateSize = (i: number) => 20 + ((i * 7) % 30),
) => {
  const v = new Virtualizer<HTMLDivElement, HTMLDivElement>({
    ...layout,
    estimateSize,
    getScrollElement: () => null,
    scrollToFn: () => {},
    observeElementRect: () => () => {},
    observeElementOffset: () => () => {},
  })
  v._willUpdate()
  return v
}

const setLayout = (
  v: Virtualizer<HTMLDivElement, HTMLDivElement>,
  layout: Layout,
) => {
  v.setOptions({ ...v.options, ...layout })
  v._willUpdate()
}

const snapshot = (v: Virtualizer<HTMLDivElement, HTMLDivElement>) => {
  const total = v.getTotalSize()
  const items = []
  for (let i = 0; i < v.options.count; i++) {
    const { index, key, start, size, end, lane } = v.measurementsCache[i]!
    items.push({ index, key, start, size, end, lane })
  }
  return { total, items }
}

const plain = { gap: 0, paddingStart: 0, paddingEnd: 0, scrollMargin: 0 }

describe('shifting built offsets after resizes', () => {
  it('matches a full rebuild for random resize sequences', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const rand = lcg(seed)
      const int = (max: number) => Math.floor(rand() * max)
      let layout: Layout = {
        count: 1 + int(300),
        gap: int(3) === 0 ? int(9) : 0,
        paddingStart: int(21),
        paddingEnd: int(11),
        scrollMargin: int(2) === 0 ? int(51) : 0,
      }
      const shifted = create(layout)
      const rebuilt = create(layout)
      const both = (fn: (v: typeof shifted) => void) => {
        fn(shifted)
        fn(rebuilt)
      }
      const compare = (step: number) => {
        rebuilt.measure({ keepMeasured: true })
        expect(snapshot(shifted), `seed ${seed} step ${step}`).toEqual(
          snapshot(rebuilt),
        )
      }

      let staleShifted: typeof shifted.measurementsCache | undefined

      for (let step = 0; step < 60; step++) {
        const op = rand()
        if (op < 0.55) {
          const batch = 1 + int(4)
          let last = int(layout.count)
          for (let k = 0; k < batch; k++) {
            const index = int(4) === 0 ? last : int(layout.count)
            const size = int(10) === 0 ? 0 : int(200)
            both((v) => v.resizeItem(index, size))
            last = index
          }
        } else if (op < 0.75) {
          // Materialize a few items, so later shifts must refresh them, also
          // through a view from an earlier build that someone kept.
          const throughOld = int(3) === 0
          for (let k = 0; k < 3; k++) {
            const i = int(layout.count)
            if (throughOld) void staleShifted?.[i]?.start
            void shifted.measurementsCache[i]?.start
            void rebuilt.measurementsCache[i]?.start
          }
          both((v) => void v.getTotalSize())
          if (int(2) === 0) staleShifted = shifted.measurementsCache
        } else if (op < 0.85) {
          layout = {
            ...layout,
            count: Math.max(1, layout.count + int(41) - 20),
            gap: int(4) === 0 ? int(9) : layout.gap,
          }
          both((v) => setLayout(v, layout))
        } else {
          compare(step)
        }
      }
      compare(60)
    }
  })

  it('rebuilds when a resized row has a new key under the same options', () => {
    const keys = ['A', 'B', 'C']
    const v = new Virtualizer<HTMLDivElement, HTMLDivElement, string>({
      count: 3,
      estimateSize: () => 20,
      getItemKey: (i) => keys[i]!,
      getScrollElement: () => null,
      scrollToFn: () => {},
      observeElementRect: () => () => {},
      observeElementOffset: () => () => {},
    })
    v._willUpdate()
    expect(v.getTotalSize()).toBe(60)

    keys[1] = 'D'
    v.setOptions({ ...v.options })
    v.resizeItem(1, 40)

    expect(v.getTotalSize()).toBe(80)
    const { key, size, end } = v.measurementsCache[1]!
    expect({ key, size, end }).toEqual({ key: 'D', size: 40, end: 60 })
    expect(v.measurementsCache[2]!.start).toBe(60)
  })

  it('rebuilds only the rows from the first resized one on', () => {
    const count = 128
    const keys = Array.from({ length: count }, (_, i) => `k${i}`)
    const v = create({ ...plain, count, gap: 3, paddingStart: 7 })
    v.setOptions({ ...v.options, getItemKey: (i) => keys[i] as any })
    v._willUpdate()
    v.getTotalSize()
    v.resizeItem(0, 9)
    v.getTotalSize()
    v.resizeItem(10, 9)
    v.resizeItem(40, 9)
    v.getTotalSize()
    expect(v['_singleLaneMeasurements']!.offsets.shifts).not.toBeNull()
    const before = v.measurementsCache[20]

    // The new key keeps the resize from being applied as a shift.
    keys[21] = 'new'
    v.resizeItem(21, 100)
    v.resizeItem(30, 0)

    const resized: Record<number, number> = {
      0: 9,
      10: 9,
      21: 100,
      30: 0,
      40: 9,
    }
    let start = 7
    for (let i = 0; i < count; i++) {
      const size = resized[i] ?? 20 + ((i * 7) % 30)
      if (i === count - 1) expect(v.getTotalSize()).toBe(start + size)
      expect(v['getMeasurements']()[i]).toMatchObject({ start, size })
      start += size + 3
    }
    expect(v.measurementsCache[20]).toBe(before)
  })

  it('writes O(sqrt n) offsets for one resized row', () => {
    const v = create({ ...plain, count: 4096 }, () => 20)
    v.getTotalSize()
    // The first one shifts every start in place.
    v.resizeItem(0, 30)
    v.getTotalSize()
    v.resizeItem(0, 40)
    v.getTotalSize()
    const { offsets } = v['_singleLaneMeasurements']!
    let writes = 0
    const counted = (target: Float64Array) =>
      new Proxy(target, {
        get: (_, prop) => Reflect.get(target, prop),
        set: (_, prop, value) => {
          writes++
          return Reflect.set(target, prop, value)
        },
      })
    offsets.flat = counted(offsets.flat)
    offsets.shifts = counted(offsets.shifts!)

    v.resizeItem(0, 50)

    expect(v.getTotalSize()).toBe(4096 * 20 + 30)
    expect(v.measurementsCache[4095]!.start).toBe(4095 * 20 + 30)
    // 1 size write + 63 intra-block starts + 63 inter-block shifts (blockSize = 64).
    expect(writes).toBe(1 + 63 + 63)
  })

  it('updates shifts in one pass for a 30-row batch in one block', () => {
    const count = 50_000
    const v = create({ ...plain, count }, () => 20)
    v.getTotalSize()
    v.resizeItem(0, 30)
    v.getTotalSize()
    v.resizeItem(0, 40)
    v.getTotalSize()
    const { offsets } = v['_singleLaneMeasurements']!
    expect(offsets.shifts).not.toBeNull()
    expect(offsets.blockBits).toBe(8)

    let flatWrites = 0
    let shiftWrites = 0
    const counted = (target: Float64Array, onWrite: () => void) =>
      new Proxy(target, {
        get: (_, prop) => Reflect.get(target, prop),
        set: (_, prop, value) => {
          onWrite()
          return Reflect.set(target, prop, value)
        },
      })
    offsets.flat = counted(offsets.flat, () => {
      flatWrites++
    })
    offsets.shifts = counted(offsets.shifts!, () => {
      shiftWrites++
    })

    for (let i = 0; i < 30; i++) {
      v.resizeItem(i, 50)
    }

    // Row 0 changed from 40 -> 50 (+10); rows 1..29 changed from 20 -> 50 (+30 each).
    // Total delta since initial 20px layout: row 0 is +30, rows 1..29 are +30 each = +900.
    expect(v.getTotalSize()).toBe(count * 20 + 900)
    expect(v.measurementsCache[0]!.start).toBe(0)
    expect(v.measurementsCache[30]!.start).toBe(30 * 50)
    expect(v.measurementsCache[256]!.start).toBe(30 * 50 + (256 - 30) * 20)
    expect(v.measurementsCache[count - 1]!.start).toBe(
      30 * 50 + (count - 1 - 30) * 20,
    )
    // Only 1 pass over shifts[1..195], and 30 sizes + 255 intra-block starts.
    expect(shiftWrites).toBe(195)
    expect(flatWrites).toBe(30 + 255)
  })

  it('keeps small lists on the flat walk without allocating shifts', () => {
    const v = create({ ...plain, count: 64 }, () => 10)
    v.getTotalSize()
    for (let size = 11; size <= 15; size++) {
      v.resizeItem(0, size)
      v.getTotalSize()
    }
    expect(v['_singleLaneMeasurements']!.offsets.shifts).toBeNull()
    expect(v.getTotalSize()).toBe(64 * 10 + 5)
    expect(v.measurementsCache[63]!.start).toBe(63 * 10 + 5)
  })

  it('starts block shifts only after shifting as many starts as there are rows', () => {
    const v = create({ ...plain, count: 1000 }, () => 10)
    v.getTotalSize()
    const { offsets } = v['_singleLaneMeasurements']!
    // Opposite deltas shift the start between them and no other.
    for (let size = 11; size < 15; size++) {
      v.resizeItem(0, size)
      v.resizeItem(1, 20 - size)
      expect(v.getTotalSize()).toBe(10_000)
    }
    expect(offsets.walked).toBe(4)
    expect(offsets.shifts).toBeNull()

    v.resizeItem(0, 20)
    v.getTotalSize()
    expect(offsets.shifts).toBeNull()
    v.resizeItem(0, 30)
    expect(v.getTotalSize()).toBe(10_000 + 16)
    expect(offsets.shifts).not.toBeNull()
  })

  it('keeps the offsets of a view saved before the list shrank', () => {
    const v = create({ ...plain, count: 128 }, () => 10)
    v.getTotalSize()
    const resize = (size: number) => {
      v.resizeItem(0, size)
      v.getTotalSize()
    }
    resize(11)
    resize(12)
    expect(v['_singleLaneMeasurements']!.offsets.shifts).not.toBeNull()
    const saved = v.measurementsCache

    setLayout(v, { ...plain, count: 4 })
    v.getTotalSize()
    expect(saved[100]).toMatchObject({ start: 1002, end: 1012 })
    resize(13)
    resize(14)
    expect(saved[127]).toMatchObject({ start: 1272, end: 1282 })
  })

  it('keeps a saved view intact when shrinking to a still-block-shifted list', () => {
    const v = create({ ...plain, count: 200 }, () => 10)
    v.getTotalSize()
    const saved = v.measurementsCache

    setLayout(v, { ...plain, count: 100 })
    v.getTotalSize()
    v.resizeItem(0, 20)
    v.getTotalSize()
    v.resizeItem(0, 30)
    v.getTotalSize()
    expect(v['_singleLaneMeasurements']!.offsets.shifts).not.toBeNull()
    // Unread rows inside the retained prefix [0, 100) share the active block shifts.
    expect(saved[80]).toMatchObject({ start: 820, end: 830 })
    // Row 110 sits inside [100, 127], which is the partial last block of count=100.
    expect(saved[110]).toMatchObject({ start: 1100, end: 1110 })
    expect(saved[150]).toMatchObject({ start: 1500, end: 1510 })

    // Growing back within the shared flat buffer updates [0, 150) while leaving >= 150 untouched.
    setLayout(v, { ...plain, count: 150 })
    v.getTotalSize()
    v.resizeItem(0, 40)
    v.getTotalSize()
    v.resizeItem(0, 50)
    v.getTotalSize()
    expect(v['_singleLaneMeasurements']!.offsets.shifts).not.toBeNull()
    expect(saved[81]).toMatchObject({ start: 850, end: 860 })
    expect(saved[120]).toMatchObject({ start: 1240, end: 1250 })
    expect(saved[180]).toMatchObject({ start: 1800, end: 1810 })

    // Flattening via a fractional resize must not touch saved rows >= 150.
    v.resizeItem(0, 50.5)
    v.getTotalSize()
    expect(v['_singleLaneMeasurements']!.offsets.shifts).toBeNull()
    expect(saved[82]).toMatchObject({ start: 860.5, end: 870.5 })
    expect(saved[181]).toMatchObject({ start: 1810, end: 1820 })
  })

  it('keeps unread saved-view rows aligned across measure() rebuilds', () => {
    for (const keepMeasured of [true, false]) {
      const v = create({ ...plain, count: 128 }, () => 10)
      v.getTotalSize()
      const saved = v.measurementsCache

      v.measure({ keepMeasured })
      v.getTotalSize()
      v.resizeItem(0, 20)
      v.getTotalSize()
      v.resizeItem(0, 30)
      v.getTotalSize()
      expect(v['_singleLaneMeasurements']!.offsets.shifts).not.toBeNull()
      expect(saved[80]).toMatchObject({ start: 820, end: 830 })
    }
  })

  it('lets estimateSize read the previous offsets during a rebuild', () => {
    // The last row fills up a viewport of 1280.
    const v: Virtualizer<any, any> = create({ ...plain, count: 128 }, (i) =>
      i === 127 ? 1280 - (v?.measurementsCache[i]?.start ?? 1270) : 10,
    )
    for (const size of [11, 12]) {
      v.resizeItem(0, size)
      v.getTotalSize()
    }
    expect(v['_singleLaneMeasurements']!.offsets.shifts).not.toBeNull()

    v.measure({ keepMeasured: true })
    expect(v.getTotalSize()).toBe(1280)
  })

  // Fractional sums depend on the order of the additions, and rows are compared
  // with the scroll offset exactly. So fractional rows must shift as a walk over
  // the rows shifts them, to the last bit, also from the resize on that first
  // brings a fraction into whole rows.
  it('shifts fractional rows to the same floats as a walk over them', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const rand = lcg(seed)
      const int = (max: number) => Math.floor(rand() * max)
      const count = 2 + int(300)
      const gap = [0, 3, 0.7][int(3)]!
      const paddingStart = [0, 10, 0.1][int(3)]!
      const sizes = Array.from({ length: count }, () => 20 + int(30))
      const v = create({ ...plain, count, gap, paddingStart }, (i) => sizes[i]!)
      let next = paddingStart
      const starts = sizes.map((size) => {
        const start = next
        next += size + gap
        return start
      })
      v.getTotalSize()

      for (let step = 0; step < 40; step++) {
        const resized = new Map<number, number>()
        for (let k = 1 + int(4); k > 0; k--) {
          const size = int(200) + (step > 20 && int(4) === 0 ? 0.1 : 0)
          const index = int(count)
          resized.set(index, size)
          v.resizeItem(index, size)
        }
        let shift = 0
        for (let i = 0; i < count; i++) {
          if (shift !== 0) starts[i]! += shift
          const size = resized.get(i)
          if (size === undefined) continue
          shift += size - sizes[i]!
          sizes[i] = size
        }

        const label = `seed ${seed} step ${step}`
        expect(v.getTotalSize(), label).toBe(
          starts[count - 1]! + sizes[count - 1]!,
        )
        const items = Array.from(starts, (_, i) => v.measurementsCache[i]!)
        expect(
          items.map((item) => item.start),
          label,
        ).toEqual(starts)
      }
    }
  })
})

describe('finding rows by offset', () => {
  const view = 200
  const rangeAt = (
    v: Virtualizer<HTMLDivElement, HTMLDivElement>,
    offset: number,
  ) => {
    v.scrollRect = { width: 100, height: view }
    v.scrollOffset = offset
    return v['calculateRange']()
  }

  it('matches a binary search over the starts, with rows of no height', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const rand = lcg(seed)
      const int = (max: number) => Math.floor(rand() * max)
      const count = 2 + int(150)
      // Below 0, a row shorter than the overlap starts after the next one.
      const gap = [0, 0, int(9), -int(9)][int(4)]!
      const paddingStart = int(2) * int(40)
      const scrollMargin = int(2) * int(60)
      const v = create({ ...plain, count, gap, paddingStart, scrollMargin })
      const sizes = Array.from({ length: count }, () =>
        int(2) === 0 ? 0 : int(60),
      )
      sizes.forEach((size, i) => v.resizeItem(i, size))
      // Applied one at a time, and all at once above.
      for (let k = 0; k < 3; k++) {
        v.getTotalSize()
        const i = int(count)
        v.resizeItem(i, (sizes[i] = int(60)))
      }

      let end = paddingStart + scrollMargin
      const starts = sizes.map((size) => (end += size + gap) - size - gap)
      const total = end - gap
      const search = (offset: number) => {
        let low = 0
        let high = count - 1
        while (low <= high) {
          const middle = (low + high) >> 1
          if (starts[middle]! < offset) low = middle + 1
          else if (starts[middle]! > offset) high = middle - 1
          else return middle
        }
        return Math.max(low - 1, 0)
      }

      const offsets = [-10, 0, total - view, total, total + 50]
      for (const start of starts) offsets.push(start - 1, start, start + 1)
      for (const offset of offsets) {
        const label = `seed ${seed} offset ${offset}`
        expect(v.getVirtualItemForOffset(offset)!.index, label).toBe(
          search(offset),
        )
        const top = Math.min(offset, Math.max(total - view, 0))
        const startIndex = search(top)
        let endIndex = startIndex
        while (
          endIndex < count - 1 &&
          starts[endIndex]! + sizes[endIndex]! < top + view
        ) {
          endIndex++
        }
        expect(rangeAt(v, offset), label).toEqual({ startIndex, endIndex })
      }
    }
  })

  it('keeps many rows in the range when every estimate is 0', () => {
    const v = create({ ...plain, count: 100 }, () => 0)
    expect(rangeAt(v, 0)).toEqual({ startIndex: 49, endIndex: 99 })
  })

  it('anchors past rows of no height, resized or not yet applied', () => {
    const v = create({ ...plain, count: 6, paddingStart: 10 }, (i) =>
      i < 2 ? 0 : 20,
    )
    v.getTotalSize()
    const at = (offset: number) => v['pendingItemForOffset'](offset)
    expect(at(0)).toMatchObject({ index: 2, start: 10 })
    expect(at(10)).toMatchObject({ index: 2, start: 10 })
    v.resizeItem(2, 0)
    v.resizeItem(3, 50)
    expect(at(0)).toMatchObject({ index: 3, start: 10 })
    expect(at(60)).toMatchObject({ index: 4, start: 60 })
  })

  it('finds a row by its own start and end with fractional sizes', () => {
    const v = create({ ...plain, count: 500 }, (i) => 33.3 + (i % 3) / 10)
    v.getTotalSize()
    for (let i = 0; i < 499; i++) {
      const { start, end } = v.measurementsCache[i]!
      expect(v.getVirtualItemForOffset(start)!.index).toBe(i)
      expect(v.getVirtualItemForOffset(end)!.index).toBe(i + 1)
    }
  })

  it('compensates a fractional row that ends at the scroll offset', () => {
    for (let i = 0; i < 60; i++) {
      const v = create({ ...plain, count: 100 }, () => 33.3)
      const adjusted: Array<number> = []
      v.options.scrollToFn = (_, { adjustments }) => {
        if (adjustments) adjusted.push(adjustments)
      }
      // Measured at its estimate, so the next resize is a re-measurement.
      v.resizeItem(i, 33.3)
      rangeAt(v, v['getMeasurements']()[i + 1]!.start)
      v.resizeItem(i, 50)
      expect(adjusted, `row ${i}`).toHaveLength(1)
    }
  })
})

describe('comparing offsets of fractional rows', () => {
  // A list in an element that reports `max` as its scroll range.
  const attach = (
    options: Partial<VirtualizerOptions<HTMLDivElement, HTMLDivElement>> & {
      count: number
      estimateSize: (index: number) => number
    },
    { view, max, offset = 0 }: { view: number; max: number; offset?: number },
  ) => {
    const adjusted: Array<number> = []
    const element = {
      scrollTop: offset,
      clientHeight: view,
      scrollHeight: view + max,
    } as HTMLDivElement
    const v = new Virtualizer<HTMLDivElement, HTMLDivElement>({
      getScrollElement: () => element,
      initialRect: { width: 100, height: view },
      initialOffset: offset,
      observeElementRect: () => () => {},
      observeElementOffset: () => () => {},
      scrollToFn: (_, { adjustments }) => {
        if (adjustments) adjusted.push(adjustments)
      },
      ...options,
    })
    v._willUpdate()
    v.getVirtualItems()
    return { v, adjusted }
  }

  // Sizes that went through a 32-bit float are off by about 1e-7 each. That is
  // a real distance, not rounding in the sums.
  const above = Math.fround(10.8)
  const below = Math.fround(10.2)

  it('keeps a row that starts just past the offset out of a lookup', () => {
    const { v } = attach(
      { count: 20, estimateSize: () => above, overscan: 0 },
      { view: 54, max: 162, offset: 54 },
    )
    expect(v.measurementsCache[5]!.start).toBeGreaterThan(54)
    expect(v.getVirtualItemForOffset(54)!.index).toBe(4)
    expect(v['calculateRange']()!.startIndex).toBe(4)
  })

  it('keeps a row that ends just short of the view end from ending the range', () => {
    const { v } = attach(
      { count: 20, estimateSize: () => below, overscan: 0 },
      { view: 51, max: 153 },
    )
    expect(v.measurementsCache[4]!.end).toBeLessThan(51)
    expect(v['calculateRange']()!.endIndex).toBe(5)
    expect(v.getOffsetForIndex(4)).toEqual([0, 'auto'])
  })

  it.each([1, 2])(
    'compares near misses at the fold exactly, %i lanes',
    (lanes) => {
      const last = attach(
        { count: 20 * lanes, lanes, estimateSize: () => above },
        { view: 54, max: 162, offset: 54 },
      )
      last.v.resizeItem(4 * lanes, above)
      last.v.resizeItem(4 * lanes, above + 100)
      expect(last.adjusted).toEqual([])

      const first = attach(
        { count: 20 * lanes, lanes, estimateSize: () => below },
        { view: 54, max: 150, offset: 51 },
      )
      first.v.resizeItem(5 * lanes, below + 100)
      expect(first.adjusted).toEqual([100])
    },
  )

  it('tells a 6e-8 px near miss from rounding at the top of a long list', () => {
    // Row 1 starts 6e-8 past 52 and ends 6e-8 past 102.
    const { v, adjusted } = attach(
      {
        count: 100_000,
        estimateSize: () => 50,
        gap: Math.fround(1.2),
        paddingStart: Math.fround(0.8),
        overscan: 0,
      },
      { view: 50, max: 5_000_000, offset: 52 },
    )
    expect(v.measurementsCache[1]!.start).toBeGreaterThan(52)
    expect(v.getVirtualItemForOffset(52)!.index).toBe(0)
    expect(v['calculateRange']()).toMatchObject({ startIndex: 0, endIndex: 1 })

    v.scrollOffset = 102
    v.resizeItem(1, 50)
    v.resizeItem(1, 150)
    expect(adjusted).toEqual([])
  })

  it('tells a 6e-8 px near miss from rounding at the end of a long list', () => {
    const { v } = attach(
      {
        count: 100_000,
        estimateSize: () => 50,
        paddingStart: Math.fround(0.8),
        overscan: 0,
      },
      { view: 50, max: 5_000_000 },
    )
    const { start } = v.measurementsCache[99_990]!
    const before = start - 2 ** -24
    expect(before).toBeLessThan(start)
    expect(v.getVirtualItemForOffset(start)!.index).toBe(99_990)
    expect(v.getVirtualItemForOffset(before)!.index).toBe(99_989)
  })

  it.each([89_999, 169_999])(
    'leaves row %i, which ends 1.5e-8 px past the offset, uncompensated',
    (row) => {
      const offset = (row + 1) * 50 + 1
      const { v, adjusted } = attach(
        {
          count: row + 10_000,
          estimateSize: () => 50,
          paddingStart: Math.fround(0.2),
          scrollMargin: Math.fround(0.8),
        },
        { view: 200, max: offset + 400_000, offset },
      )
      // A fraction in the last row moves no other row.
      v.resizeItem(row + 9_999, 50.5)
      v.getTotalSize()

      expect(v.measurementsCache[row]!.end - offset).toBe(2 ** -26)
      expect(v.getVirtualItemForOffset(offset)!.index).toBe(row)
      expect(v['calculateRange']()!.startIndex).toBe(row)
      v.resizeItem(row, 50)
      v.resizeItem(row, 150)
      expect(adjusted).toEqual([])
    },
  )

  it.each([
    { count: 100_000, size: 129.2, row: 65_945, edge: 'start' },
    { count: 100_000, size: 129.3, row: 65_689, edge: 'end' },
    { count: 250_000, size: 32.9, row: 243_170, edge: 'start' },
    { count: 500_000, size: 16.3, row: 490_829, edge: 'end' },
  ])(
    'compares the $edge of row $row of $size px with the offset 8 million px down',
    ({ count, size, row, edge }) => {
      const offset = Math.round((edge === 'start' ? row : row + 1) * size)
      const { v, adjusted } = attach(
        { count, estimateSize: () => size },
        { view: 200, max: Math.round(count * size) - 200, offset },
      )
      // A row that starts at the offset is not above it. One that ends there is.
      if (edge === 'end') v.resizeItem(row, size)
      v.resizeItem(row, size + 100)
      expect(adjusted).toEqual(edge === 'start' ? [] : [100])
    },
  )

  it('leaves an oversized row that ends exactly at the view end in place', () => {
    const { v } = attach(
      { count: 35, estimateSize: (i) => (i === 30 ? 300 : 20.2) },
      { view: 100, max: 887, offset: 806 },
    )
    expect(v.getOffsetForIndex(30)).toEqual([806, 'auto'])
  })

  it('does not scroll the last row out of view for a footer as tall as the view', () => {
    const { v } = attach(
      { count: 10, estimateSize: () => 14.3 },
      { view: 100, max: 143 },
    )
    const [offset, align] = v.getOffsetForIndex(9, 'end')!
    expect(offset).toBeCloseTo(43, 9)
    expect(align).toBe('end')
  })

  it('goes to 0 when the resized rows exactly fill the view', () => {
    const { v } = attach(
      {
        count: 10,
        anchorTo: 'end',
        estimateSize: (i) => (i === 9 ? 4.3 : 14.3),
      },
      { view: 143, max: 0 },
    )
    v.resizeItem(9, 14.3)
    v.getVirtualItems()
    v.getTotalSize()
    v._willUpdate()
    expect(v.scrollOffset).toBe(0)
  })
})
