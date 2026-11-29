import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
eval(readFileSync(join(root, 'js/engine.js'), 'utf8'));

const T = globalThis.Tractor;
if (!T?.deal || !T?.chooseTrump) {
  console.error('Tractor API missing');
  process.exit(1);
}

const game = T.deal(T.shuffled(() => 0.42), 0, 2);
T.chooseTrump(game, 1);
if (game.phase !== 'bury' || game.ctx.trump !== 1) {
  console.error('smoke failed', game.phase, game.ctx);
  process.exit(1);
}
console.log('ok');
