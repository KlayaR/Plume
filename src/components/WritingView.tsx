// Manuscript: the scene on a sheet of paper in the middle of the room. The
// chapters slide in from the left edge and the AI panel (or Review) from the
// right, on hover, or stay open when pinned.
import { useEffect, useRef, useState } from 'react'
import { ask } from '@tauri-apps/plugin-dialog'
import { ChevronLeft, ChevronRight, FilePlus2, FolderPlus, GripVertical, Lock, Pin, PinOff, Trash2 } from 'lucide-react'
import { isLocked, isSerial } from '../lib/serial'
import { findScene, useStore } from '../store'
import type { Chapter, Entry, Scene, SceneStatus } from '../lib/types'
import { sceneCounts, scenePlaceholders } from '../lib/stats'
import { allowedKinds, chapterLabels } from '../lib/chapters'
import Editor from '../editor/Editor'
import { accept, acceptToEdit, discard, getEditorView, proposalReplaces, proposalToChanges, retry, syncProposalState, useAI } from '../editor/actions'
import { acceptAllChanges, nextChange, rejectAllChanges } from '../editor/marks'
import { leaveDraft, useDraft } from '../editor/draft'
import ContextPanel from './ContextPanel'
import ReviewPanel from './ReviewPanel'
import BookView, { Inline } from './BookView'
import Unwritten from './Unwritten'
import { hasPlan } from '../lib/outline'
import ChatPanel, { ResizeHandle } from './ChatPanel'
import { ManuscriptToolbar } from './BottomBar'
import NotesPanel from './NotesPanel'
import CritiquePanel from './CritiquePanel'
import { useChat } from '../chat'
import { useT } from '../i18n'
import { showMenu } from '../contextMenu'
import { chapterMenu, newThingsMenu, sceneMenu } from '../menus'

/** True while the window leaves too little room for the page between pinned panes. */
function useNarrow(panes: number) {
  const [width, setWidth] = useState(() => window.innerWidth)
  useEffect(() => {
    const on = () => setWidth(window.innerWidth)
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return width - panes < 520
}

export default function WritingView() {
  const book = useStore(s => s.book)!
  const sceneId = useStore(s => s.sceneId)
  const prefs = useStore(s => s.prefs)
  const hasProposal = useAI(s => s.hasProposal)
  const changes = useAI(s => s.changes)
  const running = useAI(s => s.running)
  const drafting = useDraft(s => s.on)
  const chatting = useChat(s => s.streaming !== null)
  // A new proposal opens the Assistant tab, where its buttons are.
  useEffect(() => { if (hasProposal && useStore.getState().prefs.rightTab !== 'write') useStore.getState().setPrefs({ rightTab: 'write' }) }, [hasProposal])
  const [hoverL, setHoverL] = useState(false)
  const [hoverR, setHoverR] = useState(false)
  const t = useT()
  const found = findScene(book, sceneId)
  // In a narrow window the panes slide over the page instead of squeezing it.
  const narrow = useNarrow((prefs.pinLeft ? prefs.paneL : 0) + (prefs.pinRight ? prefs.paneR : 0))
  const pinL = prefs.pinLeft && !narrow, pinR = prefs.pinRight && !narrow
  const openL = pinL || hoverL
  // The AI panel also comes out on its own while a reply streams or waits for a decision.
  const openR = pinR || hoverR || hasProposal || !!running || chatting
  const setPrefs = useStore.getState().setPrefs
  // A new view only when what's shown changes: in the whole book, moving between chapters keeps it.
  const viewKey = !found ? '' : prefs.scope === 'book' ? 'book' : prefs.scope === 'scene' ? found.scene.id : found.chapter.id

  return (
    <div className="pl-manuscript" data-pin-left={pinL} data-pin-right={pinR}>
      <ManuscriptToolbar />
      {hasProposal && (
        <div className="pl-propbar" role="group" aria-label={t('Proposal')}>
          <span>{running === 'review' ? t('Claude is reading it over…') : running ? t('Claude is writing…') : t('Proposal')}</span>
          <button type="button" className="sk-btn sk-btn-sm sk-btn-primary" disabled={!!running} onClick={() => accept()}>{t('Accept')} <kbd>Tab</kbd></button>
          {proposalReplaces()
            ? <button type="button" className="sk-btn sk-btn-sm" disabled={!!running} onClick={proposalToChanges} title={t('Puts each change in the text, to accept or reject one by one')}>{t('Change by change')}</button>
            : <button type="button" className="sk-btn sk-btn-sm" disabled={!!running} onClick={proposalToChanges} title={t('Puts each paragraph in the text, to accept or reject one by one')}>{t('By paragraph')}</button>}
          <button type="button" className="sk-btn sk-btn-sm" disabled={!!running} onClick={acceptToEdit} title={t('Accepts it and puts the cursor at its start, to change it in the text')}>{t('Edit')}</button>
          <button type="button" className="sk-btn sk-btn-sm" disabled={!!running} onClick={() => retry()}>{t('Retry')}</button>
          <button type="button" className="sk-btn sk-btn-sm sk-btn-ghost" onClick={() => discard()}>{t('Discard')} <kbd>Esc</kbd></button>
        </div>
      )}
      {changes > 0 && !hasProposal && (
        <div className="pl-propbar" role="group" aria-label={t('Changes')}>
          <span>{t(changes === 1 ? '1 change waiting' : '{n} changes waiting', { n: changes })}</span>
          <button type="button" className="sk-btn sk-btn-sm" onMouseDown={e => e.preventDefault()} onClick={() => { const v = getEditorView(); if (v) nextChange(v) }}>{t('Next')} <kbd>F8</kbd></button>
          <button type="button" className="sk-btn sk-btn-sm sk-btn-primary" onMouseDown={e => e.preventDefault()} onClick={() => { const v = getEditorView(); if (v) { acceptAllChanges(v); syncProposalState() } }}>{t('Accept all')}</button>
          <button type="button" className="sk-btn sk-btn-sm sk-btn-ghost" onMouseDown={e => e.preventDefault()} onClick={() => { const v = getEditorView(); if (v) { rejectAllChanges(v); syncProposalState() } }}>{t('Reject all')}</button>
        </div>
      )}
      {drafting && !hasProposal && (
        <div className="pl-propbar pl-draftbar" role="group" aria-label={t('Draft mode')}>
          <span>{t('Draft mode: the text only goes forward.')}</span>
          <button type="button" className="sk-btn sk-btn-sm sk-btn-ghost" onClick={leaveDraft}>{t('Leave')} <kbd>Esc</kbd></button>
        </div>
      )}
      <div className="pl-scroll">
        {found ? (prefs.page ? <BookView key={viewKey} /> : <Sheet key={viewKey} />) :<div className="sk-empty" style={{ paddingTop: 80 }}>{t('Pick or add a scene on the left.')}</div>}
      </div>

      {!pinL && <div className="pl-hotzone pl-hotzone-left" onMouseEnter={() => setHoverL(true)} />}
      {!openL && <button type="button" className="pl-panehandle pl-panehandle-left" aria-label={t('Chapters and scenes')} title={t('Chapters and scenes')} onClick={() => setHoverL(true)} onMouseEnter={() => setHoverL(true)}><ChevronRight size={14} /></button>}
      <aside className="pl-pane pl-pane-left" data-open={openL} data-pinned={pinL} onMouseLeave={() => setHoverL(false)} aria-label={t('Chapters and scenes')}>
        <ResizeHandle side="left" />
        <div className="pl-pane-head pl-pane-book">
          <button type="button" className="pl-quiet pl-backshelf" onClick={() => useStore.getState().close()} title={t('Switch book')}>
            <ChevronLeft size={15} /><span className="pl-pane-booktitle">{book.meta.title}</span>
          </button>
          <button type="button" className="pl-quiet pl-pin" aria-pressed={prefs.pinLeft} onClick={() => setPrefs({ pinLeft: !prefs.pinLeft })} title={t(prefs.pinLeft ? 'Unpin' : 'Pin open')}>
            {prefs.pinLeft ? <PinOff size={14} /> : <Pin size={14} />}
          </button>
        </div>
        <div className="pl-pane-body"><SceneTree /></div>
      </aside>

      {found && (
        <>
          {!pinR && <div className="pl-hotzone pl-hotzone-right" onMouseEnter={() => setHoverR(true)} />}
          {!openR && <button type="button" className="pl-panehandle pl-panehandle-right" aria-label={t(prefs.mode === 'review' ? 'Review' : 'Assistant')} title={t(prefs.mode === 'review' ? 'Review' : 'Assistant')} onClick={() => setHoverR(true)} onMouseEnter={() => setHoverR(true)}><ChevronLeft size={14} /></button>}
          <aside className="pl-pane pl-pane-right" data-open={openR} data-pinned={pinR} onMouseLeave={() => setHoverR(false)}>
            <ResizeHandle side="right" />
            <PaneHead title={prefs.mode === 'review' ? t('Review') : (
              <span className="pl-switch pl-panetabs" role="group" aria-label="Claude">
                <button type="button" aria-pressed={prefs.rightTab === 'write'} onClick={() => setPrefs({ rightTab: 'write' })}>{t('Assistant')}</button>
                <button type="button" aria-pressed={prefs.rightTab === 'chat'} onClick={() => setPrefs({ rightTab: 'chat' })}>{t('Chat')}</button>
                <button type="button" aria-pressed={prefs.rightTab === 'notes'} onClick={() => setPrefs({ rightTab: 'notes' })}>{t('Margin')}</button>
                <button type="button" aria-pressed={prefs.rightTab === 'critique'} onClick={() => setPrefs({ rightTab: 'critique' })} title={t('A critic reads this chapter')}>{t('Critique')}</button>
              </span>
            )} pinned={prefs.pinRight} onPin={() => setPrefs({ pinRight: !prefs.pinRight })} />
            <div className="pl-pane-body pl-pane-grow">
              {prefs.mode === 'review' ? <ReviewPanel /> : prefs.rightTab === 'chat' ? <ChatPanel /> : prefs.rightTab === 'notes' ? <NotesPanel /> : prefs.rightTab === 'critique' ? <CritiquePanel /> : <ContextPanel key={found.scene.id} />}
            </div>
          </aside>
        </>
      )}
    </div>
  )
}

function PaneHead({ title, pinned, onPin }: { title: React.ReactNode; pinned: boolean; onPin: () => void }) {
  const t = useT()
  return (
    <div className="pl-pane-head">
      {typeof title === 'string' ? <span className="pl-label">{title}</span> : title}
      <button type="button" className="pl-quiet pl-pin" aria-pressed={pinned} onClick={onPin} title={t(pinned ? 'Unpin' : 'Pin open')}>
        {pinned ? <PinOff size={14} /> : <Pin size={14} />}
      </button>
    </div>
  )
}

/** On NEO's sheet: the scene, the chapter or the whole book, every scene editable, separated by * * *. */
function Sheet() {
  const book = useStore(s => s.book)!
  const sceneId = useStore(s => s.sceneId)
  const prefs = useStore(s => s.prefs)
  const update = useStore(s => s.updateScene)
  const unlocked = useStore(s => s.unlocked)
  const t = useT()
  const { chapter, scene: current } = findScene(book, sceneId)!
  const labels = chapterLabels(book.chapters, book.meta.language)
  const characters = book.entries.filter(e => e.type === 'character').sort((a, b) => a.name.localeCompare(b.name))
  const chapters = prefs.scope === 'book' ? book.chapters : [chapter]

  return (
    <div className={`pl-desk pl-paper-${prefs.paper}`}>
      <div className={`pl-sheet pl-sheet-free ${prefs.justify ? 'pl-justify' : ''}`}>
        {chapters.map(c => {
          const label = labels[book.chapters.indexOf(c)].label
          const scenes = prefs.scope === 'scene' ? [current] : c.scenes
          return (
            <div key={c.id} className="pl-sheet-chapter">
              <div className="pl-head">
                <div className="pl-head-chapter">{label}{c.title && c.title !== label ? ` · ${c.title}` : ''}</div>
              </div>
              {isLocked(c, unlocked) && (
                <div className="pl-locked" role="note">
                  <Lock size={13} />
                  <span className="pl-grow">{t('Published on {day}: readers have read it, so it is canon and read-only.', { day: c.published! })}</span>
                  <button type="button" className="sk-btn sk-btn-ghost sk-btn-sm" onClick={() => useStore.getState().unlock(c.id)}>{t('Edit anyway')}</button>
                </div>
              )}
              {scenes.map(scene => <SheetScene key={scene.id} scene={scene} first={c.scenes[0]?.id === scene.id} solo={scenes.length === 1} characters={characters} update={update} t={t} active={scene.id === sceneId} />)}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function SheetScene({ scene, first, solo, active, characters, update, t }: {
  scene: Scene; first: boolean; solo: boolean; active: boolean; characters: Entry[]
  update: (id: string, patch: Partial<Scene>) => void; t: ReturnType<typeof useT>
}) {
  const prefs = useStore(s => s.prefs)
  const places = useStore(s => s.book!.entries.filter(e => e.type === 'place'))
  // What the plan says stays in sight while the first words go in, until you leave the scene.
  const started = useRef(false)
  if (!scene.text.trim()) started.current = true
  else if (!active) started.current = false
  // POV, time, place and status: the current scene's only, and none in the whole book.
  const details = prefs.scope !== 'book' && (prefs.showPov || prefs.showStatus || prefs.showWhere)
  return (
          <section className={`pl-scene-block ${first ? 'pl-dropcap' : ''} ${active ? 'pl-scene-active' : ''}`}>
            {!first && !solo && <div className="pl-break" aria-label={t('Scene break')}>* * *</div>}
            {(prefs.showSceneTitle || details) && (
              <div className="pl-scene-head">
                {prefs.showSceneTitle && <input data-lt className="pl-head-scene" value={scene.title} onChange={e => update(scene.id, { title: e.target.value })} aria-label={t('Scene title')} />}
                {details && (
                  <div className={`pl-head-meta ${active ? '' : 'pl-head-meta-idle'}`}>
                    {prefs.showPov && (
                      <select value={scene.pov ?? ''} onChange={e => update(scene.id, { pov: e.target.value || null })} aria-label={t('POV')} title={t('POV')}>
                        <option value="">{t('POV')} : {t('None')}</option>
                        {characters.map(c => <option key={c.slug} value={c.slug}>{t('POV')} : {c.name}</option>)}
                      </select>
                    )}
                    {prefs.showWhere && (
                      <>
                        <input className="pl-head-time" value={scene.time ?? ''} placeholder={t('Story time')} title={t('Story time')} onChange={e => update(scene.id, { time: e.target.value || undefined })} />
                        <select value={scene.place ?? ''} onChange={e => update(scene.id, { place: e.target.value || null })} aria-label={t('Place')} title={t('Place')}>
                          <option value="">{t('Place')} : {t('None')}</option>
                          {places.map(p => <option key={p.slug} value={p.slug}>{t('Place')} : {p.name}</option>)}
                        </select>
                      </>
                    )}
                    {prefs.showStatus && (
                      <select value={scene.status} onChange={e => update(scene.id, { status: e.target.value as SceneStatus })} aria-label={t('Status')} title={t('Status')}>
                        <option value="draft">{t('Draft')}</option><option value="revised">{t('Revised')}</option><option value="done">{t('Done')}</option>
                      </select>
                    )}
                  </div>
                )}
              </div>
            )}
            {/* The plan card's note, in grey, above a scene that already has text (an empty scene shows it in place of the text). */}
            {scene.note?.trim() && scene.text.trim() && <div className="pl-scene-note" title={t('Card note (Plan)')}>{scene.note.trim()}</div>}
            {started.current && hasPlan(scene) && <Unwritten scene={scene} named={!prefs.showSceneTitle} />}
            <LazyEditor scene={scene} active={active} />
          </section>
  )
}

const KIND_NAMES = { chapter: 'Numbered chapter', prologue: 'Prologue', epilogue: 'Epilogue' }

function SceneTree() {
  const book = useStore(s => s.book)!
  const sceneId = useStore(s => s.sceneId)
  const st = useStore.getState
  const [drag, setDrag] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const t = useT()
  const fr = book.meta.language === 'fr'
  const labels = chapterLabels(book.chapters, book.meta.language)

  const drop = (chapter: Chapter, index: number) => {
    if (drag) st().moveScene(drag, chapter.id, index)
    setDrag(null); setOver(null)
  }
  const remove = async (id: string, title: string) => {
    if (await ask(t('Move "{title}" to the book\'s trash folder?', { title }), { title: t('Remove scene'), kind: 'warning' })) st().removeScene(id)
  }
  const serial = isSerial(book)
  const cycleKind = (c: Chapter, i: number) => {
    const kinds = allowedKinds(i, book.chapters.length, serial)
    if (kinds.length < 2) return
    st().updateChapter(c.id, { kind: kinds[(kinds.indexOf(c.kind) + 1) % kinds.length] })
  }

  return (
    <nav className="pl-tree" onContextMenu={e => { if (e.target === e.currentTarget) showMenu(e, newThingsMenu()) }}>
      {book.chapters.map((c, ci) => {
        const kinds = allowedKinds(ci, book.chapters.length, serial)
        return (
          <div key={c.id} className="pl-chapter">
            {serial && c.part?.trim() && <div className="pl-tree-group">{c.part}</div>}
            {serial && c.arc?.trim() && <div className="pl-tree-group pl-tree-arc">{c.arc}</div>}
            <div
              className={`pl-chapter-head ${over === c.id ? 'pl-over' : ''}`}
              onContextMenu={e => showMenu(e, chapterMenu(c.id))}
              onDragOver={e => { e.preventDefault(); setOver(c.id) }}
              onDragLeave={() => setOver(null)}
              onDrop={() => drop(c, c.scenes.length)}
            >
              <button type="button" className={`pl-chapter-num ${c.kind !== 'chapter' ? 'pl-kind' : ''}`} disabled={kinds.length < 2}
                title={kinds.length < 2 ? labels[ci].label : t('{kind}: click to switch ({kinds})', { kind: t(KIND_NAMES[c.kind]), kinds: kinds.map(k => t(KIND_NAMES[k])).join(' / ') })}
                onClick={() => cycleKind(c, ci)}>
                {c.kind === 'chapter' ? labels[ci].number : c.kind === 'prologue' ? 'P' : 'É'}
              </button>
              {c.scenes.some(s => scenePlaceholders(s) > 0) && <span className="pl-redot" title={t('Placeholders to fill in this chapter')} />}
              {c.published && <span className="pl-pubmark" title={t('Published on {day}', { day: c.published })}><Lock size={11} /></span>}
              <input data-lt className="pl-chapter-title" value={c.title} placeholder={t('Untitled')} onChange={e => st().updateChapter(c.id, { title: e.target.value })} aria-label={t('Chapter title')} />
              <button type="button" className="sk-btn sk-btn-ghost sk-btn-sm sk-btn-icon" title={t('New scene')}
                onClick={() => st().addScene(c.id, fr ? `Scène ${c.scenes.length + 1}` : `Scene ${c.scenes.length + 1}`)}>
                <FilePlus2 size={14} />
              </button>
            </div>
            {c.scenes.map((s, si) => (
              <div
                key={s.id}
                className={`pl-scene ${s.id === sceneId ? 'pl-active' : ''} ${over === s.id ? 'pl-over' : ''}`}
                draggable
                onDragStart={() => setDrag(s.id)}
                onDragEnd={() => { setDrag(null); setOver(null) }}
                onDragOver={e => { e.preventDefault(); setOver(s.id) }}
                onDragLeave={() => setOver(null)}
                onDrop={() => drop(c, si)}
                onClick={() => st().selectScene(s.id)}
                onContextMenu={e => showMenu(e, sceneMenu(s.id))}
              >
                <GripVertical size={12} className="pl-grip" />
                <span className={`pl-status pl-status-${s.status}`} title={t(s.status === 'draft' ? 'Draft' : s.status === 'revised' ? 'Revised' : 'Done')} />
                <span className="pl-scene-title">{s.title}</span>
                {scenePlaceholders(s) > 0 && <span className="pl-redot" title={t('{n} placeholders to fill', { n: scenePlaceholders(s) })} />}
                <span className="pl-scene-words">{sceneCounts(s).words}</span>
                <button type="button" className="sk-btn sk-btn-ghost sk-btn-sm sk-btn-icon pl-hover" title={t('Remove scene')}
                  onClick={e => { e.stopPropagation(); remove(s.id, s.title) }}>
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
        )
      })}
      <button type="button" className="sk-btn sk-btn-ghost sk-btn-sm pl-addchapter"
        onClick={() => st().addChapter(`${fr ? 'Chapitre' : 'Chapter'} ${book.chapters.filter(c => c.kind === 'chapter').length + 1}`)}>
        <FolderPlus size={14} /> {t('New chapter')}
      </button>
    </nav>
  )
}

/** Split view: a second scene (to read) or a bible entry (to read or edit) beside the text. */
/**
 * In the whole-book view, a scene far from the screen is plain text with the
 * same look; its editor is built when it gets within a screen or two of view,
 * or when it is the active scene. Keeps a long book light.
 */
function LazyEditor({ scene, active }: { scene: Scene; active: boolean }) {
  const [near, setNear] = useState(active)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (near || active) { setNear(true); return }
    const el = box.current
    if (!el || typeof IntersectionObserver === 'undefined') { setNear(true); return }
    const io = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) { setNear(true); io.disconnect() } }, { rootMargin: '1800px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [near, active])
  if (near || active) return <Editor scene={scene} />
  return (
    <div ref={box} className="pl-editor pl-lazy">
      <div className="cm-scroller"><div className="cm-content">
        {scene.text.split('\n').map((l, i) => <div key={i} className="cm-line">{l ? <Inline text={l} /> : '\u00a0'}</div>)}
      </div></div>
    </div>
  )
}
