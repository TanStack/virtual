import { expect, test } from '@playwright/test'

// #1479: two virtualizers in one scroller, rows 80px but estimated at 40px,
// both with `scrollAdjustmentMode: 'relative'` and `overflow-anchor: none`
// on the scroller, as the `scrollMargin` docs ask for a shared one. After a
// jump to row B 15, rows above it are measured for the first time and both
// lists correct the scroll position in the same frame. The corrections must
// add up, so B 15 ends at the top.
for (const [scroller, path] of [
  ['element', '/shared-scroll-element/?anchor=none'],
  ['window', '/shared-window-scroll/'],
] as const) {
  test(`corrections from two lists add up, ${scroller} scroller`, async ({
    page,
  }) => {
    await page.goto(path)
    await page.waitForFunction(() => (window as any).__ready)
    await page.evaluate(() => (window as any).__showB())
    await page.waitForSelector('[data-row="b-0"]', { state: 'attached' })

    const top = await page.evaluate(async (useWindow) => {
      const frames = async (n: number) => {
        for (let i = 0; i < n; i++) {
          await new Promise((r) => requestAnimationFrame(r))
        }
      }
      const container = document.querySelector<HTMLElement>('#scroll-container')
      const [offset] = (window as any).__lists.b.getOffsetForIndex(15, 'start')
      if (useWindow) window.scrollTo(0, offset)
      else container!.scrollTop = offset
      await frames(10)
      const row = document.querySelector('[data-row="b-15"]')
      if (!row) return null
      const viewportTop = useWindow ? 0 : container!.getBoundingClientRect().top
      return row.getBoundingClientRect().top - viewportTop
    }, path.startsWith('/shared-window'))

    expect(top).not.toBeNull()
    expect(Math.round(top!)).toBe(0)
  })
}
