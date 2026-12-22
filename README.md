# Catalog F (Compliments simulator)
It reads BetKing virtuals and prints the bets it WOULD place. It has no bet-placing code.

## Run it
1. Unzip, open a terminal inside the `catalog-f` folder (needs Node 18+ and Google Chrome).
2. `npm install`
3. `npm test`  (offline check, should show 3 passing)
4. `node run.js --show --rounds 3`  (watch the first three bets and compare them with the site)
5. `node run.js`  (runs until Ctrl+C)

`--bankroll 20000` sets the starting money for a new run. `--reset` starts again from zero pot.

## Files
- `run.js` the program you start
- `src/engine.js` your stake formulas
- `src/turn.js` the rules: team, table check, below-3.00 skip, result
- `src/site.js` and `src/page/` read the website
- `src/leagues.js` turn order and default teams
- `data/` (created when run) `log.txt` everything printed, `state.json` pot and balance, `screenshots/` problems

## Target
Each week only the team that leads the table (1ST), skipped when its Win&GG odd is below 3.00.
In weeks 1 and 2 the default team plays: Arsenal (EPL), Inter (Serie A), Barcelona (La Liga). Own pot, one ₦10,000 balance.
