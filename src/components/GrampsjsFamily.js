import {css, html} from 'lit'

import '@material/web/iconbutton/icon-button.js'

import {mdiLinkOff, mdiLinkPlus, mdiPencil} from '@mdi/js'

import {fireEvent, objectIconPath} from '../util.js'
import {formatDateString} from '../date.js'
import './GrampsjsIcon.js'
import './GrampsjsObjectLink.js'
import './GrampsjsFormEditFamily.js'
import './GrampsjsFormPersonRef.js'
import {GrampsjsObject} from './GrampsjsObject.js'
import {getSymbols} from '../symbols.js'

export class GrampsjsFamily extends GrampsjsObject {
  static get styles() {
    return [
      super.styles,
      css`
        :host {
          .parent-dates {
            display: block;
            font-size: 0.85em;
          }

          .parent-row {
            display: flex;
            align-items: center;
            gap: 0;
          }

          .parent-info {
            flex: 1;
          }

          .parent-actions {
            display: flex;
            align-items: center;
            flex-shrink: 0;
          }
        }
      `,
    ]
  }

  constructor() {
    super()
    this._showReferences = false
    this._objectsName = 'Families'
    this._objectEndpoint = 'families'
    this._objectIcon = objectIconPath.family
  }

  _parentLabel(role) {
    const fatherSex = this.data?.profile?.father?.sex
    const motherSex = this.data?.profile?.mother?.sex
    const hasFather = Object.keys(this.data?.profile?.father ?? {}).length > 0
    const hasMother = Object.keys(this.data?.profile?.mother ?? {}).length > 0
    const gendersEqual = hasFather && hasMother && fatherSex === motherSex
    if (role === 'father') {
      return gendersEqual ||
        (hasFather && fatherSex !== 'M' && fatherSex !== 'F')
        ? this._('Partner 1')
        : this._('Father')
    }
    return gendersEqual || (hasMother && motherSex !== 'M' && motherSex !== 'F')
      ? this._('Partner 2')
      : this._('Mother')
  }

  renderProfile() {
    return html`
      <h2>${this._renderTitle()}</h2>
      ${this._renderParent('father', this._parentLabel('father'))}
      ${this._renderParent('mother', this._parentLabel('mother'))}
      ${this._renderMarriageBlock()}
    `
  }

  _renderTitle() {
    return html`
      ${this.data?.profile?.father?.name_given || '…'}
      ${this.data?.profile?.father?.name_surname || '…'} &amp;
      ${this.data?.profile?.mother?.name_given || '…'}
      ${this.data?.profile?.mother?.name_surname || '…'}
    `
  }

  _renderMarriageBlock() {
    const relType = this.data?.profile?.relationship
    const marriage = this.data?.profile?.marriage
    const divorce = this.data?.profile?.divorce
    const hasMarriage = marriage?.date || marriage?.place
    const hasDivorce = divorce && Object.keys(divorce).length > 0
    const {marriageSymbol, divorceSymbol} = getSymbols(
      this.appState.settings,
      s => this._(s)
    )
    if (!relType && !hasMarriage && !hasDivorce && !this.edit) {
      return ''
    }
    return html`
      <dl>
        <div>
          <dt>${this._('Relationship type:').replace(':', '')}</dt>
          <dd class="${this.edit ? 'parent-row' : ''}">
            <div class="parent-info">
              ${relType || ''}
              ${hasMarriage
                ? html`<span class="parent-dates">
                    <span class="sym">${marriageSymbol}</span>
                    ${formatDateString(marriage.date)}
                    ${marriage.place
                      ? `${this._('in')} ${
                          marriage.place_name || marriage.place
                        }`
                      : ''}
                  </span>`
                : ''}
              ${hasDivorce
                ? html`<span class="parent-dates">
                    <span class="sym">${divorceSymbol}</span>
                    ${formatDateString(divorce.date)}
                    ${divorce.place ? `${this._('in')} ${divorce.place}` : ''}
                  </span>`
                : ''}
            </div>
            ${this.edit
              ? html`
                  <div class="parent-actions">
                    <md-icon-button
                      class="edit"
                      aria-label="${this._('Edit')}"
                      @click="${this._handleEditFamily}"
                    >
                      <grampsjs-icon
                        path="${mdiPencil}"
                        color="var(--mdc-theme-secondary)"
                      ></grampsjs-icon>
                    </md-icon-button>
                  </div>
                `
              : ''}
          </dd>
        </div>
      </dl>
    `
  }

  _renderParent(parent, label) {
    const profile = this.data?.profile[parent]
    const hasProfile = Object.keys(profile ?? {}).length > 0
    const birthDate = formatDateString(profile?.birth?.date)
    const deathDate = formatDateString(profile?.death?.date)
    const canAdd = this.appState?.permissions?.canAdd
    const {birthSymbol, deathSymbol} = getSymbols(this.appState.settings, s =>
      this._(s)
    )

    return html`
      <dl>
        <div>
          <dt>${label}</dt>
          <dd class="${this.edit || canAdd ? 'parent-row' : ''}">
            <div class="parent-info">
              ${hasProfile
                ? html`<grampsjs-object-link
                      object-type="person"
                      gramps-id="${profile.gramps_id}"
                      >${profile.name_given || '…'}
                      ${profile.name_surname || '…'}</grampsjs-object-link
                    >
                    ${birthDate || deathDate
                      ? html`<span class="parent-dates">
                          ${birthDate
                            ? html`<span class="sym">${birthSymbol}</span>
                                ${birthDate}`
                            : ''}
                          ${birthDate && deathDate ? ' ' : ''}
                          ${deathDate
                            ? html`<span class="sym">${deathSymbol}</span>
                                ${deathDate}`
                            : ''}
                        </span>`
                      : ''}`
                : '…'}
            </div>
            ${this.edit || canAdd
              ? html`
                  <div class="parent-actions">
                    ${this.edit && hasProfile
                      ? html`
                          <md-icon-button
                            class="edit"
                            title="${this._('Remove')}"
                            aria-label="${this._('Remove')}"
                            @click="${e =>
                              this._handleParentChanged(e, parent)}"
                          >
                            <grampsjs-icon
                              path="${mdiLinkOff}"
                              color="var(--mdc-theme-secondary)"
                            ></grampsjs-icon>
                          </md-icon-button>
                        `
                      : ''}
                    ${canAdd
                      ? html`
                          <md-icon-button
                            class="edit"
                            title="${this._('Add or link person')}"
                            aria-label="${this._('Add or link person')}"
                            @click="${() => this._handleParentShare(parent)}"
                          >
                            <grampsjs-icon
                              path="${mdiLinkPlus}"
                              color="var(--mdc-theme-secondary)"
                            ></grampsjs-icon>
                          </md-icon-button>
                        `
                      : ''}
                  </div>
                `
              : ''}
          </dd>
        </div>
      </dl>
    `
  }

  _handleParentShare(parent) {
    this.dialogContent = html`
      <grampsjs-form-personref
        @object:save="${e => this._handleParentChanged(e, parent)}"
        @object:cancel="${this._handleCancelDialog}"
        .appState="${this.appState}"
        dialogTitle="${this._('Add or link person')}"
      >
      </grampsjs-form-personref>
    `
  }

  _handleParentChanged(e, parent) {
    const handle = e.detail.data?.ref ?? ''
    if (handle) {
      fireEvent(this, 'edit:action', {
        action: 'linkParentToFamily',
        data: {
          familyHandle: this.data.handle,
          parentHandle: handle,
          role: parent,
        },
      })
    } else {
      fireEvent(this, 'edit:action', {
        action: 'updateProp',
        data: {[`${parent}_handle`]: ''},
      })
    }
    this.dialogContent = ''
  }

  _handleEditFamily() {
    const data = {
      type: this.data?.type?.string || this.data.type,
    }

    this.dialogContent = html`
      <grampsjs-form-edit-family
        @object:save="${this._handleSaveDetails}"
        @object:cancel="${this._handleCancelDialog}"
        .appState="${this.appState}"
        .data=${data}
      >
      </grampsjs-form-edit-family>
    `
  }

  _handleSaveDetails(e) {
    fireEvent(this, 'edit:action', {action: 'updateProp', data: e.detail.data})
    e.preventDefault()
    e.stopPropagation()
    this.dialogContent = ''
  }
}

window.customElements.define('grampsjs-family', GrampsjsFamily)
