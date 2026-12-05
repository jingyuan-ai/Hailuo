import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ui = readFileSync(join(root, 'js/ui.js'), 'utf8');

test('companion mode shows play button on human turn even when human is not dealer', () => {
  assert.doesNotMatch(ui, /!choosing\s*&&\s*!dealerAi\s*&&\s*!aiTurn/);
  assert.match(ui, /!choosing\s*&&\s*!\(burying\s*&&\s*dealerAi\)\s*&&\s*!aiTurn/);
});

test('companion mode keeps AI-driven trump and bury when human is not dealer', () => {
  assert.match(ui, /choosing\s*&&\s*!dealerAi/);
  assert.match(ui, /const dealerAi = isCompanionOn\(\) && !isHumanSeat\(g\.dealer\);/);
  assert.match(ui, /const aiTurn = isCompanionOn\(\) && !isHumanSeat\(g\.active\);/);
});
