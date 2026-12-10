import { expect, test } from '@playwright/test'

// iPhone UA + touch emulation: the iOS code path (held corrections), not
// WebKit's touch physics.
test.use({
  hasTouch: true,
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
})

for (const lift of ['before', 'after'] as const) {
  test(`remounted row that grew off screen, scrolled back under a finger (lifted ${lift} its first report)`, async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'touch emulation runs in Chromium')
    // 50px rows, 400px viewport, overscan 1. Rows 0..8 mount and measure.
    await page.goto('/ios-deferral/?overscan=1')
    await expect
      .poll(() => page.evaluate(() => (window as any).__t.rowTop(5)))
      .toBe(250)

    const r = await page.evaluate(async (lift) => {
      const t = (window as any).__t
      const touch = (type: string) =>
        t.el.dispatchEvent(new TouchEvent(type, { bubbles: true }))
      t.el.scrollTop = 3000
      await t.frames(5)
      const gone = t.rowTop(5) === null
      // Row 5 now renders at 250px, its cache still says 50.
      t.setH(5, 250)
      await t.frames(3)

      // A finger drags the list back up until row 5 is the overscan row
      // above the viewport: at 320 row 6 (300..350) is the first visible.
      touch('touchstart')
      for (let top = 3000; top > 320; ) {
        top = Math.max(320, top - 100)
        t.el.scrollTop = top
        await t.frames(1)
      }
      const expected = 7 * 50 - 320
      // Row 5 is mounted now; its first ResizeObserver report comes in the
      // next frame. Lift before it, or once it was measured.
      if (lift === 'before') touch('touchend')
      const cachedAtLift = () => t.v.itemSizeCache.get(5)
      let liftedWith = lift === 'before' ? cachedAtLift() : null
      for (let i = 0; i < 30 && t.v.itemSizeCache.get(5) !== 250; i++) {
        await t.frames(1)
      }
      const row5 = t.el
        .querySelector('[data-index="5"]')
        ?.getBoundingClientRect().height
      const atReport = { row7: t.rowTop(7), hold: t.v._holdOffset }
      if (lift === 'after') {
        liftedWith = cachedAtLift()
        touch('touchend')
      }
      await t.wait(400)
      await t.frames(5)
      return {
        gone,
        row5,
        expected,
        liftedWith,
        atReport,
        afterLift: { row7: t.rowTop(7), hold: t.v._holdOffset },
      }
    }, lift)

    expect(r.gone).toBe(true)
    expect(r.row5).toBe(250)
    expect(r.afterLift).toEqual({ row7: r.expected, hold: 0 })
    // The lift came before or after row 5 was measured, as the case says.
    expect(r.liftedWith).toBe(lift === 'before' ? 50 : 250)
    // Under the finger, or in the touch's tail, the correction is held, not
    // written: the rows are drawn shifted by it, so row 7 does not move.
    expect(r.atReport).toEqual({ row7: r.expected, hold: 200 })
  })
}
