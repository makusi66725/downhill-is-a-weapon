// Rendering: ASCII map grid + right-hand panel, rebuilt from state each
// turn. The encounter options printed here are the exact objects combat.js
// computed — text and numbers included — never re-derived in the view.

import { REGION_W, REGION_H, ELEV_GLYPHS, ELEV_COLOURS, COLOURS, GEAR, GATES } from './config.js';
import { tileAt } from './world.js';
import { currentEncounter } from './state.js';

function esc(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function tileGlyph(state, region, x, y) {
  const p = state.player;
  if (x === p.x && y === p.y) return { glyph: '@', colour: COLOURS.player, cls: 'player' };
  const foe = region.foes.find((f) => f.x === x && f.y === y);
  if (foe) return { glyph: foe.glyph, colour: foe.isBeast ? COLOURS.beast : COLOURS.foe, cls: 'foe' };
  const item = region.items.find((i) => !i.taken && i.x === x && i.y === y);
  if (item) return { glyph: item.glyph, colour: COLOURS.gear, cls: 'gear' };
  const quest = state.world.quest;
  if (!quest.done && quest.region === state.region && quest.x === x && quest.y === y
      && quest.type !== 'beast') {
    return { glyph: '!', colour: COLOURS.quest, cls: 'quest' };
  }
  const t = tileAt(region, x, y);
  switch (t.terrain) {
    case 'rock': return { glyph: '#', colour: COLOURS.rock, cls: 'rock' };
    case 'scree': return { glyph: '*', colour: COLOURS.scree, cls: 'scree' };
    case 'ice': return { glyph: '=', colour: COLOURS.ice, cls: 'ice' };
    case 'pass': return { glyph: '+', colour: COLOURS.pass, cls: 'pass' };
    case 'gate': return { glyph: GATES[t.gate].glyph, colour: COLOURS.gate, cls: 'gate' };
    case 'bridge': return { glyph: 'H', colour: COLOURS.bridge, cls: 'bridge' };
    case 'drift': return { glyph: 'S', colour: COLOURS.drift, cls: 'drift' };
    case 'exit': return { glyph: '>', colour: COLOURS.exit, cls: 'exit' };
    default: return { glyph: ELEV_GLYPHS[String(t.elev)], colour: ELEV_COLOURS[String(t.elev)], cls: 'floor' };
  }
}

function mapHtml(state, encounter) {
  const region = state.world.regions[state.region];
  const target = encounter?.options.find((o) => o.id === 'sidestep' && o.available)?.target;
  let html = '';
  for (let y = 0; y < REGION_H; y++) {
    for (let x = 0; x < REGION_W; x++) {
      const { glyph, colour, cls } = tileGlyph(state, region, x, y);
      const isTarget = target && target.x === x && target.y === y;
      const isFoe = encounter && encounter.foe.x === x && encounter.foe.y === y;
      const extra = `${isTarget ? ' target' : ''}${isFoe ? ' foe-adjacent' : ''}`;
      html += `<span class="tile ${cls}${extra}" style="color:${colour}">${esc(glyph)}</span>`;
    }
  }
  return html;
}

function minimapHtml(state) {
  const quest = state.world.quest;
  let cells = '';
  for (const id of [7, 8, 9, 4, 5, 6, 1, 2, 3]) {
    const mark = !quest.done && quest.region === id ? '!' : id === 1 ? '>' : '';
    const cls = id === state.region ? 'mm-cell current' : state.visited.has(id) ? 'mm-cell visited' : 'mm-cell';
    cells += `<span class="${cls}">${id}${mark ? `<small>${mark}</small>` : ''}</span>`;
  }
  return `<div class="minimap" aria-label="Region map">${cells}</div>`;
}

function encounterHtml(state, encounter) {
  if (state.phase !== 'play') return '';
  if (state.refusal) {
    // Keep the encounter options visible under a refusal: keys 1/2/3 still
    // work while a foe is adjacent, so hiding them makes play blind.
    return `<section class="alert refusal"><h2>Gate refused</h2><p>${esc(state.refusal)}</p></section>`
      + (encounter ? encounterBox(state, encounter) : '');
  }
  if (state.returnPanel) {
    if (encounter) {
      // Compact RETURN line: the full change list plus three options would
      // push gear/log off the 800px panel exactly when choices matter.
      return `<section class="alert return"><h2>RETURN — storm changed the pass</h2>`
        + `<p>Reach the region-1 exit (&gt;) to win.</p></section>`
        + encounterBox(state, encounter);
    }
    const changes = state.stormChanges.map((c) => `<li>${esc(c)}</li>`).join('');
    return `<section class="alert return"><h2>RETURN — the storm has changed the pass</h2>`
      + `<ul>${changes}</ul><p>Reach the region-1 exit (&gt;) to win.</p></section>`;
  }
  if (!encounter) {
    return `<section class="help"><h2>On the slope</h2>`
      + `<p>Arrows / WASD move one tile. Adjacent foes open options <b>1</b> downhill, `
      + `<b>2</b> brace, <b>3</b> sidestep. Bump a foe for 3 dmg. <b>R</b> new seed.</p>`
      + (state.message ? `<p class="message">${esc(state.message)}</p>` : '')
      + `</section>`;
  }
  return encounterBox(state, encounter);
}

function encounterBox(state, encounter) {
  const { foe, options } = encounter;
  const lines = options.map((o) => {
    const cls = o.available ? 'option' : 'option unavailable';
    return `<button type="button" class="${cls}" data-option="${o.num}" ${o.available ? '' : 'disabled'}>`
      + `<b>[${o.num}]</b> ${esc(o.text)}</button>`;
  }).join('');
  // Other adjacent foes act too; naming them (with their hit) keeps the
  // option math honest when the panel can only target one foe.
  const p = state.player;
  const others = state.world.regions[state.region].foes.filter(
    (f) => f !== foe && Math.abs(f.x - p.x) + Math.abs(f.y - p.y) === 1);
  const also = others.length
    ? `<p class="hint">Also adjacent, acts too: ${others.map((f) => `${esc(f.label)} (hits ${f.dmg})`).join(', ')}.</p>`
    : '';
  return `<section class="encounter"><h2>${esc(foe.label)} — ${foe.hp}/${foe.maxHp} HP, hits ${foe.dmg}</h2>`
    + `${lines}${also}<p class="hint">Or bump: move into it = ${3 + (state.nextBonus || 0)} dmg, no footing change.</p></section>`;
}

function outcomeHtml(state) {
  if (state.phase === 'play') return '';
  const quest = state.world.quest;
  if (state.phase === 'won') {
    return `<div class="outcome won"><h2>You made it down</h2>`
      + `<p>Quest complete: ${esc(quest.label)}.</p>`
      + `<p>${state.turn} turns · HP ${state.player.hp}/20 · seed ${state.seed}</p>`
      + `<p>Press <b>R</b> for a new seed.</p></div>`;
  }
  return `<div class="outcome dead"><h2>The mountain keeps you</h2>`
    + `<p>Cause: ${esc(state.lastCause || 'the mountain')} · region ${state.region}/9.</p>`
    + `<p>Quest ${quest.done ? 'complete' : 'unfinished'}: ${esc(quest.label)}.</p>`
    + `<p>${state.turn} turns · seed ${state.seed}</p>`
    + `<p>Press <b>R</b> for a new seed.</p></div>`;
}

export function renderGame(state, els) {
  const encounter = currentEncounter(state);
  els.map.innerHTML = mapHtml(state, encounter);
  els.overlay.innerHTML = outcomeHtml(state);
  els.overlay.hidden = state.phase === 'play';

  const p = state.player;
  const quest = state.world.quest;
  const footingPips = '●'.repeat(p.footing) + '○'.repeat(Math.max(0, 3 - p.footing));
  const gearLines = Object.values(GEAR).map((g) => {
    const held = state.gear[g.key];
    // [x]/[ ] in plain ASCII: the ☑ glyph rendered as an empty box in the
    // screenshot font, so held gear looked unheld.
    return `<li class="${held ? 'held' : 'missing'}">${held ? '[x]' : '[ ]'} ${g.label} (${g.glyph}) → ${g.gate}</li>`;
  }).join('');
  // RETURN box is tall: 3 log lines clipped off the panel bottom in shot 4.
  const logCount = state.returnPanel || (encounter && state.refusal) ? 1
    : encounter || state.refusal ? 3 : 6;
  const logLines = state.log.slice(-logCount).map((l) => `<li>${esc(l)}</li>`).join('');
  const legend = [-2, -1, 0, 1, 2]
    .map((elev) => `<span style="color:${ELEV_COLOURS[String(elev)]}">${ELEV_GLYPHS[String(elev)]}</span>`)
    .join(' ');

  els.panel.innerHTML = `
    <h1>Downhill Is a Weapon</h1>
    <p class="meta">Seed ${state.seed} · Region ${state.region}/9 · Turn ${state.turn}${state.storm ? ' · <span class="storm">STORM</span>' : ''}</p>
    <p class="vitals">HP <b>${p.hp}/20</b> <span class="hpbar"><span style="width:${Math.max(0, p.hp) * 5}%"></span></span>
      Footing <b>${p.footing}/3</b> <span class="pips">${footingPips}</span></p>
    ${encounterHtml(state, encounter)}
    <section class="questbox">
      <div>${minimapHtml(state)}</div>
      <div class="questtext">
        <h2>Quest</h2>
        <p>${esc(quest.label)}${quest.done ? ' — <b>done, return!</b>' : ''}</p>
        <p class="clue">${esc(state.world.clue)}</p>
      </div>
    </section>
    <section class="gearbox"><h2>Gear</h2><ul>${gearLines}</ul></section>
    <p class="legend">Elevation low→high ${legend} · <span style="color:${COLOURS.scree}">*</span> scree
      <span style="color:${COLOURS.ice}">=</span> ice <span style="color:${COLOURS.rock}">#</span> rock
      <span style="color:${COLOURS.gate}">${GATES.icefall.glyph}/${GATES.chasm.glyph}/${GATES.whiteout.glyph}</span> gates <span style="color:${COLOURS.pass}">+</span> pass
      <span style="color:${COLOURS.bridge}">H</span> bridge <span style="color:${COLOURS.exit}">&gt;</span> exit</p>
    <section class="logbox"><h2>Log</h2><ul>${logLines}</ul></section>`;
}
