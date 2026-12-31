import { expect, test } from 'vitest'
import { _resetIOSDetectionForTests } from '../src/index'
import { makeDeferralHarness } from './helpers'

// Which of the scroll writes that wait run on what, and in which order, where
// the scroll trace does not notice a change.

type Harness = ReturnType<typeof makeDeferralHarness>

// The wheel holds corrections in WebKit only.
function inSafari(fn: () => void) {
  Object.defineProperty(navigator, 'userAgent', {
    value:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15',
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

// ─── A held correction and a clamped one, waiting together ───────────────────
//
// The hold is written first: that takes the rows and the total back to layout
// coordinates and records the clamp anew, so the retry after it sees the
// element's real range. The other way around, the retry writes a position that
// is the hold short, just before the right one.

// Row 1 grows by 40 above the viewport of a list at its end (100 rows of
// 50px, viewport 200px), while 20px are held although a write is possible: a
// smooth command kept them, and was cancelled with no scroll event since. The
// 40px are clamped at the element's max. `commit` is what the adapter does in
// `onChange`. `log` has each write, and whether each render was synchronous.
function growUnderHold(
  commit: (h: Harness) => void,
  grow = (h: Harness) => h.v.resizeItem(1, 90),
) {
  const h = makeDeferralHarness({ start: 4700 })
  const log: Array<number | boolean> = []
  h.v.setOptions({
    ...h.v.options,
    onChange: (_v, sync) => {
      log.push(sync)
      commit(h)
    },
    scrollToFn: (offset, { adjustments = 0 }) => {
      const to = offset + adjustments
      log.push(to)
      h.el.scrollTop = Math.min(to, h.el.scrollHeight - h.el.clientHeight)
    },
  })
  h.touch('touchstart')
  h.touch('touchend')
  return h.run(() => {
    h.v.resizeItem(0, 70)
    h.v.scrollToEnd({ behavior: 'smooth' })
    h.scroll(true)
    h.v.cancelScroll()
    expect(h.v['_holdOffset']).toBe(20)
    log.length = 0
    grow(h)
    expect(h.el.scrollTop).toBe(4860)
    return log
  })
}

const sizeContainer = ({ v, el }: Harness) => {
  el.scrollHeight = v.getTotalSize()
}

// 4840 is the clamped write, the hold short of 4860.
test('resizeItem: the hold is written before the clamp is retried', () => {
  expect(growUnderHold(sizeContainer)).toEqual([4840, true, true, 4860])
})

test('ResizeObserver: the hold is written before the clamp is retried', () => {
  const log = growUnderHold(sizeContainer, ({ v, el }) => {
    let deliver: (entries: Array<{ target: unknown }>) => void
    el.ownerDocument.defaultView.ResizeObserver = class {
      constructor(cb: typeof deliver) {
        deliver = cb
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    const row = {
      isConnected: true,
      getAttribute: () => '1',
      offsetHeight: 50,
    } as any
    v.measureElement(row)
    row.offsetHeight = 90
    deliver!([{ target: row }])
  })
  expect(log).toEqual([4840, true, true, 4860])
})

test('commit: the hold is written before the clamp is retried', () => {
  // The adapter renders inside `onChange` (flushSync), so the commit comes
  // before the resize gets to its own waiting writes.
  const log = growUnderHold((h) => {
    sizeContainer(h)
    h.v._willUpdate()
  })
  expect(log).toEqual([4840, true, false, 4860, 4860])
})

// ─── A command behind a fling ────────────────────────────────────────────────

// A fling passing 1500 with 20px held and `scrollToIndex(90)` waiting for it.
// `log` has each write, and before it whether its render was synchronous.
function commandBehindFling() {
  const h = makeDeferralHarness({ start: 2000, ios27: true })
  const log: Array<number | boolean> = []
  h.v.setOptions({
    ...h.v.options,
    onChange: (_v, sync) => log.push(sync),
    scrollToFn: (offset, { adjustments = 0 }) => {
      log.push(offset + adjustments)
      h.el.scrollTop = offset + adjustments
    },
  })
  h.touch('touchstart')
  h.run(() => h.scroll(true, 2010))
  h.touch('touchend')
  const command = () => {
    h.scroll(true, 1500)
    h.v.resizeItem(0, 70)
    h.v.scrollToIndex(90, { align: 'start' })
    log.length = 0
  }
  return { ...h, log, command }
}

test('the fling ends on its own: the hold, rendered synchronously, then the command', () => {
  const h = commandBehindFling()
  h.run(h.command)
  h.expireTail()
  expect(h.log).toEqual([true, 1520, 4520])
})

test('the fling is stopped for the command: the hold, rendered synchronously, then the command', () => {
  const h = commandBehindFling()
  let overflow = ''
  let priority = ''
  h.el.style = {
    getPropertyValue: () => overflow,
    getPropertyPriority: () => priority,
    setProperty: (_name: string, value: string, important = '') => {
      overflow = value
      priority = important
    },
  }
  h.run(() => {
    h.command()
    h.frame()
    expect(h.log).toEqual([])
    h.frame()
  })
  expect(h.log).toEqual([true, 1520, 4520])
})

test('the wheel hold ending does not write a command that waits for a fling', () => {
  inSafari(() => {
    const h = makeDeferralHarness({ ios: false, start: 2000 })
    h.touch('touchstart')
    h.scroll(true, 2010)
    h.touch('touchend')
    h.scroll(true, 1500)
    h.v.scrollToIndex(90, { align: 'start' })
    h.writes.length = 0

    let wheelRests = () => {}
    const win = h.el.ownerDocument.defaultView
    const { setTimeout } = win
    win.setTimeout = (fn: () => void) => {
      wheelRests = fn
      return -1
    }
    h.el._dispatch('wheel')
    win.setTimeout = setTimeout
    expect(h.v['_wheelHold'].active()).toBe(true)
    wheelRests()
    expect(h.v['_wheelHold'].active()).toBe(false)
    expect(h.writes).toEqual([])

    h.expireTail()
    expect(h.writes).toEqual([4500])
  })
})

test('a clamped correction is not written before a command that waited', () => {
  // Not iOS: a correction is written during the fling, and can be clamped.
  const h = makeDeferralHarness({ ios: false, start: 4700 })
  h.touch('touchstart')
  h.scroll(true, 4790)
  h.touch('touchend')
  h.scroll(true, 4800)
  h.writes.length = 0
  h.v.scrollToIndex(10, { align: 'start' })
  h.v.resizeItem(0, 90)
  // Drawn, with no commit yet.
  h.el.scrollHeight = h.v.getTotalSize()
  expect(h.writes).toEqual([4840])
  h.writes.length = 0
  h.expireTail()
  expect(h.writes).toEqual([540])
})

test('a command starting does not write one that `onChange` queued behind the fling', () => {
  inSafari(() => {
    const h = makeDeferralHarness({ ios: false, start: 2000 })
    h.touch('touchstart')
    h.scroll(true, 2010)
    h.touch('touchend')
    h.scroll(true, 1500)
    h.el._dispatch('wheel')
    h.v.resizeItem(0, 70)
    expect(h.v['_holdOffset']).toBe(20)

    h.writes.length = 0
    let queued = false
    h.v.setOptions({
      ...h.v.options,
      onChange: () => {
        if (queued) return
        queued = true
        h.v.scrollToIndex(50, { align: 'start' })
      },
    })
    h.v.scrollToIndex(90, { align: 'start' })
    expect(queued).toBe(true)
    expect(h.writes).toEqual([1520])

    h.expireTail()
    expect(h.writes).toEqual([1520, 4520])
  })
})
