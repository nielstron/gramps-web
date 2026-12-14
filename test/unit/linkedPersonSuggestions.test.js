import {describe, expect, it, vi} from 'vitest'
import {nameMatchQuery, fetchNameSuggestions} from '../../src/userPersonLink.js'
import '../../src/components/GrampsjsFormUser.js'

describe('name match query', () => {
  it('finds people with any of the words of the name', () => {
    expect(nameMatchQuery('Anna Maria Weber')).toBe('Anna OR Maria OR Weber')
  })

  it('drops punctuation, initials and the OR keyword', () => {
    expect(nameMatchQuery('Dr. J. Müller-Lüdenscheidt, or')).toBe(
      'Dr OR Müller-Lüdenscheidt'
    )
    expect(nameMatchQuery('  ')).toBe('')
  })

  it('searches people only, a few at a time', async () => {
    const apiGet = vi.fn(async () => ({data: [{object_type: 'person'}]}))
    const result = await fetchNameSuggestions(
      {apiGet, i18n: {lang: 'de'}},
      'Anna Weber'
    )
    expect(result).toEqual([{object_type: 'person'}])
    const url = apiGet.mock.calls[0][0]
    expect(url).toContain('type=person')
    expect(url).toContain('pagesize=5')
    expect(url).toContain(encodeURIComponent('Anna OR Weber'))
  })
})

describe('user form person link', () => {
  function form(data) {
    const el = document.createElement('grampsjs-form-user')
    const apiGet = vi.fn(async () => ({
      data: [{object_type: 'person', object: {handle: 'h1'}}],
    }))
    el.appState = {apiGet, i18n: {strings: {}, lang: 'en'}, settings: {}}
    el.personLink = true
    el.data = data
    document.body.appendChild(el)
    return {el, apiGet}
  }

  it('suggests people matching the full name while unlinked', async () => {
    const {el, apiGet} = form({full_name: 'Anna Weber', role: 1})
    await el.updateComplete
    await vi.waitFor(() => expect(el._personSuggestions).toHaveLength(1))
    expect(apiGet).toHaveBeenCalledTimes(1)
    const list = el.shadowRoot.querySelector('#person')
    await el.updateComplete
    expect(list.suggestedObjects).toHaveLength(1)
  })

  it('suggests nobody for a linked account', async () => {
    const {el, apiGet} = form({
      full_name: 'Anna Weber',
      role: 1,
      person_handle: 'h9',
    })
    await el.updateComplete
    // the picker loads the linked person, but nobody is searched for
    expect(
      apiGet.mock.calls.some(([url]) => url.startsWith('/api/search/'))
    ).toBe(false)
    expect(el.shadowRoot.querySelector('#person').suggestedObjects).toEqual([])
  })
})

describe('user form person link selection', () => {
  async function setup(data) {
    const el = document.createElement('grampsjs-form-user')
    el.appState = {
      apiGet: vi.fn(async () => ({data: []})),
      i18n: {strings: {}, lang: 'en'},
      settings: {},
    }
    el.personLink = true
    el.data = data
    document.body.appendChild(el)
    await el.updateComplete
    const list = el.shadowRoot.querySelector('#person')
    await list.updateComplete
    return {el, list}
  }

  it('takes the person chosen in the picker', async () => {
    const {el, list} = await setup({name: 'anna', full_name: 'Anna Weber'})
    const select = list.shadowRoot.querySelector('grampsjs-form-select-object')
    select.dispatchEvent(
      new CustomEvent('select-object:changed', {
        bubbles: true,
        composed: true,
        detail: {objects: [{object_type: 'person', handle: 'h1', object: {}}]},
      })
    )
    await vi.waitFor(() => expect(el.data.person_handle).toBe('h1'))
  })

  it('unlinks when the person is removed', async () => {
    const {el, list} = await setup({name: 'anna', person_handle: 'h1'})
    const objList = list.shadowRoot.querySelector('grampsjs-form-object-list')
    objList.objects = []
    await vi.waitFor(() => expect(el.data.person_handle).toBe(null))
  })
})
