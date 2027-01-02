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

function smoothScrollHeldInBounce(bounce = true) {
  const h = endAnchoredAt2000()
  h.v.scrollToIndex(0, { align: 'start', behavior: 'smooth' })
  h.scroll(true, 500)
  h.el._dispatch('wheel')
  prepend(h)
  expect(h.v['_holdOffset']).toBe(600)
  h.writes.length = 0
  if (bounce) {
    h.scroll(true, -20)
    expect(h.v['_reportedOverscroll']).toBe(true)
  }
  return h
}
const snap = (h: ReturnType<typeof endAnchoredAt2000>) => [
  h.writes,
  h.v['_holdOffset'],
]
function expectLandedAtTop(h: ReturnType<typeof endAnchoredAt2000>) {
  expect([...snap(h), h.el.scrollTop, h.rowTop(0)]).toEqual([[0], 0, 0, 0])
  h.frame()
  h.frame()
  expect(h.v.scrollState).toBeNull()
}
test.each(['timer', 'top frames'] as const)(
  'WebKit (#1410): wheel hold ending (%s) in top bounce re-aims after settle',
  (endHold) =>
    withUserAgent(SAFARI, () => {
      const h = smoothScrollHeldInBounce()
      endHold === 'timer' ? h.expireTail() : (h.frame(), h.frame())
      expect([h.v['_wheelHold'].active(), ...snap(h)]).toEqual([false, [], 600])
      h.scroll(true, 0)
      expectLandedAtTop(h)
    }),
)
test('WebKit (#1410): wheel hold ending at top (no bounce) re-aims smooth scroll', () =>
  withUserAgent(SAFARI, () => {
    const h = smoothScrollHeldInBounce(false)
    h.scroll(true, 0)
    expect(h.writes).toEqual([])
    h.frame()
    h.frame()
    expectLandedAtTop(h)
  }))
test('WebKit (#1410): wheel timer expiring mid-travel keeps row shift while smooth write is pending', () =>
  withUserAgent(SAFARI, () => {
    const h = smoothScrollHeldInBounce(false)
    const behaviors: Array<ScrollBehavior | undefined> = []
    h.v.setOptions({
      ...h.v.options,
      scrollToFn: (offset, { adjustments = 0, behavior }) => {
        const next = offset + adjustments
        h.writes.push(next)
        behaviors.push(behavior)
        if (behavior !== 'smooth') h.el.scrollTop = next
      },
    })
    const drawnTop = (index: number) =>
      h.v.getVirtualItems().find((item) => item.index === index)!.start -
      h.el.scrollTop
    expect(drawnTop(22)).toBe(0)

    h.expireTail()
    expect([
      h.v['_wheelHold'].active(),
      h.v['_holdOffset'],
      h.v.scrollState?.wheelReaim,
      h.writes,
      behaviors,
      h.el.scrollTop,
      drawnTop(22),
    ]).toEqual([false, 600, 'sent', [0], ['smooth'], 500, 0])

    h.writes.length = 0
    behaviors.length = 0
    h.scroll(true, 300)
    expect([
      h.v['_holdOffset'],
      h.v.scrollState?.wheelReaim,
      h.writes,
      drawnTop(22),
    ]).toEqual([600, 'sent', [], 200])

    h.scroll(true, 150)
    expect([behaviors, h.v.scrollState?.wheelReaim]).toEqual([
      ['instant'],
      undefined,
    ])
    h.scroll(true, 0)
    expectLandedAtTop(h)
  }))
test.each([false, true])(
  'WebKit (#1410): replacement command owns its offset after a re-aim notification (cancelled=%s)',
  (cancelReplacement) =>
    withUserAgent(SAFARI, () => {
      const h = smoothScrollHeldInBounce(false)
      h.scroll(true, 150)
      let replaced = false
      h.v.setOptions({
        ...h.v.options,
        onChange: () => {
          if (replaced) return
          replaced = true
          h.v.scrollToOffset(1500)
          h.scroll(true)
          if (cancelReplacement) h.v.cancelScroll()
        },
      })
      h.expireTail()
      expect(replaced).toBe(true)
      h.scroll(true)
      expect([h.el.scrollTop, h.v['_holdOffset']]).toEqual([1500, 0])
      expect(h.writes).not.toContain(2100)
    }),
)

test('WebKit (#1410): synchronous rendering stays at the held position on cancellation', () =>
  withUserAgent(SAFARI, () => {
    const h = smoothScrollHeldInBounce(false)
    h.scroll(true, 150)
    const snapshot = () => ({
      rows: h.v.getVirtualItems().map(({ index, start }) => [index, start]),
      total: h.v.getTotalSize(),
    })
    const before = snapshot()
    let rendered = before
    let cancelled = false
    h.v.setOptions({
      ...h.v.options,
      onChange: () => {
        rendered = snapshot()
        if (cancelled) return
        cancelled = true
        h.v.cancelScroll()
      },
    })
    h.expireTail()
    expect(cancelled).toBe(true)
    expect(h.v.scrollState).toBeNull()
    expect(h.writes).toEqual([])
    expect(rendered).toEqual(before)
  }))

test('WebKit (#1410): target above hold releases hold when element reaches shifted target', () =>
  withUserAgent(SAFARI, () => {
    const h = endAnchoredAt2000()
    const behaviors: Array<ScrollBehavior | undefined> = []
    h.v.scrollToIndex(20, { align: 'start', behavior: 'smooth' })
    h.scroll(true, 400)
    h.el._dispatch('wheel')
    prepend(h)
    expect(h.v['_holdOffset']).toBe(600)
    h.writes.length = 0
    h.v.setOptions({
      ...h.v.options,
      scrollToFn: (offset, { adjustments = 0, behavior }) => {
        const next = offset + adjustments
        h.writes.push(next)
        behaviors.push(behavior)
        if (behavior !== 'smooth') h.el.scrollTop = next
      },
    })

    h.expireTail()
    expect([
      h.writes,
      behaviors,
      h.v['_holdOffset'],
      h.v.scrollState?.wheelReaim,
      h.el.scrollTop,
      h.rowTop(20),
    ]).toEqual([[1000], ['instant'], 0, undefined, 1000, 0])
  }))
test('WebKit (#1410): negative hold releases hold when element reaches shifted target', () =>
  withUserAgent(SAFARI, () => {
    const h = endAnchoredAt2000()
    const behaviors: Array<ScrollBehavior | undefined> = []
    h.v.scrollToIndex(0, { align: 'start', behavior: 'smooth' })
    h.scroll(true, 1000)
    h.el._dispatch('wheel')
    h.v.setOptions({ ...h.v.options, count: 88, getItemKey: (i) => i + 12 })
    h.v._willUpdate()
    expect(h.v['_holdOffset']).toBe(-600)
    h.writes.length = 0
    h.v.setOptions({
      ...h.v.options,
      scrollToFn: (offset, { adjustments = 0, behavior }) => {
        const next = offset + adjustments
        h.writes.push(next)
        behaviors.push(behavior)
        if (behavior !== 'smooth') h.el.scrollTop = next
      },
    })
    const drawnTop = (index: number) =>
      h.v.getVirtualItems().find((item) => item.index === index)!.start -
      h.el.scrollTop
    expect(drawnTop(8)).toBe(0)

    h.expireTail()
    expect([
      h.writes,
      behaviors,
      h.v['_holdOffset'],
      h.v.scrollState?.wheelReaim,
      h.el.scrollTop,
      drawnTop(8),
    ]).toEqual([[600], ['smooth'], -600, 'sent', 1000, 0])

    h.writes.length = 0
    behaviors.length = 0
    h.scroll(true, 600)
    expect([
      h.writes,
      behaviors,
      h.v['_holdOffset'],
      h.v.scrollState?.wheelReaim,
      h.el.scrollTop,
      h.rowTop(0),
    ]).toEqual([[0], ['instant'], 0, undefined, 0, 0])
  }))
test('WebKit (#1410): deferred wheel end sends one smooth re-aim once writable again', () =>
  withUserAgent(SAFARI, () => {
    const h = smoothScrollHeldInBounce(false)
    const behaviors: Array<ScrollBehavior | undefined> = []
    h.v.setOptions({
      ...h.v.options,
      scrollToFn: (offset, { adjustments = 0, behavior }) => {
        const next = offset + adjustments
        h.writes.push(next)
        behaviors.push(behavior)
        if (behavior !== 'smooth') h.el.scrollTop = next
      },
    })
    h.scroll(true, 4900)
    expect(h.v['_reportedOverscroll']).toBe(true)

    h.expireTail()
    expect([h.writes, h.v['_holdOffset'], h.v.scrollState?.wheelReaim]).toEqual(
      [[], 600, 'owed'],
    )

    h.scroll(true, 500)
    expect([
      h.writes,
      behaviors,
      h.v['_holdOffset'],
      h.v.scrollState?.wheelReaim,
      h.el.scrollTop,
    ]).toEqual([[0], ['smooth'], 600, 'sent', 500])

    h.writes.length = 0
    behaviors.length = 0
    h.scroll(true, 300)
    expect([h.writes, h.v['_holdOffset'], h.v.scrollState?.wheelReaim]).toEqual(
      [[], 600, 'sent'],
    )

    h.scroll(true, 150)
    expect([behaviors, h.v.scrollState?.wheelReaim]).toEqual([
      ['instant'],
      undefined,
    ])
    h.scroll(true, 0)
    expectLandedAtTop(h)
  }))
test('WebKit (#1410): wheel hold ending during smooth offset scroll leaves it alone', () =>
  withUserAgent(SAFARI, () => {
    const h = endAnchoredAt2000()
    h.v.scrollToOffset(0, { behavior: 'smooth' })
    h.writes.length = 0
    h.el._dispatch('wheel')
    prepend(h)
    h.expireTail()
    expect([h.writes, h.v.scrollState?.wheelReaim]).toEqual([[], undefined])
  }))
test('WebKit (#1410): new wheel event in bounce clears owed re-aim until next end', () =>
  withUserAgent(SAFARI, () => {
    const h = smoothScrollHeldInBounce()
    h.expireTail()
    h.el._dispatch('wheel')
    h.scroll(true, 0)
    expect([h.writes, h.v['_holdOffset']]).toEqual([[], 600])
    h.expireTail()
    expectLandedAtTop(h)
  }))
test('WebKit (#1410): cancel, disable, or clearing hold drops owed re-aim', () =>
  withUserAgent(SAFARI, () => {
    for (const drop of ['cancel', 'disable', 'clear'] as const) {
      const h = smoothScrollHeldInBounce()
      h.expireTail()
      expect(h.v.scrollState?.wheelReaim).toBe('owed')
      if (drop === 'cancel') h.v.cancelScroll()
      else if (drop === 'disable') {
        h.v.setOptions({ ...h.v.options, enabled: false })
        h.v._willUpdate()
      } else {
        h.v['_holdOffset'] = 0
        h.scroll(true, 0)
        expect(h.writes).toEqual([])
      }
      expect(h.v.scrollState?.wheelReaim).toBeUndefined()
    }
  }))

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
