import { useCallback, useEffect, useState } from 'react'
import type { TagDto } from '../../../shared/api'
import type { WheelConfig } from '../../../shared/wheelConfig'
import type { SubjectOption } from '../../lib/subjectSuggestions'
import { trashTag } from '../../lib/tagTrash'
import { saveWheelConfig, useWheelConfig } from '../../lib/useWheelConfig'
import { forgetTag } from '../../lib/wheelEdit'
import { plural } from './nodeLook'

/** Les tags connus et de quoi les changer (ce que rend `useSubjects`). */
export type TagStore = {
  subjects: SubjectOption[]
  quickTags: TagDto[]
  counts: Record<string, number>
  addQuickTag: (tag: TagDto) => void
  addSubject: (subject: SubjectOption) => void
  removeTag: (id: string) => void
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

  return { config, custom, save, notify, deleteTag, toast }
}
