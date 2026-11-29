import {describe, it, expect, beforeEach, afterEach, vi} from 'vitest'
import {GrampsjsObjectPreview} from '../../src/components/GrampsjsObjectPreview.js'
import {GrampsjsPerson} from '../../src/components/GrampsjsPerson.js'
import {fireEvent} from '../../src/util.js'

const anchorRect = {left: 0, right: 10, top: 0, bottom: 10}

const show = detail =>
  fireEvent(window, 'object:preview-show', {
    objectType: 'family',
    grampsId: 'F0001',
    anchorRect,
    chart: true,
    ...detail,
  })

describe('GrampsjsObjectPreview', () => {
  let preview

  beforeEach(async () => {
    vi.useFakeTimers()
    preview = document.createElement('grampsjs-object-preview')
    preview.appState = {
      path: 'tree',
      i18n: {lang: 'en', strings: {}},
      apiGet: async () => ({data: []}),
    }
    document.body.append(preview)
    await preview.updateComplete
  })

  afterEach(() => {
    preview.remove()
    vi.useRealTimers()
  })

  it('shows a hover preview after a delay and hides it on leave', () => {
    show()
    expect(preview._visible).toBe(false)
    vi.advanceTimersByTime(500)
    expect(preview._visible).toBe(true)
    fireEvent(window, 'object:preview-hide')
    vi.advanceTimersByTime(250)
    expect(preview._visible).toBe(false)
  })

  it('shows a pinned preview at once and keeps it when the pointer leaves', () => {
    show({pinned: true})
    expect(preview._visible).toBe(true)
    fireEvent(window, 'object:preview-hide')
    preview._handlePopupMouseLeave()
    vi.advanceTimersByTime(1000)
    expect(preview._visible).toBe(true)
  })

  it('keeps a pinned preview when another object is hovered', () => {
    show({pinned: true})
    show({grampsId: 'F0002'})
    vi.advanceTimersByTime(1000)
    expect(preview._grampsId).toBe('F0001')
  })

  it('closes a pinned preview on a press outside and unpins it', () => {
    show({pinned: true})
    document.body.dispatchEvent(new Event('pointerdown', {bubbles: true}))
    expect(preview._visible).toBe(false)
    show()
    vi.advanceTimersByTime(500)
    fireEvent(window, 'object:preview-hide')
    vi.advanceTimersByTime(250)
    expect(preview._visible).toBe(false)
  })

  it('closes a pinned preview on Escape', () => {
    show({pinned: true})
    window.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape'}))
    expect(preview._visible).toBe(false)
  })
})

const appState = {
  i18n: {lang: 'en', strings: {}},
  permissions: {canAdd: true, canEdit: true},
}

function templateMarkup(template) {
  if (template === undefined || template === null) return ''
  if (Array.isArray(template)) return template.map(templateMarkup).join('')
  if (!template?.strings) return String(template)
  return template.strings.reduce(
    (result, string, index) =>
      `${result}${string}${templateMarkup(template.values[index])}`,
    ''
  )
}

describe('object preview', () => {
  afterEach(() => {
    document.body.replaceChildren()
  })

  it('renders a compact person summary with one relative picker', () => {
    const person = new GrampsjsPerson()
    person.appState = appState
    person.preview = true
    person.data = {
      gramps_id: 'I1',
      handle: 'person-handle',
      profile: {name_given: 'Anna', name_surname: 'Müller'},
      family_list: ['family-handle'],
      parent_family_list: [],
      backlinks: {},
      extended: {families: [], parent_families: [], tags: []},
    }

    const markup = templateMarkup(person.render())
    expect(markup).toContain('preview-add-relative')
    expect(markup).toContain('<grampsjs-tree-chart-add-person')
    expect(markup).not.toContain('<grampsjs-tags')
    expect(markup).not.toContain('Relationships')
  })

  it('dismisses an open preview immediately on an outside pointer press', async () => {
    const preview = new GrampsjsObjectPreview()
    preview.appState = appState
    document.body.append(preview)
    preview._visible = true
    await preview.updateComplete

    document.body.dispatchEvent(
      new Event('pointerdown', {bubbles: true, composed: true})
    )

    expect(preview._visible).toBe(false)
  })

  it('uses compact dimensions for a person preview', async () => {
    const preview = new GrampsjsObjectPreview()
    preview.appState = appState
    preview._objectType = 'person'
    document.body.append(preview)
    await preview.updateComplete

    const popup = preview.renderRoot.querySelector('#popup')
    expect(popup.style.width).toBe('400px')
    expect(Number.parseInt(popup.style.maxHeight, 10)).toBeLessThanOrEqual(320)
  })
})
