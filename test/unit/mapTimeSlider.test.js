import {describe, it, expect} from 'vitest'
import '../../src/components/GrampsjsMapTimeSlider.js'

describe('map year and span controls', () => {
  it('moves the year without changing the span', () => {
    const el = document.createElement('grampsjs-map-time-slider')
    el.span = 1000
    el.renderRoot = {querySelector: () => ({value: 1750})}
    el._handleInput()
    expect(el.value).toBe(1750)
    expect(el.span).toBe(1000)
  })
})
