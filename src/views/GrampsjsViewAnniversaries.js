import {html, css} from 'lit'
import '@material/web/list/list'
import '@material/web/list/list-item'

import '../components/GrampsjsTimedelta.js'
import {GrampsjsConnectedComponent} from '../components/GrampsjsConnectedComponent.js'
import {eventTitleFromProfile} from '../util.js'
import {formatDateString} from '../date.js'
import {appUrl} from '../appUrl.js'

export class GrampsjsViewAnniversaries extends GrampsjsConnectedComponent {
  static get properties() {
    return {
      ...super.properties,
      homePersonHandle: {type: String},
      relationshipDegree: {type: Number},
    }
  }

  constructor() {
    super()
    this.homePersonHandle = ''
    this.relationshipDegree = 4
    this._lastRelationshipDegree = undefined
    this.loading = false
    this._data = {data: []}
  }

  static get styles() {
    return [
      super.styles,
      css`
        .date {
          font-size: 0.9em;
          color: var(--grampsjs-text-secondary-color);
        }

        .title {
          margin-top: 0.4em;
          margin-bottom: 0.7em;
        }

        h3 {
          margin-bottom: 15px;
        }

        /* the size of a person's avatar, so the text lines up with the
           other lists on the dashboard */
        .years {
          height: 40px;
          width: 40px;
          border-radius: 50%;
          background-color: var(--mdc-theme-primary);
          opacity: 0.6;
          color: var(--mdc-theme-on-primary);
          font-size: 15px;
          line-height: 40px;
          display: inline-block;
          text-align: center;
          font-family: var(--grampsjs-heading-font-family);
          font-weight: var(--grampsjs-font-weight-body);
        }
      `,
    ]
  }

  renderLoading() {
    return html`<h3>${this._('Anniversaries')}</h3>
      <md-list>
        ${Array(2).fill(
          html`
            <md-list-item type="button" noninteractive>
              <span slot="headline" class="skeleton" style="width:15em;"
                >&nbsp;</span
              >
              <span slot="supporting-text" class="skeleton" style="width:10em;"
                >&nbsp;</span
              >
              <span slot="start" class="skeleton avatar">&nbsp;</span>
            </md-list-item>
          `
        )}
      </md-list>`
  }

  renderContent() {
    return html`<h3>${this._('Anniversaries')}</h3>
      ${this._data.data.length === 0
        ? html`<p>${this._('None')}.</p>`
        : html`
            <md-list class="large">
              ${this._data.data.map(event => this._renderEvent(event))}
            </md-list>
          `} `
  }

  _renderEvent(event) {
    let date = new Date()
    date = new Date(event.date.year, date.getMonth(), date.getDate())
    const timestamp = date.getTime() / 1000
    const years = new Date().getFullYear() - date.getFullYear()
    if (years < 1) {
      return ''
    }
    return html`
      <md-list-item
        type="link"
        href="${appUrl(`/event/${event.gramps_id}`)}"
        @keydown="${this._handleKeyDown}"
      >
        <span slot="headline"
          >${eventTitleFromProfile(event.profile, false)}</span
        >
        <span slot="start" class="years">${years}</span>
        <span slot="supporting-text">
          <grampsjs-timedelta
            timestamp="${timestamp}"
            locale="${this.appState.i18n.lang}"
          ></grampsjs-timedelta>
          (${formatDateString(event.profile.date)})${event?.profile?.place
            ? html` · ${event.profile.place_name || event.profile.place}`
            : ''}
        </span>
      </md-list-item>
    `
  }

  connectedCallback() {
    super.connectedCallback()
    this._boundHandleVisibility = () => {
      if (!document.hidden && this.getUrl() !== this._oldUrl) {
        this._updateData()
      }
    }
    document.addEventListener('visibilitychange', this._boundHandleVisibility)
  }

  disconnectedCallback() {
    document.removeEventListener(
      'visibilitychange',
      this._boundHandleVisibility
    )
    super.disconnectedCallback()
  }

  // eslint-disable-next-line class-methods-use-this
  _handleKeyDown(event) {
    if (event.code === 'Enter') {
      event.target.click()
      event.preventDefault()
      event.stopPropagation()
    }
  }

  update(changed) {
    if (changed.has('homePersonHandle') && !this.homePersonHandle) {
      this.loading = false
      this.error = false
      this._data = {data: []}
    }
    if (this._lastRelationshipDegree !== this.relationshipDegree) {
      this._lastRelationshipDegree = this.relationshipDegree
      this._oldUrl = ''
    }
    super.update(changed)
  }

  async _updateGetData(url) {
    const data = await this.appState.apiGet(url)
    if ('data' in data) {
      this._data = {data: data.data.events}
      this.error = false
      this._fireUpdateEvent()
    } else if ('error' in data) {
      this.error = true
      this._errorMessage = data.error
      this._errorDetail = data.errorDetail ?? {}
    }
  }

  getUrl() {
    if (!this.homePersonHandle) return ''
    const now = new Date()
    const m = now.getMonth() + 1
    const d = now.getDate()
    return `/api/views/anniversaries/${encodeURIComponent(
      this.homePersonHandle
    )}?month=${m}&day=${d}&degree=${this.relationshipDegree}&limit=10&locale=${
      this.appState.i18n.lang || 'en'
    }`
  }
}

window.customElements.define(
  'grampsjs-view-anniversaries',
  GrampsjsViewAnniversaries
)
