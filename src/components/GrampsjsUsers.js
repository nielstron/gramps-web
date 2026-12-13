import {html, css} from 'lit'

import '@material/web/dialog/dialog.js'
import '@material/web/button/text-button.js'
import '@material/web/button/filled-button.js'
import '@material/web/select/filled-select.js'
import '@material/web/select/select-option.js'
import '@material/web/textfield/filled-text-field.js'
import '@material/web/iconbutton/icon-button.js'
import '@material/web/switch/switch.js'

import {
  mdiAccountMultiplePlus,
  mdiAccountPlus,
  mdiDeleteForever,
  mdiDownload,
  mdiFilterOff,
  mdiLinkOff,
  mdiLinkPlus,
  mdiLockReset,
  mdiEmailArrowRight,
  mdiPencil,
} from '@mdi/js'

import {GrampsjsTableBase} from './GrampsjsTableBase.js'
import {userRoles} from './GrampsjsFormUser.js'
import {fireEvent} from '../util.js'
import {toIntlLocale} from '../locale.js'
import {appUrl} from '../appUrl.js'
import {personName} from '../personName.js'
import {mergeTargets} from '../userMerge.js'
import {canLinkInTree} from '../userPersonLink.js'

import './GrampsjsTooltip.js'
import './GrampsjsShareUrl.js'
import './GrampsjsIcon.js'
import './GrampsjsHelpButton.js'

const ALL_ROLES = '__all__'

export class GrampsjsUsers extends GrampsjsTableBase {
  static get styles() {
    return [
      super.styles,
      css`
        .filter-bar {
          display: flex;
          flex-wrap: wrap;
          flex-direction: row;
          align-items: center;
          gap: 8px;
          margin-top: 16px;
          margin-bottom: 4px;
        }

        .toolbar {
          display: flex;
          align-items: center;
        }

        md-filled-text-field {
          flex: 1 1 200px;
          min-width: 140px;
        }

        md-filled-select {
          flex: 0 1 160px;
          min-width: 130px;
        }

        .clear-filters {
          display: flex;
          align-items: center;
          gap: 4px;
          cursor: pointer;
          background: none;
          border: none;
          padding: 4px 0;
          color: var(--mdc-theme-secondary);
        }

        .clear-filters:hover {
          text-decoration: underline;
        }

        .user-actions {
          white-space: nowrap;
        }
        /* wide tables scroll on their own instead of widening the page,
           which on phones also pushed dialogs off the screen */
        .table-scroll {
          overflow-x: auto;
          max-width: 100%;
        }
        .invite-fields {
          display: grid;
          gap: 20px;
        }
        .invite-fields md-filled-text-field,
        .invite-fields md-filled-select {
          width: 100%;
          min-width: 0;
        }
        .invite-link {
          display: flex;
          align-items: center;
          gap: 4px;
        }
        .invite-link .url {
          border-radius: 5px;
          border: 1px solid var(--grampsjs-body-font-color-15);
          font-size: 13px;
          padding: 6px;
          word-break: break-all;
          user-select: all;
        }
        .invite-error {
          color: var(--grampsjs-alert-error-font-color);
        }
        .manual-setup {
          display: flex;
          align-items: center;
          gap: 12px;
          margin-bottom: 20px;
        }
      `,
    ]
  }

  static get properties() {
    return {
      dialogContent: {type: String},
      ismulti: {type: Boolean},
      canmerge: {type: Boolean},
      canwelcome: {type: Boolean},
      ownName: {type: String},
      personlink: {type: Boolean},
      ownTree: {type: String},
      people: {type: Object},
      _downloadUrl: {type: String},
      _userData: {type: Array},
      _filterText: {type: String},
      _filterRole: {type: String},
      invitations: {type: Array},
      inviteLinks: {type: Array},
      createdInviteLink: {type: Object},
      busy: {type: Boolean},
      invitationError: {type: String},
      _manualUser: {type: Boolean},
      _newUserRole: {type: String},
    }
  }

  constructor() {
    super()
    this.dialogContent = ''
    this.ismulti = false
    this.canmerge = false
    this.canwelcome = false
    this.ownName = ''
    this.personlink = false
    this.ownTree = ''
    this.people = {}
    this._mergeTarget = ''
    this._downloadUrl = ''
    this._userData = []
    this._filterText = ''
    this._filterRole = ALL_ROLES
    this.invitations = []
    this.inviteLinks = []
    this.createdInviteLink = null
    this.busy = false
    this.invitationError = ''
    this._manualUser = false
    this._newUserRole = '0'
  }

  get _filteredData() {
    const text = this._filterText.toLowerCase()
    return this.data.filter(obj => {
      const matchesText =
        !text ||
        (obj.name || '').toLowerCase().includes(text) ||
        (obj.full_name || '').toLowerCase().includes(text) ||
        (obj.email || '').toLowerCase().includes(text)
      const matchesRole =
        this._filterRole === ALL_ROLES || String(obj.role) === this._filterRole
      return matchesText && matchesRole
    })
  }

  render() {
    const filtered = this._filteredData
    return html`
      ${this._renderButtons()} ${this._renderFilterBar()}
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>${this._('Username: ').replace(':', '')}</th>
              <th>${this._('Full Name')}</th>
              <th>${this._('E-mail')}</th>
              <th>${this._('Role')}</th>
              <th>${this._('Account Source')}</th>
              ${this.personlink ? html`<th>${this._('Person')}</th>` : ''}
              <th></th>
            </tr>
          </thead>
          ${filtered.map(
            (obj, index) => html`
              <tr>
                <td>${obj.name}</td>
                <td>${obj.full_name}</td>
                <td>${obj.email}</td>
                <td>${this._(userRoles[obj.role])}</td>
                <td>${obj.account_source || this._('Password')}</td>
                ${this.personlink
                  ? html`<td>${this._renderPerson(obj)}</td>`
                  : ''}
                <td class="user-actions">
                  <md-icon-button
                    aria-label="${this._('Send password reset')}"
                    id="button-reset-${index}"
                    ?disabled="${!obj.email || this.busy}"
                    @click="${() =>
                      fireEvent(this, 'user:reset-password', obj.name)}"
                  >
                    <grampsjs-icon
                      path="${mdiLockReset}"
                      height="20"
                      width="20"
                      color="var(--mdc-theme-secondary)"
                    ></grampsjs-icon>
                  </md-icon-button>
                  <grampsjs-tooltip for="button-reset-${index}">
                    ${this._('Send password reset')}
                  </grampsjs-tooltip>
                  <md-icon-button
                    class="edit"
                    aria-label="${this._('Edit user')}"
                    @click="${e => this._handleEditClick(e, obj.name)}"
                    id="button-edit-${index}"
                  >
                    <grampsjs-icon
                      path="${mdiPencil}"
                      height="20"
                      width="20"
                      color="var(--mdc-theme-secondary)"
                    ></grampsjs-icon>
                  </md-icon-button>
                  <grampsjs-tooltip for="button-edit-${index}">
                    ${this._('Edit user')}
                  </grampsjs-tooltip>
                  <md-icon-button
                    class="error"
                    aria-label="${this._('Delete user')}"
                    @click="${e => this._handleDeleteClick(e, obj.name)}"
                    id="button-del-${index}"
                  >
                    <grampsjs-icon
                      path="${mdiDeleteForever}"
                      height="20"
                      width="20"
                      color="var(--grampsjs-alert-error-font-color)"
                    ></grampsjs-icon>
                  </md-icon-button>
                  <grampsjs-tooltip for="button-del-${index}">
                    ${this._('Delete user')}
                  </grampsjs-tooltip>
                </td>
              </tr>
            `
          )}
        </table>
      </div>
      ${this._renderInvitations()} ${this._renderInviteLinks()}
      ${this.dialogContent === 'invite'
        ? this._addUserDialog()
        : this.dialogContent === 'invite-link'
        ? this._inviteLinkDialog()
        : this.dialogContent}
    `
  }

  _canLinkPerson(user) {
    return this.personlink && canLinkInTree(user, this.ownTree, this.ismulti)
  }

  _renderPerson(user) {
    const person = this._canLinkPerson(user)
      ? this.people[user.person_handle]
      : null
    if (!person) {
      return ''
    }
    return html`<a href="${appUrl(`/person/${person.gramps_id}`)}"
      >${personName(person)}</a
    >`
  }

  _renderFilterBar() {
    return html`
      <div class="filter-bar">
        <md-filled-text-field
          type="search"
          label="${this._('Search')}"
          .value="${this._filterText}"
          @input="${e => {
            this._filterText = e.target.value
          }}"
        ></md-filled-text-field>
        <md-filled-select
          label="${this._('Role')}"
          .value="${this._filterRole}"
          @change="${e => {
            this._filterRole = e.target.value
          }}"
        >
          <md-select-option value="${ALL_ROLES}">
            <div slot="headline">${this._('All')}</div>
          </md-select-option>
          ${Object.keys(userRoles)
            .map(Number)
            .sort((a, b) => a - b)
            .map(
              role => html`
                <md-select-option value="${role}">
                  <div slot="headline">${this._(userRoles[role])}</div>
                </md-select-option>
              `
            )}
        </md-filled-select>
        ${this._filterText || this._filterRole !== ALL_ROLES
          ? html`
              <button
                class="clear-filters"
                id="btn-clear-filters"
                @click="${this._clearFilters}"
              >
                <grampsjs-icon
                  path="${mdiFilterOff}"
                  height="24"
                  width="24"
                  color="var(--mdc-theme-secondary)"
                ></grampsjs-icon>
              </button>
              <grampsjs-tooltip for="btn-clear-filters">
                ${this._('Clear all filters')}
              </grampsjs-tooltip>
            `
          : ''}
      </div>
    `
  }

  _renderInvitations() {
    if (!this.invitations.length) return ''
    return html` <h3>${this._('Pending invitations')}</h3>
      <div class="table-scroll">
        <table>
          <tr>
            <th>${this._('E-mail')}</th>
            <th>${this._('Role')}</th>
            <th>${this._('Status')}</th>
            <th></th>
          </tr>
          ${this.invitations.map(
            (invitation, index) => html`
              <tr>
                <td>${invitation.email}</td>
                <td>${this._(userRoles[invitation.role])}</td>
                <td>
                  ${new Date(invitation.expires_at) <= new Date()
                    ? this._('Expired')
                    : this._('Awaiting acceptance')}
                </td>
                <td class="user-actions">
                  <md-icon-button
                    aria-label="${this._('Resend invitation')}"
                    id="resend-invite-${index}"
                    ?disabled="${this.busy}"
                    @click="${() =>
                      fireEvent(this, 'user:resend-invitation', invitation.id)}"
                  >
                    <grampsjs-icon
                      path="${mdiEmailArrowRight}"
                      height="20"
                      width="20"
                      color="var(--mdc-theme-secondary)"
                    ></grampsjs-icon>
                  </md-icon-button>
                  <grampsjs-tooltip for="resend-invite-${index}"
                    >${this._('Resend invitation')}</grampsjs-tooltip
                  >
                  <md-icon-button
                    aria-label="${this._('Revoke invitation')}"
                    id="revoke-invite-${index}"
                    ?disabled="${this.busy}"
                    @click="${() =>
                      fireEvent(this, 'user:revoke-invitation', invitation.id)}"
                  >
                    <grampsjs-icon
                      path="${mdiDeleteForever}"
                      height="20"
                      width="20"
                      color="var(--grampsjs-alert-error-font-color)"
                    ></grampsjs-icon>
                  </md-icon-button>
                  <grampsjs-tooltip for="revoke-invite-${index}"
                    >${this._('Revoke invitation')}</grampsjs-tooltip
                  >
                </td>
              </tr>
            `
          )}
        </table>
      </div>`
  }

  _renderInviteLinks() {
    if (!this.inviteLinks.length) return ''
    return html` <h3>${this._('Invitation links')}</h3>
      <div class="table-scroll">
        <table>
          <tr>
            <th>${this._('Role')}</th>
            <th>${this._('Joined')}</th>
            <th>${this._('Status')}</th>
            <th></th>
          </tr>
          ${this.inviteLinks.map(
            (link, index) => html`
              <tr>
                <td>${this._(userRoles[link.role])}</td>
                <td>${link.uses} / ${link.max_uses}</td>
                <td>${this._inviteLinkStatus(link)}</td>
                <td class="user-actions">
                  <md-icon-button
                    aria-label="${this._('Revoke link')}"
                    id="revoke-link-${index}"
                    ?disabled="${this.busy}"
                    @click="${() =>
                      fireEvent(this, 'user:revoke-invite-link', link.id)}"
                  >
                    <grampsjs-icon
                      path="${mdiLinkOff}"
                      height="20"
                      width="20"
                      color="var(--grampsjs-alert-error-font-color)"
                    ></grampsjs-icon>
                  </md-icon-button>
                  <grampsjs-tooltip for="revoke-link-${index}"
                    >${this._('Revoke link')}</grampsjs-tooltip
                  >
                </td>
              </tr>
            `
          )}
        </table>
      </div>`
  }

  _inviteLinkStatus(link) {
    const expires = new Date(link.expires_at)
    if (expires <= new Date()) return this._('Expired')
    if (link.uses >= link.max_uses) return this._('Used up')
    // Gramps languages are like "en_GB", which Intl rejects with an error
    // that stopped the whole user management from rendering
    let locale
    try {
      locale = toIntlLocale(this.appState?.i18n?.lang)
    } catch {
      locale = undefined
    }
    return this._('Valid until %s', expires.toLocaleDateString(locale))
  }

  _clearFilters() {
    this._filterText = ''
    this._filterRole = ALL_ROLES
  }

  _renderButtons() {
    return html`
      <p class="toolbar">
        <md-icon-button
          class="edit"
          aria-label="${this._('Invite user')}"
          @click="${this._handleAddClick}"
          id="button-add"
        >
          <grampsjs-icon
            path="${mdiAccountPlus}"
            color="var(--mdc-theme-secondary)"
          ></grampsjs-icon>
        </md-icon-button>
        <grampsjs-tooltip for="button-add">
          ${this._('Invite user')}
        </grampsjs-tooltip>

        <md-icon-button
          class="edit"
          aria-label="${this._('Create invite link')}"
          @click="${this._handleInviteLinkClick}"
          id="button-invite-link"
        >
          <grampsjs-icon
            path="${mdiLinkPlus}"
            color="var(--mdc-theme-secondary)"
          ></grampsjs-icon>
        </md-icon-button>
        <grampsjs-tooltip for="button-invite-link">
          ${this._('Create invite link')}
        </grampsjs-tooltip>

        <md-icon-button
          class="edit"
          aria-label="${this._('Import user accounts')}"
          id="button-import"
          @click="${this._handleImportClick}"
        >
          <grampsjs-icon
            path="${mdiAccountMultiplePlus}"
            color="var(--mdc-theme-secondary)"
          ></grampsjs-icon>
        </md-icon-button>
        <grampsjs-tooltip for="button-import">
          ${this._('Import user accounts')}
        </grampsjs-tooltip>

        <md-icon-button
          class="edit"
          aria-label="${this._('Export user details')}"
          id="button-export"
          @click="${this._handleExportClick}"
        >
          <grampsjs-icon
            path="${mdiDownload}"
            color="var(--mdc-theme-secondary)"
          ></grampsjs-icon>
        </md-icon-button>
        <grampsjs-tooltip for="button-export">
          ${this._('Export user details')}
        </grampsjs-tooltip>
        <grampsjs-help-button
          path="administration/users/"
          .appState="${this.appState}"
        ></grampsjs-help-button>
        <a
          download="grampsweb-export-users.json"
          href="${this._downloadUrl}"
          id="downloadanchor"
          >&nbsp;</a
        >
      </p>
    `
  }

  _handleEditClick(e, username) {
    this.dialogContent = this._editUserDialog(username)
    this._openDialog()
  }

  _handleDeleteClick(e, username) {
    this.dialogContent = this._deleteUserDialog(username)
    this._openDialog()
  }

  _handleInviteLinkClick() {
    this.invitationError = ''
    this.createdInviteLink = null
    this._newUserRole = '0'
    this.dialogContent = 'invite-link'
  }

  _handleAddClick() {
    this.invitationError = ''
    this._manualUser = false
    this._newUserRole = '0'
    this.dialogContent = 'invite'
  }

  // A dialog can close without its buttons, e.g. through the Android back
  // gesture. Forget it then, or opening the same dialog again would not render
  // anything new and nothing would appear.
  _handleDialogClosed(e) {
    if (e.target !== e.currentTarget) return
    this.dialogContent = ''
    this.createdInviteLink = null
  }

  _openDialog() {
    const dialog = this.shadowRoot.querySelector('md-dialog')
    if (dialog !== null) {
      dialog.show()
    }
  }

  _handleImportClick() {
    this._userData = []
    this.dialogContent = this._importUsersDialog()
    this._openDialog()
  }

  async _handleExportClick() {
    this._downloadUrl = ''
    const blob = new Blob([JSON.stringify(this.data)], {
      type: 'application/json',
    })
    this._downloadUrl = URL.createObjectURL(blob)
  }

  _importUsersDialog() {
    return html`
      <md-dialog
        open
        @cancel="${e => e.preventDefault()}"
        @closed="${this._handleDialogClosed}"
      >
        <span slot="headline">${this._('Import user accounts')}</span>
        <div slot="content">
          <grampsjs-form-upload
            accept=".json"
            filename
            @formdata:changed="${this._handleUploadChanged}"
          ></grampsjs-form-upload>
        </div>
        <div slot="actions">
          <md-text-button @click="${this._handleDialogCancel}">
            ${this._('Cancel')}
          </md-text-button>
          <md-filled-button
            ?disabled="${this._userData.length === 0}"
            @click="${this._handleUpload}"
          >
            ${this._('Import')}
          </md-filled-button>
        </div>
      </md-dialog>
    `
  }

  async _handleUploadChanged() {
    const uploadForm = this.shadowRoot.querySelector('grampsjs-form-upload')
    try {
      const data = await uploadForm.readAsJson()
      this._processUserData(data)
    } catch {
      uploadForm.reset()
      fireEvent(this, 'grampsjs:error', {
        message: this._('Error parsing JSON file'),
      })
      return
    }
    this.dialogContent = this._importUsersDialog()
  }

  _processUserData(data) {
    const processedData = data
      .map(user => ({
        name: user.name,
        full_name: user.full_name,
        email: user.email,
        role: user.role,
      }))
      .filter(user => !!user.name)
    this._userData = processedData
  }

  async _handleUpload() {
    const uploadForm = this.shadowRoot.querySelector('grampsjs-form-upload')
    fireEvent(this, 'user:added-multiple', this._userData)
    uploadForm.reset()
    this.dialogContent = ''
  }

  _handleDialogCancel() {
    const uploadForm = this.shadowRoot.querySelector('grampsjs-form-upload')
    uploadForm.reset()
    this.dialogContent = ''
  }

  _startDownload() {
    this.shadowRoot.querySelector('#downloadanchor').click()
    URL.revokeObjectURL(this._downloadUrl)
    this._downloadUrl = ''
  }

  _editUserDialog(username) {
    const [user] = this.data.filter(el => el.name === username)
    return html`
      <md-dialog
        open
        @cancel="${e => e.preventDefault()}"
        @closed="${this._handleDialogClosed}"
      >
        <span slot="headline">${this._('Edit user')} &ndash; ${username}</span>
        <div slot="content">
          <grampsjs-form-user
            .data="${user}"
            .appState="${this.appState}"
            ?ismulti="${this.ismulti}"
            ?personLink="${this._canLinkPerson(user)}"
          ></grampsjs-form-user>
        </div>
        <div slot="actions">
          ${this._canMerge(user)
            ? html`
                <md-text-button
                  class="merge"
                  @click="${() => this._handleMergeClick(username)}"
                >
                  ${this._('Merge into…')}
                </md-text-button>
              `
            : ''}
          ${this._canWelcome(user)
            ? html`
                <md-text-button
                  class="welcome"
                  @click="${() => this._handleWelcomeClick(username)}"
                >
                  ${this._('Send welcome e-mail')}
                </md-text-button>
              `
            : ''}
          <md-text-button
            @click="${() => {
              this.dialogContent = ''
            }}"
          >
            ${this._('Cancel')}
          </md-text-button>
          <md-filled-button @click="${this._handleSave}">
            ${this._('_Save')}
          </md-filled-button>
        </div>
      </md-dialog>
    `
  }

  // A new link, e.g. after the first one expired. The API refuses users
  // with a higher role than the own one.
  _canWelcome(user) {
    if (!this.canwelcome || !user?.email || user.name === this.ownName) {
      return false
    }
    const ownUser = this.data.find(el => el.name === this.ownName)
    return !ownUser || user.role <= ownUser.role
  }

  _handleWelcomeClick(username) {
    fireEvent(this, 'user:welcome', username)
    this.dialogContent = ''
  }

  // Not for the own user, whom the API refuses to merge away.
  _canMerge(user) {
    return (
      this.canmerge &&
      !!user &&
      user.name !== this.ownName &&
      mergeTargets(this.data, user, this.ismulti).length > 0
    )
  }

  _handleMergeClick(username) {
    this.showMergeDialog(username, '')
  }

  // Also used to confirm a merge again after signing in through a provider.
  showMergeDialog(source, target) {
    const [user] = this.data.filter(el => el.name === source)
    if (!this._canMerge(user)) {
      return
    }
    const targets = mergeTargets(this.data, user, this.ismulti)
    this._mergeTarget = targets.some(t => t.name === target) ? target : ''
    this.dialogContent = this._mergeUserDialog(source)
  }

  _mergeUserDialog(username) {
    const [user] = this.data.filter(el => el.name === username)
    const targets = mergeTargets(this.data, user, this.ismulti)
    return html`
      <md-dialog
        open
        @cancel="${e => e.preventDefault()}"
        @closed="${this._handleDialogClosed}"
      >
        <span slot="headline"
          >${this._('Merge into…')} &ndash; ${username}</span
        >
        <div slot="content">
          <p>
            <md-filled-select
              label="${this._('Username: ').replace(':', '')}"
              style="width: 100%;"
              positioning="fixed"
              .value="${this._mergeTarget}"
              @change="${e => {
                this._mergeTarget = e.target.value
                this.dialogContent = this._mergeUserDialog(username)
              }}"
            >
              ${targets.map(
                target => html`
                  <md-select-option value="${target.name}">
                    <div slot="headline">${target.name}</div>
                    ${target.full_name
                      ? html`<div slot="supporting-text">
                          ${target.full_name}
                        </div>`
                      : ''}
                  </md-select-option>
                `
              )}
            </md-filled-select>
          </p>
          <p>
            ${this._(
              'User "%s" will be deleted. Their linked sign-in methods, access tokens and edit history move to the selected user, who keeps their own calendar link if they have one.',
              username
            )}
          </p>
          <p>${this._('This action cannot be undone.')}</p>
        </div>
        <div slot="actions">
          <md-text-button
            @click="${() => {
              this.dialogContent = ''
            }}"
          >
            ${this._('Cancel')}
          </md-text-button>
          <md-filled-button
            ?disabled="${!this._mergeTarget}"
            @click="${() => this._handleMerge(username)}"
          >
            ${this._('Merge')}
          </md-filled-button>
        </div>
      </md-dialog>
    `
  }

  _handleMerge(source) {
    fireEvent(this, 'user:merge', {source, target: this._mergeTarget})
    this.dialogContent = ''
  }

  _deleteUserDialog(username) {
    return html`
      <md-dialog
        open
        @cancel="${e => e.preventDefault()}"
        @closed="${this._handleDialogClosed}"
      >
        <div slot="content">
          <div>
            ${this._('Do you really want to delete user "%s"?', username)}
          </div>
          <div>${this._('This action cannot be undone.')}</div>
        </div>
        <div slot="actions">
          <md-text-button
            @click="${() => {
              this.dialogContent = ''
            }}"
          >
            ${this._('Cancel')}
          </md-text-button>
          <md-text-button @click="${() => this._handleDelete(username)}">
            ${this._('_Delete')}
          </md-text-button>
        </div>
      </md-dialog>
    `
  }

  _addUserDialog() {
    return html`
      <md-dialog
        open
        @cancel="${e => e.preventDefault()}"
        @closed="${this._handleDialogClosed}"
      >
        <span slot="headline"
          >${this._(this._manualUser ? 'Add a new user' : 'Invite user')}</span
        >
        <div slot="content">
          <label class="manual-setup">
            <md-switch
              aria-label="${this._('Set up manually')}"
              .selected="${this._manualUser}"
              ?disabled="${this.busy}"
              @change="${e => {
                this._manualUser = e.target.selected
                this.invitationError = ''
                if (!this._manualUser && Number(this._newUserRole) < 0)
                  this._newUserRole = '0'
              }}"
            ></md-switch>
            ${this._('Set up manually')}
          </label>
          <p>
            ${this._(
              this._manualUser
                ? 'Create the account directly with the details below.'
                : 'They will receive an email to choose their username, full name, and password. The invitation is valid for 7 days.'
            )}
          </p>
          <div class="invite-fields">
            <md-filled-text-field
              id="invite-email"
              type="email"
              required
              label="${this._('E-mail')}"
              ?disabled="${this.busy}"
            ></md-filled-text-field>
            <md-filled-select
              id="invite-role"
              label="${this._('Role')}"
              .value="${this._newUserRole}"
              @change="${e => {
                this._newUserRole = e.target.value
              }}"
              ?disabled="${this.busy}"
            >
              ${Object.keys(userRoles)
                .map(Number)
                .sort((a, b) => a - b)
                .filter(
                  role =>
                    (this._manualUser || role >= 0) &&
                    (role <= 4 || this.ismulti)
                )
                .map(
                  role => html`
                    <md-select-option value="${role}"
                      ><div slot="headline">
                        ${this._(userRoles[role])}
                      </div></md-select-option
                    >
                  `
                )}
            </md-filled-select>
            ${this._manualUser
              ? html`
                  <md-filled-text-field
                    id="user-name"
                    required
                    label="${this._('Username: ').replace(':', '')}"
                    autocomplete="off"
                    ?disabled="${this.busy}"
                  ></md-filled-text-field>
                  <md-filled-text-field
                    id="user-full-name"
                    required
                    label="${this._('Full Name')}"
                    autocomplete="off"
                    ?disabled="${this.busy}"
                  ></md-filled-text-field>
                  <md-filled-text-field
                    id="user-password"
                    type="password"
                    required
                    minlength="12"
                    supporting-text="${this._('At least 12 characters')}"
                    label="${this._('Password: ').replace(':', '')}"
                    autocomplete="new-password"
                    ?disabled="${this.busy}"
                  ></md-filled-text-field>
                `
              : ''}
          </div>
          ${this.invitationError
            ? html`<p class="invite-error" role="alert">
                ${this.invitationError}
              </p>`
            : ''}
        </div>
        <div slot="actions">
          <md-text-button
            ?disabled="${this.busy}"
            @click="${() => {
              this.dialogContent = ''
            }}"
          >
            ${this._('Cancel')}
          </md-text-button>
          <md-filled-button
            @click="${this._handleInvite}"
            ?disabled="${this.busy}"
          >
            ${this._(this._manualUser ? 'Create user' : 'Send invitation')}
          </md-filled-button>
        </div>
      </md-dialog>
    `
  }

  _inviteLinkDialog() {
    const link = this.createdInviteLink
    return html`
      <md-dialog
        open
        @cancel="${e => e.preventDefault()}"
        @closed="${this._handleDialogClosed}"
      >
        <span slot="headline">${this._('Create invite link')}</span>
        <div slot="content">
          ${link
            ? html`
                <p>
                  ${this._(
                    'Share this link. Whoever opens it enters their e-mail address and receives a personal invitation there.'
                  )}
                </p>
                <p class="invite-link">
                  <span class="url">${link.url}</span>
                  <grampsjs-share-url
                    href="${link.url}"
                    .appState="${this.appState}"
                  ></grampsjs-share-url>
                </p>
                <p>
                  ${this._(
                    'Copy the link now. For security, it cannot be shown again.'
                  )}
                </p>
              `
            : html`
                <p>
                  ${this._(
                    'Anyone who opens the link enters their e-mail address and receives a personal invitation there. Links can be forwarded, so they cannot grant owner rights.'
                  )}
                </p>
                <div class="invite-fields">
                  <md-filled-select
                    id="invite-link-role"
                    label="${this._('Role')}"
                    .value="${this._newUserRole}"
                    @change="${e => {
                      this._newUserRole = e.target.value
                    }}"
                    ?disabled="${this.busy}"
                  >
                    ${[0, 1, 2, 3].map(
                      role => html`
                        <md-select-option value="${role}"
                          ><div slot="headline">
                            ${this._(userRoles[role])}
                          </div></md-select-option
                        >
                      `
                    )}
                  </md-filled-select>
                  <md-filled-text-field
                    id="invite-link-uses"
                    type="number"
                    min="1"
                    max="100"
                    value="1"
                    required
                    label="${this._('Number of people who can join')}"
                    ?disabled="${this.busy}"
                  ></md-filled-text-field>
                  <md-filled-text-field
                    id="invite-link-days"
                    type="number"
                    min="1"
                    max="30"
                    value="7"
                    required
                    label="${this._('Valid for (days)')}"
                    ?disabled="${this.busy}"
                  ></md-filled-text-field>
                </div>
              `}
          ${this.invitationError
            ? html`<p class="invite-error" role="alert">
                ${this.invitationError}
              </p>`
            : ''}
        </div>
        <div slot="actions">
          ${link
            ? html`<md-filled-button
                @click="${() => {
                  this.dialogContent = ''
                  this.createdInviteLink = null
                }}"
                >${this._('Done')}</md-filled-button
              >`
            : html`<md-text-button
                  ?disabled="${this.busy}"
                  @click="${() => {
                    this.dialogContent = ''
                  }}"
                >
                  ${this._('Cancel')}
                </md-text-button>
                <md-filled-button
                  @click="${this._handleCreateInviteLink}"
                  ?disabled="${this.busy}"
                >
                  ${this._('Create link')}
                </md-filled-button>`}
        </div>
      </md-dialog>
    `
  }

  _handleCreateInviteLink() {
    const uses = this.shadowRoot.querySelector('#invite-link-uses')
    const days = this.shadowRoot.querySelector('#invite-link-days')
    if (![uses, days].every(field => field.reportValidity())) return
    fireEvent(this, 'user:create-invite-link', {
      role: Number(this.shadowRoot.querySelector('#invite-link-role').value),
      max_uses: Number(uses.value),
      expires_in_days: Number(days.value),
    })
  }

  _handleInvite() {
    const email = this.shadowRoot.querySelector('#invite-email')
    email.value = email.value.trim()
    if (!email.reportValidity()) return
    const role = Number(this.shadowRoot.querySelector('#invite-role').value)
    if (this._manualUser) {
      const name = this.shadowRoot.querySelector('#user-name')
      const fullName = this.shadowRoot.querySelector('#user-full-name')
      const password = this.shadowRoot.querySelector('#user-password')
      name.value = name.value.trim()
      fullName.value = fullName.value.trim()
      if (![name, fullName, password].every(field => field.reportValidity()))
        return
      fireEvent(this, 'user:added', {
        email: email.value,
        role,
        name: name.value,
        full_name: fullName.value,
        password: password.value,
      })
      return
    }
    fireEvent(this, 'user:invited', {email: email.value, role})
  }

  _handleSave() {
    const form = this.shadowRoot.querySelector('grampsjs-form-user')
    if (form !== null) {
      const existingUser = this.data
        .map(user => user.name)
        .includes(form.data.name)
      // the API would create the user, but nobody could sign in as them
      if (
        !existingUser &&
        form.welcome &&
        (!form.data.email || !form.isEmailValid())
      ) {
        fireEvent(this, 'grampsjs:error', {
          message: this._('Invalid E-mail address'),
        })
        return
      }
      fireEvent(
        this,
        existingUser ? 'user:updated' : 'user:added',
        existingUser ? form.data : {...form.data, welcome: form.welcome}
      )
      this.dialogContent = ''
    }
  }

  _handleDelete(username) {
    fireEvent(this, 'user:deleted', username)
    this.dialogContent = ''
  }

  updated(changed) {
    if (changed.has('_downloadUrl') && this._downloadUrl) {
      this._startDownload()
    }
  }
}

window.customElements.define('grampsjs-users', GrampsjsUsers)
