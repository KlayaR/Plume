// Plan → Progression (LitRPG web novels): every reward across the chapters
// (levels, tiers, abilities, items), the long stretches without one, the power
// ladder at any chapter, who holds which item, and what doesn't add up.
import { useMemo, useState } from 'react'
import { Swords } from 'lucide-react'
import { useStore } from '../store'
import { chapterLabels } from '../lib/chapters'
import { crowdedTiers, droughts, gains, itemClashes, itemHolders, ladderIssues, ladderOf, lastWrittenChapter, mathIssues, powerAt, type GainKind } from '../lib/progression'
import { serialOf } from '../lib/serial'
import { useT } from '../i18n'

const LANES: [GainKind, string][] = [['tier', 'Tier'], ['level', 'Level'], ['ability', 'New ability'], ['rank', 'Rank or evolution'], ['item', 'Item']]
const W = 720, LANE = 22, TOP = 8, LEFT = 140

export default function Progression() {
  const book = useStore(s => s.book)!
  const sceneId = useStore(s => s.sceneId)
  const t = useT()
  const [who, setWho] = useState('')
  const labels = useMemo(() => chapterLabels(book.chapters, book.meta.language), [book.chapters, book.meta.language])
  const all = useMemo(() => gains(book), [book])
  const people = book.entries.filter(e => e.type === 'character' && (e.stats?.length || e.abilities?.length || e.items?.length))
  const mine = all.filter(g => !who || g.slug === who)
  const last = Math.max(1, lastWrittenChapter(book), ...all.map(g => g.chapter))
  const [at, setAt] = useState(() => Math.max(1, lastWrittenChapter(book)))
  const dry = droughts(book, who || null)
  const ladder = ladderOf(book)
  const power = powerAt(book, at)
  const issues = { ladder: ladderIssues(book), math: mathIssues(book), items: itemClashes(book), crowded: crowdedTiers(book) }
  const holders = itemHolders(book)
  const open = (n: number) => { const i = labels.findIndex(l => l.number === n); const s = book.chapters[i]?.scenes[0]; if (s) useStore.getState().selectScene(s.id) }
  const span = (W - LEFT - 8) / last
  const x = (ch: number) => LEFT + (ch - 0.5) * span
  const H = TOP + LANES.length * LANE + 18
  const lane = (k: GainKind) => LANES.findIndex(([id]) => id === k)
  const step = Math.max(1, Math.ceil(last / 12))
  const mineOnly = <T extends { slug: string }>(list: T[]) => list.filter(c => !who || c.slug === who)
  const warnings = dry.length + mineOnly(issues.crowded).length + mineOnly(issues.ladder).length + mineOnly(issues.math).length + issues.items.length

  return (
    <div className="pl-structure pl-progression">
      <span className="pl-label">{t('Every reward across the chapters, from the characters’ stats, abilities and items in the bible. Long stretches without one are shaded.')}</span>
      <div className="pl-row">
        <select className="sk-select sk-btn-sm" value={who} onChange={e => setWho(e.target.value)} aria-label={t('Character')}>
          <option value="">{t('Everyone')}</option>
          {people.map(e => <option key={e.slug} value={e.slug}>{e.name}</option>)}
        </select>
        <span className="sk-hint pl-grow">{t('{n} rewards; alert after {gap} chapters without one (Settings → This book).', { n: mine.length, gap: serialOf(book).rewardGap })}</span>
        {sceneId && <button type="button" className="sk-btn sk-btn-sm" onClick={() => useStore.setState({ dialog: 'fight' })}><Swords size={13} /> {t('Plan a fight in the current scene')}</button>}
      </div>

      {all.length === 0
        ? <div className="sk-empty">{t('No reward yet. Give characters stats by chapter, abilities and items in the bible, or right-click a status box in the text to read them from it.')}</div>
        : (
          <svg viewBox={`0 0 ${W} ${H}`} className="pl-tension-chart pl-progress-chart" role="img" aria-label={t('Progression')}>
            {dry.map(d => <rect key={d.from} x={x(d.from) - span / 2} y={TOP - 4} width={(d.to - d.from + 1) * span} height={LANES.length * LANE + 4} className="pl-progress-dry"><title>{t('Chapters {a} to {b}: no reward', { a: d.from, b: d.to })}</title></rect>)}
            {LANES.map(([id, label], i) => (
              <g key={id}>
                <line x1={LEFT} x2={W - 4} y1={TOP + i * LANE + LANE / 2} y2={TOP + i * LANE + LANE / 2} className="pl-dash-grid" />
                <text x={LEFT - 6} y={TOP + i * LANE + LANE / 2 + 3} textAnchor="end" className="pl-dash-axis">{t(label)}</text>
              </g>
            ))}
            {Array.from({ length: Math.floor(last / step) }, (_, i) => (i + 1) * step).map(n => <text key={n} x={x(n)} y={H - 4} textAnchor="middle" className="pl-dash-axis">{n}</text>)}
            {mine.map((g, i) => (
              <circle key={i} cx={x(g.chapter)} cy={TOP + lane(g.kind) * LANE + LANE / 2} r={g.kind === 'tier' ? 6 : 4} className={`pl-progress-dot pl-progress-${g.kind}`} onClick={() => open(g.chapter)}>
                <title>{`${t('Chapter {n}', { n: g.chapter })} · ${g.who} : ${g.text}`}</title>
              </circle>
            ))}
          </svg>
        )}

      {warnings > 0 && (
        <section className="pl-dash-block">
          <span className="pl-label">{t('To look at')}</span>
          {dry.map(d => <button key={`d${d.from}`} type="button" className="pl-aicheck-row pl-warn" onClick={() => open(d.from)}>{t('Chapters {a} to {b}: {n} chapters without a reward.', { a: d.from, b: d.to, n: d.to - d.from + 1 })}</button>)}
          {mineOnly(issues.crowded).map((c, i) => <button key={`c${i}`} type="button" className="pl-aicheck-row pl-warn" onClick={() => open(c.b)}>{t('{who} climbs two tiers in {n} chapters ({a} and {b}).', { who: c.who, n: c.b - c.a, a: c.a, b: c.b })}</button>)}
          {mineOnly(issues.ladder).map((c, i) => (
            <button key={`l${i}`} type="button" className="pl-aicheck-row pl-warn" onClick={() => useStore.getState().showEntry(c.slug)}>
              {c.kind === 'unknown' ? t('{who}, chapter {ch}: “{value}” is not on the power ladder.', { who: c.who, ch: c.chapter, value: c.value })
                : c.kind === 'drop' ? t('{who}, chapter {ch}: falls from {was} to {value}.', { who: c.who, ch: c.chapter, was: c.was ?? '', value: c.value })
                : t('{who}, chapter {ch}: skips a tier, from {was} to {value}.', { who: c.who, ch: c.chapter, was: c.was ?? '', value: c.value })}
            </button>
          ))}
          {mineOnly(issues.math).map((c, i) => (
            <button key={`m${i}`} type="button" className="pl-aicheck-row pl-warn" onClick={() => useStore.getState().showEntry(c.slug)}>
              {c.kind === 'negative' ? t('{who}, chapter {ch}: {n} free points, below zero.', { who: c.who, ch: c.chapter, n: c.found })
                : t('{who}, chapter {ch}: the levels gained should give {expected} points, the stats show {found}.', { who: c.who, ch: c.chapter, expected: c.expected, found: c.found })}
            </button>
          ))}
          {issues.items.map((c, i) => <button key={`i${i}`} type="button" className="pl-aicheck-row pl-warn" onClick={() => open(c.chapter)}>{t('“{name}” is held by {a} and {b} at once from chapter {ch}.', { name: c.name, a: c.a, b: c.b, ch: c.chapter })}</button>)}
        </section>
      )}

      {ladder && (
        <section className="pl-dash-block">
          <div className="pl-row">
            <span className="pl-label pl-grow">{t('Power ladder')}</span>
            <label className="pl-row">{t('at chapter')}<input className="sk-input pl-num" type="number" min={1} value={at} onChange={e => setAt(Math.max(1, Number(e.target.value) || 1))} /></label>
          </div>
          {[...ladder.tiers.keys()].reverse().map(i => {
            const here = power.filter(p => p.tier === i)
            return (
              <div key={i} className="pl-row pl-ladder-row">
                <b className="pl-ladder-tier">{ladder.tiers[i]}</b>
                <span className="pl-chips">{here.map(p => <button key={p.slug} type="button" className="pl-chip pl-chip-link" title={p.value} onClick={() => useStore.getState().showEntry(p.slug)}>{p.who}</button>)}</span>
              </div>
            )
          })}
          {power.some(p => p.tier < 0) && <span className="sk-hint">{t('Not on the ladder: {names}', { names: power.filter(p => p.tier < 0).map(p => `${p.who} (${p.value})`).join(', ') })}</span>}
          {!power.length && <span className="sk-hint">{t('No character has the stat “{stat}” yet at this chapter.', { stat: ladder.stat })}</span>}
        </section>
      )}

      {holders.length > 0 && (
        <section className="pl-dash-block">
          <span className="pl-label">{t('Who holds what')}</span>
          {holders.map(h => (
            <div key={h.name} className="pl-row pl-ladder-row">
              <b className="pl-ladder-tier">{h.name}</b>
              <span className="sk-hint">{h.holders.map(x => `${x.who} (${x.to ? t('ch. {a}–{b}', { a: x.from, b: x.to }) : t('ch. {a}+', { a: x.from })})`).join(' → ')}</span>
            </div>
          ))}
        </section>
      )}
    </div>
  )
}
