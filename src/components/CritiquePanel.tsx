// The Critique tab of the Manuscript's right pane: a critic's read of the chapter
// you are in, with the passages behind what it says.
import { Sparkles, Wand2 } from 'lucide-react'
import { findScene, useStore } from '../store'
import { critiqueChapter, critiqueCost, useCritique } from '../critique'
import { critiqueFresh } from '../lib/critique'
import { costText } from '../cost'
import { fixFromCritique, useEdit } from '../edit'
import { useT } from '../i18n'

export default function CritiquePanel() {
  const book = useStore(s => s.book)!
  const sceneId = useStore(s => s.sceneId)
  const busy = useCritique(s => s.busy)
  const editing = useEdit(s => s.stage === 'checking' || s.stage === 'fixing')
  const t = useT()
  const c = findScene(book, sceneId)?.chapter
  if (!c) return null
  const cr = c.critique
  const hasText = c.scenes.some(s => s.text.trim())
  const reading = busy === c.id

  // The passage in its scene, selected in the text.
  const show = (quote: string) => {
    const s = c.scenes.find(x => quote && x.text.includes(quote))
    if (!s) return
    const at = s.text.indexOf(quote)
    useStore.setState({ jump: { sceneId: s.id, from: at, to: at + quote.length } })
    if (s.id !== useStore.getState().sceneId) useStore.getState().selectScene(s.id)
  }
  const Quote = ({ q }: { q: string }) => {
    if (!q) return null
    const found = c.scenes.some(s => s.text.includes(q))
    return found
      ? <button type="button" className="pl-quiet pl-comment-quote" onClick={() => show(q)} title={t('Show in the text')}>« {q.slice(0, 120)}{q.length > 120 ? '…' : ''} »</button>
      : <span className="pl-comment-quote pl-critique-gone">« {q.slice(0, 120)}{q.length > 120 ? '…' : ''} »</span>
  }

  return (
    <div className="pl-notes pl-critique">
      <section>
        <div className="pl-row">
          <span className="sk-label pl-grow">{c.title || t('This chapter')}</span>
          <button type="button" className="sk-btn sk-btn-sm sk-btn-primary" disabled={!!busy || !hasText} onClick={() => critiqueChapter(c.id)} title={costText(critiqueCost(c))}>
            <Sparkles size={13} /> {reading ? t('Reading…') : cr ? t('Read it again') : t('Read this chapter')}
          </button>
        </div>
        {!cr && !reading && <p className="sk-hint">{hasText
          ? t('A seasoned critic and reader of your genre reads this chapter and tells you what it was like: the verdict, pacing, characters, what seems off (inconsistencies, odd slips) and what works. Then Claude can fix what seemed off, if you want.')
          : t('This chapter has no text yet.')}</p>}
        {reading && <p className="sk-hint">{t('Claude is reading the chapter…')}</p>}
      </section>
      {cr && (
        <>
          <section>
            <div className="pl-row">
              <span className="pl-critique-grade">{cr.grade}<small>/10</small></span>
              <span className="sk-hint pl-grow">{cr.date}</span>
            </div>
            {!critiqueFresh(c) && <p className="sk-hint pl-critique-stale">{t('The chapter has changed since this reading.')}</p>}
            <p className="pl-critique-verdict">{cr.verdict}</p>
          </section>
          {cr.notes.map((x, i) => (
            <section key={i}>
              <span className="sk-label">{x.topic}</span>
              <p className="pl-critique-text">{x.text}</p>
            </section>
          ))}
          {cr.issues.length > 0 && (
            <section>
              <span className="sk-label">{t('What seemed off')}</span>
              {cr.issues.map((x, i) => (
                <div key={i} className="pl-comment">
                  <Quote q={x.quote} />
                  <span>{x.kind && <b>{x.kind} · </b>}{x.note}</span>
                </div>
              ))}
              <button type="button" className="sk-btn sk-btn-sm" disabled={editing} onClick={() => fixFromCritique(c.id)} title={t('Opens them as a list: untick what you disagree with, and Claude fixes the rest in your voice, as tracked changes you accept or reject one by one. A snapshot is taken first.')}>
                <Wand2 size={13} /> {t('Fix these with Claude')}
              </button>
            </section>
          )}
          {cr.liked.length > 0 && (
            <section>
              <span className="sk-label">{t('What worked')}</span>
              {cr.liked.map((x, i) => (
                <div key={i} className="pl-comment">
                  <Quote q={x.quote} />
                  <span>{x.note}</span>
                </div>
              ))}
            </section>
          )}
        </>
      )}
    </div>
  )
}
