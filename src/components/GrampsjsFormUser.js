/*
Element for selecting a Gramps type
*/

import {html, css, LitElement} from 'lit'
import '@material/web/select/filled-select.js'
import '@material/web/select/select-option.js'
import '@material/web/checkbox/checkbox.js'

import {sharedStyles} from '../SharedStyles.js'
import './GrampsjsFormString.js'
import './GrampsjsFormSelectObjectList.js'
import {GrampsjsAppStateMixin} from '../mixins/GrampsjsAppStateMixin.js'
import {fetchNameSuggestions} from '../userPersonLink.js'

export const userRoles = {
  '-2': 'unconfirmed',
  '-1': 'disabled',
  0: 'Guest',
  1: 'Member',
  2: 'Contributor',
  3: 'Editor',
  4: 'Owner',
  5: 'Administrator',
}

const defaultRole = 0

class GrampsjsFormUser extends GrampsjsAppStateMixin(LitElement) {
  static get styles() {
    return [
      sharedStyles,
      css`
        .hide {
          display: none;
        }

        /* the picker's own paragraphs add the space below */
        h3.label {
          margin-top: 24px;
          margin-bottom: 0;
        }

        label.checkbox {
          display: flex;
          align-items: center;
          gap: 8px;
        }
      `,
    ]
  }

  static get properties() {
    return {
      data: {type: Object},
      ismulti: {type: Boolean},
      isFormValid: {type: Boolean},
      newUser: {type: Boolean},
      personLink: {type: Boolean},
      _personSuggestions: {state: true},
      canwelcome: {type: Boolean},
    }
  }

  constructor() {
    super()
    this.data = {role: defaultRole}
    this.ismulti = false
    this.isFormValid = false
    this.newUser = false
    this.personLink = false
    this._personSuggestions = []
    this._suggestionsFor = null
    this.canwelcome = false
  }

  // Whether the new user chooses their password with the link in a welcome
  // e-mail, so that the form asks for none
  get welcome() {
    return this.newUser && this.canwelcome && (this.data.welcome ?? true)
  }

  render() {
    return html`
      <p>
        <grampsjs-form-string
          required
          @formdata:changed="${this._handleFormData}"
          fullwidth
          id="name"
          ?hidden="${!this.newUser}"
          label="${this._('Username: ').replace(':', '')}"
          value="${this.data.name || ''}"
        ></grampsjs-form-string>
      </p>
      ${this.newUser && this.canwelcome
        ? html`
            <p>
              <label class="checkbox">
                <md-checkbox
                  touch-target="wrapper"
                  .checked="${this.welcome}"
                  @change="${this._handleWelcomeChange}"
                ></md-checkbox>
                <span>${this._('Send welcome e-mail')}</span>
              </label>
            </p>
          `
        : ''}
      ${this.newUser && !this.welcome
        ? html`
            <p>
              <grampsjs-form-string
                required
                @formdata:changed="${this._handleFormData}"
                fullwidth
                id="password"
                type="password"
                label="${this._('Password: ').replace(':', '')}"
                value="${this.data.password || ''}"
              ></grampsjs-form-string>
            </p>
          `
        : ''}
      <p>
        <grampsjs-form-string
          required
          @formdata:changed="${this._handleFormData}"
          fullwidth
          id="full_name"
          label="${this._('Full Name')}"
          value="${this.data.full_name || ''}"
        ></grampsjs-form-string>
      </p>
      <p>
        <grampsjs-form-string
          required
          @formdata:changed="${this._handleFormData}"
          fullwidth
          id="email"
          label="${this._('E-mail')}"
          type="email"
          value="${this.data.email || ''}"
        ></grampsjs-form-string>
      </p>
      <p>
        <md-filled-select
          @change="${this._handleRoleChange}"
          id="role"
          style="width: 100%;"
        >
          ${Object.keys(userRoles)
            .map(Number)
            .sort((a, b) => a - b)
            .filter(x => x <= 4 || this.ismulti)
            .map(
              role => html`
                <md-select-option
                  value="${role}"
                  ?selected="${role === (this.data.role ?? defaultRole)}"
                >
                  <div slot="headline">${this._(userRoles[role])}</div>
                </md-select-option>
              `
            )}
        </md-filled-select>
      </p>
      ${this.personLink ? this._renderPerson() : ''}
    `
  }

  _renderPerson() {
    const handle = this.data.person_handle
    return html`
      <h3 class="label">${this._('Person')}</h3>
      <grampsjs-form-select-object-list
        id="person"
        objectType="person"
        fixedMenuPosition
        .objectsInitial="${handle ? [{object_type: 'person', handle}] : []}"
        .suggestedObjects="${handle ? [] : this._personSuggestions}"
        .appState="${this.appState}"
        @formdata:changed="${this._handlePersonChange}"
      ></grampsjs-form-select-object-list>
    `
  }

  updated(changed) {
    super.updated?.(changed)
    if (changed.has('data') || changed.has('personLink')) {
      this._loadPersonSuggestions()
    }
  }

  // People whose names match the user's full name, suggested in the picker
  // while the account isn't linked to anyone
  async _loadPersonSuggestions() {
    const fullName = (this.data?.full_name || '').trim()
    if (!this.personLink || this.data?.person_handle || !fullName) {
      return
    }
    if (fullName === this._suggestionsFor) {
      return
    }
    this._suggestionsFor = fullName
    const suggestions = await fetchNameSuggestions(this.appState, fullName)
    // the name may have changed meanwhile
    if (fullName === this._suggestionsFor) {
      this._personSuggestions = suggestions
    }
  }

  // The object list reports the handles of its people whenever they change:
  // when the picker selects someone, when the person is removed, and when the
  // linked person is loaded. The picker's own events don't leave the list.
  _handlePersonChange(e) {
    e.stopPropagation()
    const [handle] = e.detail.data ?? []
    if ((handle || null) === (this.data?.person_handle || null)) return
    this.data = {...this.data, person_handle: handle || null}
  }

  reset() {
    this.shadowRoot
      .querySelectorAll('grampsjs-form-string')
      .forEach(element => element.reset())
  }

  _handleFormData(e) {
    const originalTarget = e.composedPath()[0]
    this.data = {...this.data, [originalTarget.id]: e.detail.data}
    e.stopPropagation()
    this._checkFormValid()
  }

  _handleRoleChange(e) {
    const role = parseInt(e.target.value, 10)
    this.data = {...this.data, role}
    this._checkFormValid()
  }

  isEmailValid() {
    return !!this.shadowRoot.getElementById('email')?.isValid()
  }

  _handleWelcomeChange(e) {
    this.data = {...this.data, welcome: e.target.checked}
    this.updateComplete.then(() => this._checkFormValid())
  }

  _checkFormValid() {
    const fields = Array.from(
      this.shadowRoot.querySelectorAll('grampsjs-form-string')
    )
    this.isFormValid = fields.every(el => el.isValid())
  }
}

window.customElements.define('grampsjs-form-user', GrampsjsFormUser)
