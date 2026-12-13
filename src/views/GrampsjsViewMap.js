import {html, css} from 'lit'
import {keyed} from 'lit/directives/keyed.js'
import {repeat} from 'lit/directives/repeat.js'
import '@material/web/list/list.js'
import '@material/web/list/list-item.js'

import {GrampsjsView} from './GrampsjsView.js'
import '../components/GrampsjsMap.js'
import {
  buildPersonEventGroups,
  buildPersonRoutesGeoJSON,
  PERSON_ROUTE_COLOR_GRADIENT,
  PERSON_ROUTE_HANDLE,
  personRouteLegendTicks,
} from '../components/GrampsjsMapPersonLinesLayer.js'
import '../components/GrampsjsMapPlacesLayer.js'
import {
  BUILDING_COLOR,
  WIKIDATA_LAYER_HANDLE,
} from '../components/GrampsjsMapWikidataLayer.js'
import '../components/GrampsjsWikidataBuildingBox.js'
import {
  DEFAULT_SEARCH_FILTER,
  TYPE_EXTERNAL,
  TYPE_PERSON,
} from '../components/GrampsjsMapSearchbox.js'
import '../components/GrampsjsMapTimeSlider.js'
import '../components/GrampsjsPlaceBox.js'
import '../components/GrampsjsPersonBox.js'
import '../components/GrampsjsPillToggle.js'
import '../components/GrampsjsMapTileLayer.js'
import '../components/GrampsjsMapVectorLayer.js'
import {
  fireEvent,
  getGregorianYears,
  isDateBetweenYears,
  personAndFamilyEventHandles,
  personProfileDisplayName,
  prefixSearchQuery,
} from '../util.js'
import {GrampsjsStaleDataMixin} from '../mixins/GrampsjsStaleDataMixin.js'
import {
  queryNominatim,
  getMapLayerSettings,
  getMapViewport,
  saveMapLayerSettings,
  saveMapViewport,
} from '../api.js'
import {
  WIKIDATA_MIN_ZOOM,
  countBuildingsInView,
  findPlaceAt,
} from '../wikidata.ts'
import {WikidataBuildingsController} from '../wikidataBuildingsController.ts'
import {countEventTypes, filterPlaces, yearRange} from '../mapFilters.js'
import {PlaceVectorsController} from '../placeVectorsController.ts'
import {PERSON_SCOPE_SELF, personScopeOptions} from '../personScope.js'
import {formatDateString} from '../date.js'
import {mapUrlFromState, parseMapUrlState} from '../viewUrlState.js'
import {defaultMapTimeRange} from '../mapTimeRange.js'

const EMPTY_ARRAY = []

const DEFAULT_CENTER = [20, 0]
const DEFAULT_ZOOM = 2

// The events by the handle of their place.
function groupEventsByPlace(events) {
  const eventsByPlace = new Map()
  for (const event of events ?? []) {
    const placeEvents = eventsByPlace.get(event.place) ?? []
    placeEvents.push(event)
    eventsByPlace.set(event.place, placeEvents)
  }
  return eventsByPlace
}

// The time filter of a map link: the year, the span and whether the filter
// is on, which a negative span switches off. Without year or span, the filter
// covers the last 200 years.
function urlTimeRange(state) {
  const defaultRange = defaultMapTimeRange()
  return {
    year: state.year ?? defaultRange.value,
    yearSpan: Math.abs(state.yearSpan ?? 0) || defaultRange.span,
    timeFilter: state.yearSpan == null || state.yearSpan > 0,
  }
}

export class GrampsjsViewMap extends GrampsjsStaleDataMixin(GrampsjsView) {
  static get styles() {
    return [
      super.styles,
      css`
        :host {
          display: block;
          margin: 0;
          border-top: 1px solid var(--grampsjs-divider-strong-color);
        }

        .wikidata-hint {
          position: absolute;
          bottom: 44px;
          left: 50%;
          transform: translateX(-50%);
          z-index: 1;
          padding: 4px 12px;
          border-radius: 9999px;
          font-size: 13px;
          background: var(--md-sys-color-surface-container-high);
          color: var(--md-sys-color-on-surface);
          box-shadow: 0 1px 4px rgba(0, 0, 0, 0.2);
          white-space: nowrap;
          pointer-events: none;
        }

        /* Above the route legend, which takes the hint's place. */
        .person-route-legend + .wikidata-hint {
          bottom: 104px;
        }

        .person-scope {
          display: block;
          margin: 12px 16px 0;
        }

        .map-event-list-title {
          margin: 12px 16px 4px;
          font-size: 0.9rem;
          font-weight: 600;
        }

        .map-event-list {
          max-height: min(46vh, 440px);
          overflow: auto;
        }

        .person-route-legend {
          position: absolute;
          z-index: 2;
          bottom: 44px;
          left: 50%;
          transform: translateX(-50%);
          width: min(420px, calc(100% - 120px));
          box-sizing: border-box;
          padding: 6px 10px 5px;
          border-radius: 10px;
          background: var(--md-sys-color-surface-container-high);
          background: color-mix(
            in srgb,
            var(--md-sys-color-surface-container-high) 92%,
            transparent
          );
          color: var(--md-sys-color-on-surface);
          box-shadow: 0 1px 4px rgba(0, 0, 0, 0.24);
          pointer-events: none;
        }

        .person-route-legend-title {
          margin-bottom: 3px;
          font-size: 11px;
          font-weight: 600;
          line-height: 13px;
        }

        .person-route-legend-bar {
          height: 8px;
          border: 1px solid rgba(0, 0, 0, 0.24);
          border-radius: 4px;
        }

        .person-route-legend-ticks {
          position: relative;
          height: 14px;
          margin-top: 1px;
          font-size: 10px;
          line-height: 14px;
        }

        .person-route-legend-tick {
          position: absolute;
          transform: translateX(-50%);
          white-space: nowrap;
        }

        .person-route-legend-tick:first-child {
          transform: none;
        }

        .person-route-legend-tick:last-child {
          transform: translateX(-100%);
        }

        @media (max-width: 600px) {
          .person-route-legend {
            width: calc(100% - 32px);
          }
        }
      `,
    ]
  }

  static get properties() {
    return {
      _dataPlaces: {type: Array},
      _dataEvents: {type: Array},
      _dataFamilies: {type: Array},
      _dataPeople: {type: Array},
      _filteredPlaces: {type: Array},
      _dataLayers: {type: Array},
      _selected: {type: String},
      _valueSearch: {type: String},
      _searchFilter: {type: String},
      _selection: {type: Object},
      _hoveredPlace: {type: String},
      _bounds: {type: Object},
      _year: {type: Number},
      _yearSpan: {type: Number},
      _timeFilter: {type: Boolean},
      _eventTypes: {type: Array},
      _availableEventTypes: {type: Array},
      _mapStyle: {type: String},
      _minYear: {type: Number},
      _hiddenOverlaysHandles: {type: Array},
      _overlayOpacity: {type: Object},
      _zoom: {type: Number},
      _personPlaceHandles: {type: Array},
      _showPersonRoute: {type: Boolean},
      _personFilterMode: {type: String},
      _personEventGroups: {type: Array},
      _searchPersonEventGroups: {type: Array},
      _searchPersonPlaceHandles: {type: Array},
      _mapEventDetails: {type: Array},
      _mapEventsLoading: {type: Boolean},
    }
  }

  constructor() {
    super()
    const urlState = parseMapUrlState(window.location.search)
    const urlParams = new URLSearchParams(window.location.search)
    this._dataPlaces = []
    this._dataEvents = []
    this._dataFamilies = []
    this._dataPeople = []
    this._filteredPlaces = []
    // The handles of the events matching the place filters, by place
    this._eventHandlesByPlace = new Map()
    this._dataLayers = []
    const layerSettings = getMapLayerSettings()
    // The Wikidata building layer is off until the user switches it on. The
    // map style and hidden overlays of a link take precedence over the saved
    // ones.
    this._hiddenOverlaysHandles = urlParams.has('hide')
      ? urlState.hiddenOverlays
      : layerSettings?.hiddenOverlays ?? [WIKIDATA_LAYER_HANDLE]
    this._mapStyle = urlParams.has('map')
      ? urlState.style
      : layerSettings?.style ?? 'base'
    this._overlayOpacity = layerSettings?.overlayOpacity ?? {}
    this._selected = ''
    this._valueSearch = ''
    this._searchFilter = DEFAULT_SEARCH_FILTER
    // What the details panel shows: null or one of
    // {type: 'place', handle, name}
    // {type: 'person', person, data, familyEvents, events, placeHandles},
    //   where all but person are filled in once the person and their family
    //   events have loaded; events holds both own and family events
    // {type: 'wikidata', qid, label, lat, long}, where lat and long are null
    //   for a building that is not loaded
    this._selection = null
    // The selected place object, which links the place by its Gramps ID.
    this._selectedPlace = null
    // A place the person panel points at while a person is selected.
    this._hoveredPlace = ''
    // The movement routes of the selected person or, in a person scope, of
    // their ancestors or descendants: one list of events per person.
    this._showPersonRoute = urlState.routeVisible
    this._personFilterMode = urlState.personScope
    this._personEventGroups = []
    this._personPlaceHandles = []
    // The routes of the people found by the search, shown until one is
    // selected.
    this._searchPersonEventGroups = []
    this._searchPersonPlaceHandles = []
    this._searchRequestId = 0
    this._scopePeople = null
    this._scopeFamilies = null
    this._scopeEvents = null
    // Intentionally non-reactive: only read on filter-change events, never
    // needs to trigger a re-render on its own.
    this._activeSearchQuery = ''
    this._bounds = {}
    // The year of the slider: the historical map's date and the centre of the
    // time filter, which limits places and routes to _year ± _yearSpan. By
    // default, it covers the last 200 years.
    const {year, yearSpan, timeFilter} = urlTimeRange(urlState)
    this._year = year
    this._yearSpan = yearSpan
    this._timeFilter = timeFilter
    // Selected event types; places need an event of one of them.
    this._eventTypes = []
    // Event types occurring in the tree, most frequent first.
    this._availableEventTypes = []
    this._minYear = 1500
    this._pendingPlace = null
    this._pendingPerson = null
    // The events listed in the details panel, e.g. those of a clicked marker.
    this._mapEventHandles = urlState.eventHandles
    this._mapEventDetails = []
    this._mapEventTitle = ''
    this._mapEventsLoading = false
    this._urlViewport =
      urlState.latitude != null &&
      urlState.longitude != null &&
      urlState.zoom != null
        ? {
            lat: urlState.latitude,
            lng: urlState.longitude,
            zoom: urlState.zoom,
          }
        : null
    // MapLibre emits an initial moveend before the async URL selection has
    // been restored. Keep that event from erasing person/place parameters.
    this._suppressUrlWrites = true
    this._zoom =
      this._urlViewport?.zoom ?? getMapViewport()?.zoom ?? DEFAULT_ZOOM
    this._wikidata = new WikidataBuildingsController(this)
    // KML, GPX and GeoJSON files of the selected place.
    this._placeVectors = new PlaceVectorsController(this, {
      apiGet: endpoint => this.appState.apiGet(endpoint),
      isHidden: handle => this._hiddenOverlaysHandles.includes(handle),
      fitBounds: bounds => this._mapEl?.fitBounds(bounds),
    })
  }

  get _searchbox() {
    return this.renderRoot?.querySelector('grampsjs-map-searchbox')
  }

  connectedCallback() {
    super.connectedCallback()
    this._boundPlaceSelected = e => this._handleExternalPlaceSelected(e)
    this._boundPersonSelected = e => this._handleExternalPersonSelected(e)
    this._boundPlaceActive = e => this._handlePlaceActive(e)
    this._boundPopState = () => this._restoreMapUrlState()
    window.addEventListener('map:place-selected', this._boundPlaceSelected)
    window.addEventListener('map:person-selected', this._boundPersonSelected)
    window.addEventListener('map:place-active', this._boundPlaceActive)
    window.addEventListener('popstate', this._boundPopState)
  }

  disconnectedCallback() {
    super.disconnectedCallback()
    window.removeEventListener('map:place-selected', this._boundPlaceSelected)
    window.removeEventListener('map:person-selected', this._boundPersonSelected)
    window.removeEventListener('map:place-active', this._boundPlaceActive)
    window.removeEventListener('popstate', this._boundPopState)
    clearTimeout(this._urlTimer)
  }

  _handleExternalPlaceSelected({detail}) {
    this._pendingPlace = detail
    this._applyPendingPlace()
  }

  _applyPendingPlace() {
    if (!this._pendingPlace) return
    if (!this._mapEl?._map) {
      requestAnimationFrame(() => this._applyPendingPlace())
      return
    }
    const place = this._pendingPlace
    this._pendingPlace = null
    // Defer one frame so the browser has computed layout after display:none →
    // display:block, then resize before flyTo so MapLibre knows its dimensions.
    requestAnimationFrame(() => {
      this._mapEl._map.resize()
      this._handlePlaceSelected(place)
    })
  }

  _handlePlaceActive(e) {
    this._hoveredPlace = e.detail.handle ?? ''
  }

  _handleExternalPersonSelected({detail: {person}}) {
    this._pendingPerson = person
    this._applyPendingPerson()
  }

  _applyPendingPerson() {
    if (!this._pendingPerson) return
    if (!this._mapEl?._map) {
      requestAnimationFrame(() => this._applyPendingPerson())
      return
    }
    const person = this._pendingPerson
    this._pendingPerson = null
    requestAnimationFrame(() => {
      this._mapEl._map.resize()
      this._handlePersonSelected(person, {focusBirth: true})
    })
  }

  // eslint-disable-next-line class-methods-use-this
  _hasCoords(obj) {
    const lat = parseFloat(obj?.profile?.lat)
    const long = parseFloat(obj?.profile?.long)
    return (
      obj?.profile?.lat != null &&
      !Number.isNaN(lat) &&
      obj?.profile?.long != null &&
      !Number.isNaN(long) &&
      !(lat === 0 && long === 0)
    )
  }

  _select(selection) {
    this._selection = selection
    this._selectedPlace = null
    this._hoveredPlace = ''
    this._placeVectors.cancel()
  }

  get _personSelection() {
    return this._selection?.type === 'person' ? this._selection : null
  }

  get _selectedPerson() {
    return this._personSelection?.person ?? null
  }

  // The selected person's data, once loaded.
  get _selectedPersonData() {
    return this._personSelection?.data ?? null
  }

  // The time filter also applies while a person is selected: their places
  // and movements are limited to the selected years.
  get _timeFilterActive() {
    return this._timeFilter
  }

  // The slider has an effect while it filters or dates the historical map.
  get _timeSliderEnabled() {
    return this._timeFilterActive || this._mapStyle === 'ohm'
  }

  get _yearStart() {
    return this._year - this._yearSpan
  }

  get _yearEnd() {
    return this._year + this._yearSpan
  }

  // The years of the time filter as [start, end], or null while it is off.
  get _activeMapYearRange() {
    if (!this._timeFilterActive || !(this._year > 0)) return null
    return [this._yearStart, this._yearEnd]
  }

  get _highlightedHandles() {
    if (this._selection?.type === 'place') return [this._selection.handle]
    if (this._hoveredPlace) return [this._hoveredPlace]
    return EMPTY_ARRAY
  }

  get _placesForMap() {
    const highlightedHandles = new Set(this._highlightedHandles)
    const toMapPlace = obj => ({
      handle: obj.handle,
      name: obj.profile.name,
      lat: obj.profile.lat,
      long: obj.profile.long,
      events: this._eventsForPlace(obj),
    })

    // The places of the selected person, or of the people found by the
    // search; with the time filter, those with an event in the selected
    // years.
    let routePlaceHandles = null
    if (this._personSelection) {
      routePlaceHandles = this._personPlaceHandles
    } else if (this._searchPersonEventGroups.length) {
      routePlaceHandles = this._searchPersonPlaceHandles
    }
    if (routePlaceHandles) {
      const handles = new Set(routePlaceHandles)
      const years = this._activeMapYearRange
      return this._dataPlaces
        .filter(place => handles.has(place.handle) && this._hasCoords(place))
        .map(toMapPlace)
        .filter(place => !years || place.events.length > 0)
    }

    const filteredHandles = new Set(
      this._filteredPlaces.map(place => place.handle)
    )
    const highlightedFilteredPlaces = this._dataPlaces.filter(
      place =>
        highlightedHandles.has(place.handle) &&
        !filteredHandles.has(place.handle)
    )
    return [...this._filteredPlaces, ...highlightedFilteredPlaces]
      .filter(p => this._hasCoords(p))
      .map(toMapPlace)
  }

  // The events at a place that its marker shows, in the selected years.
  _eventsForPlace(place) {
    const personEvents = this._personSelection
      ? this._personEventGroups.flat()
      : this._searchPersonEventGroups.flat()
    const events = personEvents.length
      ? personEvents.filter(event => event.place === place.handle)
      : (place.backlinks?.event || [])
          .map(handle =>
            this._dataEvents.find(event => event.handle === handle)
          )
          .filter(Boolean)

    const years = this._activeMapYearRange
    const filtered = years
      ? events.filter(event =>
          isDateBetweenYears(event.date, years[0], years[1])
        )
      : events
    const seen = new Set()
    return filtered.filter(event => {
      if (!event.handle || seen.has(event.handle)) return false
      seen.add(event.handle)
      return true
    })
  }

  get _mapDateRange() {
    const sortvals = this._placesForMap
      .flatMap(place => place.events)
      .map(event => event.date?.sortval)
      .filter(sortval => Number.isFinite(sortval) && sortval > 0)
    return sortvals.length
      ? [Math.min(...sortvals), Math.max(...sortvals)]
      : null
  }

  get _mapYearRange() {
    const years = this._placesForMap
      .flatMap(place => place.events)
      .flatMap(event => getGregorianYears(event.date))
      .filter(Number.isFinite)
    return years.length ? [Math.min(...years), Math.max(...years)] : null
  }

  renderContent() {
    const center = this._getMapCenter()
    const saved = getMapViewport()
    const zoom = this._urlViewport?.zoom ?? saved?.zoom ?? DEFAULT_ZOOM
    const showRoutes =
      Boolean(this._selectedPersonData) ||
      this._searchPersonEventGroups.length > 0
    // While a person is selected, places are not filtered by event type.
    const personSelected = Boolean(this._personSelection)
    return html`
      <grampsjs-map
        .appState="${this.appState}"
        layerSwitcher
        locateControl
        width="100%"
        height="calc(var(--grampsjs-content-height) - 37px)"
        latitude="${center[0]}"
        longitude="${center[1]}"
        year="${this._year}"
        mapid="map-mapview"
        mapStyle="${this._mapStyle}"
        .overlays="${this._getOverlaysForLayerSwitcher()}"
        @map:layerchange="${this._handleLayerChange}"
        @map:load="${this._handleMapLoad}"
        @map:moveend="${this._handleMoveEnd}"
        @map:overlay-toggle="${this._handleOverlayToggle}"
        @map:overlay-opacity="${this._handleOverlayOpacity}"
        @map:marker-clicked="${this._handleMapMarkerClicked}"
        @map:route-clicked="${this._handleMapRouteClicked}"
        @map:wikidata-clicked="${this._handleWikidataClicked}"
        id="map"
        zoom="${zoom}"
        >${this._renderLayers()} ${this._renderVectorLayers()}
        ${this._renderWikidataLayer()}
        <grampsjs-map-person-lines-layer
          .eventGroups="${this._selectedPersonData
            ? this._personEventGroups
            : this._searchPersonEventGroups}"
          .places="${showRoutes ? this._dataPlaces : EMPTY_ARRAY}"
          .visible="${this._showPersonRoute}"
          .dateRange="${this._mapDateRange}"
          .yearRange="${this._activeMapYearRange}"
        ></grampsjs-map-person-lines-layer>
        <grampsjs-map-places-layer
          .places="${this._placesForMap}"
          .highlightedHandles="${this._highlightedHandles}"
          .dateRange="${this._mapDateRange}"
        ></grampsjs-map-places-layer
      ></grampsjs-map>
      ${this._renderPersonRouteLegend()}
      ${this._wikidataVisible && this._zoom < WIKIDATA_MIN_ZOOM
        ? html`<div class="wikidata-hint">
            ${this._('Zoom in to see Wikidata buildings')}
          </div>`
        : ''}
      <grampsjs-map-searchbox
        @mapsearch:input="${this._handleSearchInput}"
        @mapsearch:clear="${this._handleSearchClear}"
        @mapsearch:selected="${this._handleSearchSelected}"
        @mapsearch:filter-change="${this._handleSearchFilterChange}"
        @map:filter-change="${this._handleFilterChange}"
        .appState="${this.appState}"
        year="${this._year}"
        yearSpan="${this._yearSpan}"
        ?timeFilter="${this._timeFilter}"
        .eventTypes="${personSelected
          ? EMPTY_ARRAY
          : this._availableEventTypes}"
        .selectedEventTypes="${personSelected ? EMPTY_ARRAY : this._eventTypes}"
        value="${this._valueSearch}"
        >${this._renderPlaceDetails()}</grampsjs-map-searchbox
      >
      <grampsjs-map-time-slider
        min="${this._minYear}"
        value="${this._year}"
        span="${this._yearSpan}"
        ?timeFilter="${this._timeFilterActive}"
        ?disabled="${!this._timeSliderEnabled}"
        @timeslider:change="${this._handleTimeSliderChange}"
        .appState="${this.appState}"
      ></grampsjs-map-time-slider>
    `
  }

  _personRouteGeoJSON() {
    if (
      !this._selectedPersonData &&
      this._searchPersonEventGroups.length === 0
    ) {
      return {type: 'FeatureCollection', features: []}
    }
    let eventGroups = this._searchPersonEventGroups
    if (this._selectedPersonData) {
      eventGroups = this._personEventGroups.length
        ? this._personEventGroups
        : buildPersonEventGroups(
            [this._selectedPersonData],
            this._dataFamilies,
            this._dataEvents,
            this._dataPeople
          )
    }
    return buildPersonRoutesGeoJSON(
      eventGroups,
      this._dataPlaces,
      this._mapDateRange
    )
  }

  _renderPersonRouteLegend() {
    const years = this._mapYearRange
    if (!years) return ''
    const ticks = personRouteLegendTicks(years[0], years[1])
    return html`
      <div
        class="person-route-legend"
        role="img"
        aria-label="${this._('Year')}"
      >
        <div class="person-route-legend-title">${this._('Year')}</div>
        <div
          class="person-route-legend-bar"
          style="background:${PERSON_ROUTE_COLOR_GRADIENT}"
        ></div>
        <div class="person-route-legend-ticks">
          ${ticks.map(
            tick => html`
              <span
                class="person-route-legend-tick"
                style="left:${tick.position * 100}%"
                >${tick.year}</span
              >
            `
          )}
        </div>
      </div>
    `
  }

  _renderPlaceDetails() {
    if (this._mapEventHandles.length || this._mapEventsLoading) {
      return this._renderMapEventList()
    }
    const selection = this._selection
    if (selection?.type === 'person') {
      return this._renderPersonBox(selection)
    }
    if (selection?.type === 'wikidata') {
      return html`
        <grampsjs-wikidata-building-box
          qid="${selection.qid}"
          label="${selection.label}"
          placeHandle="${this._placeAtBuilding(selection)}"
          .appState="${this.appState}"
          @wikidata:place-selected="${this._handleWikidataPlaceSelected}"
        ></grampsjs-wikidata-building-box>
      `
    }
    if (selection?.type !== 'place') {
      return ''
    }
    // Mount a new panel so the selected event handles never filter the
    // previous place's data while the new details are loading.
    return keyed(
      selection.handle,
      html`
        <grampsjs-place-box
          handle="${selection.handle}"
          name="${selection.name}"
          .eventHandles="${this._eventHandlesByPlace.get(selection.handle) ??
          null}"
          .appState="${this.appState}"
        ></grampsjs-place-box>
      `
    )
  }

  _renderMapEventList() {
    return html`
      <div class="map-event-list-title">
        ${this._mapEventTitle || this._('Related events')}
      </div>
      <md-list class="map-event-list">
        ${this._mapEventsLoading
          ? html`<md-list-item type="text" noninteractive
              >${this._('Loading')}</md-list-item
            >`
          : this._mapEventDetails.map(event => {
              const profile = event.profile || {}
              const type =
                typeof profile.type === 'string'
                  ? profile.type
                  : profile.type?.string || ''
              return html`
                <md-list-item
                  type="button"
                  @click="${() =>
                    fireEvent(this, 'nav', {
                      path: `event/${event.gramps_id}`,
                    })}"
                >
                  <span slot="headline"
                    >${profile.summary || this._(type) || event.gramps_id}</span
                  >
                  <span slot="supporting-text"
                    >${formatDateString(profile.date)}${profile.place_name
                      ? ` · ${profile.place_name}`
                      : ''}</span
                  >
                </md-list-item>
              `
            })}
      </md-list>
    `
  }

  async _showMapEvents(handles, title = '') {
    this._mapEventHandles = [...new Set(handles || [])].filter(Boolean)
    this._mapEventTitle = title
    this._mapEventDetails = []
    this._mapEventsLoading = this._mapEventHandles.length > 0
    this._searchbox?.showDetails()
    this._writeMapUrl()
    if (!this._mapEventHandles.length) return
    const key = this._mapEventHandles.join(',')
    const locale = this.appState.i18n.lang || 'en'
    const result = await this.appState.apiGet(
      `/api/events/?handles=${encodeURIComponent(
        key
      )}&profile=self&locale=${locale}`
    )
    if (key !== this._mapEventHandles.join(',')) return
    this._mapEventsLoading = false
    if ('data' in result) {
      const order = new Map(
        this._mapEventHandles.map((handle, index) => [handle, index])
      )
      this._mapEventDetails = [...result.data].sort(
        (a, b) =>
          (a.profile?.date?.sortval || 0) - (b.profile?.date?.sortval || 0) ||
          (order.get(a.handle) ?? 0) - (order.get(b.handle) ?? 0)
      )
    }
  }

  _clearMapEvents() {
    this._mapEventHandles = []
    this._mapEventDetails = []
    this._mapEventTitle = ''
    this._mapEventsLoading = false
  }

  _renderPersonBox({person, data, familyEvents}) {
    return html`
      <grampsjs-pill-toggle
        class="person-scope"
        .options="${personScopeOptions(value => this._(value))}"
        .selected="${this._personFilterMode}"
        .appState="${this.appState}"
        @pill-toggle:change="${this._handlePersonScopeChange}"
      ></grampsjs-pill-toggle>
      <grampsjs-person-box
        handle="${data ? person.handle : ''}"
        name="${personProfileDisplayName(person.profile)}"
        .personData="${data}"
        .familyEvents="${familyEvents ?? EMPTY_ARRAY}"
        .appState="${this.appState}"
      ></grampsjs-person-box>
    `
  }

  _handleLayerChange(e) {
    this._mapStyle = e.detail.style
    this._saveLayerSettings()
    this._writeMapUrl()
  }

  _saveLayerSettings() {
    saveMapLayerSettings({
      style: this._mapStyle,
      hiddenOverlays: this._hiddenOverlaysHandles,
      overlayOpacity: this._overlayOpacity,
    })
  }

  // A change from the filters panel or a filter chip: any of timeFilter,
  // yearSpan and eventTypes.
  _handleFilterChange(event) {
    const {timeFilter, yearSpan, eventTypes} = event.detail
    if (timeFilter !== undefined) this._timeFilter = timeFilter
    if (yearSpan !== undefined) this._yearSpan = yearSpan
    if (eventTypes !== undefined) this._eventTypes = eventTypes
    this._applyPlaceFilter()
    this._scheduleMapUrlUpdate()
  }

  updated(changed) {
    super.updated(changed)
    if (changed.has('active') && this.active) {
      if (this._mapEl?._map) {
        this._mapEl._map.resize()
      }
      this._applyPendingPlace()
      this._applyPendingPerson()
      this._searchbox?.focus()
    }
    const prevLang = changed.get('appState')?.i18n?.lang
    if (
      changed.has('appState') &&
      prevLang !== undefined &&
      prevLang !== this.appState?.i18n?.lang
    ) {
      this._updateWikidataBuildings({immediate: true})
    }
  }

  _handleOverlayToggle(event) {
    const {overlay, visible} = event.detail
    if (overlay.handle === PERSON_ROUTE_HANDLE) {
      this._showPersonRoute = visible
      this._writeMapUrl()
      return
    }
    if (visible) {
      this._hiddenOverlaysHandles = [
        ...this._hiddenOverlaysHandles.filter(
          handle => handle !== overlay.handle
        ),
      ]
    } else if (visible === false) {
      this._hiddenOverlaysHandles = [
        ...this._hiddenOverlaysHandles.filter(
          handle => handle !== overlay.handle
        ),
        overlay.handle,
      ]
    }
    this._saveLayerSettings()
    this._writeMapUrl()
    if (visible) this._placeVectors.show(overlay.handle)
    if (overlay.handle === WIKIDATA_LAYER_HANDLE) {
      if (visible) {
        this._updateWikidataBuildings({immediate: true})
      } else {
        this._wikidata.cancel()
        if (this._selection?.type === 'wikidata') this._clearSearchBox()
      }
    }
  }

  // GrampsjsMap applies the opacity to the tile layer while the slider is
  // dragged; the view stores and saves the value the drag ends on.
  _handleOverlayOpacity(event) {
    const {overlay, opacity, final} = event.detail
    if (!final) return
    this._overlayOpacity = {...this._overlayOpacity, [overlay.handle]: opacity}
    this._saveLayerSettings()
  }

  _handleTimeSliderChange(event) {
    this._year = event.detail.value
    this._applyPlaceFilter()
    this._scheduleMapUrlUpdate()
  }

  _handleSearchInput(event) {
    this._activeSearchQuery = event.detail.value
    this._fetchDataSearch(event.detail.value)
  }

  _handleSearchClear() {
    this._nominatimAbort?.abort()
    this.loading = false
    this._valueSearch = ''
    this._activeSearchQuery = ''
    this._searchFilter = DEFAULT_SEARCH_FILTER
    this._clearMapEvents()
    this._resetPersonScope()
    this._clearSearchPersonRoutes()
    this._select(null)
    this._writeMapUrl()
  }

  _clearSearchBox() {
    this._searchbox?.clear()
  }

  _handleSearchSelected(event) {
    const {object, object_type: objectType} = event.detail
    if (objectType === TYPE_PERSON) {
      this._handlePersonSelected(object, {focusBirth: true})
    } else if (objectType === TYPE_EXTERNAL) {
      this._handleExternalSelected(object)
    } else {
      this._handlePlaceSelected(object)
    }
  }

  _handleExternalSelected(object) {
    const lat = parseFloat(object.lat)
    const lon = parseFloat(object.long)
    if (!isNaN(lat) && !isNaN(lon)) {
      this.flyTo(lat, lon)
    }
    this._activeSearchQuery = ''
    this._valueSearch = object.name || object.display_name || ''
    this._clearMapEvents()
    this._resetPersonScope()
    this._clearSearchPersonRoutes()
    this._select(null)
    this._writeMapUrl()
  }

  // With focusBirth, the year moves to the person's birth, or to their
  // earliest dated event, once they have loaded.
  _handlePersonSelected(person, options = {}) {
    this._activeSearchQuery = ''
    this._valueSearch = personProfileDisplayName(person.profile)
    this._clearMapEvents()
    this._clearSearchPersonRoutes()
    this._resetPersonScope()
    const selection = {type: 'person', person, data: null, placeHandles: []}
    this._select(selection)
    this._searchbox?.showDetails()
    const highlighting = this._highlightPersonPlaces(selection, options)
    this._writeMapUrl()
    return highlighting
  }

  _resetPersonScope() {
    this._personScopeSeq = (this._personScopeSeq ?? 0) + 1
    this._personPlaceHandles = []
    this._personEventGroups = []
    this._personFilterMode = PERSON_SCOPE_SELF
    this._scopePeople = null
    this._scopeFamilies = null
    this._scopeEvents = null
  }

  async _highlightPersonPlaces(selection, {focusBirth = false} = {}) {
    const lang = this.appState.i18n.lang || 'en'
    const data = await this.appState.apiGet(
      `/api/people/${selection.person.handle}?extend=all&profile=all&locale=${lang}`
    )
    // Ignore the response if another selection was made in the meantime.
    if (this._selection !== selection) return
    if (!('data' in data)) {
      this._select(null)
      if (data.error) {
        fireEvent(this, 'grampsjs:error', {message: data.error})
      }
      return
    }
    const extPerson = data.data
    const familyEvents = await this._fetchFamilyEvents(extPerson)
    if (this._selection !== selection) return
    const events = [
      ...(extPerson.extended?.events || []).filter(Boolean),
      ...familyEvents,
    ]
    const placeHandles = events.map(event => event.place).filter(Boolean)
    this._select({
      ...selection,
      data: extPerson,
      familyEvents,
      events,
      placeHandles,
    })
    if (focusBirth) this._focusPersonYear(extPerson)
    // Shows the person's routes and fits the map to their places.
    this._refreshPersonEventGroups()
  }

  // Moves the year to the person's birth, or to their earliest dated event.
  _focusPersonYear(extPerson) {
    const birthHandle =
      extPerson.event_ref_list?.[extPerson.birth_ref_index]?.ref
    const events = extPerson.extended?.events || []
    const birth = events.find(event => event.handle === birthHandle)
    const birthYear = getGregorianYears(birth?.date)?.[0]
    const eventYears = events
      .map(event => getGregorianYears(event.date)?.[0])
      .filter(year => Number.isFinite(year) && year > 0)
    const year =
      Number.isFinite(birthYear) && birthYear > 0
        ? birthYear
        : Math.min(...eventYears)
    if (Number.isFinite(year) && year > 0) {
      this._year = year
      this._minYear = Math.min(this._minYear, year)
      this._applyPlaceFilter()
      this._writeMapUrl()
    }
  }

  // The events of the families the person is a parent in that are not also
  // the person's own events, each with its profile. Empty if they fail to load.
  async _fetchFamilyEvents(extPerson) {
    const ownHandles = new Set(
      (extPerson.event_ref_list || []).map(ref => ref.ref)
    )
    const handles = personAndFamilyEventHandles(extPerson).filter(
      handle => !ownHandles.has(handle)
    )
    if (handles.length === 0) return []
    const lang = this.appState.i18n.lang || 'en'
    const result = await this.appState.apiGet(
      `/api/events/?handles=${handles.join(',')}&profile=self&locale=${lang}`
    )
    return 'data' in result ? result.data : []
  }

  // The route events of the selected person, including their family events
  // and the births of their children, or of the people in the person scope.
  _refreshPersonEventGroups() {
    const scoped = this._personFilterMode !== PERSON_SCOPE_SELF
    let people = EMPTY_ARRAY
    if (scoped) {
      people = this._scopePeople ?? EMPTY_ARRAY
    } else if (this._selectedPersonData) {
      people = [this._selectedPersonData]
    }
    this._setPersonEventGroups(
      buildPersonEventGroups(
        people,
        scoped ? this._scopeFamilies ?? EMPTY_ARRAY : this._dataFamilies,
        scoped ? this._scopeEvents ?? EMPTY_ARRAY : this._dataEvents,
        scoped ? this._scopePeople ?? EMPTY_ARRAY : this._dataPeople
      )
    )
  }

  _setPersonEventGroups(eventGroups) {
    this._personEventGroups = eventGroups
    this._personPlaceHandles = [
      ...new Set(
        eventGroups.flatMap(events => events.map(event => event.place))
      ),
    ].filter(Boolean)
    if (!this._skipPersonFit) this._fitPersonPlaces(this._personPlaceHandles)
  }

  async _handlePersonScopeChange(event) {
    const mode = event.detail.value
    this._personFilterMode = mode
    this._scopePeople = null
    this._scopeFamilies = null
    this._scopeEvents = null
    this._writeMapUrl()
    if (mode === PERSON_SCOPE_SELF) {
      this._refreshPersonEventGroups()
      return
    }

    const grampsId = this._selectedPerson?.gramps_id
    if (!grampsId) return
    this._personScopeSeq = (this._personScopeSeq ?? 0) + 1
    const seq = this._personScopeSeq
    const selectedHandle = this._selectedPerson.handle
    const result = await this.appState.apiGet(
      `/api/views/map-scope/${encodeURIComponent(
        grampsId
      )}?direction=${mode}&degree=100`
    )
    if (
      seq !== this._personScopeSeq ||
      selectedHandle !== this._selectedPerson?.handle ||
      mode !== this._personFilterMode
    ) {
      return
    }
    if ('data' in result) {
      this._scopePeople = result.data.people
      this._scopeFamilies = result.data.families
      this._scopeEvents = result.data.events
      this._applyScopePeople()
    } else if ('error' in result) {
      this._setPersonEventGroups([])
      fireEvent(this, 'grampsjs:error', {message: result.error})
    }
  }

  _applyScopePeople() {
    if (!this._scopePeople) return
    this._refreshPersonEventGroups()
  }

  _fitPersonPlaces(handles) {
    const handleSet = new Set(handles)
    const places = this._dataPlaces.filter(
      p => handleSet.has(p.handle) && this._hasCoords(p)
    )
    if (places.length === 0) return
    if (places.length === 1) {
      this.flyTo(
        parseFloat(places[0].profile.lat),
        parseFloat(places[0].profile.long)
      )
      return
    }
    const lats = places.map(p => parseFloat(p.profile.lat))
    const lngs = places.map(p => parseFloat(p.profile.long))
    this._mapEl?.fitBounds([
      [Math.min(...lngs), Math.min(...lats)],
      [Math.max(...lngs), Math.max(...lats)],
    ])
  }

  _handleSearchFilterChange(event) {
    this._searchFilter = event.detail.filter
    if (this._searchFilter !== TYPE_EXTERNAL) {
      this._nominatimAbort?.abort()
      this.loading = false
    }
    if (this._activeSearchQuery) {
      this._fetchDataSearch(this._activeSearchQuery)
    }
  }

  // Selects the place and lists the events its marker shows.
  _handleMapMarkerClicked(e) {
    const place = this._dataPlaces.find(p => p.handle === e.detail.handle)
    if (place) {
      this._handlePlaceSelected(place, {flyTo: false, writeUrl: false})
      this._showMapEvents(e.detail.eventHandles, e.detail.name)
    }
  }

  _handleMapRouteClicked(e) {
    const title = [this._('Related events'), e.detail.time]
      .filter(Boolean)
      .join(' · ')
    this._showMapEvents(e.detail.eventHandles, title)
  }

  // The coordinates come from the loaded buildings, since those of the
  // clicked map feature are rounded.
  _handleWikidataClicked(e) {
    const {qid, label} = e.detail
    const building = this._wikidata.buildings.find(b => b.qid === qid)
    this._activeSearchQuery = ''
    this._clearMapEvents()
    this._resetPersonScope()
    this._clearSearchPersonRoutes()
    this._select({
      type: 'wikidata',
      qid,
      label,
      lat: building?.lat ?? null,
      long: building?.long ?? null,
    })
    this._valueSearch = label
    this._searchbox?.showDetails()
    this._writeMapUrl()
  }

  // The tree's place at a selected building, or ''.
  _placeAtBuilding({lat, long}) {
    if (lat === null || long === null) return ''
    return findPlaceAt(this._dataPlaces, lat, long)
  }

  // A place created for or linked to the selected building. A new place is
  // missing from the loaded places until they have been fetched again.
  _handleWikidataPlaceSelected(e) {
    const {handle, name} = e.detail
    const place = this._dataPlaces.find(p => p.handle === handle) ?? {
      handle,
      profile: {name},
    }
    this._handlePlaceSelected(place, {flyTo: false})
  }

  _handlePlaceSelected(object, {flyTo = true, writeUrl = true} = {}) {
    this._activeSearchQuery = ''
    this._valueSearch = object.profile.name
    this._clearMapEvents()
    this._resetPersonScope()
    this._clearSearchPersonRoutes()
    const selection = {
      type: 'place',
      handle: object.handle,
      name: object.profile.name ?? '',
    }
    this._select(selection)
    this._selectedPlace = object
    this._searchbox?.showDetails()
    if (
      flyTo &&
      object.profile.lat != null &&
      object.profile.long != null &&
      !(object.profile.lat === 0 && object.profile.long === 0)
    ) {
      this.flyTo(object.profile.lat, object.profile.long)
    }
    // A place without coordinates is shown by its map files alone.
    this._loadPlaceVectors(selection, {fit: flyTo && !this._hasCoords(object)})
    if (writeUrl) this._writeMapUrl()
  }

  // Draws the KML, GPX and GeoJSON files of the selected place. A place that no
  // longer exists closes the selection.
  async _loadPlaceVectors(selection, {fit = false} = {}) {
    const result = await this._placeVectors.load(selection.handle, {fit})
    if (result === 'missing') this._clearSearchBox()
  }

  async _reloadPlaceVectors() {
    const result = await this._placeVectors.reload()
    if (result === 'missing') this._clearSearchBox()
  }

  get _mapEl() {
    return this.renderRoot.querySelector('grampsjs-map')
  }

  flyTo(latitude, longitude) {
    this._mapEl.flyTo(latitude, longitude)
  }

  panTo(latitude, longitude) {
    this._mapEl.panTo(latitude, longitude)
  }

  setZoom(zoom) {
    this._mapEl._map.setZoom(zoom)
  }

  getZoom() {
    return this._mapEl._map.getZoom()
  }

  _renderLayers() {
    return html` ${this._dataLayers.map(obj => this._renderMapLayer(obj))} `
  }

  _renderMapLayer(obj) {
    const boundsAttr = obj.attribute_list?.find(
      attr => attr.type === 'map:bounds'
    )?.value
    let bounds = null
    if (boundsAttr) {
      try {
        bounds = JSON.parse(boundsAttr)
      } catch {
        bounds = null
      }
    }
    return html`
      <grampsjs-map-tile-layer
        handle="${obj.handle}"
        checksum="${obj.checksum}"
        .bounds="${bounds}"
        .opacity="${this._overlayOpacity[obj.handle] ?? 1}"
        ?hidden="${this._hiddenOverlaysHandles.includes(obj.handle)}"
      ></grampsjs-map-tile-layer>
    `
  }

  _renderVectorLayers() {
    return repeat(
      this._placeVectors.layers.filter(
        l => l.data && !this._hiddenOverlaysHandles.includes(l.handle)
      ),
      layer => layer.handle,
      layer => html`
        <grampsjs-map-vector-layer
          handle="${layer.handle}"
          .data="${layer.data}"
        ></grampsjs-map-vector-layer>
      `
    )
  }

  // eslint-disable-next-line class-methods-use-this
  get _wikidataEnabled() {
    return window.grampsjsConfig?.mapWikidata !== false
  }

  get _wikidataVisible() {
    return (
      this._wikidataEnabled &&
      !this._hiddenOverlaysHandles.includes(WIKIDATA_LAYER_HANDLE)
    )
  }

  _renderWikidataLayer() {
    if (!this._wikidataEnabled) return ''
    return html`
      <grampsjs-map-wikidata-layer
        .buildings="${this._wikidataVisible
          ? this._wikidata.buildings
          : EMPTY_ARRAY}"
        selectedQid="${this._selection?.type === 'wikidata'
          ? this._selection.qid
          : ''}"
        year="${this._year}"
        yearSpan="${this._yearSpan}"
        ?timeFilter="${this._timeFilterActive}"
        ?hidden="${!this._wikidataVisible}"
      ></grampsjs-map-wikidata-layer>
    `
  }

  _getOverlaysForLayerSwitcher() {
    const visibleLayers = this._dataLayers.filter(obj =>
      this._isLayerVisible(
        JSON.parse(
          obj.attribute_list?.filter(attr => attr.type === 'map:bounds')?.[0]
            ?.value
        )
      )
    )
    const toOverlay = obj => ({
      handle: obj.handle,
      desc: obj.desc,
      visible: !this._hiddenOverlaysHandles.includes(obj.handle),
      group: 'own',
      thumbnail: {handle: obj.handle, checksum: obj.checksum, mime: obj.mime},
    })
    // The selected place's files are listed wherever the map is.
    const overlays = [
      // only tile overlays will have the slider
      ...visibleLayers.map(obj => ({
        ...toOverlay(obj),
        opacity: this._overlayOpacity[obj.handle] ?? 1,
      })),
      ...this._placeVectors.layers.map(l => ({
        ...toOverlay(l.media),
        desc: l.media.desc || l.media.gramps_id,
        status: l.loading ? this._('Loading...') : '',
      })),
    ]
    if (this._personRouteGeoJSON().features.length) {
      overlays.push({
        handle: PERSON_ROUTE_HANDLE,
        desc: this._('Life-event route (blue older → red newer)'),
        visible: this._showPersonRoute,
      })
    }
    if (!this._wikidataEnabled) return overlays
    return [
      ...overlays,
      {
        handle: WIKIDATA_LAYER_HANDLE,
        desc: this._('Wikidata buildings'),
        visible: this._wikidataVisible,
        group: 'external',
        color: `var(--grampsjs-map-building-color, ${BUILDING_COLOR})`,
        status: this._wikidataStatus,
      },
    ]
  }

  get _wikidataStatus() {
    if (this._zoom < WIKIDATA_MIN_ZOOM) {
      return this._('Zoom in to see Wikidata buildings')
    }
    if (this._wikidata.loading) return this._('Loading...')
    const viewport = this._viewport
    if (!viewport) return ''
    const years = this._timeFilterActive
      ? {year: this._year, span: this._yearSpan}
      : null
    // A status only explains an empty map; visible buildings need none.
    const count = countBuildingsInView(
      this._wikidata.buildings,
      viewport,
      years
    )
    return count === 0 ? this._('No buildings here') : ''
  }

  // The current map bounds as {west, south, east, north}, once known.
  get _viewport() {
    const bounds = this._bounds
    if (typeof bounds?.getWest !== 'function') return null
    return {
      west: bounds.getWest(),
      south: bounds.getSouth(),
      east: bounds.getEast(),
      north: bounds.getNorth(),
    }
  }

  _isLayerVisible(bounds) {
    if (Object.keys(this._bounds).length === 0) {
      return false
    }
    const mapBounds = this._bounds
    if (
      bounds[1][0] > mapBounds._sw.lat && // layer south > map south
      bounds[0][0] < mapBounds._ne.lat && // layer north < map north
      bounds[1][1] > mapBounds._sw.lng && // layer east > map west
      bounds[0][1] < mapBounds._ne.lng // layer west < map east
    ) {
      return true
    }
    return false
  }

  // The initial viewport is not saved: saving it would stop _fetchPlaces
  // from centring a first visit on the tree's places.
  _handleMapLoad(e) {
    this._bounds = e.detail.bounds
    this._zoom = e.detail.zoom
    // The saved layer settings can have the building layer switched on.
    this._updateWikidataBuildings({immediate: true})
  }

  _handleMoveEnd(e) {
    this._bounds = e.detail.bounds
    const {center, zoom} = e.detail
    if (center && zoom != null) {
      this._zoom = zoom
      if (!this._suppressUrlWrites) {
        saveMapViewport(center.lat, center.lng, zoom)
        this._urlViewport = {lat: center.lat, lng: center.lng, zoom}
        this._scheduleMapUrlUpdate()
      }
    }
    this._updateWikidataBuildings()
  }

  _updateWikidataBuildings({immediate = false} = {}) {
    const viewport = this._viewport
    if (!this._wikidataVisible || !viewport) return
    const lang = this.appState.i18n.lang || 'en'
    if (immediate) {
      this._wikidata.fetch(viewport, this._zoom, lang)
    } else {
      this._wikidata.scheduleFetch(viewport, this._zoom, lang)
    }
  }

  // The Gramps ID of the selected place, if known: the places loaded for the
  // map can lack it.
  get _selectedPlaceGrampsId() {
    return (
      this._selectedPlace?.gramps_id ??
      this._selectedPlace?.profile?.gramps_id ??
      null
    )
  }

  _mapUrlState() {
    const center = this._mapEl?._map?.getCenter()
    const zoom = this._mapEl?._map?.getZoom()
    return {
      latitude: center?.lat ?? this._urlViewport?.lat,
      longitude: center?.lng ?? this._urlViewport?.lng,
      zoom: zoom ?? this._urlViewport?.zoom,
      year: this._year,
      // A negative span stands for the time filter switched off.
      yearSpan: this._timeFilter ? this._yearSpan : -this._yearSpan,
      style: this._mapStyle,
      person: this._selectedPerson?.gramps_id,
      place: this._selectedPlaceGrampsId,
      personScope: this._personFilterMode,
      routeVisible: this._showPersonRoute,
      hiddenOverlays: this._hiddenOverlaysHandles,
      eventHandles: this._mapEventHandles,
    }
  }

  _writeMapUrl({replace = false} = {}) {
    if (this._suppressUrlWrites || !window.location.pathname.endsWith('/map')) {
      return
    }
    const url = mapUrlFromState(window.location.href, this._mapUrlState())
    if (url.href !== window.location.href) {
      window.history[replace ? 'replaceState' : 'pushState'](
        window.history.state,
        '',
        url
      )
    }
    if (this._selectedPlace && !this._selectedPlaceGrampsId) {
      this._resolveSelectedPlaceGrampsId()
    }
  }

  // Fetches the Gramps ID of a selected place loaded without one, and adds
  // the place to the URL.
  async _resolveSelectedPlaceGrampsId() {
    const place = this._selectedPlace
    if (this._resolvingPlace === place) return
    this._resolvingPlace = place
    const result = await this.appState.apiGet(
      `/api/places/${place.handle}?keys=gramps_id`
    )
    this._resolvingPlace = null
    const grampsId = result?.data?.gramps_id
    if (this._selectedPlace !== place || !grampsId) return
    this._selectedPlace = {...place, gramps_id: grampsId}
    this._writeMapUrl({replace: true})
  }

  _scheduleMapUrlUpdate() {
    clearTimeout(this._urlTimer)
    this._urlTimer = setTimeout(() => this._writeMapUrl(), 200)
  }

  // Applies the URL to the view. On the first load, a map style or hidden
  // overlays missing from the URL keep the saved ones.
  async _restoreMapUrlState({initial = false} = {}) {
    if (!window.location.pathname.endsWith('/map')) return
    clearTimeout(this._urlTimer)
    const state = parseMapUrlState(window.location.search)
    const params = new URLSearchParams(window.location.search)
    this._suppressUrlWrites = true
    try {
      const {year, yearSpan, timeFilter} = urlTimeRange(state)
      this._year = year
      this._yearSpan = yearSpan
      this._timeFilter = timeFilter
      if (!initial || params.has('map')) this._mapStyle = state.style
      if (!initial || params.has('hide')) {
        this._hiddenOverlaysHandles = state.hiddenOverlays
      }
      this._showPersonRoute = state.routeVisible
      this._personFilterMode = state.personScope
      this._applyPlaceFilter()
      this._updateWikidataBuildings({immediate: true})
      if (
        state.latitude != null &&
        state.longitude != null &&
        state.zoom != null
      ) {
        this._urlViewport = {
          lat: state.latitude,
          lng: state.longitude,
          zoom: state.zoom,
        }
        this._mapEl?.jumpTo(state.latitude, state.longitude, state.zoom)
      } else {
        this._urlViewport = null
      }
      await this._restoreMapSelection(state)
      if (state.eventHandles.length) {
        await this._showMapEvents(state.eventHandles, this._('Related events'))
      } else {
        this._clearMapEvents()
      }
    } finally {
      this._suppressUrlWrites = false
      this._writeMapUrl({replace: true})
    }
  }

  async _restoreMapSelection(state) {
    const locale = this.appState.i18n.lang || 'en'
    this._skipPersonFit = Boolean(this._urlViewport)
    if (state.person) {
      const result = await this.appState.apiGet(
        `/api/people/?gramps_id=${encodeURIComponent(
          state.person
        )}&profile=self&locale=${locale}`
      )
      const person = result.data?.[0]
      if (person) {
        await this._handlePersonSelected(person, {
          focusBirth: state.year == null,
        })
        if (state.personScope !== PERSON_SCOPE_SELF) {
          await this._handlePersonScopeChange({
            detail: {value: state.personScope},
          })
        }
      }
    } else if (state.place) {
      const result = await this.appState.apiGet(
        `/api/places/?gramps_id=${encodeURIComponent(
          state.place
        )}&profile=self&locale=${locale}`
      )
      const place = result.data?.[0]
      if (place) this._handlePlaceSelected(place, {flyTo: false})
    } else {
      this._resetPersonScope()
      this._select(null)
      this._personFilterMode = state.personScope
    }
    this._skipPersonFit = false
  }

  _applyPlaceFilter() {
    const {places, eventHandlesByPlace} = filterPlaces(
      this._dataPlaces,
      this._eventsByPlace ?? groupEventsByPlace(this._dataEvents),
      {
        years: yearRange(this._year, this._yearSpan, this._timeFilter),
        eventTypes: this._eventTypes,
      }
    )
    this._filteredPlaces = places
    this._eventHandlesByPlace = eventHandlesByPlace
  }

  async firstUpdated() {
    const requests = [
      this._fetchPlaces(),
      this._fetchEvents(),
      this._fetchFamilies(),
      this._fetchPeople(),
    ]
    this._fetchDataLayers()
    await Promise.all(requests)
    await this._restoreMapUrlState({initial: true})
  }

  _fetchDataAll() {
    this._fetchPlaces()
    this._fetchDataLayers()
    this._fetchEvents()
    this._fetchFamilies()
    this._fetchPeople()
    if (this._selection?.type === 'place') {
      this._reloadPlaceVectors()
    }
  }

  async _fetchDataSearch(value) {
    const requestId = ++this._searchRequestId
    if (this._searchFilter === TYPE_EXTERNAL) {
      await this._fetchNominatim(value)
      this._clearSearchPersonRoutes()
      return
    }
    const typeFilter = this._searchFilter || DEFAULT_SEARCH_FILTER
    const query = encodeURIComponent(prefixSearchQuery(value))
    const locale = this.appState.i18n.lang || 'en'
    const data = await this.appState.apiGet(
      `/api/search/?query=${query}&locale=${locale}&profile=self&page=1&pagesize=20&type=${typeFilter}`
    )
    this.loading = false
    if (requestId !== this._searchRequestId) return
    if (this._activeSearchQuery !== value) return
    if ('data' in data) {
      this.error = false
      this._searchbox?.setResults(data.data)
      await this._updateSearchPersonRoutes(data.data, requestId)
    } else if ('error' in data) {
      this._clearSearchPersonRoutes()
      this.error = true
      this._errorMessage = data.error
      this._searchbox?.setResults([])
    }
  }

  // Previews the routes of the people found by the search.
  async _updateSearchPersonRoutes(results, requestId) {
    if (requestId !== this._searchRequestId) return
    if (this._selectedPerson || !this._activeSearchQuery) {
      this._clearSearchPersonRoutes()
      return
    }

    const personResults = results.filter(
      item => item.object_type === TYPE_PERSON
    )
    const personHandles = [
      ...new Set(
        personResults
          .map(item => item.object?.handle)
          .filter(handle => typeof handle === 'string' && handle.length > 0)
      ),
    ]
    if (personHandles.length === 0) {
      this._clearSearchPersonRoutes()
      return
    }

    const language = this.appState.i18n.lang || 'en'
    const personDetails = await this.appState.apiGet(
      `/api/people/?handles=${encodeURIComponent(
        personHandles.join(',')
      )}&extend=all&profile=all&locale=${language}`
    )

    if (requestId !== this._searchRequestId) return

    const searchPeople =
      'data' in personDetails &&
      Array.isArray(personDetails.data) &&
      personDetails.data.length
        ? personDetails.data
        : personResults.map(item => item.object).filter(Boolean)
    const byHandle = new Map(
      searchPeople
        .map(person => [person?.handle, person])
        .filter(([handle]) => handle)
    )
    const people = personHandles
      .map(handle => byHandle.get(handle))
      .filter(Boolean)

    if (people.length === 0) {
      this._clearSearchPersonRoutes()
      return
    }

    this._setSearchPersonEventGroups(
      buildPersonEventGroups(
        people,
        this._dataFamilies,
        this._dataEvents,
        people
      ),
      requestId
    )
  }

  _setSearchPersonEventGroups(eventGroups, requestId) {
    if (requestId !== this._searchRequestId) return
    this._searchPersonEventGroups = eventGroups
    this._searchPersonPlaceHandles = [
      ...new Set(
        eventGroups.flatMap(events => events.map(event => event.place))
      ),
    ].filter(Boolean)
    if (!this._skipPersonFit)
      this._fitPersonPlaces(this._searchPersonPlaceHandles)
  }

  _clearSearchPersonRoutes() {
    this._searchPersonEventGroups = []
    this._searchPersonPlaceHandles = []
  }

  async _fetchNominatim(value) {
    this._nominatimAbort?.abort()
    this._nominatimAbort = new AbortController()
    // queryNominatim converts the language to a BCP 47 tag.
    const lang = this.appState.i18n.lang || 'en'
    try {
      const res = await queryNominatim(value, {
        lang,
        signal: this._nominatimAbort.signal,
      })
      if (res.error) {
        this.error = true
        this._errorMessage =
          res.status === 429
            ? this._('Too many requests. Please try again later.')
            : this._('External search failed')
        this._searchbox?.setResults([])
      } else {
        this.error = false
        this._searchbox?.setResults(
          res.data.map(r => ({
            object_type: TYPE_EXTERNAL,
            object: {
              name: r.name,
              display_name: r.display_name,
              lat: r.lat,
              long: r.lon,
            },
          }))
        )
      }
    } catch (e) {
      return
    }
    this.loading = false
  }

  // Places with the shape {handle, profile: {name, lat, long}}
  async _getPlaces() {
    const data = await this.appState.apiGet('/api/places/coordinates/')
    if (!('data' in data)) return data
    return {
      data: data.data.map(({handle, name, lat, long}) => ({
        handle,
        profile: {name, lat, long},
      })),
    }
  }

  async _fetchPlaces() {
    const request = {}
    this._placesRequest = request
    const data = await this._getPlaces()
    // a later request replaces this one
    if (request !== this._placesRequest) return
    this._placesRequest = null
    this.loading = false
    if ('data' in data) {
      this.error = false
      this._dataPlaces = data.data
      this._applyPlaceFilter()
      if (this._personSelection && this._personPlaceHandles.length) {
        this._fitPersonPlaces(this._personPlaceHandles)
      } else if (
        !this._highlightedHandles.length &&
        !getMapViewport() &&
        !this._urlViewport
      ) {
        const center = this._getMapCenter()
        this._mapEl?.jumpTo(center[0], center[1], 6)
      }
    } else if ('error' in data) {
      this.error = true
      this._errorMessage = data.error
    }
  }

  async _fetchEvents() {
    const request = {}
    this._eventsRequest = request
    const data = await this.appState.apiGet(
      '/api/events/?keys=date,handle,place,type'
    )
    // a later request replaces this one
    if (request !== this._eventsRequest) return
    this._eventsRequest = null
    this.loading = false
    if ('data' in data) {
      this.error = false
      this._dataEvents = data.data.filter(event => event.place)
      this._eventsByPlace = groupEventsByPlace(this._dataEvents)
      this._refreshPersonEventGroups()
      this._minYear = this._getMinYear()
      this._availableEventTypes = countEventTypes(this._dataEvents)
      this._applyPlaceFilter()
    } else if ('error' in data) {
      this.error = true
      this._errorMessage = data.error
    }
  }

  async _fetchFamilies() {
    const data = await this.appState.apiGet(
      '/api/families/?keys=handle,event_ref_list,father_handle,mother_handle,child_ref_list'
    )
    if ('data' in data) {
      this._dataFamilies = data.data
      this._refreshPersonEventGroups()
    } else if ('error' in data) {
      fireEvent(this, 'grampsjs:error', {message: data.error})
    }
  }

  async _fetchPeople() {
    const data = await this.appState.apiGet(
      '/api/people/?keys=handle,event_ref_list,birth_ref_index'
    )
    if ('data' in data) {
      this._dataPeople = data.data
      this._refreshPersonEventGroups()
    } else if ('error' in data) {
      fireEvent(this, 'grampsjs:error', {message: data.error})
    }
  }

  _getMinYear() {
    const years = this._dataEvents
      ?.filter(event => event.place)
      ?.map(event => getGregorianYears(event.date)?.[0])
      ?.filter(y => y !== undefined)
    let minYear = Math.min(...years)
    const lastYear = new Date().getFullYear() - 1
    minYear = Math.min(minYear, lastYear)
    minYear = Math.max(minYear, 1) // disallow negative
    return minYear
  }

  async _fetchDataLayers() {
    const rules = {
      rules: [
        {
          name: 'HasAttribute',
          values: ['map:bounds', '*'],
          regex: true,
        },
      ],
    }
    const data = await this.appState.apiGet(
      `/api/media/?rules=${encodeURIComponent(JSON.stringify(rules))}`
    )
    this.loading = false
    if ('data' in data) {
      this.error = false
      this._dataLayers = data.data
    } else if ('error' in data) {
      this.error = true
      this._errorMessage = data.error
    }
  }

  _getMapCenter() {
    if (this._urlViewport) {
      return [this._urlViewport.lat, this._urlViewport.lng]
    }
    if (this._dataPlaces.length === 0) {
      const saved = getMapViewport()
      return saved ? [saved.lat, saved.lng] : DEFAULT_CENTER
    }
    let x = 0
    let y = 0
    let n = 0
    for (let i = 0; i < this._dataPlaces.length; i += 1) {
      const p = this._dataPlaces[i]
      if (
        p?.profile?.lat !== undefined &&
        p?.profile?.lat !== null &&
        (p?.profile?.lat !== 0 || p?.profile?.long !== 0)
      ) {
        x += p.profile.lat
        y += p.profile.long
        n += 1
      }
    }
    if (n === 0) {
      const saved = getMapViewport()
      return saved ? [saved.lat, saved.lng] : DEFAULT_CENTER
    }
    x /= n
    y /= n
    return [x, y]
  }

  handleUpdateStaleData() {
    this._fetchDataAll()
  }
}

window.customElements.define('grampsjs-view-map', GrampsjsViewMap)
