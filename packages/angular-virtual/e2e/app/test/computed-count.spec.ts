import { expect, test } from '@playwright/test'

test('updating count and measured size with computed/effect readers does not throw NG0600', async ({
  page,
}) => {
  const pageErrors: Array<string> = []
  const consoleErrors: Array<string> = []

  page.on('pageerror', (err) => {
    pageErrors.push(err.message)
  })
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text())
    }
  })

  await page.goto('/computed-count')

  await expect(page.locator('[data-testid="item-count"]')).toHaveText('0')
  await expect(page.locator('[data-testid="last-index"]')).toHaveText('-1')
  await expect(page.locator('[data-testid="total-size"]')).toHaveText('0')

  await page.click('[data-testid="set-20"]')
  await expect(page.locator('[data-testid="item-count"]')).toHaveText('20')
  await expect(page.locator('[data-testid="total-size"]')).toHaveText('800')
  await expect(page.locator('[data-testid="effect-total"]')).toHaveText('800')
  await expect(page.locator('[data-testid="row-0"]')).toBeVisible()

  await page.click('[data-testid="set-35"]')
  await expect(page.locator('[data-testid="item-count"]')).toHaveText('35')
  await expect(page.locator('[data-testid="total-size"]')).toHaveText('1400')
  await expect(page.locator('[data-testid="effect-total"]')).toHaveText('1400')

  await page.click('[data-testid="toggle-tall"]')
  await expect(page.locator('[data-testid="total-size"]')).toHaveText('1450')
  await expect(page.locator('[data-testid="effect-total"]')).toHaveText('1450')

  await page.click('[data-testid="set-5"]')
  await expect(page.locator('[data-testid="item-count"]')).toHaveText('5')
  await expect(page.locator('[data-testid="total-size"]')).toHaveText('250')
  await expect(page.locator('[data-testid="effect-total"]')).toHaveText('250')
  await expect(page.locator('[data-testid="last-index"]')).toHaveText('4')

  await page.click('[data-testid="measure-burst"]')
  await expect(page.locator('[data-testid="total-size"]')).toHaveText('310')
  await expect(page.locator('[data-testid="effect-total"]')).toHaveText('310')

  await page.click('[data-testid="set-0"]')
  await expect(page.locator('[data-testid="total-size"]')).toHaveText('0')
  await expect(page.locator('[data-testid="last-index"]')).toHaveText('-1')

  expect(pageErrors).toEqual([])
  expect(consoleErrors).toEqual([])
})
