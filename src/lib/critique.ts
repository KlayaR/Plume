// The Critique tab's data: a reader's read of a chapter, cleaned from Claude's
// reply or from the chapter file, and whether it still matches the text.
import type { Chapter, Critique } from './types'
import { chapterText, textKey } from './serial'

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim())
const list = (v: unknown) => (Array.isArray(v) ? v.filter(x => x && typeof x === 'object') as Record<string, unknown>[] : [])

/** A critique from Claude's JSON or a chapter file; null when there's no verdict to show. */
export function readCritique(raw: unknown, of: string, date: string): Critique | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const verdict = str(r.verdict)
  if (!verdict) return null
  const g = Math.round(Number(r.grade))
  const grade = g ? Math.max(1, Math.min(10, g)) : 5
  return {
    of: str(r.of) || of,
    date: r.date instanceof Date ? r.date.toISOString().slice(0, 10) : str(r.date) || date,
    grade,
    verdict,
    notes: list(r.notes).map(x => ({ topic: str(x.topic), text: str(x.text) })).filter(x => x.text),
    issues: list(r.issues).map(x => ({ kind: str(x.kind), quote: str(x.quote), note: str(x.note) })).filter(x => x.note),
    liked: list(r.liked).map(x => ({ quote: str(x.quote), note: str(x.note) })).filter(x => x.note),
  }
}

/** The critique is about the chapter's text as it is now. */
export const critiqueFresh = (c: Chapter) => !!c.critique && c.critique.of === textKey(chapterText(c))
