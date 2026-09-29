import {Graphviz} from '@hpcc-js/wasm'

// Graphviz establishes generations and horizontal order. Every person is
// represented by exactly one node; families are junctions connecting person
// nodes rather than clusters containing copies of them.

export const relationshipLayoutDefaults = {
  boxWidth: 190,
  boxHeight: 90,
  familyArcDepth: 24,
}

function childRelation(family, childHandle, parents) {
  const childRef = (family.child_ref_list ?? []).find(
    ref => ref.ref === childHandle
  )
  const relations = parents.map(parent =>
    parent === family.father_handle ? childRef?.frel : childRef?.mrel
  )
  return relations.find(relation => relation && relation !== 'Birth') ?? 'Birth'
}

// Returns a model with one entry per person and family. A family junction is
// used when both partners are present; with one known parent, child links start
// at that parent directly.
export function relationshipModel(graph) {
  const people = graph.people()
  const known = handle => Boolean(handle) && graph.person(handle) !== undefined
  const families = new Map()
  const edges = new Map()

  const addFamily = family => {
    if (!family?.handle || families.has(family.handle)) return
    const parents = [family.father_handle, family.mother_handle].filter(known)
    if (parents.length > 0) {
      families.set(family.handle, {key: family.handle, family, parents})
    }
  }

  for (const person of people) {
    for (const family of graph.partnerFamilies(person.handle)) addFamily(family)
    for (const family of graph.parentFamilies(person.handle)) addFamily(family)
  }

  for (const person of people) {
    for (const family of graph.parentFamilies(person.handle)) {
      const parents = [family.father_handle, family.mother_handle].filter(known)
      if (parents.length === 0) continue
      edges.set(`${family.handle}__${person.handle}`, {
        familyKey: family.handle,
        fromPerson: parents.length === 1 ? parents[0] : undefined,
        toPerson: person.handle,
        kind: 'child',
        relation: childRelation(family, person.handle, parents),
      })
    }
  }

  return {
    people: people.map(person => person.handle),
    families: [...families.values()],
    edges: [...edges.values()],
  }
}

const personNodeName = handle => `person_${handle}`
const familyNodeName = handle => `family_${handle}`

// Family junctions share the partners' rank. Invisible edges pull the junction
// between its partners. Only family-to-child (or single-parent-to-child) edges
// constrain generations.
export function relationshipDot(
  model,
  {boxWidth, boxHeight} = relationshipLayoutDefaults
) {
  const statements = model.people.map(
    handle =>
      `"${personNodeName(
        handle
      )}" [margin=0.25 shape="none" fixedsize=true width=${
        boxWidth / 66
      } height=${boxHeight / 66 - 0.3} label=<->]`
  )

  for (const {key, parents} of model.families) {
    if (parents.length !== 2) continue
    const family = familyNodeName(key)
    statements.push(
      `"${family}" [shape=point fixedsize=true width=0 height=0 label="" style=invis]`,
      `{rank=same; "${personNodeName(
        parents[0]
      )}"; "${family}"; "${personNodeName(parents[1])}"}`,
      `"${personNodeName(
        parents[0]
      )}" -> "${family}" [style=invis constraint=false weight=100]`,
      `"${personNodeName(
        parents[1]
      )}" -> "${family}" [style=invis constraint=false weight=100]`
    )
  }

  for (const edge of model.edges) {
    const source =
      edge.fromPerson === undefined
        ? familyNodeName(edge.familyKey)
        : personNodeName(edge.fromPerson)
    statements.push(
      `"${source}" -> "${personNodeName(
        edge.toPerson
      )}" [label="" arrowhead=none color="#555" weight=100]`
    )
  }

  return `digraph gramps {ranksep=2.8 labelloc="t" charset="UTF-8" pad=2 splines=polyline nslimit=2.0 nodesep=0.35 ${statements.join(
    ' '
  )}}`
}

function graphvizCentres(output) {
  return new Map(
    (output.objects ?? [])
      .filter(object => object.pos)
      .map(object => {
        const [x, y] = object.pos.split(',').map(Number)
        return [object.name, [x, -y]]
      })
  )
}

function graphvizRoutes(output) {
  const names = (output.objects ?? []).map(object => object.name)
  return new Map(
    (output.edges ?? []).map(edge => [
      `${names[edge.tail]}->${names[edge.head]}`,
      (edge.pos ?? '')
        .split(' ')
        .filter(token => token && !/^[se],/.test(token))
        .map(token => {
          const [x, y] = token.split(',').map(Number)
          return [x, -y]
        }),
    ])
  )
}

function readLayout(
  output,
  model,
  graph,
  rootHandle,
  {boxWidth, boxHeight, familyArcDepth}
) {
  const centres = graphvizCentres(output)
  const routes = graphvizRoutes(output)
  const people = new Map()
  const nodes = model.people.map(handle => {
    const [x, y] = centres.get(personNodeName(handle))
    const node = {
      key: `person:${handle}`,
      kind: 'person',
      handle,
      person: graph.person(handle),
      x,
      y,
    }
    people.set(handle, node)
    return node
  })

  const families = new Map()
  for (const item of model.families) {
    if (item.parents.length !== 2) continue
    const parents = item.parents.map(handle => people.get(handle))
    const node = {
      key: `family:${item.key}`,
      kind: 'family',
      family: item.family,
      markerAtNode: true,
      x: (parents[0].x + parents[1].x) / 2,
      y:
        Math.max(...parents.map(parent => parent.y)) +
        boxHeight / 2 +
        familyArcDepth,
    }
    families.set(item.key, node)
    nodes.push(node)
  }

  const links = []
  for (const item of model.families) {
    const target = families.get(item.key)
    if (!target) continue
    for (const handle of item.parents) {
      const source = people.get(handle)
      links.push({
        key: `partner:${item.key}:${handle}`,
        kind: 'partner',
        source,
        target,
        points: [
          [source.x, source.y],
          [target.x, target.y],
        ],
      })
    }
  }

  for (const edge of model.edges) {
    const source =
      edge.fromPerson === undefined
        ? families.get(edge.familyKey)
        : people.get(edge.fromPerson)
    const target = people.get(edge.toPerson)
    const sourceName =
      edge.fromPerson === undefined
        ? familyNodeName(edge.familyKey)
        : personNodeName(edge.fromPerson)
    const targetName = personNodeName(edge.toPerson)
    const points = routes.get(`${sourceName}->${targetName}`) ?? [
      [source.x, source.y],
      [target.x, target.y],
    ]
    if (source.kind === 'family') points[0] = [source.x, source.y]
    links.push({
      key: `child:${edge.familyKey}:${edge.toPerson}`,
      kind: edge.kind,
      relation: edge.relation,
      source,
      target,
      points,
    })
  }

  const root = people.get(rootHandle)
  const [originX, originY] = root ? [root.x, root.y] : [0, 0]
  for (const node of nodes) {
    node.x -= originX
    node.y -= originY
  }
  for (const link of links) {
    link.points = link.points.map(([x, y]) => [x - originX, y - originY])
  }

  const [x0, y0, x1, y1] = (output.bb ?? '0,0,0,0').split(',').map(Number)
  return {
    nodes,
    links,
    bounds: {
      xMin: Math.min(x0 - originX, ...nodes.map(node => node.x - boxWidth / 2)),
      xMax: Math.max(x1 - originX, ...nodes.map(node => node.x + boxWidth / 2)),
      yMin: Math.min(
        -y1 - originY,
        ...nodes.map(node => node.y - boxHeight / 2)
      ),
      yMax: Math.max(
        -y0 - originY,
        ...nodes.map(node => node.y + boxHeight / 2)
      ),
    },
    root,
  }
}

let graphvizLoading

export async function layoutRelationships(graph, rootHandle, options = {}) {
  const settings = {...relationshipLayoutDefaults, ...options}
  const model = relationshipModel(graph)
  const dot = relationshipDot(model, settings)
  graphvizLoading ??= Graphviz.load().catch(error => {
    graphvizLoading = undefined
    throw error
  })
  const graphviz = await graphvizLoading
  const output = JSON.parse(graphviz.layout(dot, 'json', 'dot'))
  return readLayout(output, model, graph, rootHandle, settings)
}
