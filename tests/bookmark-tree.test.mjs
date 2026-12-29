import test from 'node:test'
import assert from 'node:assert/strict'
import { orderedBookmarks, headingChoices, moveBranches, removeEntry, visibleTree } from '../src/lib/bookmarkTree.ts'

const tree = orderedBookmarks([
  { id: 'A', title: 'Part', kind: 'heading', collapsed: true },
  { id: 'a', title: 'First', parentId: 'A' },
  { id: 'B', title: 'Chapter', kind: 'heading', parentId: 'A' },
  { id: 'b', title: 'Second', note: 'proof', parentId: 'B' },
  { id: 'c', title: 'Third' },
  { id: 'D', title: 'References', kind: 'heading' },
].map((item, order) => ({ ...item, order })))
const ids = items => items.map(item => item.id).join('')

test('filtering temporarily reveals matching descendants and paths under closed headings', () => {
  assert.equal(ids(visibleTree(tree).map(row => row.item)), 'AcD')
  assert.deepEqual(visibleTree(tree, 'PROOF').map(({ item, depth }) => [item.id, depth]), [['A', 0], ['B', 1], ['b', 2]])
  assert.deepEqual(headingChoices(tree, ['B']), [{ id: 'A', path: 'Part' }, { id: 'D', path: 'References' }])
  assert.equal(tree[0].collapsed, true)
})

test('move whole branches once, forbid cycles and reject incompatible targets', () => {
  const moved = moveBranches(tree, ['b', 'A'], 'D')
  assert.equal(ids(moved), 'cDAaBb')
  assert.equal(moved[2].parentId, 'D')
  assert.equal(moved.at(-1).parentId, 'B')
  assert.deepEqual(moved.map(row => row.order), [0, 1, 2, 3, 4, 5])
  for (const invalid of ['a', 'B', 'A', 'missing']) assert.equal(moveBranches(tree, ['A'], invalid), tree)
  assert.equal(moveBranches(tree, ['B'], 'A', 'b'), tree)
  assert.equal(moveBranches(tree, ['B'], undefined, 'a'), tree)
  assert.equal(ids(moveBranches(tree, ['D'], undefined, 'A')), 'DAaBbc')
  assert.equal(ids(tree), 'AaBbcD')
})

test('moving a selection preserves reading order and opens its ancestors', () => {
  const moved = moveBranches(tree, ['c', 'a'], 'B', 'b')
  assert.equal(ids(moved), 'ABacbD')
  assert.equal(moved[0].collapsed, false)
  assert.deepEqual(moved.slice(2, 5).map(item => item.parentId), ['B', 'B', 'B'])
  const lifted = removeEntry(moved, 'B')
  assert.equal(ids(lifted), 'AacbD')
  assert.deepEqual(lifted.slice(1, 4).map(item => item.parentId), ['A', 'A', 'A'])
  assert.equal(ids(orderedBookmarks([...lifted].reverse())), 'AacbD')
})
