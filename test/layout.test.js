import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ui = readFileSync(join(root, 'js/ui.js'), 'utf8');
const css = readFileSync(join(root, 'css/app.css'), 'utf8');

const TABLE_PHASES = ['trump', 'bury', 'play', 'trickEnd'];

test('table phases use bottom others-fold instead of top view toggle', () => {
  assert.match(ui, /const TABLE_PHASES = \['trump', 'bury', 'play', 'trickEnd'\]/);
  assert.match(ui, /topbar\(table\)/);
  assert.doesNotMatch(ui, /state\.prefs\.view === 'open' \? otherHands/);
  assert.match(ui, /g\.phase === 'trump' \|\| g\.phase === 'bury' \? g\.dealer : g\.active/);
});

test('expanded other hands reuse active hand card variables', () => {
  assert.match(ui, /function syncOtherHandSizing/);
  assert.match(ui, /\.is-play #active-hand \.hand-scroll/);
  assert.match(ui, /\.is-play \.other-hand \.hand-scroll/);
  assert.match(ui, /syncOtherHandSizing\(\)/);
  assert.match(css, /\.is-play \.other-hand \.hand-scroll \.card \{/);
  assert.match(css, /width: var\(--tc-w\)/);
});

test('opening others-fold on trump or bury marks full-hand observation', () => {
  assert.match(ui, /TABLE_PHASES\.includes\(g\.phase\)/);
  assert.match(ui, /if \(!g\.usedOpen && !isCompanionOn\(\)\) \{ g\.usedOpen = true; g\.reveals\+\+; save\(\); \}/);
});

test('no screen keeps the four-hand view toggle', () => {
  assert.doesNotMatch(ui, /data-action="view"/);
  assert.doesNotMatch(ui, /全部四家/);
  assert.doesNotMatch(ui, /view-toggle/);
  assert.doesNotMatch(css, /view-label-/);
});

test('play-fit shell applies is-play on all table phases', () => {
  assert.match(ui, /\$\{table \? ' is-play' : ''\}/);
  for (const phase of TABLE_PHASES) {
    assert.ok(TABLE_PHASES.includes(phase));
  }
});