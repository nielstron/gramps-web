import {describe, expect, it, vi} from 'vitest'
import {GrampsjsHomePerson} from '../../src/components/GrampsjsHomePerson.js'

function card(linked, viewAs) {
  const el = new GrampsjsHomePerson()
  el.appState = {
    i18n: {strings: {}, lang: 'en'},
    linkedPerson: linked ? {gramps_id: linked} : null,
    updateUserSettings: vi.fn(async () => ({data: {}})),
    settings: {},
  }
  el.homePersonGrampsId = viewAs
  document.body.appendChild(el)
  return el
}

describe('"view as" card', () => {
  it('says so when viewing as the linked person', async () => {
    const el = card('I1', 'I1')
    await el.updateComplete
    expect(el.shadowRoot.textContent).toContain('This is you.')
    expect(el.shadowRoot.textContent).not.toContain('View as yourself')
  })

  it('offers to go back to the linked person, clearing the own choice', async () => {
    const el = card('I1', 'I2')
    await el.updateComplete
    const button = [...el.shadowRoot.querySelectorAll('md-text-button')].find(
      b => b.textContent.includes('View as yourself')
    )
    expect(button).toBeTruthy()
    button.click()
    expect(el.appState.updateUserSettings).toHaveBeenCalledWith({
      homePerson: null,
    })
  })

  it('shows no note without a linked person', async () => {
    const el = card(null, 'I2')
    await el.updateComplete
    expect(el.shadowRoot.querySelector('.note')).toBeNull()
  })
})
