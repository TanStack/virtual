import type { Item } from './dataset'

// A feed-style row for the heavy scenarios: ~40 DOM nodes across a few small
// components, plus a fixed CPU cost per render that stands in for app logic
// (hooks, formatting, markdown and the like). Not memoized on purpose: every
// re-render a library triggers pays for the whole row.

const RENDER_COST_MS = 0.1

function busyWait(ms: number) {
  const end = performance.now() + ms
  while (performance.now() < end) {
    // spin
  }
}

const dateFormat = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
})
const numberFormat = new Intl.NumberFormat('en-US', { notation: 'compact' })

function Avatar({ name }: { name: string }) {
  const hue = (name.charCodeAt(0) * 37 + name.length * 11) % 360
  return (
    <div className="heavy-avatar" style={{ background: `hsl(${hue} 60% 75%)` }}>
      {name.slice(0, 2).toUpperCase()}
    </div>
  )
}

function Tags({ words }: { words: Array<string> }) {
  return (
    <ul className="heavy-tags">
      {words.slice(0, 6).map((w, i) => (
        <li key={i}>#{w}</li>
      ))}
    </ul>
  )
}

function Actions() {
  return (
    <div className="heavy-actions">
      {['Reply', 'Share', 'Like', 'More'].map((label) => (
        <button key={label} type="button">
          {label}
        </button>
      ))}
    </div>
  )
}

function Stats({ seed }: { seed: number }) {
  const stats = [
    ['views', seed * 7919],
    ['likes', seed * 131],
    ['replies', seed * 17],
    ['shares', seed * 7],
  ] as const
  return (
    <dl className="heavy-stats">
      {stats.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{numberFormat.format(value)}</dd>
        </div>
      ))}
    </dl>
  )
}

export function HeavyRow({ item, index }: { item: Item; index: number }) {
  const words = item.text.split(' ').slice(1)
  const name = words[0] ?? 'user'
  busyWait(RENDER_COST_MS)
  if (window.__bench)
    window.__bench.rowRenders = (window.__bench.rowRenders ?? 0) + 1
  return (
    <div className="heavy">
      <Avatar name={name} />
      <div className="heavy-body">
        <div className="heavy-head">
          <strong>{name}</strong>
          <time>
            {dateFormat.format(Date.UTC(2026, 0, 1) + index * 3_600_000)}
          </time>
        </div>
        <p>{item.text}</p>
        <Tags words={words} />
        <Actions />
        <Stats seed={index + 1} />
      </div>
    </div>
  )
}
