export const TREE_VIEWS = [
  'ancestor',
  'descendant',
  'hourglass',
  'relationship',
  'fan',
  'connection',
]

export const DEFAULT_TREE_VIEW = 'relationship'
export const DEFAULT_TREE_DEPTH = 10

export function getTreeViewTabIndex(view) {
  const index = TREE_VIEWS.indexOf(view)
  if (index !== -1) {
    return index
  }
  return TREE_VIEWS.indexOf(DEFAULT_TREE_VIEW)
}

export function getTreeViewForTab(index) {
  return TREE_VIEWS[index] ?? DEFAULT_TREE_VIEW
}

export function normalizeTreeView(view) {
  return TREE_VIEWS.includes(view) ? view : DEFAULT_TREE_VIEW
}

// The app path of the tree view showing `grampsId` in `chart`, without the
// person when there is none. The path of the connection graph also has the
// person `targetGrampsId` that `grampsId` is connected to, if any.
export function treeViewPath(chart, grampsId, targetGrampsId = '') {
  const target = chart === 'connection' && grampsId ? targetGrampsId : ''
  return ['tree', chart, grampsId, target].filter(Boolean).join('/')
}

// The app path of `treeViewPath` for `view`, or for the default view if
// `view` is unknown
export function getTreePath(view, grampsId, targetGrampsId = '') {
  return treeViewPath(normalizeTreeView(view), grampsId, targetGrampsId)
}
