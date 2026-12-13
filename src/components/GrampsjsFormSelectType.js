/*
Element for selecting a Gramps type
*/

import {css, html, LitElement} from 'lit'
import '@material/web/select/filled-select.js'
import '@material/web/select/select-option.js'
import '@material/web/textfield/filled-text-field.js'
import {sharedStyles} from '../SharedStyles.js'
import {GrampsjsAppStateMixin} from '../mixins/GrampsjsAppStateMixin.js'
import {groupEventTypes} from '../util/eventTypeGroups.js'
import {getGrampsTypes, grampsTypesKey} from '../grampsTypes.js'
import {fireEvent} from '../util.js'

class GrampsjsFormSelectType extends GrampsjsAppStateMixin(LitElement) {
  static get styles() {
    return [
      sharedStyles,
      css`
        .hide {
          display: none;
        }
        md-select-option.type-group {
          --md-list-item-bottom-space: 4px;
          --md-list-item-disabled-opacity: 1;
          --md-list-item-label-text-color: var(--md-sys-color-primary);
          --md-list-item-label-text-size: 0.8rem;
          --md-list-item-label-text-weight: 600;
          --md-list-item-one-line-container-height: 36px;
          --md-list-item-top-space: 8px;
          border-top: 1px solid var(--md-sys-color-outline-variant);
        }
      `,
    ]
  }

  static get properties() {
    return {
      disabled: {type: Boolean},
      nocustom: {type: Boolean},
      noheading: {type: Boolean},
      required: {type: Boolean},
      excludedTypes: {type: Array},
      defaultValue: {type: String},
      heading: {type: String},
      label: {type: String},
      typeName: {type: String},
      typeNameCustom: {type: String},
      value: {type: String},
      _hasCustomType: {type: Boolean},
      _touched: {type: Boolean},
      _types: {state: true},
    }
  }

  constructor() {
    super()
    this.disabled = false
    this.nocustom = false
    this.noheading = false
    this.required = false
    this.excludedTypes = []
    this.defaultValue = 'General'
    this.heading = ''
    this.label = ''
    this.typeName = ''
    this.typeNameCustom = ''
    this.value = ''
    this._hasCustomType = false
    this._touched = false
    // null while loading
    this._types = null
  }

  // the key the types were requested under, see grampsTypesKey
  #typesKey = null

  #typesFailed = false

  // Views that are not shown don't update, so this runs when the select is
  // shown again: it loads the types again if the data changed meanwhile, or
  // if the last attempt failed.
  willUpdate(changed) {
    super.willUpdate(changed)
    if (!this.appState) return
    const key = grampsTypesKey(this.appState)
    if (
      key !== this.#typesKey ||
      (this.#typesFailed && changed.has('appState'))
    ) {
      this.#loadTypes(key)
    }
  }

  async #loadTypes(key) {
    this.#typesKey = key
    this.#typesFailed = false
    const res = await getGrampsTypes(this.appState)
    // a later request has taken over
    if (key !== this.#typesKey) return
    if ('data' in res) {
      this._types = res.data || {}
    } else {
      this.#typesFailed = true
      this._types = this._types ?? {}
      fireEvent(this, 'grampsjs:error', {message: res.error})
    }
  }

  // Whether the value is still to be set to the default: initially and after
  // a reset, until the user chooses a value. Types loaded again while the
  // form is open must not overwrite the user's input.
  #defaultPending = true

  reset() {
    this._hasCustomType = false
    this._touched = false
    this.value = ''
    // the default is set in the next update, after the form has reset its
    // data, which would otherwise overwrite it
    this.#defaultPending = true
    this.requestUpdate()
  }

  updated() {
    if (this.#defaultPending) {
      this.#applyDefault()
    }
  }

  // Waits for types that contain the default, e.g. after a failed load
  #applyDefault() {
    if (this._types === null || this._hasCustomType) return
    const types = this.getTypes()
    if (types.includes(this.value)) {
      this.#defaultPending = false
    } else if (types.includes(this.defaultValue)) {
      this.#defaultPending = false
      this.#setValue(this.defaultValue)
    }
  }

  isValid() {
    return !this.required || this.value
  }

  render() {
    return html`
      ${this.noheading ? '' : this.#renderHeading()}
      <p>
        ${this._types === null ? this.#renderLoading() : this.#renderInputs()}
        ${this.nocustom ? '' : this.#renderCustomSwitch()}
      </p>
    `
  }

  #renderHeading() {
    return html`<h4 class="label">${this.heading || this._('Type')}</h4>`
  }

  #renderLoading() {
    return html`
      <md-filled-select
        style="width:100%"
        label="${this._('Loading items...')}"
        disabled
      ></md-filled-select>
    `
  }

  #renderInputs() {
    return html`
      ${!this._hasCustomType
        ? html`
            <md-filled-select
              style="width:100%"
              ?disabled="${this.disabled}"
              ?error="${this.#error}"
              error-text="${this._('This field is mandatory')}"
              @change="${this.#handleSelectChange}"
              @closing="${this.#handleSelectClosing}"
              label="${this.label}"
              .value="${this.value}"
              id="select-type"
            >
              <md-select-option value="">
                <div slot="headline"></div>
              </md-select-option>
              ${this.#renderTypeOptions()}
            </md-filled-select>
          `
        : html`
            <md-filled-text-field
              style="width:100%"
              ?disabled="${this.disabled}"
              ?error="${this.#error}"
              error-text="${this._('This field is mandatory')}"
              @input="${this.#handleTextFieldInput}"
              @blur="${this.#handleTextFieldBlur}"
              label="${this.label} ${this._('Custom')}"
              .value="${this.value}"
              id="custom-type"
            >
            </md-filled-text-field>
          `}
    `
  }

  #renderTypeOptions() {
    if (this.typeName !== 'event_types') {
      return this.getTypes().map(type => this.#renderTypeOption(type))
    }

    return this.#getEventTypeGroups().map(
      group => html`
        <md-select-option
          class="type-group"
          value="__event_type_group_${group.label}"
          disabled
        >
          <div slot="headline">${this._(group.label)}</div>
        </md-select-option>
        ${group.types.map(type => this.#renderTypeOption(type))}
      `
    )
  }

  #renderTypeOption(type) {
    return html`
      <md-select-option value="${type}">
        <div slot="headline">${this._(type)}</div>
      </md-select-option>
    `
  }

  #getEventTypeGroups() {
    const {defaultTypes, customTypes} = this.#getTypesByOrigin()
    return groupEventTypes(
      defaultTypes,
      customTypes,
      type => this._(type),
      this.appState.i18n.lang || 'en'
    )
  }

  #renderCustomSwitch() {
    return html`
      <md-text-button
        style="margin-top: 4px;"
        id="button-switch-type"
        @click="${this.#toggleCustomType}"
        ?disabled="${this.disabled || this._types === null}"
      >
        ${this._hasCustomType
          ? this._('Switch to default type')
          : this._('Add custom type')}
      </md-text-button>
    `
  }

  getTypes() {
    const {defaultTypes, customTypes} = this.#getTypesByOrigin()
    return defaultTypes.concat(customTypes)
  }

  #getTypesByOrigin() {
    const types = this._types
    const defaultTypesAll = types?.default || {}
    const customTypesAll = types?.custom || {}
    const defaultTypesUnfiltered =
      this.typeName in defaultTypesAll ? defaultTypesAll[this.typeName] : []
    const defaultTypes = defaultTypesUnfiltered.filter(
      type => this.typeName !== 'event_types' || type !== 'Number of Marriages'
    )
    const customTypes =
      this.typeNameCustom || this.typeName in customTypesAll
        ? customTypesAll[this.typeNameCustom || this.typeName]
        : []
    const notExcluded = type => !this.excludedTypes.includes(type)
    return {
      defaultTypes: defaultTypes.filter(notExcluded),
      customTypes: customTypes.filter(notExcluded),
    }
  }

  #toggleCustomType() {
    this.#defaultPending = false
    this._hasCustomType = !this._hasCustomType
    if (this._hasCustomType) {
      this._touched = false
    }
    this.#setValue('')
  }

  #handleSelectChange(e) {
    this.#defaultPending = false
    this.#setValue(e.target.value)
  }

  #handleSelectClosing() {
    this._touched = true
  }

  #handleTextFieldInput(e) {
    this.#defaultPending = false
    this.#setValue(e.target.value)
  }

  #handleTextFieldBlur() {
    this._touched = true
  }

  #setValue(value) {
    this.value = value
    this.dispatchEvent(
      new CustomEvent('formdata:changed', {
        bubbles: true,
        composed: true,
        detail: {data: value},
      })
    )
  }

  get #error() {
    return this._touched && !this.isValid()
  }
}

window.customElements.define(
  'grampsjs-form-select-type',
  GrampsjsFormSelectType
)
