import React from 'react'
import ReactDOM from 'react-dom/client'
import { useVirtualizer } from '@tanstack/react-virtual'

// Two lists in one scroller with a header between them, as in the
// `scrollMargin` docs: each list's margin is the `offsetTop` of a marker right
// before it, and the helper keeps the rows in place when the header changes
// height above the visible area.
const ROW = 100
const overflowAnchor =
  new URLSearchParams(window.location.search).get('anchor') === 'none'
    ? 'none'
    : 'auto'

// The helper as the docs show it.
function keepScrollOnResize(scroller: HTMLElement, el: HTMLElement) {
  // The browser must not move it as well.
  scroller.style.overflowAnchor = 'none'
  let height = el.getBoundingClientRect().height
  let offset = scroller.scrollTop
  const onScroll = () => {
    // Not when the browser scrolled because the height already changed.
    if (el.getBoundingClientRect().height === height) {
      offset = scroller.scrollTop
    }
  }
  const observer = new ResizeObserver(() => {
    const rect = el.getBoundingClientRect()
    const delta = rect.height - height
    height = rect.height
    if (delta === 0) return
    // Near the end, the browser already scrolls back when the content gets shorter.
    const atEnd =
      scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1
    const done =
      delta < 0 && atEnd ? Math.min(0, scroller.scrollTop - offset) : 0
    // Only content that was entirely above the visible area.
    const top = Math.max(0, scroller.getBoundingClientRect().top)
    if (rect.bottom - delta + done <= top) {
      scroller.scrollTop += delta - done
    }
  })
  observer.observe(el, { box: 'border-box' })
  // The page itself sends its scroll events to the document.
  const target = scroller === document.scrollingElement ? document : scroller
  target.addEventListener('scroll', onScroll)
  return () => {
    observer.disconnect()
    target.removeEventListener('scroll', onScroll)
  }
}

const List = ({
  scroller,
  scrollMargin,
  count,
  name,
}: {
  scroller: React.RefObject<HTMLDivElement | null>
  scrollMargin: number
  count: number
  name: string
}) => {
  const virtualizer = useVirtualizer({
    count,
    getScrollElement: () => scroller.current,
    estimateSize: () => ROW,
    scrollMargin,
  })
  return (
    <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
      {virtualizer.getVirtualItems().map((v) => (
        <div
          key={v.key}
          data-row={`${name}-${v.index}`}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: ROW,
            transform: `translateY(${v.start - scrollMargin}px)`,
          }}
        >
          {name} {v.index}
        </div>
      ))}
    </div>
  )
}

const App = () => {
  const scrollerRef = React.useRef<HTMLDivElement>(null)
  const contentRef = React.useRef<HTMLDivElement>(null)
  const headerRef = React.useRef<HTMLDivElement>(null)
  const markerBRef = React.useRef<HTMLDivElement>(null)
  const [marginB, setMarginB] = React.useState(0)

  React.useLayoutEffect(() => {
    const observer = new ResizeObserver(() =>
      setMarginB(markerBRef.current!.offsetTop),
    )
    observer.observe(contentRef.current!)
    return () => observer.disconnect()
  }, [])

  React.useLayoutEffect(() => {
    return keepScrollOnResize(scrollerRef.current!, headerRef.current!)
  }, [])

  React.useEffect(() => {
    ;(window as any).__ready = true
  }, [])

  return (
    <div
      ref={scrollerRef}
      id="scroll-container"
      style={{
        height: 400,
        overflow: 'auto',
        position: 'relative',
        overflowAnchor,
      }}
    >
      <div ref={contentRef}>
        <List scroller={scrollerRef} scrollMargin={0} count={30} name="a" />
        <div ref={headerRef} id="header" style={{ height: 40 }}>
          header
        </div>
        <div ref={markerBRef} />
        {marginB > 0 && (
          <List
            scroller={scrollerRef}
            scrollMargin={marginB}
            count={200}
            name="b"
          />
        )}
      </div>
    </div>
  )
}

ReactDOM.createRoot(document.getElementById('root')!).render(<App />)
