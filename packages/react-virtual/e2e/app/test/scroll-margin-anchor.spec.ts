import { expect, test } from '@playwright/test'

// With `anchorTo: 'end'`, a `scrollMargin` change must keep the reader's row
// where it is. Chromium and Firefox scroll anchoring move the element for the
// header themselves, at layout, and report it in a scroll event that can
// reach the virtualizer before or after the new margin does; with
// `overflow-anchor: none` (or in WebKit) the virtualizer has to do it. A
// paddingStart change or a prepend in the same update is always its part.
const updates = {
  margin: { margin: 80 },
  'margin and paddingStart': { margin: 80, padding: 80 },
  'margin and a prepend': { margin: 80, prepend: 1 },
}

for (const anchor of ['auto', 'none'] as const) {
  for (const order of ['before', 'after'] as const) {
    for (const [name, update] of Object.entries(updates)) {
      test(`overflow-anchor: ${anchor}, ${name} passed ${order} the scroll event`, async ({
        page,
      }) => {
        await page.goto(`/scroll-margin-anchor/?anchor=${anchor}`)
        await page.waitForFunction(() => (window as any).__ready)
        await page.evaluate(async () => {
          document.querySelector('#scroll-container')!.scrollTop = 1050
          for (let i = 0; i < 3; i++) {
            await new Promise((r) => requestAnimationFrame(r))
          }
        })

        const moved = await page.evaluate(
          async ({ order, update }) => {
            const frames = async (n: number) => {
              for (let i = 0; i < n; i++) {
                await new Promise((r) => requestAnimationFrame(r))
              }
            }
            const container = document.querySelector('#scroll-container')!
            const top = (key: string) =>
              container
                .querySelector(`[data-key="${key}"]`)!
                .getBoundingClientRect().top
            const key = '10'
            const before = top(key)

            const header = document.querySelector<HTMLElement>('#header')!
            header.style.height = '80px'
            // Measuring the header runs layout, and with it the browser's
            // scroll anchoring; its scroll event comes later.
            void header.offsetHeight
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
            return top(key) - before
          },
          { order, update },
        )

        expect(Math.round(moved)).toBe(0)
      })
    }
  }
}
