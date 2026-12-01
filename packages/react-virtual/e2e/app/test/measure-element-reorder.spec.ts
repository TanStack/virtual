import { expect, test } from '@playwright/test'

test('keeps observing a row whose key changes after a reorder (item keys, rows keyed by index)', async ({
  page,
}) => {
  await page.goto('/measure-element-reorder/')
  await expect(page.locator('[data-testid="item-a"]')).toBeVisible()

  // Wait for ResizeObserver to deliver the initial sizes
  await page.waitForTimeout(200)

  // a, b, c → b, a, c
  await page.click('[data-testid="swap"]')
  await page.waitForTimeout(200)

  // Expand the row that now sits at index 0 (item b)
  await page.click('[data-testid="expand-item-b"]')
  await expect(page.locator('[data-testid="content-item-b"]')).toBeVisible()

  // Wait for ResizeObserver to measure the expanded B
  await page.waitForTimeout(200)

  const bBox = await page.locator('[data-testid="item-b"]').boundingBox()
  const aBox = await page.locator('[data-testid="item-a"]').boundingBox()

  expect(bBox).not.toBeNull()
  expect(aBox).not.toBeNull()

  // A's top should be at or after B's bottom (with no overlap)
  const bBottom = bBox!.y + bBox!.height
  expect(aBox!.y).toBeGreaterThanOrEqual(bBottom - 1) // 1px tolerance
})

test('re-measures rows that trade indexes after a reorder (index keys, rows keyed by item)', async ({
  page,
}) => {
  await page.goto('/measure-element-reorder/?mode=index-keys')
  await expect(page.locator('[data-testid="item-a"]')).toBeVisible()

  // Wait for ResizeObserver to deliver the initial sizes
  await page.waitForTimeout(200)

  // a (100px), b (40px), c → b, a, c
  await page.click('[data-testid="swap"]')
  await page.waitForTimeout(200)

  const bBox = await page.locator('[data-testid="item-b"]').boundingBox()
  const aBox = await page.locator('[data-testid="item-a"]').boundingBox()

  expect(bBox).not.toBeNull()
  expect(aBox).not.toBeNull()

  // A should start exactly where B (40px) ends: no gap, no overlap
  const bBottom = bBox!.y + bBox!.height
  expect(Math.abs(aBox!.y - bBottom)).toBeLessThanOrEqual(1) // 1px tolerance
})

test('keeps positions correct with a stable measureElement ref', async ({
  page,
}) => {
  await page.goto('/measure-element-reorder/?mode=index-keys&ref=stable')
  await expect(page.locator('[data-testid="item-a"]')).toBeVisible()
  await page.waitForTimeout(200)

  await page.click('[data-testid="swap"]')
  await page.waitForTimeout(200)

  await page.click('[data-testid="expand-item-b"]')
  await expect(page.locator('[data-testid="content-item-b"]')).toBeVisible()
  await page.waitForTimeout(200)

  const bBox = await page.locator('[data-testid="item-b"]').boundingBox()
  const aBox = await page.locator('[data-testid="item-a"]').boundingBox()

  expect(bBox).not.toBeNull()
  expect(aBox).not.toBeNull()

  const bBottom = bBox!.y + bBox!.height
  expect(aBox!.y).toBeGreaterThanOrEqual(bBottom - 1) // 1px tolerance
})
