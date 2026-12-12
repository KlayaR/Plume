// Outline from a premise: you write a few lines, Claude proposes chapters and
// scenes (using the bible), you read the list and add it to the plan. This is
// the first pass; Plan → Outline then details each chapter (the second pass).
import { useState } from 'react'
import { foldText } from '../lib/text'
import { ListTree, Sparkles } from 'lucide-react'
import { Dialog } from '../studio-kit/shell.js'
import { useStore } from '../store'
import { FOUNDATION_KEYS } from '../lib/types'
import { findEntrySlug, planRules, type SceneMode } from '../lib/outline'
import { ask, parseJSON } from '../ai'
import { grounding, interviewFoundation } from '../outline'
import { arcBrief, arcOutlineFrom, arcsOf, unplanned } from '../lib/serial'
import { useT } from '../i18n'

interface Outline { title: string; goal?: string; ending?: string; hook?: string; promise?: string; beat?: string; beats?: string[]; scenes: { title: string; summary?: string; note?: string; pov?: string; place?: string }[] }

/** The name Plume gives a chapter by itself ("Chapter 3"): replaced when an arc's outline fills the chapter. */
const stockChapterTitle = (title: string) => !title.trim() || /^(chapter|chapitre) \d+$/i.test(title.trim())

export default function OutlineDialog({ onClose }: { onClose: () => void }) {
  const book = useStore(s => s.book)!
  const t = useT()
  const lang = book.meta.language
  const fr = lang === 'fr'
  // Opened from Plan → Arcs ("arc:<id of its first chapter>"): the arc's chapters, from its plan.
  const arg = useStore(s => s.dialogArg)
  const arc = arg?.startsWith('arc:') ? arcsOf(book).find(a => a.id === arg.slice(4)) ?? null : null
  const planned = arc?.plan?.planned ?? 30
  const [from, setFrom] = useState(() => arc ? Math.min(planned, arcOutlineFrom(book, arc.id)) : 1)
  const [to, setTo] = useState(() => Math.min(planned, from + 11))
  const [premise, setPremise] = useState(arc ? '' : book.meta.summary ?? '')
  // As many chapters as the book's length needs at its usual chapter length.
  const [chapters, setChapters] = useState(() => { const [a, b] = book.meta.ai.chapterWords; return Math.max(3, Math.min(60, Math.round((book.meta.goal.book || 90000) / ((a + b) / 2)))) })
  const emptyFoundation = !FOUNDATION_KEYS.some(k => book.meta.foundation?.[k]?.trim())
  // Scenes per chapter: mostly one (the default), as each chapter needs, or within a range you set.
  const [mode, setMode] = useState<SceneMode>(book.meta.sceneMode ?? { kind: 'one' })
  const [words, setWords] = useState(book.meta.goal.book || 90000)
  const [busy, setBusy] = useState(false)
  const [outline, setOutline] = useState<Outline[]>([])
  /** Scenes (key "c-s") the author unticked. */
  const [off, setOff] = useState<Set<string>>(new Set())
  const toggle = (k: string) => setOff(prev => { const n = new Set(prev); if (n.has(k)) n.delete(k); else n.add(k); return n })
  const noteOf = (s: Outline['scenes'][number]) => String(s.summary ?? s.note ?? '').trim()

  const generateArc = async () => {
    if (!arc) return
    setBusy(true)
    try {
      useStore.getState().updateMeta({ sceneMode: mode })
      const fresh = useStore.getState().book!
      const [a, b] = fresh.meta.ai.chapterWords
      const n = to - from + 1
      const reply = await ask({ json: 'list', role: 'edit',
        system: fr
          ? 'Tu aides l’auteur d’un web novel à bâtir le plan d’un arc, chapitre par chapitre. Réponds uniquement en JSON valide, en français.'
          : 'You help the author of a web novel build the outline of one arc, chapter by chapter. Reply with valid JSON only.',
        message: `${grounding(fresh)}\n\n${arcBrief(fresh, arc.id, from, to)}\n\n${planRules(fresh, mode)}\n\n${premise.trim() ? `<author_note>\n${premise.trim()}\n</author_note>\n\n` : ''}${fr
          ? `Propose les chapitres ${from} à ${to} de l’arc « ${arc.title} » (${n} chapitres sur les ${planned} prévus), de ${a} à ${b} mots chacun. Suis le plan de l’arc et ses temps forts : garde tout ce que l’auteur a décidé, ses noms et ses détails, sans le résumer ni le changer ; quand la note d’un temps fort décrit déjà un chapitre, ce chapitre en reprend le contenu. Place chaque temps fort marqué « dans cette partie » au chapitre où il est attendu, à un ou deux chapitres près, et mets son nom dans "beats". N’avance pas au-delà de ce que ces chapitres couvrent : ce que <arcs_after> et la suite de l’arc prévoient reste pour plus tard. Chaque chapitre a son but (goal), son accroche d’ouverture (hook), ce qu’il offre au lecteur (promise : un combat, une révélation, une montée en puissance…) et sa fin (ending : le crochet vers le suivant). Chaque scène a un titre court, un résumé de 2 à 3 phrases (qui veut quoi, ce qui l’en empêche, ce qui change), son personnage de point de vue et son lieu, avec les noms de la bible. Si <author_note> est là, il prime.`
          : `Propose chapters ${from} to ${to} of the arc "${arc.title}" (${n} of its ${planned} planned chapters), ${a} to ${b} words each. Follow the arc's plan and beats: keep everything the author decided, with its names and details, without summarising or changing it; when a beat's note already describes a chapter, that chapter takes its content. Put each beat marked "in this part" in the chapter where it is due, give or take a chapter or two, and put its name in "beats". Don't go further than these chapters cover: what <arcs_after> and the rest of the arc plan stays for later. Each chapter gets its goal, its opening hook, what it gives the reader (promise: a fight, a reveal, a power-up…) and its ending (the pull to the next one). Each scene gets a short title, a 2-to-3-sentence summary (who wants what, what stands in the way, what changes), its point-of-view character and its place, using the bible's names. If <author_note> is there, it wins.`}\nJSON: [{"title": "...", "goal": "...", "hook": "...", "promise": "...", "ending": "...", "beats": ["..."], "scenes": [{"title": "...", "summary": "...", "pov": "...", "place": "..."}]}]`,
      })
      const list = parseJSON<Outline[]>(reply)
      if (!list?.length) throw new Error(t('Claude’s reply could not be read. Try again.'))
      setOutline(list.filter(c => Array.isArray(c.scenes) && c.scenes.length))
      setOff(new Set())
    } catch (e) { useStore.getState().notify('error', (e as Error).message) }
    setBusy(false)
  }

  const generate = async () => {
    if (arc) return generateArc()
    setBusy(true)
    try {
      // The premise is kept with the book; the foundation and turning points come with it.
      if (premise.trim() !== (book.meta.summary ?? '').trim()) useStore.getState().updateMeta({ summary: premise.trim() })
      useStore.getState().updateMeta({ sceneMode: mode })
      const fresh = useStore.getState().book!
      const points = fresh.meta.structure.beats.length > 0
      const reply = await ask({ json: 'list',
        role: 'edit',
        system: fr
          ? 'Tu aides un romancier à bâtir le plan de son livre. Réponds uniquement en JSON valide, en français.'
          : 'You help a novelist build the outline of their book. Reply with valid JSON only.',
        message: `${grounding(fresh)}\n\n${planRules(fresh, mode)}\n\n${fr
          ? `Propose ${chapters} chapitres pour un livre d’environ ${words.toLocaleString('fr-FR')} mots. Chaque chapitre a son but immédiat (goal) et sa fin (ending : le tournant ou la question sur lesquels il se termine). Chaque scène a un titre court, un résumé de 2 à 3 phrases (qui veut quoi, ce qui l’en empêche, ce qui change à la fin), son personnage de point de vue et son lieu, avec les noms de la bible quand ils y sont. Pas encore d’étapes détaillées : elles viendront chapitre par chapitre.${points ? ' Place chaque tournant de <turning_points> dans le chapitre où il se produit, en respectant sa position (en % du livre) : ce chapitre reçoit "beat" avec le nom du tournant.' : ''}`
          : `Propose ${chapters} chapters for a book of about ${words.toLocaleString('en-US')} words. Each chapter gets its immediate goal (goal) and its ending (the turn or question it lands on). Each scene gets a short title, a 2-to-3-sentence summary (who wants what, what stands in the way, what changes by the end), its point-of-view character and its place, using the bible's names when they are there. No detailed beats yet: they come chapter by chapter.${points ? ' Place each turning point of <turning_points> in the chapter where it happens, at its position (% of the book): that chapter gets "beat" with the turning point\'s name.' : ''}`}\nJSON: [{"title": "...", "goal": "...", "ending": "...", "beat": "", "scenes": [{"title": "...", "summary": "...", "pov": "...", "place": "..."}]}]`,
      })
      const list = parseJSON<Outline[]>(reply)
      if (!list?.length) throw new Error(t('Claude’s reply could not be read. Try again.'))
      setOutline(list.filter(c => Array.isArray(c.scenes) && c.scenes.length))
      setOff(new Set())
    } catch (e) { useStore.getState().notify('error', (e as Error).message) }
    setBusy(false)
  }

  /**
   * An arc's chapters: the arc's own empty chapters are filled in order, the others are
   * made at the end of the arc (before the next one starts); a chapter already planned
   * is left alone. The beats each chapter lands are tied to it. One Ctrl+Z takes it all back.
   */
  const addArc = () => {
    if (!arc) return
    const st = useStore.getState()
    let made = 0, kept = 0
    const placed: Record<string, string> = {}
    st.groupChanges(t('Outline of the arc'), () => {
      outline.forEach((c, ci) => {
        const scenes = c.scenes.filter((_, si) => !off.has(`${ci}-${si}`))
        if (!scenes.length) return
        const now = useStore.getState().book!
        const a = arcsOf(now).find(x => x.id === arc.id)
        if (!a) return
        const at = a.start + from - 1 + ci
        const fields = (s: Outline['scenes'][number]) => {
          const pov = findEntrySlug(now, s.pov, ['character'])
          const place = findEntrySlug(now, s.place, ['place'])
          return { ...(pov ? { pov } : {}), ...(place ? { place } : {}) }
        }
        const plan = Object.fromEntries((['goal', 'hook', 'promise', 'ending'] as const).map(k => [k, String(c[k] ?? '').trim()]).filter(([, v]) => v))
        let id: string
        if (at < a.end) {
          const ch = now.chapters[at]
          if (!unplanned(ch)) { kept++; return }
          id = ch.id
          useStore.getState().updateChapter(id, { ...plan, ...(stockChapterTitle(ch.title) && c.title ? { title: String(c.title) } : {}) })
        } else {
          id = useStore.getState().addChapter(String(c.title ?? ''), { stay: true })
          if (a.end < useStore.getState().book!.chapters.length - 1) useStore.getState().moveChapter(id, a.end)
          useStore.getState().updateChapter(id, plan)
        }
        made++
        const ch = useStore.getState().book!.chapters.find(x => x.id === id)!
        // The chapter's first scene is empty (it was just made, or the chapter had nothing planned): it takes the first card.
        scenes.forEach((s, i) => {
          if (i === 0 && ch.scenes[0]) useStore.getState().updateScene(ch.scenes[0].id, { title: String(s.title ?? ''), note: noteOf(s), ...fields(s) })
          else {
            const sid = useStore.getState().addScene(id, String(s.title ?? ''), { stay: true, note: noteOf(s) })
            const f = fields(s)
            if (Object.keys(f).length) useStore.getState().updateScene(sid, f)
          }
        })
        for (const name of c.beats ?? []) placed[foldText(String(name))] = id
      })
      const meta = useStore.getState().book!.meta
      const p = meta.arcs?.[arc.id]
      if (p && Object.keys(placed).length) useStore.getState().updateMeta({ arcs: { ...meta.arcs, [arc.id]: { ...p, beats: p.beats.map(b => !b.sceneId && placed[foldText(b.name)] ? { ...b, sceneId: placed[foldText(b.name)] } : b) } } })
    })
    st.notify(kept ? 'warn' : 'ok', kept
      ? t('{n} chapters added to the arc; {k} already planned were left as they were.', { n: made, k: kept })
      : t('{n} chapters added to the arc. Next: detail each chapter in Plan → Outline.', { n: made }))
    useStore.setState({ view: 'plan', planTab: 'outline' })
    onClose()
  }

  const add = () => {
    if (arc) return addArc()
    const st = useStore.getState()
    let made = 0
    outline.forEach((c, ci) => {
      const scenes = c.scenes.filter((_, si) => !off.has(`${ci}-${si}`))
      if (!scenes.length) return
      made++
      // POV and place become the card's own fields when the bible knows them.
      const fields = (s: Outline['scenes'][number]) => {
        const pov = findEntrySlug(book, s.pov, ['character'])
        const place = findEntrySlug(book, s.place, ['place'])
        return { ...(pov ? { pov } : {}), ...(place ? { place } : {}) }
      }
      const put = (chapterId: string, s: Outline['scenes'][number]) => {
        const sid = useStore.getState().addScene(chapterId, String(s.title ?? ''), { stay: true, note: noteOf(s) })
        const f = fields(s)
        if (Object.keys(f).length) useStore.getState().updateScene(sid, f)
      }
      const plan = { ...(c.goal?.trim() ? { goal: c.goal.trim() } : {}), ...(c.ending?.trim() ? { ending: c.ending.trim() } : {}) }
      // A chapter that already has this title receives the scenes; otherwise a new chapter is made.
      const same = useStore.getState().book!.chapters.find(x => x.title.trim() && foldText(x.title) === foldText(String(c.title ?? '')))
      if (same) {
        scenes.forEach(s => put(same.id, s))
        if (!same.goal && !same.ending) useStore.getState().updateChapter(same.id, plan)
        return
      }
      const id = st.addChapter(String(c.title ?? ''), { stay: true })
      useStore.getState().updateChapter(id, plan)
      const chapter = useStore.getState().book!.chapters.find(x => x.id === id)!
      scenes.forEach((s, i) => {
        if (i === 0) useStore.getState().updateScene(chapter.scenes[0].id, { title: String(s.title ?? ''), note: noteOf(s), ...fields(s) })
        else put(id, s)
      })
    })
    const placed: Record<string, string> = {}
    outline.forEach(c => {
      if (!c.beat?.trim()) return
      const ch = useStore.getState().book!.chapters.find(x => foldText(x.title) === foldText(String(c.title ?? '')))
      if (ch?.scenes[0]) placed[foldText(c.beat)] = ch.scenes[0].id
    })
    if (Object.keys(placed).length) {
      const meta = useStore.getState().book!.meta
      useStore.getState().updateMeta({ structure: { ...meta.structure, beats: meta.structure.beats.map(b => placed[foldText(b.name)] ? { ...b, sceneId: placed[foldText(b.name)] } : b) } })
    }
    st.notify('ok', t('{n} chapters added to the plan. Next: Detail each chapter in Plan → Outline.', { n: made }))
    useStore.setState({ view: 'plan', planTab: 'outline' })
    onClose()
  }

  return (
    <Dialog wide title={arc ? t('Outline the arc “{title}”', { title: arc.title }) : t('Outline from a premise')} icon={ListTree} onClose={onClose}
      footer={<>
        <button type="button" className="sk-btn sk-btn-ghost" onClick={onClose}>{t('Close')}</button>
        {outline.length > 0 && <button type="button" className="sk-btn sk-btn-primary" onClick={add}>{t('Add to the plan')}</button>}
      </>}>
      <div className="pl-find">
        {arc && <span className="sk-hint">{t('Claude reads the arc’s plan and beats, the bible, the arcs before it (their summaries), its chapters already planned, the open threads and the arcs after it. A part of 10 to 15 chapters at a time gives the most specific chapters.')}</span>}
        <textarea className="sk-input" rows={arc ? 3 : 5} autoFocus value={premise} placeholder={arc ? t('Anything to stress for this part (optional): a tone, a scene you want, what to keep for later…') : t('Your premise: who, what they want, what stands in the way, how it might end…')} onChange={e => setPremise(e.target.value)} />
        <div className="pl-row" style={{ flexWrap: 'wrap' }}>
          {arc ? <>
            <label className="pl-row">{t('Chapters of the arc')}
              <input type="number" className="sk-input" style={{ width: '5rem' }} min={1} max={planned} value={from} onChange={e => { const v = Math.max(1, Math.min(planned, Number(e.target.value) || 1)); setFrom(v); if (to < v) setTo(v) }} aria-label={t('From')} />
              <span>–</span>
              <input type="number" className="sk-input" style={{ width: '5rem' }} min={from} max={Math.min(planned, from + 29)} value={to} onChange={e => setTo(Math.max(from, Math.min(planned, from + 29, Number(e.target.value) || from)))} aria-label={t('To')} />
              <span className="sk-hint">{t('of {n}', { n: planned })}</span>
            </label>
          </> : <>
            <label className="pl-row">{t('Chapters')}
              <input type="number" className="sk-input" style={{ width: '5rem' }} min={3} max={60} value={chapters} onChange={e => setChapters(Math.max(3, Math.min(60, Number(e.target.value) || 12)))} />
            </label>
            <label className="pl-row">{t('Book length')}
              <input type="number" className="sk-input" style={{ width: '7rem' }} min={10000} max={400000} step={5000} value={words} onChange={e => setWords(Math.max(10000, Math.min(400000, Number(e.target.value) || 90000)))} />
              {t('words')}
            </label>
          </>}
          <label className="pl-row">{t('Scenes per chapter')}
            <select className="sk-select" value={mode.kind} onChange={e => setMode(e.target.value === 'range' ? { kind: 'range', min: 1, max: 3 } : { kind: e.target.value as 'one' | 'auto' })}>
              <option value="one">{t('Mostly one')}</option>
              <option value="auto">{t('As each chapter needs')}</option>
              <option value="range">{t('Between…')}</option>
            </select>
            {mode.kind === 'range' && <>
              <input type="number" className="sk-input" style={{ width: '4rem' }} min={1} max={10} value={mode.min} onChange={e => setMode({ ...mode, min: Math.max(1, Math.min(mode.max, Number(e.target.value) || 1)) })} aria-label={t('At least')} />
              <span>–</span>
              <input type="number" className="sk-input" style={{ width: '4rem' }} min={1} max={10} value={mode.max} onChange={e => setMode({ ...mode, max: Math.max(mode.min, Math.min(10, Number(e.target.value) || mode.min)) })} aria-label={t('At most')} />
            </>}
          </label>
          <span className="pl-grow" />
          <button type="button" className="sk-btn sk-btn-primary" disabled={busy || (!arc && premise.trim().length < 20)} onClick={generate}>
            <Sparkles size={14} /> {busy ? t('Thinking…') : outline.length ? t('Again') : t('Propose an outline')}
          </button>
        </div>
        {emptyFoundation && !arc && (
          <div className="pl-row sk-hint pl-warn">
            <span className="pl-grow">{t('The story’s foundation is empty: Claude will invent the stakes, the antagonist and the rules of the world. Fill it first in Plan → The story, or let Claude ask you questions.')}</span>
            <button type="button" className="sk-btn sk-btn-sm" onClick={() => { onClose(); useStore.setState({ view: 'plan', planTab: 'outline' }); interviewFoundation() }}>{t('Ask me questions')}</button>
          </div>
        )}
        <span className="sk-hint">{arc
          ? t('Untick the scenes you don’t want. The arc’s empty chapters are filled in order, the others are added at the end of the arc, and each beat is tied to its chapter. A chapter already planned is left as it is. One Ctrl+Z takes it all back.')
          : t('Untick the scenes you don’t want. Chapters are added after yours; a chapter with the same title as one of yours receives its scenes. Nothing you wrote is changed. Then detail each chapter in Plan → Outline.')}</span>
        <div className="pl-find-list">
          {outline.map((c, i) => (
            <div key={i} className="pl-outline-ch">
              <b>{(arc ? from : 1) + i}. {c.title}</b>{[c.beat, ...(c.beats ?? [])].filter(Boolean).map(x => <span key={String(x)} className="sk-badge pl-ol-beatbadge">{x}</span>)}
              {(c.goal || c.ending || c.hook) && <span className="sk-hint">{[c.hook && `${t('Opening hook')} : ${c.hook}`, c.goal && `${t('Goal')} : ${c.goal}`, c.ending && `${t('Ending')} : ${c.ending}`].filter(Boolean).join(' · ')}</span>}
              {c.scenes.map((s, j) => (
                <label key={j} className="pl-outline-sc pl-row pl-check-label">
                  <input type="checkbox" className="sk-check" checked={!off.has(`${i}-${j}`)} onChange={() => toggle(`${i}-${j}`)} />
                  <span><span>{s.title}</span> <span className="sk-hint">{[s.pov, s.place].filter(Boolean).join(' · ')}{s.pov || s.place ? ' — ' : ''}{noteOf(s)}</span></span>
                </label>
              ))}
            </div>
          ))}
        </div>
      </div>
    </Dialog>
  )
}
