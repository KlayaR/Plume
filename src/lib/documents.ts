// Documents attached to a brainstorm conversation (your notes, a synopsis, a
// world document): their text goes to Claude with every message of that
// conversation, in the cached part of the request, so only the first message
// pays for them in full.
import type { Lang } from './types'
import { countWords, estimateTokens } from './text'

export interface ChatDoc { id: string; name: string; text: string }

/** Most tokens all the documents of one conversation may take; past it, the largest are cut. */
export const DOCS_BUDGET = 60000

/** The file types the chat can read. */
export const DOC_EXTENSIONS = ['docx', 'md', 'txt', 'epub']

/** A document's text, tidied: no runs of blank lines, no trailing spaces. */
export const tidyDoc = (text: string) => text.replace(/\r\n?/g, '\n').split('\n').map(l => l.trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').trim()

/** The documents as Claude reads them, and the names of those cut to fit the budget. */
export function docsBlock(docs: ChatDoc[], lang: Lang, budget = DOCS_BUDGET): { text: string; cut: string[] } {
  const kept = docs.filter(d => d.text.trim())
  if (!kept.length) return { text: '', cut: [] }
  const fr = lang === 'fr'
  // Fair shares: the smallest documents go whole, the largest share what is left.
  const shares = new Map<string, number>()
  let left = budget
  const bySize = [...kept].sort((a, b) => estimateTokens(a.text) - estimateTokens(b.text))
  bySize.forEach((d, i) => { const share = Math.min(estimateTokens(d.text), Math.floor(left / (bySize.length - i))); shares.set(d.id, share); left -= share })
  const cut: string[] = []
  const parts = kept.map(d => {
    let body = d.text
    const share = shares.get(d.id)!
    // Past its share, a document is cut in whole paragraphs from the start.
    if (estimateTokens(body) > share) {
      let out = ''
      for (const p of body.split('\n')) { if (estimateTokens(out + p) > share) break; out += `${p}\n` }
      const rest = countWords(body.slice(out.length))
      body = `${out.trim()}\n[${fr ? `… coupé : le document continue sur ${rest} mots` : `… cut: the document goes on for ${rest} more words`}]`
      cut.push(d.name)
    }
    return `<document name="${d.name.replace(/"/g, "'")}">\n${body}\n</document>`
  })
  return { text: `<documents>\n${parts.join('\n')}\n</documents>`, cut }
}

/** What the documents tell Claude to do with them. */
export const DOCS_HOW: Record<Lang, string> = {
  fr: 'L’auteur t’a donné des documents à lire (<documents>) : ses notes, un synopsis, des recherches, un brouillon. Lis-les en entier et appuie-toi dessus ; ce qu’ils établissent est acquis, sauf si l’auteur dit le contraire. Cite le document quand tu t’en sers, et signale ce qui y contredit la bible ou le plan.',
  en: 'The author gave you documents to read (<documents>): their notes, a synopsis, research, a draft. Read them in full and build on them; what they establish is settled unless the author says otherwise. Name the document when you use it, and point out where it contradicts the bible or the plan.',
}
