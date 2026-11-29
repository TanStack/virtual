import { expect, test } from '@playwright/test'

// An iPhone UA plus touch emulation puts Chromium on the iOS code path (see
// ios-programmatic-landing.spec.ts). Only the hold bookkeeping is real here,
// not WebKit's touch physics.
test.use({
  hasTouch: true,
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
})

// #1405: a row above the viewport grows during a tap (held), and the app
// jumps to the top from the tap's touchend. The target is less than the
// hold, so written the hold short it would clamp at 0 and the list would end
// the hold below the top.
for (const behavior of ['auto', 'smooth'] as const) {
  test(`scrollToIndex(0) (${behavior}) after a tap reaches the top under a held correction`, async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'touch emulation runs in Chromium')
    // 50px rows, 400px viewport, at 1000: rows 15-19 are mounted above it.
    await page.goto('/ios-deferral/?initialOffset=1000')
    await expect
      .poll(() => page.evaluate(() => (window as any).__t.el?.scrollTop))
      .toBe(1000)

    // The row grows under a finger, which holds the correction for as long
    // as it is down, so no timing matters until the lift. The tap's tail
    // then lasts 150ms: the jump comes in the same task as the touchend.
    const result = await page.evaluate(async (b) => {
      const t = (window as any).__t
      const touch = (type: string) =>
        t.el.dispatchEvent(new TouchEvent(type, { bubbles: true }))
      touch('touchstart')
      t.setH(17, 90, true)
      for (let i = 0; i < 120 && t.v._holdOffset === 0; i++) {
        await t.frames(1)
      }
      const hold = t.v._holdOffset
      touch('touchend')
      t.v.scrollToIndex(0, { align: 'start', behavior: b })
      for (let i = 0; i < 60 && t.el.scrollTop !== 0; i++) await t.frames(1)
      await t.wait(300)
      return {
        hold,
        top: t.el.scrollTop,
        row0: t.rowTop(0),
        holdAfter: t.v._holdOffset,
      }
    }, behavior)

    // The correction was held when the jump was made.
    expect(result.hold).toBe(40)
    expect(result).toEqual({ hold: 40, top: 0, row0: 0, holdAfter: 0 })
  })
}
