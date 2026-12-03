import { describe, expect, it } from 'vitest'
import { cmsCanSave, cmsSaveStatus } from '../../packages/cms/app/utils/cmsSaveState'

// The editor's top bar: what it says about saving, and when its save button can be pressed
// (round 2 of user testing, decided by the owner: "No changes" after an undo, no save of an unchanged page).
describe('cmsSaveStatus', () => {
  const saved = '2026-11-19T10:00:00.000Z'

  it('says when it was saved for a form opened and not changed', () => {
    expect(cmsSaveStatus({ saving: false, unsaved: false, savedAt: saved, changedFrom: undefined })).toBe('saved')
  })

  it('says "unsaved" while something waits, and "saving" while it is saved', () => {
    expect(cmsSaveStatus({ saving: false, unsaved: true, savedAt: saved, changedFrom: saved })).toBe('unsaved')
    expect(cmsSaveStatus({ saving: true, unsaved: true, savedAt: saved, changedFrom: saved })).toBe('saving')
  })

  it('says "no changes", not when it was saved, after changes undone back to the saved version', () => {
    expect(cmsSaveStatus({ saving: false, unsaved: false, savedAt: saved, changedFrom: saved })).toBe('unchanged')
  })

  it('says when it was saved again once the changes are saved (the saved time moved on)', () => {
    expect(cmsSaveStatus({ saving: false, unsaved: false, savedAt: '2026-12-03T09:00:00.000Z', changedFrom: saved })).toBe('saved')
  })

  it('says "no changes" for an entry never saved whose changes were undone, and nothing before', () => {
    expect(cmsSaveStatus({ saving: false, unsaved: false, savedAt: null, changedFrom: null })).toBe('unchanged')
    expect(cmsSaveStatus({ saving: false, unsaved: false, savedAt: null, changedFrom: undefined })).toBeNull()
  })
})

describe('cmsCanSave', () => {
  it('cannot save while nothing changed since the last save', () => {
    expect(cmsCanSave({ unsaved: false })).toBe(false)
  })

  it('can save a change', () => {
    expect(cmsCanSave({ unsaved: true })).toBe(true)
  })

  it('can always save something never saved (a new entry, a translation not made yet)', () => {
    expect(cmsCanSave({ unsaved: false, neverSaved: true })).toBe(true)
  })
})
