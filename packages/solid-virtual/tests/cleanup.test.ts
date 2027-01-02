import { expect, test } from 'vitest'
import {
  ErrorBoundary,
  Suspense,
  createComponent,
  createMemo,
  createResource,
  createRoot,
  createSignal,
  startTransition,
} from 'solid-js'
import { render } from 'solid-js/web'

import { createWindowVirtualizer } from '../src/index'

// A window list attaches while the component is set up. `open` counts its
// observers.
function windowList() {
  const observers = { open: 0 }
  const observe = () => {
    observers.open++
    return () => observers.open--
  }
  const create = () =>
    createWindowVirtualizer<HTMLDivElement>({
      count: 100,
      estimateSize: () => 50,
      observeElementRect: observe,
      observeElementOffset: observe,
    })
  return { observers, create }
}

test('stops observing when a component is disposed while it waits in a Suspense', () => {
  const { observers, create } = windowList()
  const dispose = render(
    () =>
      createComponent(Suspense, {
        get children() {
          return createComponent(() => {
            const [data] = createResource(() => new Promise<string>(() => {}))
            create()
            return data as any
          }, {})
        },
      }),
    document.createElement('div'),
  )
  expect(observers.open).toBe(2)

  dispose()
  expect(observers.open).toBe(0)
})

test('stops observing when the setup of a component throws', () => {
  const { observers, create } = windowList()
  const dispose = render(
    () =>
      createComponent(ErrorBoundary, {
        fallback: null,
        get children() {
          return createComponent(() => {
            create()
            throw new Error('setup')
          }, {})
        },
      }),
    document.createElement('div'),
  )
  expect(observers.open).toBe(0)
  dispose()
})

test('keeps observing until a transition away from the list is done', async () => {
  const { observers, create } = windowList()
  const [page, setPage] = createSignal('list')
  let load!: (text: string) => void
  const container = document.createElement('div')
  const dispose = render(
    () =>
      createComponent(Suspense, {
        get children() {
          // A memo like the one in `Show`, without a component in it: Solid's
          // development build gives components an owner, production does not.
          return createMemo(() => {
            if (page() === 'list') {
              create()
              return 'list'
            }
            const [data] = createResource(
              () => new Promise<string>((resolve) => (load = resolve)),
            )
            return data
          }) as any
        },
      }),
    container,
  )

  const done = startTransition(() => setPage('next'))
  await Promise.resolve()
  expect(container.textContent).toBe('list')
  expect(observers.open).toBe(2)

  load('next')
  await done
  expect(container.textContent).toBe('next')
  expect(observers.open).toBe(0)
  dispose()
})

test('does not attach again when the page is closed during a transition to the list', async () => {
  const { observers, create } = windowList()
  const [page, setPage] = createSignal('home')
  let load!: (text: string) => void
  const dispose = render(
    () =>
      createComponent(Suspense, {
        get children() {
          return createMemo(() => {
            if (page() === 'home') return 'home'
            create()
            const [data] = createResource(
              () => new Promise<string>((resolve) => (load = resolve)),
            )
            return data
          }) as any
        },
      }),
    document.createElement('div'),
  )

  const done = startTransition(() => setPage('list'))
  await Promise.resolve()
  expect(observers.open).toBe(2)
  dispose()
  expect(observers.open).toBe(0)

  load('list')
  await done
  expect(observers.open).toBe(0)
})

test('does not attach again when the app measures after the component is gone', () => {
  const { observers, create } = windowList()
  const [virtualizer, dispose] = createRoot((d) => [create(), d] as const)
  expect(observers.open).toBe(2)

  dispose()
  virtualizer.measure()
  expect(observers.open).toBe(0)
})
