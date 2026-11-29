import { expect, test } from 'vitest'
import { _resetIOSDetectionForTests } from '../src/index'
import { makeDeferralHarness } from './helpers'

const SAFARI =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15'
const CHROME =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36'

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

// An end-anchored list at rest at 2000: rows 50px, viewport 200px, the
// element's max 4800. `expireTail` runs the wheel timer: 150ms with no
// wheel event.
function endAnchoredAt2000() {
  const h = makeDeferralHarness({ ios: false })
  h.v.setOptions({ ...h.v.options, anchorTo: 'end', getItemKey: (i) => i })
  h.v._willUpdate()
  h.v.scrollToOffset(2000)
  h.scroll(true)
  for (let i = 0; i < 5; i++) h.frame()
  h.scroll(false)
  h.writes.length = 0
  return h
}

// 12 rows of 50px above the reader: the anchor write is 600px.
function prepend(h: ReturnType<typeof endAnchoredAt2000>) {
  h.v.setOptions({ ...h.v.options, count: 112, getItemKey: (i) => i - 12 })
  h.v._willUpdate()
}

test('WebKit (#1398): a size correction under wheel input is held until the wheel rests', () => {
  withUserAgent(SAFARI, () => {
    const h = endAnchoredAt2000()
    h.el._dispatch('wheel')
    h.scroll(true, 1900)
    const top = h.rowTop(40)

    h.v.resizeItem(0, 70)
    expect(h.writes).toEqual([])
    // Row 40 is exposed where the reader sees it.
    expect(h.v.getVirtualItems().find((item) => item.index === 40)!.start).toBe(
      top + h.el.scrollTop,
    )

    // The wheel carries on: neither a scroll event nor a frame writes.
    h.el._dispatch('wheel')
    h.scroll(true, 1800)
    h.frame()
    h.frame()
    expect(h.writes).toEqual([])

    h.expireTail()
    expect(h.writes).toEqual([1820])
    expect(h.rowTop(40)).toBe(top + 100)
  })
})

test('WebKit (#1398): a prepend under wheel input is held until the wheel rests', () => {
  withUserAgent(SAFARI, () => {
    const h = endAnchoredAt2000()
    h.el._dispatch('wheel')
    h.scroll(true, 1900)
    const top = h.rowTop(40)

    prepend(h)
    expect(h.writes).toEqual([])
    expect(h.v.getVirtualItems().find((item) => item.index === 52)!.start).toBe(
      top + h.el.scrollTop,
    )

    h.expireTail()
    expect(h.writes).toEqual([2500])
    expect(h.rowTop(52)).toBe(top)
  })
})

test('WebKit: a hold is written two frames after the element reaches the top, the wheel still running', () => {
  withUserAgent(SAFARI, () => {
    const h = endAnchoredAt2000()
    h.el._dispatch('wheel')
    prepend(h)
    // Not before the edge.
    h.scroll(true, 100)
    h.frame()
    h.frame()
    expect(h.writes).toEqual([])

    h.el._dispatch('wheel')
    h.scroll(true, 0)
    h.frame()
    expect(h.writes).toEqual([])
    h.frame()
    expect(h.writes).toEqual([600])

    // The next wheel event holds what comes after it.
    h.writes.length = 0
    h.scroll(true, 600)
    h.el._dispatch('wheel')
    h.v.resizeItem(0, 70)
    expect(h.writes).toEqual([])
  })
})

test('WebKit: a hold at the top is written with no scroll event, from the wheel event', () => {
  withUserAgent(SAFARI, () => {
    const h = endAnchoredAt2000()
    h.el._dispatch('wheel')
    h.scroll(true, 0)
    prepend(h)
    expect(h.writes).toEqual([])
    h.el._dispatch('wheel')
    h.frame()
    h.frame()
    expect(h.writes).toEqual([600])
  })
})

test('WebKit: a hold is not written when the reader leaves the top within the two frames', () => {
  withUserAgent(SAFARI, () => {
    const h = endAnchoredAt2000()
    h.el._dispatch('wheel')
    prepend(h)
    h.scroll(true, 0)
    h.frame()
    h.el._dispatch('wheel')
    h.scroll(true, 400)
    h.frame()
    expect(h.writes).toEqual([])

    h.expireTail()
    expect(h.writes).toEqual([1000])
  })
})

test('WebKit: with a scroll margin a hold is written where the list starts', () => {
  withUserAgent(SAFARI, () => {
    const h = endAnchoredAt2000()
    h.v.setOptions({ ...h.v.options, scrollMargin: 300 })
    h.v._willUpdate()
    h.writes.length = 0
    h.el._dispatch('wheel')
    prepend(h)
    h.scroll(true, 400)
    h.frame()
    h.frame()
    expect(h.writes).toEqual([])

    // The top of the list: above it held rows would cover the margin.
    h.scroll(true, 300)
    h.frame()
    h.frame()
    expect(h.writes).toEqual([900])
  })
})

test('WebKit: a negative hold is written when the layout reaches the top', () => {
  withUserAgent(SAFARI, () => {
    const h = endAnchoredAt2000()
    h.el._dispatch('wheel')
    h.v.resizeItem(0, 20)
    expect(h.writes).toEqual([])
    h.scroll(true, 30)
    h.frame()
    h.frame()
    expect(h.writes).toEqual([0])
  })
})

test('WebKit: with a scroll margin a negative hold is written when the layout reaches the list', () => {
  withUserAgent(SAFARI, () => {
    const h = endAnchoredAt2000()
    h.v.setOptions({ ...h.v.options, scrollMargin: 300 })
    h.v._willUpdate()
    h.writes.length = 0
    h.el._dispatch('wheel')
    h.v.resizeItem(0, 20)
    expect(h.writes).toEqual([])
    // The layout is at 300, where the list starts.
    h.scroll(true, 330)
    h.frame()
    h.frame()
    expect(h.writes).toEqual([300])
  })
})

for (const behavior of ['auto', 'smooth'] as const) {
  test(`WebKit: scrollToIndex (${behavior}) under a wheel hold reaches a target above the hold`, () => {
    withUserAgent(SAFARI, () => {
      const h = endAnchoredAt2000()
      h.v.setOptions({
        ...h.v.options,
        scrollToFn: (offset, { adjustments = 0 }) => {
          h.writes.push(offset + adjustments)
          // The element clamps a write to its range.
          h.el.scrollTop = Math.max(0, Math.min(offset + adjustments, 4800))
        },
      })
      h.el._dispatch('wheel')
      h.scroll(true, 500)
      prepend(h)
      expect(h.v['_holdOffset']).toBe(600)

      // Row 0 is 600px above what the element can reach while it is held.
      h.v.scrollToIndex(0, { align: 'start', behavior })
      h.scroll(true)
      for (let i = 0; i < 10; i++) h.frame()
      h.scroll(false)
      for (let i = 0; i < 10; i++) h.frame()

      expect(h.v['_holdOffset']).toBe(0)
      expect(h.el.scrollTop).toBe(0)
      expect(h.rowTop(0)).toBe(0)
      expect(h.v.scrollState).toBeNull()
    })
  })
}

test('WebKit (#1406): a hold made while a smooth command travels is written, and the command lands', () => {
  withUserAgent(SAFARI, () => {
    const h = endAnchoredAt2000()
    // A smooth write leaves the element where it is; the test moves it
    // along the way as the animation would.
    h.v.setOptions({
      ...h.v.options,
      scrollToFn: (offset, { adjustments = 0, behavior }) => {
        h.writes.push(offset + adjustments)
        if (behavior !== 'smooth') {
          h.el.scrollTop = Math.max(0, Math.min(offset + adjustments, 4800))
        }
      },
    })
    h.v.scrollToIndex(0, { align: 'start', behavior: 'smooth' })
    expect(h.writes).toEqual([0])
    h.scroll(true, 1500)
    h.frame()

    h.el._dispatch('wheel')
    prepend(h)
    expect(h.v['_holdOffset']).toBe(600)

    // The animation travels on to where it was aimed, row 0 600px short.
    h.scroll(true, 1000)
    h.frame()
    // Where the reader sees row 34, as exposed.
    const shown = () =>
      h.v.getVirtualItems().find((item) => item.index === 34)!.start -
      h.el.scrollTop
    const top = shown()
    h.writes.length = 0

    // The wheel rests: the hold is written where the reader is, which stops
    // the animation, and the command is written again from there.
    h.expireTail()
    expect(h.writes).toEqual([1600, 0])
    expect(shown()).toBe(top)
    for (const offset of [800, 0]) {
      h.scroll(true, offset)
      h.frame()
    }
    h.scroll(false)
    for (let i = 0; i < 5; i++) h.frame()

    expect(h.v['_holdOffset']).toBe(0)
    expect(h.el.scrollTop).toBe(0)
    expect(h.rowTop(0)).toBe(0)
    expect(h.v.scrollState).toBeNull()
  })
})

test('WebKit (#1406): a smooth command aimed before a wheel hold lands when the element reaches the top under the wheel', () => {
  withUserAgent(SAFARI, () => {
    const h = endAnchoredAt2000()
    h.v.setOptions({
      ...h.v.options,
      scrollToFn: (offset, { adjustments = 0, behavior }) => {
        h.writes.push(offset + adjustments)
        if (behavior !== 'smooth') {
          h.el.scrollTop = Math.max(0, Math.min(offset + adjustments, 4800))
        }
      },
    })
    h.v.scrollToIndex(0, { align: 'start', behavior: 'smooth' })
    h.scroll(true, 1500)
    h.frame()
    h.el._dispatch('wheel')
    prepend(h)
    h.writes.length = 0

    // The animation reaches the top, the layout 600px short of row 0.
    h.el._dispatch('wheel')
    h.scroll(true, 0)
    h.frame()
    expect(h.writes).toEqual([])
    h.frame()
    expect(h.writes).toEqual([600, 0])
    for (const offset of [300, 0]) {
      h.scroll(true, offset)
      h.frame()
    }
    h.scroll(false)
    for (let i = 0; i < 5; i++) h.frame()

    expect(h.v['_holdOffset']).toBe(0)
    expect(h.el.scrollTop).toBe(0)
    expect(h.rowTop(0)).toBe(0)
    expect(h.v.scrollState).toBeNull()
  })
})

test('WebKit (#1406): a smooth command retargeted under the wheel hold lands', () => {
  withUserAgent(SAFARI, () => {
    const h = endAnchoredAt2000()
    h.v.setOptions({
      ...h.v.options,
      scrollToFn: (offset, { adjustments = 0, behavior }) => {
        h.writes.push(offset + adjustments)
        if (behavior !== 'smooth') {
          h.el.scrollTop = Math.max(0, Math.min(offset + adjustments, 4800))
        }
      },
    })
    h.v.scrollToIndex(5, { align: 'start', behavior: 'smooth' })
    h.scroll(true, 1500)
    h.frame()
    h.el._dispatch('wheel')
    prepend(h)
    expect(h.v['_holdOffset']).toBe(600)

    // A row above the target is measured: reconcile retargets the smooth
    // command under the hold, past what the element can reach.
    h.v.resizeItem(2, 70)
    h.frame()
    h.scroll(true, 1000)
    h.frame()

    // The animation travels to the last write.
    h.expireTail()
    h.scroll(true, Math.max(0, h.writes.at(-1)!))
    h.frame()
    h.scroll(false)
    for (let i = 0; i < 10; i++) {
      h.frame()
      h.scroll(false)
    }

    expect(h.v['_holdOffset']).toBe(0)
    expect(h.rowTop(5)).toBe(0)
    expect(h.v.scrollState).toBeNull()
  })
})

for (const behavior of ['auto', 'smooth'] as const) {
  test(`WebKit (#1406): a command (${behavior}) started from the flush's onChange is not overwritten`, () => {
    withUserAgent(SAFARI, () => {
      const h = endAnchoredAt2000()
      let held = false
      let started = false
      const calls: Array<[number, ScrollBehavior | undefined]> = []
      h.v.setOptions({
        ...h.v.options,
        scrollToFn: (offset, { adjustments = 0, behavior: b }) => {
          h.writes.push(offset + adjustments)
          calls.push([offset + adjustments, b])
          if (b !== 'smooth') {
            h.el.scrollTop = Math.max(0, Math.min(offset + adjustments, 4800))
          }
        },
        // The consumer starts a new command while the hold is written.
        onChange: (v) => {
          if (v['_holdOffset'] !== 0) held = true
          else if (held && !started) {
            started = true
            v.scrollToOffset(3000, { behavior })
          }
        },
      })
      h.v.scrollToIndex(0, { align: 'start', behavior: 'smooth' })
      h.scroll(true, 1500)
      h.frame()
      h.el._dispatch('wheel')
      prepend(h)
      h.scroll(true, 1000)
      h.frame()
      calls.length = 0

      h.expireTail()
      expect(started).toBe(true)
      // Nothing is written after the new command.
      expect(calls.at(-1)).toEqual([3000, behavior])
      if (behavior === 'smooth') h.scroll(true, 3000)
      h.scroll(false, 3000)
      for (let i = 0; i < 5; i++) h.frame()
      expect(h.v.scrollOffset).toBe(3000)
      expect(h.v.scrollState).toBeNull()
    })
  })
}

test('WebKit (#1406): a re-aimed scrollToOffset ends at the max a late sizer leaves', () => {
  withUserAgent(SAFARI, () => {
    const h = endAnchoredAt2000()
    // The consumer commits the sizer after the notify, not inside `onChange`:
    // scrollHeight only moves on commit().
    const max = () => h.el.scrollHeight - h.el.clientHeight
    const commit = () => {
      h.el.scrollHeight = h.v.getTotalSize()
    }
    h.v.setOptions({
      ...h.v.options,
      scrollToFn: (offset, { adjustments = 0, behavior }) => {
        h.writes.push(offset + adjustments)
        if (behavior !== 'smooth') {
          h.el.scrollTop = Math.max(0, Math.min(offset + adjustments, max()))
        }
      },
    })
    h.v.scrollToOffset(4700, { behavior: 'smooth' })
    h.scroll(true, 3000)
    h.frame()
    h.el._dispatch('wheel')
    prepend(h)
    commit()
    h.scroll(true, 3500)
    h.frame()
    h.writes.length = 0

    // The hold is written and the command again, before the sizer has grown
    // by the hold: the command is written at the max the element has.
    h.expireTail()
    expect(h.writes).toEqual([4100, 4800])
    h.scroll(true, 4800)
    commit()
    h.frame()
    h.scroll(false)
    for (let i = 0; i < 10; i++) {
      h.frame()
      h.scroll(false)
    }

    expect(h.el.scrollTop).toBe(4800)
    expect(h.v.scrollState).toBeNull()
  })
})

// A smooth write leaves the element where it is; a test moves it along the
// way as the animation would. An instant write clamps to the range.
function animateSmooth(h: ReturnType<typeof endAnchoredAt2000>) {
  h.v.setOptions({
    ...h.v.options,
    scrollToFn: (offset, { adjustments = 0, behavior }) => {
      h.writes.push(offset + adjustments)
      if (behavior !== 'smooth') {
        h.el.scrollTop = Math.max(0, Math.min(offset + adjustments, 4800))
      }
    },
  })
}

test('WebKit (#1406): a smooth command is aimed again after each wheel burst', () => {
  withUserAgent(SAFARI, () => {
    const h = endAnchoredAt2000()
    animateSmooth(h)
    h.v.scrollToIndex(0, { align: 'start', behavior: 'smooth' })
    h.scroll(true, 1500)
    h.frame()

    h.el._dispatch('wheel')
    prepend(h)
    h.scroll(true, 1000)
    h.frame()
    h.writes.length = 0
    h.expireTail()
    expect(h.writes).toEqual([1600, 0])

    // A second burst while the command travels again.
    h.scroll(true, 1200)
    h.frame()
    h.el._dispatch('wheel')
    h.v.setOptions({ ...h.v.options, count: 124, getItemKey: (i) => i - 24 })
    h.v._willUpdate()
    expect(h.v['_holdOffset']).toBe(600)
    h.scroll(true, 800)
    h.frame()
    h.writes.length = 0
    h.expireTail()
    expect(h.writes).toEqual([1400, 0])

    h.scroll(true, 0)
    h.frame()
    h.scroll(false)
    for (let i = 0; i < 5; i++) h.frame()
    expect(h.v['_holdOffset']).toBe(0)
    expect(h.rowTop(0)).toBe(0)
    expect(h.v.scrollState).toBeNull()
  })
})

test('WebKit (#1406): the wheel hold ending in a bounce at the top writes nothing', () => {
  withUserAgent(SAFARI, () => {
    const h = endAnchoredAt2000()
    animateSmooth(h)
    h.v.scrollToIndex(0, { align: 'start', behavior: 'smooth' })
    h.scroll(true, 1500)
    h.frame()
    h.el._dispatch('wheel')
    prepend(h)
    h.writes.length = 0

    // The element bounces past the top: WebKit would drop a write.
    h.scroll(true, -20)
    h.frame()
    h.frame()
    h.expireTail()
    expect(h.writes).toEqual([])
    expect(h.v['_holdOffset']).toBe(600)
  })
})

test('WebKit (#1406): a re-aimed offset target a trim moved below 0 lands at the top', () => {
  withUserAgent(SAFARI, () => {
    const h = endAnchoredAt2000()
    animateSmooth(h)
    h.v.scrollToOffset(100, { behavior: 'smooth' })
    h.scroll(true, 1500)
    h.frame()

    // 12 rows of 50px above the reader are trimmed under the wheel: the
    // anchor is held, and the offset target moves with it to -500.
    h.el._dispatch('wheel')
    h.v.setOptions({ ...h.v.options, count: 88, getItemKey: (i) => i + 12 })
    h.v._willUpdate()
    expect(h.v['_holdOffset']).toBe(-600)
    h.scroll(true, 1000)
    h.frame()
    h.writes.length = 0

    h.expireTail()
    expect(h.writes).toEqual([400, 0])
    h.scroll(true, 0)
    h.frame()
    h.scroll(false)
    for (let i = 0; i < 5; i++) h.frame()
    expect(h.el.scrollTop).toBe(0)
    expect(h.v.scrollState).toBeNull()
  })
})

test("WebKit (#1406): a command cancelled from the flush's onChange is not written again", () => {
  withUserAgent(SAFARI, () => {
    const h = endAnchoredAt2000()
    let held = false
    h.v.setOptions({
      ...h.v.options,
      scrollToFn: (offset, { adjustments = 0, behavior }) => {
        h.writes.push(offset + adjustments)
        if (behavior !== 'smooth') {
          h.el.scrollTop = Math.max(0, Math.min(offset + adjustments, 4800))
        }
      },
      onChange: (v) => {
        if (v['_holdOffset'] !== 0) held = true
        else if (held) v.cancelScroll()
      },
    })
    h.v.scrollToIndex(0, { align: 'start', behavior: 'smooth' })
    h.scroll(true, 1500)
    h.frame()
    h.el._dispatch('wheel')
    prepend(h)
    h.scroll(true, 1000)
    h.frame()
    h.writes.length = 0

    // The hold is written where the reader is, and nothing after it.
    h.expireTail()
    expect(h.writes).toEqual([1600])
    expect(h.v['_holdOffset']).toBe(0)
    expect(h.v.scrollState).toBeNull()
  })
})

test('WebKit: a correction with no wheel input is written at once', () => {
  withUserAgent(SAFARI, () => {
    const h = endAnchoredAt2000()
    h.v.resizeItem(0, 70)
    expect(h.writes).toEqual([2020])
  })
})

test('WebKit: a new scroll element drops the wheel state', () => {
  withUserAgent(SAFARI, () => {
    const h = endAnchoredAt2000()
    h.el._dispatch('wheel')
    h.scroll(true, 0)
    prepend(h)
    h.el._dispatch('wheel')
    expect(h.v['_wheelTimer']).not.toBeNull()
    expect(h.v['_edgeFlushFrame']).not.toBeNull()
    h.v.setOptions({ ...h.v.options, enabled: false })
    h.v._willUpdate()
    expect(h.v['_wheelTimer']).toBeNull()
    expect(h.v['_edgeFlushFrame']).toBeNull()
  })
})

test('not WebKit: corrections under wheel input are written at once', () => {
  withUserAgent(CHROME, () => {
    const h = endAnchoredAt2000()
    h.el._dispatch('wheel')
    h.v.resizeItem(0, 70)
    expect(h.writes).toEqual([2020])
    h.writes.length = 0
    prepend(h)
    expect(h.writes).toEqual([2620])
  })
})

test('jsdom is not WebKit: corrections under wheel input are written at once', () => {
  // jsdom's own user agent names AppleWebKit.
  expect(navigator.userAgent).toMatch(/AppleWebKit.*jsdom/)
  _resetIOSDetectionForTests()
  const h = endAnchoredAt2000()
  h.el._dispatch('wheel')
  h.v.resizeItem(0, 70)
  expect(h.writes).toEqual([2020])
})
