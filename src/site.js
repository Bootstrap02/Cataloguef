// Read-only BetKing reader: switches league tabs, reads rounds, odds, standings and results. No bet-slip code.
const reader = require('./page/laLigaReader');
const { createMarketReader } = require('./page/marketReader');
const { createResultsWindow } = require('./page/resultsWindow');

const timer = (t) => { const m = /(\d{1,2}):(\d{2})/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };
const key = (label) => label.toUpperCase().replace(/[\s.]/g, '');

// "01 ARS 35 22 6 7 67 30 37 72" -> { team: 'ARS', played: 35 }
function parseLeader(text) {
  const m = /(?:^|\s)0?1\s+([A-Z]{2,4})\s+(\d{1,2})(?:\s+[+-]?\d+){7}/.exec(String(text).replace(/\s+/g, ' '));
  return m ? { team: m[1], played: +m[2] } : null;
}

function createSite({ page, url, log }) {
  const market = createMarketReader({ page, config: {} });
  const results = createResultsWindow({ page, log, listUrl: url });

  async function open(league) {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    const tabs = page.locator('[data-testid^="league-switcher-tab-"]');
    await tabs.first().waitFor({ timeout: 20000 });
    await market.clearOverlays().catch(() => {});
    await tabs.nth(league.tabIndex).click();
    await page.waitForTimeout(2500);
  }

  async function upcoming(league) {
    await open(league);
    const [round] = await reader.readRounds(page);
    const week = +(/\d+/.exec(round?.name || '') || [])[0];
    const matches = (round?.matches || []).map((m) => ({ home: m.home.toUpperCase(), away: m.away.toUpperCase() }));
    const seconds = timer(round?.timer);
    if (!week || seconds === null || matches.length < 8) throw new Error(`could not read the next ${league.name} round`);
    if (!matches.some((m) => m.home === league.fallback || m.away === league.fallback)) {
      throw new Error(`${league.fallback} is not in the round shown for ${league.name} (wrong tab, or a different team code)`);
    }
    return { week, name: round.name, matches, kickoff: Date.now() + seconds * 1000 };
  }

  async function leader() {
    await page.locator('[data-testid="standings-button"]').first().click();
    await page.waitForTimeout(1500);
    await page.getByText(/^Standings$/i).first().click().catch(() => {});
    await page.waitForTimeout(1500);
    const found = parseLeader(await page.evaluate(() => document.body.innerText));
    await results.closeWindow().catch(() => {});
    return found;
  }

  // the 1 / X / 2 odds shown on the default (Popular) view
  async function winOdds(round, match, isHome) {
    const values = await page.evaluate(({ name, home }) => {
      const text = (e) => (e?.textContent || '').trim().toUpperCase();
      const box = [...document.querySelectorAll('[data-testid="league-round"]')].find((r) => text(r.querySelector('[data-testid="round-name"]')) === name);
      const row = [...(box?.querySelectorAll('[data-testid="match"]') || [])].find((m) => text(m.querySelector('[data-testid="teams-home-name"]')) === home);
      return [...(row?.querySelectorAll('[data-testid="match-odd-value"]') || [])].map(text);
    }, { name: round.name.toUpperCase(), home: match.home });
    return values.length >= 3 ? reader.parseOdd(values[isHome ? 0 : 2]) : null;
  }

  async function marketOdd(round, match, category, label) {
    const opened = await market.openMarketCategory(category, { roundName: round.name, ...match }, { market: category });
    if (opened.status !== 'MARKET_CATEGORY_OPENED') throw new Error(`${category} did not open (${opened.status})`);
    const { grid } = await reader.readFixtureGrid(page, round.name, match.home, match.away, { expectedLabels: [label] });
    const hit = Object.entries(grid).find(([k]) => key(k) === key(label));
    const value = hit && reader.parseOdd(hit[1]);
    if (!value) throw new Error(`no ${label} odd under ${category} (saw: ${Object.keys(grid).join(', ') || 'nothing'})`);
    return value;
  }

  const cards = async (league) => (await results.readCards(league)).cards.filter((c) => c.complete);
  return { open, upcoming, leader, winOdds, marketOdd, cards };
}
module.exports = { createSite, parseLeader };
