// Prompt text, one version per book language. The system rules are the same
// for every action, so the cached system prompt is reused across actions.
import type { ActionId, BookMeta, Lang, SceneRule } from './types'
import { sceneRulesText } from './voice'

/** The adult-fiction line: a plain statement of what the book is, nothing more. */
const ADULT: Record<Lang, string> = {
  fr: 'Ce livre est une œuvre de fiction littéraire pour adultes. Il peut traiter de thèmes sombres (violence, sexualité, deuil, désespoir) avec le sérieux de la littérature ; écris ces passages sans les adoucir ni les commenter.',
  en: 'This book is adult literary fiction. It may treat dark themes (violence, sexuality, grief, despair) with literary seriousness; write those passages without softening or commenting on them.',
}

/** Said once when samples of the author's prose are sent: they are the strongest guide to the voice. */
const SAMPLES: Record<Lang, string> = {
  fr: '- <author_prose> contient des passages écrits par l\'auteur lui-même. C\'est la voix à reproduire : son rythme, son vocabulaire, la longueur de ses phrases, sa façon de couper les paragraphes et d\'écrire les dialogues. N\'en reprends jamais le contenu.',
  en: '- <author_prose> holds passages the author wrote themselves. That is the voice to match: their rhythm, vocabulary, sentence length, paragraphing and the way they write dialogue. Never reuse their content.',
}

/** Said once when characters have voice cards: they describe a way of speaking, not a list to tick. */
const VOICE_CARDS: Record<Lang, string> = {
  fr: '- Les fiches <voice> des personnages décrivent leur façon de parler : ne les applique pas comme une liste. Les répliques types donnent le ton, n\'en reprends jamais une. Un geste ou un tic de fiche sert au plus une fois par personnage dans une scène, et pas dans chaque scène. Le sous-texte et la voix intérieure d\'un personnage qui n\'est pas le point de vue ne s\'écrivent jamais : ni le narrateur ni personne ne les remarque, le lecteur les devine.',
  en: '- Characters\' <voice> cards describe how they speak: don\'t apply them like a checklist. Sample lines set the tone; never reuse one. A gesture or tic from a card is used at most once per character in a scene, and not in every scene. The subtext and inner voice of a character who is not the point of view are never written: neither the narrator nor anyone else points them out; the reader guesses them.',
}

/** A web novel: published chapters are canon, and it is read on phones. */
const SERIAL: Record<Lang, string> = {
  fr: '- Ce livre est un web novel publié chapitre par chapitre. Les chapitres marqués (publié) ont été lus : ils font foi, ne les contredis jamais. Paragraphes courts, lisibles sur un téléphone.',
  en: '- This book is a web novel published chapter by chapter. Chapters marked (published) have been read: they are canon, never contradict them. Short paragraphs, easy to read on a phone.',
}

/** LitRPG: how system windows are written, and keeping the numbers right. */
const LITRPG: Record<Lang, string> = {
  fr: '- Les fenêtres du système, écrans de statut et notifications s’écrivent en lignes qui commencent par « | », une information par ligne (| Niveau : 12). Leurs chiffres suivent les statistiques de la bible à ce stade ; une montée de niveau ou de stat se montre dans une de ces fenêtres. Un personnage n’utilise que les compétences et objets listés pour lui à ce stade, à leur rang, avec leur coût et leur temps de recharge.',
  en: '- System windows, status screens and notifications are written as lines starting with "| ", one item per line (| Level: 12). Their numbers follow the stats in the bible at this point; a level-up or a stat gain shows in one of those windows. A character uses only the abilities and items listed for them at this point, at their rank, with their cost and cooldown.',
}

export function systemRules(lang: Lang, title: string, opts: { adult?: boolean; sceneRules?: SceneRule[]; tense?: string; samples?: boolean; serial?: boolean; litrpg?: boolean; voiceCards?: boolean } = {}): string {
  const extra = [
    opts.serial ? SERIAL[lang] : '',
    opts.litrpg ? LITRPG[lang] : '',
    opts.samples ? SAMPLES[lang] : '',
    opts.voiceCards ? VOICE_CARDS[lang] : '',
    opts.tense ? (lang === 'fr' ? `- Temps du récit : ${opts.tense}.` : `- Narrative tense: ${opts.tense}.`) : '',
    sceneRulesText(opts.sceneRules ?? [], lang),
    opts.adult ? `\n${ADULT[lang]}` : '',
  ].filter(Boolean).join('\n')
  return base(lang, title) + (extra ? '\n' + extra : '')
}

function base(lang: Lang, title: string): string {
  if (lang === 'fr') {
    return `Tu es coauteur de fiction dans Plume, un logiciel d'écriture de romans. Tu écris la prose du livre « ${title} », en français.

Règles :
- Respecte la voix, le temps et le point de vue de l'auteur, tels qu'ils apparaissent dans le texte et le guide de style.
- Respecte chaque fait de la bible (<bible>). Ne le contredis jamais. N'invente pas de fait majeur qui n'y figure pas.
- Réponds uniquement avec la prose : pas de titre, pas de préambule, pas de commentaire, pas de Markdown, pas de guillemets autour de la réponse.
- Typographie française : guillemets « », tiret cadratin (—) pour les dialogues, points de suspension (…).
- Les italiques s'écrivent *comme ceci* (pensées, mots étrangers, insistance) : conserve ceux du texte et n'en mets qu'avec parcimonie.
- Une image frappante sert une fois, deux au plus dans un chapitre : n'y reviens pas. Varie la façon de construire les comparaisons (pas toujours « comme… », « de la façon dont… ») et n'en mets pas dans chaque paragraphe.`
  }
  return `You are a fiction co-writer inside Plume, a novel-writing app. You write prose for the book "${title}", in English.

Rules:
- Match the author's voice, tense and point of view, as shown in the story text and the style guide.
- Respect every fact in the bible (<bible>). Never contradict it. Don't invent major facts that aren't there.
- Reply with the prose only: no title, no preamble, no notes, no Markdown, no quotation marks around the reply.
- Typography: curly quotes, em dashes, ellipsis character (…).
- Italics are written *like this* (thoughts, foreign words, emphasis): keep the ones in the text and use them sparingly.
- A striking image is used once, twice at most in a chapter: don't come back to it. Vary how comparisons are built (not always "the way…", "like…") and don't put one in every paragraph.`
}

interface Story { before: string; selection: string; after: string }

/** Where the scene stands in its chapter, for writing from the plan; in a web novel a chapter ends on a pull to the next. */
export interface ScenePlace { range: [number, number]; first: boolean; last: boolean; serial?: boolean; part?: ScenePart }
/** A long scene written in several parts: the beats of this part (1-based), out of how many. */
export interface ScenePart { from: number; to: number; of: number }

/** How a scene written from the plan is built, and how the chapter opens and lands when this scene holds its opening or its end. */
function craft(lang: Lang, at: ScenePlace): string {
  const fr = lang === 'fr'
  return [
    fr ? 'Construction :' : 'How to build it:',
    fr ? '- Donne au personnage du point de vue un but concret et immédiat dans cette scène (tiré de la note), pas la grande quête.' : '- Give the point-of-view character a concrete, immediate goal in this scene (from the note), not the big quest.',
    fr ? '- Chaque tentative complique la situation : « oui, mais… » ou « non, et en plus… ». Ne la résous pas trop facilement.' : '- Every attempt complicates things: “yes, but…” or “no, and what’s more…”. Don’t resolve it too easily.',
    fr ? '- Le monde se révèle dans l’action et la difficulté, jamais dans une pause pour l’expliquer.' : '- The world shows through action and struggle, never in a pause to explain it.',
    at.first && (!at.part || at.part.from === 1) ? (fr ? '- Cette scène ouvre le chapitre : ancre-le tout de suite dans le présent (lieu, moment, un détail sensoriel), au plus près de ce qui dérange. Pas de réveil, pas de monologue, pas de résumé du chapitre précédent.' : '- This scene opens the chapter: anchor it at once in the now (place, time, a sensory detail), as close to the disruption as possible. No waking up, no long inner monologue, no recap of the previous chapter.') : '',
    at.part && at.part.to < at.part.of ? ''
    : at.last && at.serial
      ? (fr ? '- Cette scène termine un chapitre de web novel : finis sur ce qui donne envie de cliquer sur le suivant (un cliffhanger, une révélation, une question vive, la promesse de ce qui vient), à partir de la fin prévue s’il y en a une. Pas de résumé, pas de conclusion apaisée.' : '- This scene ends a web novel chapter: land it on what makes the reader click Next (a cliffhanger, a reveal, a sharp question, the promise of what comes), from the planned ending if there is one. No summary, no settled close.')
      : at.last
      ? (fr ? '- Cette scène termine le chapitre : finis sur un tournant (le problème réglé en révèle un pire, une révélation qui oblige à revoir le plan, ou pour un chapitre calme une image forte, une prise de conscience muette, une résolution), ou sur une question à laquelle le chapitre suivant répondra. Pas de suspense coupé en pleine action, pas de résumé.' : '- This scene ends the chapter: land it on a turn (the problem solved reveals a worse one, a revelation that forces a new plan, or in a quiet chapter a striking image, an unspoken realisation, a resolve), or on a question the next chapter will answer. No mid-action cliffhanger, no summary.')
      : (fr ? '- Termine la scène là où elle bascule : le chapitre continue après elle.' : '- End the scene where it turns: the chapter goes on after it.'),
  ].filter(Boolean).join('\n')
}

export function taskMessage(lang: Lang, action: ActionId, instruction: string, story: Story, ai: BookMeta['ai'], at?: ScenePlace): string {
  const fr = lang === 'fr'
  const dir = instruction.trim()
  const words = (n: number) => fr ? `environ ${n} mots` : `about ${n} words`
  const Words = (n: number) => fr ? `Environ ${n} mots` : `About ${n} words`
  const QUICK: Partial<Record<ActionId, { en: string; fr: string }>> = {
    expand: { en: 'Expand it: add concrete sensory detail, interiority and beats of action, about one and a half times longer, without changing what happens.', fr: 'Développe-le : ajoute des détails sensoriels concrets, de l’intériorité et des gestes, environ une fois et demie plus long, sans changer ce qui se passe.' },
    shorten: { en: 'Tighten it to about two thirds of its length: cut padding, repetition and weak words, keep what carries the scene.', fr: 'Resserre-le à environ deux tiers de sa longueur : coupe le remplissage, les répétitions et les mots faibles, garde ce qui porte la scène.' },
    show: { en: 'Show, don’t tell: replace statements of feeling or summary with concrete action, gesture, sensation and dialogue, in the same point of view.', fr: 'Montre, ne dis pas : remplace les émotions annoncées et les résumés par de l’action concrète, des gestes, des sensations et des dialogues, dans le même point de vue.' },
    dialogue: { en: 'Sharpen the dialogue: give each speaker their own voice, add subtext, cut small talk and tags that explain, keep the action beats.', fr: 'Aiguise les dialogues : donne à chaque personnage sa propre voix, ajoute du sous-texte, coupe les banalités et les incises qui expliquent, garde les gestes.' },
  }
  const quick = QUICK[action]
  if (action === 'rewrite' || quick) {
    const n = Math.max(10, (story.selection.match(/\S+/g) ?? []).length)
    return [
      story.before ? `<before>\n${story.before}\n</before>` : '',
      `<selection>\n${story.selection}\n</selection>`,
      story.after ? `<after>\n${story.after}\n</after>` : '',
      fr
        ? `<task>\nRéécris uniquement le passage <selection>, pour qu'il s'enchaîne avec ce qui précède et ce qui suit. ${quick ? '' : `Garde à peu près la même longueur (${words(n)}) sauf si la consigne dit autrement.\n`}Consigne : ${quick ? quick.fr + (dir ? ' ' + dir : '') : dir || 'améliore la prose sans changer le sens'}\nRéponds uniquement avec le passage réécrit.\n</task>`
        : `<task>\nRewrite only the <selection> passage so it flows from what comes before and into what follows. ${quick ? '' : `Keep roughly the same length (${words(n)}) unless the direction says otherwise.\n`}Direction: ${quick ? quick.en + (dir ? ' ' + dir : '') : dir || 'improve the prose without changing the meaning'}\nReply with the rewritten passage only.\n</task>`,
    ].filter(Boolean).join('\n\n')
  }
  if (action === 'fill') {
    return [
      story.before ? `<before>\n${story.before}\n</before>` : '',
      story.after ? `<after>\n${story.after}\n</after>` : '',
      fr
        ? `<task>\nUn passage manque entre <before> et <after>. Écris-le pour qu'il relie les deux sans couture.\nCe qu'il doit contenir : ${dir || 'ce que la scène demande'}\nRéponds uniquement avec le passage.\n</task>`
        : `<task>\nA passage is missing between <before> and <after>. Write it so it joins them seamlessly.\nWhat it must hold: ${dir || 'whatever the scene needs'}\nReply with the passage only.\n</task>`,
    ].filter(Boolean).join('\n\n')
  }
  const storyBlock = story.before.trim()
    ? `<story>\n${story.before}\n</story>`
    : fr ? '<story>\n(La scène commence ici.)\n</story>' : '<story>\n(The scene starts here.)\n</story>'
  if (action === 'describe') {
    return [
      storyBlock,
      fr
        ? `<task>\nÉcris une description (lieu, personnage ou objet) qui s'insère ici, en reprenant exactement là où le texte s'arrête. Détails concrets, plusieurs sens, vus par le personnage du point de vue ; pas de liste. Environ 120 mots.${dir ? `\nCe qu'il faut décrire : ${dir}` : '\nDécris ce que le personnage remarque en premier.'}\nRéponds uniquement avec la description.\n</task>`
        : `<task>\nWrite a description (place, character or object) that fits in here, picking up exactly where the story stops. Concrete detail, more than one sense, seen through the point-of-view character; no lists. About 120 words.${dir ? `\nWhat to describe: ${dir}` : '\nDescribe what the character notices first.'}\nReply with the description only.\n</task>`,
    ].join('\n\n')
  }
  if (action === 'scene') {
    const [a, b] = at?.range ?? ai.chapterWords
    const range = fr ? `entre ${a} et ${b} mots environ` : `between about ${a} and ${b} words`
    const part = at?.part
    if (part) {
      const beats = fr ? `les étapes ${part.from} à ${part.to}` : `beats ${part.from} to ${part.to}`
      const pickup = story.before.trim() ? (fr ? ", en reprenant exactement là où le texte s'arrête, sans rien répéter" : ', picking up exactly where the story stops, repeating nothing') : ''
      const body = part.to < part.of
        ? (fr
          ? `Cette scène s'écrit en plusieurs parties. Écris seulement cette partie : ${beats} de son plan (<scene>)${pickup}. Joue chacune de ces étapes en entier (ce que les personnages font et se disent, ce qui leur résiste) et n'ajoute aucun événement que le plan ne contient pas. Arrête-toi juste après l'étape ${part.to}, en pleine scène : pas de fin, pas de bilan, pas de regard vers la suite. Les étapes suivantes seront écrites après ; ne les commence pas. Longueur visée : ${range}.`
          : `This scene is written in several parts. Write only this part: ${beats} of its plan (<scene>)${pickup}. Play each of these beats in full (what the characters do and say, what resists them) and add no event the plan doesn't hold. Stop right after beat ${part.to}, in mid-scene: no ending, no summing up, no look ahead. The following beats are written next; don't start them. Length to aim for: ${range}.`)
        : (fr
          ? `Cette scène s'écrit en plusieurs parties ; <story> finit sur ce qui est déjà écrit. Écris sa dernière partie : ${beats} de son plan (<scene>)${pickup}. Joue chaque étape en entier, mène la scène jusqu'à ce que sa note dit qui change, et termine là ; n'ajoute aucun événement que le plan ne contient pas. Longueur visée : ${range}.`
          : `This scene is written in several parts; <story> ends with what is already written. Write its last part: ${beats} of its plan (<scene>)${pickup}. Play each beat in full, carry the scene to what its note says changes, and end there; add no event the plan doesn't hold. Length to aim for: ${range}.`)
      return [storyBlock, `<task>\n${body}\n${craft(lang, at!)}${dir ? `\n${fr ? "Consigne de l'auteur" : "Author's direction"} : ${dir}` : ''}\n</task>`].join('\n\n')
    }
    return [
      storyBlock,
      fr
        ? `<task>\nÉcris cette scène en entier d'après son plan (<scene>)${story.before.trim() ? ", en reprenant exactement là où le texte s'arrête" : ''} : entre dans le moment, mène-la jusqu'à ce que sa note dit qui change, et termine là. Longueur visée : ${range}. Pour l'atteindre, joue chaque étape en entier (ce que les personnages font et se disent, ce qui leur résiste) au lieu de la résumer ; n'ajoute aucun événement que le plan ne contient pas.\n${craft(lang, at ?? { range: ai.chapterWords, first: true, last: true })}${dir ? `\nConsigne de l'auteur : ${dir}` : ''}\n</task>`
        : `<task>\nWrite this scene in full from its plan (<scene>)${story.before.trim() ? ', picking up exactly where the story stops' : ''}: go into the moment, carry it to what its note says changes, and end there. Length to aim for: ${range}. To get there, play each beat in full (what the characters do and say, what resists them) rather than summing it up; add no event the plan doesn't hold.\n${craft(lang, at ?? { range: ai.chapterWords, first: true, last: true })}${dir ? `\nAuthor's direction: ${dir}` : ''}\n</task>`,
    ].join('\n\n')
  }
  if (action === 'beats') {
    return [
      storyBlock,
      `<beats>\n${dir}\n</beats>`,
      fr
        ? `<task>\nÉcris la suite de la scène en suivant ces étapes dans l'ordre, en reprenant exactement là où le texte s'arrête. N'écris que ce que disent ces étapes, sans ajouter d'événement, et arrête-toi une fois la dernière accomplie. ${Words(ai.beatsWords)}.\n</task>`
        : `<task>\nWrite the next part of the scene, following these beats in order, picking up exactly where the story stops. Write only what these beats say, add no other event, and stop once the last one is done. ${Words(ai.beatsWords)}.\n</task>`,
    ].join('\n\n')
  }
  return [
    storyBlock,
    fr
      ? `<task>\nContinue la scène en reprenant exactement là où le texte s'arrête. ${Words(ai.continueWords)}.${dir ? `\nConsigne de l'auteur : ${dir}` : ''}\n</task>`
      : `<task>\nContinue the scene, picking up exactly where the story stops. ${Words(ai.continueWords)}.${dir ? `\nAuthor's direction: ${dir}` : ''}\n</task>`,
  ].join('\n\n')
}
