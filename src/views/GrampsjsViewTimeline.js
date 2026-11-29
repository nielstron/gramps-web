import {html, css} from 'lit'
import {mdiFilter} from '@mdi/js'
import '@material/web/select/filled-select.js'
import '@material/web/select/select-option.js'
import '../components/GrampsjsFilterChip.js'
import '../components/GrampsjsPillToggle.js'

import {GrampsjsView} from './GrampsjsView.js'
import {GrampsjsStaleDataMixin} from '../mixins/GrampsjsStaleDataMixin.js'
import {sdnToJsDate} from '../gcalendar.js'
import {fireEvent, personAndFamilyEventHandles} from '../util.js'
import {toIntlLocale} from '../locale.js'
import '../components/GrampsjsTimeline.js'
import '../components/GrampsjsFormSelectObject.js'
import {
  PERSON_SCOPE_SELF,
  personScopeOptions,
  personScopeRules,
} from '../personScope.js'
import {parseTimelineUrlState, timelineUrlFromState} from '../viewUrlState.js'

const MIN_LABEL_WIDTH = 90

export function filterEventsByType(events, eventType) {
  if (!eventType) return events
  return events.filter(event => event.eventType === eventType)
}

function preprocessEvents(events) {
  return events.map(event => {
    const {date} = event
    if (!date?.sortval) return {...event, jsDate: null}
    const modifier = date.modifier ?? 0
    if (modifier === 4) return {...event, jsDate: null}
    const quality = date.quality ?? 0
    const typeStr =
      typeof event.type === 'string' ? event.type : event.type?.string || ''
    return {
      ...event,
      jsDate: sdnToJsDate(date.sortval),
      eventType: typeStr,
      placeHandle: event.place || null,
      modifier,
      quality,
    }
  })
}

function filterLabel(obj) {
  if (!obj) return ''
  const o = obj.object
  if (obj.object_type === 'person') {
    return (
      [o?.profile?.name_given, o?.profile?.name_surname]
        .filter(Boolean)
        .join(' ') ||
      o?.gramps_id ||
      ''
    )
  }
  return o?.profile?.name || o?.gramps_id || ''
}

export class GrampsjsViewTimeline extends GrampsjsStaleDataMixin(GrampsjsView) {
  static get styles() {
    return [
      super.styles,
      css`
        :host {
          margin-bottom: 0;
        }

        .event-type-filter {
          width: min(18em, 45vw);
        }

        @media (max-width: 600px) {
          .event-type-filter {
            width: min(13em, 42vw);
          }
        }
      `,
    ]
  }

  static get properties() {
    return {
      ...super.properties,
      _data: {type: Array},
      _activeFilter: {type: Object},
      _personFilterMode: {type: String},
      _placeFilterMode: {type: String},
      _eventTypeFilter: {type: String},
      _filterEventHandles: {type: Object},
      _filterPlaceHandles: {type: Object},
      _detailsLoading: {type: Boolean},
      _timelineDomain: {type: Array},
    }
  }

  constructor() {
    super()
    const urlState = parseTimelineUrlState(window.location.search)
    this._data = []
    this._details = {}
    this._clickedHandle = null
    this._clickedDetail = null
    this._activeFilter = null
    this._personFilterMode = urlState.personScope
    this._placeFilterMode = urlState.placeScope
    this._eventTypeFilter = urlState.eventType
    this._filterEventHandles = null
    this._filterPlaceHandles = null
    this._pendingHandle = urlState.selectedEvent
    this._pendingHandleShouldScroll = Boolean(
      urlState.selectedEvent && !(urlState.start && urlState.end)
    )
    this._detailsLoading = false
    this._timelineDomain =
      urlState.start && urlState.end ? [urlState.start, urlState.end] : null
    this._suppressUrlWrites = false
  }

  connectedCallback() {
    super.connectedCallback()
    this._boundEventSelected = e => this._handleExternalEventSelected(e)
    this._boundPersonSelected = e => this._handleExternalPersonSelected(e)
    window.addEventListener('timeline:event-selected', this._boundEventSelected)
    window.addEventListener(
      'timeline:person-selected',
      this._boundPersonSelected
    )
    this._boundPopState = () => this._restoreTimelineUrlState()
    window.addEventListener('popstate', this._boundPopState)
  }

  disconnectedCallback() {
    super.disconnectedCallback()
    window.removeEventListener(
      'timeline:event-selected',
      this._boundEventSelected
    )
    window.removeEventListener(
      'timeline:person-selected',
      this._boundPersonSelected
    )
    window.removeEventListener('popstate', this._boundPopState)
    clearTimeout(this._urlTimer)
  }

  _handleExternalPersonSelected({detail: {object}}) {
    this._activeFilter = {object_type: 'person', object}
    this._personFilterMode = PERSON_SCOPE_SELF
    this._placeFilterMode = 'exact'
    this._eventTypeFilter = ''
    this._filterEventHandles = null
    this._filterPlaceHandles = null
    this._resetClickedState()
    this._fetchPersonEvents()
    this._writeTimelineUrl()
  }

  _handleExternalEventSelected({detail: {handle}}) {
    if (this._activeFilter) {
      this._clearFilter()
    }
    this._eventTypeFilter = ''
    this._pendingHandle = handle
    this._pendingHandleShouldScroll = true
    this._applyPendingHandle()
    this._writeTimelineUrl()
  }

  async _applyPendingHandle() {
    if (!this._pendingHandle || !this._data.length) return
    const event = this._data.find(e => e.handle === this._pendingHandle)
    if (!event?.jsDate) {
      this._pendingHandle = null
      this._pendingHandleShouldScroll = false
      return
    }
    if (this._pendingHandleShouldScroll) {
      // Wait for Lit to propagate new events to grampsjs-timeline so that
      // updateEvents() runs before scrollToDate — otherwise updateEvents resets
      // the zoom to zoomIdentity and cancels our scroll transition.
      await this.updateComplete
      if (!this._timelineEl()?.scrollToDate(event.jsDate)) return
    }
    this._clickedHandle = this._pendingHandle
    this._pendingHandle = null
    this._pendingHandleShouldScroll = false
  }

  async _fetchData() {
    const result = await this.appState.apiGet(
      '/api/events/?keys=gramps_id,handle,date,type,place'
    )
    if ('data' in result) {
      this._data = preprocessEvents(result.data)
      this._applyPendingHandle()
    }
  }

  // Loads the events of the filtered person (or their ancestors or
  // descendants) together with the events of their families.
  async _fetchPersonEvents() {
    if (this._activeFilter?.object_type !== 'person') return
    const person = this._activeFilter.object
    const mode = this._personFilterMode
    this._relSeq = (this._relSeq ?? 0) + 1
    const seq = this._relSeq
    const query = 'keys=handle,event_ref_list,extended&extend=family_list'
    let url
    if (mode === PERSON_SCOPE_SELF) {
      if (!person?.handle) return
      url = `/api/people/${person.handle}?${query}`
    } else {
      if (!person?.gramps_id) return
      // depth 100 is intentionally large; actual results are bounded by tree size
      const rules = personScopeRules(person.gramps_id, mode)
      url = `/api/people/?rules=${encodeURIComponent(
        JSON.stringify(rules)
      )}&${query}`
    }
    const result = await this.appState.apiGet(url)
    if (seq !== this._relSeq) return
    if ('data' in result) {
      const people = mode === PERSON_SCOPE_SELF ? [result.data] : result.data
      this._filterEventHandles = new Set(
        people.flatMap(personAndFamilyEventHandles)
      )
    } else if ('error' in result) {
      // Person mode keeps showing the person's own events.
      this._filterEventHandles = mode === PERSON_SCOPE_SELF ? null : new Set()
      fireEvent(this, 'grampsjs:error', {message: result.error})
    }
  }

  async _fetchEnclosedPlaces() {
    const grampsId = this._activeFilter?.object?.gramps_id
    if (!grampsId || this._placeFilterMode !== 'enclosed') return
    this._placeSeq = (this._placeSeq ?? 0) + 1
    const seq = this._placeSeq
    const rules = {rules: [{name: 'IsEnclosedBy', values: [grampsId, '1']}]}
    const result = await this.appState.apiGet(
      `/api/places/?rules=${encodeURIComponent(
        JSON.stringify(rules)
      )}&keys=handle`
    )
    if (seq !== this._placeSeq) return
    if ('data' in result) {
      this._filterPlaceHandles = new Set(result.data.map(p => p.handle))
    } else if ('error' in result) {
      this._filterPlaceHandles = new Set()
      fireEvent(this, 'grampsjs:error', {message: result.error})
    }
  }

  async firstUpdated() {
    super.firstUpdated()
    // Debounce so a fetch only starts once the user pauses zooming.
    let debounceTimer = null
    this.addEventListener('timeline:zoom-end', e => {
      clearTimeout(debounceTimer)
      debounceTimer = setTimeout(() => {
        this._handleZoomEnd(e)
        this._applyPendingHandle()
      }, 150)
    })
    this.addEventListener('timeline:dot-click', e =>
      this._handleDotClick(e.detail.handle)
    )
    await this._restoreTimelineUrlState()
    await this._fetchData()
  }

  _resetClickedState() {
    this._clickedHandle = null
    this._clickedDetail = null
    this._pendingHandle = null
    this._pendingHandleShouldScroll = false
    this._details = {}
    this._timelineEl()?.updateDetails({})
  }

  _handleFilterChanged(e) {
    const [obj] = e.detail?.objects ?? []
    this._activeFilter = obj ?? null
    this._personFilterMode = PERSON_SCOPE_SELF
    this._placeFilterMode = 'exact'
    this._filterEventHandles = null
    this._filterPlaceHandles = null
    this._resetClickedState()
    this._fetchPersonEvents()
    this._writeTimelineUrl()
  }

  _clearFilter() {
    this.renderRoot.querySelector('grampsjs-form-select-object')?.reset()
    this._activeFilter = null
    this._personFilterMode = PERSON_SCOPE_SELF
    this._placeFilterMode = 'exact'
    this._filterEventHandles = null
    this._filterPlaceHandles = null
    this._resetClickedState()
    this._writeTimelineUrl()
  }

  _handleFilterModeChange(e) {
    this._personFilterMode = e.detail.value
    this._filterEventHandles = null
    this._resetClickedState()
    this._fetchPersonEvents()
    this._writeTimelineUrl()
  }

  _handlePlaceFilterModeChange(e) {
    this._placeFilterMode = e.detail.value
    this._filterPlaceHandles = null
    this._resetClickedState()
    if (this._placeFilterMode !== 'exact') {
      this._fetchEnclosedPlaces()
    }
    this._writeTimelineUrl()
  }

  _handleEventTypeFilterChange(e) {
    this._eventTypeFilter = e.target.value === '__all__' ? '' : e.target.value
    this._resetClickedState()
    this._writeTimelineUrl()
  }

  get _eventTypes() {
    const locale = toIntlLocale(this.appState.i18n.lang)
    return [
      ...new Set(this._data.map(event => event.eventType).filter(Boolean)),
    ].sort((a, b) => this._(a).localeCompare(this._(b), locale))
  }

  get _filteredData() {
    let data = this._data
    if (!this._activeFilter) {
      return filterEventsByType(data, this._eventTypeFilter)
    }
    if (this._activeFilter.object_type === 'person') {
      if (this._filterEventHandles) {
        data = data.filter(e => this._filterEventHandles.has(e.handle))
        return filterEventsByType(data, this._eventTypeFilter)
      }
      if (this._personFilterMode !== PERSON_SCOPE_SELF) return []
      // The person's own events show until their family events have loaded.
      const obj = this._activeFilter.object
      const handles = new Set(obj?.event_ref_list?.map(r => r.ref) ?? [])
      data = data.filter(e => handles.has(e.handle))
      return filterEventsByType(data, this._eventTypeFilter)
    }
    if (this._activeFilter.object_type === 'place') {
      if (this._placeFilterMode !== 'exact') {
        if (!this._filterPlaceHandles) return []
        data = data.filter(e => this._filterPlaceHandles.has(e.placeHandle))
        return filterEventsByType(data, this._eventTypeFilter)
      }
      const handle = this._activeFilter.object?.handle
      data = data.filter(e => e.placeHandle === handle)
      return filterEventsByType(data, this._eventTypeFilter)
    }
    return filterEventsByType(data, this._eventTypeFilter)
  }

  _colocatedHandles(handle) {
    const clicked = this._filteredData.find(e => e.handle === handle)
    if (!clicked?.jsDate) return [handle]
    const t = clicked.jsDate.getTime()
    return this._filteredData
      .filter(e => e.jsDate?.getTime() === t)
      .map(e => e.handle)
  }

  async _handleDotClick(handle) {
    if (!handle || handle === this._clickedHandle) {
      this._clickedHandle = null
      this._clickedDetail = null
      this._timelineEl()?.updateDetails(this._details)
      this._writeTimelineUrl()
      return
    }
    this._clickedHandle = handle
    this._writeTimelineUrl()
    const handles = this._colocatedHandles(handle)
    const toFetch = handles.filter(h => !(h in this._details))
    if (!toFetch.length) {
      this._clickedDetail = this._details[handle]
      return
    }
    const locale = this.appState.i18n.lang || 'en'
    const result = await this.appState.apiGet(
      `/api/events/?handles=${toFetch.join(',')}&profile=self&locale=${locale}`
    )
    if (
      'data' in result &&
      result.data.length > 0 &&
      this._clickedHandle === handle
    ) {
      const fetched = Object.fromEntries(result.data.map(e => [e.handle, e]))
      this._details = {...this._details, ...fetched}
      this._clickedDetail = this._details[handle] ?? result.data[0]
      this._timelineEl()?.updateDetails(this._details)
    }
  }

  _timelineEl() {
    return this.renderRoot.querySelector('grampsjs-timeline')
  }

  async _handleZoomEnd({detail: {handles, innerWidth, domain}}) {
    const domainChanged =
      domain &&
      (!this._timelineDomain ||
        domain.some(
          (date, index) =>
            Math.abs(date.getTime() - this._timelineDomain[index].getTime()) > 1
        ))
    if (domainChanged) {
      this._timelineDomain = domain
      this._scheduleTimelineUrlUpdate()
    }
    const threshold = Math.max(5, Math.floor(innerWidth / MIN_LABEL_WIDTH))
    if (handles.length === 0 || handles.length > threshold) {
      this._pendingHandlesKey = null
      this._details = {}
      this._detailsLoading = false
      this._timelineEl()?.updateDetails(
        this._clickedDetail ? {[this._clickedHandle]: this._clickedDetail} : {}
      )
      return
    }
    if (handles.every(h => h in this._details)) {
      this._pendingHandlesKey = null
      this._detailsLoading = false
      this._timelineEl()?.updateDetails(
        Object.fromEntries(handles.map(h => [h, this._details[h]]))
      )
      return
    }
    // Record which handles we're fetching; discard the result if the view
    // has moved on by the time the response arrives.
    const key = handles.join(',')
    this._pendingHandlesKey = key
    this._detailsLoading = true
    const locale = this.appState.i18n.lang || 'en'
    const result = await this.appState.apiGet(
      `/api/events/?handles=${key}&profile=self&locale=${locale}`
    )
    if (key === this._pendingHandlesKey) {
      this._detailsLoading = false
      if ('data' in result) {
        this._details = Object.fromEntries(result.data.map(e => [e.handle, e]))
        this._timelineEl()?.updateDetails(this._details)
      } else {
        this._details = {}
        this._timelineEl()?.updateDetails({})
      }
    }
  }

  _timelineUrlState() {
    const type = this._activeFilter?.object_type
    const grampsId = this._activeFilter?.object?.gramps_id
    return {
      start: this._timelineDomain?.[0],
      end: this._timelineDomain?.[1],
      eventType: this._eventTypeFilter,
      person: type === 'person' ? grampsId : null,
      place: type === 'place' ? grampsId : null,
      personScope: this._personFilterMode,
      placeScope: this._placeFilterMode,
      selectedEvent: this._clickedHandle || this._pendingHandle,
    }
  }

  _writeTimelineUrl({replace = false} = {}) {
    if (
      this._suppressUrlWrites ||
      !window.location.pathname.endsWith('/timeline')
    ) {
      return
    }
    const url = timelineUrlFromState(
      window.location.href,
      this._timelineUrlState()
    )
    if (url.href === window.location.href) return
    window.history[replace ? 'replaceState' : 'pushState'](
      window.history.state,
      '',
      url
    )
  }

  _scheduleTimelineUrlUpdate() {
    clearTimeout(this._urlTimer)
    this._urlTimer = setTimeout(() => this._writeTimelineUrl(), 200)
  }

  async _restoreTimelineUrlState() {
    if (!window.location.pathname.endsWith('/timeline')) return
    clearTimeout(this._urlTimer)
    const state = parseTimelineUrlState(window.location.search)
    this._suppressUrlWrites = true
    this._eventTypeFilter = state.eventType
    this._personFilterMode = state.personScope
    this._placeFilterMode = state.placeScope
    this._timelineDomain =
      state.start && state.end ? [state.start, state.end] : null
    this._activeFilter = null
    this._filterEventHandles = null
    this._filterPlaceHandles = null
    this._resetClickedState()

    const locale = this.appState.i18n.lang || 'en'
    const objectType = state.person ? 'person' : state.place ? 'place' : null
    const grampsId = state.person || state.place
    if (objectType) {
      const collection = objectType === 'person' ? 'people' : 'places'
      const result = await this.appState.apiGet(
        `/api/${collection}/?gramps_id=${encodeURIComponent(
          grampsId
        )}&profile=self&locale=${locale}`
      )
      const object = result.data?.[0]
      if (object) this._activeFilter = {object_type: objectType, object}
    }
    if (this._activeFilter?.object_type === 'person') {
      await this._fetchPersonEvents()
    } else if (this._activeFilter?.object_type === 'place') {
      await this._fetchEnclosedPlaces()
    }
    this._pendingHandle = state.selectedEvent
    this._pendingHandleShouldScroll = Boolean(
      state.selectedEvent && !(state.start && state.end)
    )
    if (this._pendingHandle && !this._timelineDomain) this._applyPendingHandle()
    this._suppressUrlWrites = false
  }

  handleUpdateStaleData() {
    this._fetchData()
  }

  renderContent() {
    const isPersonFilter = this._activeFilter?.object_type === 'person'
    const isPlaceFilter = this._activeFilter?.object_type === 'place'
    const personPillOptions = personScopeOptions(value => this._(value))
    const placePillOptions = [
      {value: 'exact', label: this._('Exact place')},
      {value: 'enclosed', label: this._('Enclosed places')},
    ]
    return html`
      <grampsjs-timeline
        .events="${this._filteredData}"
        .domain="${this._timelineDomain}"
        .detailsLoading="${this._detailsLoading}"
        .appState="${this.appState}"
      >
        <md-filled-select
          slot="filter"
          class="event-type-filter"
          label="${this._('Event Type')}"
          .value="${this._eventTypeFilter || '__all__'}"
          .displayText="${this._eventTypeFilter
            ? this._(this._eventTypeFilter)
            : this._('All event types')}"
          @change="${this._handleEventTypeFilterChange}"
        >
          <md-select-option
            value="__all__"
            ?selected="${!this._eventTypeFilter}"
          >
            <div slot="headline">${this._('All event types')}</div>
          </md-select-option>
          ${this._eventTypes.map(
            type => html`
              <md-select-option
                value="${type}"
                ?selected="${type === this._eventTypeFilter}"
              >
                <div slot="headline">${this._(type)}</div>
              </md-select-option>
            `
          )}
        </md-filled-select>
        <grampsjs-form-select-object
          slot="filter"
          label="${this._('filter')}"
          objectType="person,place"
          .iconPath="${mdiFilter}"
          .appState="${this.appState}"
          @select-object:changed="${this._handleFilterChanged}"
        ></grampsjs-form-select-object>
        ${this._activeFilter
          ? html`<grampsjs-filter-chip
              slot="filter"
              label="${filterLabel(this._activeFilter)}"
              .appState="${this.appState}"
              @filter-chip:clear="${this._clearFilter}"
            ></grampsjs-filter-chip>`
          : ''}
        ${isPersonFilter
          ? html`<grampsjs-pill-toggle
              slot="filter-options"
              .options="${personPillOptions}"
              .selected="${this._personFilterMode}"
              .appState="${this.appState}"
              @pill-toggle:change="${this._handleFilterModeChange}"
            ></grampsjs-pill-toggle>`
          : ''}
        ${isPlaceFilter
          ? html`<grampsjs-pill-toggle
              slot="filter-options"
              .options="${placePillOptions}"
              .selected="${this._placeFilterMode}"
              .appState="${this.appState}"
              @pill-toggle:change="${this._handlePlaceFilterModeChange}"
            ></grampsjs-pill-toggle>`
          : ''}
      </grampsjs-timeline>
    `
  }
}

window.customElements.define('grampsjs-view-timeline', GrampsjsViewTimeline)
