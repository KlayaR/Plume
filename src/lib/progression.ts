// LitRPG and progression fantasy: abilities and items by chapter, the power
// ladder (Iron, Bronze, Silver…), level-ups that must add up, the rhythm of
// rewards across chapters, and fights planned move by move against what each
// character has at that point. All local, zero tokens.
import type { Ability, Book, Entry, Fight, FightMove, Item, Lang, Ladder, StatMath } from './types'
import { chapterLabels } from './chapters'
import { foldText } from './text'
import { serialOf, statsAt } from './serial'

const same = (a: string, b: string) => foldText(a).trim() === foldText(b).trim()
const live = (r: { from: number; to?: number }, ch: number) => r.from <= ch && (r.to === undefined || ch <= r.to)
const characters = (book: Book) => book.entries.filter(e => e.type === 'character')

/** The first number in a value ("1,250", "45 (+5)", "-3"), or NaN. */
export function numberIn(v: string): number {
  const m = /-?\d+(?:[.,]\d+)?/.exec(v.replace(/(\d)[ ,'’](?=\d{3}\b)/g, '$1'))
  return m ? Number(m[0].replace(',', '.')) : NaN
}

// --- Abilities and items -------------------------------------------------------------

/** The abilities a character has at a chapter: the latest rank of each; an evolution hides what it evolved from. */
export function abilitiesAt(list: Ability[] | undefined, ch: number): Ability[] {
  const by = new Map<string, Ability>()
  for (const a of list ?? []) {
    if (!live(a, ch)) continue
    const k = foldText(a.name)
    const was = by.get(k)
    if (!was || a.from >= was.from) by.set(k, a)
  }
  const evolved = new Set([...by.values()].filter(a => a.was?.trim()).map(a => foldText(a.was!)))
  return [...by.values()].filter(a => !evolved.has(foldText(a.name))).sort((a, b) => a.from - b.from)
}

export const itemsAt = (list: Item[] | undefined, ch: number): Item[] => (list ?? []).filter(i => live(i, ch))

/** "Shadow Step (Rare; 20 mana; cooldown 10 s)", in the book's language. */
export function abilityLabel(a: Ability, lang: Lang = 'en'): string {
  const bits = [a.rank, a.cost, a.cooldown?.trim() && `${lang === 'fr' ? 'recharge' : 'cooldown'} ${a.cooldown}`].map(s => s?.trim()).filter(Boolean)
  return bits.length ? `${a.name} (${bits.join('; ')})` : a.name
}

/** What Claude reads of a character's abilities and items at this chapter; `full` adds what each one does. */
export function kitLines(e: Entry, ch: number, lang: Lang, full: boolean): string[] {
  const fr = lang === 'fr'
  const list = (label: string, rows: { name: string; text: string }[], name: (i: number) => string) =>
    !rows.length ? '' : full && rows.some(x => x.text.trim())
      ? `${label} :\n${rows.map((x, i) => `- ${name(i)}${x.text.trim() ? ` : ${x.text.trim().replace(/\s*\n\s*/g, ' ')}` : ''}`).join('\n')}`
      : `${label} : ${rows.map((_, i) => name(i)).join(', ')}`
  const abilities = abilitiesAt(e.abilities, ch)
  const items = itemsAt(e.items, ch)
  return [
    list(fr ? 'Compétences à ce stade' : 'Abilities at this point', abilities, i => abilityLabel(abilities[i], lang)),
    list(fr ? 'Objets à ce stade' : 'Items at this point', items, i => items[i].name),
  ].filter(Boolean)
}

/** Box lines that announce an ability or an item ("New skill: Shadow Step (Rare)", "Item: Cloak of Night"). */
const ABILITY_KEYS = ['skill', 'new skill', 'skill gained', 'ability', 'new ability', 'spell', 'new spell', 'competence', 'nouvelle competence', 'capacite', 'nouvelle capacite', 'sort', 'nouveau sort']
const ITEM_KEYS = ['item', 'new item', 'item obtained', 'loot', 'reward', 'objet', 'nouvel objet', 'objet obtenu', 'butin', 'recompense']
const keyOf = (line: string) => /^\s*([^:：]{1,40}?)\s*[:：]\s*(.+?)\s*$/.exec(line)
export const isGainKey = (key: string) => { const k = foldText(key).trim(); return ABILITY_KEYS.includes(k) || ITEM_KEYS.includes(k) }

/** Abilities and items a box announces; "Shadow Step (Rare)" gives the rank. */
export function readGains(lines: string[]): { abilities: { name: string; rank: string }[]; items: string[] } {
  const abilities: { name: string; rank: string }[] = []
  const items: string[] = []
  for (const l of lines) {
    const m = keyOf(l)
    if (!m) continue
    const k = foldText(m[1]).trim()
    if (ABILITY_KEYS.includes(k)) {
      const r = /^(.*?)\s*[([]([^)\]]+)[)\]]\s*$/.exec(m[2])
      abilities.push(r ? { name: r[1].trim(), rank: r[2].trim() } : { name: m[2].trim(), rank: '' })
    } else if (ITEM_KEYS.includes(k)) items.push(m[2].replace(/\s*[x×]\s*\d+$/, '').trim())
  }
  return { abilities, items }
}

const clean = <T extends { to?: number }>(r: T): T => { if (r.to !== undefined) return r; const { to: _drop, ...rest } = r; return rest as T }

/** Adds what a box announces from this chapter on; what the character already has at that rank is left alone. */
export function mergeAbilities(list: Ability[] | undefined, found: { name: string; rank: string }[], ch: number): Ability[] {
  let out = [...(list ?? [])]
  for (const f of found) {
    const now = abilitiesAt(out, ch).find(a => same(a.name, f.name))
    if (now && (!f.rank || same(now.rank, f.rank))) continue
    out = out.filter(a => !(same(a.name, f.name) && a.from === ch))
    out.push(now ? { ...now, rank: f.rank, from: ch, to: undefined } : { name: f.name, rank: f.rank, cost: '', cooldown: '', text: '', from: ch })
  }
  return out.map(clean).sort((a, b) => a.from - b.from)
}

export function mergeItems(list: Item[] | undefined, found: string[], ch: number): Item[] {
  const out = [...(list ?? [])]
  for (const name of found) if (!itemsAt(out, ch).some(i => same(i.name, name))) out.push({ name, text: '', from: ch })
  return out.sort((a, b) => a.from - b.from)
}

export interface Holder { slug: string; who: string; from: number; to?: number }

/** Who holds each item, chapter by chapter, across the cast. */
export function itemHolders(book: Book): { name: string; holders: Holder[] }[] {
  const by = new Map<string, { name: string; holders: Holder[] }>()
  for (const e of characters(book)) for (const i of e.items ?? []) {
    const k = foldText(i.name)
    if (!by.has(k)) by.set(k, { name: i.name, holders: [] })
    by.get(k)!.holders.push({ slug: e.slug, who: e.name, from: i.from, ...(i.to !== undefined ? { to: i.to } : {}) })
  }
  return [...by.values()].map(x => ({ ...x, holders: x.holders.sort((a, b) => a.from - b.from) })).sort((a, b) => a.name.localeCompare(b.name))
}

/** Two characters holding the same item at once (given away without ending the first). */
export function itemClashes(book: Book): { name: string; a: string; b: string; chapter: number }[] {
  const out: { name: string; a: string; b: string; chapter: number }[] = []
  for (const it of itemHolders(book)) {
    const h = it.holders
    for (let i = 0; i < h.length; i++) for (let j = i + 1; j < h.length; j++) {
      if (h[i].slug === h[j].slug) continue
      const start = Math.max(h[i].from, h[j].from), end = Math.min(h[i].to ?? Infinity, h[j].to ?? Infinity)
      if (start <= end) out.push({ name: it.name, a: h[i].who, b: h[j].who, chapter: start })
    }
  }
  return out
}

// --- The power ladder ---------------------------------------------------------------------

export const ladderOf = (book: Book): Ladder | null => {
  const l = serialOf(book).ladder
  return l && l.stat.trim() && l.tiers.some(t => t.trim()) ? { stat: l.stat.trim(), tiers: l.tiers.map(t => t.trim()).filter(Boolean) } : null
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The tier a value names ("Silver", "silver-rank", "E-grade"), the longest tier name that matches as a word; -1 if none. */
export function tierOf(value: string, ladder: Ladder): number {
  const v = foldText(value)
  let best = -1, len = 0
  ladder.tiers.forEach((tier, i) => {
    const f = foldText(tier).trim()
    if (f && f.length > len && new RegExp(`(^|[^a-z0-9])${escape(f)}([^a-z0-9]|$)`).test(v)) { best = i; len = f.length }
  })
  return best
}

export interface TierPoint { chapter: number; tier: number; value: string }

/** A character's tier each time the ladder's stat changes. */
export function tierHistory(e: Entry, ladder: Ladder): TierPoint[] {
  return (e.stats ?? []).filter(s => same(s.name, ladder.stat)).sort((a, b) => a.from - b.from).map(s => ({ chapter: s.from, tier: tierOf(s.value, ladder), value: s.value }))
}

export interface PowerRow { slug: string; who: string; tier: number; value: string }

/** Everyone on the ladder at a chapter, strongest first. */
export function powerAt(book: Book, ch: number): PowerRow[] {
  const ladder = ladderOf(book)
  if (!ladder) return []
  return characters(book).flatMap(e => {
    const s = statsAt(e.stats, ch).find(x => same(x.name, ladder.stat))
    return s ? [{ slug: e.slug, who: e.name, tier: tierOf(s.value, ladder), value: s.value }] : []
  }).sort((a, b) => b.tier - a.tier || a.who.localeCompare(b.who))
}

export interface LadderIssue { slug: string; who: string; chapter: number; kind: 'unknown' | 'drop' | 'jump'; value: string; was?: string }

/** A value the ladder doesn't know, a character who falls a tier, or one who skips a tier. */
export function ladderIssues(book: Book): LadderIssue[] {
  const ladder = ladderOf(book)
  if (!ladder) return []
  const out: LadderIssue[] = []
  for (const e of characters(book)) {
    let prev: TierPoint | null = null
    for (const p of tierHistory(e, ladder)) {
      if (p.tier < 0) out.push({ slug: e.slug, who: e.name, chapter: p.chapter, kind: 'unknown', value: p.value })
      else if (prev && p.tier < prev.tier) out.push({ slug: e.slug, who: e.name, chapter: p.chapter, kind: 'drop', value: p.value, was: prev.value })
      else if (prev && p.tier > prev.tier + 1) out.push({ slug: e.slug, who: e.name, chapter: p.chapter, kind: 'jump', value: p.value, was: prev.value })
      if (p.tier >= 0) prev = p
    }
  }
  return out.sort((a, b) => a.chapter - b.chapter)
}

// --- Level-ups that add up ------------------------------------------------------------------

export const mathOf = (book: Book): StatMath | null => {
  const m = serialOf(book).math
  return m && m.level.trim() && (m.perLevel > 0 || Object.keys(m.fixed ?? {}).length) ? m : null
}

export interface MathIssue { slug: string; who: string; chapter: number; kind: 'sum' | 'negative'; expected: number; found: number; levels: number }

/** Between two chapters where a character's stats change: the points gained must be what the levels give (spent, or still free). */
export function mathIssues(book: Book): MathIssue[] {
  const m = mathOf(book)
  if (!m) return []
  const attrs = m.attributes.map(a => a.trim()).filter(Boolean)
  const fixed = new Map(Object.entries(m.fixed ?? {}).map(([k, v]) => [foldText(k).trim(), v]))
  const watched = [m.level, m.free, ...attrs].filter(w => w.trim())
  const out: MathIssue[] = []
  for (const e of characters(book)) {
    const rows = (e.stats ?? []).filter(s => watched.some(w => same(w, s.name)))
    const chapters = [...new Set(rows.map(s => s.from))].sort((a, b) => a - b)
    const at = (ch: number) => {
      const now = statsAt(e.stats, ch)
      return (name: string) => { const s = name.trim() ? now.find(x => same(x.name, name)) : undefined; return s ? numberIn(s.value) : NaN }
    }
    for (let i = 1; i < chapters.length; i++) {
      const before = at(chapters[i - 1]), after = at(chapters[i])
      const l0 = before(m.level), l1 = after(m.level)
      const levels = Number.isFinite(l0) && Number.isFinite(l1) ? l1 - l0 : 0
      if (levels < 0) continue
      // An attribute that appears for the first time is a new screen, not a gain: the step can't be checked.
      if (attrs.some(a => Number.isFinite(after(a)) !== Number.isFinite(before(a)))) continue
      const known = attrs.filter(a => Number.isFinite(after(a)))
      const f0 = before(m.free), f1 = after(m.free)
      if (!known.length && !Number.isFinite(f1)) continue
      const free = Number.isFinite(f1) ? f1 - (Number.isFinite(f0) ? f0 : 0) : 0
      const found = known.reduce((n, a) => n + after(a) - before(a) - (fixed.get(foldText(a).trim()) ?? 0) * levels, 0) + free
      const expected = m.perLevel * levels
      if (Math.abs(found - expected) > 1e-6) out.push({ slug: e.slug, who: e.name, chapter: chapters[i], kind: 'sum', expected, found, levels })
      if (Number.isFinite(f1) && f1 < 0) out.push({ slug: e.slug, who: e.name, chapter: chapters[i], kind: 'negative', expected: 0, found: f1, levels })
    }
  }
  return out.sort((a, b) => a.chapter - b.chapter)
}

// --- The rhythm of rewards -------------------------------------------------------------------

export type GainKind = 'level' | 'tier' | 'ability' | 'rank' | 'item'
export interface Gain { chapter: number; slug: string; who: string; kind: GainKind; text: string }

const LEVEL_NAMES = ['level', 'niveau', 'lvl', 'niv']

/** Every reward, chapter by chapter: levels and tiers gained, new abilities, ranks and evolutions, items. A starting value is not a gain. */
export function gains(book: Book): Gain[] {
  const ladder = ladderOf(book)
  const level = mathOf(book)?.level
  const isLevel = (name: string) => (level ? same(level, name) : LEVEL_NAMES.includes(foldText(name).trim()))
  const out: Gain[] = []
  for (const e of characters(book)) {
    const who = { slug: e.slug, who: e.name }
    const prev = new Map<string, string>()
    for (const s of [...(e.stats ?? [])].sort((a, b) => a.from - b.from)) {
      const k = foldText(s.name).trim()
      const was = prev.get(k)
      prev.set(k, s.value)
      if (was === undefined) continue
      if (ladder && same(s.name, ladder.stat)) {
        if (tierOf(s.value, ladder) > tierOf(was, ladder)) out.push({ ...who, chapter: s.from, kind: 'tier', text: `${was} → ${s.value}` })
      } else if (isLevel(s.name) && numberIn(s.value) > numberIn(was)) out.push({ ...who, chapter: s.from, kind: 'level', text: `${s.name} ${was} → ${s.value}` })
    }
    const abilities = [...(e.abilities ?? [])].sort((a, b) => a.from - b.from)
    abilities.forEach((a, i) => {
      const before = abilities.slice(0, i).some(b => same(b.name, a.name))
      out.push({ ...who, chapter: a.from, kind: before || a.was?.trim() ? 'rank' : 'ability', text: a.was?.trim() ? `${a.was} → ${a.name}` : [a.name, a.rank].filter(Boolean).join(' ') })
    })
    for (const it of e.items ?? []) out.push({ ...who, chapter: it.from, kind: 'item', text: it.name })
  }
  return out.sort((a, b) => a.chapter - b.chapter || a.who.localeCompare(b.who))
}

/** The number of the last chapter with text. */
export function lastWrittenChapter(book: Book): number {
  const labels = chapterLabels(book.chapters, book.meta.language)
  return book.chapters.reduce((n, c, i) => (c.scenes.some(s => s.text.trim()) ? labels[i].number : n), 0)
}

export interface Drought { from: number; to: number }

/** Runs of written chapters with no gain, as long as the alert or longer (for one character, or anyone). */
export function droughts(book: Book, slug: string | null = null): Drought[] {
  const gap = serialOf(book).rewardGap
  const last = lastWrittenChapter(book)
  const all = gains(book).filter(g => !slug || g.slug === slug)
  if (!all.length || !gap) return []
  const hit = new Set(all.map(g => g.chapter))
  const out: Drought[] = []
  let start = 1
  for (let ch = 1; ch <= last + 1; ch++) {
    if (ch <= last && !hit.has(ch)) continue
    if (ch - start >= gap) out.push({ from: start, to: ch - 1 })
    start = ch + 1
  }
  return out
}

/** Big rewards packed too close: one character's tier-ups fewer chapters apart than half the alert. */
export function crowdedTiers(book: Book): { slug: string; who: string; a: number; b: number }[] {
  const near = Math.max(2, Math.floor(serialOf(book).rewardGap / 2))
  const tiers = gains(book).filter(g => g.kind === 'tier')
  const out: { slug: string; who: string; a: number; b: number }[] = []
  for (const e of characters(book)) {
    const mine = tiers.filter(g => g.slug === e.slug)
    for (let i = 1; i < mine.length; i++) if (mine[i].chapter - mine[i - 1].chapter < near) out.push({ slug: e.slug, who: e.name, a: mine[i - 1].chapter, b: mine[i].chapter })
  }
  return out
}

// --- Fights --------------------------------------------------------------------------------

export type MoveProblem =
  | { kind: 'unknown' }
  | { kind: 'cooldown' }
  | { kind: 'cost'; stat: string; need: number; left: number }

export interface MoveCheck { problems: MoveProblem[]; ability?: Ability; item?: Item; left: Record<string, number> }

/** "20 mana", "10 MP + 5 stamina": amounts and the stat each one comes from. */
export function costsOf(cost: string, stats: string[]): { stat: string; amount: number }[] {
  const out: { stat: string; amount: number }[] = []
  const initials = (s: string) => foldText(s).trim().split(/\s+/).map(w => w[0]).join('')
  for (const part of cost.split(/[,;+/&]|\band\b|\bet\b/i)) {
    const m = /(\d+(?:[.,]\d+)?)\s*(%?)\s*([^\d%]*)/.exec(part)
    if (!m || m[2]) continue
    const unit = foldText(m[3]).replace(/[^a-z0-9 ]/g, '').trim()
    if (!unit) continue
    const stat = stats.find(s => { const f = foldText(s).trim(); return f === unit || f.startsWith(unit) || unit.startsWith(f) || (f.includes(' ') && initials(s) === unit.replace(/\s+/g, '')) })
    if (stat) out.push({ stat, amount: Number(m[1].replace(',', '.')) })
  }
  return out
}

/** How many of its owner's next moves a cooldown blocks: turns or rounds as given, a few seconds one move, anything longer the rest of the fight. */
export function cooldownMoves(cooldown: string): number {
  const c = foldText(cooldown).trim()
  if (!c || /^(none|aucun|aucune|no|non|0)\b/.test(c) || /^[-—]+$/.test(c)) return 0
  const n = numberIn(c)
  if (/(turn|round|beat|move|action|tour|coup)/.test(c)) return Number.isFinite(n) ? Math.max(0, n) : 1
  if (/\d\s*(s|sec|secs|second|seconds|seconde|secondes)\b/.test(c) && n <= 30) return 1
  return Infinity
}

/** Checks each move against what its character has at this chapter: known, off cooldown, and resources left. */
export function checkFight(book: Book, fight: Fight, ch: number): MoveCheck[] {
  const byslug = new Map(characters(book).map(e => [e.slug, e]))
  const pools = new Map<string, Record<string, number>>()
  const cooling = new Map<string, number>() // "slug|ability" → own moves still blocked
  const pool = (slug: string) => {
    if (!pools.has(slug)) pools.set(slug, Object.fromEntries(statsAt(byslug.get(slug)?.stats, ch).map(s => [s.name, numberIn(s.value)] as const).filter(([, v]) => Number.isFinite(v))))
    return pools.get(slug)!
  }
  return fight.moves.map((m: FightMove): MoveCheck => {
    const e = byslug.get(m.who)
    const left = pool(m.who)
    const problems: MoveProblem[] = []
    // Each move of a character brings its cooldowns one move closer to ready.
    for (const [k, n] of cooling) if (k.startsWith(`${m.who}|`)) cooling.set(k, n - 1)
    if (!m.use.trim() || !e) return { problems, left: { ...left } }
    const ability = abilitiesAt(e.abilities, ch).find(a => same(a.name, m.use))
    const item = ability ? undefined : itemsAt(e.items, ch).find(i => same(i.name, m.use))
    if (!ability && !item) return { problems: [{ kind: 'unknown' }], left: { ...left } }
    if (ability) {
      const key = `${m.who}|${foldText(ability.name)}`
      // A move on cooldown can't happen: it costs nothing and starts no new cooldown.
      const ready = (cooling.get(key) ?? 0) <= 0
      if (!ready) problems.push({ kind: 'cooldown' })
      for (const c of costsOf(ability.cost, Object.keys(left))) {
        if (left[c.stat] < c.amount) problems.push({ kind: 'cost', stat: c.stat, need: c.amount, left: left[c.stat] })
        if (ready) left[c.stat] -= c.amount
      }
      const block = cooldownMoves(ability.cooldown)
      if (block && ready) cooling.set(key, block + 1)
    }
    return { problems, ability, item, left: { ...left } }
  })
}

/** The fight as beats for the scene: who does what, with the rank and cost Claude must respect. */
export function fightBeats(book: Book, fight: Fight, ch: number): string[] {
  const checks = checkFight(book, fight, ch)
  const names = new Map(characters(book).map(e => [e.slug, e.name]))
  const fr = book.meta.language === 'fr'
  return fight.moves.map((m, i) => {
    const c = checks[i]
    const what = c.ability ? abilityLabel(c.ability, book.meta.language) : c.item ? `${c.item.name}${fr ? ' (objet)' : ' (item)'}` : m.use.trim()
    const who = names.get(m.who) ?? m.who
    const head = what ? `${who} — ${what}` : who
    return m.note.trim() ? `${head} : ${m.note.trim()}` : head
  }).filter(b => b.trim())
}
