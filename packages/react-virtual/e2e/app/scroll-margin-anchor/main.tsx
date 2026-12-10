import React from 'react'
import ReactDOM from 'react-dom/client'
import { flushSync } from 'react-dom'
import { useVirtualizer } from '@tanstack/react-virtual'

// A header above the list inside the scroller: its height is the
// `scrollMargin`. The test grows the header in the DOM and passes the new
// margin afterwards, as an app that measures it does. Rows are a fixed 100px.
const ROW = 100
const overflowAnchor =
  new URLSearchParams(window.location.search).get('anchor') === 'none'
    ? 'none'
    : 'auto'

let nextId = 0
const initialIds = Array.from({ length: 200 }, () => nextId++)

type Update = { margin?: number; padding?: number; prepend?: number }

const App = () => {
  const parentRef = React.useRef<HTMLDivElement>(null)
  const [ids, setIds] = React.useState(initialIds)
  const [scrollMargin, setScrollMargin] = React.useState(40)
  const [paddingStart, setPaddingStart] = React.useState(40)

  const virtualizer = useVirtualizer({
    count: ids.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => ROW,
    getItemKey: (index) => ids[index]!,
    anchorTo: 'end',
    scrollMargin,
    paddingStart,
  })

  React.useEffect(() => {
    ;(window as any).__update = (u: Update) =>
      flushSync(() => {
        if (u.margin !== undefined) setScrollMargin(u.margin)
        if (u.padding !== undefined) setPaddingStart(u.padding)
        if (u.prepend) {
          const added = Array.from({ length: u.prepend }, () => nextId++)
          setIds((current) => [...added, ...current])
        }
      })
    ;(window as any).__ready = true
  }, [])

  return (
    <div
      ref={parentRef}
      id="scroll-container"
      style={{ height: 400, overflow: 'auto', overflowAnchor }}
    >
      <div id="header" style={{ height: 40 }}>
        header
      </div>
      <div
        style={{
          height: virtualizer.getTotalSize(),
          position: 'relative',
        }}
      >
        {virtualizer.getVirtualItems().map((v) => (
          <div
            key={v.key}
            data-index={v.index}
            data-key={v.key}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              height: ROW,
              transform: `translateY(${v.start - scrollMargin}px)`,
            }}
          >
            Row {String(v.key)}
          </div>
        ))}
      </div>
    </div>
  )
}

ReactDOM.createRoot(document.getElementById('root')!).render(<App />)
