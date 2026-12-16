// game.js — When the Mountain Calls. One @, nine regions, keyboard turns.
// Ordinary encounters are the game: every enemy telegraphs its intent, so the
// choice is never "attack or die" — it is where to stand, what to spend, and
// which gear makes this tile the right tile.
import { buildPass, changePass, W, H } from './world.js';
import { hashSeed } from './rng.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const seed = params.has('seed') ? hashSeed(params.get('seed')) : (Math.random() * 1e9) >>> 0;
const shot = params.get('shot');

const TILE_COLORS = {
  '#': '#5b6b82', '.': '#2e3a4a', '^': '#c9a86a', 'T': '#3f7d4e', ',': '#6b6250',
  '~': '#1c2f4a', '+': '#d8b25c', '>': '#7ee2a8', '*': '#a8d8ea', ':': '#e2a87e',
  'R': '#ffd75e', 'A': '#c77ee2', 'B': '#e25e5e',
};
let pass, player, log, turn, over, started;

function newRun() {
  pass = buildPass(seed);
  player = {
    region: 0, x: 3, y: Math.floor(H / 2), hp: 12, maxHp: 12,
    stones: 3, potions: 1, gear: new Set(), questDone: false, braced: false,
  };
  log = ['The mountain calls. ' + pass.quest.verb, pass.clue];
  turn = 0; over = null; started = true;
}
const region = () => pass.regions[player.region];
const tileAt = (r, x, y) => (x < 0 || y < 0 || x >= W || y >= H) ? '#' : r.tiles[y][x];
const enemyAt = (r, x, y) => r.enemies.find(e => e.x === x && e.y === y);
const say = (m) => { log.push(m); if (log.length > 5) log.shift(); };

function passable(r, x, y, forEnemy = false) {
  const t = tileAt(r, x, y);
  if (t === '#' || t === 'T') return false;
  if (t === '~') return !forEnemy && player.gear.has('rope');
  return true;
}

function damagePlayer(amount, source) {
  let dmg = amount;
  if (tileAt(region(), player.x, player.y) === '^') dmg = Math.max(0, dmg - 1);
  if (player.braced) dmg = Math.ceil(dmg / 2);
  player.hp -= dmg;
  say(`${source} hits you for ${dmg}.`);
  if (player.hp <= 0) {
    over = { win: false, title: 'THE MOUNTAIN KEEPS YOU', lines: [
      `You fell in ${region().name} on turn ${turn}.`,
      `Quest unanswered: ${pass.quest.name}. Seed ${seed}.`,
      'Death ends the run. Press R for a new call.'] };
  }
}

function hurtEnemy(e, dmg, how) {
  e.hp -= dmg;
  say(`You ${how} the ${e.name} for ${dmg}.`);
  if (e.hp <= 0) {
    region().enemies = region().enemies.filter(x => x !== e);
    say(`The ${e.name} is driven off.`);
    if (e.boss) settleQuest('The beast breaks and flees into the storm.');
  }
}

function settleQuest(line) {
  if (player.questDone) return;
  player.questDone = true;
  say(line);
  changePass(pass);
  say('AVALANCHE. The pass has changed behind you — get back to the > gate!');
}

function playerAttack(e) {
  let dmg = 2;
  if (tileAt(region(), player.x, player.y) === '^') dmg += 1;
  if (tileAt(region(), e.x, e.y) === '*') dmg += 1; // it slips on its own ice
  hurtEnemy(e, dmg, 'strike');
}

function shove(e) {
  const dx = Math.sign(e.x - player.x), dy = Math.sign(e.y - player.y);
  const nx = e.x + dx, ny = e.y + dy;
  const t = tileAt(region(), nx, ny);
  if (t === '~') { region().enemies = region().enemies.filter(x => x !== e); say(`You shove the ${e.name} into the chasm!`); if (e.boss) settleQuest('The beast falls screaming into the teeth.'); return; }
  if (t === '#' || t === 'T' || enemyAt(region(), nx, ny)) { e.stunned = 2; say(`You slam the ${e.name} into rock — stunned!`); hurtEnemy(e, 1, 'slam'); return; }
  e.x = nx; e.y = ny; e.intent = null;
  say(`You shove the ${e.name} back. Its telegraphed attack is broken.`);
}

function throwStone() {
  if (player.stones <= 0) { say('No stones left. The mountain provides — look for o.'); return false; }
  const foes = region().enemies
    .map(e => ({ e, d: Math.abs(e.x - player.x) + Math.abs(e.y - player.y) }))
    .filter(o => o.d <= 6).sort((a, b) => a.d - b.d);
  if (!foes.length) { say('No foe in stone range (6).'); return false; }
  player.stones--;
  const e = foes[0].e;
  hurtEnemy(e, 2, 'stone');
  if (e.hp > 0) { e.intent = null; say(`The ${e.name} flinches — its intent is cancelled.`); }
  return true;
}

function pickup() {
  const r = region();
  const item = r.items.find(i => i.x === player.x && i.y === player.y);
  if (!item) return;
  r.items = r.items.filter(i => i !== item);
  if (item.kind === 'stones') { player.stones += 3; say('Picked up 3 throwing stones (T to throw).'); }
  else if (item.kind === 'potion') { player.potions++; say('Picked up a pine-resin potion (Q to drink).'); }
  else { player.gear.add(item.kind); say(`GEAR: ${item.label}.`); }
}

function tryMove(dx, dy) {
  if (over) return;
  const r = region();
  const nx = player.x + dx, ny = player.y + dy;
  const foe = enemyAt(r, nx, ny);
  player.braced = false;
  if (foe) { playerAttack(foe); endTurn(); return; }
  const t = tileAt(r, nx, ny);
  if (t === '~' && !player.gear.has('rope')) { say('A chasm. Without a rope (/) this is death, not a shortcut.'); return; }
  if (!passable(r, nx, ny)) { say(t === 'T' ? 'Pines block you — but they also block charges.' : 'Rock. The pass goes another way.'); return; }
  player.x = nx; player.y = ny;
  if (t === '*' && !player.gear.has('axe')) say('Ice! Without an ice axe (7) you slide and enemies hit +1 here.');
  if (t === ':' ) say('You squeeze through the avalanche crack.');
  // Doors carry you between regions.
  if (t === '+') {
    for (const door of Object.values(r.doors)) {
      if (door.x === nx && door.y === ny) {
        player.region = door.to;
        const nr = region();
        const back = Object.values(nr.doors).find(d => d.to === r.idx);
        player.x = back.x + (back.x === 0 ? 1 : back.x === W - 1 ? -1 : 0);
        player.y = back.y + (back.y === 0 ? 1 : back.y === H - 1 ? -1 : 0);
        say(`— Region ${player.region + 1}/9: ${nr.name} —`);
        if (nr.dark && !player.gear.has('lantern')) say('Pitch dark. A lantern (!) would show the whole gallery.');
      }
    }
  }
  pickup();
  // Objective tile.
  const o = region().objective;
  if (o && player.x === o.x && player.y === o.y && !player.questDone) {
    if (pass.quest.id === 'relic') settleQuest('You lift the Sun Relic. It is warm as a held breath.');
    else if (pass.quest.id === 'curse') settleQuest('You shatter the curse altar. The wind changes key.');
    else say('The beast den. It knows you are here.');
  }
  if (player.questDone && player.region === 0 && tileAt(region(), player.x, player.y) === '>') {
    over = { win: true, title: 'YOU ANSWERED THE CALL', lines: [
      `${pass.quest.name} — settled, and you walked back through the changed pass.`,
      `Turns ${turn} · HP ${player.hp}/${player.maxHp} · Seed ${seed}.`,
      'Press R to hear the mountain call again.'] };
    return;
  }
  endTurn();
}

// Enemy intents are declared a turn early and drawn on the floor: the choice
// is yours — step off the line, brace, shove, stone, or trade blows.
function declareIntents() {
  const r = region();
  for (const e of r.enemies) {
    if (e.stunned > 0) { e.intent = null; continue; }
    const dx = player.x - e.x, dy = player.y - e.y;
    const dist = Math.abs(dx) + Math.abs(dy);
    e.intent = null;
    if (dist > 7) continue;
    if ((e.ai === 'charge' || e.ai === 'beast') && (dx === 0 || dy === 0) && dist <= 5) {
      const sx = Math.sign(dx), sy = Math.sign(dy);
      const cells = [];
      for (let i = 1; i <= dist; i++) cells.push([e.x + sx * i, e.y + sy * i]);
      e.intent = { kind: 'charge', cells };
    } else if (dist === 1) {
      e.intent = { kind: e.ai === 'shove' ? 'shove' : 'strike', cells: [[player.x, player.y]] };
    } else if (e.ai === 'dive' && dist <= 4) {
      e.intent = { kind: 'dive', cells: [[player.x, player.y]] };
    }
  }
}

function enemyTurn() {
  const r = region();
  for (const e of [...r.enemies]) {
    if (over) return;
    if (e.stunned > 0) { e.stunned--; say(`The ${e.name} is stunned.`); continue; }
    const dist = Math.abs(player.x - e.x) + Math.abs(player.y - e.y);
    if (dist > 8) continue;
    const intent = e.intent;
    if (intent && intent.cells.some(([x, y]) => x === player.x && y === player.y)) {
      let dmg = e.dmg + (tileAt(r, player.x, player.y) === '*' && !player.gear.has('axe') ? 1 : 0);
      if (e.ai === 'flank' && r.enemies.some(o => o !== e && Math.abs(o.x - player.x) + Math.abs(o.y - player.y) === 1)) dmg += 1;
      damagePlayer(dmg, `The ${e.name}'s ${intent.kind}`);
      if (intent.kind === 'charge') { e.x = player.x - Math.sign(player.x - e.x); e.y = player.y - Math.sign(player.y - e.y); }
      if (intent.kind === 'dive' && player.stones > 0) { player.stones--; say('The crow snatches a stone as it passes!'); }
      if (intent.kind === 'shove') {
        const nx = player.x + Math.sign(player.x - e.x), ny = player.y + Math.sign(player.y - e.y);
        if (tileAt(r, nx, ny) === '~' && !player.gear.has('rope')) { player.hp = 0; damagePlayer(99, 'The drop'); }
        else if (passable(r, nx, ny) && !enemyAt(r, nx, ny)) { player.x = nx; player.y = ny; say('Shoved! Mind the drops.'); }
      }
      continue;
    }
    // Otherwise close in, preferring the axis that keeps a charge line open.
    const steps = [[Math.sign(player.x - e.x), 0], [0, Math.sign(player.y - e.y)]]
      .filter(([dx, dy]) => dx || dy)
      .sort(() => (Math.abs(player.x - e.x) > Math.abs(player.y - e.y) ? -1 : 1));
    for (const [dx, dy] of steps) {
      const nx = e.x + dx, ny = e.y + dy;
      if (passable(r, nx, ny, true) && !enemyAt(r, nx, ny) && !(nx === player.x && ny === player.y)) { e.x = nx; e.y = ny; break; }
    }
  }
}

function endTurn() {
  turn++;
  enemyTurn();
  declareIntents();
  draw();
}

addEventListener('keydown', (ev) => {
  const k = ev.key.toLowerCase();
  if (k === 'r' && over) { newRun(); declareIntents(); draw(); return; }
  if (over) return;
  const moves = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
  if (moves[k]) { ev.preventDefault(); tryMove(...moves[k]); }
  else if (k === '.' || k === ' ') { player.braced = true; say('You brace: half damage, and intents resolve against your guard.'); endTurn(); }
  else if (k === 't') { if (throwStone()) endTurn(); else draw(); }
  else if (k === 'f') {
    const foe = region().enemies.find(e => Math.abs(e.x - player.x) + Math.abs(e.y - player.y) === 1);
    if (foe) { shove(foe); endTurn(); } else { say('Shove (F) needs an adjacent foe — into chasms, rock, or out of its line.'); draw(); }
  }
  else if (k === 'q') {
    if (player.potions > 0 && player.hp < player.maxHp) { player.potions--; player.hp = Math.min(player.maxHp, player.hp + 5); say('Pine resin burns sweet. +5 HP.'); endTurn(); }
    else { say('No potion to drink, or no wound to mend.'); draw(); }
  }
});

// ---------- rendering: ASCII first, panel always legible ----------
function resize() { canvas.width = innerWidth; canvas.height = innerHeight; draw(); }
addEventListener('resize', resize);

function draw() {
  const cw = canvas.width, ch = canvas.height;
  ctx.fillStyle = '#0b0e14'; ctx.fillRect(0, 0, cw, ch);
  const cell = Math.floor(Math.min((cw * 0.55) / W, (ch * 0.82) / H));
  const ox = 28, oy = 92;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#e8dfc8'; ctx.font = 'bold 30px ui-monospace, Menlo, monospace';
  ctx.fillText('WHEN THE MOUNTAIN CALLS', ox, 34);
  ctx.font = '15px ui-monospace, monospace'; ctx.fillStyle = '#93a5bd';
  ctx.fillText('an ASCII roguelike of gear, telegraphed danger, and the way back', ox, 60);

  const r = region();
  const dark = r.dark && !player.gear.has('lantern');
  const intentCells = new Set();
  for (const e of r.enemies) if (e.intent) for (const [x, y] of e.intent.cells) intentCells.add(x + ',' + y);

  ctx.font = `bold ${cell}px ui-monospace, Menlo, monospace`;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const px = ox + x * cell, py = oy + y * cell;
    const seen = !dark || Math.abs(x - player.x) + Math.abs(y - player.y) <= 2;
    if (intentCells.has(x + ',' + y)) { ctx.fillStyle = 'rgba(226,70,70,0.35)'; ctx.fillRect(px, py, cell, cell); }
    if (!seen) { ctx.fillStyle = '#141a24'; ctx.fillText(' ', px + 2, py + cell / 2); continue; }
    const t = r.tiles[y][x];
    ctx.fillStyle = TILE_COLORS[t] || '#8fa3bd';
    ctx.fillText(t === '.' ? '·' : t, px + 2, py + cell / 2);
  }
  for (const item of r.items) {
    ctx.fillStyle = '#ffd75e';
    ctx.fillText(item.glyph, ox + item.x * cell + 2, oy + item.y * cell + cell / 2);
  }
  for (const e of r.enemies) {
    if (dark && Math.abs(e.x - player.x) + Math.abs(e.y - player.y) > 2) continue;
    ctx.fillStyle = e.boss ? '#ff5e5e' : e.enraged ? '#ff9e5e' : '#e28a8a';
    ctx.fillText(e.glyph, ox + e.x * cell + 2, oy + e.y * cell + cell / 2);
    if (e.intent) { ctx.fillStyle = '#ff5e5e'; ctx.font = `bold ${Math.floor(cell * 0.7)}px ui-monospace, monospace`; ctx.fillText('!', ox + e.x * cell + cell - 8, oy + e.y * cell + 8); ctx.font = `bold ${cell}px ui-monospace, monospace`; }
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillText('@', ox + player.x * cell + 2, oy + player.y * cell + cell / 2);

  // Side panel: seed, region, quest, clue, gear — readable when shrunk.
  const px = ox + W * cell + 30;
  let py = oy;
  const line = (text, color = '#c8d4e4', size = 16, bold = false) => {
    ctx.font = `${bold ? 'bold ' : ''}${size}px ui-monospace, monospace`;
    ctx.fillStyle = color; ctx.fillText(text, px, py); py += size + 7;
  };
  line(`SEED ${seed}   TURN ${turn}`, '#93a5bd', 14);
  line(`REGION ${player.region + 1}/9 — ${r.name}`, '#e8dfc8', 17, true);
  // 3x3 pass minimap
  for (let i = 0; i < 9; i++) {
    const mx = px + (i % 3) * 34, my = py + Math.floor(i / 3) * 26;
    ctx.strokeStyle = i === player.region ? '#ffd75e' : '#33415a';
    ctx.strokeRect(mx, my - 10, 30, 22);
    ctx.font = 'bold 14px ui-monospace, monospace';
    ctx.fillStyle = i === player.region ? '#ffffff' : i === 8 ? '#e25e5e' : '#7d90ab';
    ctx.fillText(i === player.region ? '@' : String(i + 1), mx + 10, my + 1);
  }
  py += 86;
  line('QUEST: ' + pass.quest.name, '#ffd75e', 16, true);
  line(player.questDone ? 'Settled. Return to the > gate in region 1.' : pass.quest.verb, '#c8d4e4', 14);
  line(pass.clue, '#9fd8b4', 13);
  if (pass.changed) line('THE PASS HAS CHANGED: avalanche + enraged beasts.', '#ff9e5e', 13, true);
  py += 6;
  line(`HP ${'♥'.repeat(Math.max(0, player.hp))}${'·'.repeat(Math.max(0, player.maxHp - player.hp))} ${player.hp}/${player.maxHp}`, '#ff8a8a', 16, true);
  line(`Stones (T) ${player.stones}    Potions (Q) ${player.potions}`, '#c8d4e4', 15);
  const gearNames = { rope: '/ rope', lantern: '! lantern', axe: '7 ice axe' };
  line('GEAR: ' + ([...player.gear].map(g => gearNames[g]).join('  ') || 'none yet — gear opens the way'), '#ffd75e', 15, true);
  py += 6;
  const warned = r.enemies.filter(e => e.intent);
  if (warned.length) {
    line('TELEGRAPHED DANGER (red = struck next turn):', '#ff5e5e', 14, true);
    for (const e of warned) line(`  ${e.glyph} ${e.name}: ${e.intent.kind}! step off / brace / shove / stone`, '#ffb3b3', 13);
  } else line('No telegraphed danger this turn.', '#7d90ab', 13);
  py += 8;
  for (const m of log) line(m, '#aebdd2', 13);
  py += 10;
  line('Move WASD/arrows · bump = attack · F shove · T stone', '#7d90ab', 13);
  line('. brace · Q potion · ^ high ground · T pines = cover', '#7d90ab', 13);
  line('~ chasm needs / rope · dark needs ! lantern · * ice needs 7 axe', '#7d90ab', 13);
  line('Original ASCII art drawn in code; no external assets.', '#5b6b82', 12);

  if (over) {
    ctx.fillStyle = 'rgba(5,8,13,0.82)'; ctx.fillRect(0, 0, cw, ch);
    ctx.textAlign = 'center';
    ctx.fillStyle = over.win ? '#7ee2a8' : '#ff8a8a';
    ctx.font = 'bold 44px ui-monospace, monospace';
    ctx.fillText(over.title, cw / 2, ch / 2 - 70);
    ctx.font = '18px ui-monospace, monospace'; ctx.fillStyle = '#e8dfc8';
    over.lines.forEach((l, i) => ctx.fillText(l, cw / 2, ch / 2 - 20 + i * 30));
    ctx.textAlign = 'left';
  }
  document.getElementById('status').textContent =
    `Region ${player.region + 1} of 9, ${r.name}. HP ${player.hp}. Quest ${pass.quest.name}${player.questDone ? ' settled, return to the gate' : ''}.`;
}

// Screenshot staging: fixed representative moments of the real game.
function stageShot() {
  if (shot === 'quest') {
    player.region = 4; player.x = 5; player.y = 7; player.gear.add('rope');
    log = ['— Region 5/9: Lantern Shrine —', pass.clue, 'GEAR: / climbing rope. The chasm teeth are east.'];
  } else if (shot === 'encounter') {
    player.region = 5; player.x = 8; player.y = 7; player.gear.add('rope'); player.gear.add('lantern');
    player.hp = 9; turn = 41;
    const r = region();
    r.enemies = [
      { glyph: 'g', name: 'cliff goat', hp: 4, maxHp: 4, dmg: 2, ai: 'charge', x: 13, y: 7, intent: null, stunned: 0 },
      { glyph: 'w', name: 'pass wolf', hp: 3, maxHp: 3, dmg: 2, ai: 'flank', x: 8, y: 10, intent: null, stunned: 0 },
      { glyph: 'c', name: 'talon crow', hp: 2, maxHp: 2, dmg: 1, ai: 'dive', x: 11, y: 4, intent: null, stunned: 0 },
    ];
    r.tiles[7][8] = '^';
    log = ['The goat lowers its horns — the red lane is its charge.', 'High ground (^) under you: +1 dealt, -1 taken.', 'Step off, brace, shove it toward the ~ teeth, or stone it.'];
    declareIntents();
  } else if (shot === 'return') {
    player.questDone = true; changePass(pass);
    player.region = 4; player.x = 5; player.y = 7;
    player.gear.add('rope'); player.gear.add('lantern'); player.gear.add('axe');
    player.hp = 7; turn = 88;
    log = ['AVALANCHE. The pass has changed behind you!', 'A crack (:) splits the shrine wall. Beasts are enraged (+1 dmg).', 'Get back to the > gate in region 1.'];
    declareIntents();
  } else if (shot === 'end') {
    player.questDone = true; turn = 104; player.hp = 6;
    over = { win: true, title: 'YOU ANSWERED THE CALL', lines: [
      `${pass.quest.name} — settled, and you walked back through the changed pass.`,
      `Turns 104 · HP 6/12 · Seed ${seed}.`,
      'Press R to hear the mountain call again.'] };
  }
}

newRun();
if (shot) stageShot(); else declareIntents();
resize();
