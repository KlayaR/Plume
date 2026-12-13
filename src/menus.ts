// The content of every right-click menu, one function per place. Screens call
// these with what was clicked; the menu itself is drawn by ContextMenuHost.
import { fixFlagged, openEdit } from './edit'
import { isVoiceSample } from './lib/context'
import type { EditorView } from '@codemirror/view'
import { ask as askDialog } from '@tauri-apps/plugin-dialog'
import { findScene, useStore } from './store'
import { askText, tidy, type MenuItem } from './contextMenu'
import { t } from './i18n'
import { buildMatcher, findMentions } from './lib/context'
import { allowedKinds, chapterLabels } from './lib/chapters'
import { stripInline } from './lib/inline'
import { pasteText } from './lib/paste'
import { countWords, foldText, locateQuote } from './lib/text'
import { ENTRY_TYPES, RANKS, typeInfo, VOICE_TYPES, type ActionId, type Entry, type EntryType, type FieldDef, type Include, type Scene, type SceneStatus } from './lib/types'
import { accept, discard, getEditorView, retry, runAction, writeChapter, writeFromPlan } from './editor/actions'
import { proposalField } from './editor/cm'
import { insertPlaceholder, toggleInline, unknownNames } from './editor/marks'
import { canJoin, cutToDarlings, removeComment, splitHere } from './writing'
import { addField, hasField, removeField, renamedValues, renameField, setFieldSend } from './lib/fields'
import { putOnGrid } from './grids'
import { removeItem, sendToCard, sendToEntry, sendToGrid, sendToLoose, sendToNewEntry, sendToScene, updateItem, type ScratchItem } from './scratch'
import { boxOwner, dayOf, isLitRPG, isLocked, isSerial, mergeStats, readBox, systemBoxes } from './lib/serial'
import { mergeAbilities, mergeItems, readGains } from './lib/progression'
import { chapterTitleFor, royalRoadHtml, royalRoadText } from './lib/export'

/** A chapter on the clipboard as Royal Road's editor takes it: paragraphs, italics, scene breaks, system boxes as tables. */
export const copyForRoyalRoad = (chapterId: string) => copyChapter(chapterId, t('Chapter copied: paste it into Royal Road’s editor.'))

/**
 * A chapter on the clipboard with its italics, for a proofreader outside Plume (Antidote, Word):
 * paste it there, correct, and bring the corrections back by hand or paste the chapter back.
 */
export const copyForProofing = (chapterId: string) => copyChapter(chapterId, t('Chapter copied: paste it into Antidote or Word to proofread it.'))

async function copyChapter(chapterId: string, done: string) {
  const st = useStore.getState()
  const book = st.book!
  const c = book.chapters.find(x => x.id === chapterId)
  if (!c) return
  const html = royalRoadHtml(book, c), text = royalRoadText(book, c)
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })])
  } catch {
    // No rich clipboard: plain text still pastes, without italics.
    try { await navigator.clipboard.writeText(text) } catch { st.notify('error', t('The system did not allow writing to the clipboard.')); return }
  }
  st.notify('ok', done)
}
import { deleteMessage, turnIntoEntries, useChat } from './chat'

const NAMED_TYPES: EntryType[] = ENTRY_TYPES.map(x => x.type).filter(x => !['style', 'wordlist', 'excerpt'].includes(x))

// --- Text ------------------------------------------------------------------------------

async function pasteInto(view: EditorView, plain: boolean) {
  let text = ''
  try { text = await navigator.clipboard.readText() } catch { useStore.getState().notify('warn', t('The system did not allow reading the clipboard. Use Ctrl+V.')); return }
  if (!text) return
  const sel = view.state.selection.main
  const line = view.state.doc.lineAt(sel.from)
  const out = plain ? text.replace(/\r\n?/g, '\n') : pasteText('', text, useStore.getState().book!.meta.language, view.state.sliceDoc(line.from, sel.from))
  view.dispatch({ ...view.state.replaceSelection(out), scrollIntoView: true, userEvent: 'input.paste' })
  view.focus()
}

function readAloud(text: string) {
  const synth = window.speechSynthesis
  if (!synth) return
  if (synth.speaking) { synth.cancel(); return }
  const lang = useStore.getState().book!.meta.language
  const u = new SpeechSynthesisUtterance(stripInline(text))
  u.lang = lang === 'fr' ? 'fr-FR' : 'en-US'
  const voice = synth.getVoices().find(v => v.lang.toLowerCase().startsWith(lang))
  if (voice) u.voice = voice
  synth.speak(u)
}

/** The menu of the manuscript text: edit, ask Claude, notes, and what is under the pointer (a name, a comment, a proposal). */
export function editorMenu(view: EditorView, pos: number): MenuItem[] {
  const st = useStore.getState()
  const book = st.book!
  const doc = view.state.doc
  const sel = view.state.selection.main
  const has = !sel.empty
  const text = view.state.sliceDoc(sel.from, sel.to)
  const line = doc.lineAt(pos)
  const items: (MenuItem | false)[] = []
  const ai = (a: ActionId) => () => { view.focus(); runAction(a, '', {}) }

  if (view.state.field(proposalField, false)) {
    items.push({ label: t('Accept the proposal'), onClick: () => accept() }, { label: t('Retry'), onClick: () => retry() }, { label: t('Discard the proposal'), onClick: () => discard() }, { separator: true })
  }

  // A bible name under the pointer.
  const matcher = buildMatcher(book.entries, true)
  const mention = findMentions(line.text, matcher).find(m => pos >= line.from + m.from && pos <= line.from + m.to)
  const entry = mention && book.entries.find(e => e.slug === mention.slug)
  if (entry) {
    items.push({ label: t('Open {name}', { name: entry.name }), onClick: () => st.showEntry(entry.slug) })
    if (useStore.getState().view === 'manuscript') items.push({ label: t('Open {name} beside', { name: entry.name }), onClick: () => { st.setPrefs({ dual: 'bible' }); st.showEntry(entry.slug) } })
    const alias = text.trim()
    if (has && alias.length >= 2 && alias.length <= 40 && !alias.includes('\n') && foldText(alias) !== foldText(entry.name) && !entry.aliases.some(a => foldText(a) === foldText(alias))) {
      items.push({ label: t('Add “{text}” as an alias of {name}', { text: alias, name: entry.name }), onClick: () => st.updateEntry(entry.slug, { aliases: [...entry.aliases, alias] }) })
    }
    items.push({ separator: true })
  }

  // A capitalised name the bible doesn't know.
  const ignored = new Set((book.meta.ignored ?? []).map(foldText))
  const unknown = unknownNames(line.text, matcher, ignored).find(u => pos >= line.from + u.from && pos <= line.from + u.to)
  if (unknown) {
    items.push({
      label: t('Add “{name}” to the bible as…', { name: unknown.name }),
      sub: NAMED_TYPES.map(ty => ({ label: t(typeInfo(ty).label), onClick: () => {
        const e = st.addEntry(ty, unknown.name)
        st.notify('ok', t('{name} added to the bible.', { name: unknown.name }), { label: t('Open'), run: () => st.showEntry(e.slug) })
      } })),
    }, { label: t('Ignore “{name}”', { name: unknown.name }), onClick: () => st.updateMeta({ ignored: [...(book.meta.ignored ?? []), unknown.name] }) }, { separator: true })
  }

  // LitRPG: a status box under the pointer can update its character's stats from this chapter on.
  const box = isLitRPG(book) ? systemBoxes(doc.toString()).find(b => pos >= b.from && pos <= b.to) : undefined
  if (box) {
    const found = findScene(book, st.sceneId)
    const read = readBox(box.lines)
    const owner = found && boxOwner(book, read, found.scene.pov)
    const gained = readGains(box.lines)
    if (found && owner && (read.stats.length || gained.abilities.length || gained.items.length)) {
      items.push({ label: t('Update {name}’s stats from this box', { name: owner.name }), onClick: () => {
        const n = found.number || 1
        st.updateEntry(owner.slug, {
          ...(read.stats.length ? { stats: mergeStats(owner.stats, read.stats, n) } : {}),
          ...(gained.abilities.length ? { abilities: mergeAbilities(owner.abilities, gained.abilities, n) } : {}),
          ...(gained.items.length ? { items: mergeItems(owner.items, gained.items, n) } : {}),
        })
        st.notify('ok', t('{name}: {n} stats from chapter {ch}.', { name: owner.name, n: read.stats.length + gained.abilities.length + gained.items.length, ch: n }), { label: t('Open'), run: () => st.showEntry(owner.slug) })
      } }, { separator: true })
    }
  }

  if (isLitRPG(book) && st.sceneId) items.push({ label: t('Plan a fight in this scene…'), onClick: () => useStore.setState({ dialog: 'fight' }) }, { separator: true })

  // A margin comment under the pointer.
  const scene = findScene(book, st.sceneId)?.scene
  const full = doc.toString()
  const comment = scene?.comments?.find(c => { const at = locateQuote(full, c.quote, c.at); return at >= 0 && pos >= at && pos <= at + c.quote.length })
  if (scene && comment) {
    items.push({ label: t('Show this comment in the margin'), onClick: () => st.setPrefs({ rightTab: 'notes', mode: 'write' }) }, { label: t('Delete this comment'), danger: true, onClick: () => removeComment(scene.id, comment.id) }, { separator: true })
  }

  items.push(
    { label: t('Cut'), disabled: !has, onClick: () => { navigator.clipboard?.writeText(text); view.dispatch(view.state.replaceSelection('')); view.focus() } },
    { label: t('Copy'), disabled: !has, onClick: () => { navigator.clipboard?.writeText(text) } },
    { label: t('Paste'), onClick: () => pasteInto(view, false) },
    { label: t('Paste as plain text'), onClick: () => pasteInto(view, true) },
    { label: t('Select all'), onClick: () => { view.dispatch({ selection: { anchor: 0, head: doc.length } }); view.focus() } },
    { separator: true },
  )
  if (has) items.push({ label: t('Italic'), onClick: () => { toggleInline(view, '*'); view.focus() } }, { label: t('Bold'), onClick: () => { toggleInline(view, '**'); view.focus() } }, { separator: true })

  items.push({ header: t('Ask Claude') })
  if (has) {
    items.push(
      { label: t('Rewrite'), onClick: ai('rewrite') }, { label: t('Expand'), onClick: ai('expand') }, { label: t('Shorten'), onClick: ai('shorten') },
      { label: t('Show it'), onClick: ai('show') }, { label: t('Sharpen dialogue'), onClick: ai('dialogue') },
      { label: t('Synonyms'), disabled: text.length > 60, onClick: () => useStore.setState({ dialog: 'synonyms' }) },
    )
  } else {
    items.push({ label: t('Continue from here'), onClick: ai('continue') }, { label: t('Describe here'), onClick: ai('describe') })
  }
  items.push({ separator: true })
  if (has) {
    items.push(
      { label: t('Comment on this…'), onClick: () => st.setPrefs({ rightTab: 'notes', mode: 'write' }) },
      { label: t('Cut to the darlings drawer'), onClick: () => { if (scene) cutToDarlings(view, scene.id) } },
    )
  }
  items.push({ label: t('Drop a placeholder'), onClick: () => { insertPlaceholder(view); view.focus() } })
  if (scene && !has) items.push({ label: t('Split the scene here') + ' (Ctrl+Shift+Enter)', onClick: () => splitHere(view, scene.id) })
  if (scene && canJoin(scene.id)) items.push({ label: t('Join with the previous scene'), onClick: () => st.joinScene(scene.id) })
  if (has) {
    items.push(
      { label: window.speechSynthesis?.speaking ? t('Stop reading') : t('Read aloud'), onClick: () => readAloud(text) },
      { label: t('Search the book for this'), onClick: () => useStore.setState({ dialog: 'find' }) },
      { label: t('New bible entry from this'), disabled: text.length > 60, onClick: () => useStore.setState({ dialog: 'entry' }) },
    )
  }
  return items.filter(Boolean) as MenuItem[]
}

// --- Scenes and chapters ---------------------------------------------------------------------

const STATUSES: [SceneStatus, string][] = [['draft', 'Draft'], ['revised', 'Revised'], ['done', 'Done']]

function statusAndPov(scene: Scene): MenuItem[] {
  const st = useStore.getState()
  const characters = st.book!.entries.filter(e => e.type === 'character').sort((a, b) => a.name.localeCompare(b.name))
  return [
    { label: t('Status'), sub: STATUSES.map(([id, label]) => ({ label: t(label), checked: scene.status === id, onClick: () => st.updateScene(scene.id, { status: id }) })) },
    { label: t('Point of view'), sub: [{ label: t('None'), checked: !scene.pov, onClick: () => st.updateScene(scene.id, { pov: null }) }, ...characters.map(c => ({ label: c.name, checked: scene.pov === c.slug, onClick: () => st.updateScene(scene.id, { pov: c.slug }) }))] },
  ]
}

/** A scene right after another one, with the same text and card. */
export function duplicateScene(sceneId: string) {
  const st = useStore.getState()
  const found = findScene(st.book, sceneId)
  if (!found) return
  const id = st.addScene(found.chapter.id, `${found.scene.title} (${t('copy')})`, { stay: true })
  const { text, note, pov, time, place, lines } = found.scene
  st.updateScene(id, { text, note, pov, time, place, lines, status: 'draft' })
  st.moveScene(id, found.chapter.id, found.index + 1)
}

export function sceneMenu(sceneId: string, opts: { card?: boolean } = {}): MenuItem[] {
  const st = useStore.getState()
  const book = st.book!
  const found = findScene(book, sceneId)
  if (!found) return []
  const { scene, chapter } = found
  const labels = chapterLabels(book.chapters, book.meta.language)
  const lines = book.entries.filter(e => e.type === 'storyline')
  return [
    { label: t('Write it'), onClick: () => st.selectScene(sceneId) },
    { label: t('Write it from the plan (Claude)'), disabled: !scene.note?.trim() && !scene.beats?.length, onClick: () => writeFromPlan(sceneId) },
    opts.card && st.view !== 'manuscript' && { label: t('Open in the second pane'), onClick: () => { st.setPrefs({ dual: 'manuscript' }); st.selectScene(sceneId) } },
    { label: t('Rename…'), onClick: async () => { const v = await askText(t('Scene title'), scene.title); if (v?.trim()) st.updateScene(sceneId, { title: v.trim() }) } },
    !st.prefs.simple && { label: t('Put on the grid'), onClick: () => putOnGrid({ kind: 'scene', id: sceneId }) },
    { separator: true },
    ...statusAndPov(scene),
    opts.card && lines.length > 0 && { label: t('Story lines'), sub: lines.map(l => ({ label: l.name, checked: !!scene.lines?.includes(l.slug), onClick: () => st.updateScene(sceneId, { lines: scene.lines?.includes(l.slug) ? scene.lines.filter(x => x !== l.slug) : [...(scene.lines ?? []), l.slug] }) })) },
    // Sent to Claude as a sample of your voice, first, whoever typed it; unticked, never. Untouched, Plume decides (revised scenes mostly yours).
    { label: t('Sample of my voice'), checked: isVoiceSample(scene), disabled: !scene.text.trim(),
      title: t('Claude reads it as an example of how you write. Use it for a scene whose tone you want kept, even one Claude drafted and you reworked.'),
      onClick: () => st.updateScene(sceneId, { voiceRef: !isVoiceSample(scene) }) },
    book.chapters.length > 1 && { label: t('Move to chapter'), sub: book.chapters.map((c, i) => ({ label: `${labels[i].label}${c.title && c.title !== labels[i].label ? ` · ${c.title}` : ''}`, checked: c.id === chapter.id, disabled: c.id === chapter.id, onClick: () => st.moveScene(sceneId, c.id, c.scenes.length) })) },
    { separator: true },
    { label: t('New scene after'), onClick: () => { const id = st.addScene(chapter.id, `${t('Scene')} ${chapter.scenes.length + 1}`, { stay: true }); st.moveScene(id, chapter.id, found.index + 1) } },
    { label: t('Duplicate'), onClick: () => duplicateScene(sceneId) },
    { separator: true },
    { label: t('Remove scene'), danger: true, onClick: async () => { if (await askDialog(t('Move "{title}" to the book\'s trash folder?', { title: scene.title }), { title: t('Remove scene'), kind: 'warning' })) st.removeScene(sceneId) } },
  ].filter(Boolean) as MenuItem[]
}

export function chapterMenu(chapterId: string): MenuItem[] {
  const st = useStore.getState()
  const book = st.book!
  const i = book.chapters.findIndex(c => c.id === chapterId)
  const c = book.chapters[i]
  if (!c) return []
  const serial = isSerial(book)
  const kinds = allowedKinds(i, book.chapters.length, serial)
  const kindNames = { chapter: 'Numbered chapter', prologue: 'Prologue', epilogue: 'Epilogue' }
  const words = c.scenes.reduce((n, s) => n + countWords(s.text), 0)
  const locked = isLocked(c, st.unlocked)
  return [
    { label: t('New scene'), onClick: () => st.addScene(chapterId, `${t('Scene')} ${c.scenes.length + 1}`) },
    { label: t('Edit this chapter (Claude)…'), disabled: !c.scenes.some(s => s.text.trim()) || locked, onClick: () => openEdit(chapterId) },
    { label: t('Fix what’s flagged (Claude)…'), disabled: !c.scenes.some(s => s.text.trim()) || locked, onClick: () => fixFlagged(c.scenes.map(s => s.id)) },
    { label: t('Copy for Antidote or Word'), disabled: !words, onClick: () => copyForProofing(chapterId) },
    ...(serial ? [
      { separator: true },
      c.published
        ? { label: t('Published on {day}: mark as not published', { day: c.published }), onClick: () => st.publishChapter(chapterId, null) }
        : { label: t('Mark as published today'), disabled: !words, onClick: () => st.publishChapter(chapterId, dayOf(new Date())) },
      { label: t('Copy for Royal Road'), disabled: !words, onClick: () => copyForRoyalRoad(chapterId) },
      { label: t('Copy the title'), onClick: () => { navigator.clipboard?.writeText(chapterTitleFor(book, i)); st.notify('ok', t('Title copied.')) } },
      { label: c.arc ? t('Arc: {title}…', { title: c.arc }) : t('Start an arc here…'), onClick: async () => { const v = await askText(t('Title of the arc that starts here (empty: none)'), c.arc ?? ''); if (v !== null) st.updateChapter(chapterId, { arc: v.trim() }) } },
    ] as MenuItem[] : []),
    c.scenes.some(s => s.text.trim()) && { label: t('Sample of my voice: the whole chapter'), checked: c.scenes.filter(s => s.text.trim()).every(isVoiceSample),
      title: t('Claude reads its scenes as examples of how you write.'),
      onClick: () => { const on = !c.scenes.filter(s => s.text.trim()).every(isVoiceSample); c.scenes.filter(s => s.text.trim()).forEach(s => st.updateScene(s.id, { voiceRef: on })) } },
    { label: t('Write the chapter from the plan (Claude)'), disabled: !c.scenes.some(s => !s.text.trim() && (s.note?.trim() || s.beats?.length)), onClick: () => writeChapter(chapterId) },
    { label: t('Rename…'), onClick: async () => { const v = await askText(t('Chapter title'), c.title); if (v !== null) st.updateChapter(chapterId, { title: v.trim() }) } },
    kinds.length > 1 && { label: t('Kind'), sub: kinds.map(k => ({ label: t(kindNames[k]), checked: c.kind === k, onClick: () => st.updateChapter(chapterId, { kind: k }) })) },
    serial
      ? { label: c.part ? t('Volume: {title}…', { title: c.part }) : t('Start a volume here…'), onClick: async () => { const v = await askText(t('Title of the volume that starts here (empty: none)'), c.part ?? ''); if (v !== null) st.updateChapter(chapterId, { part: v.trim() }) } }
      : { label: c.part ? t('Part: {title}…', { title: c.part }) : t('Start a part here…'), onClick: async () => { const v = await askText(t('Title of the part that starts here (empty: none)'), c.part ?? ''); if (v !== null) st.updateChapter(chapterId, { part: v.trim() }) } },
    { separator: true },
    { label: t('Move up'), disabled: i === 0, onClick: () => st.moveChapter(chapterId, i - 1) },
    { label: t('Move down'), disabled: i === book.chapters.length - 1, onClick: () => st.moveChapter(chapterId, i + 1) },
    { separator: true },
    { label: t('Delete the chapter'), danger: true, onClick: async () => {
      const ok = await askDialog(t('Move the chapter "{title}" ({n} scenes, {w} words) to the book\'s trash folder?', { title: c.title || t('Untitled'), n: c.scenes.length, w: words }), { title: t('Delete the chapter'), kind: 'warning' })
      if (ok) st.removeChapter(chapterId)
    } },
  ].filter(Boolean) as MenuItem[]
}

/** Right-click on empty space of the plan board or the chapter list. */
export function newThingsMenu(): MenuItem[] {
  const st = useStore.getState()
  const fr = st.book!.meta.language === 'fr'
  return [{ label: t('New chapter'), onClick: () => st.addChapter(`${fr ? 'Chapitre' : 'Chapter'} ${st.book!.chapters.filter(c => c.kind === 'chapter').length + 1}`, { stay: true }) }]
}

// --- Scratch pad -------------------------------------------------------------------------------

const NEW_AS: EntryType[] = ['character', 'place', 'object', 'lore']

/** One item of the pad: keep it, pin it, send it where it belongs. */
export function scratchMenu(item: ScratchItem): MenuItem[] {
  const st = useStore.getState()
  const book = st.book!
  const entries = book.entries.filter(e => !VOICE_TYPES.includes(e.type))
  // The entries the note talks about come first.
  const named = new Set(findMentions(item.text, buildMatcher(entries, true)).map(m => m.slug))
  const first = [...entries].sort((a, b) => Number(named.has(b.slug)) - Number(named.has(a.slug)) || a.name.localeCompare(b.name)).slice(0, 12)
  const target = item.name ? entries.find(e => [e.name, ...e.aliases].some(n => foldText(n) === foldText(item.name!))) : undefined
  const fresh = async (type: EntryType) => {
    const name = item.name ?? (await askText(t('Name of the new entry')))?.trim()
    if (name) sendToNewEntry(item, type, name)
  }
  const newRows = NEW_AS.map(ty => ({ label: t('New: {type}', { type: t(typeInfo(ty).label) }), onClick: () => fresh(ty) }))
  return tidy([
    item.name ? (target
      ? { label: t('Add to {name}', { name: target.name }), onClick: () => sendToEntry(item, target.slug) }
      : { label: t('New: “{name}”', { name: item.name }), sub: NEW_AS.map(ty => ({ label: t(typeInfo(ty).label), onClick: () => fresh(ty) })) }) : null,
    !!item.name && { separator: true },
    item.inbox && { label: t('Keep as a note'), onClick: () => updateItem(item.id, { inbox: undefined, kind: 'note' }) },
    item.inbox && { label: t('Keep as a task'), onClick: () => updateItem(item.id, { inbox: undefined, kind: 'task' }) },
    !item.inbox && { label: item.kind === 'note' ? t('Turn into a task') : t('Turn into a note'), onClick: () => updateItem(item.id, { kind: item.kind === 'note' ? 'task' : 'note', done: undefined }) },
    { label: item.pinned ? t('Unpin') : t('Pin to the top'), onClick: () => updateItem(item.id, { pinned: item.pinned ? undefined : true }) },
    { separator: true },
    { header: t('Send to') },
    { label: t('The scene, at the cursor'), disabled: !getEditorView(), onClick: () => sendToScene(item) },
    { label: t('A new card in this chapter'), disabled: !book.chapters.length, onClick: () => sendToCard(item) },
    { label: t('The loose ideas (Plan)'), onClick: () => sendToLoose(item) },
    !st.prefs.simple && { label: t('The grid (Plan)'), onClick: () => sendToGrid(item) },
    { label: t('A bible entry'), sub: [...first.map(e => ({ label: e.name, onClick: () => sendToEntry(item, e.slug) })), { separator: true }, ...newRows] },
    { separator: true },
    { label: t('Delete'), danger: true, onClick: () => removeItem(item.id) },
  ])
}

// --- Bible -------------------------------------------------------------------------------------

const INCLUDES: [Include, string][] = [['auto', 'When mentioned'], ['always', 'Always'], ['never', 'Never (unless @-mentioned)'], ['secret', 'Secret: never, not even @-mentioned']]

export function entryMenu(slug: string): MenuItem[] {
  const st = useStore.getState()
  const book = st.book!
  const e = book.entries.find(x => x.slug === slug)
  if (!e) return []
  const plain = ['style', 'wordlist', 'excerpt'].includes(e.type)
  return [
    { label: t('Open'), onClick: () => st.showEntry(slug) },
    st.view !== 'bible' && { label: t('Open in the second pane'), onClick: () => { st.setPrefs({ dual: 'bible' }); st.showEntry(slug) } },
    !st.prefs.simple && !plain && { label: t('Put on the grid'), onClick: () => putOnGrid({ kind: 'entry', id: slug }) },
    !plain && { separator: true },
    !plain && { label: t('Sent to the AI'), sub: INCLUDES.map(([id, label]) => ({ label: t(label), checked: e.include === id, onClick: () => st.updateEntry(slug, { include: id }) })) },
    e.type === 'character' && { label: t('Rank'), sub: [...RANKS.map(([id, label]) => ({ label: t(label), checked: e.rank === id, onClick: () => st.updateEntry(slug, { rank: id }) })), { label: t('No rank'), checked: !e.rank, onClick: () => st.updateEntry(slug, { rank: undefined }) }] },
    !plain && { label: t('Detect the name in the text'), checked: e.detect !== false, onClick: () => st.updateEntry(slug, { detect: e.detect === false ? undefined : false }) },
    !plain && { label: t('Add a tag…'), onClick: async () => { const v = await askText(t('Tag'), '', t('villains, act 2, magic users')); const tag = v?.trim(); if (tag && !e.tags?.includes(tag)) st.updateEntry(slug, { tags: [...(e.tags ?? []), tag] }) } },
    !plain && !!e.tags?.length && { label: t('Remove a tag'), sub: e.tags.map(tag => ({ label: tag, onClick: () => st.updateEntry(slug, { tags: e.tags!.filter(x => x !== tag) }) })) },
    !!book.meta.series && e.type !== 'style' && { label: t('Shared with every book of the series'), checked: !!e.shared, onClick: () => st.shareEntry(slug, !e.shared) },
    e.type !== 'style' && { separator: true },
    { label: t('Earlier versions…'), onClick: () => useStore.setState({ dialog: 'history', dialogArg: slug }) },
    !plain && { label: t('Export the bible…'), onClick: () => useStore.setState({ dialog: 'export', dialogArg: 'bible' }) },
    e.type !== 'style' && { label: t('Duplicate'), onClick: () => duplicateEntry(e) },
    e.type !== 'style' && { label: t('Remove entry'), danger: true, onClick: async () => { if (await askDialog(t('Move "{title}" to the book\'s trash folder?', { title: e.name }), { title: t('Remove entry'), kind: 'warning' })) st.removeEntry(slug) } },
  ].filter(Boolean) as MenuItem[]
}

/** A copy of an entry under a new name (aliases are not copied: two entries must not answer to one name). */
export function duplicateEntry(e: Entry) {
  const st = useStore.getState()
  const copy = st.addEntry(e.type, `${e.name} (${t('copy')})`)
  st.updateEntry(copy.slug, { short: e.short, full: e.full, facts: e.facts, links: e.links, sends: e.sends, tags: e.tags, rank: e.rank, voice: e.voice, knows: e.knows, unaware: e.unaware, include: e.include, notes: e.notes, detect: e.detect, fields: e.fields })
}

/** Asks for a field's name and sets it up for every entry of the type. */
export async function newField(type: EntryType) {
  const name = (await askText(t('New field for every {type}', { type: t(typeInfo(type).label).toLowerCase() }), '', t('Age, Role, Home…')))?.trim()
  if (!name) return
  const st = useStore.getState()
  if (hasField(st.book!.meta.fields, type, name)) return st.notify('warn', t('There is already a field called {name}.', { name }))
  st.updateMeta({ fields: addField(st.book!.meta.fields, type, name) })
}

/** One field of a type of entry: its name, when Claude reads it, taking it away. */
export function fieldMenu(type: EntryType, def: FieldDef): MenuItem[] {
  const st = useStore.getState()
  const all = () => useStore.getState().book!.meta.fields
  const rename = async () => {
    const to = (await askText(t('Rename the field'), def.name))?.trim()
    if (!to || to === def.name) return
    if (all()?.[type]?.some(d => d.name !== def.name && foldText(d.name) === foldText(to))) return st.notify('warn', t('There is already a field called {name}.', { name: to }))
    st.groupChanges(to, () => {
      st.updateMeta({ fields: renameField(all(), type, def.name, to) })
      for (const { slug, fields } of renamedValues(useStore.getState().book!.entries, type, def.name, to)) st.updateEntry(slug, { fields })
    })
  }
  return [
    { label: t('Rename…'), onClick: rename },
    { label: t('Sent to the AI'), sub: [
      { label: t('With the full version'), checked: !def.send, onClick: () => st.updateMeta({ fields: setFieldSend(all(), type, def.name, undefined) }) },
      { label: t('Always'), checked: def.send === 'always', onClick: () => st.updateMeta({ fields: setFieldSend(all(), type, def.name, 'always') }) },
      { label: t('Never'), checked: def.send === 'never', onClick: () => st.updateMeta({ fields: setFieldSend(all(), type, def.name, 'never') }) },
    ] },
    { separator: true },
    { label: t('Remove the field'), danger: true, onClick: () => { st.updateMeta({ fields: removeField(all(), type, def.name) }); st.notify('ok', t('Field removed. The values stay in the files, and come back if you add it again.')) } },
  ]
}

// --- Chat --------------------------------------------------------------------------------------

export function messageMenu(index: number): MenuItem[] {
  const m = useChat.getState().messages[index]
  if (!m) return []
  const st = useStore.getState()
  return [
    { label: t('Copy'), onClick: () => { navigator.clipboard?.writeText(m.text) } },
    m.role === 'assistant' && { label: t('Insert in the manuscript'), onClick: () => {
      const v = getEditorView()
      if (!v) return st.notify('warn', t('Open a scene in the Manuscript first.'))
      v.dispatch({ ...v.state.replaceSelection(m.text), scrollIntoView: true })
      v.focus()
    } },
    { label: t('Turn into entries'), onClick: () => turnIntoEntries() },
    { separator: true },
    { label: t('Delete the message'), danger: true, onClick: () => deleteMessage(index) },
  ].filter(Boolean) as MenuItem[]
}

// --- Page view -----------------------------------------------------------------------------------

export function paragraphMenu(sceneId: string, goEdit: () => void): MenuItem[] {
  return [{ label: t('Edit this paragraph'), onClick: goEdit }, { label: t('Go to the scene'), onClick: () => { useStore.getState().setPrefs({ page: false }); useStore.getState().selectScene(sceneId) } }]
}
