import { expect, test } from 'vitest'
import { Virtualizer } from '../src/index'
import { makeDeferralHarness } from './helpers'
import type { VirtualizerOptions } from '../src/index'

// A correction past the element's max is clamped by the browser, because the
// container has not grown yet. It is recorded, and written again once there is
// room (#1258). Most later writes drop that record, or its old target would be
// written over theirs. A few have to keep it, or the list stays short of its
// end.

// 100 rows of 50px at the end of a 200px viewport. The container grows only
// in `draw`.
function listAtEnd(
  extra: Partial<VirtualizerOptions<any, any>> = {},
  reportsAtOnce = false,
) {
  const rafs: Array<FrameRequestCallback> = []
  const el = {
    scrollTop: 4800,
    scrollHeight: 5000,
    clientHeight: 200,
    offsetHeight: 200,
    ownerDocument: {
      defaultView: {
        requestAnimationFrame: (cb: FrameRequestCallback) => rafs.push(cb),
        cancelAnimationFrame: () => {},
      },
    },
  }
  let onScroll: ((offset: number, isScrolling: boolean) => void) | undefined
  const report = (isScrolling = true) => onScroll?.(el.scrollTop, isScrolling)
  const v = new Virtualizer<any, any>({
    count: 100,
    estimateSize: () => 50,
    anchorTo: 'end',
    initialOffset: 4800,
    getScrollElement: () => el,
    scrollToFn: (offset, { adjustments = 0 }) => {
      const max = el.scrollHeight - el.clientHeight
      el.scrollTop = Math.min(offset + adjustments, max)
      if (reportsAtOnce) report()
    },
    observeElementRect: (_inst, cb) => cb({ width: 400, height: 200 }),
    observeElementOffset: (_inst, cb) => {
      onScroll = cb
    },
    ...extra,
  })
  const draw = (height = v.getTotalSize()) => {
    el.scrollHeight = height
    v._willUpdate()
  }
  draw()
  return {
    v,
    el,
    draw,
    report,
    frame: () => rafs.splice(0).forEach((cb) => cb(0)),
  }
}

test('attach: a row measured in `onChange` still ends at the bottom', () => {
  let measured = false
  const { el, draw } = listAtEnd({
    // The new size renders the first rows, and one grows, before the attach
    // writes its offset.
    onChange: (v) => {
      if (measured) return
      measured = true
      v.resizeItem(99, 90)
    },
  })
  expect(measured).toBe(true)
  expect(el.scrollTop).toBe(4800)
  draw()
  expect(el.scrollTop).toBe(4840)
})

test('settle: a row that grows by 1px as the command lands still ends at the bottom', () => {
  const { v, el, draw, report, frame } = listAtEnd()
  v.scrollToEnd()
  report()
  frame()
  // 1px short is close enough to settle, with a last write of the exact
  // target. That is the old end.
  v.resizeItem(99, 51)
  frame()
  expect(v['scrollState']).toBeNull()
  draw()
  expect(el.scrollTop).toBe(4801)
})

test('anchor: a prepend committed before the container grows keeps its row', () => {
  const { v, el, draw } = listAtEnd({ getItemKey: (i) => i })
  v.setOptions({ ...v.options, count: 101, getItemKey: (i) => i - 1 })
  // As in Vue, Lit and Solid, where the update can run before the draw.
  v._willUpdate()
  expect(el.scrollTop).toBe(4800)
  draw()
  expect(el.scrollTop).toBe(4850)
})

test('retry: a container that grows in two steps still ends at the bottom', () => {
  const { v, el, draw, report } = listAtEnd()
  v.resizeItem(99, 140)
  draw(5040)
  report()
  expect(el.scrollTop).toBe(4840)
  draw()
  expect(el.scrollTop).toBe(4890)
})

test('correction: recorded before a `scrollToFn` that reports the write at once', () => {
  // The report notifies, and the container grows in `onChange`. Measured
  // after that, the write would look like it had room.
  const { v, el, report } = listAtEnd(
    {
      onChange: (inst) => {
        inst.scrollElement.scrollHeight = inst.getTotalSize()
      },
    },
    true,
  )
  report(false)
  v.resizeItem(99, 90)
  expect(el.scrollTop).toBe(4840)
})

test('reconcile: going back to the target drops a correction that left it', () => {
  const { v, el, draw, report, frame } = listAtEnd()
  v.shouldAdjustScrollPositionOnItemSizeChange = () => true
  v.scrollToIndex(95, { align: 'end' })
  report()
  frame()
  expect(el.scrollTop).toBe(4600)
  // Below the target: the correction moves the element and not the target.
  v.resizeItem(99, 300)
  report()
  expect(el.scrollTop).toBe(4800)
  frame()
  expect(el.scrollTop).toBe(4600)
  draw()
  expect(el.scrollTop).toBe(4600)
})

test('command: one that waits for a fling has dropped the correction already', () => {
  // In Chrome on Android, where a correction can be written during a fling.
  const { v, el, scroll, touch } = makeDeferralHarness({
    ios: false,
    start: 4700,
  })
  v.setOptions({
    ...v.options,
    anchorTo: 'end',
    scrollToFn: (offset, { adjustments = 0 }) => {
      const max = el.scrollHeight - el.clientHeight
      el.scrollTop = Math.min(offset + adjustments, max)
    },
  })
  touch('touchstart')
  scroll(true, 4750)
  touch('touchend')
  scroll(true, 4800)
  v.resizeItem(99, 90)
  v.scrollToOffset(300)
  expect(v['scrollState']?.phase).toBe('queued')
  el.scrollHeight = v.getTotalSize()
  v._willUpdate()
  expect(el.scrollTop).toBe(4800)
})

test('#1540: a clamped correction in a shorter lane is dropped on commit and does not jump on append', () => {
  const { v, el, draw, report } = listAtEnd({
    lanes: 2,
    anchorTo: undefined,
    initialOffset: 0,
    getItemKey: (i) => i,
  })
  // Lane 1 ends at 2600, lane 0 at 2500.
  v.resizeItem(1, 150)
  draw()
  expect(el.scrollHeight).toBe(2600)
  el.scrollTop = 2400
  report(true)
  report(false)
  draw()

  // Row 10 (lane 0, above viewport) grows by 40px; total size stays 2600.
  expect(v['getMeasurements']()[10]!.lane).toBe(0)
  v.resizeItem(10, 90)
  draw()
  expect(v.getTotalSize()).toBe(2600)
  expect(el.scrollTop).toBe(2400)
  expect(v['_writes'].clamped).toBeNull()
  expect(v.scrollOffset).toBe(2400)

  // A later append below leaves the element at 2400.
  v.setOptions({ ...v.options, count: 102 })
  draw()
  expect(el.scrollTop).toBe(2400)
})

test('#1540: cancelling resizes at the end drop the clamped retry on commit', () => {
  const { v, el, draw } = listAtEnd({
    anchorTo: undefined,
    getItemKey: (i) => i,
  })
  // Row 10 (above) grows +40, row 98 (in view) shrinks -40: total stays 5000.
  v.resizeItem(10, 90)
  v.resizeItem(98, 10)
  draw()
  expect(v.getTotalSize()).toBe(5000)
  expect(el.scrollTop).toBe(4800)
  expect(v['_writes'].clamped).toBeNull()
  expect(v.scrollOffset).toBe(4800)

  v.setOptions({ ...v.options, count: 101 })
  draw()
  expect(el.scrollTop).toBe(4800)
})

test('#1540: partial layout growth retries up to the new max and drops the unreachable remainder', () => {
  const { v, el, draw } = listAtEnd({
    anchorTo: undefined,
    getItemKey: (i) => i,
  })
  // Row 10 (above) grows +40, row 98 (in view) shrinks -20: total grows to 5020.
  v.resizeItem(10, 90)
  v.resizeItem(98, 30)
  draw()
  expect(v.getTotalSize()).toBe(5020)
  expect(el.scrollTop).toBe(4820)
  expect(v['_writes'].clamped).toBeNull()
  expect(v.scrollOffset).toBe(4820)

  v.setOptions({ ...v.options, count: 101 })
  draw()
  expect(el.scrollTop).toBe(4820)
})

test('#1540: an unscrollable commit resets a negative offset-command target to 0', async () => {
  const h = makeDeferralHarness({ ios: true, start: 100 })
  let reached: boolean | undefined
  h.run(() => {
    h.v.setOptions({
      ...h.v.options,
      count: 10,
      scrollToFn: (offset, { adjustments = 0 }) => {
        const to = offset + adjustments
        h.writes.push(to)
        if (h.browser.ignoreWrites) return
        h.el.scrollTop = Math.max(
          0,
          Math.min(to, h.el.scrollHeight - h.el.clientHeight),
        )
      },
    })
    h.el.scrollHeight = Math.max(h.v.getTotalSize(), 200)
    h.v._willUpdate()
  })
  // Drag while iOS holds writes, then issue scrollToOffset(0) and shrink rows
  // so `_followOffsetTarget` moves the command target negative (-50) and the
  // layout becomes unscrollable (total 200, viewport 200).
  h.touch('touchstart')
  h.browser.ignoreWrites = true
  h.run(() => h.scroll(true, 110))
  h.run(() =>
    h.v.scrollToOffset(0, {
      onSettled: (r) => {
        reached = r
      },
    }),
  )
  h.run(() => {
    for (const i of [6, 7, 8, 9, 0, 5]) h.v.resizeItem(i, 0)
  })
  expect(h.v['scrollState']?.lastTargetOffset).toBe(-50)
  h.browser.ignoreWrites = false
  h.touch('touchend')
  h.expireTail()
  h.run(() => {
    h.el.scrollHeight = Math.max(h.v.getTotalSize(), 200)
    h.v._willUpdate()
  })
  expect(h.v['scrollState']?.lastTargetOffset).toBe(0)
  h.run(() => {
    h.scroll(false, 0)
    for (let i = 0; i < 5; i++) h.frame()
  })
  await Promise.resolve()
  expect(h.v['scrollState']).toBeNull()
  expect(reached).toBe(true)
})
