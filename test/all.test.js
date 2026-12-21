const test = require('node:test');
const assert = require('node:assert');
const { fresh, stakes, settle, resultOf } = require('../src/engine');
const { parseLeader } = require('../src/site');
const { place, collect, pickExtras } = require('../src/turn');
const leagues = require('../src/leagues');

test('every recorded round gives the same stakes as the sheet', () => {
  let pots = fresh(); let profit = 0;
  for (const r of require('./sheet-rounds.json')) {
    const [gg, o25, o15, win] = r.odds;
    const s = stakes(pots, { gg, o25, o15, win });
    assert.deepStrictEqual(Object.values(s), r.stakes);
    const done = settle(pots, { gg, o25, o15, win }, s, r.result);
    pots = done.pots; profit += done.back - done.cost;
  }
  assert.strictEqual(Math.round(profit), 1431);
});
test('results and table', () => {
  assert.strictEqual(resultOf(false, { home: 0, away: 2 }), 'O1.5');
  assert.strictEqual(resultOf(true, { home: 2, away: 1 }), 'GG');
  assert.deepStrictEqual(parseLeader('Team P W D L GF GA GD PTS 01 ARS 35 22 6 7 67 30 37 72 02 BOU 35'), { team: 'ARS', played: 35 });
});
test('extra groups: highest and lowest 6, 5, 4', () => {
  const p = pickExtras([6.1, 6.97, 6.5, 5.2, 3.9, 7.1].map((gg) => ({ gg })));
  assert.deepStrictEqual([p['HIGH 6'].gg, p['LOW 6'].gg, p['HIGH 5'].gg, p['LOW 5'], p['HIGH 4']], [6.97, 6.1, 5.2, undefined, undefined]);
});
test('a full turn: leader and an extra share the balance, one shared pot', async () => {
  const site = {
    open: async () => {},
    upcoming: async () => ({ week: 36, name: 'Week 36', kickoff: Date.now() + 90000, matches: [{ home: 'BRE', away: 'ARS' }] }),
    leader: async () => ({ team: 'ARS', played: 35 }),
    winOdds: async () => ({ 'BRE-ARS': [4.2, 3.9, 1.52] }),
    marketOdds: async (r, m, category) => ({ 'BRE-ARS': category.includes('GG') ? { '1&GG': 6.4, '2&GG': 3.18 } : { '1&OV': 5, '2&OV': 2 } }),
    cards: async () => [{ week: 36, rows: [{ home: 'BRE', away: 'ARS', ft: [0, 2] }] }],
  };
  const state = { start: 10000, balance: 10000, lowest: 10000, pot: fresh(), lanes: {}, rounds: 0, pending: null };
  const tools = { log: () => {}, save: () => {}, sleep: async () => {} };
  await place(site, state, leagues[0], tools);
  assert.deepStrictEqual(state.pending.bets.map((b) => b.lane), ['LEADER', 'HIGH 6']);
  await collect(site, state, leagues[0], tools);
  const lost = state.pot.gg;
  await place(site, state, leagues[0], tools);
  assert.strictEqual(state.pending.bets.reduce((t, b) => t + b.share.gg, 0), lost);   // chased once, not twice
  await collect(site, state, leagues[0], tools);
  assert.strictEqual(Math.round(state.balance - 10000), Math.round(state.lanes.LEADER.net + state.lanes['HIGH 6'].net));
});
