import { expect, test } from '@playwright/test'

// A row above the viewport grows by 50px. In Chromium the browser's scroll
// anchoring moves the scroll position for it before the virtualizer corrects:
// the correction must not come on top, or the visible rows jump (#1479).
test('a row growing above the viewport keeps the visible rows in place', async ({
  page,
}) => {
  await page.goto('/in-flow-anchoring/')
  await page.waitForSelector('[data-index="0"]')

  const shift = await page.evaluate(async () => {
    const frames = async (n: number) => {
      for (let i = 0; i < n; i++) {
        await new Promise((r) => requestAnimationFrame(r))
      }
    }
    const container = document.querySelector<HTMLElement>('#scroll-container')!
    container.scrollTop = 300
    await frames(5)
    const rowTop = (index: number) =>
      container
        .querySelector(`[data-index="${index}"]`)!
        .getBoundingClientRect().top - container.getBoundingClientRect().top
    // Row 6 is at the top, row 3 is rendered above it.
    const before = rowTop(6)
    ;(window as any).__grow(3)
    await frames(10)
    return rowTop(6) - before
  })

  expect(Math.round(shift)).toBe(0)
})
