// world.js — builds the seeded pass: nine connected regions in a 3x3 climb,
// one quest, one true clue, and gear placed so danger has a key.
import { makeRng } from './rng.js';

export const W = 23, H = 15;
export const REGION_NAMES = [
  'Trailhead Pines', 'Goat Ledge', 'Rope Bridge Ruin',
  'Wolf Hollow', 'Lantern Shrine', 'The Chasm Teeth',
  'Crow Roost', 'Lightless Gallery', 'Summit of the Call',
];
export const QUESTS = [
  { id: 'relic', name: 'RECOVER THE RELIC', glyph: 'R', verb: 'Take the Sun Relic from the summit shrine.' },
  { id: 'curse', name: 'BREAK THE CURSE', glyph: 'A', verb: 'Shatter the curse altar at the summit.' },
  { id: 'beast', name: 'DRIVE OUT THE BEAST', glyph: 'B', verb: 'Face the great beast denning at the summit.' },
];
const CLUES = {
  relic: 'Clue: "The relic sleeps where the pass turns dark — carry light, or grope."',
  curse: 'Clue: "The altar drinks the dark. A lantern makes its wardens blink."',
  beast: 'Clue: "The beast fears high ground and a thrown stone. Never meet it on ice."',
};

function blankRegion(rng, idx) {
  const tiles = [];
  for (let y = 0; y < H; y++) {
    const row = [];
    for (let x = 0; x < W; x++) {
      const edge = x === 0 || y === 0 || x === W - 1 || y === H - 1;
      row.push(edge ? '#' : (rng.chance(0.07) ? '#' : '.'));
    }
    tiles.push(row);
  }
  // Scatter terrain that makes position matter.
  const scatter = (glyph, n) => {
    for (let i = 0; i < n; i++) {
      const x = rng.range(2, W - 3), y = rng.range(2, H - 3);
      if (tiles[y][x] === '.') tiles[y][x] = glyph;
    }
  };
  scatter('^', rng.range(3, 6));   // high ground: +1 damage dealt, -1 taken
  scatter('T', rng.range(2, 5));   // pines: cover, block charges
  scatter(',', rng.range(4, 8));   // scree: noisy, enemies notice you sooner
  return { idx, name: REGION_NAMES[idx], tiles, enemies: [], items: [] };
}

function carveDoors(region, idx) {
  const col = idx % 3, row = Math.floor(idx / 3);
  const midX = Math.floor(W / 2), midY = Math.floor(H / 2);
  const doors = {};
  if (col < 2) { region.tiles[midY][W - 1] = '+'; doors.east = { x: W - 1, y: midY, to: idx + 1 }; }
  if (col > 0) { region.tiles[midY][0] = '+'; doors.west = { x: 0, y: midY, to: idx - 1 }; }
  if (row < 2) { region.tiles[H - 1][midX] = '+'; doors.south = { x: midX, y: H - 1, to: idx + 3 }; }
  if (row > 0) { region.tiles[0][midX] = '+'; doors.north = { x: midX, y: 0, to: idx - 3 }; }
  // Keep the lanes to the doors clear so the pass always connects.
  for (let x = 1; x < W - 1; x++) if (region.tiles[midY][x] === '#') region.tiles[midY][x] = '.';
  for (let y = 1; y < H - 1; y++) if (region.tiles[y][midX] === '#') region.tiles[y][midX] = '.';
  region.doors = doors;
}

const ENEMY_KINDS = [
  { glyph: 'g', name: 'cliff goat', hp: 4, dmg: 2, ai: 'charge', note: 'telegraphs a charge in a straight line' },
  { glyph: 'w', name: 'pass wolf', hp: 3, dmg: 2, ai: 'flank', note: 'hits harder beside a packmate' },
  { glyph: 'c', name: 'talon crow', hp: 2, dmg: 1, ai: 'dive', note: 'dives over pines, steals a stone' },
  { glyph: 's', name: 'stone sprite', hp: 5, dmg: 1, ai: 'shove', note: 'shoves you toward drops' },
];

export function buildPass(seed) {
  const rng = makeRng(seed);
  const quest = QUESTS[seed % 3];
  const regions = [];
  for (let i = 0; i < 9; i++) { const r = blankRegion(rng, i); carveDoors(r, i); regions.push(r); }

  // Gear gates: the chasm (region 6) wants the rope from region 3, the dark
  // gallery (region 8) wants the lantern from region 5, summit ice wants the axe.
  const put = (region, glyph, kind, label) => {
    for (let tries = 0; tries < 80; tries++) {
      const x = rng.range(2, W - 3), y = rng.range(2, H - 3);
      if (regions[region].tiles[y][x] === '.') {
        regions[region].items.push({ x, y, glyph, kind, label });
        return;
      }
    }
  };
  put(2, '/', 'rope', 'climbing rope — cross ~ chasms');
  put(4, '!', 'lantern', 'storm lantern — see in the dark gallery');
  put(6, '7', 'axe', 'ice axe — stand firm on summit ice');
  put(1, 'o', 'stones', '+3 throwing stones');
  put(3, 'o', 'stones', '+3 throwing stones');
  put(5, 'p', 'potion', 'pine-resin potion (Q)');
  put(7, 'p', 'potion', 'pine-resin potion (Q)');

  // The chasm teeth: a band of drops across region 6 (index 5).
  for (let y = 1; y < H - 1; y++) {
    if (y !== Math.floor(H / 2) - 3) regions[5].tiles[y][Math.floor(W / 2) + 3] = '~';
  }
  // Summit ice.
  for (let i = 0; i < 26; i++) {
    const x = rng.range(2, W - 3), y = rng.range(2, H - 3);
    if (regions[8].tiles[y][x] === '.') regions[8].tiles[y][x] = '*';
  }
  regions[7].dark = true;

  // Objective at the summit.
  const summit = regions[8];
  summit.objective = { x: Math.floor(W / 2), y: 2, glyph: quest.glyph };
  summit.tiles[2][Math.floor(W / 2)] = quest.glyph;

  // Enemies, denser as you climb; none at the trailhead.
  for (let i = 1; i < 9; i++) {
    const count = i === 8 ? 2 : rng.range(2, 3);
    for (let n = 0; n < count; n++) {
      const kind = ENEMY_KINDS[rng.int(ENEMY_KINDS.length)];
      for (let tries = 0; tries < 60; tries++) {
        const x = rng.range(2, W - 3), y = rng.range(2, H - 3);
        if (regions[i].tiles[y][x] === '.' && !regions[i].enemies.some(e => e.x === x && e.y === y)) {
          regions[i].enemies.push({ ...kind, x, y, maxHp: kind.hp, intent: null, stunned: 0 });
          break;
        }
      }
    }
  }
  if (quest.id === 'beast') {
    summit.enemies.push({ glyph: 'B', name: 'THE GREAT BEAST', hp: 14, maxHp: 14, dmg: 3, ai: 'beast', x: Math.floor(W / 2), y: 3, intent: null, stunned: 0, boss: true });
  }
  regions[0].tiles[Math.floor(H / 2)][2] = '>';
  return { seed, quest, clue: CLUES[quest.id], regions };
}

// After the quest is settled the pass changes behind you: an avalanche seals
// two old lanes, cracks open a shortcut, and everything left alive is angry.
export function changePass(pass) {
  const r = pass.regions;
  for (let y = 1; y < H - 1; y++) r[4].tiles[y][6] = '#';        // avalanche wall, Lantern Shrine
  r[4].tiles[3][6] = ':';                                          // one crack to squeeze through
  for (let x = 1; x < W - 1; x++) if (x % 3 === 0) r[1].tiles[4][x] = '~'; // ledge crumbles
  r[6].tiles[Math.floor(H / 2)][Math.floor(W / 2)] = ':';          // new crack in the roost
  for (const region of r) for (const e of region.enemies) { e.dmg += 1; e.enraged = true; }
  pass.changed = true;
}
