import {html} from 'lit'

import {GrampsjsViewNewObject} from './GrampsjsViewNewObject.js'
import {GrampsjsNewSourceMixin} from '../mixins/GrampsjsNewSourceMixin.js'

export class GrampsjsViewNewSource extends GrampsjsNewSourceMixin(
  GrampsjsViewNewObject
) {
  constructor() {
    super()
    this.postUrl = '/api/sources/'
    this.itemPath = 'source'
    this.objClass = 'Source'
    this.allowNewMedia = true
  }

  renderContent() {
    return html`
      <h2>${this._('New Source')}</h2>
      ${this.renderForm()} ${this.renderButtons()}
    `
  }

  _applyPickerPrefill(query) {
    const title = query.trim()
    if (!title) return
    this.data = {...this.data, title}
    // the title field of the form does not follow `data`, so fill it in once
    // it is rendered
    this.updateComplete.then(() => {
      const field = this.renderRoot.querySelector('#source-name')
      if (field) {
        field.value = title
      }
      this.checkFormValidity()
    })
  }
}

window.customElements.define('grampsjs-view-new-source', GrampsjsViewNewSource)
