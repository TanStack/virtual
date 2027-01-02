import { expect, test } from 'vitest'
import { memo } from '../src/utils'

test('memo retries after the computed function throws', () => {
  let calls = 0
  const memoized = memo(
    () => [1],
    () => {
      calls++
      if (calls === 1) {
        throw new Error('boom')
      }
      return 42
    },
    { key: false },
  )

  expect(() => memoized()).toThrow('boom')
  expect(memoized()).toBe(42)
  expect(calls).toBe(2)
  // The successful result is cached as before
  expect(memoized()).toBe(42)
  expect(calls).toBe(2)
})
