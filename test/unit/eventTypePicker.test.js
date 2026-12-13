import {describe, expect, it} from 'vitest'
import '../../src/components/GrampsjsFormSelectType.js'

describe('event type picker', () => {
  it('omits Number of Marriages without removing attributes', () => {
    const picker = document.createElement('grampsjs-form-select-type')
    picker.typeName = 'event_types'
    // the picker loads its types itself; set them as if loaded
    picker._types = {default: {event_types: ['Birth', 'Number of Marriages']}}
    expect(picker.getTypes()).toEqual(['Birth'])
    picker.typeName = 'person_attribute_types'
    picker._types = {default: {person_attribute_types: ['Number of Marriages']}}
    expect(picker.getTypes()).toEqual(['Number of Marriages'])
  })
})
