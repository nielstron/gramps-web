/*
The list of main navigation destinations shown in the navigation drawer
*/

import {html, css, LitElement} from 'lit'
import '@material/web/ripple/ripple.js'
import '@material/web/focus/md-focus-ring.js'

import {
  mdiFamilyTree,
  mdiCreation,
  mdiCreationOutline,
  mdiDna,
  mdiDotsHorizontal,
  mdiHome,
  mdiHomeOutline,
  mdiImage,
  mdiImageOutline,
  mdiRss,
  mdiFormatListBulleted,
  mdiMap,
  mdiMapOutline,
  mdiHistory,
  mdiBookmark,
  mdiBookmarkOutline,
  mdiFormatListChecks,
  mdiDownload,
  mdiDownloadOutline,
  mdiFileExport,
  mdiFileExportOutline,
  mdiTimeline,
  mdiTimelineOutline,
  mdiPuzzleOutline,
} from '@mdi/js'
import {sharedStyles} from '../SharedStyles.js'
import {GrampsjsAppStateMixin} from '../mixins/GrampsjsAppStateMixin.js'
import {appUrl} from '../appUrl.js'
import {availableNavigationItems, navigationMode} from '../navigation.js'
import {getTreeBookmarks, TREE_CONFIG_PLUGIN_MENU} from '../api.js'
import {getViews, translate} from '../plugins/registry.js'
import './GrampsjsIcon.js'
import './GrampsjsTooltip.js'

// [outline, filled] icons; a single one where MDI has no outline variant
const ICONS = {
  home: [mdiHomeOutline, mdiHome],
  blog: [mdiRss],
  tree: [mdiFamilyTree],
  timeline: [mdiTimelineOutline, mdiTimeline],
  map: [mdiMapOutline, mdiMap],
  dna: [mdiDna],
  lists: [mdiFormatListBulleted],
  media: [mdiImageOutline, mdiImage],
  chat: [mdiCreationOutline, mdiCreation],
  history: [mdiHistory],
  bookmarks: [mdiBookmarkOutline, mdiBookmark],
  tasks: [mdiFormatListChecks],
  reports: [mdiFileExportOutline, mdiFileExport],
  export: [mdiDownloadOutline, mdiDownload],
}

// Pages below a destination that select it as well, such as a task under the
// tasks. Object pages are reached from many places, so they select none.
const SUB_PAGES = {
  tasks: ['task'],
  reports: ['report'],
}

// The bell in the app bar leads to the notifications, so the drawer does not
const APP_BAR_ITEMS = ['notifications']

class GrampsjsMainMenu extends GrampsjsAppStateMixin(LitElement) {
  static get styles() {
    return [
      sharedStyles,
      css`
        :host {
          display: block;
        }

        nav {
          display: flex;
          flex-direction: column;
          gap: 2px;
          padding: 8px 12px 12px 12px;
        }

        .group + .group,
        .group + details {
          margin-top: 28px;
        }

        .group {
          display: flex;
          flex-direction: column;
          gap: 2px;
        }

        a,
        a:link,
        a:visited,
        a:hover,
        summary {
          position: relative;
          display: flex;
          align-items: center;
          gap: 16px;
          height: 40px;
          padding: 0 12px;
          border-radius: 8px;
          color: var(--md-sys-color-on-surface);
          text-decoration: none;
          font-size: 14px;
          font-weight: var(--grampsjs-font-weight-medium);
          outline: none;
          white-space: nowrap;
          overflow: hidden;
          --md-ripple-hover-color: var(--md-sys-color-on-surface);
          --md-ripple-pressed-color: var(--md-sys-color-on-surface);
          --md-focus-ring-shape: 8px;
        }

        summary {
          cursor: pointer;
          list-style: none;
        }

        summary::-webkit-details-marker {
          display: none;
        }

        details[open] summary {
          margin-bottom: 2px;
        }

        a grampsjs-icon,
        summary grampsjs-icon {
          flex: 0 0 auto;
          color: var(--md-sys-color-on-surface-variant);
        }

        a[aria-current='page'] {
          background-color: var(--grampsjs-drawer-selected-color);
          color: var(--grampsjs-drawer-selected-font-color);
          font-weight: var(--grampsjs-font-weight-heading);
        }

        a[aria-current='page'] grampsjs-icon {
          color: var(--md-sys-color-primary);
        }

        .label {
          overflow: hidden;
          text-overflow: ellipsis;
          transition: opacity 150ms linear;
        }

        /* the rail is the same menu, as wide as an item's icon and padding,
           so the drawer can animate between the two by its width alone */
        :host([rail]) .label {
          opacity: 0;
        }

        @media (prefers-reduced-motion: reduce) {
          .label {
            transition: none;
          }
        }
      `,
    ]
  }

  static get properties() {
    return {
      rail: {type: Boolean, reflect: true},
    }
  }

  constructor() {
    super()
    this.rail = false
    // the bookmarks destination is only shown while there are bookmarks
    this._bookmarksChanged = () => this.requestUpdate()
    this._storageChanged = event => {
      if (
        event.key === null ||
        event.key === 'bookmarks' ||
        event.key?.endsWith(':bookmarks')
      ) {
        this.requestUpdate()
      }
    }
    this._handlePluginsChanged = () => this.requestUpdate()
  }

  connectedCallback() {
    super.connectedCallback()
    window.addEventListener('bookmark:changed', this._bookmarksChanged)
    window.addEventListener('storage', this._storageChanged)
    window.addEventListener('plugins:changed', this._handlePluginsChanged)
  }

  disconnectedCallback() {
    super.disconnectedCallback()
    window.removeEventListener('bookmark:changed', this._bookmarksChanged)
    window.removeEventListener('storage', this._storageChanged)
    window.removeEventListener('plugins:changed', this._handlePluginsChanged)
  }

  _tooltip(id, text) {
    return this.rail
      ? html`<grampsjs-tooltip
          for="${id}"
          placement="right"
          .appState="${this.appState}"
          >${text}</grampsjs-tooltip
        >`
      : ''
  }

  _item({id, path, pages, label}) {
    const [outline, filled = outline] = ICONS[id] ?? [mdiDotsHorizontal]
    return this._link({
      id,
      path,
      selected: [...pages, ...(SUB_PAGES[id] ?? [])].includes(
        this.appState.path.page
      ),
      text: this._(label),
      outline,
      filled,
    })
  }

  // The plugin views the owner put in the menu, in the order they loaded
  _pluginItems() {
    const shown = this.appState.treeConfig?.[TREE_CONFIG_PLUGIN_MENU]
    if (!Array.isArray(shown)) {
      return []
    }
    const {page, pageId, pageId2} = this.appState.path
    return getViews()
      .filter(view => shown.includes(view.id))
      .map(view =>
        this._link({
          id: `plugin-${view.key}-${view.name}`,
          path: `/plugin/${view.key}/${view.name}`,
          selected:
            page === 'plugin' && pageId === view.key && pageId2 === view.name,
          text: translate(view.key, view.title, this.appState.i18n),
          outline: view.icon || mdiPuzzleOutline,
        })
      )
  }

  // path is relative to the app root and gets the base path prepended
  _link({id, path, selected, text, outline, filled = outline}) {
    return html`
      <a
        id="nav-${id}"
        href="${appUrl(path)}"
        aria-current="${selected ? 'page' : 'false'}"
        aria-label="${text}"
      >
        <md-focus-ring inward></md-focus-ring>
        <md-ripple></md-ripple>
        <grampsjs-icon
          path="${selected ? filled : outline}"
          color="currentColor"
        ></grampsjs-icon>
        <span class="label">${text}</span>
      </a>
      ${this._tooltip(`nav-${id}`, text)}
    `
  }

  // The destinations the tree's settings put under "Advanced", collapsed
  _renderAdvanced(items) {
    if (items.length === 0) {
      return ''
    }
    const text = this._('Advanced')
    return html`
      <details>
        <summary id="nav-advanced" aria-label="${text}">
          <md-focus-ring inward></md-focus-ring>
          <md-ripple></md-ripple>
          <grampsjs-icon
            path="${mdiDotsHorizontal}"
            color="currentColor"
          ></grampsjs-icon>
          <span class="label">${text}</span>
        </summary>
        ${this._tooltip('nav-advanced', text)}
        <div class="group">${items.map(item => this._item(item))}</div>
      </details>
    `
  }

  render() {
    const items = availableNavigationItems(
      this.appState,
      getTreeBookmarks()
    ).filter(item => !APP_BAR_ITEMS.includes(item.id))
    const visible = items.filter(
      item => navigationMode(this.appState, item.id) === 'visible'
    )
    const advanced = items.filter(
      item => navigationMode(this.appState, item.id) === 'advanced'
    )
    const groups = [...new Set(visible.map(item => item.group))]
      .sort((a, b) => a - b)
      .map(group => visible.filter(item => item.group === group))
    return html`
      <nav aria-label="${this._('Menu')}">
        ${[
          ...groups.map(group => group.map(item => this._item(item))),
          this._pluginItems(),
        ]
          .filter(group => group.length > 0)
          .map(group => html`<div class="group">${group}</div>`)}
        ${this._renderAdvanced(advanced)}
      </nav>
    `
  }
}

window.customElements.define('grampsjs-main-menu', GrampsjsMainMenu)
