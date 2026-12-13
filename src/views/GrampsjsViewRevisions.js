import {css, html} from 'lit'

import '@material/web/list/list'
import '@material/web/list/list-item'
import '@material/web/select/outlined-select'
import '@material/web/textfield/outlined-text-field'
import {
  mdiSourceCommit,
  mdiAccountPlus,
  mdiAccountMultiplePlus,
  mdiCalendarPlus,
  mdiLabel,
  mdiBookmarkPlus,
  mdiArchivePlus,
  mdiImagePlus,
  mdiMapMarkerPlus,
  mdiTextBoxPlus,
  mdiBookOpenVariant,
  mdiAccountEdit,
  mdiAccountMultiple,
  mdiCalendarEdit,
  mdiBookmark,
  mdiArchiveEdit,
  mdiImageEdit,
  mdiMapMarker,
  mdiTextBoxEdit,
  mdiAccountMinus,
  mdiAccountMultipleMinus,
  mdiCalendarMinus,
  mdiBookmarkMinus,
  mdiArchiveMinus,
  mdiImageMinus,
  mdiMapMarkerMinus,
  mdiTextBoxMinus,
  mdiTimelineQuestionOutline,
  mdiClose,
} from '@mdi/js'

import '@material/web/iconbutton/icon-button.js'

import '../components/GrampsjsPagination.js'
import '../components/GrampsjsIcon.js'
import '../components/GrampsjsHistoryUserSelect.js'

import {GrampsjsView} from './GrampsjsView.js'
import {GrampsjsStaleDataMixin} from '../mixins/GrampsjsStaleDataMixin.js'
import {appUrl} from '../appUrl.js'
import {transactionHistoryUrl} from '../history.js'
import {apiVersionAtLeast, debounce} from '../util.js'

const objectClasses = {
  Person: 'People',
  Family: 'Families',
  Event: 'Events',
  Place: 'Places',
  Source: 'Sources',
  Citation: 'Citations',
  Repository: 'Repositories',
  Note: 'Notes',
  Tag: 'Tags',
  Media: 'Media',
}

const changeIcons = {
  Person_0: mdiAccountPlus,
  Family_0: mdiAccountMultiplePlus,
  Event_0: mdiCalendarPlus,
  Place_0: mdiMapMarkerPlus,
  Source_0: mdiBookOpenVariant,
  Citation_0: mdiBookmarkPlus,
  Repository_0: mdiArchivePlus,
  Note_0: mdiTextBoxPlus,
  Tag_0: mdiLabel,
  Media_0: mdiImagePlus,
  Person_1: mdiAccountEdit,
  Family_1: mdiAccountMultiple,
  Event_1: mdiCalendarEdit,
  Place_1: mdiMapMarker,
  Source_1: mdiBookOpenVariant,
  Citation_1: mdiBookmark,
  Repository_1: mdiArchiveEdit,
  Note_1: mdiTextBoxEdit,
  Tag_1: mdiLabel,
  Media_1: mdiImageEdit,
  Person_2: mdiAccountMinus,
  Family_2: mdiAccountMultipleMinus,
  Event_2: mdiCalendarMinus,
  Place_2: mdiMapMarkerMinus,
  Source_2: mdiBookOpenVariant,
  Citation_2: mdiBookmarkMinus,
  Repository_2: mdiArchiveMinus,
  Note_2: mdiTextBoxMinus,
  Tag_2: mdiLabel,
  Media_2: mdiImageMinus,
}

function localDayKey(date) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
}

// Splits transactions, newest first, into runs of the same local calendar day
export function groupByDay(transactions) {
  const groups = []
  for (const txn of transactions) {
    const date = new Date(txn.timestamp * 1000)
    const key = localDayKey(date)
    const last = groups[groups.length - 1]
    if (last?.key === key) {
      last.transactions.push(txn)
    } else {
      groups.push({key, date, transactions: [txn]})
    }
  }
  return groups
}

// The Unix timestamp of the local midnight that ends the day of a date
// field value (YYYY-MM-DD), or null for an empty or malformed value
export function endOfDay(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '')
  if (!match) {
    return null
  }
  const [year, month, day] = match.slice(1).map(Number)
  return new Date(year, month - 1, day + 1).getTime() / 1000
}

// Counts the changes of a transaction per object class and change type,
// keyed like `changeIcons`
export function countChanges(changes) {
  const counts = {}
  // eslint-disable-next-line camelcase
  for (const {obj_class, trans_type} of changes ?? []) {
    // eslint-disable-next-line camelcase
    const key = `${obj_class}_${trans_type}`
    counts[key] = (counts[key] || 0) + 1
  }
  return counts
}

export class GrampsjsViewRevisions extends GrampsjsStaleDataMixin(
  GrampsjsView
) {
  static get styles() {
    return [
      super.styles,
      css`
        md-list-item[type='text'] {
          --md-list-item-label-text-color: var(--grampsjs-body-font-color-48);
        }

        h3.day {
          font-family: var(--grampsjs-body-font-family);
          font-size: 14px;
          font-weight: var(--grampsjs-font-weight-medium);
          color: var(--grampsjs-body-font-color-60);
          margin: 16px 0 4px 0;
        }

        p.none {
          color: var(--grampsjs-body-font-color-60);
        }

        md-list {
          padding: 0;
        }

        .changes {
          display: flex;
          align-items: center;
          gap: 12px;
        }

        .change {
          position: relative;
          display: inline-flex;
        }

        .change grampsjs-icon {
          height: 22px;
          width: 22px;
          opacity: 0.9;
        }

        .counter {
          position: absolute;
          right: -8px;
          top: -6px;
          color: var(--grampsjs-color-icon);
          font-size: 11px;
          min-width: 14px;
          height: 14px;
          padding: 0 2px;
          box-sizing: border-box;
          line-height: 14px;
          font-weight: 600;
          background-color: var(--grampsjs-color-icon-background);
          border-radius: 100px;
          text-align: center;
        }

        :host([embedded]) {
          margin: 0;
        }

        .filters {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
          gap: 12px;
          margin-bottom: 24px;
        }

        .filters md-outlined-text-field,
        .filters md-outlined-select {
          width: 100%;
        }
      `,
    ]
  }

  static get properties() {
    return {
      _data: {type: Array},
      _page: {type: Number},
      _pages: {type: Number},
      _pageSize: {type: Number},
      _totalCount: {type: Number},
      _search: {type: String},
      _editor: {type: String},
      _person: {type: String},
      _objectClass: {type: String},
      _transType: {type: String},
      embedded: {type: Boolean, reflect: true},
      _date: {type: String},
      _user: {type: String},
    }
  }

  constructor() {
    super()
    this._data = []
    this._page = 1
    this._pages = -1
    this._pageSize = 20
    this._totalCount = 0
    this._search = ''
    this._editor = ''
    this._person = ''
    this._objectClass = ''
    this._transType = ''
    this.embedded = false
    this._debouncedApplyFilters = debounce(() => this._applyFilters(), 400)
    this._date = ''
    this._user = ''
  }

  render() {
    return html`
      <div class="filters">
        ${this._renderTextFilter('_search', 'Search history', 'search')}
        ${this._renderTextFilter('_editor', 'Editor', 'search')}
        ${this._renderTextFilter('_person', 'Affected person', 'search')}
        <md-outlined-select
          label=${this._('Object type')}
          .value=${this._objectClass}
          @change=${this._handleSelectFilter}
          data-filter="_objectClass"
        >
          <md-select-option value="" ?selected=${this._objectClass === ''}>
            ${this._('All object types')}
          </md-select-option>
          ${Object.entries(objectClasses).map(
            ([value, label]) => html`
              <md-select-option
                value=${value}
                ?selected=${this._objectClass === value}
                >${this._(label)}</md-select-option
              >
            `
          )}
        </md-outlined-select>
        <md-outlined-select
          label=${this._('Action')}
          .value=${this._transType}
          @change=${this._handleSelectFilter}
          data-filter="_transType"
        >
          <md-select-option value="" ?selected=${this._transType === ''}>
            ${this._('All actions')}
          </md-select-option>
          <md-select-option value="0" ?selected=${this._transType === '0'}
            >${this._('Add')}</md-select-option
          >
          <md-select-option value="1" ?selected=${this._transType === '1'}
            >${this._('Update')}</md-select-option
          >
          <md-select-option value="2" ?selected=${this._transType === '2'}
            >${this._('Delete')}</md-select-option
          >
        </md-outlined-select>
        <md-outlined-text-field
          type="date"
          label="${this._('Until')}"
          .value="${this._date}"
          @change="${this._handleDateChange}"
        >
          ${this._date
            ? html`<md-icon-button
                slot="trailing-icon"
                aria-label="${this._('Clear')}"
                @click="${this._handleDateClear}"
              >
                <grampsjs-icon
                  path="${mdiClose}"
                  color="var(--grampsjs-body-font-color-50)"
                ></grampsjs-icon>
              </md-icon-button>`
            : ''}
        </md-outlined-text-field>
        ${apiVersionAtLeast(this.appState?.dbInfo, 3, 27)
          ? html`<grampsjs-history-user-select
              .appState="${this.appState}"
              .value="${this._user}"
              @history-user:changed="${this._handleUserChange}"
            ></grampsjs-history-user-select>`
          : ''}
      </div>

      ${this._totalCount === 0
        ? html`<p class="none">${this._('None')}</p>`
        : ''}
      ${groupByDay(this._data).map(
        group => html`
          <h3 class="day">${this._formatDay(group.date)}</h3>
          <md-list>
            ${group.transactions.map(txn => this._renderTransaction(txn))}
          </md-list>
        `
      )}

      <grampsjs-pagination
        page="${this._page}"
        pages="${this._pages}"
        total="${this._totalCount}"
        pageSize="${this._pageSize}"
        @page:changed="${this._handlePageChanged}"
        .appState="${this.appState}"
      ></grampsjs-pagination>
    `
  }

  _renderTextFilter(property, label, type) {
    return html`
      <md-outlined-text-field
        label=${this._(label)}
        type=${type}
        value=${this[property]}
        data-filter=${property}
        @input=${this._handleTextFilter}
      ></md-outlined-text-field>
    `
  }

  _formatDate(date, options) {
    try {
      return date.toLocaleString(
        (this.appState?.i18n?.lang || 'en').replace('_', '-'),
        options
      )
    } catch {
      return date.toLocaleString('en', options)
    }
  }

  _formatDay(date) {
    return this._formatDate(date, {dateStyle: 'full'})
  }

  _formatTime(timestamp) {
    return this._formatDate(new Date(timestamp * 1000), {timeStyle: 'short'})
  }

  _renderTransaction(txn) {
    const counts = countChanges(txn.changes)

    return html`<md-list-item
      ?interactive="${!!txn.changes?.length}"
      type="${txn.changes?.length ? 'link' : 'text'}"
      href="${txn.changes?.length ? appUrl(`/revision/${txn.id}`) : ''}"
    >
      <div slot="headline">${this._(txn.description)}</div>
      <grampsjs-icon
        slot="start"
        path="${mdiSourceCommit}"
        color="var(--grampsjs-body-font-color-50)"
      ></grampsjs-icon>
      <div slot="end" class="changes">
        ${txn.changes?.length
          ? Object.keys(counts).map(key =>
              changeIcons[key]
                ? html`<span class="change">
                    <grampsjs-icon
                      path="${changeIcons[key]}"
                      color="var(--grampsjs-body-font-color-45)"
                    ></grampsjs-icon>
                    ${counts[key] > 1
                      ? html`<span class="counter">${counts[key]}</span>`
                      : ''}
                  </span>`
                : ''
            )
          : html`<span class="change">
              <grampsjs-icon
                path="${mdiTimelineQuestionOutline}"
                color="var(--grampsjs-body-font-color-45)"
              ></grampsjs-icon>
            </span>`}
      </div>
      <div slot="supporting-text">
        <span class="user"
          >${txn.connection?.user
            ? this._renderUser(txn.connection?.user)
            : this._('Unknown')}</span
        >
        &middot;
        <span class="time">${this._formatTime(txn.timestamp)}</span>
      </div>
    </md-list-item>`
  }

  // eslint-disable-next-line class-methods-use-this
  _renderUser(user) {
    return user.full_name || user.name
  }

  async _fetchData() {
    this.loading = true
    let url = transactionHistoryUrl({
      page: this._page,
      pageSize: this._pageSize,
      search: this._search,
      editor: this._editor,
      person: this._person,
      objectClass: this._objectClass,
      transType: this._transType,
    })
    const params = new URLSearchParams()
    const before = endOfDay(this._date)
    if (before !== null) {
      params.set('before', before)
    }
    if (this._user) {
      params.set('user', this._user)
    }
    if (params.toString()) {
      url = `${url}&${params}`
    }
    this._url = url
    const data = await this.appState.apiGet(url)
    // A later page or date change has started a newer request
    if (url !== this._url) {
      return
    }
    this.loading = false
    if ('data' in data) {
      this.error = false
      this._data = data.data
      // the header's value is a string
      this._totalCount = Number(data.total_count)
      this._pages = Math.ceil(this._totalCount / this._pageSize)
    } else if ('error' in data) {
      this.error = true
      this._errorMessage = data.error
    }
  }

  _handlePageChanged(event) {
    this._page = event.detail.page
  }

  _handleTextFilter(event) {
    this[event.target.dataset.filter] = event.target.value
    this._debouncedApplyFilters()
  }

  _handleSelectFilter(event) {
    this[event.target.dataset.filter] = event.target.value
    this._applyFilters()
  }

  _applyFilters() {
    this._reload()
  }

  _handleDateChange(event) {
    this._setDate(event.target.value)
  }

  _handleDateClear() {
    this._setDate('')
  }

  _handleUserChange(event) {
    if (event.detail.value === this._user) {
      return
    }
    this._user = event.detail.value
    this._reload()
  }

  _setDate(value) {
    if (value === this._date) {
      return
    }
    this._date = value
    this._reload()
  }

  // Shows the first page for the current filters
  _reload() {
    if (this._page === 1) {
      this._fetchData()
    } else {
      this._page = 1
    }
  }

  firstUpdated() {
    this._fetchData()
  }

  handleUpdateStaleData() {
    this._fetchData()
    // A change may come from a user who had no changes before
    this.renderRoot.querySelector('grampsjs-history-user-select')?.refresh()
  }

  update(changed) {
    super.update(changed)
    if (changed.has('_page') && changed._page !== this._page) {
      this._fetchData()
    }
  }
}

window.customElements.define('grampsjs-view-revisions', GrampsjsViewRevisions)
