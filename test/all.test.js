const test = require('node:test');
const assert = require('node:assert');
const { fresh, stakes, settle, resultOf } = require('../src/engine');
const { parseTable } = require('../src/site');
const { place, collect } = require('../src/turn');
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
  const text = 'Team P W D L GF GA GD PTS 01 ARS 35 22 6 7 67 30 37 72 02 BOU 35 17 11 7 50 33 17 62 03 NEW 35 19 5 11 61 48 13 62 04 TOT 35 18 6 11 65 48 17 60 05 LIV 35 17 8 10 56 42 14 59';
  assert.deepStrictEqual(parseTable(text).map((r) => `${r.rank}${r.team}${r.played}`), ['1ARS35', '2BOU35', '3NEW35', '4TOT35']);
});
test('a full turn: 1st is bet, 2nd (Win&GG 2.8) is skipped', async () => {
  const site = {
    open: async () => {},
    upcoming: async () => ({ week: 36, name: 'Week 36', kickoff: Date.now() + 90000, matches: [{ home: 'BRE', away: 'ARS' }] }),
    table: async () => [{ rank: 1, team: 'ARS', played: 35 }, { rank: 2, team: 'BRE', played: 35 }, { rank: 3, team: 'XXX', played: 35 }, { rank: 4, team: 'YYY', played: 35 }],
    winOdds: async () => ({ 'BRE-ARS': [4.2, 3.9, 1.52] }),
    marketOdds: async (r, m, category) => ({ 'BRE-ARS': category.includes('GG') ? { '1&GG': 2.8, '2&GG': 3.18 } : { '1&OV': 5, '2&OV': 2 } }),
    cards: async () => [{ week: 36, rows: [{ home: 'BRE', away: 'ARS', ft: [0, 2] }] }],
  };
  const state = { start: 10000, balance: 10000, lowest: 10000, lanes: {}, rounds: 0, pending: null };
  const tools = { log: () => {}, save: () => {}, sleep: async () => {} };
  await place(site, state, leagues[0], tools);
  assert.deepStrictEqual(state.pending.bets.map((b) => b.lane), ['1ST']);
  await collect(site, state, leagues[0], tools);
  assert.ok(state.lanes['1ST'].pots.gg > 0);
  assert.strictEqual(Math.round(state.balance - 10000), Math.round(state.lanes['1ST'].net));
});
