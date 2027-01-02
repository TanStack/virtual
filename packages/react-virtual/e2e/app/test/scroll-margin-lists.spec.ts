import { expect, test } from '@playwright/test'

// Checks the helper in the `scrollMargin` docs. Two lists share a scroller
// with a 40px header between them (3000-3040). The reader is in the second
// list when the header grows to 80px. Above the visible area the helper keeps
// the rows in place, and with `overflow-anchor: auto` the browser doesn't do
// it a second time. A header in view moves the rows, as Chromium does without
// a virtualizer.
for (const anchor of ['auto', 'none'] as const) {
  for (const [change, start, height, expected] of [
    ['grows above the visible area', 4090, 80, 0],
    ['grows in view', 3020, 80, 40],
    // The browser scrolls back by itself there, by less than the change.
    ['shrinks 10px before the end', 22630, 10, 0],
  ] as const) {
    test(`header ${change}, overflow-anchor: ${anchor}`, async ({ page }) => {
      const args = { offset: start, size: `${height}px` }
      await page.goto(`/scroll-margin-lists/?anchor=${anchor}`)
      await page.waitForFunction(() => (window as any).__ready)
      await page.waitForSelector('[data-row="b-0"]', { state: 'attached' })

      const moved = await page.evaluate(async ({ offset, size }) => {
        const frames = async (n: number) => {
          for (let i = 0; i < n; i++) {
            await new Promise((r) => requestAnimationFrame(r))
          }
        }
        const container = document.querySelector('#scroll-container')!
        container.scrollTop = offset
        await frames(4)
        const containerTop = container.getBoundingClientRect().top
        const row = Array.from(container.querySelectorAll('[data-row^="b-"]'))
          .map((el) => ({
            id: el.getAttribute('data-row')!,
            top: el.getBoundingClientRect().top - containerTop,
          }))
          .filter((r) => r.top >= 0)
          .sort((a, b) => a.top - b.top)[0]!

        document.querySelector<HTMLElement>('#header')!.style.height = size
        await frames(6)
        return (
          container
            .querySelector(`[data-row="${row.id}"]`)!
            .getBoundingClientRect().top -
          containerTop -
          row.top
        )
      }, args)

      expect(Math.round(moved)).toBe(expected)
    })
  }
}
