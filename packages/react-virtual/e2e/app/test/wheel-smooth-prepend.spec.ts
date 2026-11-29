import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

// The wheel hold is WebKit only (#1400), so this runs in WebKit.
test.use({ browserName: 'webkit' })

const scrollTop = (page: Page) =>
  page.evaluate(() => document.querySelector('#scroll-container')!.scrollTop)

// Where row 0 is drawn, relative to the top of the viewport.
const rowZeroTop = (page: Page) =>
  page.evaluate(() => {
    const container = document.querySelector('#scroll-container')!
    const row = container.querySelector('[data-index="0"]')
    if (!row) return null
    return (
      row.getBoundingClientRect().top -
      container.getBoundingClientRect().top -
      container.clientTop
    )
  })

// #1406: a smooth scrollToIndex(0) travels, a wheel event comes in, and rows
// are prepended within the wheel's 150ms, so the anchor is held. A real wheel
// does not stop the smooth animation in WebKit, so the element reaches 0
// while the layout is the held 250px away. The command must still land on
// the new row 0, with the hold written.
test('a prepend held under the wheel does not strand a smooth scrollToIndex', async ({
  page,
}) => {
  await page.goto('/smooth-prepend/')
  await expect
    .poll(() =>
      page.evaluate(() => {
        const c = document.querySelector('#scroll-container')!
        return Math.abs(c.scrollHeight - c.scrollTop - c.clientHeight)
      }),
    )
    .toBeLessThan(1.01)

  // All of it inside one real wheel event, so no round trip has to fit into
  // WebKit's ~250ms animation: a capture listener on the window starts the
  // smooth command before the virtualizer's own wheel listener opens the
  // wheel window, and a listener after it prepends, which is then held. The
  // wheel's own scroll lands while the command travels.
  await page.evaluate(() => {
    const container = document.querySelector('#scroll-container')!
    window.addEventListener(
      'wheel',
      () => document.querySelector<HTMLButtonElement>('#smooth-to-0')!.click(),
      { capture: true, once: true },
    )
    container.addEventListener(
      'wheel',
      () => {
        ;(window as any).prependedAt = container.scrollTop
        document.querySelector<HTMLButtonElement>('#prepend')!.click()
      },
      { once: true },
    )
  })
  const box = (await page.locator('#scroll-container').boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.wheel(0, -40)

  // The prepend came while the command was still travelling, not after it.
  const prependedAt = await page.evaluate(() => (window as any).prependedAt)
  expect(prependedAt).toBeGreaterThan(500)

  await expect.poll(() => rowZeroTop(page), { timeout: 3000 }).toBe(0)
  expect(await scrollTop(page)).toBeLessThan(1.01)
  await expect(page.locator('[data-index="0"]')).toHaveAttribute(
    'data-message-id',
    'm--5',
  )
})
