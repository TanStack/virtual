import { expect, test } from 'vitest'
import { Virtualizer } from '../src/index'
import type { VirtualizerOptions } from '../src/index'

// ─── anchorTo: 'end' across a layout rebuild ────────────────────────────────
// A new `getItemKey` makes the virtualizer rebuild the layout from the first
// row and read `estimateSize` again for every row it has not measured. Rows
// above the reader can come back a different size while the count and the
// first/last keys stay the same. The reader's row must stay where it is.

type Row = { id: string }
type Estimates = Record<number, number>

const rows = (count: number): Array<Row> =>
  Array.from({ length: count }, (_, i) => ({ id: `m-${i}` }))

const VIEWPORT = 200
const ROW = 50

// A chat list in a mock browser: the element clamps writes to its scroll
// range, the sizer is committed on `render`, and scroll events are delivered
// by `flush` (also at the end of `render`).
function createChat({
  count = 20,
  offset,
  trailing = 0,
  options = {},
}: {
  count?: number
  offset: number
  // Height of other content after the list, in the same scroll element.
  trailing?: number
  options?: Partial<VirtualizerOptions<HTMLDivElement, Element>>
}) {
  let messages = rows(count)
  let estimates: Estimates = {}
  let scrollHeight = 0
  let scrollTop = offset
  let reportedScrollTop = offset
  let layoutReads = 0
  // Past either edge in a rubber-band bounce: the browser does not clamp.
  let bouncing = false
  let emit: (offset: number, isScrolling: boolean) => void = () => {}
  const writes: Array<number> = []
  const frames: Array<FrameRequestCallback> = []

  const maxScrollTop = () => Math.max(scrollHeight - VIEWPORT, 0)
  const scrollElement = {
    get scrollTop() {
      return scrollTop
    },
    get scrollHeight() {
      layoutReads++
      return scrollHeight
    },
    get clientHeight() {
      layoutReads++
      return VIEWPORT
    },
    scrollLeft: 0,
    scrollWidth: 400,
    clientWidth: 400,
    ownerDocument: {
      defaultView: {
        requestAnimationFrame: (cb: FrameRequestCallback) => frames.push(cb),
        cancelAnimationFrame: () => {},
        performance: { now: () => Date.now() },
      },
    },
  } as unknown as HTMLDivElement

  const makeOptions = (): VirtualizerOptions<HTMLDivElement, Element> => {
    const snapshot = messages
    const sizes = estimates
    return {
      count: snapshot.length,
      anchorTo: 'end',
      estimateSize: (index) => sizes[index] ?? ROW,
      // A new identity on every render, like an inline callback.
      getItemKey: (index) => snapshot[index]!.id,
      getScrollElement: () => scrollElement,
      scrollToFn: (target, { adjustments = 0 }) => {
        writes.push(target + adjustments)
        scrollTop = Math.min(Math.max(target + adjustments, 0), maxScrollTop())
      },
      observeElementRect: (_instance, cb) => {
        cb({ width: 400, height: VIEWPORT })
        return () => {}
      },
      observeElementOffset: (_instance, cb) => {
        emit = cb
        cb(scrollTop, false)
        return () => {}
      },
      ...options,
    }
  }

  const virtualizer = new Virtualizer(makeOptions())

  const flush = () => {
    if (scrollTop === reportedScrollTop) return
    reportedScrollTop = scrollTop
    emit(scrollTop, false)
  }
  // The consumer draws the sizer, the browser clamps a position past its
  // end, then the layout effect runs.
  const drawSizer = () => {
    scrollHeight =
      virtualizer.options.scrollMargin + virtualizer.getTotalSize() + trailing
    if (!bouncing) scrollTop = Math.min(scrollTop, maxScrollTop())
  }
  const commit = () => {
    drawSizer()
    virtualizer._willUpdate()
  }
  commit()
  flush()
  writes.length = 0

  return {
    virtualizer,
    writes,
    flush,
    drawSizer,
    get scrollTop() {
      return scrollTop
    },
    get layoutReads() {
      return layoutReads
    },
    setOptions(
      next: {
        messages?: Array<Row>
        estimates?: Estimates
        options?: Partial<VirtualizerOptions<HTMLDivElement, Element>>
      } = {},
    ) {
      messages = next.messages ?? messages
      estimates = next.estimates ?? estimates
      options = { ...options, ...next.options }
      virtualizer.setOptions(makeOptions())
    },
    // One render of the consumer, through to the scroll event of any write.
    render(next?: Parameters<typeof this.setOptions>[0]) {
      this.setOptions(next)
      commit()
      flush()
    },
    // One animation frame: a scroll command is reconciled in it.
    frame() {
      for (const cb of frames.splice(0)) cb(0)
    },
    // A scroll event from the user: a gesture, or a rubber-band bounce.
    scroll(nextOffset: number, isScrolling = false) {
      scrollTop = reportedScrollTop = nextOffset
      bouncing = nextOffset < 0 || nextOffset > maxScrollTop()
      emit(nextOffset, isScrolling)
    },
    // Where a rendered row sits relative to the top of the viewport.
    rowTop(id: string) {
      const item = virtualizer.getVirtualItems().find((it) => it.key === id)
      if (!item) throw new Error(`row ${id} is not rendered`)
      return item.start - scrollTop
    },
  }
}

test('a row above the reader changes its estimate: the reading row stays put', () => {
  // Row m-8 is cut by the top of the viewport, 25px in.
  const chat = createChat({ offset: 425 })
  expect(chat.rowTop('m-8')).toBe(-25)

  chat.render({ estimates: { 0: 80 } })

  expect(chat.rowTop('m-8')).toBe(-25)
  expect(chat.virtualizer.scrollOffset).toBe(455)
  expect(chat.writes).toEqual([455])

  // And back down when the estimates shrink.
  chat.render({ estimates: { 0: 80, 1: 10, 2: 10 } })

  expect(chat.rowTop('m-8')).toBe(-25)
  expect(chat.virtualizer.scrollOffset).toBe(375)
  expect(chat.writes).toEqual([455, 375])
})

test('a replaced key above the reader loses its measured size: the reading row stays put', () => {
  const chat = createChat({ offset: 400 })
  // m-2 was measured at 120 while the reader was further up.
  chat.virtualizer.resizeItem(2, 120)
  chat.render()
  expect(chat.rowTop('m-8')).toBe(0)
  expect(chat.virtualizer.scrollOffset).toBe(470)

  // The row is replaced (an optimistic id becomes the server id). The new
  // key has no measured size, so the row is back at its 50px estimate.
  const replaced = rows(20)
  replaced[2] = { id: 'm-2-server' }
  chat.render({ messages: replaced })

  expect(chat.rowTop('m-8')).toBe(0)
  expect(chat.virtualizer.scrollOffset).toBe(400)
})

test('a reader pinned at the end stays at the end', () => {
  const chat = createChat({ offset: 800, options: { followOnAppend: true } })
  expect(chat.virtualizer.isAtEnd()).toBe(true)

  chat.render({ estimates: { 0: 80, 5: 120 } })

  expect(chat.rowTop('m-16')).toBe(0)
  expect(chat.scrollTop).toBe(900)
  expect(chat.virtualizer.isAtEnd()).toBe(true)

  // Still pinned for followOnAppend.
  chat.render({ messages: rows(21) })
  expect(chat.virtualizer.isAtEnd()).toBe(true)
  expect(chat.rowTop('m-20')).toBe(150)
})

test('an append after a size change still follows a reader at the end', () => {
  const chat = createChat({ offset: 800, options: { followOnAppend: true } })

  // Both reach the virtualizer before one commit. The first one moved
  // `scrollOffset` with the reading row; the element is still at its end.
  chat.setOptions({ estimates: { 0: 20 } })
  chat.render({ estimates: { 0: 20 }, messages: rows(21) })

  // The end of the list: 20 + 20 * 50 - 200.
  expect(chat.scrollTop).toBe(820)
  expect(chat.virtualizer.isAtEnd()).toBe(true)
})

test('an append after a size change does not pull a reader to the end', () => {
  const chat = createChat({ offset: 780, options: { followOnAppend: true } })

  chat.setOptions({ estimates: { 0: 80 } })
  chat.render({ estimates: { 0: 80 }, messages: rows(21) })

  // 20px from the old end, as before: the reading row moved by 30.
  expect(chat.scrollTop).toBe(810)
})

test('a follow waiting for its commit survives a size change', () => {
  const chat = createChat({ offset: 800, options: { followOnAppend: true } })

  // The append and the new estimate reach the virtualizer before one commit.
  chat.setOptions({ messages: rows(21) })
  chat.render({ estimates: { 0: 80 } })

  // The end of the list: 80 + 20 * 50 - 200.
  expect(chat.scrollTop).toBe(880)
  expect(chat.virtualizer.isAtEnd()).toBe(true)
})

test('an unchanged render with an inline getItemKey reads no layout and writes nothing', () => {
  const chat = createChat({
    offset: 433.3,
    options: { estimateSize: () => 33.37, followOnAppend: true },
  })
  const readsBefore = chat.layoutReads

  chat.render()
  chat.render()

  expect(chat.layoutReads).toBe(readsBefore)
  expect(chat.writes).toEqual([])
  expect(chat.virtualizer.scrollOffset).toBe(433.3)
})

test('an unchanged render during a rubber-band bounce leaves the offset alone', () => {
  const chat = createChat({ offset: 0 })
  chat.scroll(-10, true)

  chat.render()

  expect(chat.virtualizer.scrollOffset).toBe(-10)
  expect(chat.virtualizer.getVirtualItems()[0]!.start).toBe(0)
  expect(chat.writes).toEqual([])
})

test.each([
  ['a scrollMargin', { scrollMargin: 30 }, 0],
  ['a gap', { gap: 10 }, 0],
  ['paddingStart and paddingEnd', { paddingStart: 20, paddingEnd: 40 }, 0],
  ['a footer after the list', {}, 300],
] as const)('the reading row stays put with %s', (_name, options, trailing) => {
  const chat = createChat({ offset: 500, trailing, options })
  const reading = chat.virtualizer.getVirtualItemForOffset(500)!.key as string
  const top = chat.rowTop(reading)

  chat.render({ estimates: { 0: 80, 1: 0 } })

  expect(chat.rowTop(reading)).toBe(top)
  expect(chat.scrollTop).toBe(480)
  expect(chat.writes).toEqual([480])
})

test('a scrollMargin change is left to the browser, also with new estimates', () => {
  const chat = createChat({ offset: 425, options: { scrollMargin: 30 } })

  // Row 0 grows by 30 in the render that moves the list down by 40.
  chat.render({ estimates: { 0: 80 }, options: { scrollMargin: 70 } })

  expect(chat.writes).toEqual([])
  expect(chat.virtualizer.scrollOffset).toBe(425)
})

test('the reading row stays put with two lanes', () => {
  const chat = createChat({ offset: 200, options: { lanes: 2 } })
  expect(chat.rowTop('m-8')).toBe(0)
  expect(chat.rowTop('m-9')).toBe(0)

  // The first row of each lane grows by 30.
  chat.render({ estimates: { 0: 80, 1: 80 } })

  expect(chat.rowTop('m-8')).toBe(0)
  expect(chat.rowTop('m-9')).toBe(0)
  expect(chat.writes).toEqual([230])
})

test('a list shorter than the viewport is not written to', () => {
  const chat = createChat({ count: 3, offset: 0 })

  chat.render({ estimates: { 0: 20, 2: 70 } })

  expect(chat.virtualizer.scrollOffset).toBe(0)
  expect(chat.writes).toEqual([])
})

test('while the element is overscrolled the correction is held, then written', () => {
  const chat = createChat({ offset: 800 })
  // The bounce past the end: a write now would be discarded.
  chat.scroll(810, true)
  const top = chat.rowTop('m-17')

  chat.render({ estimates: { 0: 80 } })

  // The rows are drawn shifted instead, so nothing moves on screen.
  expect(chat.writes).toEqual([])
  expect(chat.rowTop('m-17')).toBe(top)

  // The bounce settles: the held correction is written (and once more by
  // the #1258 retry, after the sizer has grown by it).
  chat.scroll(800)
  chat.render()

  expect(chat.writes).toEqual([830, 830])
  expect(chat.scrollTop).toBe(830)
  expect(chat.rowTop('m-17')).toBe(top + 10)
  expect(chat.virtualizer.isAtEnd()).toBe(true)
})

test('a scroll command waiting for its read-back keeps its target', () => {
  const chat = createChat({ offset: 400 })
  chat.virtualizer.scrollToOffset(600)

  // The render lands before the command's scroll event.
  chat.setOptions({ estimates: { 0: 80 } })
  chat.virtualizer._willUpdate()

  expect(chat.writes).toEqual([600])
  chat.flush()
  expect(chat.virtualizer.scrollOffset).toBe(600)
})

test('an index command that had landed is aimed at its row again', () => {
  const chat = createChat({ offset: 0 })
  // Row m-12 at the bottom of the viewport: 13 * 50 - 200.
  chat.virtualizer.scrollToIndex(12, { align: 'end' })
  chat.flush()
  expect(chat.scrollTop).toBe(450)

  // A row above the reader and one in the viewport grow before the command
  // is reconciled: the index still names its row.
  chat.render({ estimates: { 0: 80, 11: 100 } })
  chat.frame()
  chat.flush()

  // 80 + 10 * 50 + 100 + 50 - 200.
  expect(chat.scrollTop).toBe(530)
  expect(chat.virtualizer.scrollOffset).toBe(530)
})

test('an index command is written again where its target did not move', async () => {
  const chat = createChat({ offset: 0 })
  let settled: boolean | null = null
  chat.virtualizer.scrollToIndex(12, {
    align: 'end',
    onSettled: (ok) => (settled = ok),
  })
  chat.flush()

  // Row 0 grows by what row 11 loses: the anchor moves the viewport with
  // the reading row, and row m-12 ends where it did.
  chat.render({ estimates: { 0: 80, 11: 20 } })
  for (let i = 0; i < 4; i++) {
    chat.frame()
    chat.flush()
  }

  await Promise.resolve()

  expect(chat.scrollTop).toBe(450)
  expect(settled).toBe(true)
})

test('an index command whose viewport a measurement moved is aimed at its row again', async () => {
  const chat = createChat({ offset: 0 })
  let settled: boolean | null = null
  chat.virtualizer.scrollToIndex(12, {
    align: 'end',
    onSettled: (ok) => (settled = ok),
  })
  chat.flush()
  expect(chat.scrollTop).toBe(450)

  // Row 0 is measured 30px taller before the command is reconciled: the
  // viewport moves with its rows, the command's last write stays at 450.
  chat.virtualizer.resizeItem(0, 80)
  expect(chat.virtualizer.scrollOffset).toBe(480)

  // Row 1 grows by what row 11 loses: the anchor moves the viewport by 30,
  // and row m-12 ends where it did.
  chat.render({ estimates: { 1: 80, 11: 20 } })
  expect(chat.virtualizer.scrollOffset).toBe(510)
  for (let i = 0; i < 4; i++) {
    chat.frame()
    chat.flush()
  }
  await Promise.resolve()

  expect(chat.scrollTop).toBe(480)
  expect(settled).toBe(true)
})

test('an end command is written again where the end did not move', async () => {
  const chat = createChat({ offset: 0 })
  let settled: boolean | null = null
  chat.virtualizer.scrollToEnd({ onSettled: (ok) => (settled = ok) })
  chat.flush()
  expect(chat.scrollTop).toBe(800)

  // Row 0 loses what the last row gains: the anchor moves the viewport with
  // the reading row, and the end stays at 800.
  chat.render({ estimates: { 0: 20, 19: 80 } })
  for (let i = 0; i < 4; i++) {
    chat.frame()
    chat.flush()
  }

  await Promise.resolve()

  expect(chat.scrollTop).toBe(800)
  expect(settled).toBe(true)
})

test('a scroll event between two size changes and their commit counts both', () => {
  const chat = createChat({ offset: 400 })

  chat.setOptions({ estimates: { 0: 80 } })
  chat.setOptions({ estimates: { 0: 80, 1: 60 } })
  // The reader moves 10px before the layout effect.
  chat.scroll(410)
  expect(chat.virtualizer.scrollOffset).toBe(450)

  chat.drawSizer()
  chat.virtualizer._willUpdate()
  chat.flush()

  expect(chat.scrollTop).toBe(450)
})

test('a landed index command follows a paddingStart change', async () => {
  const chat = createChat({ offset: 0 })
  let settled: boolean | null = null
  chat.virtualizer.scrollToIndex(12, {
    align: 'end',
    onSettled: (ok) => (settled = ok),
  })
  chat.flush()

  chat.render({ options: { paddingStart: 20 } })
  for (let i = 0; i < 4; i++) {
    chat.frame()
    chat.flush()
  }
  await Promise.resolve()

  // Row m-12 at the bottom of the viewport again: 20 + 13 * 50 - 200.
  expect(chat.scrollTop).toBe(470)
  expect(settled).toBe(true)
})

test('a prepend and a size change before one commit keep the reading row', () => {
  const chat = createChat({ offset: 0 })
  chat.virtualizer.scrollToIndex(12, { align: 'end' })
  chat.flush()
  const top = chat.rowTop('m-12')

  // Two option changes reach the virtualizer before the layout effect: the
  // prepend gives index 12 to another row, so the command is done.
  chat.setOptions({ messages: [{ id: 'm--1' }, ...rows(20)] })
  chat.setOptions({ estimates: { 0: 80 } })
  chat.drawSizer()
  chat.virtualizer._willUpdate()
  chat.flush()
  chat.frame()
  chat.flush()

  expect(chat.rowTop('m-12')).toBe(top)
  // The prepended row at its new estimate: 450 + 80.
  expect(chat.scrollTop).toBe(530)
})

// 5 rows and 80px of paddingEnd: a 330px sizer, the end is at 130. The last
// row grows by 70 and the compensation write to 200 is clamped at 130, since
// the sizer has not grown yet (#1258). The retry belongs to the old layout.
function clampedGrowth() {
  const chat = createChat({
    count: 5,
    offset: 130,
    options: { paddingEnd: 80, scrollEndThreshold: 0 },
  })
  chat.virtualizer.resizeItem(4, 120)
  expect(chat.writes).toEqual([200])
  expect(chat.scrollTop).toBe(130)
  return chat
}

test('a clamped compensation that was read back is left to its retry', () => {
  const chat = clampedGrowth()
  // The clamped position is reported; the compensation still aims at 200.
  chat.scroll(130)

  chat.render({ estimates: { 0: 80 } })

  // The rebuild is not anchored while the retry is pending: the retry
  // lands at its target, as it does without the new estimate.
  expect(chat.scrollTop).toBe(200)
  expect(chat.virtualizer.scrollOffset).toBe(200)
})

test.each([
  ['a scrollMargin', { scrollMargin: 30 }, 0, 160, 230],
  ['a footer after the list', {}, 300, 430, 500],
] as const)(
  'a clamped compensation that was read back is left to its retry with %s',
  (_name, options, trailing, end, target) => {
    const chat = createChat({
      count: 5,
      offset: end,
      trailing,
      options: { paddingEnd: 80, scrollEndThreshold: 0, ...options },
    })
    chat.virtualizer.resizeItem(4, 120)
    expect(chat.writes).toEqual([target])
    expect(chat.scrollTop).toBe(end)
    chat.scroll(end)

    chat.render({ estimates: { 0: 80 } })

    expect(chat.scrollTop).toBe(target)
    expect(chat.virtualizer.scrollOffset).toBe(target)
  },
)

test('a clamped compensation not read back yet moves with the reading row', () => {
  const chat = clampedGrowth()

  // `scrollOffset` is still the write's target, so the anchor starts there.
  chat.render({ estimates: { 0: 80 } })

  // The end of the grown list: 80 + 3 * 50 + 120 + 80 - 200.
  expect(chat.scrollTop).toBe(230)
  expect(chat.virtualizer.isAtEnd()).toBe(true)
})

test('a clamp record the layout cannot reach does not switch the anchor off', () => {
  // A list shorter than the viewport gets a page of history: the anchor
  // write is clamped at the end, and its record stays while the reader
  // sits there.
  const chat = createChat({ count: 3, offset: 0 })
  const history = Array.from({ length: 20 }, (_, i) => ({ id: `h-${i}` }))
  chat.render({ messages: [...history, ...rows(3)] })
  chat.render()
  chat.frame()
  chat.flush()
  expect(chat.scrollTop).toBe(950)
  const top = chat.rowTop('m-0')

  chat.render({ estimates: { 0: 130 } })

  expect(chat.rowTop('m-0')).toBe(top)
  expect(chat.virtualizer.isAtEnd()).toBe(true)
})

test('a clamped compensation write is retried past a prepend', () => {
  const chat = clampedGrowth()

  chat.render({ messages: [{ id: 'm--1' }, ...rows(5)] })

  expect(chat.scrollTop).toBe(250)
  expect(chat.virtualizer.scrollOffset).toBe(250)
  expect(chat.virtualizer.isAtEnd()).toBe(true)
})

test('a compensation write clamped after the anchor moved keeps its retry', () => {
  const chat = createChat({ count: 4, offset: 0 })
  chat.setOptions({ messages: [{ id: 'm--1' }, ...rows(4)] })
  chat.drawSizer()
  // The new row's ref measures it before the layout effect runs: the write
  // to 120 is clamped at 50, in the layout the anchor already moved to.
  chat.virtualizer.resizeItem(0, 120)
  chat.virtualizer._willUpdate()
  chat.flush()
  expect(chat.scrollTop).toBe(50)

  // The sizer grows by the measured row: the retry lands.
  chat.render()

  expect(chat.scrollTop).toBe(120)
  expect(chat.rowTop('m-0')).toBe(0)
})
