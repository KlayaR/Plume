// The thin bar at the bottom of the room: the three spaces in the middle; on
// the left the book (or, in the Manuscript, its counters and goals); on the
// right your plan's usage, the Claude status, a "more" menu and Settings.
// The manuscript's own controls (Write / Review and the View menu) live in a
// toolbar above the page: ManuscriptToolbar.
import { useEffect, useRef, useState } from 'react'
import { Bot, Camera, ChevronDown, ChevronsRight, CircleHelp, Keyboard, PanelRight, ChevronLeft, Compass, Ellipsis, FileOutput, NotebookPen, Search, Settings } from 'lucide-react'
import { SettingRow } from '../studio-kit/shell.js'
import ManuscriptOptions from './ManuscriptOptions'
import GoalsPanel from './GoalsPanel'
import { findScene, useStore, type Scope, type View } from '../store'
import { useAI, writeChapter } from '../editor/actions'
import { openEdit } from '../edit'
import { toggleDraft, useDraft } from '../editor/draft'
import { toggleScratch, useScratch } from '../scratch'
import { bookCounts, feuillets, sceneCounts } from '../lib/stats'
import { numLocale, useT } from '../i18n'
import { bufferOf, isSerial, serialOf } from '../lib/serial'

const scopes: [Scope, string, string][] = [
  ['scene', 'Scene', 'Show the current scene only'],
  ['chapter', 'Chapter', 'Show the whole chapter'],
  ['book', 'Book', 'Show the whole book, chapter after chapter'],
]
/** The scratch pad, and how many captured lines wait in its inbox. */
function ScratchButton() {
  const t = useT()
  const open = useScratch(s => s.open)
  const waiting = useScratch(s => s.items.filter(i => i.inbox).length)
  return (
    <button type="button" className={`pl-quiet pl-row ${open ? 'pl-on' : ''}`} aria-pressed={open} title={`${t('Scratch pad')} (Ctrl+J)`} aria-label={t('Scratch pad')} onClick={toggleScratch}>
      <NotebookPen size={15} />{waiting > 0 && <b className="pl-scratch-waiting">{waiting}</b>}
    </button>
  )
}

const pct = (x: number) => `${Math.round(x * 100)} %`
const resets = (at: number) => new Date(at * 1000).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })

export default function BottomBar() {
  const book = useStore(s => s.book)!
  const view = useStore(s => s.view)
  const sceneId = useStore(s => s.sceneId)
  const exe = useStore(s => s.claudeExe)
  const usage = useStore(s => s.usage)
  const day = useStore(s => s.day)
  const limits = useStore(s => s.limits)
  const lastBackend = useStore(s => s.lastBackend)
  const saving = useStore(s => s.saving)
  const saveError = useStore(s => s.saveError)
  const running = useAI(s => s.running)
  const t = useT()
  const st = useStore.getState
  const n = (x: number, d = 0) => x.toLocaleString(numLocale(), { maximumFractionDigits: d })

  const scene = findScene(book, sceneId)?.scene
  const { words, signs } = bookCounts(book.chapters)
  const here = scene ? sceneCounts(scene) : null
  const tabs: [View, string][] = [['bible', 'Bible'], ['plan', 'Plan'], ['manuscript', 'Manuscript']]
  // Editing is the Manuscript with the editor's panel and its highlights: the same text, read instead of written.
  const editing = useStore(s => s.prefs.mode === 'review')
  const claude = exe === undefined ? 'Looking for claude…' : exe === null ? 'claude not found' : running ? 'Writing…' : 'claude ready'
  const usageTip = [
    t(claude),
    usage ? `${t('Last')} : ${n(usage.input + usage.cacheWrite)} ${t('new')} · ${n(usage.cacheRead)} ${t('cached')} · ${n(usage.output)} ${t('out')}` : '',
    day.calls ? t('Today: {input} new, {cached} cached, {output} out', { input: n(day.input), cached: n(day.cached), output: n(day.output) }) + ` (${day.calls} ${t('calls')})` : '',
  ].filter(Boolean).join('\n')
  const hot = (limits?.fiveHour?.used ?? 0) >= 0.8 || (limits?.week?.used ?? 0) >= 0.8

  return (
    <footer className="pl-bar">
      <div className="pl-bar-left">
        {view !== 'manuscript' ? (
          <>
            <button type="button" className="pl-quiet" onClick={() => st().close()} title={t('Switch book')}><ChevronLeft size={15} /></button>
            <span className="pl-bar-title">{book.meta.title}</span>
          </>
        ) : (
          <>
            {here && <span className="pl-count" title={t('Signs: characters including spaces, as French publishers count') + ` : ${n(here.signs)}`}><b>{n(here.words)}</b> {t('words')}</span>}
            <span className="pl-count pl-hide-sm" title={`${n(signs)} ${t('signs')} · ${t('A feuillet is 1,500 signs')}`}>{t('Book')} <b>{n(words)}</b> · <b>{n(feuillets(signs), 1)}</b> {t('feuillets')}</span>
            <GoalsPanel />
            {isSerial(book) && <BufferChip />}
          </>
        )}
      </div>

      <nav className="pl-seg pl-seg-main" aria-label={t('Spaces')}>
        {tabs.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={view === id && !(id === 'manuscript' && editing)} onClick={() => { if (st().prefs.dual === id) st().setPrefs({ dual: view }); if (id === 'manuscript') st().setPrefs({ mode: 'write' }); st().setView(id) }}>{t(label)}</button>
        ))}
        <button type="button" aria-pressed={view === 'manuscript' && editing} title={t('The text with everything the reports flag, highlighted; the editor’s panel on the right')} onClick={() => { if (st().prefs.dual === 'manuscript') st().setPrefs({ dual: view }); st().setPrefs({ mode: 'review' }); st().setView('manuscript') }}>{t('Editing')}</button>
      </nav>

      <div className="pl-bar-right">
        {limits && (limits.fiveHour || limits.week) && (
          <span className={`pl-count ${hot ? 'pl-warn' : ''}`} title={[limits.fiveHour ? `${t('5 h')} : ${t('Resets {when}', { when: resets(limits.fiveHour.resetsAt) })}` : '', limits.week ? `${t('Week')} : ${t('Resets {when}', { when: resets(limits.week.resetsAt) })}` : ''].filter(Boolean).join('\n')}>
            {limits.fiveHour && <>{t('5 h')} <b>{pct(limits.fiveHour.used)}</b></>}
            {limits.fiveHour && limits.week && ' · '}
            {limits.week && <>{t('Week')} <b>{pct(limits.week.used)}</b></>}
          </span>
        )}
        {saving === 'error'
          ? <button type="button" className="pl-saved pl-saved-error" title={saveError} onClick={() => useStore.getState().retrySave()}>{t('Not saved: retry')}</button>
          : <span className={`pl-saved pl-saved-${saving}`} title={t('Every change is written to your book folder as you type')}>{saving === 'saving' ? t('Saving…') : t('Saved')}</span>}
        {lastBackend?.kind === 'openrouter' && <span className="pl-count" title={t('Answered by {name} on OpenRouter', { name: lastBackend.name })}>OpenRouter</span>}
        <span className={`pl-dot ${exe === null ? 'pl-dot-off' : running ? 'pl-dot-busy' : ''}`} title={usageTip} aria-label={t(claude)} />
        <ScratchButton />
        <DualMenu />
        <MoreMenu />
        <button type="button" className="pl-quiet" onClick={() => useStore.setState({ showSettings: true })} title={t('Settings') + ' (Ctrl+,)'}><Settings size={15} /></button>
      </div>
    </footer>
  )
}

/** Web novels: how many chapters are written ahead, and until when they last; opens Plan → Release. */
function BufferChip() {
  const book = useStore(s => s.book)!
  const t = useT()
  const buf = bufferOf(book)
  const low = buf.ready.length < serialOf(book).days.length
  const until = buf.until ? buf.until.toLocaleDateString(numLocale(), { weekday: 'short', day: 'numeric', month: 'short' }) : ''
  return (
    <button type="button" className={`pl-quiet pl-count ${low ? 'pl-warn' : ''}`} onClick={() => useStore.setState({ view: 'plan', planTab: 'release' })}
      title={until ? t('The buffer lasts until {day}', { day: until }) : t('No written chapter waiting')}>
      {t('Buffer')} <b>{buf.ready.length}</b>
    </button>
  )
}

/** Closes a popover on an outside click or Escape. */
function usePopover() {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('mousedown', onDown); window.removeEventListener('keydown', onKey) }
  }, [open])
  return { open, setOpen, box }
}

/** A second view beside the main one. */
function DualMenu() {
  const { open, setOpen, box } = usePopover()
  const view = useStore(s => s.view)
  const dual = useStore(s => s.prefs.dual)
  const t = useT()
  const pick = (v: View | null) => { setOpen(false); useStore.getState().setPrefs({ dual: v }) }
  const names: Record<View, string> = { bible: 'Bible', plan: 'Plan', manuscript: 'Manuscript' }
  return (
    <span className="pl-aa" ref={box}>
      <button type="button" className={`pl-quiet ${dual && dual !== view ? 'pl-on' : ''}`} aria-expanded={open} onClick={() => setOpen(o => !o)} title={t('Show a second view beside this one')}><PanelRight size={15} /></button>
      {open && (
        <div className="pl-pop pl-menu" role="menu">
          {(['bible', 'plan', 'manuscript'] as View[]).filter(v => v !== view).map(v => (
            <button key={v} type="button" role="menuitem" className="pl-menuitem" onClick={() => pick(v)}>{dual === v ? '✓ ' : ''}{t('{name} beside', { name: t(names[v]) })}</button>
          ))}
          {dual && <button type="button" role="menuitem" className="pl-menuitem" onClick={() => pick(null)}>{t('One view only')}</button>}
        </div>
      )}
    </span>
  )
}

/** The rarer things about the whole book: agent tasks, export, the tour. */
function MoreMenu() {
  const { open, setOpen, box } = usePopover()
  const t = useT()
  const go = (f: () => void) => () => { setOpen(false); f() }
  return (
    <span className="pl-aa" ref={box}>
      <button type="button" className="pl-quiet" aria-expanded={open} onClick={() => setOpen(o => !o)} title={t('More')}><Ellipsis size={16} /></button>
      {open && (
        <div className="pl-pop pl-menu" role="menu">
          <button type="button" role="menuitem" className="pl-menuitem" onClick={go(() => useStore.setState({ dialog: 'help' }))}><CircleHelp size={15} /> {t('Help')} (F1)</button>
          <button type="button" role="menuitem" className="pl-menuitem" onClick={go(() => useStore.setState({ dialog: 'agents' }))}><Bot size={15} /> {t('Agent tasks')}</button>
          <button type="button" role="menuitem" className="pl-menuitem" onClick={go(() => useStore.setState({ dialog: 'snapshots' }))}><Camera size={15} /> {t('Snapshots')}</button>
          <button type="button" role="menuitem" className="pl-menuitem" onClick={go(() => useStore.setState({ dialog: 'export' }))}><FileOutput size={15} /> {t('Export…')}</button>
          <button type="button" role="menuitem" className="pl-menuitem" onClick={go(() => useStore.setState({ dialog: 'shortcuts' }))}><Keyboard size={15} /> {t('Keyboard shortcuts')}</button>
          <button type="button" role="menuitem" className="pl-menuitem" onClick={go(() => useStore.setState({ dialog: 'tour' }))}><Compass size={15} /> {t('Quick tour')}</button>
        </div>
      )}
    </span>
  )
}

/** Above the page, in the Manuscript only: how to write and how to see the book. */
/** Book › Chapter › Scene, at the left of the toolbar; the arrows go to the previous and next scene. */
function Crumbs() {
  const book = useStore(s => s.book)!
  const sceneId = useStore(s => s.sceneId)
  const t = useT()
  const found = findScene(book, sceneId)
  if (!found) return null
  const all = book.chapters.flatMap(c => c.scenes)
  const i = all.findIndex(s => s.id === sceneId)
  const go = (d: number) => { const s = all[i + d]; if (s) useStore.getState().selectScene(s.id) }
  return (
    <span className="pl-crumbs" aria-label={t('Where you are')}>
      <button type="button" className="pl-quiet" disabled={i <= 0} onClick={() => go(-1)} title={t('Previous scene') + ' (Ctrl+PageUp)'}>‹</button>
      <span className="pl-crumb-book">{book.meta.title}</span>
      <span className="pl-crumb-sep">›</span>
      <span>{found.label}{found.chapter.title && found.chapter.title !== found.label ? ` · ${found.chapter.title}` : ''}</span>
      <span className="pl-crumb-sep">›</span>
      <span className="pl-crumb-scene">{found.scene.title}</span>
      <button type="button" className="pl-quiet" disabled={i >= all.length - 1} onClick={() => go(1)} title={t('Next scene') + ' (Ctrl+PageDown)'}>›</button>
    </span>
  )
}

/** The chapter you are in: Claude writes what its plan holds and is not written yet, and edits what is. */
function ChapterTools() {
  const book = useStore(s => s.book)
  const sceneId = useStore(s => s.sceneId)
  const running = useAI(s => s.running)
  const t = useT()
  const c = findScene(book, sceneId)?.chapter
  if (!c) return null
  const toWrite = c.scenes.some(s => !s.text.trim() && (s.note?.trim() || s.beats?.length))
  const written = c.scenes.some(s => s.text.trim())
  return (
    <>
      {toWrite && <button type="button" className="sk-btn sk-btn-sm" disabled={!!running} title={t('Claude writes every planned scene of this chapter that has no text yet, from its card and the bible. A snapshot is taken first.')} onClick={() => writeChapter(c.id)}>{running === 'chapter' ? t('Writing…') : t('Write the chapter')}</button>}
      {written && <button type="button" className="sk-btn sk-btn-sm" title={t('An editor’s read of this chapter: what is wrong, with the exact words, and the fixes')} onClick={() => openEdit(c.id)}>{t('Edit the chapter')}</button>}
    </>
  )
}

export function ManuscriptToolbar() {
  const prefs = useStore(s => s.prefs)
  const drafting = useDraft(s => s.on)
  const st = useStore.getState
  const t = useT()
  return (
    <div className="pl-toolbar" role="toolbar" aria-label={t('Manuscript')}>
      <Crumbs />
      <ViewSwitch />
      <ViewMenu />
      <ChapterTools />
      {!prefs.simple && <button type="button" className="pl-quiet pl-splitbtn" aria-pressed={drafting} onMouseDown={e => e.preventDefault()} onClick={toggleDraft} title={t('Draft mode: write forward only, no going back')}><ChevronsRight size={15} /></button>}
      <button type="button" className="pl-quiet" onClick={() => useStore.setState({ dialog: 'find' })} title={t('Find and replace in the book') + ' (Ctrl+Shift+F)'}><Search size={15} /></button>
    </div>
  )
}

/** Sheet or Page, one click away in the toolbar. */
function ViewSwitch() {
  const page = useStore(s => s.prefs.page)
  const set = useStore(s => s.setPrefs)
  const t = useT()
  return (
    <div className="sk-segmented pl-viewswitch" role="group" aria-label={t('View')}>
      <button type="button" aria-pressed={!page} onClick={() => set({ page: false })} title={t('A wide page, for writing')}>{t('Sheet')}</button>
      <button type="button" aria-pressed={page} onClick={() => set({ page: true })} title={t('As a printed book (read-only)')}>{t('Page')}</button>
    </div>
  )
}

/** The View menu: how much of the book, and the manuscript's look, applied live. Its button says what is showing. */
function ViewMenu() {
  const { open, setOpen, box } = usePopover()
  const scope = useStore(s => s.prefs.scope)
  const set = useStore(s => s.setPrefs)
  const t = useT()
  const scopeName = scopes.find(([id]) => id === scope)![1]
  return (
    <span className="pl-aa" ref={box}>
      <button type="button" className="pl-viewbtn" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(o => !o)} title={t('View: how much of the book, font and paper')}>
        {t(scopeName)} <ChevronDown size={13} />
      </button>
      {open && (
        <div className="pl-pop pl-pop-down" role="dialog" aria-label={t('View')}>
          <SettingRow label={t('Show')}>
            <div className="sk-segmented" role="group" aria-label={t('Show')}>
              {scopes.map(([id, label, tip]) => (
                <button key={id} type="button" aria-pressed={scope === id} onClick={() => set({ scope: id })} title={t(tip)}>{t(label)}</button>
              ))}
            </div>
          </SettingRow>
          <ManuscriptOptions />
          <button type="button" className="sk-btn sk-btn-ghost sk-btn-sm pl-pop-more"
            onClick={() => { setOpen(false); useStore.setState({ showSettings: true }) }}>{t('More in Settings…')}</button>
        </div>
      )}
    </span>
  )
}
