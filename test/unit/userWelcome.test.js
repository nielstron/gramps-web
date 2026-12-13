import {describe, it, expect, afterEach, vi} from 'vitest'
import {apiGetOIDCConfig} from '../../src/api.js'
import '../../src/components/GrampsjsFormUser.js'
import '../../src/components/GrampsjsUsers.js'
import '../../src/views/GrampsjsViewUserManagement.js'

vi.mock('../../src/api.js', async importActual => ({
  ...(await importActual()),
  apiGetOIDCConfig: vi.fn(),
}))

const i18n = {lang: 'de', strings: {}}
const mounted = []

async function mount(tag, props = {}) {
  const el = document.createElement(tag)
  Object.assign(el, {appState: {i18n}, ...props})
  document.body.appendChild(el)
  mounted.push(el)
  await el.updateComplete
  return el
}

afterEach(() => {
  mounted.splice(0).forEach(el => el.remove())
})

const users = [
  {name: 'owner', role: 4, email: 'owner@example.com'},
  {name: 'member', role: 1, email: 'member@example.com'},
  {name: 'nomail', role: 1, email: ''},
  {name: 'admin', role: 5, email: 'admin@example.com'},
]

describe('new user form', () => {
  const checkbox = el => el.shadowRoot.querySelector('md-checkbox')
  const password = el => el.shadowRoot.getElementById('password')

  it('offers a welcome e-mail in place of the password', async () => {
    const el = await mount('grampsjs-form-user', {
      newUser: true,
      canwelcome: true,
    })
    expect(checkbox(el).checked).toBe(true)
    expect(password(el)).toBeNull()
    expect(el.welcome).toBe(true)
  })

  it('asks for a password without the welcome e-mail', async () => {
    const el = await mount('grampsjs-form-user', {
      newUser: true,
      canwelcome: true,
    })
    checkbox(el).checked = false
    checkbox(el).dispatchEvent(new Event('change'))
    await el.updateComplete
    expect(password(el)).not.toBeNull()
    expect(el.welcome).toBe(false)
  })

  it('asks for a password when the server cannot send it', async () => {
    const el = await mount('grampsjs-form-user', {newUser: true})
    expect(checkbox(el)).toBeNull()
    expect(password(el)).not.toBeNull()
    expect(el.welcome).toBe(false)
  })

  it('has no welcome e-mail for existing users', async () => {
    const el = await mount('grampsjs-form-user', {
      canwelcome: true,
      data: users[1],
    })
    expect(checkbox(el)).toBeNull()
    expect(el.welcome).toBe(false)
  })
})

// The fork adds users through e-mail invitations or a manual setup with a
// password, not upstream's create-then-welcome form, so its tests are dropped.
describe('users table', () => {
  async function editDialog(name, props = {}) {
    const el = await mount('grampsjs-users', {
      data: users,
      ownName: 'owner',
      canwelcome: true,
      ...props,
    })
    el._handleEditClick(null, name)
    await el.updateComplete
    return el
  }
  const welcomeButton = el => el.shadowRoot.querySelector('.welcome')

  it('sends a new welcome e-mail from the edit dialog', async () => {
    const el = await editDialog('member')
    const events = []
    el.addEventListener('user:welcome', e => events.push(e.detail))
    welcomeButton(el).click()
    expect(events).toEqual(['member'])
    expect(el.dialogContent).toBe('')
  })

  it('offers no welcome e-mail to the own user', async () => {
    expect(welcomeButton(await editDialog('owner'))).toBeNull()
  })

  it('offers no welcome e-mail without an e-mail address', async () => {
    expect(welcomeButton(await editDialog('nomail'))).toBeNull()
  })

  it('offers no welcome e-mail to users with a higher role', async () => {
    expect(welcomeButton(await editDialog('admin'))).toBeNull()
  })

  it('offers no welcome e-mail when the server cannot send it', async () => {
    const el = await editDialog('member', {canwelcome: false})
    expect(welcomeButton(el)).toBeNull()
  })
})

describe('user management view', () => {
  function makeView(apiPost) {
    const view = document.createElement('grampsjs-view-user-management')
    view.appState = {i18n, apiPost}
    view._fetchUserData = vi.fn()
    view.errors = []
    view.notifications = []
    view.addEventListener('grampsjs:error', e =>
      view.errors.push(e.detail.message)
    )
    view.addEventListener('grampsjs:notification', e =>
      view.notifications.push(e.detail.message)
    )
    return view
  }

  it('offers the welcome e-mail from API 3.27.0 with e-mail set up', () => {
    const view = makeView(vi.fn())
    view._localAuth = true
    view.dbInfo = {gramps_webapi: {version: '3.27.0'}, server: {email: true}}
    expect(view._canWelcome).toBe(true)
    view.dbInfo = {gramps_webapi: {version: '3.27.0'}, server: {email: false}}
    expect(view._canWelcome).toBe(false)
    view.dbInfo = {gramps_webapi: {version: '3.26.2'}, server: {email: true}}
    expect(view._canWelcome).toBe(false)
  })

  it('offers no welcome e-mail without local sign-in', () => {
    const view = makeView(vi.fn())
    view.dbInfo = {gramps_webapi: {version: '3.27.0'}, server: {email: true}}
    view._localAuth = false
    expect(view._canWelcome).toBe(false)
  })

  it.each([
    [{enabled: false}, true],
    [{enabled: true, disable_local_auth: false}, true],
    [{enabled: true, disable_local_auth: true}, false],
    [{error: 'Not found'}, false],
  ])('reads local sign-in from the config %o', async (config, expected) => {
    apiGetOIDCConfig.mockResolvedValueOnce(config)
    const view = makeView(vi.fn())
    await view._fetchAuthConfig()
    expect(view._localAuth).toBe(expected)
  })

  it('reports a welcome e-mail that could not be sent', async () => {
    const apiPost = vi.fn().mockResolvedValue({error: 'No e-mail address'})
    const view = makeView(apiPost)
    await view._sendWelcome('member')
    expect(view.errors).toEqual(['No e-mail address'])
    expect(view.notifications).toEqual([])
  })
})
