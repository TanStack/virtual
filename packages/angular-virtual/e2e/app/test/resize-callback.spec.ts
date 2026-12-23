import { expect, test } from '@playwright/test'

test('assigns shouldAdjustScrollPositionOnItemSizeChange before inputs are set', async ({
  page,
}) => {
  const pageErrors: Array<string> = []
  page.on('pageerror', (error) => pageErrors.push(error.message))

  await page.goto('/resize-callback/')
  await expect(page.locator('[data-index="0"]')).toBeVisible()
  await expect(page.locator('[data-testid="error"]')).toHaveText('')

  await page.click('#resize-first')
  await expect(page.locator('[data-testid="calls"]')).toHaveText('Calls: 1')

  // Clearing it from an event handler restores the default behavior.
  await page.click('#clear-callback')
  await page.click('#resize-first')
  await page.waitForTimeout(100)
  await expect(page.locator('[data-testid="calls"]')).toHaveText('Calls: 1')

  expect(pageErrors).toEqual([])
})
