// Fight planner (LitRPG): the fighters of a scene with what they have at this
// chapter (stats, abilities at their rank, items), and the fight move by move,
// checked as you go: an ability they don't have yet, one still on cooldown, not
// enough mana left. The plan stays with the scene and can become its beats,
// so Claude writes the fight with the right skills.
import { ArrowDown, ArrowUp, ListPlus, Plus, Swords, X } from 'lucide-react'
import { Dialog } from '../studio-kit/shell.js'
import { findScene, useStore } from '../store'
import type { Fight, FightMove } from '../lib/types'
import { abilitiesAt, abilityLabel, checkFight, costsOf, fightBeats, itemsAt, type MoveProblem } from '../lib/progression'
import { statsAt } from '../lib/serial'
import { foldText } from '../lib/text'
import { useT } from '../i18n'

export default function FightPlanner({ onClose }: { onClose: () => void }) {
  const book = useStore(s => s.book)!
  const sceneId = useStore(s => s.sceneId)
  const t = useT()
  const found = findScene(book, sceneId)
  if (!found) return <Dialog title={t('Fight planner')} icon={Swords} onClose={onClose}><p className="sk-hint">{t('Open a scene first.')}</p></Dialog>
  const { scene, number: ch } = found
  const chars = book.entries.filter(e => e.type === 'character')
  const bySlug = new Map(chars.map(e => [e.slug, e]))
  // A first plan starts with the point of view and the characters listed in the scene.
  const named = (n: string) => chars.find(e => [e.name, ...e.aliases].some(a => foldText(a.replace(/!$/, '')) === foldText(n)))?.slug
  const cast0 = [scene.pov, ...(scene.cast ?? []).map(named)].filter((s, i, a): s is string => !!s && a.indexOf(s) === i)
  const fight: Fight = scene.fight ?? { cast: cast0, moves: [] }
  const save = (f: Fight) => useStore.getState().updateScene(scene.id, { fight: f })
  const setMove = (i: number, p: Partial<FightMove>) => save({ ...fight, moves: fight.moves.map((m, j) => (j === i ? { ...m, ...p } : m)) })
  const shift = (i: number, d: number) => { const m = [...fight.moves]; const [x] = m.splice(i, 1); m.splice(i + d, 0, x); save({ ...fight, moves: m }) }
  const checks = checkFight(book, fight, ch)
  const say = (p: MoveProblem) => p.kind === 'unknown' ? t('not theirs at this chapter') : p.kind === 'cooldown' ? t('still on cooldown') : t('{need} {stat} needed, {left} left', { need: p.need, stat: p.stat, left: p.left })
  const toBeats = () => {
    const beats = fightBeats(book, fight, ch)
    useStore.getState().updateScene(scene.id, { fight, beats: [...(scene.beats ?? []), ...beats] })
    useStore.getState().notify('ok', t('{n} beats added to the scene: Beats to prose writes the fight from them.', { n: beats.length }))
  }
  // The next move goes to the next fighter in turn.
  const nextWho = () => {
    const last = fight.moves[fight.moves.length - 1]
    return last ? fight.cast[(fight.cast.indexOf(last.who) + 1) % fight.cast.length] ?? fight.cast[0] : fight.cast[0]
  }

  return (
    <Dialog title={t('Fight planner')} subtitle={`${found.label} · ${scene.title}`} icon={Swords} wide onClose={onClose}
      footer={<>
        <button type="button" className="sk-btn" disabled={!fight.moves.length} onClick={toBeats}><ListPlus size={14} /> {t('Add to the scene’s beats')}</button>
        <button type="button" className="sk-btn sk-btn-ghost" onClick={onClose}>{t('Close')}</button>
      </>}>
      <div className="pl-stack">
        <span className="sk-hint">{t('Each fighter as they stand at chapter {n}, from the bible. Costs named after a stat (20 mana) are taken from it move by move; cooldowns in turns count that fighter’s next moves, longer ones last the whole fight.', { n: ch })}</span>
        <div className="pl-row">
          <span className="pl-chips pl-grow">
            {fight.cast.map(slug => (
              <span key={slug} className="pl-chip">{bySlug.get(slug)?.name ?? slug}
                <button type="button" className="sk-btn sk-btn-ghost sk-btn-sm sk-btn-icon" aria-label={t('Remove')} onClick={() => save({ ...fight, cast: fight.cast.filter(x => x !== slug) })}><X size={11} /></button>
              </span>
            ))}
          </span>
          <select className="sk-select sk-btn-sm" value="" onChange={e => e.target.value && save({ ...fight, cast: [...fight.cast, e.target.value] })} aria-label={t('Add a fighter…')}>
            <option value="">{t('Add a fighter…')}</option>
            {chars.filter(e => !fight.cast.includes(e.slug)).map(e => <option key={e.slug} value={e.slug}>{e.name}</option>)}
          </select>
        </div>

        <div className="pl-grid2">
          {fight.cast.map(slug => {
            const e = bySlug.get(slug)
            if (!e) return null
            const stats = statsAt(e.stats, ch)
            const abilities = abilitiesAt(e.abilities, ch)
            const items = itemsAt(e.items, ch)
            return (
              <div key={slug} className="pl-kit">
                <b>{e.name}</b>
                {stats.length > 0 && <span className="sk-hint">{stats.map(s => `${s.name} ${s.value}`).join(' · ')}</span>}
                {abilities.length > 0 && <span>{abilities.map(a => abilityLabel(a, book.meta.language)).join(' · ')}</span>}
                {items.length > 0 && <span className="sk-hint">{t('Items')} : {items.map(i => i.name).join(', ')}</span>}
                {!stats.length && !abilities.length && !items.length && <span className="sk-hint">{t('Nothing in the bible yet for this chapter.')}</span>}
              </div>
            )
          })}
        </div>

        <span className="pl-label">{t('Moves')}</span>
        {fight.moves.map((m, i) => {
          const e = bySlug.get(m.who)
          const c = checks[i]
          const options = e ? [...abilitiesAt(e.abilities, ch).map(a => a.name), ...itemsAt(e.items, ch).map(x => x.name)] : []
          // The resources this fighter's abilities spend, as they stand after the move.
          const spent = new Set((e ? abilitiesAt(e.abilities, ch) : []).flatMap(a => costsOf(a.cost, Object.keys(c.left)).map(x => x.stat)))
          const pool = Object.entries(c.left).filter(([name]) => spent.has(name))
          return (
            <div key={i} className="pl-fight-move">
              <span className="sk-hint">{i + 1}.</span>
              <select className="sk-select sk-btn-sm" value={m.who} onChange={ev => setMove(i, { who: ev.target.value, use: '' })} aria-label={t('Who')}>
                {!fight.cast.includes(m.who) && <option value={m.who}>{bySlug.get(m.who)?.name ?? m.who}</option>}
                {fight.cast.map(s => <option key={s} value={s}>{bySlug.get(s)?.name ?? s}</option>)}
              </select>
              <select className="sk-select sk-btn-sm" value={m.use} onChange={ev => setMove(i, { use: ev.target.value })} aria-label={t('Uses')}>
                <option value="">{t('A plain move')}</option>
                {options.map(o => <option key={o} value={o}>{o}</option>)}
                {m.use && !options.includes(m.use) && <option value={m.use}>{m.use}</option>}
              </select>
              <input data-lt className="sk-input pl-grow" value={m.note} placeholder={t('What happens')} onChange={ev => setMove(i, { note: ev.target.value })} />
              {pool.length > 0 && <span className="sk-hint pl-fight-left" title={t('Left after this move')}>{pool.map(([k, v]) => `${k} ${v}`).join(' · ')}</span>}
              {c.problems.length > 0 && <span className="pl-warn">{c.problems.map(say).join(' · ')}</span>}
              <button type="button" className="sk-btn sk-btn-ghost sk-btn-sm sk-btn-icon" aria-label={t('Move up')} disabled={i === 0} onClick={() => shift(i, -1)}><ArrowUp size={12} /></button>
              <button type="button" className="sk-btn sk-btn-ghost sk-btn-sm sk-btn-icon" aria-label={t('Move down')} disabled={i === fight.moves.length - 1} onClick={() => shift(i, 1)}><ArrowDown size={12} /></button>
              <button type="button" className="sk-btn sk-btn-ghost sk-btn-sm sk-btn-icon" aria-label={t('Delete')} onClick={() => save({ ...fight, moves: fight.moves.filter((_, j) => j !== i) })}><X size={12} /></button>
            </div>
          )
        })}
        <button type="button" className="sk-btn sk-btn-ghost sk-btn-sm" disabled={!fight.cast.length} onClick={() => save({ ...fight, moves: [...fight.moves, { who: nextWho(), use: '', note: '' }] })}>
          <Plus size={13} /> {t('Move')}
        </button>
        {!fight.cast.length && <span className="sk-hint">{t('Add the fighters first.')}</span>}
      </div>
    </Dialog>
  )
}
