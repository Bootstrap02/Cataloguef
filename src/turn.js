// One turn: pick the team, check odds, "place" (console only), wait for the result, update the shared pot.
const { stakes, settle, resultOf } = require('./engine');
const N = (x) => `N${Math.round(x).toLocaleString('en-NG')}`;

async function pickTeam(site, league, round, log) {
  if (round.week <= 2) return league.fallback;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const table = await site.leader();
    if (table && table.played === round.week - 1) return table.team;
    log(`  table is not current (${table ? `played ${table.played}, need ${round.week - 1}` : 'not readable'}), refreshing`);
    await site.open(league);
  }
  return null;
}

async function place(site, state, league, { log, save, minSeconds = 45, sleep }) {
  let round = await site.upcoming(league);
  if (round.kickoff - Date.now() < minSeconds * 1000) {
    log(`  Week ${round.week} is about to start, waiting for the next one`);
    await sleep(round.kickoff - Date.now() + 8000);
    round = await site.upcoming(league);
  }
  log(`\n${league.name}  Week ${round.week}`);
  const team = await pickTeam(site, league, round, log);
  if (!team) return log('  SKIPPED: no current table');
  const match = round.matches.find((m) => m.home === team || m.away === team);
  if (!match) return log(`  SKIPPED: ${team} has no fixture`);
  const isHome = match.home === team;
  const side = isHome ? '1' : '2';

  await site.open(league);                                   // back to a clean page
  const win = await site.winOdds(round, match, isHome);
  const gg = await site.marketOdd(round, match, '1X2 & GG/NG', `${side}&GG`);
  log(`  ${match.home} v ${match.away}  target ${team}  Win&GG @ ${gg}`);
  if (gg < 3) return log('  SKIPPED: Win&GG is below 3.00, pot unchanged');
  const o15 = await site.marketOdd(round, match, '1X2 & O/U 1.5', `${side} & Ov.`);
  const o25 = await site.marketOdd(round, match, '1X2 & O/U 2.5', `${side} & Ov.`);
  if (!win) return log('  SKIPPED: straight win odd not read');
  if (Date.now() >= round.kickoff) return log('  MISSED: kick-off passed while reading, nothing placed');

  const odds = { gg, o25, o15, win };
  const s = stakes(state.pots, odds);
  const cost = s.gg + s.o25 + s.o15 + s.win;
  if (cost > state.balance) { state.stopped = `need ${N(cost)}, balance is ${N(state.balance)}`; save(); return null; }
  log(`  PLACED (simulated)  GG ${N(s.gg)} @${gg} | O2.5 ${N(s.o25)} @${o25} | O1.5 ${N(s.o15)} @${o15} | Win ${N(s.win)} @${win} | total ${N(cost)}`);
  state.balance -= cost;
  state.pending = { league: league.key, week: round.week, ...match, isHome, odds, stakes: s, kickoff: round.kickoff };
  save();
  return null;
}

async function collect(site, state, league, { log, save, sleep }) {
  const bet = state.pending;
  await sleep(bet.kickoff + 45000 - Date.now());
  for (let attempt = 1; attempt <= 6; attempt++) {
    await site.open(league);
    const card = (await site.cards(league)).find((c) => c.week === bet.week);   // newest first
    const row = card?.rows.find((r) => r.home === bet.home && r.away === bet.away);
    if (row) {
      const result = resultOf(bet.isHome, { home: row.ft[0], away: row.ft[1] });
      const done = settle(state.pots, bet.odds, bet.stakes, result);
      state.pots = done.pots;
      state.balance += done.back;
      state.rounds += 1;
      state.lowest = Math.min(state.lowest, state.balance - done.back);
      state.pending = null;
      save();
      log(`  FT ${bet.home} ${row.ft[0]}-${row.ft[1]} ${bet.away}  =>  ${result}  returned ${N(done.back)}`);
      log(`  pot: GG ${N(done.pots.gg)}  O2.5 ${N(done.pots.o25)}  O1.5 ${N(done.pots.o15)}  Add ${N(done.pots.add)}`);
      log(`  balance \x1b[92m${N(state.balance)}\x1b[0m  profit ${N(state.balance - state.start)}  lowest ${N(state.lowest)}  rounds ${state.rounds}`);
      return true;
    }
    log('  result not up yet');
    await sleep(20000);
  }
  return false;
}
module.exports = { place, collect, pickTeam };
