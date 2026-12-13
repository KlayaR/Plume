// The Critique tab: Claude reads one chapter as a seasoned critic and reader of
// the genre, not as an editor. It says what it thinks (the experience, pacing,
// characters, tension, prose), what seems off (inconsistencies, slips, odd
// details), and what worked, each with the passage. Kept in the chapter's file.
import { create } from 'zustand'
import { useStore } from './store'
import { ask, parseJSON } from './ai'
import { buildMatcher, findMentions, renderEntry, storySoFar } from './lib/context'
import { chapterText, textKey } from './lib/serial'
import { readCritique } from './lib/critique'
import { lastWords } from './lib/text'
import { t } from './i18n'
import type { Chapter } from './lib/types'

export const useCritique = create<{ busy: string | null }>(() => ({ busy: null }))

const written = (c: Chapter) => c.scenes.filter(s => s.text.trim())

/** Rough tokens for one reading: the chapter, what came before, the bible's short cards, and the reply. */
export const critiqueCost = (c: Chapter) => Math.round(chapterText(c).split(/\s+/).length * 1.4) + 3500

export async function critiqueChapter(chapterId: string) {
  const st = useStore.getState()
  const book = st.book
  const c = book?.chapters.find(x => x.id === chapterId)
  if (!book || !c || useCritique.getState().busy) return
  const scenes = written(c)
  if (!scenes.length) return st.notify('warn', t('This chapter has no text yet.'))
  const F = book.meta.language === 'fr'
  const n = book.chapters.indexOf(c) + 1
  const text = scenes.map(s => s.text.trim()).join('\n\n* * *\n\n')
  const of = textKey(chapterText(c))
  useCritique.setState({ busy: chapterId })
  try {
    // What a reader of the book knows: its genre and tone, the story so far, the end of the chapter before.
    const f = book.meta.foundation ?? {}
    const genre = [f.logline, f.shape, f.tone, f.comps].map(x => x?.trim()).filter(Boolean).join('\n')
    const before = storySoFar(book, c.scenes[0].id, 1200)
    const prev = book.chapters[n - 2]
    const prevEnd = prev ? lastWords(chapterText(prev).trim(), 600) : ''
    // The bible's short cards for who and what the chapter names, to catch what contradicts them.
    const named = book.entries.filter(e => !['style', 'wordlist', 'excerpt'].includes(e.type) && e.include !== 'secret')
    const here = new Set(findMentions(text, buildMatcher(named)).map(m => m.slug))
    const bible = named.filter(e => here.has(e.slug)).slice(0, 25).map(e => renderEntry(e, 'short', n, book.meta.language, book.meta.series?.index ?? 1)).join('\n')
    const task = F
      ? `Lis ce chapitre comme un critique littéraire expérimenté et un grand lecteur du genre, pas comme un éditeur : tu ne corriges pas, tu dis ce que tu as vécu en le lisant et ce que tu en penses, franchement, comme dans une critique honnête.
- "verdict" : ton impression d’ensemble en 3 à 6 phrases (ce que le chapitre réussit, ce qui le retient, s’il donne envie de lire la suite).
- "grade" : ta note sur 10, sévère mais juste, à l’échelle des bons livres publiés du genre.
- "notes" : ce que tu penses, par sujet (rythme, tension et enjeux, personnages, dialogues, style, ambiance, place dans l’histoire…), seulement ceux qui ont quelque chose à dire, 2 à 4 phrases chacun.
- "issues" : ce qui t’a fait tiquer en lecteur attentif : incohérences (avec la bible, l’histoire jusqu’ici ou le chapitre lui-même : qui est où, chiffres, heures, objets, ce qu’un personnage sait), erreurs étranges, détails qui sonnent faux, confusions, passages qui t’ont sorti de l’histoire. Pour chacun : "kind" (un mot), "quote" (les mots exacts du texte, une phrase au plus) et "note" (pourquoi ça cloche). N’invente rien : s’il n’y a rien, une liste vide.
- "liked" : 2 à 4 moments qui marchent vraiment, avec "quote" et "note".`
      : `Read this chapter as a seasoned literary critic and a keen reader of the genre, not as an editor: you don't fix, you say what reading it was like and what you think of it, frankly, as in an honest review.
- "verdict": your overall impression in 3 to 6 sentences (what the chapter achieves, what holds it back, whether it makes you want to read on).
- "grade": your rating out of 10, strict but fair, on the scale of good published books in the genre.
- "notes": what you think, by topic (pacing, tension and stakes, characters, dialogue, prose, atmosphere, place in the story…), only those with something to say, 2 to 4 sentences each.
- "issues": what made you stop as an attentive reader: inconsistencies (with the bible, the story so far or the chapter itself: who is where, numbers, times, objects, what a character knows), strange mistakes, details that ring false, confusing bits, passages that pulled you out of the story. For each: "kind" (one word), "quote" (the exact words of the text, one sentence at most) and "note" (why it's off). Don't invent anything: if there's nothing, an empty list.
- "liked": 2 to 4 moments that really work, with "quote" and "note".`
    const reply = await ask({ json: 'object',
      role: 'edit',
      system: F
        ? 'Tu es critique littéraire et grand lecteur de romans. Tu donnes ton avis de lecteur sur un chapitre, honnête et précis, citations à l’appui, sans le réécrire. Réponds uniquement en JSON valide, en français.'
        : 'You are a literary critic and a keen reader of novels. You give your reader’s opinion of a chapter, honest and precise, with quotes, without rewriting it. Reply with valid JSON only.',
      message: [
        genre ? `<book>\n${genre}\n</book>` : '',
        bible ? `<bible chapter="${n}">\n${bible}\n</bible>` : '',
        before ? `<story_so_far>\n${before}\n</story_so_far>` : '',
        prevEnd ? `<previous_chapter_end>\n${prevEnd}\n</previous_chapter_end>` : '',
        `<chapter n="${n}" title="${c.title}">\n${text}\n</chapter>`,
        `<task>\n${task}\n</task>`,
        'JSON: {"verdict": "…", "grade": 7, "notes": [{"topic": "…", "text": "…"}], "issues": [{"kind": "…", "quote": "…", "note": "…"}], "liked": [{"quote": "…", "note": "…"}]}',
      ].filter(Boolean).join('\n\n'),
    })
    const read = readCritique(parseJSON(reply), of, new Date().toISOString().slice(0, 10))
    if (!read) throw new Error(t('Claude’s reply could not be read. Try again.'))
    useStore.getState().updateChapter(c.id, { critique: { ...read, of } })
  } catch (e) { useStore.getState().notify('error', (e as Error).message) }
  useCritique.setState({ busy: null })
}
