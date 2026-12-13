import {LitElement, css, html} from 'lit'

import '@material/web/button/text-button'
import '@material/web/iconbutton/icon-button.js'
import {mdiAccountArrowLeft, mdiPencil} from '@mdi/js'

import {sharedStyles, iconButtonColorStyles} from '../SharedStyles.js'
import './GrampsjsIcon.js'
import './GrampsjsTooltip.js'
import './GrampsjsSearchResultList.js'
import {GrampsjsAppStateMixin} from '../mixins/GrampsjsAppStateMixin.js'
import './GrampsjsFormSelectObject.js'

export class GrampsjsHomePerson extends GrampsjsAppStateMixin(LitElement) {
  static get styles() {
    return [
      sharedStyles,
      iconButtonColorStyles,
      css`
        h3 {
          margin-bottom: 15px;
        }
        .note {
          margin: -8px 0 8px;
          color: var(--grampsjs-text-secondary-color);
          font-size: 14px;
        }

        /* the row is as wide as its text, so the edit button follows the
           name */
        .content {
          display: flex;
          align-items: center;
          gap: 4px;
        }

        .content grampsjs-search-result-list {
          flex: 0 1 auto;
          min-width: 0;
        }

        .content md-icon-button {
          flex: none;
          --grampsjs-icon-button-color: var(--grampsjs-text-secondary-color);
        }
      `,
    ]
  }

  static get properties() {
    return {
      homePersonDetails: {type: Object},
      homePersonMissing: {type: Boolean},
      homePersonGrampsId: {type: String},
    }
  }

  constructor() {
    super()
    this.homePersonDetails = {}
    this.homePersonMissing = false
    this.homePersonGrampsId = ''
  }

  render() {
    return html`
      <h3>${this._('View as')}</h3>
      ${this._renderLinkNote()}
      ${this.homePersonGrampsId && !this.homePersonMissing
        ? html`
            <div class="content">
              <grampsjs-search-result-list
                large
                linked
                .appState="${this.appState}"
                ?loading="${!this.homePersonDetails?.handle}"
                numberLoading="1"
                .data=${[
                  {object: this.homePersonDetails, object_type: 'person'},
                ]}
              >
              </grampsjs-search-result-list>
              <md-icon-button
                id="btn-edit-home-person"
                aria-label="${this._('Choose who to view as')}"
                @click="${this._handleEditClick}"
              >
                <grampsjs-icon
                  path="${mdiPencil}"
                  color="currentColor"
                  height="20"
                  width="20"
                ></grampsjs-icon>
              </md-icon-button>
              <grampsjs-tooltip
                for="btn-edit-home-person"
                .appState="${this.appState}"
                >${this._('Choose who to view as')}</grampsjs-tooltip
              >
            </div>
          `
        : html` <md-text-button trailing-icon @click="${this._handleEditClick}">
            ${this._('Choose who to view as')}
            <svg viewBox="0 0 24 24" slot="icon">
              <path d="${mdiPencil}" />
            </svg>
          </md-text-button>`}
      <grampsjs-form-select-object
        @select-object:changed="${this._handleHomePerson}"
        objectType="person"
        .appState="${this.appState}"
        id="homeperson-select"
        label="${this._('Select')}"
        fixedMenuPosition
        hideButton
      ></grampsjs-form-select-object>
    `
  }

  // The person the account is linked to, whom "view as" defaults to
  get _linkedGrampsId() {
    return this.appState?.linkedPerson?.gramps_id || ''
  }

  _renderLinkNote() {
    const linked = this._linkedGrampsId
    if (!linked) return ''
    if (linked === this.homePersonGrampsId) {
      return html`<p class="note">${this._('This is you.')}</p>`
    }
    return html`<p class="note">
      <md-text-button @click="${this._handleBackToLinked}">
        ${this._('View as yourself')}
        <svg viewBox="0 0 24 24" slot="icon">
          <path d="${mdiAccountArrowLeft}" />
        </svg>
      </md-text-button>
    </p>`
  }

  // Removes the own choice, so "view as" is the linked person again
  async _handleBackToLinked() {
    await this.appState.updateUserSettings({homePerson: null})
  }

  _handleEditClick(e) {
    const anchor = e.detail?.sourceElement ?? e.currentTarget
    this.renderRoot.querySelector('#homeperson-select')?.open(anchor)
  }

  async _handleHomePerson(e) {
    const obj = e.detail.objects[0]
    if (obj.object?.gramps_id) {
      const result = await this.appState.updateUserSettings({
        homePerson: obj.object.gramps_id,
      })
      if ('data' in result) this.homePersonDetails = obj.object
    }
    e.preventDefault()
    e.stopPropagation()
  }
}

window.customElements.define('grampsjs-home-person', GrampsjsHomePerson)
