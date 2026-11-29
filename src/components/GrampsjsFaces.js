import {html, css} from 'lit'
import '@material/web/progress/circular-progress.js'

import {GrampsjsConnectedComponent} from './GrampsjsConnectedComponent.js'
import './GrampsjsRect.js'
import {
  apiVersionAtLeast,
  fireEvent,
  normalizeRect,
  rectOverlap,
} from '../util.js'

// Faces detected in an image, as suggested regions. Meant to be placed inside
// the grampsjs-rect-container that holds the image. While detecting, a status
// is shown in the corner of the image.
export class GrampsjsFaces extends GrampsjsConnectedComponent {
  static get styles() {
    return [
      super.styles,
      css`
        /* positioned relative to the enclosing rect container, like the
           rectangles */
        .status {
          position: absolute;
          top: 8px;
          right: 8px;
          z-index: 1;
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 6px 10px;
          border-radius: 6px;
          line-height: normal;
          background: var(--md-sys-color-surface);
          color: var(--md-sys-color-on-surface);
          font-size: 12px;
        }
        md-circular-progress {
          width: 18px;
          height: 18px;
        }
      `,
    ]
  }

  renderLoading() {
    return html`<div class="status" role="status">
      <md-circular-progress indeterminate></md-circular-progress>
      ${this._('Detecting faces…')}
    </div>`
  }

  renderContent() {
    if (this.rectHidden) {
      return ''
    }
    return this._getFaces()
      .filter(
        face => !this.hiddenRects.some(rect => rectOverlap(face, rect) > 0.5)
      )
      .map(
        face => html`
          <grampsjs-rect
            muted
            .rect="${face}"
            target=""
            @rect:clicked="${e => this._handleRectClick(e, face)}"
          >
          </grampsjs-rect>
        `
      )
  }

  handleUpdateStaleData() {
    // Region annotations do not change the image pixels or detected faces.
    // Refresh only when the handle or file checksum changes.
  }

  update(changed) {
    super.update(changed)
    if (changed.has('checksum') && !changed.has('handle')) this._updateData()
  }

  // Ignores the response of a request that was superseded by a newer one
  async _updateData() {
    this._requestId += 1
    const requestId = this._requestId
    const url = this.getUrl()
    this._oldUrl = url
    this.loading = true
    this._clearData()
    const result = await this.appState.apiGet(url)
    if (requestId !== this._requestId) return
    if ('data' in result) {
      this._data = {data: result.data}
      this.error = false
      this._fireUpdateEvent()
    } else if ('error' in result) {
      this.error = true
      this._errorMessage = result.error
      this._errorDetail = result.errorDetail ?? {}
    }
    this.loading = false
  }

  updated(changed) {
    super.updated(changed)
    if (changed.has('_data') && this._data.data) {
      fireEvent(this, 'faces:detected', {rects: this._getFaces()})
    }
  }

  _handleRectClick(e, face) {
    e.stopPropagation()
    fireEvent(this, 'rect:selected', face)
  }

  // Gramps Web API 3.24 and newer return head-sized rectangles, older
  // versions tight face rectangles that are grown here
  _getFaces() {
    if (!this._data.data) {
      return []
    }
    if (apiVersionAtLeast(this.appState?.dbInfo, 3, 24)) {
      return this._data.data.map(normalizeRect).filter(rect => rect !== null)
    }
    return this._data.data
      .map(rect => {
        const [left, top, right, bottom] = rect
        const width = right - left
        const height = bottom - top
        return [
          Math.round(left - 0.15 * width),
          Math.round(top - 0.37 * height),
          Math.round(right + 0.15 * width),
          Math.round(bottom + 0.37 * height),
        ]
      })
      .map(normalizeRect)
      .filter(rect => rect !== null)
  }

  static get properties() {
    return {
      handle: {type: String},
      checksum: {type: String},
      // faces overlapping any of these are not shown
      hiddenRects: {type: Array},
      rectHidden: {type: Boolean},
    }
  }

  constructor() {
    super()
    this.handle = ''
    this.checksum = ''
    this._requestId = 0
    this.hiddenRects = []
    this.rectHidden = false
    this.renderOnError = true // render even if face detection fails
  }

  getUrl() {
    return `/api/media/${this.handle}/face_detection`
  }
}

window.customElements.define('grampsjs-faces', GrampsjsFaces)
