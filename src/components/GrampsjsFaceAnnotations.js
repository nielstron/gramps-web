import {LitElement, html, css} from 'lit'
import {mdiDelete, mdiSelectDrag, mdiSelectOff} from '@mdi/js'
import {GrampsjsAppStateMixin} from '../mixins/GrampsjsAppStateMixin.js'
import {iconButtonColorStyles, sharedStyles} from '../SharedStyles.js'
import {
  fireEvent,
  getMediaRegions,
  mediaRegionObjectTypes,
  rectEqual,
} from '../util.js'
import {
  hasMediaRegion,
  linkedPeople,
  linkRegion,
  unlinkRegion,
  updateRegion,
} from '../mediaAnnotations.js'
import './GrampsjsFormSelectObject.js'
import './GrampsjsFaces.js'
import './GrampsjsRectContainer.js'
import './GrampsjsRect.js'
import './GrampsjsIcon.js'
import '@material/web/iconbutton/icon-button.js'
import '@material/web/progress/linear-progress.js'
import '@material/web/dialog/dialog.js'
import '@material/web/button/text-button.js'

// Editor for the regions of an image (slot "image"), used on the media page
// and in the image viewer. Regions can be drawn, picked from the detected
// faces, moved, resized, linked to an object and deleted; changes are saved
// right away and announced with annotations:changed.
export class GrampsjsFaceAnnotations extends GrampsjsAppStateMixin(LitElement) {
  static get properties() {
    return {
      data: {type: Object},
      selected: {state: true},
      drawing: {state: true},
      saving: {state: true},
      dismissed: {state: true},
      _confirmDelete: {state: true},
    }
  }

  static get styles() {
    return [
      sharedStyles,
      iconButtonColorStyles,
      css`
        :host {
          display: block;
          max-width: 100%;
        }
        .controls {
          position: relative;
          display: flex;
          align-items: center;
          gap: 4px;
          min-height: 64px;
          justify-content: center;
          background: var(--md-sys-color-surface);
          color: var(--md-sys-color-on-surface);
        }
        .controls grampsjs-form-select-object {
          margin-right: 8px;
        }
        md-icon-button {
          --grampsjs-icon-button-color: var(--mdc-theme-secondary);
        }
        .saving {
          position: absolute;
          left: 0;
          right: 0;
          bottom: 0;
        }
        grampsjs-rect-container {
          display: block;
          line-height: 0;
        }
        grampsjs-rect {
          line-height: normal;
        }
      `,
    ]
  }

  constructor() {
    super()
    this.data = {}
    this.selected = {}
    this.drawing = false
    this.saving = false
    this.dismissed = []
    this._confirmDelete = null
    this._autoLinked = new Set()
    this._pendingSaves = 0
    this._saveQueue = Promise.resolve()
    this._handleKeyDown = this._handleKeyDown.bind(this)
    // Escape while the focus is in the editor, which may keep the event
    // from reaching the window, e.g. in the image viewer
    this.addEventListener('keydown', this._handleKeyDown)
  }

  connectedCallback() {
    super.connectedCallback()
    window.addEventListener('keydown', this._handleKeyDown)
  }

  disconnectedCallback() {
    window.removeEventListener('keydown', this._handleKeyDown)
    super.disconnectedCallback()
  }

  willUpdate(changed) {
    if (!changed.has('data')) return
    if (changed.get('data')?.handle !== this.data.handle) {
      this.selected = {}
      this.drawing = false
      this.dismissed = []
    } else if (
      this.selected.handle &&
      !getMediaRegions(this.data).some(obj => this._isSelectedRegion(obj))
    ) {
      // the selected region was changed or removed
      this.selected = {}
    }
  }

  render() {
    const {selected} = this
    const noSelection = !selected.rect
    const regions = getMediaRegions(this.data)
    return html` <div class="controls">
        <grampsjs-form-select-object
          fixedMenuPosition
          objectType="${mediaRegionObjectTypes.join(',')}"
          label="${this._('Link')}"
          .appState=${this.appState}
          .suggestedObjects=${linkedPeople(this.data)}
          ?disabled=${noSelection || this.saving}
          @select-object:changed=${this._link}
        ></grampsjs-form-select-object>
        <md-icon-button
          aria-label=${this._('Delete')}
          title=${this._('Delete')}
          ?disabled=${noSelection || this.saving}
          @click=${this._delete}
        >
          <grampsjs-icon path=${mdiDelete} color="currentColor"></grampsjs-icon>
        </md-icon-button>
        <md-icon-button
          aria-label=${this._('Clear selection')}
          title=${this._('Clear selection')}
          ?disabled=${noSelection && !this.drawing}
          @click=${this._deselect}
        >
          <grampsjs-icon
            path=${mdiSelectOff}
            color="currentColor"
          ></grampsjs-icon>
        </md-icon-button>
        <md-icon-button
          aria-label=${this._('Draw a selection')}
          title=${this._('Draw a selection')}
          ?disabled=${this.drawing || this.saving}
          @click=${this._enableDraw}
        >
          <grampsjs-icon
            path=${mdiSelectDrag}
            color="currentColor"
          ></grampsjs-icon>
        </md-icon-button>
        ${this.saving
          ? html`<md-linear-progress
              class="saving"
              indeterminate
              aria-label=${this._('Saving annotation…')}
            ></md-linear-progress>`
          : ''}
      </div>
      <grampsjs-rect-container
        .appState=${this.appState}
        ?draw=${this.drawing && !this.saving}
        @rect:draw=${this._handleDrawRect}
        @rect:modify=${this._handleModifyRect}
        @rect:modify-end=${this._handleModifyRectEnd}
      >
        <slot name="image" slot="image"></slot>
        <grampsjs-faces
          handle=${this.data.handle}
          .checksum=${this.data.checksum}
          .appState=${this.appState}
          ?rectHidden=${this.drawing || this.saving}
          .hiddenRects=${[
            ...this.dismissed,
            ...regions.map(obj => obj.rect),
            ...(selected.rect ? [selected.rect] : []),
          ]}
          @faces:detected=${this._autoLink}
          @rect:selected=${this._handleFaceSelected}
        ></grampsjs-faces>
        ${this.drawing
          ? ''
          : regions
              .filter(obj => !this._isSelectedRegion(obj))
              .map(
                obj => html`<grampsjs-rect
                  .rect=${obj.rect}
                  label=${obj.label}
                  type=${obj.type}
                  target="${obj.type}/${obj.grampsId}"
                  @rect:clicked=${e => this._handleRegionClicked(e, obj)}
                ></grampsjs-rect>`
              )}
        ${selected.rect
          ? html`<grampsjs-rect
              selected
              editable
              .rect=${selected.rect}
              label=${selected.label ?? ''}
              type=${selected.type ?? ''}
              target=""
              @rect:clicked=${e => e.stopPropagation()}
            ></grampsjs-rect>`
          : ''}
      </grampsjs-rect-container>
      ${this._confirmDelete ? this._renderConfirmDelete() : ''}`
  }

  _renderConfirmDelete() {
    return html`<md-dialog
      open
      @cancel=${this._cancelDelete}
      @closed=${this._cancelDelete}
    >
      <span slot="headline">${this._('Are you sure?')}</span>
      <div slot="content">${this._('This action cannot be undone.')}</div>
      <div slot="actions">
        <md-text-button @click=${this._cancelDelete}>
          ${this._('Cancel')}
        </md-text-button>
        <md-text-button @click=${this._deleteConfirmed}>
          ${this._('Yes')}
        </md-text-button>
      </div>
    </md-dialog>`
  }

  // Escape clears the selection and leaves draw mode. An Escape handled
  // elsewhere, e.g. by a dialog or by cancelling a drag, is ignored.
  _handleKeyDown(e) {
    if (e.key !== 'Escape' || e.defaultPrevented) return
    if (!this.selected.rect && !this.drawing) return
    if (e.composedPath().some(el => el.localName === 'md-dialog')) return
    e.preventDefault()
    this.selected = {}
    this.drawing = false
  }

  _enableDraw() {
    this.selected = {}
    this.drawing = true
  }

  _deselect() {
    this.selected = {}
    this.drawing = false
  }

  _handleDrawRect(e) {
    e.stopPropagation()
    this.selected = e.detail.rect ? {rect: e.detail.rect} : {}
  }

  _handleModifyRect(e) {
    e.stopPropagation()
    this.selected = {...this.selected, rect: e.detail.rect}
  }

  // A linked region is saved as soon as it is moved or resized
  _handleModifyRectEnd(e) {
    e.stopPropagation()
    const {rect, original} = e.detail
    const {selected} = this
    this.selected = {...selected, rect}
    if (!selected.handle || rectEqual(rect, original)) return
    this.selected = {...this.selected, origRect: rect}
    this._save(() =>
      updateRegion(this.appState, {
        objHandle: selected.handle,
        objType: selected.type,
        mediaHandle: this.data.handle,
        oldRect: selected.origRect,
        rect,
      })
    ).then(result => {
      // reloads also after a failure, to show the regions as they are stored
      if ('error' in result) this._error(result)
      fireEvent(this, 'annotations:changed')
    })
  }

  _handleFaceSelected(e) {
    e.stopPropagation()
    if (!this.saving) this.selected = {rect: e.detail}
  }

  _handleRegionClicked(e, obj) {
    e.stopPropagation()
    if (!this.saving) this.selected = {...obj, origRect: obj.rect}
  }

  _isSelectedRegion(obj) {
    const {selected} = this
    return (
      !!selected.handle &&
      obj.handle === selected.handle &&
      obj.type === selected.type &&
      rectEqual(obj.rect, selected.origRect)
    )
  }

  async _link(e) {
    e.stopPropagation()
    const [obj] = e.detail.objects
    // the selector hides the chosen object, which may be linked again
    e.currentTarget.reset()
    this.drawing = false
    await this._saveLink(obj)
  }

  async _saveLink(obj, onlyIfUnannotated = false) {
    const {selected} = this
    const result = await this._save(() =>
      linkRegion(this.appState, {
        objHandle: obj.handle ?? obj.object?.handle,
        objType: obj.object_type,
        mediaHandle: this.data.handle,
        rect: selected.rect,
        oldHandle: selected.handle,
        oldType: selected.type,
        oldRect: selected.origRect,
        onlyIfUnannotated,
      })
    )
    this._saved(result)
  }

  // Links the only detected face to the only person linked to the image,
  // unless that person references a region of the image already
  async _autoLink(e) {
    e.stopPropagation()
    const people = linkedPeople(this.data)
    const {rects} = e.detail
    if (
      !this.appState.permissions?.canEdit ||
      this.saving ||
      people.length !== 1 ||
      rects.length !== 1
    )
      return
    const [person] = people
    const key = `${this.data.handle}:${person.handle}`
    if (hasMediaRegion(person.object, this.data.handle)) return
    if (this._autoLinked.has(key)) return
    this._autoLinked.add(key)
    this.selected = {rect: rects[0]}
    await this._saveLink(person, true)
  }

  _delete() {
    const {selected} = this
    if (!selected.handle) {
      // only hide the suggested or drawn region
      this.dismissed = [...this.dismissed, selected.rect]
      this.selected = {}
      return
    }
    this._confirmDelete = selected
  }

  _cancelDelete() {
    this._confirmDelete = null
  }

  async _deleteConfirmed() {
    const selected = this._confirmDelete
    this._confirmDelete = null
    if (!selected) return
    const result = await this._save(() =>
      unlinkRegion(this.appState, {
        objHandle: selected.handle,
        objType: selected.type,
        mediaHandle: this.data.handle,
        rect: selected.origRect,
      })
    )
    this._saved(result)
  }

  // Saves one after the other, so that a save reads the media list as the
  // previous one left it
  _save(task) {
    this._pendingSaves += 1
    this.saving = true
    const run = this._saveQueue.then(task)
    this._saveQueue = run.catch(() => {})
    return run.finally(() => {
      this._pendingSaves -= 1
      this.saving = this._pendingSaves > 0
    })
  }

  _saved(result) {
    if ('error' in result) {
      this._error(result)
      return
    }
    this.selected = {}
    this.drawing = false
    fireEvent(this, 'annotations:changed')
  }

  _error(result) {
    fireEvent(this, 'grampsjs:error', {message: this._(result.error)})
  }
}

window.customElements.define(
  'grampsjs-face-annotations',
  GrampsjsFaceAnnotations
)
