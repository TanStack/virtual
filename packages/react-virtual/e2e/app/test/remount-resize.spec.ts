import { expect, test } from '@playwright/test'

const COLLAPSED = 60
const EXPANDED = 200

declare global {
  interface Window {
    expandRows: (indexes: Array<number>) => void
  }
}

const topOfIndex = (index: number) => {
  const container = document.querySelector('#scroll-container')
  if (!container) throw new Error('Container not found')
  const el = container.querySelector(`[data-index="${index}"]`)
  if (!el) return null
  return el.getBoundingClientRect().top - container.getBoundingClientRect().top
}

// A row that changed size while it was out of the range keeps its old size in
// the cache. When it comes back above the viewport, its first ResizeObserver
// report must be corrected like a first measurement, also while scrolling
// backward, or the rows below it jump by the size change.
test('a row that grew while out of the range does not move the rows below when it comes back', async ({
  page,
}) => {
  await page.goto('/remount-resize/')
  // Render and measure row 10 at its collapsed height.
  await page.evaluate(() => {
    document.querySelector('#scroll-container')!.scrollTop = 300
  })
  await expect
    .poll(() => page.evaluate(topOfIndex, 10))
    .toBe(10 * COLLAPSED - 300)

  // Scroll far away so row 10 leaves the range, then expand it.
  await page.evaluate(() => {
    document.querySelector('#scroll-container')!.scrollTop = 5000
  })
  await expect.poll(() => page.evaluate(topOfIndex, 10)).toBeNull()
  await page.evaluate(() => window.expandRows([10]))
  await expect(page.locator('#scroll-container')).toHaveAttribute(
    'data-expanded',
    '1',
  )

  // Scroll back up so that row 10 (600..660 in the old layout) is the
  // overscan row just above the viewport, and row 12 is drawn at 20px.
  const target = 11 * COLLAPSED + 40
  await page.evaluate((offset) => {
    document.querySelector('#scroll-container')!.scrollTop = offset
  }, target)

  // Row 10 is rendered and reported at its expanded height.
  await expect
    .poll(() =>
      page.evaluate(() => {
        const el = document.querySelector('[data-index="10"]')
        return el ? el.getBoundingClientRect().height : null
      }),
    )
    .toBe(EXPANDED)

  // Row 12 stays where the scroll put it: the growth above it is corrected.
  await expect
    .poll(() => page.evaluate(topOfIndex, 12))
    .toBe(12 * COLLAPSED - target)
})
