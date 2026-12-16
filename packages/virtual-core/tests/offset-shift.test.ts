import { describe, expect, it } from 'vitest'
import { Virtualizer } from '../src/index'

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

const create = (layout: Layout) => {
  const v = new Virtualizer<HTMLDivElement, HTMLDivElement>({
    ...layout,
    estimateSize: (i) => 20 + ((i * 7) % 30),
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
})
