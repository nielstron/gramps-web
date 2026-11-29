import {css, html} from 'lit'
import '@material/web/button/outlined-button.js'
import '@material/web/tabs/tabs.js'
import '@material/web/tabs/primary-tab.js'
import {mdiDeleteSweep} from '@mdi/js'

import {GrampsjsView} from './GrampsjsView.js'
import {getRecentObjects, setRecentObjects} from '../api.js'
import '../components/GrampsjsSearchResultList.js'
import '../components/GrampsjsIcon.js'
import './GrampsjsViewRevisions.js'
import {fireEvent} from '../util.js'
import {objectSummariesUrl} from '../objectPicker.js'

export class GrampsjsViewRecentObject extends GrampsjsView {
  static get styles() {
    return [
      super.styles,
      css`
        md-tabs {
          margin-bottom: 24px;
          width: max-content;
          max-width: 100%;
        }

        md-primary-tab {
          flex: 0 0 auto;
          width: auto;
        }

        .toolbar {
          display: flex;
          justify-content: flex-end;
          margin-bottom: 8px;
        }
      `,
    ]
  }

  static get properties() {
    return {
      _data: {type: Array},
      _searchResult: {type: Array},
      _isStale: {type: Boolean},
    }
  }

  constructor() {
    super()
    this._searchResult = []
    this._data = []
    this._isStale = false
  }

  connectedCallback() {
    super.connectedCallback()
    this._boundHandleEvent = this._handleEvent.bind(this)
    window.addEventListener('object:loaded', this._boundHandleEvent)
    this._boundStorageHandler = this._handleStorage.bind(this)
    window.addEventListener('storage', this._boundStorageHandler)
    this._handleStorage()
  }

  _handleStorage() {
    const recentObjects = getRecentObjects()
    if (recentObjects !== undefined && recentObjects !== null) {
      this._data = recentObjects
      if (this._hasFirstUpdated) {
        this._fetchData(this.appState.i18n.lang)
      }
    }
  }

  _handleEvent(event) {
    this._data = this._data.filter(
      obj =>
        obj.grampsId !== event.detail.grampsId ||
        obj.className !== event.detail.className
    )
    this._data.push(event.detail)
    this._data = this._data.slice(-20)
    setRecentObjects(this._data)
    if (this.active) {
      this._fetchData(this.appState.i18n.lang)
    } else {
      this._isStale = true
    }
  }

  _handleClear() {
    this._data = []
    setRecentObjects(this._data)
  }

  render() {
    const canSeeEdits = this.appState.permissions.canViewPrivate
    const edited = canSeeEdits && this.appState.path.pageId === 'edited'
    return html`
      <md-tabs .activeTabIndex=${edited ? 1 : 0}>
        <md-primary-tab @click=${() => this._selectTab('recent')}>
          ${this._('Recently browsed')}
        </md-primary-tab>
        ${canSeeEdits
          ? html`
              <md-primary-tab @click=${() => this._selectTab('recent/edited')}>
                ${this._('Recently edited')}
              </md-primary-tab>
            `
          : ''}
      </md-tabs>
      ${edited
        ? html`
            <grampsjs-view-revisions
              embedded
              active
              .appState=${this.appState}
            ></grampsjs-view-revisions>
          `
        : this._renderRecentlyBrowsed()}
    `
  }

  _renderRecentlyBrowsed() {
    return html` <div class="toolbar">
        <md-outlined-button
          @click="${this._handleClear}"
          ?disabled=${this._data.length === 0}
        >
          <grampsjs-icon
            slot="icon"
            path="${mdiDeleteSweep}"
            color="currentColor"
            height="20"
            width="20"
          ></grampsjs-icon>
          ${this._('Clear _All')}
        </md-outlined-button>
      </div>
      ${this._data.length === 0
        ? html` <p>${this._('None')}.</p> `
        : html`
            <grampsjs-search-result-list
              .data="${this._searchResult.slice().reverse()}"
              .appState="${this.appState}"
              showTags
              large
              noSep
              linked
            ></grampsjs-search-result-list>
          `}`
  }

  _selectTab(path) {
    fireEvent(this, 'nav', {path})
  }

  async _fetchData(lang) {
    if (this._data.length === 0) {
      this._searchResult = []
      return
    }
    this.loading = true
    const url = objectSummariesUrl(this._data, lang || 'en')
    if (!url) {
      this._searchResult = []
      this.loading = false
      return
    }
    const data = await this.appState.apiGet(url)
    this.loading = false
    if ('data' in data) {
      this.error = false
      this._searchResult = data.data
    } else if ('error' in data) {
      this.error = true
      this._errorMessage = data.error
    }
  }

  _onLangChanged(lang) {
    this._fetchData(lang)
  }

  updated(changed) {
    super.updated(changed)
    if (changed.has('active') && this.active && this._isStale) {
      this._fetchData(this.appState.i18n.lang)
      this._isStale = false
    }
  }
}

window.customElements.define('grampsjs-view-recent', GrampsjsViewRecentObject)
