import assert from 'node:assert/strict';
import { createEditorNavigation } from '../src/core/editor-navigation.ts';

const navigation = createEditorNavigation();
assert.equal(navigation.tab, 'studio');
assert.equal(navigation.pane, 'notes');
assert.equal(navigation.bar, 0);
assert.equal(navigation.scope, 'all');
assert.equal(navigation.panelState, 'both');

navigation.tab = 'library';
navigation.pane = 'fx';
navigation.bar = 12;
navigation.scope = 'track';
navigation.panelState = 'bottom';
assert.deepEqual(
  [navigation.tab, navigation.pane, navigation.bar, navigation.scope, navigation.panelState],
  ['library', 'fx', 12, 'track', 'bottom'],
);

navigation.update({ tab: 'projects', bar: 3, panelState: 'top' });
assert.deepEqual(
  [navigation.tab, navigation.pane, navigation.bar, navigation.scope, navigation.panelState],
  ['projects', 'fx', 3, 'track', 'top'],
);

console.log('PASS editor navigation');
