// Reading and writing a book folder through the native side. Every path given
// to it is relative to the book folder; the native side refuses anything else.
import { invoke } from '@tauri-apps/api/core'
import type { Book, BookMeta, Chapter, Entry, EntryType, Lang, Scene } from './types'
import type { BookKind } from './types'
import { DEFAULT_AI, DEFAULT_RULES, DEFAULT_SERIAL, DEFAULT_VOICE, typeInfo } from './types'
import { FANTASY_LISTS, FANTASY_STYLE, FANTASY_VERSION, fantasyVoice } from './defaults'
import { MY_VOICE } from './voice'
import { joinFrontmatter, parseEntry, parseScene, serializeEntry, serializeScene, splitFrontmatter } from './bible'
import { newId, slugify } from './text'
import { readCritique } from './critique'
import { exampleFiles } from './example'

const rawRead = (root: string, rel: string) => invoke<string>('read_text', { root, rel })
const write = (root: string, rel: string, content: string) => invoke<void>('write_text', { root, rel, content })
const mtime = (root: string, rel: string) => invoke<number>('file_mtime', { root, rel }).catch(() => 0)

// --- Safe sync ---------------------------------------------------------------------
// When each file was last read or written by Plume. If it changed on disk since
// (another computer, through OneDrive or Dropbox), Plume doesn't overwrite it:
// this version goes to a .conflict copy and the caller reloads the newer one.

const known = new Map<string, number>()
/** What each file held when Plume last read or wrote it: a sync tool that only touches the date changes nothing. */
const knownText = new Map<string, string>()
const key = (root: string, rel: string) => `${root}|${rel}`

export class Conflict extends Error {
  constructor(readonly rel: string, readonly copy: string) { super(`Changed elsewhere: ${rel}`) }
}

async function read(root: string, rel: string): Promise<string> {
  const text = await rawRead(root, rel)
  knownText.set(key(root, rel), text)
  mtime(root, rel).then(m => known.set(key(root, rel), m))
  return text
}

async function guarded(root: string, rel: string, content: string) {
  const k = key(root, rel)
  const before = known.get(k)
  const disk = before === undefined ? 0 : await mtime(root, rel)
  if (before !== undefined && before > 0 && disk > before + 1500 && (await rawRead(root, rel).catch(() => null)) !== (knownText.get(k) ?? null) && await exists(root, rel)) {
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')
    const copy = rel.replace(/\.md$/, `.conflict-${stamp}.md`)
    await write(root, copy, content)
    known.set(k, disk)
    throw new Conflict(rel, copy)
  }
  await write(root, rel, content)
  knownText.set(k, content)
  known.set(k, await mtime(root, rel))
}

/** Reads one file again after a conflict, so the newer version is the one shown. */
export const reread = (root: string, rel: string) => read(root, rel)

// Files whose header couldn't be read: a copy as it was goes to .plume/broken before Plume
// writes the file again with an empty header, and the book says which ones when it opens.
let broken: string[] = []
async function keepIfBroken(root: string, rel: string, text: string) {
  if (!splitFrontmatter(text).broken) return
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')
  await write(root, `.plume/broken/${stamp}-${rel.replace(/\//g, '__')}`, text).catch(() => {})
  broken.push(rel)
}
/** The files of the book just opened whose header couldn't be read (once). */
export function takeBroken(): string[] { const out = broken; broken = []; return out }
const exists = (root: string, rel: string) => invoke<boolean>('path_exists', { root, rel })
const list = (root: string, rel: string) => invoke<string[]>('list_files', { root, rel })
export const trash = (root: string, rel: string) => invoke<void>('move_to_trash', { root, rel })

export const isBook = (root: string) => exists(root, 'plume.json')

const isAbsolute = (p: string) => /^[A-Za-z]:[\\/]|^[\\/]{2}|^\//.test(p)
const parentOf = (p: string) => p.replace(/[\\/]+$/, '').replace(/[\\/][^\\/]*$/, '')

/** A book's series folder as an absolute path (stored relative to the book when they sit side by side). */
export function seriesRootOf(root: string, series: BookMeta['series']): string | null {
  if (!series?.path) return null
  if (isAbsolute(series.path)) return series.path
  return `${parentOf(root)}\\${series.path.replace(/^\.\.[\\/]/, '')}`
}

function normalizeMeta(raw: Partial<BookMeta>): BookMeta {
  const ai = { ...DEFAULT_AI, ...(raw.ai ?? {}) }
  ai.actions = { ...DEFAULT_AI.actions, ...(raw.ai?.actions ?? {}) }
  return {
    format: 1,
    id: typeof raw.id === 'string' && raw.id ? raw.id : undefined,
    uuid: typeof raw.uuid === 'string' && raw.uuid ? raw.uuid : undefined,
    cover: typeof raw.cover === 'string' && raw.cover ? raw.cover : undefined,
    title: raw.title ?? 'Untitled',
    author: raw.author ?? '',
    language: raw.language === 'en' ? 'en' : 'fr',
    order: Array.isArray(raw.order) ? raw.order : [],
    ai,
    voice: { ...DEFAULT_VOICE, ...(raw.voice ?? {}), rules: { ...DEFAULT_RULES, ...(raw.voice?.rules ?? {}) } },
    structure: raw.structure ?? { template: '', beats: [] },
    loose: Array.isArray(raw.loose) ? raw.loose : [],
    history: raw.history ?? {},
    goal: { book: 80000, daily: 500, ...(raw.goal ?? {}) },
    series: raw.series ?? null,
    map: raw.map ?? null,
    ignored: Array.isArray(raw.ignored) ? raw.ignored : [],
    dictionary: Array.isArray(raw.dictionary) ? raw.dictionary : [],
    ltIgnored: Array.isArray(raw.ltIgnored) ? raw.ltIgnored : [],
    edIgnore: Array.isArray(raw.edIgnore) ? raw.edIgnore : [],
    passes: Array.isArray(raw.passes) ? raw.passes : undefined,
    matter: raw.matter && typeof raw.matter === 'object' ? raw.matter : undefined,
    summary: raw.summary,
    foundation: raw.foundation && typeof raw.foundation === 'object' ? raw.foundation : undefined,
    sceneMode: raw.sceneMode && typeof raw.sceneMode === 'object' ? raw.sceneMode : undefined,
    kind: raw.kind === 'serial' ? 'serial' : undefined,
    serial: raw.kind === 'serial' || raw.serial ? { ...DEFAULT_SERIAL, ...(raw.serial ?? {}) } : undefined,
    arcs: raw.arcs && typeof raw.arcs === 'object' ? raw.arcs : undefined,
    upcomingArcs: Array.isArray(raw.upcomingArcs) && raw.upcomingArcs.length ? raw.upcomingArcs : undefined,
    threads: Array.isArray(raw.threads) ? raw.threads : undefined,
    fields: raw.fields && typeof raw.fields === 'object' ? raw.fields : undefined,
  }
}

async function readChapter(root: string, folder: string, files: string[]): Promise<Chapter> {
  let id = folder, title = folder, notes = ''
  let summary: string | undefined, summaryOf: string | undefined, part: string | undefined, goal: string | undefined, ending: string | undefined
  let hook: string | undefined, promise: string | undefined, arc: string | undefined, published: string | undefined, hookCheck: Chapter['hookCheck'], critique: Chapter['critique']
  let kind: Chapter['kind'] = 'chapter'
  try {
    const { data, body } = splitFrontmatter(await read(root, `manuscript/${folder}/chapter.md`))
    id = String(data.id ?? folder)
    // An untitled chapter stays untitled; the folder name is only for a missing chapter.md.
    title = String(data.title ?? '')
    if (data.kind === 'prologue' || data.kind === 'epilogue') kind = data.kind
    if (data.summary) { summary = String(data.summary); summaryOf = String(data.summaryOf ?? '') }
    if (data.part) part = String(data.part)
    if (data.goal) goal = String(data.goal)
    if (data.ending) ending = String(data.ending)
    if (data.hook) hook = String(data.hook)
    if (data.promise) promise = String(data.promise)
    if (data.arc) arc = String(data.arc)
    // YAML reads an unquoted date as a Date: keep it as the day it is.
    if (data.published) published = data.published instanceof Date ? data.published.toISOString().slice(0, 10) : String(data.published)
    if (data.hookCheck && typeof data.hookCheck === 'object') {
      const h = data.hookCheck as Record<string, unknown>
      hookCheck = { of: String(h.of ?? ''), hook: Number(h.hook) || 0, end: Number(h.end) || 0, note: String(h.note ?? '') }
    }
    critique = readCritique(data.critique, '', '') ?? undefined
    notes = body.trim()
  } catch { /* chapter.md missing: keep the folder name */ }
  const scenes: Scene[] = []
  for (const f of files) {
    try {
      const rel = `manuscript/${folder}/${f}`
      const text = await read(root, rel)
      await keepIfBroken(root, rel, text)
      scenes.push(parseScene(rel, text))
    } catch { /* moved away */ }
  }
  return { id, folder, kind, title, notes, summary, summaryOf, part, goal, ending, hook, promise, arc, published, hookCheck, critique, scenes }
}

export async function loadBook(root: string): Promise<Book> {
  const meta = normalizeMeta(JSON.parse(await read(root, 'plume.json')))
  const entries: Entry[] = []
  for (const p of await list(root, 'bible')) {
    const text = await read(root, p)
    await keepIfBroken(root, p, text)
    entries.push(parseEntry(p, text))
  }
  // A series' shared bible: its entries come with the book, unless the book has its own of that name.
  const sroot = seriesRootOf(root, meta.series)
  if (sroot) {
    try {
      for (const p of await list(sroot, 'bible')) {
        const e = { ...parseEntry(p, await read(sroot, p)), shared: true }
        if (!entries.some(x => x.slug === e.slug && x.type === e.type)) entries.push(e)
      }
    } catch { /* series folder moved or not synced yet */ }
  }
  let seriesPlan: Book['seriesPlan']
  if (sroot) {
    try { const plan = JSON.parse(await read(sroot, 'series.json')).plan; if (plan && typeof plan === 'object') seriesPlan = plan } catch { /* no plan yet */ }
  }
  // Scene files dropped into the folder by hand join their chapter, at the end.
  const order = meta.order.map(o => ({ folder: o.folder, scenes: [...o.scenes] }))
  for (const p of await list(root, 'manuscript')) {
    const [, folder, file] = p.split('/')
    if (!file || file === 'chapter.md' || p.split('/').length !== 3) continue
    let ch = order.find(o => o.folder === folder)
    if (!ch) order.push(ch = { folder, scenes: [] })
    if (!ch.scenes.includes(file)) ch.scenes.push(file)
  }
  const chapters: Chapter[] = []
  for (const o of order) chapters.push(await readChapter(root, o.folder, o.scenes))
  meta.order = order
  return { root, meta, entries, chapters, seriesPlan }
}

export const orderOf = (chapters: Chapter[]) =>
  chapters.map(c => ({ folder: c.folder, scenes: c.scenes.map(s => s.path.split('/').pop()!) }))

export const saveMeta = (book: Book) =>
  write(book.root, 'plume.json', JSON.stringify({ ...book.meta, order: orderOf(book.chapters) }, null, 2) + '\n')

/** Writes the series plan into series.json, keeping what else the file holds. */
export async function saveSeriesPlan(book: Book) {
  const sroot = seriesRootOf(book.root, book.meta.series)
  if (!sroot) return
  let data: Record<string, unknown> = {}
  try { data = JSON.parse(await read(sroot, 'series.json')) } catch { /* new file */ }
  await write(sroot, 'series.json', JSON.stringify({ ...data, plan: book.seriesPlan ?? {} }, null, 2) + '\n')
}

export const saveScene = (root: string, s: Scene) => guarded(root, s.path, serializeScene(s))
export const saveEntry = (root: string, e: Entry) => guarded(root, e.path, serializeEntry(e))
export const saveChapter = (root: string, c: Chapter) =>
  write(root, `manuscript/${c.folder}/chapter.md`, joinFrontmatter({ id: c.id, title: c.title, kind: c.kind === 'chapter' ? undefined : c.kind, summary: c.summary, summaryOf: c.summaryOf, part: c.part || undefined, goal: c.goal || undefined, ending: c.ending || undefined, hook: c.hook || undefined, promise: c.promise || undefined, arc: c.arc || undefined, published: c.published || undefined, hookCheck: c.hookCheck, critique: c.critique }, c.notes ? `\n${c.notes}\n` : '\n'))

const unique = (base: string, taken: Set<string>) => {
  let s = base, i = 2
  while (taken.has(s)) s = `${base}-${i++}`
  return s
}

export function makeEntry(book: Book, type: EntryType, name: string): Entry {
  const info = typeInfo(type)
  const slug = unique(slugify(name), new Set(book.entries.map(e => e.slug)))
  return {
    slug, type, name, aliases: [], include: 'auto', links: [], short: '', facts: [], extra: {},
    path: `bible/${info.folder}/${slug}.md`,
    full: info.headings[book.meta.language].map(h => `### ${h}\n`).join('\n'),
  }
}

export function makeChapter(book: Book, title: string): Chapter {
  const folder = unique(`ch-${slugify(title)}`, new Set(book.chapters.map(c => c.folder)))
  return { id: newId(), folder, kind: 'chapter', title, notes: '', scenes: [] }
}

export function makeScene(chapter: Chapter, title: string): Scene {
  const taken = new Set(chapter.scenes.map(s => s.path.split('/').pop()!.replace(/\.md$/, '')))
  const file = unique(`sc-${slugify(title)}`, taken)
  return { id: newId(), path: `manuscript/${chapter.folder}/${file}.md`, title, pov: null, status: 'draft', text: '', extra: {} }
}

/** The empty style guide of the first versions: a book that still has it gets the fantasy one. */
export const STOCK_STYLE: Record<Lang, string> = {
  fr: '### Voix\n\n### Temps\nPassé simple.\n\n### Point de vue\n\n### Mots à éviter\n',
  en: '### Voice\n\n### Tense\nPast tense.\n\n### POV rules\n\n### Words to avoid\n',
}

/** Writes the example book into an empty folder and opens it. */
export async function createExample(root: string, language: Lang): Promise<Book> {
  if (await isBook(root)) throw new Error('This folder already holds a book.')
  for (const [rel, text] of Object.entries(exampleFiles(language))) await write(root, rel, text)
  return loadBook(root)
}

/** What a web novel starts with: Royal Road-length chapters of one scene, no total word goal. */
export function serialDefaults(meta: BookMeta): Partial<BookMeta> {
  return { kind: 'serial', serial: { ...DEFAULT_SERIAL, ...(meta.serial ?? {}) }, ai: { ...meta.ai, chapterWords: [2000, 3500] }, goal: { ...meta.goal, book: 0 }, sceneMode: meta.sceneMode ?? { kind: 'one' } }
}

/**
 * `ownVoice`: you wrote your voice for this language (Settings → Voice). The book then
 * starts with it alone: an empty style guide, no scene rules, only the AI-isms list.
 * Otherwise it starts with the fantasy voice.
 */
export async function createBook(root: string, title: string, author: string, language: Lang, kind: BookKind = 'book', ownVoice = false): Promise<Book> {
  if (await isBook(root)) throw new Error('This folder already holds a book.')
  let meta = normalizeMeta({ title, author, language })
  if (kind === 'serial') meta = { ...meta, ...serialDefaults(meta) }
  meta.voice = ownVoice
    ? { ...DEFAULT_VOICE, prompt: MY_VOICE, rules: { ...DEFAULT_RULES, dashDialogue: language === 'fr' }, defaults: FANTASY_VERSION }
    : fantasyVoice(language)
  const style: Entry = { slug: 'style', type: 'style', path: 'bible/style.md', name: language === 'fr' ? 'Guide de style' : 'Style guide', aliases: [], include: 'always', links: [], short: '', full: ownVoice ? STOCK_STYLE[language] : FANTASY_STYLE[language], facts: [], extra: {} }
  const book: Book = { root, meta, entries: [style], chapters: [] }
  const ch = makeChapter(book, language === 'fr' ? 'Chapitre 1' : 'Chapter 1')
  ch.scenes.push(makeScene(ch, language === 'fr' ? 'Scène 1' : 'Scene 1'))
  book.chapters.push(ch)
  await saveEntry(root, style)
  for (const l of FANTASY_LISTS[language].slice(0, ownVoice ? 1 : undefined)) {
    const e = { ...makeEntry(book, 'wordlist', l.name), full: l.full }
    book.entries.push(e)
    await saveEntry(root, e)
  }
  await saveChapter(root, ch)
  await saveScene(root, ch.scenes[0])
  await saveMeta(book)
  return book
}
