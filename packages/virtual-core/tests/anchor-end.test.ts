import { expect, test, vi } from 'vitest'
import {
  Virtualizer,
  observeElementOffset,
  observeElementRect,
} from '../src/index'

// ─── end anchoring / chat-style reverse virtualization ──────────────────────

const makeMessages = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ id: `m-${i}` }))

function createChatVirtualizer({
  messages = makeMessages(8),
  offset = 0,
  viewportSize = 200,
  itemSize = 50,
  estimateSize = () => itemSize,
  lanes,
  followOnAppend = false,
  threshold = 1,
  paddingEnd = 0,
  scrollMargin = 0,
  trailing = 0,
  gap = 0,
}: {
  messages?: Array<{ id: string }>
  offset?: number
  viewportSize?: number
  itemSize?: number
  estimateSize?: (index: number) => number
  lanes?: number
  followOnAppend?: boolean | 'auto' | 'smooth' | 'instant'
  threshold?: number
  paddingEnd?: number
  scrollMargin?: number
  trailing?: number
  gap?: number
}) {
  let currentMessages = messages
  let currentEstimateSize = estimateSize
  const scrollToFn = vi.fn()
  let offsetCb: ((offset: number, isScrolling: boolean) => void) | null = null
  const scrollElement = {
    scrollTop: offset,
    scrollLeft: 0,
    scrollHeight: 0,
    scrollWidth: 1000,
    clientHeight: viewportSize,
    clientWidth: 400,
    offsetHeight: viewportSize,
    ownerDocument: {
      defaultView: {
        requestAnimationFrame: (_cb: FrameRequestCallback) => {
          return 1
        },
        cancelAnimationFrame: vi.fn(),
        performance: { now: () => Date.now() },
        ResizeObserver: vi.fn(function () {
          return {
            observe: vi.fn(),
            unobserve: vi.fn(),
            disconnect: vi.fn(),
          }
        }),
      },
    },
  } as unknown as HTMLDivElement

  const makeOptions = () => {
    const messagesSnapshot = currentMessages

    return {
      count: messagesSnapshot.length,
      estimateSize: currentEstimateSize,
      getItemKey: (index: number) => messagesSnapshot[index]!.id,
      getScrollElement: () => scrollElement,
      scrollToFn,
      observeElementRect: (
        _instance: any,
        cb: (rect: { width: number; height: number }) => void,
      ) => {
        cb({ width: 400, height: viewportSize })
        return () => {}
      },
      observeElementOffset: (
        _instance: any,
        cb: (offset: number, isScrolling: boolean) => void,
      ) => {
        offsetCb = cb
        cb(scrollElement.scrollTop, false)
        return () => {}
      },
      anchorTo: 'end' as const,
      lanes,
      followOnAppend,
      scrollEndThreshold: threshold,
      paddingEnd,
      scrollMargin,
      gap,
    }
  }

  const virtualizer = new Virtualizer(makeOptions())
  const updateSizer = () => {
    ;(scrollElement as any).scrollHeight = Math.max(
      viewportSize,
      scrollMargin + virtualizer.getTotalSize() + trailing,
    )
  }
  updateSizer()
  virtualizer._willUpdate()
  scrollToFn.mockClear()

  return {
    messages,
    virtualizer,
    scrollElement,
    scrollToFn,
    writes: () => scrollToFn.mock.calls.map(([offset]) => offset),
    setMessages(
      nextMessages: Array<{ id: string }>,
      nextEstimateSize = currentEstimateSize,
    ) {
      currentMessages = nextMessages
      currentEstimateSize = nextEstimateSize
      virtualizer.setOptions(makeOptions())
      updateSizer()
      virtualizer._willUpdate()
    },
    // Simulate the browser's scroll event after a write (or a gesture).
    emitScroll(nextOffset: number, isScrolling = false) {
      scrollElement.scrollTop = nextOffset
      offsetCb?.(nextOffset, isScrolling)
    },
  }
}

test('anchorTo:end keeps visible content stable when older items are prepended', () => {
  const messages = Array.from({ length: 5 }, (_, i) => ({ id: `m-${i}` }))
  const { setMessages, scrollToFn } = createChatVirtualizer({
    messages,
    offset: 100,
  })

  setMessages([{ id: 'm--2' }, { id: 'm--1' }, ...messages])

  expect(scrollToFn).toHaveBeenCalledTimes(1)
  const [offset, options] = scrollToFn.mock.calls[0]!
  expect(offset).toBe(200)
  expect(options.adjustments).toBeUndefined()
})

test('anchorTo:end does not yank a scrolled-up user when items append', () => {
  const messages = Array.from({ length: 8 }, (_, i) => ({ id: `m-${i}` }))
  const { setMessages, scrollToFn } = createChatVirtualizer({
    messages,
    offset: 100,
    followOnAppend: true,
  })

  setMessages([...messages, { id: 'm-8' }])

  expect(scrollToFn).not.toHaveBeenCalled()
})

test('anchorTo:end preserves a reading anchor with a stable key callback', () => {
  const messages = Array.from({ length: 20 }, (_, i) => ({ id: `m-${i}` }))
  const { virtualizer, scrollToFn, emitScroll } = createChatVirtualizer({
    messages,
    offset: 400,
    followOnAppend: false,
  })
  const readingKey = virtualizer.getVirtualItemForOffset(400)!.key
  virtualizer.getVirtualItems()

  for (let step = 1; step <= 2; step++) {
    scrollToFn.mockClear()
    messages.splice(0, 1)
    messages.push({ id: `m-${19 + step}` })
    // Keep the same callback; the old edge keys have not been read yet.
    virtualizer.setOptions(virtualizer.options)
    virtualizer._willUpdate()

    const target = 400 - step * 50
    expect(scrollToFn.mock.calls.at(-1)?.[0]).toBe(target)
    emitScroll(target)
    expect(virtualizer.getVirtualItemForOffset(target)?.key).toBe(readingKey)
    for (const item of virtualizer.getVirtualItems()) {
      expect(item.key).toBe(messages[item.index]!.id)
    }
  }
})

test('anchorTo:end preserves the reading row as estimates and keys above change', () => {
  const {
    messages,
    virtualizer: v,
    setMessages,
    scrollToFn,
    writes,
  } = createChatVirtualizer({ messages: makeMessages(9), offset: 125 })
  setMessages(messages, (i) => (i === 0 ? 80 : 50))
  expect(writes()).toEqual([155])
  expect(v.getVirtualItemForOffset(155)?.start).toBe(130)

  v.resizeItem(1, 100)
  expect(v.scrollOffset).toBe(205)
  scrollToFn.mockClear()
  setMessages([messages[0]!, { id: 'm-1b' }, ...messages.slice(2)])
  expect(writes()).toEqual([155])
  expect(v.scrollOffset).toBe(155)
  expect(v.getVirtualItemForOffset(155)?.key).toBe('m-2')
})

test('anchorTo:end does not follow a reading key moved by a same-edge reorder', () => {
  const { messages, virtualizer, setMessages, writes } = createChatVirtualizer({
    offset: 125,
  })
  const reordered = [0, 1, 3, 2, 4, 5, 6, 7].map((i) => messages[i]!)
  setMessages(reordered, (i) => (i === 0 ? 80 : 50))
  expect([virtualizer.scrollOffset, writes()]).toEqual([125, []])
})

test.each([
  [0, 0],
  [30, 0],
  [0, 10],
])(
  'anchorTo:end clamps an estimate rebuild (margin: %i, from bottom: %i)',
  (scrollMargin, fromBottom) => {
    const bottom = 200 + scrollMargin
    const { messages, virtualizer, setMessages, writes } =
      createChatVirtualizer({
        offset: bottom - fromBottom,
        scrollMargin,
      })
    setMessages(messages, (i) => (i === 0 ? 80 : i === 7 ? 0 : 50))
    expect(virtualizer.scrollOffset).toBe(bottom - 20)
    virtualizer.scrollBy(-25)
    expect(writes()).toEqual([bottom - 20, bottom - 45])
  },
)

test('anchorTo:end pins a visible row after a gap and a collapsed row', () => {
  const { messages, virtualizer, setMessages, writes } = createChatVirtualizer({
    messages: makeMessages(10),
    offset: 115,
    viewportSize: 100,
    gap: 10,
    estimateSize: (i) => (i === 2 || i === 6 ? 0 : 50),
  })
  const reordered = [0, 1, 6, 3, 4, 5, 2, 7, 8, 9].map((i) => messages[i]!)
  setMessages(reordered)
  expect([virtualizer.scrollOffset, writes()]).toEqual([115, []])
  setMessages(reordered, (i) => (i === 2 ? 30 : i === 6 ? 0 : 50))
  expect(writes()).toEqual([145])
  expect(virtualizer.getVirtualItemForOffset(160)?.key).toBe('m-3')
})

test('anchorTo:end keeps the gap offset when filtering rows', () => {
  const { messages, virtualizer, setMessages, writes } = createChatVirtualizer({
    messages: makeMessages(12),
    offset: 175,
    gap: 10,
  })
  setMessages(messages.filter((_, i) => i % 2 === 0))
  expect(writes()).toEqual([115])
  expect(virtualizer.getVirtualItemForOffset(115)?.key).toBe('m-2')
})

test('anchorTo:end does not follow estimate changes in a shorter lane', () => {
  const { messages, virtualizer, setMessages, writes } = createChatVirtualizer({
    messages: makeMessages(10),
    offset: 200,
    lanes: 2,
    estimateSize: (i) => (i === 0 ? 1000 : 50),
  })
  setMessages(messages, (i) => (i === 0 ? 1000 : i === 1 ? 80 : 50))
  expect([virtualizer.scrollOffset, writes()]).toEqual([200, []])
})

test.each([
  [200, [0, 50, 50, 50], [25, 50, 50, 50]],
  [0, [50, 50, 50, 50], [50, 50, 50, 300]],
] as const)(
  'anchorTo:end ignores unreachable growth (viewport: %i)',
  (viewportSize, before, after) => {
    const { messages, virtualizer, setMessages, writes } =
      createChatVirtualizer({
        messages: makeMessages(before.length),
        viewportSize,
        threshold: 200,
        estimateSize: (i) => before[i]!,
      })
    setMessages(messages, (i) => after[i]!)
    expect([virtualizer.scrollOffset, writes()]).toEqual([0, []])
  },
)

test('anchorTo:end does not adjust scroll when the axis changes', () => {
  const {
    virtualizer: v,
    scrollElement,
    writes,
  } = createChatVirtualizer({
    messages: makeMessages(4),
  })
  Object.assign(scrollElement, { clientWidth: 600, scrollWidth: 600 })
  v.scrollRect = { width: 600, height: 200 }
  v.setOptions({
    ...v.options,
    horizontal: true,
    getItemKey: (i) => `m-${i}`,
    estimateSize: () => 110,
  })
  v._willUpdate()
  expect([v.scrollOffset, writes()]).toEqual([0, []])
})

test('anchorTo:end does not scroll a header when a row below it unfolds', () => {
  const { messages, virtualizer, setMessages, writes } = createChatVirtualizer({
    scrollMargin: 300,
    estimateSize: (i) => (i === 0 ? 0 : 50),
  })
  setMessages(messages, (i) => (i === 0 ? 30 : 50))
  expect([virtualizer.scrollOffset, writes()]).toEqual([0, []])
})

test.each(['scrollMargin', 'paddingStart'] as const)(
  'anchorTo:end does not scroll on a post-mount %s change',
  (option) => {
    const { messages, virtualizer, writes } = createChatVirtualizer({})
    virtualizer.setOptions({
      ...virtualizer.options,
      [option]: 100,
      getItemKey: (i) => messages[i]!.id,
    })
    virtualizer._willUpdate()
    expect([virtualizer.scrollOffset, writes()]).toEqual([0, []])
  },
)

test('anchorTo:end does not follow last-row growth before an external footer', () => {
  const { messages, virtualizer, emitScroll, setMessages, writes } =
    createChatVirtualizer({ trailing: 300 })
  emitScroll(200)
  setMessages(messages, (i) => (i === 7 ? 150 : 50))
  expect([virtualizer.scrollOffset, writes()]).toEqual([200, []])
})

test.each([
  { trailing: 100, first: 20, last: 80, target: 300, offsets: [] },
  { trailing: 50, first: 50, last: 150, target: 350, offsets: [350] },
])(
  'anchorTo:end stays pinned with a $trailing px footer',
  ({ trailing, first, last, target, offsets }) => {
    const { messages, virtualizer, emitScroll, setMessages, writes } =
      createChatVirtualizer({ trailing })
    emitScroll(200 + trailing)
    setMessages(messages, (i) => (i === 0 ? first : i === 7 ? last : 50))
    expect([virtualizer.scrollOffset, writes()]).toEqual([target, offsets])
    expect(virtualizer.isAtEnd()).toBe(true)
  },
)

test('anchorTo:end does not treat an underfilled list with a footer as pinned', () => {
  const { messages, virtualizer, emitScroll, setMessages, writes } =
    createChatVirtualizer({ messages: makeMessages(3), trailing: 300 })
  emitScroll(0)
  setMessages(messages, (i) => (i === 2 ? 150 : 50))
  expect([virtualizer.scrollOffset, writes()]).toEqual([0, []])
})

test.each([
  { before: 50, after: 0, first: 20, last: 80 },
  { before: 0, after: 300, first: 50, last: 150 },
])(
  'anchorTo:end uses the live footer size without a scroll event ($before to $after)',
  ({ before, after, first, last }) => {
    const {
      messages,
      virtualizer: v,
      scrollElement,
      emitScroll,
      writes,
    } = createChatVirtualizer({ trailing: before })
    emitScroll(200)
    Object.assign(scrollElement, { scrollHeight: 400 + after })
    v.setOptions({
      ...v.options,
      getItemKey: (i) => messages[i]!.id,
      estimateSize: (i) => (i === 0 ? first : i === 7 ? last : 50),
    })
    Object.assign(scrollElement, { scrollHeight: v.getTotalSize() + after })
    v._willUpdate()
    expect([v.scrollOffset, writes()]).toEqual([200, []])
  },
)

test('anchorTo:end follows growth past the viewport after an underfilled rebuild', () => {
  const { messages, virtualizer, setMessages, writes } = createChatVirtualizer({
    messages: makeMessages(3),
  })
  setMessages(messages, (i) => (i === 2 ? 70 : 50))
  expect([virtualizer.scrollOffset, writes()]).toEqual([0, []])
  setMessages(messages, (i) => (i === 2 ? 130 : 50))
  expect([virtualizer.scrollOffset, writes()]).toEqual([30, [30]])
})

test.each([
  { paddingEnd: 0, lastSize: 50, target: 480, offsets: [480] },
  { paddingEnd: 300, lastSize: 20, target: 450, offsets: [] },
])(
  'anchorTo:end preserves position in the footer (paddingEnd: $paddingEnd)',
  ({ paddingEnd, lastSize, target, offsets }) => {
    const { messages, virtualizer, setMessages, writes } =
      createChatVirtualizer({
        offset: 450,
        paddingEnd,
        trailing: 300 - paddingEnd,
      })
    setMessages(messages, (i) => (i === 0 ? 80 : i === 7 ? lastSize : 50))
    expect([virtualizer.scrollOffset, writes()]).toEqual([target, offsets])
  },
)

test('anchorTo:end leaves elastic overscroll alone when row starts stay put', () => {
  const {
    messages,
    virtualizer: v,
    setMessages,
    emitScroll,
    writes,
  } = createChatVirtualizer({})
  emitScroll(-10)
  const starts = () => v.getVirtualItems().map(({ start }) => start)
  const before = starts()
  setMessages(messages)
  expect([v.scrollOffset, writes(), starts()]).toEqual([-10, [], before])
})

test('anchorTo:end holds the full anchor shift during bottom overscroll', () => {
  const { messages, virtualizer, setMessages, emitScroll, writes } =
    createChatVirtualizer({ offset: 200 })
  emitScroll(240, true)
  setMessages(messages, (i) => (i === 0 ? 80 : 50))
  expect([virtualizer.scrollOffset, writes()]).toEqual([270, []])
})

test('anchorTo:end preserves a resize retry from before layout effects', () => {
  const {
    virtualizer: v,
    scrollElement,
    emitScroll,
    writes,
  } = createChatVirtualizer({ messages: makeMessages(4) })
  v.setOptions({ ...v.options, count: 5, getItemKey: (i) => `m-${i - 1}` })
  Object.assign(scrollElement, { scrollHeight: 250 })
  v.resizeItem(0, 120)
  v._willUpdate()
  emitScroll(50)
  Object.assign(scrollElement, { scrollHeight: 320 })
  v._willUpdate()
  expect(writes()).toEqual([50, 120, 120])
})

test('followOnAppend keeps an end-pinned user at the end when items append', () => {
  const messages = Array.from({ length: 5 }, (_, i) => ({ id: `m-${i}` }))
  const { setMessages, scrollToFn } = createChatVirtualizer({
    messages,
    offset: 50,
    followOnAppend: true,
  })

  setMessages([...messages, { id: 'm-5' }])

  expect(scrollToFn).toHaveBeenCalledTimes(1)
  const [offset, options] = scrollToFn.mock.calls[0]!
  expect(offset).toBe(100)
  expect(options.behavior).toBe('auto')
})

test('followOnAppend still follows after a same-total estimate rebuild', () => {
  const { messages, virtualizer, setMessages, writes } = createChatVirtualizer({
    offset: 200,
    followOnAppend: true,
  })
  setMessages(messages, (i) => (i === 0 ? 20 : i === 7 ? 80 : 50))
  expect([virtualizer.scrollOffset, writes()]).toEqual([200, []])
  setMessages([...messages, { id: 'm-8' }])
  expect(writes()).toEqual([250])
})

test('followOnAppend accepts smooth behavior', () => {
  const messages = Array.from({ length: 5 }, (_, i) => ({ id: `m-${i}` }))
  const { setMessages, scrollToFn } = createChatVirtualizer({
    messages,
    offset: 50,
    followOnAppend: 'smooth',
  })

  setMessages([...messages, { id: 'm-5' }])

  expect(scrollToFn).toHaveBeenCalledTimes(1)
  expect(scrollToFn.mock.calls[0]![1].behavior).toBe('smooth')
})

test.each([
  { removed: 1, appended: 1, behavior: true as const },
  { removed: 1, appended: 2, behavior: true as const },
  { removed: 3, appended: 3, behavior: true as const },
  { removed: 3, appended: 1, behavior: true as const },
  { removed: 1, appended: 1, behavior: 'smooth' as const },
])(
  'followOnAppend follows a sliding window removing $removed and appending $appended with $behavior',
  ({ removed, appended, behavior }) => {
    const messages = Array.from({ length: 8 }, (_, i) => ({ id: `m-${i}` }))
    const { setMessages, scrollToFn } = createChatVirtualizer({
      messages,
      offset: 200,
      followOnAppend: behavior,
    })
    const nextMessages = [
      ...messages.slice(removed),
      ...Array.from({ length: appended }, (_, i) => ({ id: `m-${8 + i}` })),
    ]

    setMessages(nextMessages)

    expect(scrollToFn).toHaveBeenCalledTimes(1)
    expect(scrollToFn.mock.calls[0]![0]).toBe(nextMessages.length * 50 - 200)
    expect(scrollToFn.mock.calls[0]![1].behavior).toBe(
      behavior === true ? 'auto' : behavior,
    )
  },
)

test.each([
  { offset: 100, followOnAppend: true, threshold: 1, target: 50 },
  { offset: 200, followOnAppend: false, threshold: 1, target: 150 },
  { offset: 195, followOnAppend: true, threshold: 4, target: 145 },
  { offset: 196, followOnAppend: true, threshold: 4, target: 200 },
])(
  'followOnAppend respects offset $offset, enabled $followOnAppend and threshold $threshold for a sliding window',
  ({ offset, followOnAppend, threshold, target }) => {
    const messages = Array.from({ length: 8 }, (_, i) => ({ id: `m-${i}` }))
    const { setMessages, scrollToFn } = createChatVirtualizer({
      messages,
      offset,
      followOnAppend,
      threshold,
    })

    setMessages([...messages.slice(1), { id: 'm-8' }])

    expect(scrollToFn).toHaveBeenCalledTimes(1)
    expect(scrollToFn.mock.calls[0]![0]).toBe(target)
  },
)

test('followOnAppend stays pinned across sliding updates without scroll events', () => {
  const messages = Array.from({ length: 8 }, (_, i) => ({ id: `m-${i}` }))
  const { virtualizer, setMessages, scrollToFn } = createChatVirtualizer({
    messages,
    offset: 200,
    followOnAppend: true,
  })

  // Equal-size append + trim leaves the DOM offset unchanged, so no scroll event fires.
  setMessages([...messages.slice(1), { id: 'm-8' }])
  expect(virtualizer.isAtEnd()).toBe(true)

  setMessages([...messages.slice(2), { id: 'm-8' }, { id: 'm-9' }])
  expect(virtualizer.isAtEnd()).toBe(true)
  expect(scrollToFn.mock.calls.at(-1)![0]).toBe(200)
})

test('followOnAppend stays pinned with a stable key callback', () => {
  const messages = Array.from({ length: 20 }, (_, i) => ({ id: `m-${i}` }))
  const { virtualizer, scrollToFn } = createChatVirtualizer({
    messages,
    offset: 800,
    followOnAppend: true,
  })
  virtualizer.getVirtualItems()

  for (let step = 1; step <= 2; step++) {
    scrollToFn.mockClear()
    messages.splice(0, 1)
    messages.push({ id: `m-${19 + step}` })
    virtualizer.setOptions(virtualizer.options)
    virtualizer._willUpdate()

    expect(scrollToFn.mock.calls.at(-1)?.[0]).toBe(800)
    // A no-op end scroll produces no browser scroll event.
    expect(virtualizer.isAtEnd()).toBe(true)
    virtualizer.getVirtualItems()
  }
})

test.each([
  { name: 'replacement', ids: [8, 9, 10, 11, 12, 13, 14, 15], target: null },
  { name: 'reorder', ids: [1, 0, 2, 3, 4, 5, 7, 6], target: null },
  { name: 'rotation', ids: [1, 2, 3, 4, 5, 6, 7, 0], target: 150 },
  { name: 'rotation with append', ids: [2, 3, 4, 5, 6, 7, 0, 8], target: 100 },
  { name: 'reordered overlap', ids: [1, 3, 2, 4, 5, 6, 7, 8], target: 150 },
  { name: 'trim only', ids: [1, 2, 3, 4, 5, 6, 7], target: 150 },
  {
    name: 'prepend and trim tail',
    ids: [-1, 0, 1, 2, 3, 4, 5, 6],
    target: 250,
  },
])('followOnAppend does not follow $name', ({ ids, target }) => {
  const messages = Array.from({ length: 8 }, (_, i) => ({ id: `m-${i}` }))
  const { setMessages, scrollToFn } = createChatVirtualizer({
    messages,
    offset: 200,
    followOnAppend: true,
  })

  setMessages(ids.map((id) => ({ id: `m-${id}` })))

  if (target === null) {
    expect(scrollToFn).not.toHaveBeenCalled()
  } else {
    expect(scrollToFn).toHaveBeenCalledTimes(1)
    expect(scrollToFn.mock.calls[0]![0]).toBe(target)
    expect(scrollToFn.mock.calls[0]![1].behavior).toBeUndefined()
  }
})

test('anchorTo:end keeps a pinned streaming message pinned as it grows', () => {
  const messages = Array.from({ length: 5 }, (_, i) => ({ id: `m-${i}` }))
  const { virtualizer, scrollElement, scrollToFn } = createChatVirtualizer({
    messages,
    offset: 50,
  })

  ;(scrollElement as any).scrollHeight = 320
  virtualizer.resizeItem(4, 120)

  expect(scrollToFn).toHaveBeenCalledTimes(1)
  const [offset, options] = scrollToFn.mock.calls[0]!
  expect(offset).toBe(50)
  expect(options.adjustments).toBe(70)
})

test('anchorTo:end stays pinned across consecutive resizes when the scrollTop write is clamped', () => {
  const messages = Array.from({ length: 5 }, (_, i) => ({ id: `m-${i}` }))
  const { virtualizer, scrollToFn } = createChatVirtualizer({
    messages,
    offset: 50,
  })

  // First growth tick. The DOM `scrollTop` write may be clamped because the
  // consumer hasn't grown the sizer yet (`notify()` runs after the
  // adjustment in `resizeItem`), so no scroll event fires — `scrollToFn`
  // here is a no-op mock, mirroring that.
  virtualizer.resizeItem(4, 120)
  expect(scrollToFn).toHaveBeenCalledTimes(1)
  expect(scrollToFn.mock.calls[0]![1].adjustments).toBe(70)
  scrollToFn.mockClear()

  // Second growth tick with no scroll event in between. Before the fix,
  // `getVirtualDistanceFromEnd()` would compute against the stale
  // `scrollOffset` (50) and a grown `getTotalSize()` (320), conclude we had
  // drifted 70 px from the end (> `scrollEndThreshold: 1`), and skip the
  // adjustment — drifting forever from tick 2 onward.
  virtualizer.resizeItem(4, 200)
  expect(scrollToFn).toHaveBeenCalledTimes(1)
  expect(scrollToFn.mock.calls[0]![0]).toBe(120)
  expect(scrollToFn.mock.calls[0]![1].adjustments).toBe(80)
})

test('anchorTo:end does not follow streaming growth when user is away from end', () => {
  const messages = Array.from({ length: 8 }, (_, i) => ({ id: `m-${i}` }))
  const { virtualizer, scrollToFn } = createChatVirtualizer({
    messages,
    offset: 50,
  })

  virtualizer.resizeItem(7, 120)

  expect(scrollToFn).not.toHaveBeenCalled()
})

test('anchorTo:end does not follow streaming growth when user is away from end, with a scrollMargin', () => {
  // Same situation as the test above, with a 150px header sharing the
  // scroller. The reader sits 100px above the end, inside the margin.
  const messages = Array.from({ length: 8 }, (_, i) => ({ id: `m-${i}` }))
  const { virtualizer, scrollToFn } = createChatVirtualizer({
    messages,
    offset: 250,
    scrollMargin: 150,
  })

  expect(virtualizer.getDistanceFromEnd()).toBe(100)
  expect(virtualizer.isAtEnd()).toBe(false)

  virtualizer.resizeItem(7, 120)

  expect(scrollToFn).not.toHaveBeenCalled()
})

test('anchorTo:end still pins an end-pinned viewport with a scrollMargin', () => {
  const messages = Array.from({ length: 8 }, (_, i) => ({ id: `m-${i}` }))
  const { virtualizer, scrollToFn } = createChatVirtualizer({
    messages,
    offset: 350,
    scrollMargin: 150,
  })

  expect(virtualizer.isAtEnd()).toBe(true)

  virtualizer.resizeItem(7, 120)

  expect(scrollToFn).toHaveBeenCalledTimes(1)
  expect(scrollToFn.mock.calls[0]![1].adjustments).toBe(70)
})

test('anchorTo:end with a scrollMargin writes nothing when the list empties and follows the refill', () => {
  const messages = Array.from({ length: 8 }, (_, i) => ({ id: `m-${i}` }))
  const { virtualizer, scrollToFn, setMessages, emitScroll } =
    createChatVirtualizer({
      messages,
      offset: 410,
      paddingEnd: 60,
      scrollMargin: 150,
      followOnAppend: true,
    })

  setMessages([])
  expect(virtualizer.getTotalSize()).toBe(60)
  expect(scrollToFn).not.toHaveBeenCalled()

  // The shorter sizer clamps the element: 150 + 60 - 200.
  emitScroll(10)
  expect(virtualizer.isAtEnd()).toBe(true)

  setMessages(messages)
  expect(scrollToFn).toHaveBeenCalledTimes(1)
  expect(scrollToFn.mock.calls[0]![0]).toBe(410)
})

test('isAtEnd and getDistanceFromEnd use the scroll element max offset', () => {
  const messages = Array.from({ length: 5 }, (_, i) => ({ id: `m-${i}` }))
  const { virtualizer } = createChatVirtualizer({
    messages,
    offset: 40,
    threshold: 15,
  })

  expect(virtualizer.getDistanceFromEnd()).toBe(10)
  expect(virtualizer.isAtEnd()).toBe(true)
  expect(virtualizer.isAtEnd(5)).toBe(false)
})

// ─── #1229: negative tracked scrollOffset must not survive compensation ─────
// anchorTo: 'end' + element scrolling + items measuring smaller than their
// estimates + content shorter than the viewport. The end-anchor compensation
// applies a negative delta; the DOM clamps the scrollTop write to 0 and an
// unscrollable element never fires a scroll event, so an unclamped tracked
// offset would stay negative forever — phantom getDistanceFromEnd(), wedged
// _flushIosDeferredIfReady.

const makeUnscrollableElement = () => {
  // Content fits the viewport: the browser clamps scrollHeight to
  // clientHeight, so maxScrollOffset = 0 and no scroll event can fire.
  const el = {
    scrollTop: 0,
    scrollLeft: 0,
    scrollWidth: 400,
    scrollHeight: 600,
    clientWidth: 400,
    clientHeight: 600,
    scrollTo: ({ top }: { top: number }) => {
      el.scrollTop = Math.max(0, Math.min(top, 0))
    },
  }
  return el as unknown as HTMLDivElement
}

const unscrollableOptions = (
  scrollElement: HTMLDivElement,
  offsetCbRef: {
    current: ((offset: number, isScrolling: boolean) => void) | null
  },
) => ({
  count: 5,
  // Estimates larger than the real measured sizes
  estimateSize: () => 100,
  anchorTo: 'end' as const,
  getScrollElement: () => scrollElement,
  scrollToFn: (
    offset: number,
    {
      adjustments = 0,
      behavior,
    }: { adjustments?: number; behavior?: ScrollBehavior },
    instance: Virtualizer<HTMLDivElement, any>,
  ) => {
    instance.scrollElement?.scrollTo?.({ top: offset + adjustments, behavior })
  },
  observeElementRect: (
    _instance: unknown,
    cb: (rect: { width: number; height: number }) => void,
  ) => {
    cb({ width: 400, height: 600 })
    return () => {}
  },
  observeElementOffset: (
    _instance: unknown,
    cb: (offset: number, isScrolling: boolean) => void,
  ) => {
    offsetCbRef.current = cb
    cb(0, false)
    return () => {}
  },
})

test('anchorTo end: shrink compensation clamps tracked scrollOffset at 0 when content fits the viewport (#1229)', () => {
  const scrollElement = makeUnscrollableElement()
  const offsetCbRef = { current: null as any }
  const virtualizer = new Virtualizer(
    unscrollableOptions(scrollElement, offsetCbRef),
  )

  virtualizer._willUpdate()
  virtualizer.getVirtualItems()

  // Real sizes come in smaller than the estimates (98 vs 100)
  for (let i = 0; i < 5; i++) {
    virtualizer.resizeItem(i, 98)
  }

  // The element is trivially at its end: 490px of content in a 600px
  // viewport, pinned at scrollTop 0.
  expect(scrollElement.scrollTop).toBe(0)
  expect(virtualizer.scrollOffset).toBe(0)
  expect(virtualizer.getDistanceFromEnd()).toBe(0)
  expect(virtualizer.isAtEnd()).toBe(true)
})

test('anchorTo end: setOptions re-anchor clamps tracked scrollOffset at 0 (#1229)', () => {
  const scrollElement = makeUnscrollableElement()
  const offsetCbRef = { current: null as any }
  const options = unscrollableOptions(scrollElement, offsetCbRef)
  const virtualizer = new Virtualizer(options)

  virtualizer._willUpdate()
  virtualizer.getVirtualItems()

  // Simulate a transiently negative offset reported by a real scroll event
  // (elastic overscroll) landing right before an options update.
  offsetCbRef.current!(-10, false)
  expect(virtualizer.scrollOffset).toBe(-10)

  // Trim the last item: edge keys change, triggering the end-anchor
  // re-resolution in setOptions. The anchor item (index 0) still starts at
  // 0, so the unclamped offset would be written back as -10.
  virtualizer.setOptions({ ...options, count: 4 })

  expect(virtualizer.scrollOffset).toBe(0)
})

// ─── #1258: compensation write clamped by a not-yet-grown sizer ─────────────
// 5 items × 50px + paddingEnd 80 = 330px sizer, 200px viewport → the bottom is
// scrollTop 130. When the last item grows by 70, resizeItem writes 200, but
// the consumer has not committed the 400px sizer yet, so the browser clamps
// the write to the current max (130) — exactly paddingEnd short once the
// overflowing item alone has extended scrollHeight. The write must be
// re-issued once the sizer has grown.

function clampedGrowthSetup() {
  const messages = Array.from({ length: 5 }, (_, i) => ({ id: `m-${i}` }))
  const setup = createChatVirtualizer({
    messages,
    offset: 130,
    paddingEnd: 80,
    threshold: 0,
  })
  setup.virtualizer.resizeItem(4, 120)
  // The end-anchor compensation fired against the not-yet-grown sizer.
  expect(setup.scrollToFn).toHaveBeenCalledTimes(1)
  expect(setup.scrollToFn.mock.calls[0]![1].adjustments).toBe(70)
  return setup
}

test.each([
  { readBack: false, first: 80, fourth: 50, target: 230 },
  { readBack: true, first: 20, fourth: 50, target: 170 },
  { readBack: true, first: 20, fourth: 80, target: 200 },
])(
  'anchorTo:end handles a pending resize retry on rebuild (target: $target)',
  ({ readBack, first, fourth, target }) => {
    const { virtualizer, scrollElement, emitScroll, scrollToFn, writes } =
      clampedGrowthSetup()
    if (readBack) emitScroll(130)
    scrollToFn.mockClear()
    const { getItemKey } = virtualizer.options
    virtualizer.setOptions({
      ...virtualizer.options,
      getItemKey: (i) => getItemKey(i),
      estimateSize: (i) => (i === 0 ? first : i === 3 ? fourth : 50),
    })
    const unchanged = first + fourth === 100
    if (unchanged) virtualizer._willUpdate()
    expect([virtualizer.scrollOffset, writes()]).toEqual([
      unchanged ? 130 : target,
      [],
    ])
    Object.assign(scrollElement, { scrollHeight: virtualizer.getTotalSize() })
    virtualizer._willUpdate()
    expect(writes()).toEqual([target])
  },
)

test('anchorTo:end keeps an unpinned resize retry when a later row grows', () => {
  const {
    messages,
    virtualizer: v,
    scrollElement,
    scrollToFn,
    writes,
  } = createChatVirtualizer({ offset: 175 })
  v.resizeItem(2, 150)
  expect(v.scrollOffset).toBe(275)
  scrollToFn.mockClear()

  v.setOptions({
    ...v.options,
    getItemKey: (i) => messages[i]!.id,
    estimateSize: (i) => (i === 7 ? 150 : 50),
  })
  v._willUpdate()
  expect([v.scrollOffset, writes()]).toEqual([275, []])
  Object.assign(scrollElement, { scrollHeight: 600 })
  v._willUpdate()
  expect(writes()).toEqual([275])
})

test('#1258: clamped end-anchor write is re-issued after the read-back once the sizer grows', () => {
  const { virtualizer, scrollElement, scrollToFn, emitScroll } =
    clampedGrowthSetup()

  // Browser read-back of the clamped write: it landed on the old max.
  emitScroll(130)
  // Consumer commits the grown sizer, then the layout effect runs.
  ;(scrollElement as any).scrollHeight = 400
  virtualizer._willUpdate()

  expect(scrollToFn).toHaveBeenCalledTimes(2)
  expect(scrollToFn.mock.calls[1]![0]).toBe(200)
})

test('#1258: clamped end-anchor write is re-issued in a sync render before the read-back', () => {
  const { virtualizer, scrollElement, scrollToFn } = clampedGrowthSetup()

  // flushSync path: the layout effect runs before the scroll event arrives.
  ;(scrollElement as any).scrollHeight = 400
  virtualizer._willUpdate()

  expect(scrollToFn).toHaveBeenCalledTimes(2)
  expect(scrollToFn.mock.calls[1]![0]).toBe(200)
})

test('#1258: a render without sizer growth does not re-issue; a later one does', () => {
  const { virtualizer, scrollElement, scrollToFn, emitScroll } =
    clampedGrowthSetup()

  emitScroll(130)
  virtualizer._willUpdate()
  expect(scrollToFn).toHaveBeenCalledTimes(1)
  ;(scrollElement as any).scrollHeight = 400
  virtualizer._willUpdate()
  expect(scrollToFn).toHaveBeenCalledTimes(2)
})

test('#1258: a real gesture after the clamp cancels the pending re-issue', () => {
  const { virtualizer, scrollElement, scrollToFn, emitScroll } =
    clampedGrowthSetup()

  emitScroll(130)
  // The user scrolls up to read history.
  emitScroll(60, true)
  ;(scrollElement as any).scrollHeight = 400
  virtualizer._willUpdate()

  expect(scrollToFn).toHaveBeenCalledTimes(1)
})

test('#1258: an unclamped compensation write is not re-issued when the sizer later grows', () => {
  // 8 × 50 = 400px, viewport 200, user reading at 100. Item 0 (above the
  // fold) re-measures +10 → compensation writes 110, well within max 200.
  const messages = Array.from({ length: 8 }, (_, i) => ({ id: `m-${i}` }))
  const { virtualizer, scrollElement, scrollToFn, emitScroll } =
    createChatVirtualizer({ messages, offset: 100 })

  virtualizer.resizeItem(0, 60)
  expect(scrollToFn).toHaveBeenCalledTimes(1)
  emitScroll(110)
  ;(scrollElement as any).scrollHeight = 450
  virtualizer._willUpdate()

  expect(scrollToFn).toHaveBeenCalledTimes(1)
})

test('#1266: a consumer that grows the sizer synchronously in onChange gets the clamped write re-issued without a re-render', () => {
  // Direct DOM updates: the adapter sets the container height inside
  // onChange, and with an unchanged range nothing re-renders afterwards.
  const messages = Array.from({ length: 5 }, (_, i) => ({ id: `m-${i}` }))
  const { virtualizer, scrollElement, scrollToFn } = createChatVirtualizer({
    messages,
    offset: 130,
    paddingEnd: 80,
    threshold: 0,
  })
  virtualizer.options.onChange = (instance) => {
    ;(scrollElement as any).scrollHeight = instance.getTotalSize()
  }

  virtualizer.resizeItem(4, 120)

  expect(scrollToFn).toHaveBeenCalledTimes(2)
  expect(scrollToFn.mock.calls[0]![1].adjustments).toBe(70)
  expect(scrollToFn.mock.calls[1]![0]).toBe(200)
  expect(virtualizer['_clampedAdjustment']).toBeNull()
})

test('#1258: both retry sites firing in one sync pass write exactly once', () => {
  // flushSync consumer: onChange grows the sizer AND runs the layout effect
  // (_willUpdate) synchronously inside notify. The retry after notify must then
  // find nothing pending — no double write.
  const messages = Array.from({ length: 5 }, (_, i) => ({ id: `m-${i}` }))
  const { virtualizer, scrollElement, scrollToFn } = createChatVirtualizer({
    messages,
    offset: 130,
    paddingEnd: 80,
    threshold: 0,
  })
  virtualizer.options.onChange = (instance) => {
    ;(scrollElement as any).scrollHeight = instance.getTotalSize()
    instance._willUpdate()
  }

  virtualizer.resizeItem(4, 120)

  expect(scrollToFn).toHaveBeenCalledTimes(2)
  expect(scrollToFn.mock.calls[1]![0]).toBe(200)
  expect(virtualizer['_clampedAdjustment']).toBeNull()
})

test('#1258: a partially grown sizer re-issues and stays pending until the target fits', () => {
  const { virtualizer, scrollElement, scrollToFn, emitScroll } =
    clampedGrowthSetup()
  emitScroll(130)

  // Sizer grew only to 360 → max 160, still short of the 200 target.
  ;(scrollElement as any).scrollHeight = 360
  virtualizer._willUpdate()
  expect(scrollToFn).toHaveBeenCalledTimes(2)
  expect(scrollToFn.mock.calls[1]![0]).toBe(200)
  expect(virtualizer['_clampedAdjustment']).toEqual({
    target: 200,
    maxAtWrite: 160,
  })

  // The browser clamps that write to the new max; its read-back keeps it pending.
  emitScroll(160)
  expect(virtualizer['_clampedAdjustment']).not.toBeNull()
  ;(scrollElement as any).scrollHeight = 400
  virtualizer._willUpdate()
  expect(scrollToFn).toHaveBeenCalledTimes(3)
  expect(scrollToFn.mock.calls[2]![0]).toBe(200)
  expect(virtualizer['_clampedAdjustment']).toBeNull()
})

test('#1258: cleanup drops a pending clamped write', () => {
  const { virtualizer } = clampedGrowthSetup()
  expect(virtualizer['_clampedAdjustment']).not.toBeNull()

  virtualizer['cleanup']()

  expect(virtualizer['_clampedAdjustment']).toBeNull()
})
