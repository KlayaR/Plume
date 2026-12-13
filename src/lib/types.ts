// Shapes of a book as Plume holds it in memory. On disk a book is a folder of
// Markdown files (see project.ts); nothing here is stored as-is.

export type Lang = 'fr' | 'en'

export type EntryType =
  | 'character' | 'place' | 'object' | 'lore' | 'magic' | 'creature' | 'event' | 'faction' | 'storyline' | 'theme' | 'wordlist' | 'excerpt' | 'style'

/** Entry types that describe the story world: what outlines and structure suggestions are given. */
export const WORLD_TYPES: EntryType[] = ['character', 'place', 'faction', 'storyline', 'lore', 'magic', 'creature', 'event']

/** Secret: never sent to the AI, not even when @-mentioned. */
export type Include = 'auto' | 'always' | 'never' | 'secret'

export interface EntryTypeInfo {
  type: EntryType
  folder: string
  label: string
  plural: string
  /** Section headings for a new entry, in the book's language. */
  headings: Record<'en' | 'fr', string[]>
}

export const ENTRY_TYPES: EntryTypeInfo[] = [
  { type: 'character', folder: 'characters', label: 'Character', plural: 'Characters', headings: {
    en: ['Role', 'Appearance', 'Personality', 'Goals', 'Secrets', 'Arc'],
    fr: ['Rôle', 'Apparence', 'Personnalité', 'Objectifs', 'Secrets', 'Évolution'] } },
  { type: 'place', folder: 'places', label: 'Place', plural: 'Places', headings: {
    en: ['Description', 'Atmosphere', 'Inhabitants', 'Senses'],
    fr: ['Description', 'Atmosphère', 'Habitants', 'Sensations'] } },
  { type: 'object', folder: 'objects', label: 'Object', plural: 'Objects', headings: {
    en: ['Appearance', 'Use or powers', 'History'],
    fr: ['Apparence', 'Usage ou pouvoirs', 'Histoire'] } },
  { type: 'lore', folder: 'lore', label: 'Lore & rules', plural: 'Lore & rules', headings: {
    en: ['The rule', 'Its limits', 'Exceptions'],
    fr: ['La règle', 'Ses limites', 'Exceptions'] } },
  { type: 'magic', folder: 'magic', label: 'Magic & powers', plural: 'Magic & powers', headings: {
    en: ['How it works', 'The cost', 'Limits', 'Who can use it', 'Signs and effects'],
    fr: ['Fonctionnement', 'Le prix', 'Limites', 'Qui peut l’utiliser', 'Signes et effets'] } },
  { type: 'creature', folder: 'creatures', label: 'Creature', plural: 'Bestiary', headings: {
    en: ['Appearance', 'Abilities', 'Weaknesses', 'Habitat and behaviour', 'In the story'],
    fr: ['Apparence', 'Capacités', 'Faiblesses', 'Habitat et comportement', 'Dans l’histoire'] } },
  { type: 'event', folder: 'history', label: 'Event or era', plural: 'History & events', headings: {
    en: ['What happened', 'When', 'Who was involved', 'Consequences today'],
    fr: ['Ce qui s’est passé', 'Quand', 'Qui était impliqué', 'Conséquences aujourd’hui'] } },
  { type: 'faction', folder: 'factions', label: 'Faction', plural: 'Factions', headings: {
    en: ['Goals', 'Members', 'Conflicts'],
    fr: ['Objectifs', 'Membres', 'Conflits'] } },
  { type: 'storyline', folder: 'storylines', label: 'Story line', plural: 'Story lines', headings: {
    en: ['Stakes', 'Turning points', 'Resolution'],
    fr: ['Enjeux', 'Tournants', 'Résolution'] } },
  { type: 'theme', folder: 'themes', label: 'Theme', plural: 'Themes', headings: {
    en: ['Meaning', 'Motifs'],
    fr: ['Sens', 'Motifs'] } },
  // One word or phrase per line; banned from AI text and flagged by the rule checker.
  { type: 'wordlist', folder: 'wordlists', label: 'Word list', plural: 'Word lists', headings: { en: [], fr: [] } },
  // A passage of the author's own prose, sent as an example of their voice.
  { type: 'excerpt', folder: 'excerpts', label: 'Excerpt of your prose', plural: 'Your excerpts', headings: { en: [], fr: [] } },
  { type: 'style', folder: '', label: 'Style guide', plural: 'Style guide', headings: {
    en: ['Voice', 'Tense', 'POV rules', 'Words to avoid'],
    fr: ['Voix', 'Temps', 'Point de vue', 'Mots à éviter'] } },
]

export const typeInfo = (t: EntryType) => ENTRY_TYPES.find(x => x.type === t)!

/** How the bible list groups entry types. Voice materials (word lists, excerpts,
 *  the style guide) are not here: they live in Settings → Voice. */
export const FAMILIES: { id: string; label: string; types: EntryType[] }[] = [
  { id: 'people', label: 'People', types: ['character'] },
  { id: 'places', label: 'Places', types: ['place'] },
  { id: 'things', label: 'Things', types: ['object', 'creature'] },
  { id: 'lore', label: 'Lore', types: ['lore', 'magic', 'event', 'faction', 'theme'] },
  { id: 'storylines', label: 'Story lines', types: ['storyline'] },
]
export const VOICE_TYPES: EntryType[] = ['style', 'wordlist', 'excerpt']
export const familyOf = (t: EntryType) => FAMILIES.find(f => f.types.includes(t))?.id ?? null

/** A fact true only for a range of chapters (of one book of a series); null bounds are open. */
export interface Fact {
  from: number | null
  to: number | null
  /** Book of the series the range belongs to; null = this book. */
  book?: number | null
  text: string
}

/** How a character speaks: always sent when the character is in the scene. */
export interface VoiceCard {
  register: string
  sentences: string
  tic: string
  gesture: string
  never: string
  inner: string
  lines: string
  /** How they address the others: tu or vous, titles, nicknames ("tutoie Marc, vouvoie la reine"). */
  address?: string
}

export const EMPTY_VOICE: VoiceCard = { register: '', sentences: '', tic: '', gesture: '', never: '', inner: '', lines: '', address: '' }

export type ExcerptKind = 'any' | 'dialogue' | 'action' | 'description' | 'introspection'

export type Rank = 'main' | 'secondary' | 'minor' | 'mentioned'
/** Character ranks, in the order People is split by. */
export const RANKS: [Rank, string][] = [['main', 'Main'], ['secondary', 'Secondary'], ['minor', 'Minor'], ['mentioned', 'Mentioned']]

export interface Entry {
  slug: string
  type: EntryType
  path: string
  name: string
  aliases: string[]
  include: Include
  links: string[]
  short: string
  full: string
  facts: Fact[]
  /** Characters: how much they matter to the book. Splits People in the list; never sent to the AI. */
  rank?: Rank
  /** Characters: their voice, and what they know and don't (for POV scenes). */
  voice?: VoiceCard
  knows?: string
  unaware?: string
  /** Series: what this becomes in later books. Read when planning, never when writing prose. */
  later?: string
  /** Your own notes on the entry: kept in the file, never sent to the AI. */
  notes?: string
  /** What the AI may read of each block (### Heading) of the full text; unlisted blocks go with the full version. */
  sends?: Record<string, 'always' | 'full' | 'plan' | 'never'>
  /** False for a name that is also an ordinary word: not looked for in the text (no underline, not picked for Claude by mention). */
  detect?: boolean
  /** Free labels to filter the bible by ("act 2", "villains"). */
  tags?: string[]
  /** A picture in the book folder (bible/images/...). */
  image?: string
  /** Excerpts: the kind of passage it shows. */
  kind?: ExcerptKind
  /** Story lines: resolved or still open. */
  resolved?: boolean
  /** Shared with every book of the series (lives in the series folder). */
  shared?: boolean
  /** LitRPG: a character's stats, each value true from a chapter on (Level 12 from chapter 80). */
  stats?: Stat[]
  /** LitRPG: a character's abilities and skills, each from a chapter on. */
  abilities?: Ability[]
  /** LitRPG: what a character holds, from a chapter until it is lost or given away. */
  items?: Item[]
  /** The values of the fields set up for this type of entry, by field name. */
  fields?: Record<string, string>
  /** Frontmatter keys Plume doesn't know, kept as they were. */
  extra: Record<string, unknown>
}

export interface Stat { name: string; value: string; from: number }

/** LitRPG: an ability from a chapter on. A later row with the same name is its new rank; `was` names the ability it evolved from (which ends there). */
export interface Ability { name: string; rank: string; cost: string; cooldown: string; text: string; from: number; to?: number; was?: string }

/** LitRPG: an item held from a chapter on, until chapter `to` (lost, used up or given away). */
export interface Item { name: string; text: string; from: number; to?: number }

/** A field set up for a type of entry (Age, Role): Claude reads it with the full version, unless it says always or never. */
export interface FieldDef { name: string; send?: 'always' | 'never' }

export type SceneStatus = 'draft' | 'revised' | 'done'

/** A note pinned to a passage of a scene, found again by its quote. */
export interface Comment {
  id: string
  quote: string
  text: string
  date: string
  /** Where the quote was when last seen (moves with the text), to tell apart repeats of the same words. */
  at?: number
}

export interface Scene {
  id: string
  path: string
  title: string
  pov: string | null
  status: SceneStatus
  text: string
  /** The plan card's note: what happens. Shown in grey, used by Beats to prose. */
  note?: string
  /** Story time, free text ("Day 3, 22:00"), and place (a bible slug). */
  time?: string
  place?: string | null
  /** Story lines (bible slugs) this scene moves forward. */
  lines?: string[]
  /** Short summary made by the AI, and the text hash it was made from. */
  summary?: string
  summaryOf?: string
  /** How tense the scene is, 0 to 10 (rated by Claude from the summaries, or by you). */
  tension?: number
  /** Revision passes (ids of meta.passes) already done on this scene. */
  passes?: string[]
  comments?: Comment[]
  /** The detailed outline of the scene (Plan → Outline), read when Claude writes it from the plan. */
  beats?: string[]
  /** What the reader learns here: revelations, clues planted, earlier clues paid off. */
  reveals?: string
  /** Series: clues planted here for later books, shown in passing, never explained. */
  seeds?: string
  /** The point-of-view character's state at the start → at the end. */
  arc?: string
  /** Pace and tone: fast and tense, slow and inward… */
  pace?: string
  /** Characters present (bible names). */
  cast?: string[]
  /** LitRPG: a fight planned move by move (Fight planner). */
  fight?: Fight
  /** Claude leaves a locked card alone when it regenerates the outline. */
  locked?: boolean
  /** Sample of your voice: true always (sent first, whoever typed it), false never, unset decided by Plume. */
  voiceRef?: boolean
  extra: Record<string, unknown>
}

export interface Chapter {
  id: string
  folder: string
  kind: 'chapter' | 'prologue' | 'epilogue'
  title: string
  notes: string
  summary?: string
  summaryOf?: string
  /** Title of a part of the book that starts with this chapter (exports put a part page before it). */
  part?: string
  /** The chapter's immediate goal for its point-of-view character, and how it ends (the turn or question it lands on). */
  goal?: string
  ending?: string
  /** Web novels: how the chapter opens (its hook), what it gives the reader, the arc that starts here, and the day it went out. */
  hook?: string
  promise?: string
  arc?: string
  published?: string
  /** Claude's last reading of the opening and the ending (1 to 5), for the text it was made from. */
  hookCheck?: { of: string; hook: number; end: number; note: string }
  /** The Critique tab: a seasoned reader's read of the chapter, for the text it was made from. */
  critique?: Critique
  scenes: Scene[]
}

/** A critic's read of one chapter: an impression, not an editor's list of fixes. */
export interface Critique {
  /** textKey of the chapter's text when it was read. */
  of: string
  date: string
  /** Out of 10, as a reader would rate it. */
  grade: number
  verdict: string
  /** What the critic thinks, by topic: pacing, characters, tension, prose, dialogue… */
  notes: { topic: string; text: string }[]
  /** Things that seem off (inconsistencies, slips, odd details), each with the passage. */
  issues: { kind: string; quote: string; note: string }[]
  /** What worked, with the passage. */
  liked: { quote: string; note: string }[]
}

export type ActionId = 'continue' | 'rewrite' | 'beats' | 'fill' | 'expand' | 'shorten' | 'show' | 'dialogue' | 'describe' | 'scene'
/** Actions that replace the selected passage (the others write at the cursor). */
export const REWRITE_ACTIONS: ActionId[] = ['rewrite', 'expand', 'shorten', 'show', 'dialogue']
export const isRewrite = (a: ActionId) => REWRITE_ACTIONS.includes(a)
/** An ignored finding of the Editing reports: `w`, these words for this report everywhere; else this passage (`k`) in scene `s`. */
export interface EdIgnore { r: string; w?: string; s?: string; k?: string }

export type Model = 'haiku' | 'sonnet' | 'opus' | 'fable'
export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max'
export const MODELS: Model[] = ['haiku', 'sonnet', 'opus', 'fable']
export const EFFORTS: Effort[] = ['low', 'medium', 'high', 'xhigh', 'max']

/**
 * What a request is for, which decides the model: drafting prose (the Assistant),
 * editing and planning (reading a chapter, checking or building the outline, the
 * bible), and small jobs (summaries, short versions, synonyms).
 */
export type Role = 'draft' | 'edit' | 'quick'
export type RoleModel = { model: Model; effort: Effort }
export const ROLES: Role[] = ['draft', 'edit', 'quick']
export const DEFAULT_ROLES: Record<Role, RoleModel> = {
  draft: { model: 'sonnet', effort: 'medium' },
  edit: { model: 'opus', effort: 'high' },
  quick: { model: 'haiku', effort: 'low' },
}

export interface ActionSettings {
  model: Model
  effort: Effort
  /** A model preset (Settings → Claude); when set it decides the model, and OpenRouter ones run there. */
  preset?: string
}

/** Measurable rules the proposals are checked against, without the AI. */
export interface Rules {
  passiveMax: number // % of sentences
  adverbsPer250: number
  dialogueMaxWords: number // longest dialogue line
  sentenceMaxWords: number
  dashDialogue: boolean // dialogue lines open with an em dash
}

export const DEFAULT_RULES: Rules = { passiveMax: 2, adverbsPer250: 1, dialogueMaxWords: 60, sentenceMaxWords: 45, dashDialogue: true }

export type SceneRule = 'medias-res' | 'hook' | 'no-weather' | 'no-reminiscing' | 'show' | 'no-summary'

export interface Voice {
  /** Prompt from the library for every action, and per-action overrides. */
  prompt: string
  actionPrompts: Partial<Record<ActionId, string>>
  tense: string
  adult: boolean
  sceneRules: SceneRule[]
  rules: Rules
  /** The author's voice in a few lines, written once by the AI from the excerpts. */
  description: string
  /** What the accepted and rejected proposals taught, in a few lines. */
  taste: string
  /** Copies of the prompts this book uses, so it works on a computer that lacks your library. */
  snapshots: Record<string, { name: string; text: string; model?: Model }>
  /** A copy of your voice for the book's language (Settings → Voice), so it works on a computer that lacks it. */
  own?: { prompt: string; samples: { name: string; text: string }[] }
  /** Which default preset this voice was set up from (so it is applied once, not again). */
  defaults?: string
}

export const DEFAULT_VOICE: Voice = {
  prompt: '', actionPrompts: {}, tense: '', adult: false, sceneRules: [], rules: DEFAULT_RULES, description: '', taste: '', snapshots: {},
}

export type MatterKey = 'copyright' | 'dedication' | 'epigraph' | 'acknowledgments' | 'about'

export interface Beat { name: string; at: number; note: string; sceneId: string | null }

/** The story's foundation (Plan → Outline): what every outline request starts from. */
export interface Foundation {
  /** One sentence: who, what they want, what stands in the way, what's at stake. */
  logline: string
  /** What the protagonist wants (outer goal) and what they need (inner change). */
  want: string
  need: string
  /** Who or what opposes them, and their plan. */
  antagonist: string
  stakes: string
  theme: string
  /** The magic system (or the world's great rule): source, rules, limits, cost, who, how it shows, what it can't do. */
  magic: string
  /** Subgenre and shape: points of view, kind of ending, standalone or series. */
  shape: string
  /** Tone and limits: how dark, how mature, how much violence, sex and swearing. */
  tone: string
  /** Comparable books, and what to take from each (planning only, never the prose). */
  comps: string
}
/** Scenes per chapter: mostly one, as each chapter needs, or within a range. */
export type SceneMode = { kind: 'one' } | { kind: 'auto' } | { kind: 'range'; min: number; max: number }
export const FOUNDATION_KEYS: (keyof Foundation)[] = ['logline', 'shape', 'tone', 'comps', 'want', 'need', 'antagonist', 'stakes', 'theme', 'magic']
export interface LooseCard { id: string; title: string; note: string }

/** A book written for print, or a web novel published chapter by chapter (Royal Road). */
export type BookKind = 'book' | 'serial'

/** An arc of a web novel, keyed by the id of the chapter that starts it. */
export interface ArcPlan {
  template: string
  beats: Beat[]
  /** How many chapters the arc should take: where each beat is expected. */
  planned: number
  /** The author's plan for the arc: its goal, what it reveals, how it ends. */
  note?: string
  summary?: string
  summaryOf?: string
}

/** An arc planned for chapters not made yet: started by hand once its first chapter exists. */
export interface UpcomingArc extends ArcPlan {
  id: string
  title: string
  /** The chapter number it is planned to start at (1-based). */
  from: number
}

export type ThreadKind = 'mystery' | 'promise' | 'setup' | 'foreshadow'

/** A promise made to the reader: planted in a chapter, touched again later, paid off one day. */
export interface Thread {
  id: string
  text: string
  kind: ThreadKind
  planted: string | null
  touched: string[]
  resolved: string | null
}

/** LitRPG: a fight planned move by move: who uses what, checked against what they have at this chapter. */
export interface Fight { cast: string[]; moves: FightMove[] }
/** `who` is a character's slug; `use` an ability or item name, or empty for a plain move. */
export interface FightMove { who: string; use: string; note: string }

export interface Serial {
  /** Release days (0 = Sunday … 6 = Saturday), one chapter each. */
  days: number[]
  /** System windows, status screens and character stats. */
  litrpg: boolean
  /** An open thread untouched for this many chapters is flagged. */
  threadGap: number
  /** LitRPG: this many written chapters without a level, rank, ability or item gained is flagged. */
  rewardGap: number
  /** LitRPG: the power tiers, lowest first, read from one stat (Rank: Iron, Bronze, Silver…). */
  ladder?: Ladder
  /** LitRPG: how levels give points, to check that level-ups add up. */
  math?: StatMath
}

export interface Ladder { stat: string; tiers: string[] }

export interface StatMath {
  /** The level stat (Level) and the unspent points stat (Free points), by name. */
  level: string
  free: string
  /** Points to spend at each level. */
  perLevel: number
  /** The stats points are spent on (Strength, Agility…). */
  attributes: string[]
  /** What each level adds by itself to some of them (Agility +2). */
  fixed: Record<string, number>
}

export const DEFAULT_SERIAL: Serial = { days: [1, 3, 5], litrpg: false, threadGap: 10, rewardGap: 8 }

export interface BookMeta {
  format: 1
  /** Stays the same when the book is renamed or moved: its backups are kept under it. */
  id?: string
  /** The EPUB's identifier, kept so each new export is the same book to a store or a reader. */
  uuid?: string
  /** A cover picture in the book folder (images/cover.jpg), put at the front of the EPUB. */
  cover?: string
  title: string
  author: string
  language: Lang
  kind?: BookKind
  serial?: Serial
  arcs?: Record<string, ArcPlan>
  /** Arcs whose first chapter doesn't exist yet. */
  upcomingArcs?: UpcomingArc[]
  threads?: Thread[]
  /** Fields set up once per type of entry (Bible → Table). */
  fields?: Partial<Record<EntryType, FieldDef[]>>
  order: { folder: string; scenes: string[] }[]
  ai: {
    actions: Record<ActionId, ActionSettings>
    bibleBudget: number
    storyWindow: number
    continueWords: number
    beatsWords: number
    /** A chapter's usual length, a guide shared between its scenes when Claude writes them from the plan. */
    chapterWords: [number, number]
    /** Your own way of planning, in your words: it goes with every planning request and wins over Plume's. */
    planStyle?: string
    /** Words of your own prose sent as samples of your voice (cached, so cheap after the first request). */
    sampleWords?: number
    /** A scene with six beats or more is written in several parts, a few beats each (on unless false). */
    movements?: boolean
  }
  voice: Voice
  structure: { template: string; beats: Beat[] }
  loose: LooseCard[]
  /** Words in the book at the end of each day: the progress chart and streak. */
  history: Record<string, number>
  goal: { book: number; daily: number }
  /** Folder of the series (relative to the book folder), and this book's number in it. */
  series: { path: string; index: number } | null
  /** Map image for the places, with pins in % of its size. */
  map: { image: string; pins: { slug: string; x: number; y: number }[] } | null
  /** Capitalised words you told Plume aren't bible names. */
  ignored: string[]
  /** Revision passes: what to check on each scene, in order. */
  passes?: { id: string; name: string }[]
  /** Front and back matter, printed around the chapters in exports. */
  matter?: Partial<Record<MatterKey, string>>
  /** Words you added to the dictionary, and LanguageTool rules you turned off. */
  dictionary?: string[]
  ltIgnored?: string[]
  /** Editing: flagged passages you chose to leave as they are. */
  edIgnore?: EdIgnore[]
  summary?: string
  foundation?: Partial<Foundation>
  /** Scenes per chapter, as chosen in Outline from a premise; every outline request follows it. */
  sceneMode?: SceneMode
}

export interface Book {
  root: string
  meta: BookMeta
  entries: Entry[]
  chapters: Chapter[]
  /** The plan of the whole series (series.json in the series folder), when the book is in one. */
  seriesPlan?: Partial<SeriesPlan>
}

/** The whole series, seen when planning any of its books, never when writing prose. */
export interface SeriesPlan {
  /** The series' premise, its arc across the books, and its endgame. */
  arc: string
  /** One line per book: what it covers and how it ends. */
  books: string
  /** The big reveals and twists, and the book each belongs to. */
  reveals: string
}
export const SERIES_KEYS: (keyof SeriesPlan)[] = ['arc', 'books', 'reveals']

export const DEFAULT_AI: BookMeta['ai'] = {
  actions: {
    continue: { model: 'sonnet', effort: 'low' },
    rewrite: { model: 'sonnet', effort: 'low' },
    beats: { model: 'sonnet', effort: 'medium' },
    fill: { model: 'sonnet', effort: 'low' },
    expand: { model: 'sonnet', effort: 'low' },
    shorten: { model: 'sonnet', effort: 'low' },
    show: { model: 'sonnet', effort: 'low' },
    dialogue: { model: 'sonnet', effort: 'low' },
    describe: { model: 'sonnet', effort: 'low' },
    scene: { model: 'sonnet', effort: 'medium' },
  },
  bibleBudget: 3000,
  storyWindow: 1500,
  continueWords: 300,
  beatsWords: 600,
  chapterWords: [3000, 4500],
}
