#!/usr/bin/env node
// Catalog F: Compliments simulator. Nothing is ever bet.   node run.js [--show] [--reset] [--bankroll 10000] [--rounds N]
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const leagues = require('./src/leagues');
const { fresh } = require('./src/engine');
const { place, collect } = require('./src/turn');
const { createSite } = require('./src/site');
const { launchBrowser } = require('./src/page/browser');

const args = process.argv.slice(2);
const value = (name, fallback) => (args.includes(name) ? Number(args[args.indexOf(name) + 1]) : fallback);
const dir = path.join(__dirname, 'data');
const file = path.join(dir, 'state.json');
fs.mkdirSync(dir, { recursive: true });
const log = (line = '') => { console.log(line); fs.appendFileSync(path.join(dir, 'log.txt'), `${line.replace(/\x1b\[\d+m/g, '')}\n`); };

(async () => {
  if (args.includes('--reset') && fs.existsSync(file)) fs.renameSync(file, `${file}.${Date.now()}.bak`);
  const bankroll = value('--bankroll', 10000);
  const state = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8'))
    : { start: bankroll, balance: bankroll, lowest: bankroll, pot: fresh(), lanes: {}, turn: 0, rounds: 0, pending: null };
  if (!state.pot) {                      // older save: merge the separate pots into the shared one
    const old = state.pots ? { LEADER: { pots: state.pots, net: 0, played: 0 } } : state.lanes || {};
    if (state.pending && !state.pending.bets) {
      const { league, week, kickoff, ...bet } = state.pending;
      state.pending = { league, week, kickoff, bets: [{ lane: 'LEADER', ...bet }] };
    }
    for (const bet of state.pending?.bets || []) bet.share = old[bet.lane]?.pots || fresh();
    const open = new Set((state.pending?.bets || []).map((b) => b.lane));
    state.pot = fresh();
    for (const [name, lane] of Object.entries(old)) {
      if (!open.has(name)) for (const k of Object.keys(state.pot)) state.pot[k] += lane.pots?.[k] || 0;
      delete lane.pots;
    }
    state.lanes = old;
    delete state.pots;
  }
  const save = () => fs.writeFileSync(file, JSON.stringify(state, null, 2));
  const config = {
    viewport: { width: 1280, height: 800 }, browserChannel: process.env.SIM_BROWSER_CHANNEL || 'chrome',
    profileDir: () => path.join(os.homedir(), '.catalog-f', 'profile'),
  };
  const { context, page } = await launchBrowser({ config, name: 'f', show: args.includes('--show') });
  const url = process.env.SIM_URL || 'https://m.betking.com/en-ng/virtuals/scheduled/leagues/kings-liga';
  const site = createSite({ page, url, log });
  const tools = { log, save, sleep: (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms))) };
  const stopAt = state.rounds + value('--rounds', Infinity);
  let errors = 0;
  delete state.stopped;
  log(`Catalog F started ${new Date().toLocaleString()}  balance \x1b[92mN${Math.round(state.balance)}\x1b[0m  (simulation only, Ctrl+C to stop)`);

  while (state.rounds < stopAt && !state.stopped && errors < 9) {
    const league = leagues.find((l) => l.key === state.pending?.league) || leagues[state.turn % 3];
    try {
      if (!state.pending) await place(site, state, league, tools);
      if (state.pending && !(await collect(site, state, league, tools))) {
        state.stopped = `result of ${league.name} Week ${state.pending.week} not found. Check it by hand, then use --reset`;
        break;
      }
      errors = 0;
    } catch (error) {
      errors += 1;
      log(`  PROBLEM (${league.name}): ${error.message.split('\n')[0]}`);
      fs.mkdirSync(path.join(dir, 'screenshots'), { recursive: true });
      await page.screenshot({ path: path.join(dir, 'screenshots', `${Date.now()}.png`) }).catch(() => {});
      await tools.sleep(5000);
      if (state.pending) continue;          // never drop an open bet
    }
    if (!state.stopped) { state.turn += 1; save(); }
  }
  if (state.stopped) log(`STOPPED: ${state.stopped}`);
  if (errors >= 9) log('STOPPED after 9 problems in a row. Send data/log.txt and data/screenshots.');
  await context.close();
})().catch((error) => { console.error(error.message); process.exit(1); });
