/*
Component showing the relationship string for two people by handle
*/

import {css, html} from 'lit'
import {GrampsjsConnectedComponent} from './GrampsjsConnectedComponent.js'
import {apiVersionAtLeast} from '../util.js'

// The chains of family links between two people are available from Gramps
// Web API 3.26 on
export function supportsRelationPaths(dbInfo) {
  return apiVersionAtLeast(dbInfo, 3, 26)
}

// The generations searched for a common ancestor. From Gramps Web API 3.27
// on, the search reads only the ancestors it needs, so it stays fast up to
// 99 generations.
export function relationDepth(dbInfo) {
  return apiVersionAtLeast(dbInfo, 3, 27) ? 99 : 20
}

// The relationship of the last person on the first chain that has one, such
// as "sister-in-law", or '' if no chain has one. Chains run shortest first.
export function connectionLabel(paths) {
  for (const path of paths ?? []) {
    const label = path.steps?.at(-1)?.relationship_string
    if (label) {
      return label
    }
  }
  return ''
}

// The relationship and number of links of the first chain that goes through
// a marriage and has a relationship, such as {label: 'father-in-law',
// links: 2}, or null if no chain does
export function marriageConnection(paths) {
  for (const path of paths ?? []) {
    const steps = path.steps ?? []
    const label = steps.at(-1)?.relationship_string
    if (label && steps.some(step => step.link === 'spouse')) {
      return {label, links: steps.length - 1}
    }
  }
  return null
}

// The number of parent and child links between two blood relatives, or null
// if they are not blood relatives
export function bloodDistance(data) {
  const origin = data?.distance_common_origin
  const other = data?.distance_common_other
  if (!data?.relationship_string || !(origin >= 0) || !(other >= 0)) {
    return null
  }
  return origin + other
}

// The relationships to show, closest first. A relationship through a
// marriage comes first only if its chain is shorter than the blood
// relationship.
export function orderRelationships(blood, distance, marriage) {
  if (!marriage || marriage.label === blood) {
    return [blood]
  }
  if (marriage.links < distance) {
    return [marriage.label, blood]
  }
  return [blood, marriage.label]
}

const DISTANT_NAMED_GENERATION = 25

export function formatDistantGermanLinealRelationship(data, sex = 'U') {
  const distanceHome = data?.distance_common_origin
  const distanceOther = data?.distance_common_other
  const directDistance =
    distanceOther === 0 ? distanceHome : distanceHome === 0 ? distanceOther : 0
  if (directDistance <= DISTANT_NAMED_GENERATION) return null

  const prefix = `Ur${'ur'.repeat(directDistance - 3)}`
  if (distanceOther === 0) {
    return `${prefix}${
      {M: 'großvater', F: 'großmutter'}[sex] || 'großelternteil'
    }`
  }
  return `${prefix}${{M: 'enkel', F: 'enkelin'}[sex] || 'enkelkind'}`
}

export class GrampsjsPersonRelationship extends GrampsjsConnectedComponent {
  static get styles() {
    return [
      super.styles,
      css`
        .other {
          color: var(--grampsjs-body-font-color-60);
        }
      `,
    ]
  }

  static get properties() {
    return {
      person1: {type: String},
      person2: {type: String},
      person2Sex: {type: String},
      relationshipData: {type: Object},
    }
  }

  constructor() {
    super()
    this.person1 = ''
    this.person2 = ''
    this.person2Sex = 'U'
    this.relationshipData = undefined
  }

  getUrl() {
    // the relationship may already have been loaded with the person
    if (this.relationshipData !== undefined) return ''
    return `/api/relations/${this.person1}/${
      this.person2
    }?depth=${relationDepth(this.appState?.dbInfo)}&locale=${
      this.appState.i18n.lang || 'en'
    }`
  }

  async _updateGetData(url) {
    await super._updateGetData(url)
    const data = await this._withMarriageRelationship(
      this._data?.data,
      () => this.getUrl() === url
    )
    if (data) {
      this._data = {data}
    }
  }

  // A relationship loaded with the person is completed the same way as one
  // loaded here
  willUpdate(changed) {
    super.willUpdate?.(changed)
    const source = this.relationshipData
    if (source === undefined || !this.appState) {
      return
    }
    const key = this._preloadedKey
    if (
      key?.source === source &&
      key.person1 === this.person1 &&
      key.person2 === this.person2
    ) {
      return
    }
    const current = {source, person1: this.person1, person2: this.person2}
    this._preloadedKey = current
    this._preloadedData = undefined
    this._withMarriageRelationship(
      source,
      () => this._preloadedKey === current
    ).then(data => {
      if (data && this._preloadedKey === current) {
        this._preloadedData = data
        this.requestUpdate()
      }
    })
  }

  // Without a blood relationship, the people may still be related through
  // a marriage, such as a sister-in-law. A distant blood relative may also
  // be related more closely through a marriage, such as a father-in-law
  // who is also a fifteenth cousin: then both are shown, closest first.
  // Returns the completed relationship, or null if there is nothing to add
  // or the people changed in the meantime.
  async _withMarriageRelationship(relation, isCurrent) {
    if (
      !isCurrent() ||
      this.person1 === this.person2 ||
      relation?.relationship_string === undefined ||
      !supportsRelationPaths(this.appState?.dbInfo)
    ) {
      return null
    }
    const blood = relation.relationship_string
    const distance = bloodDistance(relation)
    // a chain through a marriage has at least two links, so it cannot be
    // closer than a parent, sibling or grandparent
    if (blood !== '' && !(distance > 2)) {
      return null
    }
    const data = await this.appState.apiGet(
      `/api/relations/${this.person1}/${this.person2}/paths?max=5&locale=${
        this.appState.i18n.lang || 'en'
      }`
    )
    // the people may have changed while the chains were loading
    if (!isCurrent()) {
      return null
    }
    if (blood === '') {
      const label = connectionLabel(data?.data)
      return label ? {...relation, relationship_string: label} : null
    }
    const [first, second] = orderRelationships(
      blood,
      distance,
      marriageConnection(data?.data)
    )
    if (!second) {
      return null
    }
    return {
      ...relation,
      relationship_string: first,
      other_relationship_string: second,
      blood_relationship_string: blood,
    }
  }

  // eslint-disable-next-line class-methods-use-this
  renderLoading() {
    return html`<span class="skeleton" style="width:7em;">&nbsp;</span>`
  }

  renderContent() {
    const data =
      this.relationshipData !== undefined
        ? this._preloadedData ?? this.relationshipData
        : this._data?.data
    const relation = data?.relationship_string
    const distantGermanRelation = this.appState.i18n.lang?.startsWith('de')
      ? formatDistantGermanLinealRelationship(data, this.person2Sex)
      : null
    if (this.person1 === this.person2) {
      return html`${this._('self')}`
    }
    if (relation === undefined) {
      return html`&nbsp;`
    }
    // the distant German name replaces the blood relationship only, not one
    // through a marriage shown next to it
    const bloodLabel = data.blood_relationship_string ?? relation
    const label = value =>
      distantGermanRelation && value === bloodLabel
        ? distantGermanRelation
        : value
    if (relation === '' && !distantGermanRelation) {
      return html`${this._('Not Related')}`
    }
    const other = data.other_relationship_string
    if (other) {
      return html`${label(relation)}
        <div class="other">${label(other)}</div>`
    }
    return html`${label(relation)}`
  }

  render() {
    if (this.relationshipData !== undefined) return this.renderContent()
    return super.render()
  }
}

window.customElements.define(
  'grampsjs-person-relationship',
  GrampsjsPersonRelationship
)
