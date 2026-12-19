import { expect, test } from '@playwright/test'

// Checks what the `anchorTo` docs say. With `anchorTo: 'end'` the virtualizer
// keeps the reader's row in place on a `paddingStart` change. It does not
// anchor a `scrollMargin` change: the browser's scroll anchoring keeps the
// rows in place in Chromium and Firefox, except at a scroll offset of 0. In
// WebKit (no support) and with `overflow-anchor: none`, the rows move by the
// change. The new margin can reach the virtualizer before or after the
// browser's scroll event for its anchoring.

const move = async (
  page: import('@playwright/test').Page,
  {
    anchor,
    start,
    order,
    growHeader,
    update,
  }: {
    anchor: 'auto' | 'none'
    start: number
    order: 'before' | 'after'
    growHeader: boolean
    update: { margin?: number; padding?: number }
  },
) => {
  await page.goto(`/scroll-margin-anchor/?anchor=${anchor}`)
  await page.waitForFunction(() => (window as any).__ready)
  await page.evaluate(async (offset) => {
    document.querySelector('#scroll-container')!.scrollTop = offset
    for (let i = 0; i < 3; i++) {
      await new Promise((r) => requestAnimationFrame(r))
    }
  }, start)

  const moved = await page.evaluate(
    async ({ order, growHeader, update }) => {
      const frames = async (n: number) => {
        for (let i = 0; i < n; i++) {
          await new Promise((r) => requestAnimationFrame(r))
        }
      }
      const container = document.querySelector('#scroll-container')!
      const containerTop = container.getBoundingClientRect().top
      const row = Array.from(container.querySelectorAll('[data-index]'))
        .map((el) => ({
          index: el.getAttribute('data-index')!,
          top: el.getBoundingClientRect().top - containerTop,
        }))
        .filter((r) => r.top >= 0)
        .sort((a, b) => a.top - b.top)[0]!
      const top = () =>
        container
          .querySelector(`[data-index="${row.index}"]`)!
          .getBoundingClientRect().top - containerTop

      if (growHeader) {
        const header = document.querySelector<HTMLElement>('#header')!
        header.style.height = '80px'
        // Measuring the header runs layout, and with it the browser's
        // scroll anchoring; its scroll event comes later.
        void header.offsetHeight
      }
      if (order === 'after') {
        await Promise.race([
          new Promise((r) =>
            container.addEventListener('scroll', r, { once: true }),
          ),
          frames(3),
        ])
      }
      ;(window as any).__update(update)
      await frames(4)
      return top() - row.top
    },
    { order, growHeader, update },
  )
  return Math.round(moved)
}

for (const anchor of ['auto', 'none'] as const) {
  for (const order of ['before', 'after'] as const) {
    test(`paddingStart change keeps the row, overflow-anchor: ${anchor}, ${order} the scroll event`, async ({
      page,
    }) => {
      expect(
        await move(page, {
          anchor,
          start: 1050,
          order,
          growHeader: false,
          update: { padding: 80 },
        }),
      ).toBe(0)
    })

    for (const start of [1050, 0]) {
      test(`scrollMargin change at offset ${start}, overflow-anchor: ${anchor}, ${order} the scroll event`, async ({
        page,
        browserName,
      }) => {
        const browserAnchors =
          browserName !== 'webkit' && anchor === 'auto' && start > 0
        expect(
          await move(page, {
            anchor,
            start,
            order,
            growHeader: true,
            update: { margin: 80 },
          }),
        ).toBe(browserAnchors ? 0 : 40)
      })
    }
  }
}
