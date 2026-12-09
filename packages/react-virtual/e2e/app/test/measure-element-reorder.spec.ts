import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

// How far each row starts from where the row above it ends: 0 is a correct
// layout, negative is an overlap, positive is a gap.
const gaps = async (page: Page, ids: Array<string>) => {
  const boxes = await Promise.all(
    ids.map((id) => page.locator(`[data-testid="${id}"]`).boundingBox()),
  )
  return boxes
    .slice(1)
    .map((box, i) => Math.round(box!.y - (boxes[i]!.y + boxes[i]!.height)))
}

const initial = ['item-a', 'item-b', 'item-c']
const swapped = ['item-b', 'item-a', 'item-c']

test('keeps observing a row whose key changes after a reorder (item keys, rows keyed by index)', async ({
  page,
}) => {
  await page.goto('/measure-element-reorder/')
  await expect.poll(() => gaps(page, initial)).toEqual([0, 0])

  // a, b, c → b, a, c
  await page.click('[data-testid="swap"]')
  await expect.poll(() => gaps(page, swapped)).toEqual([0, 0])

  // Expand the row that now sits at index 0 (item b)
  await page.click('[data-testid="expand-item-b"]')
  await expect(page.locator('[data-testid="content-item-b"]')).toBeVisible()
  await expect.poll(() => gaps(page, swapped)).toEqual([0, 0])
})

test('re-measures rows that trade indexes after a reorder (index keys, rows keyed by item)', async ({
  page,
}) => {
  await page.goto('/measure-element-reorder/?mode=index-keys')
  await expect.poll(() => gaps(page, initial)).toEqual([0, 0])

  // a (100px), b (40px), c → b, a, c
  await page.click('[data-testid="swap"]')
  await expect.poll(() => gaps(page, swapped)).toEqual([0, 0])
})

test('keeps positions correct with a stable measureElement ref (item keys, rows keyed by index)', async ({
  page,
}) => {
  await page.goto('/measure-element-reorder/?ref=stable')
  await expect.poll(() => gaps(page, initial)).toEqual([0, 0])

  await page.click('[data-testid="swap"]')
  await expect.poll(() => gaps(page, swapped)).toEqual([0, 0])

  await page.click('[data-testid="expand-item-b"]')
  await expect(page.locator('[data-testid="content-item-b"]')).toBeVisible()
  await expect.poll(() => gaps(page, swapped)).toEqual([0, 0])
})
