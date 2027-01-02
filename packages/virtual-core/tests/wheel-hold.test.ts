import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { _resetIOSDetectionForTests } from '../src/index'
import { WheelHold } from '../src/wheel-hold'
import { makeDeferralHarness, makeMockScrollElement } from './helpers'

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

test('WebKit: a correction with no wheel input is written at once', () => {
  withUserAgent(SAFARI, () => {
    const h = endAnchoredAt2000()
    h.v.resizeItem(0, 70)
    expect(h.writes).toEqual([2020])
  })
})

test.each(['unmounts', 'disables the list', 'removes the element'])(
  'WebKit: a hold is not written when the app %s in its `onChange`',
  (how) => {
    withUserAgent(SAFARI, () => {
      const h = endAnchoredAt2000()
      h.el._dispatch('wheel')
      h.scroll(true, 1900)
      h.v.resizeItem(0, 70)
      let ended = false
      h.v.setOptions({
        ...h.v.options,
        onChange: () => {
          if (ended) return
          ended = true
          if (how === 'unmounts') return h.v._didMount()()
          h.v.setOptions({
            ...h.v.options,
            enabled: how !== 'disables the list',
            getScrollElement: () =>
              how === 'removes the element' ? null : (h.el as any),
          })
          h.v._willUpdate()
        },
      })

      h.expireTail()
      expect(ended).toBe(true)
      expect(h.writes).toEqual([])
    })
  },
)

test('WebKit: a hold does not cancel a smooth scroll on the element that replaced its own', () => {
  withUserAgent(SAFARI, () => {
    const h = endAnchoredAt2000()
    h.el._dispatch('wheel')
    h.scroll(true, 1900)
    h.v.resizeItem(0, 70)
    const next = makeMockScrollElement({ ...h.el, scrollTop: 0 })
    const behaviors: Array<string | undefined> = []
    h.v.setOptions({
      ...h.v.options,
      onChange: () => {
        if (h.v.scrollElement === next) return
        h.v.setOptions({
          ...h.v.options,
          getScrollElement: () => next,
          scrollToFn: (_, { behavior }) => behaviors.push(behavior),
        })
        h.v._willUpdate()
        h.v.scrollToIndex(50, { behavior: 'smooth' })
      },
    })

    h.expireTail()
    expect(h.v.scrollElement).toBe(next)
    expect(behaviors.at(-1)).toBe('smooth')
  })
})

test('WebKit: a new scroll element drops the wheel state', () => {
  withUserAgent(SAFARI, () => {
    const h = endAnchoredAt2000()
    h.el._dispatch('wheel')
    h.scroll(true, 0)
    prepend(h)
    h.el._dispatch('wheel')
    expect(h.v['_wheelHold'].active()).toBe(true)
    expect(h.v['_wheelHold']['_topFrameId']).not.toBeNull()
    h.v.setOptions({ ...h.v.options, enabled: false })
    h.v._willUpdate()
    expect(h.v['_wheelHold'].active()).toBe(false)
    expect(h.v['_wheelHold']['_topFrameId']).toBeNull()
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

describe('WheelHold', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  const make = ({ atTop = false } = {}) => {
    const target = new EventTarget()
    const host = {
      getWindow: () => window,
      atTop: vi.fn(() => atTop),
      onEnded: vi.fn(),
    }
    const hold = new WheelHold(host)
    const unlisten = hold.listen(target)
    const wheel = () => target.dispatchEvent(new Event('wheel'))
    return { hold, host, unlisten, wheel }
  }

  test('ends 150ms after the last wheel event', () => {
    const { hold, host, wheel } = make()
    expect(hold.active()).toBe(false)
    wheel()
    vi.advanceTimersByTime(100)
    wheel()
    vi.advanceTimersByTime(149)
    // A scroll event does not extend it.
    hold.checkTop()
    expect(hold.active()).toBe(true)
    expect(host.onEnded).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(hold.active()).toBe(false)
    expect(host.onEnded).toHaveBeenCalledTimes(1)
  })

  test('at the top it ends after two frames, and the timer reports nothing more', () => {
    const { hold, host, wheel } = make({ atTop: true })
    wheel()
    vi.advanceTimersToNextFrame()
    expect(hold.active()).toBe(true)
    vi.advanceTimersToNextFrame()
    expect(hold.active()).toBe(false)
    vi.advanceTimersByTime(1000)
    expect(host.onEnded).toHaveBeenCalledTimes(1)
  })

  test('the timer ends it within the two frames: the frame reports nothing more', () => {
    const { hold, host, wheel } = make({ atTop: true })
    host.atTop.mockReturnValueOnce(false)
    wheel()
    vi.advanceTimersByTime(149)
    hold.checkTop()
    vi.advanceTimersByTime(1)
    expect(host.onEnded).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1000)
    expect(host.onEnded).toHaveBeenCalledTimes(1)
  })

  test('end() and the returned unlisten drop it without a report', () => {
    const { hold, host, unlisten, wheel } = make({ atTop: true })
    wheel()
    hold.end()
    expect(hold.active()).toBe(false)
    vi.advanceTimersByTime(1000)
    wheel()
    unlisten()
    expect(hold.active()).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
    wheel()
    expect(hold.active()).toBe(false)
    expect(host.onEnded).not.toHaveBeenCalled()
  })
})
