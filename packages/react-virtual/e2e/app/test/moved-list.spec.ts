import { expect, test } from '@playwright/test'

test('a list React moves in the DOM renders the rows at its new position', async ({
  page,
}) => {
  await page.goto('/moved-list/')
  for (const name of ['a', 'b']) {
    await page.getByTestId(name).evaluate((el) => el.scrollTo(0, 4000))
    await expect(
      page.getByText(`${name} 102`, { exact: true }),
    ).toBeInViewport()
    // At rest: the end of a scroll reads the position again, which would hide
    // a reset missed during it.
    await expect(page.getByTestId(name)).toHaveAttribute(
      'data-scrolling',
      'false',
    )
  }

  await page.getByTestId('swap').click()

  // React moves one of the two. Each must show the row its position is at.
  for (const name of ['a', 'b']) {
    const list = page.getByTestId(name)
    const top = await list.evaluate((el) => el.scrollTop)
    const row = `${name} ${top / 40 + 2}`
    await expect(list.getByText(row, { exact: true })).toBeInViewport()
  }
  const tops = await Promise.all(
    ['a', 'b'].map((name) =>
      page.getByTestId(name).evaluate((el) => el.scrollTop),
    ),
  )
  expect(tops.sort((a, b) => a - b)).toEqual([0, 4000])
})

test('an anchorTo: end list moved while at the end restores to the end', async ({
  page,
}) => {
  await page.goto('/moved-list/?anchorTo=end')
  const max = await page
    .getByTestId('a')
    .evaluate((el) => el.scrollHeight - el.clientHeight)
  for (const name of ['a', 'b']) {
    await page.getByTestId(name).evaluate((el, top) => el.scrollTo(0, top), max)
    await expect(
      page.getByText(`${name} 999`, { exact: true }),
    ).toBeInViewport()
    await expect(page.getByTestId(name)).toHaveAttribute(
      'data-scrolling',
      'false',
    )
  }

  await page.getByTestId('swap').click()

  for (const name of ['a', 'b']) {
    const list = page.getByTestId(name)
    await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBe(max)
    await expect(
      list.getByText(`${name} 999`, { exact: true }),
    ).toBeInViewport()
    await expect(list).toHaveAttribute('data-scrolling', 'false')
  }
})

test('an anchorTo: end list moved while reading history renders from 0', async ({
  page,
}) => {
  await page.goto('/moved-list/?anchorTo=end')
  for (const name of ['a', 'b']) {
    await page.getByTestId(name).evaluate((el) => el.scrollTo(0, 4000))
    await expect(
      page.getByText(`${name} 102`, { exact: true }),
    ).toBeInViewport()
    await expect(page.getByTestId(name)).toHaveAttribute(
      'data-scrolling',
      'false',
    )
  }

  await page.getByTestId('swap').click()

  for (const name of ['a', 'b']) {
    const list = page.getByTestId(name)
    const top = await list.evaluate((el) => el.scrollTop)
    const row = `${name} ${top / 40 + 2}`
    await expect(list.getByText(row, { exact: true })).toBeInViewport()
  }
  const tops = await Promise.all(
    ['a', 'b'].map((name) =>
      page.getByTestId(name).evaluate((el) => el.scrollTop),
    ),
  )
  expect(tops.sort((a, b) => a - b)).toEqual([0, 4000])
})
