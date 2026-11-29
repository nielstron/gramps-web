import {
  addMediaRegion,
  endpointToObjectClass,
  normalizeRect,
  objectTypeToEndpoint,
  removeMediaRegion,
  replaceMediaRegion,
} from './util.js'

// People linked to an image, suggested first when linking one of its regions
export function linkedPeople(data) {
  const profiles = data?.profile?.references?.person || []
  return (data?.extended?.backlinks?.person || []).map((person, index) => ({
    object_type: 'person',
    handle: person.handle,
    object: {...person, profile: profiles[index] || person.profile},
  }))
}

// Whether an object references a region of an image
export function hasMediaRegion(obj, mediaHandle) {
  return (obj?.media_list || []).some(
    ref => ref.ref === mediaHandle && ref.rect?.length > 0
  )
}

function objectUrl(objType, objHandle) {
  return `/api/${objectTypeToEndpoint[objType]}/${objHandle}`
}

// Links a region of an image to an object. A reference of the object to the
// whole image takes the region, keeping its position in the media list and
// its citations, notes and privacy; otherwise the region is added as another
// reference. A region linked to another object before is then unlinked from
// it. With onlyIfUnannotated, only an object that references the image but
// none of its regions is changed.
export async function linkRegion(
  appState,
  {
    objHandle,
    objType,
    mediaHandle,
    rect,
    oldHandle,
    oldType,
    oldRect,
    onlyIfUnannotated = false,
  }
) {
  if (oldHandle === objHandle && oldType === objType) {
    // the region is linked to this object already
    return {data: null}
  }
  const normalized = normalizeRect(rect)
  if (!normalized) return {error: 'Invalid region coordinates'}
  const url = objectUrl(objType, objHandle)
  const response = await appState.apiGet(url)
  if (!('data' in response)) return response
  const obj = response.data
  const mediaList = obj.media_list || []
  if (
    onlyIfUnannotated &&
    (!mediaList.some(ref => ref.ref === mediaHandle) ||
      hasMediaRegion(obj, mediaHandle))
  ) {
    return {data: null}
  }
  const wholeImage = mediaList.findIndex(
    ref => ref.ref === mediaHandle && !(ref.rect?.length > 0)
  )
  const result = await appState.apiPut(url, {
    ...obj,
    _class: endpointToObjectClass[objectTypeToEndpoint[objType]],
    media_list:
      wholeImage === -1
        ? addMediaRegion(mediaList, mediaHandle, normalized)
        : mediaList.map((ref, index) =>
            index === wholeImage ? {...ref, rect: normalized} : ref
          ),
  })
  if (!('data' in result) || !oldHandle) return result
  return unlinkRegion(appState, {
    objHandle: oldHandle,
    objType: oldType,
    mediaHandle,
    rect: oldRect,
  })
}

// Moves a linked region of an image to a new rectangle
export async function updateRegion(
  appState,
  {objHandle, objType, mediaHandle, oldRect, rect}
) {
  const normalized = normalizeRect(rect)
  if (!normalized) return {error: 'Invalid region coordinates'}
  const url = objectUrl(objType, objHandle)
  const response = await appState.apiGet(url)
  if (!('data' in response)) return response
  return appState.apiPut(url, {
    ...response.data,
    media_list: replaceMediaRegion(
      response.data.media_list || [],
      mediaHandle,
      oldRect,
      normalized
    ),
  })
}

// Removes the references of an object to a region of an image
export async function unlinkRegion(
  appState,
  {objHandle, objType, mediaHandle, rect}
) {
  const url = objectUrl(objType, objHandle)
  const response = await appState.apiGet(url)
  if (!('data' in response)) return response
  return appState.apiPut(url, {
    ...response.data,
    media_list: removeMediaRegion(
      response.data.media_list || [],
      mediaHandle,
      rect
    ),
  })
}
