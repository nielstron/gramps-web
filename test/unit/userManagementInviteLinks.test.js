import {describe, expect, it, vi} from 'vitest'
import {GrampsjsViewUserManagement} from '../../src/views/GrampsjsViewUserManagement.js'
import {GrampsjsUsers} from '../../src/components/GrampsjsUsers.js'

const LINK = {
  id: 'link-1',
  role: 1,
  tree: 'tree',
  max_uses: 3,
  uses: 1,
  expires_at: '2999-01-01T00:00:00Z',
  created_at: '2026-11-29T00:00:00Z',
}

function createView(post = {data: {...LINK, url: 'https://example.org/join'}}) {
  const view = new GrampsjsViewUserManagement()
  const users = new GrampsjsUsers()
  view.appState = {
    i18n: {strings: {}},
    apiGet: vi.fn().mockResolvedValue({data: [LINK]}),
    apiPost: vi.fn().mockResolvedValue(post),
    apiDelete: vi.fn().mockResolvedValue({data: {}}),
  }
  vi.spyOn(view, 'shadowRoot', 'get').mockReturnValue({
    querySelector: () => users,
  })
  return {view, users}
}

describe('user management invitation links', () => {
  it('submits the role, number of uses and validity from the dialog', () => {
    const users = new GrampsjsUsers()
    const event = vi.fn()
    users.addEventListener('user:create-invite-link', event)
    const fields = {
      '#invite-link-role': {value: '2'},
      '#invite-link-uses': {value: '5', reportValidity: () => true},
      '#invite-link-days': {value: '14', reportValidity: () => true},
    }
    vi.spyOn(users, 'shadowRoot', 'get').mockReturnValue({
      querySelector: selector => fields[selector],
    })
    users._handleCreateInviteLink()
    expect(event.mock.calls[0][0].detail).toEqual({
      role: 2,
      max_uses: 5,
      expires_in_days: 14,
    })
  })

  it('does not submit invalid numbers', () => {
    const users = new GrampsjsUsers()
    const event = vi.fn()
    users.addEventListener('user:create-invite-link', event)
    vi.spyOn(users, 'shadowRoot', 'get').mockReturnValue({
      querySelector: () => ({value: '0', reportValidity: () => false}),
    })
    users._handleCreateInviteLink()
    expect(event).not.toHaveBeenCalled()
  })

  it('shows the secret link once after creating it and refreshes the list', async () => {
    const {view, users} = createView()
    await view._handleCreateInviteLink({
      detail: {role: 1, max_uses: 3, expires_in_days: 7},
    })
    expect(view.appState.apiPost).toHaveBeenCalledWith(
      '/api/users/-/invite-links/',
      {role: 1, max_uses: 3, expires_in_days: 7},
      {dbChanged: false}
    )
    expect(users.createdInviteLink.url).toBe('https://example.org/join')
    expect(view.appState.apiGet).toHaveBeenCalledWith(
      '/api/users/-/invite-links/'
    )
    expect(view.inviteLinks).toEqual([LINK])
    expect(view._actionBusy).toBe(false)
  })

  it('reports an error in the dialog instead of a link', async () => {
    const {view, users} = createView({error: 'Tree is required'})
    await view._handleCreateInviteLink({detail: {role: 1}})
    expect(view._invitationError).toBe('Tree is required')
    expect(users.createdInviteLink).toBe(null)
  })

  it('revokes a link and refreshes the list', async () => {
    const {view} = createView()
    await view._handleRevokeInviteLink({detail: 'link-1'})
    expect(view.appState.apiDelete).toHaveBeenCalledWith(
      '/api/users/-/invite-links/link-1/',
      {dbChanged: false}
    )
    expect(view.appState.apiGet).toHaveBeenCalledWith(
      '/api/users/-/invite-links/'
    )
  })

  it('labels expired, used-up and valid links', () => {
    const users = new GrampsjsUsers()
    users.appState = {i18n: {lang: 'en', strings: {}}}
    expect(
      users._inviteLinkStatus({...LINK, expires_at: '2000-01-01T00:00:00Z'})
    ).toBe('Expired')
    expect(users._inviteLinkStatus({...LINK, uses: 3})).toBe('Used up')
    expect(users._inviteLinkStatus(LINK)).toMatch(/^Valid until /)
  })
})
