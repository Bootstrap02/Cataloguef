// One turn: pick the targets, "place" (console only), wait for the results, update each target's pot.
// One balance and ONE POT for every group and league. The bets of a round split the pot equally between them,
// so a loss is chased once, not once by every group.
const { fresh, stakes, settle, resultOf } = require('./engine');
const N = (x) => `N${Math.round(x).toLocaleString('en-NG')}`;
const LANES = ['LEADER', 'HIGH 6', 'HIGH 5', 'HIGH 4', 'LOW 6', 'LOW 5', 'LOW 4'];
const laneOf = (state, name) => (state.lanes[name] ||= { net: 0, played: 0 });
const divide = (pot, n) => Object.fromEntries(Object.entries(pot).map(([k, v]) => [k, v / n]));
const join = (a, b) => Object.fromEntries(Object.keys(a).map((k) => [k, a[k] + b[k]]));
const id = (m) => `${m.home}-${m.away}`;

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

// highest and lowest Win&GG odd that starts with 6, 5 and 4
function pickExtras(list) {
  const picks = {};
  for (const n of [6, 5, 4]) {
    const band = list.filter((c) => Math.floor(c.gg) === n).sort((a, b) => b.gg - a.gg);
    if (band.length) picks[`HIGH ${n}`] = band[0];
    if (band.length > 1) picks[`LOW ${n}`] = band[band.length - 1];   // a lone team is not bet twice
  }
  return picks;
}

async function place(site, state, league, { log, save, sleep }) {
  let round = await site.upcoming(league);
  const needed = (state.readSeconds || 50) + 10;
  if (round.kickoff - Date.now() < needed * 1000) {
    log(`  Week ${round.week} is too close to kick-off, waiting for the next one`);
    await sleep(round.kickoff - Date.now() + 8000);
    round = await site.upcoming(league);
  }
  log(`\n========== ${league.name}  Week ${round.week} ==========`);
  const began = Date.now();
  const leader = await pickTeam(site, league, round, log);

  await site.open(league);                                   // back to a clean page
  const wins = await site.winOdds(round);                    // { 'BRE-ARS': [1, X, 2] }
  const ggs = await site.marketOdds(round, round.matches, '1X2 & GG/NG', ['1&GG', '2&GG']);
  const teams = round.matches.flatMap((match) => [true, false].map((isHome) => ({
    match, isHome, team: isHome ? match.home : match.away, gg: ggs[id(match)]?.[isHome ? '1&GG' : '2&GG'],
  }))).filter((c) => c.gg);

  const picks = pickExtras(teams);
  const top = teams.find((c) => c.team === leader);
  if (!top) log('  [LEADER] skipped: no current table or no odd');
  else if (top.gg < 3) log(`  [LEADER] skipped: ${top.team} Win&GG ${top.gg} is below 3.00`);
  else picks.LEADER = top;

  const chosen = LANES.filter((name) => picks[name]);
  const matches = [...new Set(chosen.map((name) => picks[name].match))];
  const over = {};
  for (const line of matches.length ? ['1.5', '2.5'] : []) {
    over[line] = await site.marketOdds(round, matches, `1X2 & O/U ${line}`, ['1 & Ov.', '2 & Ov.']);
  }
  state.readSeconds = Math.ceil((Date.now() - began) / 1000);
  if (Date.now() >= round.kickoff) { save(); return log('  MISSED: kick-off passed while reading, nothing placed'); }

  const bets = [];
  const share = divide(state.pot, chosen.length || 1);
  let untouched = fresh();                                   // shares of bets that were not placed
  for (const name of LANES) {
    const pick = picks[name];
    if (!pick) { if (name !== 'LEADER') log(`  [${name}] no team in this group`); continue; }
    const side = pick.isHome ? '1&OV' : '2&OV';
    const odds = { gg: pick.gg, o15: over['1.5'][id(pick.match)]?.[side], o25: over['2.5'][id(pick.match)]?.[side], win: wins[id(pick.match)]?.[pick.isHome ? 0 : 2] };
    if (!odds.o15 || !odds.o25 || !odds.win) { untouched = join(untouched, share); log(`  [${name}] skipped: an odd was not read for ${pick.team}`); continue; }
    const s = stakes(share, odds);
    const cost = s.gg + s.o25 + s.o15 + s.win;
    if (cost > state.balance) { untouched = join(untouched, share); log(`  [${name}] skipped: needs ${N(cost)}, balance is ${N(state.balance)}`); continue; }
    state.balance -= cost;
    bets.push({ lane: name, home: pick.match.home, away: pick.match.away, isHome: pick.isHome, odds, stakes: s, share });
    log(`  [${name}] ${pick.team} (${id(pick.match)})  GG ${N(s.gg)}@${odds.gg} | O2.5 ${N(s.o25)}@${odds.o25} | O1.5 ${N(s.o15)}@${odds.o15} | Win ${N(s.win)}@${odds.win} | total ${N(cost)}`);
  }
  state.lowest = Math.min(state.lowest, state.balance);
  if (bets.length) state.pending = { league: league.key, week: round.week, kickoff: round.kickoff, untouched, bets };
  else if (chosen.length) state.stopped = 'the balance cannot cover any of the next bets';
  save();
  return null;
}

async function collect(site, state, league, { log, save, sleep }) {
  const { week, kickoff, bets, untouched = fresh() } = state.pending;
  await sleep(kickoff + 45000 - Date.now());
  for (let attempt = 1; attempt <= 6; attempt++) {
    await site.open(league);
    const card = (await site.cards(league)).find((c) => c.week === week);   // newest first
    const rows = bets.map((b) => card?.rows.find((r) => r.home === b.home && r.away === b.away));
    if (rows.every(Boolean)) {
      log(`  ---------- results, Week ${week} ----------`);
      let pot = untouched;
      const before = state.balance + bets.reduce((t, b) => t + b.stakes.gg + b.stakes.o25 + b.stakes.o15 + b.stakes.win, 0);
      bets.forEach((bet, i) => {
        const lane = laneOf(state, bet.lane);
        const result = resultOf(bet.isHome, { home: rows[i].ft[0], away: rows[i].ft[1] });
        const done = settle(bet.share, bet.odds, bet.stakes, result);
        pot = join(pot, done.pots);
        lane.net += done.back - done.cost;
        lane.played += 1;
        state.balance += done.back;
        log(`  [${bet.lane}] ${bet.home} ${rows[i].ft[0]}-${rows[i].ft[1]} ${bet.away} => ${result}  returned ${N(done.back)}`);
      });
      state.pot = pot;
      log('  -- progress of each group --');
      for (const name of LANES) {
        const g = state.lanes[name];
        if (g) log(`  ${name.padEnd(7)} profit ${N(g.net).padStart(9)} | bets ${g.played} | average ${N(g.net / g.played)} a bet`);
      }
      log(`  shared pot: GG ${N(pot.gg)}  O2.5 ${N(pot.o25)}  O1.5 ${N(pot.o15)}  Add ${N(pot.add)}`);
      state.rounds += 1;
      state.pending = null;
      save();
      const change = state.balance - before;
      log(`\n  BALANCE \x1b[92m${N(state.balance)}\x1b[0m  (this round ${change < 0 ? '-' : '+'}${N(Math.abs(change))})  profit ${N(state.balance - state.start)}  lowest ${N(state.lowest)}  rounds ${state.rounds}`);
      return true;
    }
    log('  result not up yet');
    await sleep(20000);
  }
  return false;
}
module.exports = { place, collect, pickTeam, pickExtras };
