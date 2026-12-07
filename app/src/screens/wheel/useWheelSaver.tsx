import { useCallback, useEffect, useState } from 'react'
import type { TagDto } from '../../../shared/api'
import { isAspectTag } from '../../../shared/aspects'
import type { WheelConfig } from '../../../shared/wheelConfig'
import { getTags, mergeTag as mergeTags, updateTag } from '../../lib/api'
import type { SubjectOption } from '../../lib/subjectSuggestions'
import { trashTag } from '../../lib/tagTrash'
import { saveWheelConfig, useWheelConfig } from '../../lib/useWheelConfig'
import { bringBack, forgetTag } from '../../lib/wheelEdit'
import { plural } from './nodeLook'

/** Les tags connus et de quoi les changer (ce que rend `useSubjects`). */
export type TagStore = {
  subjects: SubjectOption[]
  quickTags: TagDto[]
  counts: Record<string, number>
  addQuickTag: (tag: TagDto) => void
  addSubject: (subject: SubjectOption) => void
  removeTag: (id: string) => void
  /** Relit les tags et leurs nombres de photos. */
  refresh: () => void
}

export type Save = (next: WheelConfig, text?: string, undoable?: boolean) => void

/** La roue, de quoi l'enregistrer avec un petit message (et « Annuler »), et de quoi supprimer un tag. */
export function useWheelSaver(store: TagStore) {
  const { config, custom } = useWheelConfig()
  const [notice, setNotice] = useState<{ text: string; undo: (() => void) | null } | null>(null)

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), notice.undo ? 6000 : 2500)
    return () => clearTimeout(timer)
  }, [notice])

  const notify = useCallback((text: string, undo: (() => void) | null = null) => {
    setNotice({ text, undo })
  }, [])

  const save: Save = (next, text, undoable = false) => {
    setNotice(text ? { text, undo: undoable ? () => saveWheelConfig(config) : null } : null)
    saveWheelConfig(next)
  }

  /** Supprime un tag créé dans l'app, sans confirmation mais avec « Annuler ». */
  const deleteTag = (id: string) => {
    const quick = store.quickTags.find((tag) => tag.id === id)
    const subject = store.subjects.find((tag) => tag.id === id)
    const tag = quick ?? subject
    if (!tag) return
    const photos = quick ? quick.photoCount : (store.counts[id] ?? 0)
    const cancel = trashTag(tag)
    store.removeTag(id)
    saveWheelConfig(forgetTag(config, id))
    notify(`« ${tag.label} » supprimé${photos > 0 ? `, enlevé de ${plural(photos, 'photo')}` : ''}`, () => {
      cancel()
      if (quick) store.addQuickTag(quick)
      else if (subject) store.addSubject(subject)
      saveWheelConfig(config)
    })
  }

  /** Fait passer toutes les photos d'un tag à un autre ; le premier disparaît. */
  const mergeTag = async (from: { id: string; label: string }, into: { id: string; label: string }) => {
    try {
      await mergeTags(from.id, into.id)
    } catch {
      notify('La fusion n’a pas marché. Vérifie la connexion.')
      return
    }
    store.removeTag(from.id)
    saveWheelConfig(forgetTag(config, from.id))
    store.refresh()
    notify(`« ${from.label} » est devenu « ${into.label} »`)
  }

  const toast = notice && (
    <p className="wheel-notice wheel-toast wheel-edit-toast" role="status">
      {notice.text}
      {notice.undo && (
        <button
          type="button"
          className="wheel-undo"
          onClick={() => {
            notice.undo?.()
            setNotice(null)
          }}
        >
          Annuler
        </button>
      )}
    </p>
  )

  return { config, custom, save, notify, deleteTag, mergeTag, toast }
}

/**
 * Les tags masqués (revue du 07/12) : plus proposés nulle part pendant le tri, mais toujours sur
 * leurs photos.
 */
export function useMaskedTags(
  store: TagStore,
  { config, notify }: Pick<ReturnType<typeof useWheelSaver>, 'config' | 'notify'>,
) {
  const [masked, setMasked] = useState<TagDto[]>([])

  const reload = useCallback(() => {
    getTags(true)
      // Les aspects photo (la règle sous la photo) sont des tags masqués : ils ne se gèrent pas ici.
      .then(({ tags }) => setMasked(tags.filter((tag) => tag.hidden && !isAspectTag(tag.id))))
      .catch(() => {})
  }, [])
  useEffect(reload, [reload])

  const apply = async (id: string, hidden: boolean, wheel: WheelConfig) => {
    try {
      await updateTag(id, { hidden })
    } catch {
      notify('Ça n’a pas marché. Vérifie la connexion.')
      return false
    }
    saveWheelConfig(wheel)
    if (hidden) store.removeTag(id)
    store.refresh()
    reload()
    return true
  }

  const mask = async (tag: { id: string; label: string }) => {
    if (await apply(tag.id, true, forgetTag(config, tag.id)))
      notify(`« ${tag.label} » masqué`, () => void apply(tag.id, false, config))
  }
  const unmask = async (tag: TagDto) => {
    const wheel = tag.kind === 'subject' ? bringBack(config, tag.id) : config
    if (await apply(tag.id, false, wheel)) notify(`« ${tag.label} » est de retour`)
  }

  return { masked, mask, unmask }
}
