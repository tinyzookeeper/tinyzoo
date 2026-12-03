// What the editor's top bar says about saving, and whether its save button can be pressed.
// Round 2 of user testing: after an undo back to the saved version the bar went back to
// "Saved 2 weeks ago", which read as if nothing had happened; and a save button pressed on an
// unchanged page saved it anyway (on a phone it was read as "refresh the preview").

/** The top bar's word: saving now, unsaved changes, back to the saved version ("No changes"), when it was saved, or nothing. */
export type CmsSaveStatus = 'saving' | 'unsaved' | 'unchanged' | 'saved' | null

export interface CmsSaveStatusInput {
  saving: boolean
  /** Something waits for a save (the form, or entries changed in its preview). */
  unsaved: boolean
  /** When the version the form started from was saved (null: never saved). */
  savedAt: string | null
  /**
   * The `savedAt` the form had when it was last changed in this visit; undefined while it has not been
   * changed since it opened. Changes undone back to the saved version leave it equal to `savedAt`; a save
   * (or a newer version loaded) moves `savedAt` on, and the bar says when it was saved again.
   */
  changedFrom: string | null | undefined
}

export function cmsSaveStatus(s: CmsSaveStatusInput): CmsSaveStatus {
  if (s.saving) return 'saving'
  if (s.unsaved) return 'unsaved'
  if (s.changedFrom !== undefined && s.changedFrom === s.savedAt) return 'unchanged'
  return s.savedAt ? 'saved' : null
}

export interface CmsCanSaveInput {
  /** Something waits for a save. */
  unsaved: boolean
  /** Never saved (a new entry, a translation not made yet): its first save is always possible, even as it is. */
  neverSaved?: boolean
}

/** May the save button be pressed? Not while nothing changed since the last save. */
export function cmsCanSave(s: CmsCanSaveInput): boolean {
  return s.unsaved || !!s.neverSaved
}
