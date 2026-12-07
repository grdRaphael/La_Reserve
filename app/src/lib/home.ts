import type { ProgressResponse } from '../../shared/api'
import { SUBJECTS, type Subject } from '../../shared/catalog'

/** Les cartes de l'accueil tant qu'elle n'a rien trié ; la première est au milieu. */
const FIRST_CARDS = ['lion', 'zebre', 'elephant']

/** Ses trois sujets les plus photographiés, du plus au moins, complétés par les cartes de départ. */
export function homeCards(progress: Pick<ProgressResponse, 'subjects'> | null): Subject[] {
  const best = [...(progress?.subjects ?? [])]
    .filter(({ count }) => count > 0)
    .sort((a, b) => b.count - a.count)
    .map(({ tagId }) => tagId)
  const ids = [...new Set([...best, ...FIRST_CARDS])]
  return ids.flatMap((id) => SUBJECTS.find((subject) => subject.id === id) ?? []).slice(0, 3)
}

const number = (value: number) => value.toLocaleString('fr-FR')

/** Où en est le tri, en une phrase. */
export function progressText({ total, toSort }: Pick<ProgressResponse, 'total' | 'toSort'>): string {
  const done = total - toSort
  if (total === 0) return "Aucune photo pour l'instant"
  if (toSort === 0) return 'Tout est trié, bravo !'
  if (done === 0) return `${number(total)} photo${total > 1 ? 's' : ''} t'attend${total > 1 ? 'ent' : ''}`
  return `${number(done)} photo${done > 1 ? 's' : ''} triée${done > 1 ? 's' : ''} sur ${number(total)}`
}
