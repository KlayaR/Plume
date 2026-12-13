// App state. Edits update memory at once and are written to disk after a short pause.
import { create } from 'zustand'
import type { Book, Chapter, Entry, EntryType, Scene, SeriesPlan } from './lib/types'
import type { Limits, Usage } from './lib/claude'
import { DEFAULT_PRESETS, type Fallback, type Preset } from './lib/presets'
import { DEFAULT_ROLES, MODELS, type Model, type Role, type RoleModel } from './lib/types'
import { findClaude, setLimitsListener } from './lib/claude'
import { chapterLabels } from './lib/chapters'
import { Conflict, takeBroken, loadBook, makeChapter, makeEntry, makeScene, reread, saveChapter, saveEntry, saveMeta, saveScene, saveSeriesPlan, seriesRootOf, trash } from './lib/project'
import { parseEntry, parseScene } from './lib/bible'
import { t } from './i18n'
import { bookCounts } from './lib/stats'
import { sessionOf, worthShowing, type Session } from './lib/session'
import type { Direction } from './lib/directions'
import { EMPTY_RATE, learnCall, learnWindow, weigh, type Rate } from './lib/windowCost'
import { CHAPTER_PLAN_KEYS, changedKeys, META_PLAN_KEYS, SCENE_PLAN_KEYS, undoStack } from './lib/undo'
import type { DraftBack } from './lib/draft'

const steps = undoStack()
/** For what lives outside the book's own files (the grid): one more step for Ctrl+Z. */
export const rememberStep = (key: string, name: string, undo: () => unknown, redo: () => unknown) => steps.push(key, name, undo, redo)
export const forgetStep = (step: Parameters<typeof steps.takeBack>[0]) => steps.takeBack(step)

export type View = 'bible' | 'plan' | 'manuscript'
export type BibleTab = 'entry' | 'review' | 'aicheck' | 'table' | 'tracker' | 'map' | 'relations' | 'contradictions'
/** Bible tabs grouped under "More". */
export const MORE_TABS: BibleTab[] = ['table', 'tracker', 'map', 'relations', 'contradictions']
export type PlanTab = 'outline' | 'board' | 'grid' | 'structure' | 'timeline' | 'lines' | 'dashboard' | 'revision' | 'arcs' | 'release' | 'threads' | 'progression'
/** What the right pane of the Manuscript shows in Write mode. */
export type RightTab = 'write' | 'chat' | 'notes' | 'critique'

const SETTINGS_KEY = 'plume.settings'
const RECENT_KEY = 'plume.recent'
const DAY_KEY = 'plume.usage-day'
const PREFS_KEY = 'plume.prefs'
const SPOTS_KEY = 'plume.spots'
const RATE_KEY = 'plume.rate'
/** How much of the 5-hour window a token costs, learned from your calls (experimental). */
export const loadRate = (): Rate => load<Rate>(RATE_KEY, EMPTY_RATE)

/** Where you stopped in each book (scene and cursor), and your last session there. */
export interface Spot { sceneId: string; pos: number; session?: Session }
export const loadSpots = (): Record<string, Spot> => { try { return JSON.parse(localStorage.getItem(SPOTS_KEY) ?? '{}') ?? {} } catch { return {} } }
let session: { root: string; words: number; start: number } | null = null
let spotTimer: ReturnType<typeof setTimeout> | undefined
function saveSpot(root: string, patch: Partial<Spot>) {
  const all = loadSpots()
  all[root] = { ...(all[root] ?? { sceneId: '', pos: 0 }), ...patch }
  try { localStorage.setItem(SPOTS_KEY, JSON.stringify(all)) } catch { /* private mode */ }
}
/** Called when the window closes: the session so far is kept for the start screen. */
export function keepSession() {
  const b = useStore.getState().book
  const done = b ? sessionNow(b) : undefined
  if (b && done) saveSpot(b.root, { session: done })
}
const sessionNow = (book: Book) => session?.root === book.root ? sessionOf(session.words, bookCounts(book.chapters).words, session.start, Date.now()) : undefined

interface Settings { claudePath: string }

export type FontId = 'literata' | 'garamond' | 'crimson' | 'courier' | 'system' | 'sans'
export type PageSize = 'auto' | 'fr' | 'us' | 'a5'

/** How the manuscript looks and behaves; personal, so kept per computer. */
export interface Prefs {
  /** Draft mode: what Backspace can still erase. */
  draftBack: DraftBack
  /** Draft mode: a key sound and a bell at each new line. */
  draftSound: boolean
  /** Margin comments beside the text, when the window has room. */
  commentColumn: boolean
  /** Plan → Outline as a list you type, rather than cards. */
  outlineList: boolean
  /** Bible → Table: rows or portraits. */
  bibleLayout: 'table' | 'gallery'
  font: FontId
  size: number
  leading: number
  width: number
  page: boolean
  /** How much of the book Sheet and Page show at once. */
  scope: Scope
  pageSize: PageSize
  pageZoom: number
  mode: 'write' | 'review'
  focus: boolean
  enterBreaks: boolean
  /** Interface language; each book keeps its own language. */
  ui: 'fr' | 'en'
  paper: Paper
  /** Edge panes in the Manuscript: pinned open, or sliding in on hover. */
  pinLeft: boolean
  pinRight: boolean
  /** Justified text in Sheet view (Page view is always justified, like print). */
  justify: boolean
  /** What the sheet shows above the text. */
  showSceneTitle: boolean
  showPov: boolean
  showStatus: boolean
  /** Story time and place of the scene, above the text. */
  showWhere: boolean
  /** Page numbers in Page (book) view. */
  pageNumbers: boolean
  /** Cheap mode: past this % of the 5-hour limit, AI calls use Haiku (0 = off). */
  cheapAt: number
  /** The chat pane in Bible and Plan: pinned open. */
  chatOpen: boolean
  /** Widths of the left and right panes, in px (dragged by their edges). */
  paneL: number
  paneR: number
  rightTab: RightTab
  /** Split view in the Manuscript: a second scene or a bible entry beside the text. */
  split: string | null
  /** Read aloud: the Windows voice to use (its name). */
  readVoice: string
  /** Spelling in Review: Windows' own checker, LanguageTool, or none. */
  spell: 'windows' | 'languagetool' | 'off'
  /** LanguageTool: server (the public one, or your own), Premium login, and which English. */
  ltServer: string
  ltUser: string
  ltKey: string
  ltEnglish: string
  /** LanguageTool also while you write (off by default: sends the scene's text as you pause). */
  ltLive: boolean
  /** Editing: the reports not shown in the text, saved selections of them, and whether LanguageTool's findings show there. */
  edOff: string[]
  edSets: { name: string; off: string[] }[]
  edLT: boolean
  /** Typewriter scrolling: the line you write stays in the middle of the screen. */
  typewriter: boolean
  /** Capital letters as you type (sentence starts, English I); Ctrl+Z right after takes one back. */
  autoCapital: boolean
  /** Which Claude model and effort answer each kind of request (Settings → Claude). */
  roles: Record<Role, RoleModel>
  /** Story memory: a scene you leave after changing it gets its summary (quick model), so Claude knows what happened. */
  memory: boolean
  /** After a scene joins the story memory, what it establishes that the bible lacks is drafted for your review (quick model). */
  bibleWatch: boolean
  /** Each proposal Claude writes is checked against the bible entries it was sent (quick model). */
  factCheck: boolean
  /** Each proposal is read over by Claude as an editor (edit model), with replacements only: off, only when the local checks flag something, or always. */
  editPass: 'off' | 'flagged' | 'always'
  /** Model presets (a named backend, model and effort), and when OpenRouter takes over from the claude command line. */
  presets: Preset[]
  fallback: Fallback
  fallbackPreset: string
  /** OpenRouter API key: kept on this computer only, never in a book. */
  orKey: string
  /** The brainstorm chat: which backend answers, and with which model (haiku, sonnet, opus, or an OpenRouter model id). */
  chatBackend: 'claude' | 'openrouter'
  /** One-time tips already shown. */
  seen: string[]
  chatModel: string
  /** The same two choices for the Assistant (continue, rewrite, quick actions). */
  assistBackend: 'claude' | 'openrouter'
  assistModel: string
  /** The small bar of actions above selected text. */
  selBar: boolean
  /** Bible families folded in the list, and entry types whose Advanced fold is open. */
  famClosed: string[]
  /** Beginner mode: the less used tabs and reports stay hidden until "Show everything". */
  simple: boolean
  /** Distraction-free: only the page (F11); dimPara greys every paragraph but the current one. */
  zen: boolean
  /** Instructions given to the Assistant, offered again as chips (pinned ones stay). */
  directions: Direction[]
  /** The Assistant's two folds, left as they were. */
  assistQuick: boolean
  assistDetails: boolean
  /** Bible entries read on a sheet of paper instead of the dark room. */
  entryPaper: boolean
  dimPara: boolean
  advOpen: string[]
  /** A second view shown beside the main one (Bible, Plan or Manuscript), and its width in px. */
  dual: View | null
  dualW: number
  /** Ctrl+K: your own short names and shortcuts for its actions, by action id. */
  commandNames: Record<string, string>
  commandKeys: Record<string, string>
  /** Version of the saved prefs, for one-time upgrades. */
  v?: number
}

export type Paper = 'auto' | 'ivory' | 'white' | 'sepia' | 'candle' | 'night'
export type Scope = 'scene' | 'chapter' | 'book'

export const DEFAULT_PREFS: Prefs = {
  draftBack: 'word',
  draftSound: false,
  commentColumn: true,
  outlineList: false,
  bibleLayout: 'table',
  font: 'system', size: 19, leading: 1.7, width: 38, page: false, scope: 'chapter', pageSize: 'auto', pageZoom: 1.35,
  mode: 'write', focus: true, enterBreaks: true,
  ui: typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('fr') ? 'fr' : 'en',
  paper: 'auto',
  pinLeft: true,
  pinRight: true,
  justify: false,
  showSceneTitle: true,
  showPov: true,
  showStatus: true,
  showWhere: true,
  pageNumbers: true,
  cheapAt: 0,
  chatOpen: false,
  paneL: 280,
  paneR: 380,
  rightTab: 'write',
  split: null,
  readVoice: '',
  spell: 'languagetool',
  ltServer: 'https://api.languagetool.org',
  ltUser: '',
  ltKey: '',
  ltEnglish: 'en-US',
  ltLive: true,
  edOff: [],
  edSets: [],
  edLT: true,
  typewriter: false,
  autoCapital: true,
  roles: DEFAULT_ROLES,
  memory: true,
  bibleWatch: true,
  factCheck: true,
  editPass: 'always',
  presets: DEFAULT_PRESETS,
  fallback: 'off',
  fallbackPreset: '',
  orKey: '',
  chatBackend: 'claude',
  seen: [],
  chatModel: 'sonnet',
  assistBackend: 'claude',
  assistModel: 'sonnet',
  selBar: true,
  famClosed: [],
  simple: true,
  zen: false,
  directions: [],
  assistQuick: false,
  assistDetails: false,
  entryPaper: false,
  dimPara: false,
  advOpen: [],
  dual: null,
  dualW: 520,
  commandNames: {},
  commandKeys: {},
  v: 4,
}

/** Saved prefs, upgraded once: 0.2.3 pins both panes by default. */
function loadPrefs(): Prefs {
  const p = load<Prefs>(PREFS_KEY, DEFAULT_PREFS)
  let saved: Partial<Prefs> | null = null
  try { saved = JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null') } catch { /* unreadable: defaults */ }
  // Before model roles, the Assistant's own model was the drafting model: it stays so.
  if (saved && !saved.roles) {
    const was = saved.assistModel as Model | undefined
    p.roles = { ...DEFAULT_ROLES, draft: { ...DEFAULT_ROLES.draft, model: was && MODELS.includes(was) ? was : DEFAULT_ROLES.draft.model } }
  } else p.roles = { ...DEFAULT_ROLES, ...(saved?.roles ?? {}) }
  // Read the version from what was saved, not from the defaults merged into it.
  if (saved && (saved.v ?? 0) < 2) return { ...p, pinLeft: true, pinRight: true, simple: false, v: 2 }
  // 0.51 rebuilt the simpler view around one way of working (brainstorm, bible, outline, write, edit): it is turned on once for everyone.
  // 0.53: LanguageTool checks spelling and grammar everywhere by default (it was Windows' spellchecker, in Review only); a checker turned off stays off.
  const lt = { spell: p.spell === 'off' ? 'off' as const : 'languagetool' as const, ltLive: true }
  if (saved && (saved.v ?? 0) < 3) return { ...p, ...lt, simple: true, v: 4 }
  if (saved && (saved.v ?? 0) < 4) return { ...p, ...lt, v: 4 }
  // Beginner mode is for new installs: people who already use Plume keep everything.
  if (saved && saved.simple === undefined) return { ...p, simple: false }
  return p
}

export interface Toast { kind: 'error' | 'warn' | 'ok'; msg: string; action?: { label: string; run: () => void } }

function load<T>(key: string, fallback: T): T {
  try { return { ...fallback, ...JSON.parse(localStorage.getItem(key) ?? 'null') } } catch { return fallback }
}
function loadList(key: string): string[] {
  try { const v = JSON.parse(localStorage.getItem(key) ?? '[]'); return Array.isArray(v) ? v : [] } catch { return [] }
}
const store = (key: string, v: unknown) => { try { localStorage.setItem(key, JSON.stringify(v)) } catch { /* private mode */ } }

const today = () => new Date().toISOString().slice(0, 10)
interface DayTotal { day: string; calls: number; input: number; cached: number; output: number }
const emptyDay = (): DayTotal => ({ day: today(), calls: 0, input: 0, cached: 0, output: 0 })

interface State {
  book: Book | null
  view: View
  sceneId: string | null
  entrySlug: string | null
  /** A scene just made by pressing Enter twice; one more Enter turns it into a new chapter. */
  freshSceneId: string | null
  settings: Settings
  prefs: Prefs
  claudeExe: string | null | undefined
  recent: string[]
  usage: Usage | null
  day: DayTotal
  limits: Limits | null
  /** Whether every change is on disk: shown in the bottom bar. */
  saving: 'saved' | 'saving' | 'error'
  saveError: string
  /** Writes again what failed to save. */
  retrySave: () => Promise<void>
  /** Back and forward through the scenes and entries you opened (Alt+Left / Alt+Right). */
  goBack: () => void
  goForward: () => void
  /** Which backend and model answered last (shown in the bottom bar). */
  lastBackend: { kind: 'claude' | 'openrouter'; name: string } | null
  toast: Toast | null
  showSettings: boolean
  /** Settings tab to open on, when something links to one. */
  settingsTab: string | null
  editorTick: number
  bibleTab: BibleTab
  planTab: PlanTab
  /** A place to go to in a scene: the editor selects it once the scene is open. */
  jump: { sceneId: string; from: number; to: number } | null
  /** The book's big dialogs, and the PDF print view. */
  dialog: 'export' | 'agents' | 'trial' | 'rephrase' | 'tour' | 'find' | 'snapshots' | 'outline' | 'synonyms' | 'entry' | 'shortcuts' | 'jump' | 'help' | 'history' | 'fight' | null
  /** What a dialog opens on, when something asks for it (the words to find, the action to set a shortcut for). */
  dialogArg: string | null
  printing: boolean

  open: (root: string) => Promise<void>
  /** Takes books off the start screen's list; their folders are left alone. */
  forget: (roots: string[]) => void
  setBook: (b: Book) => void
  /** Writes what is waiting, then closes the book; asks first if something could not be saved. */
  close: () => Promise<void>
  /** The cursor moved in a scene: remembered (after a pause) to reopen the book there. */
  noteSpot: (sceneId: string, pos: number) => void
  setView: (v: View) => void
  selectScene: (id: string) => void
  selectEntry: (slug: string | null) => void
  /** Shows a bible entry: in the second pane if the Bible is there, else by going to the Bible. */
  showEntry: (slug: string) => void
  updateScene: (id: string, patch: Partial<Scene>) => void
  updateChapter: (id: string, patch: Partial<Chapter>) => void
  /** Web novels: published chapters you chose to edit anyway, for this session. */
  unlocked: string[]
  unlock: (chapterId: string) => void
  /** Marks a chapter published on a day (today by default), or not published; a published chapter gets its summaries. */
  publishChapter: (chapterId: string, day: string | null) => void
  /** Plan and Bible: takes back the last change, or does it again. False when there is none. */
  undoChange: () => boolean
  redoChange: () => boolean
  /** Everything `run` changes is one step for undo. */
  groupChanges: (name: string, run: () => unknown) => Promise<void>
  addChapter: (title: string, opts?: { stay?: boolean; empty?: boolean }) => string
  /** Adds a scene at the end of a chapter; `stay` keeps the current view (the Plan board). */
  addScene: (chapterId: string, title: string, opts?: { stay?: boolean; note?: string }) => string
  moveChapter: (id: string, toIndex: number) => void
  /** Ends the scene with `text`; a new scene after it gets `rest` (empty when you press Enter twice at the end). */
  splitScene: (id: string, text: string, rest?: string) => void
  /** Removes the break before this scene: its text goes to the end of the scene before it, in the same chapter. */
  joinScene: (id: string) => Promise<void>
  promoteScene: (id: string) => void
  moveScene: (sceneId: string, toChapterId: string, toIndex: number) => void
  removeScene: (id: string, opts?: { quiet?: boolean }) => Promise<void>
  /** Moves a chapter and all its scenes to the book's trash folder. */
  removeChapter: (id: string, opts?: { quiet?: boolean }) => Promise<void>
  /** Adds an entry and opens it; `stay` keeps the entry you are on. */
  addEntry: (type: EntryType, name: string, opts?: { stay?: boolean }) => Entry
  updateEntry: (slug: string, patch: Partial<Entry>) => void
  removeEntry: (slug: string) => Promise<void>
  /** Puts back an entry that is gone (from a snapshot). */
  restoreEntry: (e: Entry) => Promise<void>
  updateMeta: (patch: Partial<Book['meta']>) => void
  /** Changes the series plan (saved in the series folder, shared by every book). */
  updateSeriesPlan: (patch: Partial<SeriesPlan>) => void
  /** Moves an entry between the book and its series' shared bible. */
  shareEntry: (slug: string, shared: boolean) => Promise<void>
  setSettings: (s: Partial<Settings>) => void
  setPrefs: (p: Partial<Prefs>) => void
  detectClaude: () => Promise<void>
  recordUsage: (u: Usage) => void
  notify: (kind: Toast['kind'], msg: string, action?: Toast['action']) => void
  /** Writes whatever is waiting; false if a write failed. */
  flush: () => Promise<boolean>
  bumpEditor: () => void
}

// Pending writes, one timer per file.
const pending = new Map<string, { timer: ReturnType<typeof setTimeout>; run: () => Promise<unknown> }>()
// Writes that failed, kept to try again, and the status shown in the bottom bar.
const failed = new Map<string, () => Promise<unknown>>()
const syncSave = () => useStore.setState({ saving: pending.size ? 'saving' : failed.size ? 'error' : 'saved' })
export function later(key: string, run: () => Promise<unknown>, ms = 700) {
  const p = pending.get(key)
  if (p) clearTimeout(p.timer)
  const timer = setTimeout(() => {
    pending.delete(key)
    run().then(() => { failed.delete(key) }).catch(e => {
      failed.set(key, run)
      useStore.setState({ saveError: String(e) })
      useStore.getState().notify('error', t('Could not save: {e}', { e: String(e) }))
    }).finally(syncSave)
  }, ms)
  pending.set(key, { timer, run })
  syncSave()
}

// Where you were, for Alt+Left / Alt+Right.
interface Loc { view: View; sceneId: string | null; entrySlug: string | null }
const back: Loc[] = []
const ahead: Loc[] = []
let travelling = false
const here = (): Loc => { const s = useStore.getState(); return { view: s.view, sceneId: s.sceneId, entrySlug: s.entrySlug } }
function rememberPlace(from: Loc) {
  if (travelling) return
  const last = back[back.length - 1]
  if (last && last.view === from.view && last.sceneId === from.sceneId && last.entrySlug === from.entrySlug) return
  back.push(from)
  if (back.length > 50) back.shift()
  ahead.length = 0
}
function travel(from: Loc[], to: Loc[]) {
  const loc = from.pop()
  if (!loc) return
  to.push(here())
  travelling = true
  useStore.setState({ view: loc.view, sceneId: loc.sceneId, entrySlug: loc.entrySlug })
  travelling = false
}
function cancelLater(key: string) {
  const p = pending.get(key)
  if (p) { clearTimeout(p.timer); pending.delete(key) }
}

/** The scene, its chapter, and the chapter's number as the reader sees it (prologue = 0). */
export const findScene = (book: Book | null, id: string | null) => {
  if (!book) return null
  const labels = chapterLabels(book.chapters, book.meta.language)
  for (const [i, c] of book.chapters.entries()) {
    const s = c.scenes.find(x => x.id === id)
    if (s) return { scene: s, chapter: c, number: labels[i].number, label: labels[i].label, index: c.scenes.indexOf(s) }
  }
  return null
}

export const useStore = create<State>((set, get) => {
  // Undo: a field changed by hand leaves the value it had.
  const rememberPatch = <T extends object>(what: string, name: string, obj: T, patch: Partial<T>, apply: (p: Partial<T>) => void, only?: readonly (keyof T)[]) => {
    const keys = changedKeys(obj, patch, only)
    if (!keys.length) return
    const pick = (from: Partial<T>) => Object.fromEntries(keys.map(k => [k, from[k]] as const)) as Partial<T>
    const old = pick(obj), next = pick(patch)
    steps.push(`${what}:${keys.join()}`, name, () => apply(old), () => apply(next))
  }
  const mutate = (f: (b: Book) => Book) => { const b = get().book; if (b) set({ book: f(b) }) }
  // Today's words for the goals, at most every half minute.
  let progressAt = 0
  const progressLater = () => {
    if (Date.now() - progressAt < 30_000) return
    progressAt = Date.now()
    import('./library').then(m => { const b = get().book; if (b) { m.recordProgress(b); m.noteOnShelf(b) } })
  }
  // The book is read when the write runs: once it is closed there is nothing left to write.
  const metaLater = () => later('plume.json', async () => { const b = get().book; if (b) await saveMeta(b) })
  const fail = (err: unknown) => { useStore.setState({ saving: 'error', saveError: String(err) }); get().notify('error', t('Could not save: {e}', { e: String(err) })) }

  // What goes to the trash can come back: it is written again from memory (the trash keeps its own copy).
  const dropScene = async (id: string) => {
    const found = findScene(get().book, id)
    if (!found) return false
    cancelLater(found.scene.path)
    try { await trash(get().book!.root, found.scene.path) } catch (err) { get().notify('error', t('Could not move the scene to the trash: {e}', { e: String(err) })); return false }
    const chapters = get().book!.chapters.map(c => ({ ...c, scenes: c.scenes.filter(s => s.id !== id) }))
    set({ book: { ...get().book!, chapters }, sceneId: get().sceneId === id ? chapters.flatMap(c => c.scenes)[0]?.id ?? null : get().sceneId })
    await saveMeta(get().book!)
    return true
  }
  const putScene = async (scene: Scene, chapterId: string, index: number) => {
    const bk = get().book!
    if (!bk.chapters.some(c => c.id === chapterId) || findScene(bk, scene.id)) return
    set({ book: { ...bk, chapters: bk.chapters.map(c => c.id === chapterId ? { ...c, scenes: [...c.scenes.slice(0, index), scene, ...c.scenes.slice(index)] } : c) }, sceneId: scene.id })
    await saveScene(bk.root, scene)
    await saveMeta(get().book!)
  }
  const dropChapter = async (id: string) => {
    const b = get().book!
    const c = b.chapters.find(x => x.id === id)
    if (!c) return false
    for (const s of c.scenes) { cancelLater(s.path); await trash(b.root, s.path) }
    cancelLater(`ch:${id}`)
    await trash(b.root, `manuscript/${c.folder}/chapter.md`).catch(() => {})
    const chapters = get().book!.chapters.filter(x => x.id !== id)
    const keep = get().sceneId && chapters.some(ch => ch.scenes.some(s => s.id === get().sceneId)) ? get().sceneId : chapters.flatMap(ch => ch.scenes)[0]?.id ?? null
    set({ book: { ...get().book!, chapters }, sceneId: keep })
    await saveMeta(get().book!)
    return true
  }
  const putChapter = async (c: Chapter, at: number) => {
    const bk = get().book!
    if (bk.chapters.some(x => x.id === c.id)) return
    const list = [...bk.chapters]
    list.splice(Math.min(at, list.length), 0, c)
    set({ book: { ...bk, chapters: list } })
    await saveChapter(bk.root, c)
    for (const s of c.scenes) await saveScene(bk.root, s)
    await saveMeta(get().book!)
  }
  const dropEntry = async (slug: string) => {
    const b = get().book!
    const e = b.entries.find(x => x.slug === slug)
    if (!e) return false
    cancelLater(e.path)
    try { await trash(e.shared ? seriesRootOf(b.root, b.meta.series) ?? b.root : b.root, e.path) } catch (err) { get().notify('error', t('Could not move the entry to the trash: {e}', { e: String(err) })); return false }
    set({ book: { ...get().book!, entries: get().book!.entries.filter(x => x.slug !== slug) }, entrySlug: get().entrySlug === slug ? null : get().entrySlug })
    return true
  }
  const putEntry = async (e: Entry) => {
    const bk = get().book!
    if (bk.entries.some(x => x.slug === e.slug)) return
    set({ book: { ...bk, entries: [...bk.entries, e] }, entrySlug: e.slug })
    await saveEntry(e.shared ? seriesRootOf(bk.root, bk.meta.series) ?? bk.root : bk.root, e)
  }

  return {
    book: null,
    view: 'manuscript',
    sceneId: null,
    entrySlug: null,
    freshSceneId: null,
    settings: load<Settings>(SETTINGS_KEY, { claudePath: '' }),
    prefs: loadPrefs(),
    claudeExe: undefined,
    recent: loadList(RECENT_KEY),
    usage: null,
    day: (() => { const d = load<DayTotal>(DAY_KEY, emptyDay()); return d.day === today() ? d : emptyDay() })(),
    limits: null,
    saving: 'saved',
    saveError: '',
    retrySave: async () => {
      const all = [...failed.entries()]
      failed.clear()
      useStore.setState({ saving: 'saving' })
      for (const [key, run] of all) await run().catch(e => { failed.set(key, run); useStore.setState({ saveError: String(e) }) })
      syncSave()
    },
    goBack: () => travel(back, ahead),
    goForward: () => travel(ahead, back),
    lastBackend: null,
    toast: null,
    showSettings: false,
    settingsTab: null,
    editorTick: 0,
    bibleTab: 'entry',
    planTab: 'outline',
    dialog: null,
    dialogArg: null,
    jump: null,
    printing: false,

    forget: roots => {
      const recent = get().recent.filter(r => !roots.includes(r))
      store(RECENT_KEY, recent)
      set({ recent })
    },
    open: async root => {
      await get().flush()
      const book = await loadBook(root)
      get().setBook(book)
    },
    setBook: book => {
      const recent = [book.root, ...get().recent.filter(r => r !== book.root)].slice(0, 8)
      store(RECENT_KEY, recent)
      // Open where you stopped: the scene and the cursor of last time.
      const spot = loadSpots()[book.root]
      const back = spot && book.chapters.some(c => c.scenes.some(x => x.id === spot.sceneId)) ? spot : null
      const sceneId = back?.sceneId ?? book.chapters[0]?.scenes[0]?.id ?? null
      session = { root: book.root, words: bookCounts(book.chapters).words, start: Date.now() }
      steps.clear()
      set({ book, recent, view: 'manuscript', prefs: { ...get().prefs, mode: 'write' }, sceneId, unlocked: [], jump: back ? { sceneId: back.sceneId, from: back.pos, to: back.pos } : null, entrySlug: null, freshSceneId: null, bibleTab: 'entry', planTab: 'outline' })
      // Changes and proposals kept for the scenes of the last book don't follow you into this one.
      import('./edit').then(m => m.useEdit.setState({ pending: {} }))
      import('./editor/actions').then(m => m.forgetProposals())
      import('./llm').then(m => m.loadMeter(book.meta.language))
      // Headers that couldn't be read: their copy is kept, and you are told which files.
      const unreadable = takeBroken()
      if (unreadable.length) setTimeout(() => get().notify('warn', t('Plume couldn’t read the header of {list}: its plan and settings show as empty. A copy of each file as it was is in the book’s .plume/broken folder.', { list: unreadable.join(', ') })), 1500)
      import('./chat').then(m => m.loadChat(book))
      import('./writing').then(m => { m.loadNotes(book); setTimeout(() => m.pruneHistory(book.root), 20_000) })
      import('./scratch').then(m => m.loadScratch(book))
      import('./grids').then(m => m.loadGrids(book))
      import('./agents').then(m => m.loadAgents())
      import('./workflow').then(m => m.loadFlow())
      // Library and safety: the lock for synced folders, today's backup, progress, the shelf card.
      import('./library').then(m => { m.takeLock(book); m.autoBackup(book); m.recordProgress(get().book!); m.noteOnShelf(get().book!); m.refreshSnapshots(get().book!); m.applyFantasyDefaults(get().book!); steps.clear() })
    },
    close: async () => {
      const b = get().book
      // Every waiting write runs while the book is still open: they read it to know what to write.
      if (!(await get().flush()) && b) {
        const go = await import('@tauri-apps/plugin-dialog').then(d => d.ask(t('Some changes could not be saved: {e}. Close the book anyway? They will be lost.', { e: get().saveError }), { title: t('Not saved'), kind: 'warning' })).catch(() => false)
        if (!go) return
      }
      if (b) import('./library').then(m => { m.noteOnShelf(b); m.releaseLock(b) })
      const done = b ? sessionNow(b) : undefined
      if (b && done) saveSpot(b.root, { session: done })
      session = null
      set({ book: null, sceneId: null, entrySlug: null })
      if (worthShowing(done)) get().notify('ok', t('{w} words in {m} minutes.', { w: done.words.toLocaleString(), m: done.minutes }))
    },
    noteSpot: (sceneId, pos) => {
      clearTimeout(spotTimer)
      spotTimer = setTimeout(() => { const b = get().book; if (b) saveSpot(b.root, { sceneId, pos, session: sessionNow(b) }) }, 800)
    },
    setView: view => { if (view !== get().view && get().view === 'manuscript') { const left = get().sceneId; import('./writing').then(m => m.remember(left)) } set({ view }) },
    selectScene: id => {
      const left = get().sceneId
      // The scene you leave joins the story memory (its summary), if it changed.
      if (left && left !== id) import('./writing').then(m => m.remember(left))
      if (id !== get().sceneId || get().view !== 'manuscript') rememberPlace(here()); set({ sceneId: id, ...(get().prefs.dual === 'manuscript' ? {} : { view: 'manuscript' as View }), freshSceneId: get().freshSceneId === id ? id : null }) },
    selectEntry: slug => set({ entrySlug: slug, bibleTab: 'entry' }),
    showEntry: slug => { rememberPlace(here()); set({ entrySlug: slug, bibleTab: 'entry', ...(get().prefs.dual === 'bible' ? {} : { view: 'bible' as View }) }) },

    updateScene: (id, patch) => {
      if (!('text' in patch)) {
        const was = findScene(get().book, id)?.scene
        if (was) rememberPatch(`scene:${id}`, was.title, was, patch, p => get().updateScene(id, p), SCENE_PLAN_KEYS)
      }
      mutate(b => ({ ...b, chapters: b.chapters.map(c => ({ ...c, scenes: c.scenes.map(s => s.id === id ? { ...s, ...patch } : s) })) }))
      if (patch.text && get().freshSceneId === id) set({ freshSceneId: null })
      const found = findScene(get().book, id)
      if (found) later(found.scene.path, async () => {
        const f = findScene(get().book, id)
        if (!f) return
        const root = get().book!.root
        try { await saveScene(root, f.scene) } catch (e) {
          if (!(e instanceof Conflict)) throw e
          // Changed on another computer: theirs is shown, ours is kept as a .conflict copy.
          const theirs = parseScene(f.scene.path, await reread(root, f.scene.path))
          mutate(b => ({ ...b, chapters: b.chapters.map(c => ({ ...c, scenes: c.scenes.map(s => s.id === id ? { ...theirs, id } : s) })) }))
          get().notify('warn', t('“{name}” was changed on another computer. That version is shown; yours is saved as {copy}.', { name: f.scene.title, copy: e.copy }))
          return
        }
        // Version history: a copy now and then, in .plume/history; and today's progress.
        import('./writing').then(m => m.snapshot(root, f.scene))
        progressLater()
      })
      // A scene marked done gets its summary (Haiku), unless it already has an up-to-date one.
      if (patch.status === 'done' && get().claudeExe) import('./writing').then(m => { if (m.staleScenes(get().book!).some(s => s.id === id)) m.summarizeScene(id).catch(() => {}) })
    },
    updateChapter: (id, patch) => {
      const was = get().book?.chapters.find(c => c.id === id)
      if (was) rememberPatch(`chapter:${id}`, was.title || t('Untitled'), was, patch, p => get().updateChapter(id, p), CHAPTER_PLAN_KEYS)
      mutate(b => ({ ...b, chapters: b.chapters.map(c => c.id === id ? { ...c, ...patch } : c) }))
      later(`ch:${id}`, async () => { const c = get().book!.chapters.find(x => x.id === id); if (c) await saveChapter(get().book!.root, c) })
    },
    unlocked: [],
    unlock: id => set({ unlocked: [...get().unlocked.filter(x => x !== id), id] }),
    publishChapter: (id, day) => {
      get().updateChapter(id, { published: day ?? undefined })
      set({ unlocked: get().unlocked.filter(x => x !== id) })
      // What readers have read becomes the AI's memory: the chapter's summaries (Haiku), if out of date.
      const c = get().book?.chapters.find(x => x.id === id)
      if (day && c && get().claudeExe) import('./writing').then(m => {
        const stale = new Set(m.staleScenes(get().book!).map(s => s.id))
        ;(async () => { for (const s of c.scenes) if (stale.has(s.id)) await m.summarizeScene(s.id).catch(() => {}) })()
      })
    },
    addChapter: (title, opts) => {
      const b = get().book!
      const ch = makeChapter(b, title)
      const sc = opts?.empty ? null : makeScene(ch, b.meta.language === 'fr' ? 'Scène 1' : 'Scene 1')
      if (sc) ch.scenes.push(sc)
      // A new chapter goes before an epilogue, never after it.
      const chapters = [...b.chapters]
      const at = chapters[chapters.length - 1]?.kind === 'epilogue' ? chapters.length - 1 : chapters.length
      chapters.splice(at, 0, ch)
      set({ book: { ...b, chapters }, ...(opts?.stay || !sc ? {} : { sceneId: sc.id, view: 'manuscript' as View }) })
      let made = ch
      steps.push('', title || t('Untitled'), () => { made = get().book!.chapters.find(c => c.id === ch.id) ?? made; return dropChapter(ch.id).catch(fail) }, () => putChapter(made, at).catch(fail))
      const root = b.root
      saveChapter(root, ch).then(() => sc && saveScene(root, sc)).then(() => saveMeta(get().book!)).catch(fail)
      return ch.id
    },
    addScene: (chapterId, title, opts) => {
      const b = get().book!
      const ch = b.chapters.find(c => c.id === chapterId)!
      const sc = { ...makeScene(ch, title), ...(opts?.note ? { note: opts.note } : {}) }
      mutate(bk => ({ ...bk, chapters: bk.chapters.map(c => c.id === chapterId ? { ...c, scenes: [...c.scenes, sc] } : c) }))
      if (!opts?.stay) set({ sceneId: sc.id, view: 'manuscript' })
      saveScene(b.root, sc).then(() => saveMeta(get().book!)).catch(fail)
      let made = sc
      steps.push('', title, () => { made = findScene(get().book, sc.id)?.scene ?? made; return dropScene(sc.id).catch(fail) }, () => putScene(made, chapterId, ch.scenes.length).catch(fail))
      return sc.id
    },
    undoChange: () => {
      const step = steps.undo()
      if (step) get().notify('ok', step.name ? t('Undone: {name}.', { name: step.name }) : t('Undone.'))
      return !!step
    },
    redoChange: () => {
      const step = steps.redo()
      if (step) get().notify('ok', step.name ? t('Redone: {name}.', { name: step.name }) : t('Redone.'))
      return !!step
    },
    groupChanges: (name, run) => steps.group(name, run),
    moveChapter: (id, toIndex) => {
      const b = get().book!
      const was = b.chapters.findIndex(c => c.id === id)
      const chapters = b.chapters.filter(c => c.id !== id)
      const ch = b.chapters.find(c => c.id === id)
      if (!ch) return
      steps.push('', ch.title || t('Untitled'), () => get().moveChapter(id, was), () => get().moveChapter(id, toIndex))
      chapters.splice(Math.max(0, Math.min(toIndex, chapters.length)), 0, ch)
      // Only the first chapter can stay a prologue, only the last an epilogue.
      const fixed = chapters.map((c, i) => (c.kind === 'prologue' && i !== 0) || (c.kind === 'epilogue' && i !== chapters.length - 1) ? { ...c, kind: 'chapter' as const } : c)
      set({ book: { ...b, chapters: fixed } })
      fixed.filter((c, i) => c.kind !== chapters[i].kind).forEach(c => saveChapter(b.root, c).catch(fail))
      metaLater()
    },
    splitScene: (id, text, rest) => {
      const found = findScene(get().book, id)
      if (!found) return
      const b = get().book!
      const fr = b.meta.language === 'fr'
      const sc = { ...makeScene(found.chapter, `${fr ? 'Scène' : 'Scene'} ${found.index + 2}`), text: rest ?? '', ...(rest ? { pov: found.scene.pov, place: found.scene.place, time: found.scene.time } : {}) }
      const old = { ...found.scene, text }
      const chapters = b.chapters.map(c => {
        if (c.id !== found.chapter.id) return c
        const scenes = c.scenes.map(s => s.id === id ? old : s)
        scenes.splice(found.index + 1, 0, sc)
        return { ...c, scenes }
      })
      // Split at the cursor: the rest goes to the new scene, which isn't "fresh" (Enter there doesn't make a chapter).
      set({ book: { ...b, chapters }, sceneId: sc.id, freshSceneId: rest ? null : sc.id })
      cancelLater(old.path)
      saveScene(b.root, old).then(() => saveScene(b.root, sc)).then(() => saveMeta(get().book!)).catch(fail)
      get().notify('ok', rest ? t('Scene split in two.') : t('New scene. Enter again: new chapter.'), {
        label: t('Undo'),
        run: () => {
          if (!rest) { get().removeScene(sc.id).then(() => get().selectScene(id)); return }
          // Join them back, with whatever was written in either since.
          const bk = get().book
          const a = findScene(bk, id)?.scene.text ?? text, z = findScene(bk, sc.id)?.scene.text ?? rest
          dropScene(sc.id).then(ok => { if (ok) { get().updateScene(id, { text: a.replace(/\s+$/, '') + '\n\n' + z.replace(/^\s+/, '') }); get().selectScene(id) } }).catch(fail)
        },
      })
    },
    joinScene: async id => {
      const found = findScene(get().book, id)
      if (!found || found.index === 0) return
      const { chapter, index, scene } = found
      const prev = chapter.scenes[index - 1]
      const head = prev.text.replace(/\s+$/, '')
      const sep = head && scene.text.trim() ? '\n\n' : ''
      const at = head.length + sep.length
      const tail = scene.text.replace(/^\s+/, '')
      // Its comments come along, moved by where its text now starts; its plan note is added to the first one's.
      const moved = (scene.comments ?? []).map(c => ({ ...c, at: typeof c.at === 'number' ? c.at + at - (scene.text.length - scene.text.replace(/^\s+/, '').length) : c.at }))
      const note = [prev.note?.trim(), scene.note?.trim()].filter(Boolean).join('\n\n')
      const before = { text: prev.text, note: prev.note, comments: prev.comments }
      if (!await dropScene(id)) return
      get().updateScene(prev.id, { text: head + sep + tail, ...(note ? { note } : {}), ...(moved.length ? { comments: [...(prev.comments ?? []), ...moved] } : {}) })
      set({ sceneId: prev.id, jump: { sceneId: prev.id, from: at, to: at } })
      get().notify('ok', t('Scenes joined.'), {
        label: t('Undo'),
        run: () => {
          // Split them back where they were joined, with whatever was written in either since.
          const now = findScene(get().book, prev.id)?.scene.text ?? head + sep + tail
          const cut = now.length - tail.length >= 0 && now.endsWith(tail) ? now.length - tail.length : at
          get().updateScene(prev.id, { ...before, text: now.slice(0, cut).replace(/\s+$/, '') || before.text })
          putScene({ ...scene, text: now.slice(cut) }, chapter.id, index).catch(fail)
        },
      })
    },
    promoteScene: id => {
      const found = findScene(get().book, id)
      if (!found || found.scene.text.trim()) return
      const b = get().book!
      const fr = b.meta.language === 'fr'
      // Untitled: its number comes from its place, and the chapters after it renumber.
      const ch = { ...makeChapter(b, fr ? 'chapitre' : 'chapter'), title: '' }
      const moved = { ...makeScene(ch, `${fr ? 'Scène' : 'Scene'} 1`), id: found.scene.id }
      ch.scenes.push(moved)
      cancelLater(found.scene.path)
      const chapters = b.chapters.map(c => c.id === found.chapter.id ? { ...c, scenes: c.scenes.filter(s => s.id !== id) } : c)
      chapters.splice(b.chapters.indexOf(found.chapter) + 1, 0, ch)
      set({ book: { ...b, chapters }, freshSceneId: null })
      saveChapter(b.root, ch).then(() => saveScene(b.root, moved)).then(() => trash(b.root, found.scene.path)).then(() => saveMeta(get().book!)).catch(fail)
      get().notify('ok', t('New chapter.'))
    },
    moveScene: (sceneId, toChapterId, toIndex) => {
      const found = findScene(get().book, sceneId)
      if (!found) return
      const b = get().book!
      const from = { chapter: found.chapter.id, index: found.index }
      steps.push('', found.scene.title, () => get().moveScene(sceneId, from.chapter, from.index), () => get().moveScene(sceneId, toChapterId, toIndex))
      if (found.chapter.id !== toChapterId) {
        // A scene file lives in its chapter's folder: write it there, trash the old copy.
        const to = b.chapters.find(c => c.id === toChapterId)!
        // Everything about the scene travels with it (notes, time, place, lines, summary, tension, comments); only its file moves.
        const moved = { ...found.scene, path: makeScene(to, found.scene.title).path }
        cancelLater(found.scene.path)
        const chapters = b.chapters.map(c => {
          let scenes = c.scenes.filter(s => s.id !== sceneId)
          if (c.id === toChapterId) { scenes = [...scenes]; scenes.splice(toIndex, 0, moved) }
          return { ...c, scenes }
        })
        set({ book: { ...b, chapters } })
        saveScene(b.root, moved).then(() => trash(b.root, found.scene.path)).then(() => saveMeta(get().book!)).catch(fail)
        return
      }
      const chapters = b.chapters.map(c => {
        if (c.id !== toChapterId) return c
        const scenes = c.scenes.filter(s => s.id !== sceneId)
        scenes.splice(Math.min(toIndex, scenes.length), 0, found.scene)
        return { ...c, scenes }
      })
      set({ book: { ...b, chapters } })
      metaLater()
    },
    removeChapter: async (id, opts) => {
      const at = get().book!.chapters.findIndex(x => x.id === id)
      const first = get().book!.chapters[at]
      if (!first || !await dropChapter(id)) return
      let c = first
      const step = steps.push('', c.title || t('Untitled'), () => putChapter(c, at).catch(fail), () => { c = get().book!.chapters.find(x => x.id === id) ?? c; return dropChapter(id).catch(fail) })
      if (!opts?.quiet) get().notify('ok', t('Chapter moved to the trash.'), { label: t('Undo'), run: () => steps.takeBack(step) })
    },
    removeScene: async (id, opts) => {
      const found = findScene(get().book, id)
      if (!found || !await dropScene(id)) return
      const { chapter, index } = found
      let scene = found.scene
      const step = steps.push('', scene.title, () => putScene(scene, chapter.id, index).catch(fail), () => { scene = findScene(get().book, id)?.scene ?? scene; return dropScene(id).catch(fail) })
      if (!opts?.quiet) get().notify('ok', t('Scene moved to the trash.'), { label: t('Undo'), run: () => steps.takeBack(step) })
    },

    addEntry: (type, name, opts) => {
      const b = get().book!
      const e = makeEntry(b, type, name)
      set({ book: { ...b, entries: [...b.entries, e] }, ...(opts?.stay ? {} : { entrySlug: e.slug }) })
      saveEntry(b.root, e).catch(fail)
      let made = e
      steps.push('', name, () => { made = get().book!.entries.find(x => x.slug === e.slug) ?? made; return dropEntry(e.slug).catch(fail) }, () => putEntry(made).catch(fail))
      return e
    },
    updateEntry: (slug, patch) => {
      const was = get().book?.entries.find(x => x.slug === slug)
      if (was) {
        rememberPatch(`entry:${slug}`, was.name, was, patch, p => { if (get().view === 'bible') set({ entrySlug: slug }); get().updateEntry(slug, p) })
        // Version history: the entry as it was before these changes, in .plume/history.
        const root = get().book!.root
        import('./writing').then(m => m.snapshotEntry(root, was))
      }
      mutate(b => ({ ...b, entries: b.entries.map(e => e.slug === slug ? { ...e, ...patch } : e) }))
      const e = get().book!.entries.find(x => x.slug === slug)!
      later(e.path, async () => {
        const b = get().book!
        const x = b.entries.find(y => y.slug === slug)
        if (!x) return
        // Shared entries live in the series folder.
        const root = x.shared ? seriesRootOf(b.root, b.meta.series) ?? b.root : b.root
        try { await saveEntry(root, x) } catch (err) {
          if (!(err instanceof Conflict)) throw err
          const theirs = { ...parseEntry(x.path, await reread(root, x.path)), shared: x.shared }
          mutate(bk => ({ ...bk, entries: bk.entries.map(y => y.slug === slug ? theirs : y) }))
          get().notify('warn', t('“{name}” was changed on another computer. That version is shown; yours is saved as {copy}.', { name: x.name, copy: err.copy }))
        }
      })
    },
    removeEntry: async slug => {
      const first = get().book!.entries.find(x => x.slug === slug)
      if (!first || !await dropEntry(slug)) return
      let e = first
      const step = steps.push('', e.name, () => putEntry(e).catch(fail), () => { e = get().book!.entries.find(x => x.slug === slug) ?? e; return dropEntry(slug).catch(fail) })
      get().notify('ok', t('Entry moved to the trash.'), { label: t('Undo'), run: () => steps.takeBack(step) })
    },
    restoreEntry: e => {
      steps.push('', e.name, () => dropEntry(e.slug).catch(fail), () => putEntry(e).catch(fail))
      return putEntry(e)
    },
    updateMeta: patch => {
      const b = get().book
      if (b) rememberPatch('meta', '', b.meta, patch, p => get().updateMeta(p), META_PLAN_KEYS)
      mutate(bk => ({ ...bk, meta: { ...bk.meta, ...patch } }))
      metaLater()
    },
    updateSeriesPlan: patch => { rememberPatch('series', '', get().book?.seriesPlan ?? {}, patch, p => get().updateSeriesPlan(p)); mutate(b => ({ ...b, seriesPlan: { ...b.seriesPlan, ...patch } })); later('series.json', () => saveSeriesPlan(get().book!)) },
    shareEntry: async (slug, shared) => {
      const b = get().book!
      const e = b.entries.find(x => x.slug === slug)
      const sroot = seriesRootOf(b.root, b.meta.series)
      if (!e || !sroot || !!e.shared === shared) return
      cancelLater(e.path)
      const next = { ...e, shared: shared || undefined }
      await saveEntry(shared ? sroot : b.root, next)
      await trash(shared ? b.root : sroot, e.path)
      mutate(bk => ({ ...bk, entries: bk.entries.map(x => x.slug === slug ? next : x) }))
    },

    setSettings: s => {
      const settings = { ...get().settings, ...s }
      store(SETTINGS_KEY, settings)
      set({ settings })
      if ('claudePath' in s) get().detectClaude()
    },
    setPrefs: p => {
      const prefs = { ...get().prefs, ...p }
      store(PREFS_KEY, prefs)
      set({ prefs })
    },
    detectClaude: async () => {
      set({ claudeExe: undefined })
      try { set({ claudeExe: await findClaude(get().settings.claudePath) }) } catch { set({ claudeExe: null }) }
    },
    recordUsage: u => {
      const d = get().day.day === today() ? get().day : emptyDay()
      const day = { ...d, calls: d.calls + 1, input: d.input + u.input + u.cacheWrite, cached: d.cached + u.cacheRead, output: d.output + u.output }
      store(DAY_KEY, day)
      store(RATE_KEY, learnCall(loadRate(), weigh(u)))
      set({ usage: u, day })
    },
    notify: (kind, msg, action) => set({ toast: { kind, msg, action } }),
    flush: async () => {
      // What is waiting, and what failed before: both are tried now.
      // A write can queue another (today's progress after a scene): rounds until nothing waits.
      for (let round = 0; round < 5 && (pending.size || (round === 0 && failed.size)); round++) {
        const all: [string, () => Promise<unknown>][] = [...[...pending].map(([k, p]) => { clearTimeout(p.timer); return [k, p.run] as [string, () => Promise<unknown>] }), ...(round === 0 ? failed : [])]
        pending.clear()
        if (round === 0) failed.clear()
        for (const [key, run] of all) {
          await run().catch(e => { failed.set(key, run); useStore.setState({ saveError: String(e) }) })
        }
      }
      syncSave()
      return failed.size === 0
    },
    bumpEditor: () => set(s => ({ editorTick: s.editorTick + 1 })),
  }
})

setLimitsListener(limits => {
  if (limits.fiveHour) store(RATE_KEY, learnWindow(loadRate(), limits.fiveHour))
  useStore.setState({ limits })
})
