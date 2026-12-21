const test = require('node:test');
const assert = require('node:assert');
const { fresh, stakes, settle, resultOf } = require('../src/engine');
const { parseLeader } = require('../src/site');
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
  assert.deepStrictEqual(parseLeader('Team P W D L GF GA GD PTS 01 ARS 35 22 6 7 67 30 37 72 02 BOU 35'), { team: 'ARS', played: 35 });
});
test('a full turn on a fake site, and the below-3.00 skip', async () => {
  let gg = 3.18;
  const site = {
    open: async () => {},
    upcoming: async () => ({ week: 36, name: 'Week 36', kickoff: Date.now() + 90000, matches: [{ home: 'BRE', away: 'ARS' }] }),
    leader: async () => ({ team: 'ARS', played: 35 }),
    winOdds: async () => 1.52,
    marketOdd: async (r, m, category) => (category.includes('GG') ? gg : category.includes('1.5') ? 1.83 : 2.33),
    cards: async () => [{ week: 36, rows: [{ home: 'BRE', away: 'ARS', ft: [0, 2] }] }],
  };
  const state = { start: 10000, balance: 10000, lowest: 10000, pots: fresh(), rounds: 0, pending: null };
  const tools = { log: () => {}, save: () => {}, sleep: async () => {} };
  await place(site, state, leagues[0], tools);
  assert.ok(state.pending);
  await collect(site, state, leagues[0], tools);
  assert.strictEqual(state.rounds, 1);
  assert.ok(state.pots.gg > 0);
  gg = 2.9;
  await place(site, state, leagues[0], tools);
  assert.strictEqual(state.pending, null);
});
