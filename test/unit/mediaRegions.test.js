import {describe, it, expect, vi} from 'vitest'

import {GrampsjsFaceAnnotations} from '../../src/components/GrampsjsFaceAnnotations.js'
import '../../src/components/GrampsjsRectContainer.js'

function deferred() {
  let resolvePromise
  const promise = new Promise(resolve => {
    resolvePromise = resolve
  })
  return {promise, resolve: resolvePromise}
}

const flushPromises = () => new Promise(resolve => setTimeout(resolve, 0))

function modifyEndEvent(original, rect) {
  return {detail: {rect, original}, stopPropagation: vi.fn()}
}

describe('GrampsjsFaceAnnotations region updates', () => {
  it('saves a region update only after the previous one', async () => {
    const el = new GrampsjsFaceAnnotations()
    let stored = [{ref: 'M1', rect: [0, 0, 10, 10]}]
    const first = deferred()
    let gets = 0
    const apiGet = vi.fn(() => {
      gets += 1
      const response = {data: {handle: 'P1', media_list: stored}}
      return gets === 1
        ? first.promise.then(() => response)
        : Promise.resolve(response)
    })
    el.appState = {
      i18n: {lang: 'en', strings: {}},
      apiGet,
      apiPut: vi.fn((url, obj) => {
        stored = obj.media_list
        return Promise.resolve({data: []})
      }),
    }
    el.data = {handle: 'M1'}
    el.selected = {
      rect: [0, 0, 10, 10],
      origRect: [0, 0, 10, 10],
      handle: 'P1',
      type: 'person',
    }

    el._handleModifyRectEnd(modifyEndEvent([0, 0, 10, 10], [5, 5, 15, 15]))
    el._handleModifyRectEnd(modifyEndEvent([5, 5, 15, 15], [8, 8, 18, 18]))
    await flushPromises()
    expect(apiGet).toHaveBeenCalledTimes(1)
    expect(el.saving).toBe(true)

    first.resolve()
    await flushPromises()
    expect(apiGet).toHaveBeenCalledTimes(2)
    expect(stored).to.deep.equal([{ref: 'M1', rect: [8, 8, 18, 18]}])
    expect(el.saving).toBe(false)
  })
})

describe('GrampsjsRectContainer drawing', () => {
  // A container that is never attached to the document; the pointer
  // position is given in percent of the image directly
  function makeContainer() {
    const container = document.createElement('grampsjs-rect-container')
    const events = []
    container.addEventListener('rect:draw', e => events.push(e.detail.rect))
    container._drag = {
      handle: 'draw',
      start: [10, 10],
      rect: null,
      pointerId: 1,
      current: null,
    }
    const moveTo = coords => {
      container._getRelativeCoords = () => coords
      container._handleMove({pointerId: 1})
    }
    return {container, events, moveTo}
  }

  it('clears the drawn region when it shrinks back to zero size', () => {
    const {container, events, moveTo} = makeContainer()
    moveTo([30, 30])
    moveTo([10, 30])
    expect(events).to.deep.equal([[10, 10, 30, 30], null])
    expect(container._drag.current).to.equal(null)
  })

  it('does not fire again while the drawn region stays at zero size', () => {
    const {events, moveTo} = makeContainer()
    moveTo([10, 30])
    moveTo([30, 10])
    expect(events).to.deep.equal([])
  })
})
