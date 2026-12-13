/* eslint-disable no-param-reassign */
/* eslint-disable class-methods-use-this */
import {css, html} from 'lit'

import {mdiPencil} from '@mdi/js'
import '@material/web/fab/fab.js'
import '../components/GrampsjsIcon.js'

import {GrampsjsView} from './GrampsjsView.js'

import {
  fireEvent,
  moveTo,
  objectTypeToEndpoint,
  changeParticipantRefs,
  toWritableObject,
} from '../util.js'
import {
  linkChildToFamily,
  linkFamily,
  linkParentToFamily,
} from '../util/familyLinks.js'
import {reorderEventRefs, reorderPersonEventRefs} from '../util/reorder.js'
import {clearDraftsWithPrefix} from '../api.js'
import '../components/GrampsjsObjectActions.js'

const editTitle = {
  person: 'Edit Person',
  family: 'Edit Family',
  event: 'Edit Event',
  place: 'Edit Place',
  citation: 'Edit Citation',
  source: 'Edit Source',
  repository: 'Edit Repository',
  media: 'Edit Media Object',
  note: 'Edit Note',
}

function capitalize(string) {
  return string.charAt(0).toUpperCase() + string.slice(1)
}

export class GrampsjsViewObject extends GrampsjsView {
  static get styles() {
    return [
      super.styles,
      css`
        :host {
        }

        md-fab {
          position: fixed;
          bottom: 32px;
          right: 32px;
        }
      `,
    ]
  }

  static get properties() {
    return {
      grampsId: {type: String},
      edit: {type: Boolean},
      editDialogContent: {type: String},
      _data: {type: Object},
      _className: {type: String},
      _saveButton: {type: Boolean},
    }
  }

  constructor() {
    super()
    this.edit = false
    this.editDialogContent = ''
    this._data = {}
    this._className = ''
    this._saveButton = false
    this._boundDisableEditMode = this._disableEditMode.bind(this)
    this._boundDeleteSelf = this._deleteSelf.bind(this)
    this._boundCheckDelete = this._checkDelete.bind(this)
    this._boundToggleEditMode = this._toggleEditMode.bind(this)
    // Reuse one function reference so disconnectedCallback can release it.
    this._boundHandleEditAction = this.handleEditAction.bind(this)
    this._dataRequestId = 0
    this._dataLang = ''
  }

  get canEdit() {
    return this.appState.permissions.canEdit
  }

  getUrl() {
    return ''
  }

  // The object's toolbar, which the object element shows next to its heading
  renderActions() {
    const endpoint = objectTypeToEndpoint[this._className]
    if (!endpoint) return ''
    return html`
      <grampsjs-object-actions
        .data="${this._data}"
        .appState="${this.appState}"
        ?edit="${this.edit}"
        objectEndpoint="${endpoint}"
      ></grampsjs-object-actions>
    `
  }

  renderContent() {
    if (Object.keys(this._data).length === 0) {
      if (this.loading) {
        return html``
      }
      return html``
    }
    return html`
      ${this.renderElement()}
      ${this.canEdit && !this.edit ? this.renderFab() : ''}
      ${this.editDialogContent}
    `
  }

  renderFab() {
    return html`
      <md-fab variant="primary" @click="${this._activateEditMode}">
        <grampsjs-icon
          slot="icon"
          .path="${mdiPencil}"
          color="currentColor"
        ></grampsjs-icon>
      </md-fab>
    `
  }

  _activateEditMode() {
    this.edit = true
    fireEvent(this, 'edit-mode:on', {
      title: this._(editTitle[this._className] || 'Edit'),
      saveButton: this._saveButton,
    })
  }

  // resolves to why this object can't be deleted, as {title, message}, or null
  // eslint-disable-next-line class-methods-use-this
  async _deleteBlocked() {
    return null
  }

  // the app bar asks before offering to delete; only the active view answers
  _checkDelete(e) {
    if (this.active && e.detail) {
      e.detail.blocked = this._deleteBlocked()
    }
  }

  _disableEditMode() {
    this.edit = false
  }

  _toggleEditMode() {
    if (!this.active || !this.canEdit) {
      return
    }
    if (this.edit) {
      fireEvent(this, 'edit-mode:close-request')
    } else {
      this._activateEditMode()
    }
  }

  renderElement() {
    return html``
  }

  connectedCallback() {
    super.connectedCallback()
    window.addEventListener('edit-mode:off', this._boundDisableEditMode)
    window.addEventListener('edit-mode:delete', this._boundDeleteSelf)
    window.addEventListener('edit-mode:delete-check', this._boundCheckDelete)
    window.addEventListener('edit-mode:toggle', this._boundToggleEditMode)
    this.addEventListener('edit:action', this._boundHandleEditAction)
  }

  disconnectedCallback() {
    this.removeEventListener('edit:action', this._boundHandleEditAction)
    window.removeEventListener('edit-mode:off', this._boundDisableEditMode)
    window.removeEventListener('edit-mode:delete', this._boundDeleteSelf)
    window.removeEventListener('edit-mode:delete-check', this._boundCheckDelete)
    window.removeEventListener('edit-mode:toggle', this._boundToggleEditMode)
    super.disconnectedCallback()
  }

  update(changed) {
    super.update(changed)
    if (this.active && changed.has('grampsId')) {
      this._updateData()
    }
    if (changed.has('active') && this.active) {
      if (
        (Object.keys(this._data).length === 0 ||
          this._data.gramps_id !== this.grampsId) &&
        !this.loading
      ) {
        this._updateData()
      } else if (this._dataLang !== this.appState.i18n.lang) {
        // The language changed while the view was inactive.
        this._updateData(false)
      }
    }
    // Only react to an actual change of the language. The first assignment
    // of appState has no previous value; the data is fetched via grampsId
    // or active in that case.
    if (
      changed.has('appState') &&
      changed.get('appState') !== undefined &&
      changed.get('appState').i18n?.lang !== this.appState.i18n.lang
    ) {
      this._handleLangChange(this.appState.i18n.lang)
    }
  }

  // Resolves once the response has been handled
  _updateData(clearData = true) {
    if (this._url === '') {
      return Promise.resolve()
    }
    if (this.grampsId !== undefined && this.grampsId) {
      if (clearData) {
        this._clearData()
      }
      this.loading = true
      this._dataRequestId += 1
      const requestId = this._dataRequestId
      this._dataLang = this.appState.i18n.lang
      return this.appState.apiGet(this.getUrl()).then(data => {
        if (requestId !== this._dataRequestId) {
          // A newer request was sent in the meantime (e.g. after the
          // language was loaded); only its response is applied.
          return
        }
        this.loading = false
        if ('data' in data) {
          ;[this._data] = data.data
          this.error = false
          if (this._className !== '') {
            this.dispatchEvent(
              new CustomEvent('object:loaded', {
                bubbles: true,
                composed: true,
                detail: {grampsId: this.grampsId, className: this._className},
              })
            )
            this._handleObjectLoaded(this._data)
          }
        } else if ('error' in data) {
          this.error = true
          this._errorMessage = data.error
        }
      })
    }
    return Promise.resolve()
  }

  _handleLangChange(lang) {
    if (this.active && lang === this.appState.i18n.lang) {
      this._updateData(false)
    }
  }

  _clearData() {
    this._data = {}
  }

  _handleObjectLoaded() {}

  // resolves once this element and the components it renders have updated
  async _renderComplete() {
    await this.updateComplete
    await Promise.all(
      [...this.renderRoot.querySelectorAll('*')]
        .map(element => element.updateComplete)
        .filter(promise => promise !== undefined)
    )
  }

  // the page shown after the object is deleted
  // eslint-disable-next-line class-methods-use-this
  get _pathAfterDelete() {
    return ''
  }

  // the page of the object, where undoing its deletion returns to
  _objectPath(grampsId) {
    return `${this._className}/${grampsId}`
  }

  async _deleteSelf() {
    const {handle} = this._data
    const grampsId = this._data.gramps_id
    const endpoint = objectTypeToEndpoint[this._className]
    if (this.active && endpoint && handle) {
      const url = `/api/${endpoint}/${handle}`
      const data = await this.appState.apiDelete(url, {dbChanged: false})
      if ('data' in data) {
        this.grampsId = ''
        this._data = {}
        // wait for the view and the object component it renders to update
        // before the change is announced - otherwise components still showing
        // the deleted object fetch data for a handle that no longer exists
        await this._renderComplete()
        fireEvent(this, 'db:changed')
        fireEvent(this, 'nav', {path: this._pathAfterDelete})
        fireEvent(this, 'transaction:undo', {
          message: this._('Object %s deleted.', grampsId),
          transaction: data.data,
          redirect: this._objectPath(grampsId),
        })
      } else if ('error' in data) {
        fireEvent(this, 'grampsjs:error', {message: data.error})
      }
    }
  }

  handleEditAction(e) {
    if (e.detail.action === 'delEvent') {
      this.delObjectByIndex(
        e.detail.index,
        this._data,
        this._className,
        'event_ref_list'
      )
    } else if (e.detail.action === 'addEventRef') {
      this.addObject(
        e.detail.data,
        this._data,
        this._className,
        'event_ref_list'
      )
    } else if (e.detail.action === 'updateEventRef') {
      this.updateObjectByIndex(
        e.detail.index,
        e.detail.data,
        this._data,
        this._className,
        'event_ref_list'
      )
    } else if (e.detail.action === 'updateLinkedEvent') {
      this.updateLinkedEvent(e.detail.event, e.detail.data)
    } else if (e.detail.action === 'updateLinkedMedia') {
      this.updateLinkedMedia(e.detail.media, e.detail.data)
    } else if (e.detail.action === 'changeParticipantRef') {
      this.changeParticipantRef(e.detail.change)
    } else if (e.detail.action === 'addPlaceRef') {
      this.addObject(
        e.detail.data,
        this._data,
        this._className,
        'placeref_list'
      )
    } else if (e.detail.action === 'updatePlaceRef') {
      this.updateObjectByIndex(
        e.detail.index,
        e.detail.data,
        this._data,
        this._className,
        'placeref_list'
      )
    } else if (e.detail.action === 'addChildRef') {
      const {ref, frel, mrel, familyHandle} = e.detail.data
      if (familyHandle || this._className === 'family') {
        linkChildToFamily(
          this.appState,
          null,
          familyHandle || this._data.handle,
          ref,
          frel,
          mrel
        ).then(result => {
          if ('error' in result) {
            fireEvent(this, 'grampsjs:error', {message: result.error})
          } else {
            this._updateData(false)
          }
        })
      } else {
        this.addObject(
          e.detail.data,
          this._data,
          this._className,
          'child_ref_list'
        )
      }
    } else if (e.detail.action === 'updateChildRef') {
      this.updateObjectByIndex(
        e.detail.index,
        e.detail.data,
        this._data,
        this._className,
        'child_ref_list'
      )
    } else if (e.detail.action === 'addNoteRef') {
      this.addHandle(
        e.detail.data.data[0],
        this._data,
        this._className,
        'note_list'
      )
    } else if (e.detail.action === 'newCitation') {
      this._postObject(e.detail.data, 'citation').then(data => {
        if ('data' in data) {
          this.addHandle(
            e.detail.data.handle,
            this._data,
            this._className,
            'citation_list'
          )
        }
      })
    } else if (e.detail.action === 'newNote') {
      this._postObject(e.detail.data, 'note').then(data => {
        if ('data' in data) {
          this.addHandle(
            e.detail.data.handle,
            this._data,
            this._className,
            'note_list'
          )
        }
      })
    } else if (e.detail.action === 'newParent') {
      const {processedData, parent} = e.detail.data
      const {handle} = processedData.filter(obj => obj._class === 'Person')[0]
      this._postObject(processedData, 'object').then(data => {
        if ('data' in data) {
          linkParentToFamily(
            this.appState,
            null,
            this._data.handle,
            handle,
            parent
          ).then(result => {
            if ('error' in result) {
              fireEvent(this, 'grampsjs:error', {message: result.error})
            } else {
              this._updateData(false)
            }
          })
        }
      })
    } else if (e.detail.action === 'newChild') {
      const {processedData, frel, mrel} = e.detail.data
      const {handle} = processedData.filter(obj => obj._class === 'Person')[0]
      this._postObject(processedData, 'object').then(data => {
        if ('data' in data) {
          linkChildToFamily(
            this.appState,
            null,
            this._data.handle,
            handle,
            frel,
            mrel
          ).then(result => {
            if ('error' in result) {
              fireEvent(this, 'grampsjs:error', {message: result.error})
            } else {
              this._updateData(false)
            }
          })
        }
      })
    } else if (e.detail.action === 'newEvent') {
      const {role, ...eventData} = e.detail.data
      this._postObject(eventData, 'event').then(data => {
        if ('data' in data) {
          const eventRefData = {
            _class: 'EventRef',
            ref: e.detail.data.handle,
            role,
          }
          this.addObject(
            eventRefData,
            this._data,
            this._className,
            'event_ref_list'
          )
        }
      })
    } else if (e.detail.action === 'addCitation') {
      this.addHandle(
        e.detail.data.data[0],
        this._data,
        this._className,
        'citation_list'
      )
    } else if (e.detail.action === 'addAttribute') {
      this.addObject(
        e.detail.data,
        this._data,
        this._className,
        'attribute_list'
      )
    } else if (e.detail.action === 'addURL') {
      this.addObject(e.detail.data, this._data, this._className, 'urls')
    } else if (e.detail.action === 'addAddress') {
      this.addObject(e.detail.data, this._data, this._className, 'address_list')
    } else if (e.detail.action === 'addAssociation') {
      this.addObject(
        e.detail.data,
        this._data,
        this._className,
        'person_ref_list'
      )
    } else if (e.detail.action === 'delRepository') {
      this.delObjectByIndex(
        e.detail.handle,
        this._data,
        this._className,
        'reporef_list'
      )
    } else if (e.detail.action === 'addRepoRef') {
      this.addObject(e.detail.data, this._data, this._className, 'reporef_list')
    } else if (e.detail.action === 'updateRepoRef') {
      this.updateObjectByIndex(
        e.detail.index,
        e.detail.data,
        this._data,
        this._className,
        'reporef_list'
      )
    } else if (e.detail.action === 'moveListItem') {
      this.moveObjectByIndex(
        e.detail.index,
        this._data,
        this._className,
        e.detail.prop,
        e.detail.to
      )
    } else if (e.detail.action === 'reorderRepository') {
      this.moveObjectByIndex(
        e.detail.oldIndex,
        this._data,
        this._className,
        'reporef_list',
        e.detail.newIndex
      )
    } else if (e.detail.action === 'addMediaRef') {
      this.addObject(e.detail.data, this._data, this._className, 'media_list')
    } else if (e.detail.action === 'updateMediaRef') {
      this.updateObjectByIndex(
        e.detail.index,
        e.detail.data,
        this._data,
        this._className,
        'media_list'
      )
    } else if (e.detail.action === 'updateAttribute') {
      this.updateObjectByIndex(
        e.detail.index,
        e.detail.data,
        this._data,
        this._className,
        'attribute_list'
      )
    } else if (e.detail.action === 'updateURL') {
      this.updateObjectByIndex(
        e.detail.index,
        e.detail.data,
        this._data,
        this._className,
        'urls'
      )
    } else if (e.detail.action === 'updateAddress') {
      this.updateObjectByIndex(
        e.detail.index,
        e.detail.data,
        this._data,
        this._className,
        'address_list'
      )
    } else if (e.detail.action === 'updateAssociation') {
      this.updateObjectByIndex(
        e.detail.index,
        e.detail.data,
        this._data,
        this._className,
        'person_ref_list'
      )
    } else if (e.detail.action === 'delNoteRef') {
      this.delObjectByIndex(
        e.detail.index,
        this._data,
        this._className,
        'note_list'
      )
    } else if (e.detail.action === 'delMediaRef') {
      this.delObjectByIndex(
        e.detail.index,
        this._data,
        this._className,
        'media_list'
      )
    } else if (e.detail.action === 'delPlace') {
      this.delObjectByIndex(
        e.detail.index,
        this._data,
        this._className,
        'placeref_list'
      )
    } else if (e.detail.action === 'delAttr') {
      this.delObjectByIndex(
        e.detail.index,
        this._data,
        this._className,
        'attribute_list'
      )
    } else if (e.detail.action === 'delURL') {
      this.delObjectByIndex(e.detail.index, this._data, this._className, 'urls')
    } else if (e.detail.action === 'delAddress') {
      this.delObjectByIndex(
        e.detail.index,
        this._data,
        this._className,
        'address_list'
      )
    } else if (e.detail.action === 'delAssociation') {
      this.delObjectByIndex(
        e.detail.index,
        this._data,
        this._className,
        'person_ref_list'
      )
    } else if (e.detail.action === 'moveName') {
      this.moveName(e.detail.handle, this._data, e.detail.to)
    } else if (e.detail.action === 'reorderName') {
      this.moveName(e.detail.oldIndex, this._data, e.detail.newIndex)
    } else if (e.detail.action === 'delName') {
      this.delName(e.detail.data, this._data)
    } else if (e.detail.action === 'addName') {
      this.addObject(
        e.detail.data,
        this._data,
        this._className,
        'alternate_names'
      )
    } else if (e.detail.action === 'updateName') {
      this.updateName(e.detail.data, this._data)
    } else if (e.detail.action === 'addPlaceName') {
      this.addObject(e.detail.data, this._data, this._className, 'alt_names')
    } else if (e.detail.action === 'updatePlaceName') {
      this.updateObjectByIndex(
        e.detail.index,
        e.detail.data,
        this._data,
        this._className,
        'alt_names'
      )
    } else if (e.detail.action === 'delPlaceName') {
      this.delObjectByIndex(
        e.detail.index,
        this._data,
        this._className,
        'alt_names'
      )
    } else if (e.detail.action === 'delChildRef') {
      this.delObjectByIndex(
        e.detail.index,
        this._data,
        this._className,
        'child_ref_list'
      )
    } else if (e.detail.action === 'delCitation') {
      this.delObjectByIndex(
        e.detail.index,
        this._data,
        this._className,
        'citation_list'
      )
    } else if (e.detail.action === 'reorderEvent') {
      this.setEventOrder(
        e.detail.order,
        this._data,
        this._className,
        e.detail.manual
      )
    } else if (e.detail.action === 'reorderPlace') {
      this.moveObjectByIndex(
        e.detail.oldIndex,
        this._data,
        this._className,
        'placeref_list',
        e.detail.newIndex
      )
    } else if (e.detail.action === 'reorderChildRef') {
      this.moveObjectByIndex(
        e.detail.oldIndex,
        this._data,
        this._className,
        'child_ref_list',
        e.detail.newIndex
      )
    } else if (e.detail.action === 'reorderCitation') {
      this.moveObjectByIndex(
        e.detail.oldIndex,
        this._data,
        this._className,
        'citation_list',
        e.detail.newIndex
      )
    } else if (e.detail.action === 'updateProp') {
      this.updateProp(
        this._data,
        this._className,
        e.detail.data,
        e.detail.editorDraftPrefix
      )
    } else if (e.detail.action === 'addPersonToExistingFamily') {
      const {familyHandle, frel, mrel} = e.detail.data
      const personHandle = this._data.handle
      linkChildToFamily(
        this.appState,
        null,
        familyHandle,
        personHandle,
        frel,
        mrel
      ).then(result => {
        if ('error' in result) {
          fireEvent(this, 'grampsjs:error', {message: result.error})
        } else {
          this._updateData(false)
        }
      })
    } else if (e.detail.action === 'linkParentToFamily') {
      const {familyHandle, parentHandle, role} = e.detail.data
      linkParentToFamily(
        this.appState,
        null,
        familyHandle,
        parentHandle,
        role
      ).then(result => {
        if ('error' in result) {
          fireEvent(this, 'grampsjs:error', {message: result.error})
        } else {
          this._updateData(false)
        }
      })
    } else if (e.detail.action === 'newParentFamily') {
      const {
        father_handle: fatherHandle,
        mother_handle: motherHandle,
        type,
        frel,
        mrel,
      } = e.detail.data
      const personHandle = this._data.handle
      linkFamily(this.appState, {
        fatherHandle,
        motherHandle,
        childHandle: personHandle,
        frel: frel || 'Birth',
        mrel: mrel || 'Birth',
        type,
      }).then(result => {
        if ('error' in result) {
          fireEvent(this, 'grampsjs:error', {message: result.error})
        } else {
          this._updateData(false)
        }
      })
    } else if (e.detail.action === 'newPartnerFamily') {
      const {role, partner_handle: partnerHandle, type} = e.detail.data
      const personHandle = this._data.handle
      const otherRole = role === 'father' ? 'mother' : 'father'
      linkFamily(this.appState, {
        [`${role}Handle`]: personHandle,
        ...(partnerHandle ? {[`${otherRole}Handle`]: partnerHandle} : {}),
        type,
      }).then(result => {
        if ('error' in result) {
          fireEvent(this, 'grampsjs:error', {message: result.error})
        } else {
          this._updateData(false)
        }
      })
    } else {
      // eslint-disable-next-line no-alert
      alert(JSON.stringify(e.detail))
    }
  }

  delObjectByIndex(index, obj, objType, prop) {
    return this._updateObject(obj, objType, _obj => {
      _obj[prop] = _obj[prop].filter((_el, ind) => ind !== index)
      return _obj
    })
  }

  moveObjectByIndex(index, obj, objType, prop, to) {
    return this._updateObject(obj, objType, _obj => {
      _obj[prop] = moveTo(_obj[prop], index, to)
      return _obj
    })
  }

  setEventOrder(sourceOrder, obj, objType, manual) {
    return this._updateObject(obj, objType, _obj => {
      if (objType === 'person') {
        return reorderPersonEventRefs(_obj, sourceOrder, manual)
      }
      _obj.event_ref_list = reorderEventRefs(
        _obj.event_ref_list,
        sourceOrder,
        manual
      )
      return _obj
    })
  }

  // for this method, 'handle' is the integer index into the primary name
  // followed by the alternate names, since names don't have handles!
  moveName(handle, obj, to) {
    return this._updateObject(obj, 'person', _obj => {
      const names = moveTo(
        [_obj.primary_name, ..._obj.alternate_names],
        handle,
        to
      )
      ;[_obj.primary_name] = names
      _obj.alternate_names = names.slice(1)
      return _obj
    })
  }

  // for this method, 'handle' is the integer index
  // since names don't have handles!
  delName(data, obj) {
    const {index} = data
    return this._updateObject(obj, 'person', _obj => {
      if (index === 0) {
        if (_obj.alternate_names.length > 0) {
          ;[_obj.primary_name, ..._obj.alternate_names] = _obj.alternate_names
        } else {
          // Gramps requires a primary name, so an otherwise nameless person
          // keeps an empty primary-name object.
          Object.keys(_obj.primary_name)
            .filter(key => key !== 'type')
            .forEach(key => delete _obj.primary_name[key])
        }
      } else if (index === 1) {
        _obj.alternate_names = [..._obj.alternate_names.slice(1)]
      } else if (index > 1) {
        _obj.alternate_names = [
          ..._obj.alternate_names.slice(0, index - 1),
          ..._obj.alternate_names.slice(index),
        ]
      }
      return _obj
    })
  }

  updateName(data, obj) {
    return this._updateObject(obj, 'person', _obj => {
      if (data.index === 0) {
        _obj.primary_name = data.name
      } else if (data.index === 1) {
        _obj.alternate_names = [data.name, ..._obj.alternate_names.slice(1)]
      } else {
        _obj.alternate_names = [
          ..._obj.alternate_names.slice(0, data.index - 1),
          data.name,
          ..._obj.alternate_names.slice(data.index),
        ]
      }
      return _obj
    })
  }

  // add an object to a list of objects
  // e.g. an event reference to the event_ref_list
  addObject(data, obj, objType, prop) {
    return this._updateObject(obj, objType, _obj => {
      _obj[prop] = [..._obj[prop], data]
      return _obj
    })
  }

  // update an object in a list of objects by list index
  updateObjectByIndex(index, data, obj, objType, prop) {
    return this._updateObject(obj, objType, _obj => {
      _obj[prop] = _obj[prop].map((el, i) => {
        if (i === index) {
          return {...el, ...data}
        }
        return el
      })
      return _obj
    })
  }

  // update an event linked to the object of this view
  updateLinkedEvent(event, data) {
    return this._updateObject(event, 'event', _obj => ({..._obj, ...data}))
  }

  // update a media object linked to the object of this view
  updateLinkedMedia(media, data) {
    return this._updateObject(media, 'media', _obj => ({..._obj, ...data}))
  }

  /*
  Add, update or remove a reference to the event of this view. The
  reference is stored on the participating person or family, so this
  fetches and saves that object. See changeParticipantRefs for `change`.
  */
  async changeParticipantRef({objectType, handle, ...change}) {
    // the view may show another event once the fetch returns
    const eventHandle = this._data.handle
    const endpoint = objectTypeToEndpoint[objectType]
    const res = await this.appState.apiGet(`/api/${endpoint}/${handle}`)
    if ('error' in res) {
      fireEvent(this, 'grampsjs:error', {message: res.error})
      return false
    }
    const refList = changeParticipantRefs(
      res.data?.event_ref_list,
      eventHandle,
      change
    )
    if (refList === null) {
      return false
    }
    return this._updateObject(res.data, objectType, _obj => ({
      ..._obj,
      event_ref_list: refList,
    }))
  }

  // add a handle to a list of handle
  // e.g. an note handle to the note_list
  addHandle(handle, obj, objType, prop) {
    return this._updateObject(obj, objType, _obj => {
      _obj[prop] = [..._obj[prop], handle]
      return _obj
    })
  }

  updateProp(obj, objType, objNew, editorDraftPrefix) {
    return this._updateObject(
      obj,
      objType,
      _obj => ({..._obj, ...objNew}),
      editorDraftPrefix
    )
  }

  // move `handle` to index `to`
  async _postObject(obj, objType) {
    const url = `/api/${objectTypeToEndpoint[objType]}/`
    return this.appState.apiPost(url, obj)
  }

  // Resolves to whether the update succeeded, after the object is reloaded
  _updateObject(obj, objType, updateFunc, editorDraftPrefix) {
    const objNew = {_class: capitalize(objType), ...toWritableObject(obj)}
    // Places may carry a stray `type` key that older API versions stored;
    // the API rejects it as an unknown Place key.
    if (objType === 'place') {
      delete objNew.type
    }
    const url = `/api/${objectTypeToEndpoint[objType]}/${obj.handle}`

    return this.appState.apiPut(url, updateFunc(objNew)).then(data => {
      if ('error' in data) {
        fireEvent(this, 'grampsjs:error', {message: data.error})
        return false
      }
      // Clear editor drafts after successful save (if prefix provided)
      if (editorDraftPrefix) {
        clearDraftsWithPrefix(editorDraftPrefix)
      }
      return this._updateData(false).then(() => true)
    })
  }
}
