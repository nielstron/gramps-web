import {html, css} from 'lit'

import '@material/web/button/filled-tonal-button.js'
import '@material/web/iconbutton/icon-button.js'

import {mdiTimelineOutline, mdiPencil, mdiMap} from '@mdi/js'
import {GrampsjsObject} from './GrampsjsObject.js'
import './GrampsjsFormEditEventDetails.js'
import './GrampsjsFormEditTitle.js'
import './GrampsjsIcon.js'
import './GrampsjsTooltip.js'
import {
  emptyDate,
  fireEvent,
  objectIconPath,
  getGregorianYears,
} from '../util.js'
import {formatDateString} from '../date.js'
import {personProfileName} from '../personName.js'
import './GrampsjsObjectLink.js'
import {
  eventTitleAttributeType,
  eventTitleFromEvent,
  isTitleEvent,
} from '../degree.js'

export class GrampsjsEvent extends GrampsjsObject {
  static get styles() {
    return [
      super.styles,
      css`
        p.button-list {
          margin-top: 1.5em;
        }
      `,
    ]
  }

  constructor() {
    super()
    this._objectsName = 'Events'
    this._objectIcon = objectIconPath.event
    this._objectEndpoint = 'events'
    this._showReferences = false
  }

  renderProfile() {
    const eventTitle = eventTitleFromEvent(this.data)
    return html`
      <h2>
        ${this._renderTitle()}
        ${this.edit
          ? html`
              <md-icon-button
                id="btn-edit-type"
                class="edit"
                aria-label="${this._('Edit event type')}"
                @click="${this._handleEditType}"
              >
                <grampsjs-icon
                  path="${mdiPencil}"
                  color="var(--mdc-theme-secondary)"
                ></grampsjs-icon>
              </md-icon-button>
              <grampsjs-tooltip for="btn-edit-type"
                >${this._('Edit event type')}</grampsjs-tooltip
              >
            `
          : ''}
      </h2>
      ${this.data.description || this.edit
        ? html` <dl>
            <div>
              <dt>${this._('Description')}</dt>
              <dd>${this.data.description}</dd>
            </div>
          </dl>`
        : ''}
      ${isTitleEvent(this.data) && (eventTitle || this.edit)
        ? html`<dl>
            <div>
              <dt>${this._(eventTitleAttributeType(this.data))}</dt>
              <dd>${eventTitle}</dd>
            </div>
          </dl>`
        : ''}
      ${this.edit
        ? html`
            <md-icon-button
              class="edit"
              aria-label="${this._('Edit')}"
              @click="${this._handleEditDesc}"
            >
              <grampsjs-icon
                path="${mdiPencil}"
                color="var(--mdc-theme-secondary)"
              ></grampsjs-icon>
            </md-icon-button>
          `
        : ''}

      <dl style="clear:left;">
        ${this.data?.profile?.date || this.edit
          ? html`
              <div>
                <dt>${this._('Date')}</dt>
                <dd>${formatDateString(this.data.profile.date)}</dd>
              </div>
            `
          : ''}
        ${this.data?.profile?.place || this.edit
          ? html`
              <div>
                <dt>${this._('Place')}</dt>
                <dd>
                  <grampsjs-object-link
                    object-type="place"
                    gramps-id="${this.data.extended.place.gramps_id}"
                    >${this.data.profile.place_name ||
                    this.data.profile.place}</grampsjs-object-link
                  >
                </dd>
              </div>
            `
          : ''}
      </dl>
      ${this.edit
        ? html`
            <md-icon-button
              class="edit"
              aria-label="${this._('Edit')}"
              @click="${this._handleEditDetails}"
            >
              <grampsjs-icon
                path="${mdiPencil}"
                color="var(--mdc-theme-secondary)"
              ></grampsjs-icon>
            </md-icon-button>
          `
        : ''}
      ${!this.preview &&
      (this.data?.profile?.date || this.data?.extended?.place)
        ? html`
            <div style="clear:left;"></div>
            <p class="button-list">
              ${this.data?.extended?.place?.gramps_id
                ? html`<md-filled-tonal-button
                    @click="${this._handleMapButtonClick}"
                  >
                    ${this._('Open in map')}
                    <grampsjs-icon
                      path="${mdiMap}"
                      color="currentColor"
                      slot="icon"
                    ></grampsjs-icon>
                  </md-filled-tonal-button>`
                : ''}
              <md-filled-tonal-button
                @click="${this._handleTimelineButtonClick}"
              >
                ${this._('Show on timeline')}
                <grampsjs-icon
                  path="${mdiTimelineOutline}"
                  color="currentColor"
                  slot="icon"
                ></grampsjs-icon>
              </md-filled-tonal-button>
            </p>
          `
        : ''}
    `
  }

  _handleTimelineButtonClick() {
    window.dispatchEvent(
      new CustomEvent('timeline:event-selected', {
        detail: {handle: this.data.handle},
      })
    )
    fireEvent(this, 'nav', {path: 'timeline'})
  }

  _handleMapButtonClick() {
    const params = new URLSearchParams({
      place: this.data.extended.place.gramps_id,
      events: this.data.handle,
    })
    const year = getGregorianYears(this.data.date)?.[0]
    if (Number.isFinite(year) && year > 0) params.set('year', year)
    fireEvent(this, 'nav', {path: `map?${params}`})
  }

  // eslint-disable-next-line class-methods-use-this
  _renderPerson(obj) {
    if (obj === undefined) {
      return ''
    }
    return personProfileName(obj)
  }

  // eslint-disable-next-line class-methods-use-this
  _renderFamily(obj) {
    if (obj === undefined) {
      return ''
    }
    return `${this._renderPerson(obj.family?.father)} & ${this._renderPerson(
      obj.family?.mother
    )}`
  }

  _renderPrimaryPeople() {
    const primary = this._('Primary')
    const family = this._('Family')
    const people =
      this.data?.profile?.participants?.people.filter(
        obj => obj.role === primary || obj.role === 'Primary'
      ) || []
    const families =
      this.data?.profile?.participants?.families.filter(
        obj => obj.role === family || obj.role === 'Family'
      ) || []
    return `${people
      .map(obj => this._renderPerson(obj.person), this)
      .join(', ')}
            ${families.map(obj => this._renderFamily(obj), this).join(', ')}`
  }

  _renderTitle() {
    return html`${this._eventTitle()}`
  }

  _eventTitle() {
    if (
      !this.data?.profile?.participants?.people?.length &&
      !this.data?.profile?.participants?.families?.length
    ) {
      // event without participants
      return this.data.profile.type
    }
    return `${this.data.profile.type}: ${this._renderPrimaryPeople()}`
  }

  _handleEditDetails() {
    const data = {
      date: this.data.date ?? emptyDate,
      attribute_list: this.data.attribute_list || [],
    }
    if (this.data.place) {
      data.place = this.data.place
    }
    const place = this.data?.extended?.place
    this.dialogContent = html`
      <grampsjs-form-edit-event-details
        @object:save="${this._handleSaveDetails}"
        @object:cancel="${this._handleCancelDialog}"
        .appState="${this.appState}"
        .data=${data}
        .place=${place}
        .eventType=${this.data.type}
      >
      </grampsjs-form-edit-event-details>
    `
  }

  _handleSaveDetails(e) {
    fireEvent(this, 'edit:action', {action: 'updateProp', data: e.detail.data})
    e.preventDefault()
    e.stopPropagation()
    this.dialogContent = ''
  }

  _handleEditDesc() {
    this.dialogContent = html`
      <grampsjs-form-edit-title
        @object:save="${this._handleSaveDesc}"
        @object:cancel="${this._handleCancelDialog}"
        .appState="${this.appState}"
        .data=${{description: this.data?.description || ''}}
        prop="description"
      >
      </grampsjs-form-edit-title>
    `
  }

  _handleSaveDesc(e) {
    fireEvent(this, 'edit:action', {action: 'updateProp', data: e.detail.data})
    e.preventDefault()
    e.stopPropagation()
    this.dialogContent = ''
  }

  _handleEditType() {
    this.dialogContent = html`
      <grampsjs-form-edit-type
        dialogTitle="${this._('Edit event type')}"
        formId="event-type"
        typeName="event_types"
        @object:save="${this._handleSaveType}"
        @object:cancel="${this._handleCancelDialog}"
        .appState="${this.appState}"
        .data=${{
          type: this.data?.type?.string || this.data?.type || '',
        }}
        prop="value"
      >
      </grampsjs-form-edit-type>
    `
  }
}

window.customElements.define('grampsjs-event', GrampsjsEvent)
