// Turn order (backwards): EPL -> Serie A -> La Liga -> EPL. tabIndex = position of the league tab on the page.
const anyTeam = { includes: () => true };   // results are matched by week + both team codes, so no team list is needed
const make = (key, name, tabIndex, titleRegex, tabLabel, fallback, fallback2) =>
  ({ key, name, tabIndex, titleRegex, tabLabel, fallback, fallback2, teams: anyTeam, perRound: 10, weeks: 38, window: 10, roundMin: 3 });
module.exports = [
  make('epl', 'EPL (Kings League)', 0, /Kings\s+League/i, /^KINGS\s+LEAGUE$/i, 'ARS', 'MNC'),
  make('seriea', 'Serie A (Kings Italiano)', 3, /Kings\s+Italiano/i, /^KINGS\s+ITALIANO$/i, 'INT', 'NAP'),
  make('laliga', 'La Liga (Kings Liga)', 1, /Kings\s+Liga/i, /^KINGS\s+LIGA$/i, 'BAR', 'RMA'),
];
