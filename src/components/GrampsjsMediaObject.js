/* eslint-disable no-nested-ternary */
import {html, css} from 'lit'

import {mdiClose, mdiPencil, mdiTextRecognition} from '@mdi/js'
import {GrampsjsObject} from './GrampsjsObject.js'
import './GrampsjsImg.js'
import {isPlayableMime} from './GrampsjsMediaPlayer.js'
import './GrampsjsEditableTitle.js'
import './GrampsjsFormEditDate.js'
import './GrampsjsFormEditMapLayer.js'
import './GrampsjsFormSelectObject.js'
import './GrampsjsFaceAnnotations.js'
import './GrampsjsTextRecognition.js'
import {emptyDate, fireEvent, getMediaRegions, objectIconPath} from '../util.js'
import {iconButtonColorStyles} from '../SharedStyles.js'
import {formatDateString} from '../date.js'
import './GrampsjsIcon.js'

import '@material/web/iconbutton/icon-button.js'
import '@material/web/button/filled-tonal-button.js'

export class GrampsjsMediaObject extends GrampsjsObject {
  static get styles() {
    return [
      super.styles,
      iconButtonColorStyles,
      css`
        :host {
        }

        /* .edit sets color, which does not reach the slotted icon */
        md-icon-button.edit {
          --grampsjs-icon-button-color: var(--mdc-theme-secondary);
        }

        grampsjs-img,
        grampsjs-media-player {
          margin: 30px 0;
        }

        grampsjs-rect-container {
          display: block;
          margin: 30px 0;
        }

        grampsjs-rect-container grampsjs-img {
          margin: 0;
        }

        grampsjs-face-annotations {
          margin: 1em 0 30px;
        }

        /* the image must fill the editor's rect container exactly */
        grampsjs-face-annotations grampsjs-img {
          margin: 0;
        }

        dl::after {
          content: '';
          display: block;
          clear: both;
        }

        .hidden {
          visibility: hidden;
        }

        .ocr {
          padding: 1em 1em;
          border-radius: 16px;
          background-color: var(--grampsjs-color-shade-230);
        }

        .close-icon {
          float: right;
          size: 12px;
          margin-right: -0.5em;
          margin-top: -0.5em;
          --grampsjs-icon-button-color: var(--mdc-theme-primary);
        }
      `,
    ]
  }

  static get properties() {
    return {
      bbox: {type: Object},
      dbInfo: {type: Object},
      _ocr: {type: Boolean},
    }
  }

  constructor() {
    super()
    this._objectsName = 'Media Objects'
    this._objectEndpoint = 'media'
    this._objectIcon = objectIconPath.media
    this.bbox = {}
    this.dbInfo = {}
    this._ocr = false
  }

  renderProfile() {
    return html`
      <h2>
        <grampsjs-editable-title
          .value="${this.data.desc}"
          prop="desc"
          placeholder="${this._('Media Object')}"
          ?editable="${this.edit}"
          .appState="${this.appState}"
        ></grampsjs-editable-title>
      </h2>

      <dl>
        ${this.data?.profile?.date || this.edit
          ? html`
              <div>
                <dt>${this._('Date')}</dt>
                <dd>${formatDateString(this.data.profile.date)}</dd>
              </div>
              ${this.edit
                ? html`
                    <md-icon-button
                      class="edit"
                      aria-label="${this._('Edit')}"
                      @click="${this._handleEditDate}"
                    >
                      <grampsjs-icon
                        path="${mdiPencil}"
                        color="currentColor"
                      ></grampsjs-icon>
                    </md-icon-button>
                  `
                : ''}
            `
          : ''}
      </dl>

      ${!this.data?.mime?.startsWith('image')
        ? this._renderNoImage()
        : this.edit
        ? this._renderImageEdit()
        : this._renderImageNoEdit()}
      ${this._ocr ? this._renderOcr() : ''}
      ${this.preview
        ? ''
        : html`<grampsjs-view-media-lightbox
            id="obj-lightbox-view"
            @rect:clicked="${this._handleRectClick}"
            handle="${this.data.handle}"
            hideLeftArrow
            hideRightArrow
            active
            .appState="${this.appState}"
          >
          </grampsjs-view-media-lightbox>`}
    `
  }

  _renderImageEdit() {
    return html`
      <grampsjs-face-annotations .data=${this.data} .appState=${this.appState}>
        <grampsjs-img
          slot="image"
          handle=${this.data.handle}
          size="1000"
          .loadingLabel=${this._('Loading image…')}
          border
          mime=${this.data.mime}
          checksum=${this.data.checksum}
        ></grampsjs-img>
      </grampsjs-face-annotations>
      ${this._renderReplaceFile()}
    `
  }

  _renderReplaceFile() {
    return html`
      <p>
        <grampsjs-form-upload
          @formdata:changed="${this._handleFormData}"
          preview
          id="upload"
          label="${this._('Replace file')}"
          class="edit"
          .appState="${this.appState}"
        ></grampsjs-form-upload>
      </p>
    `
  }

  _handleFormData(e) {
    fireEvent(this, 'file:replace', {...e.detail, handle: this.data.handle})
    e.stopPropagation()
    e.preventDefault()
    const upload = this.renderRoot.getElementById('upload')
    if (upload) {
      upload.reset()
    }
  }

  _renderNoImage() {
    return html`
      ${isPlayableMime(this.data.mime)
        ? html`<grampsjs-media-player
            handle="${this.data.handle}"
            mime="${this.data.mime}"
          ></grampsjs-media-player>`
        : html`<grampsjs-img
            handle="${this.data.handle}"
            size="400"
            class="link"
            border
            mime="${this.data.mime}"
            checksum="${this.data.checksum}"
            @click=${this._handleClick}
          ></grampsjs-img>`}
      ${this.edit ? this._renderReplaceFile() : ''}
    `
  }

  _renderImageNoEdit() {
    return html`
      <grampsjs-rect-container
        .appState="${this.appState}"
        @rect:clicked="${this._handleRectClick}"
      >
        <grampsjs-img
          handle="${this.data.handle}"
          size="400"
          class="link"
          border
          mime="${this.data.mime}"
          checksum="${this.data.checksum}"
          @click=${this._handleClick}
        ></grampsjs-img>

        ${this._getRectangles().map(
          obj => html`
            <grampsjs-rect
              .rect="${obj.rect}"
              label="${obj.label}"
              type="${obj.type}"
              target="${obj.type}/${obj.grampsId}"
            >
            </grampsjs-rect>
          `
        )}
      </grampsjs-rect-container>

      ${this.dbInfo?.server?.ocr
        ? html`
            <p>
              <md-filled-tonal-button @click="${this._handleOcrClick}">
                <grampsjs-icon
                  slot="icon"
                  path="${mdiTextRecognition}"
                  color="currentColor"
                ></grampsjs-icon>
                ${this._('Text Recognition')}
              </md-filled-tonal-button>
            </p>
          `
        : ''}
    `
  }

  _handleOcrClick() {
    this._ocr = true
  }

  _handleCloseOcrClick() {
    this._ocr = false
  }

  _renderOcr() {
    return html` <div class="ocr">
      <span class="close-icon">
        <md-icon-button
          aria-label="${this._('Close')}"
          @click="${this._handleCloseOcrClick}"
        >
          <grampsjs-icon
            path="${mdiClose}"
            color="currentColor"
          ></grampsjs-icon>
        </md-icon-button>
      </span>
      <grampsjs-text-recognition
        ?canEdit="${this.appState.permissions.canEdit}"
        .languages="${this.dbInfo?.server?.ocr_languages ?? []}"
        handle="${this.data.handle ?? ''}"
        .appState="${this.appState}"
      ></grampsjs-text-recognition>
    </div>`
  }

  _handleEditDate() {
    this.dialogContent = html`
    <grampsjs-form-edit-date
      @object:save="${this._handleSaveDate}"
      @object:cancel="${this._handleCancelDialog}"
      .appState="${this.appState}"
      .data=${{date: this.data.date ?? emptyDate}}
    >
    </grampsjs-form-edit-title>
    `
  }

  _handleSaveDate(e) {
    fireEvent(this, 'edit:action', {action: 'updateProp', data: e.detail.data})
    e.preventDefault()
    e.stopPropagation()
    this.dialogContent = ''
  }

  _handleEditGeo() {
    this.dialogContent = html`
      <grampsjs-form-edit-map-layer
        dialogTitle="${this._('Edit coordinates')}"
        @object:save="${this._handleSaveMap}"
        @object:cancel="${this._handleCancelDialog}"
        .appState="${this.appState}"
        .data="${this.data}"
      ></grampsjs-form-edit-map-layer>
    `
  }

  _getRectangles() {
    return getMediaRegions(this.data)
  }

  _handleSaveMap(e) {
    const attrs = e.detail?.data?.attribute_list || []
    if (attrs.length > 0) {
      fireEvent(this, 'edit:action', {
        action: 'updateProp',
        data: {attribute_list: attrs},
      })
    }
    e.preventDefault()
    e.stopPropagation()
    this.dialogContent = ''
  }

  _handleClick() {
    const lightBoxView = this.shadowRoot.getElementById('obj-lightbox-view')
    lightBoxView.open()
  }

  _handleRectClick(event) {
    this.dispatchEvent(
      new CustomEvent('nav', {
        bubbles: true,
        composed: true,
        detail: {path: event.detail.target},
      })
    )
  }

  reloadImage() {
    this.renderRoot
      .querySelectorAll(`grampsjs-img`)
      .forEach(img => img.reload())
  }
}

window.customElements.define('grampsjs-media-object', GrampsjsMediaObject)
