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

## Target groups
Each week: LEADER (table top), plus HIGH/LOW 6, 5 and 4 (by the first digit of the Win&GG odd).
All use one balance and one shared pot, split equally between the bets of a round. Each group's profit is shown.
