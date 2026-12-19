#!/usr/bin/env node
// Balance harness: a simple bot plays AEGIS through the real keyboard controls
// in headless Chromium and reports how far runs get and what kills them.
//
//   npm i -D playwright && npx playwright install chromium   (once)
//   node tools/sim.js                 # 50 runs
//   node tools/sim.js --runs 200      # more runs, steadier numbers
//   node tools/sim.js --json          # machine-readable summary
//   node tools/sim.js --smart         # bot also dodges red tiles and uses Nova/Ward
//
// The bot is deliberately naive: it walks the shortest path to the stairs,
// attacks whatever is adjacent, drinks a vial under 35% vitality and always
// takes the first level-up choice. It does NOT dodge telegraphs, so treat the
// numbers as a floor for difficulty, and compare runs before/after a change.
// --smart adds what a careful new player does: step off red tiles, Nova when
// two or more foes are close, Ward when low with no vial.
// Exits 1 if any page error was thrown.

const path = require("path");
const { chromium } = require("playwright");

const args = process.argv.slice(2);
const RUNS = Number((args[args.indexOf("--runs") + 1]) || 50) || 50;
const JSON_OUT = args.includes("--json");
const SMART = args.includes("--smart");
const MAX_STEPS = 3000;
const url = "file://" + path.resolve(__dirname, "..", "index.html");

const decide = (smart) => {
  if (gameOver) return { over: true, depth, won: /ASCENDED/.test(document.getElementById("overlayTitle").innerText),
    cause: (GUIDE.lastHit && GUIDE.lastHit.hpAfter <= 0) ? GUIDE.lastHit.label.replace(/^The /, "").replace(/ (strikes|barrels into|finds|tears) you$|'s shot.*$/, "") : "environment" };
  if (choiceQueue.length) return { key: "1" };
  const live = enemies.filter(e => e.hp > 0);
  const adj = live.find(e => Math.abs(e.x - player.x) + Math.abs(e.y - player.y) === 1);
  if (player.hp < player.maxHp * 0.35 && inventory.indexOf("Vial of Ichor") >= 0) return { key: "q" };
  const dir = (dx, dy) => dx > 0 ? "ArrowRight" : dx < 0 ? "ArrowLeft" : dy > 0 ? "ArrowDown" : "ArrowUp";
  if (smart) {
    // loop guard: if we keep revisiting the same tiles, stop dodging for a while and push on
    const H = window.__simHist || (window.__simHist = []);
    H.push(player.x + "," + player.y + "," + depth); if (H.length > 12) H.shift();
    const looping = H.filter(h => h === H[H.length - 1]).length >= 4;
    if (looping) window.__simNoDodge = 6;
    const noDodge = (window.__simNoDodge = Math.max(0, (window.__simNoDodge || 0) - 1)) > 0;
    const TH = threatTiles(), threatened = (x, y) => !noDodge && !!TH[x + "," + y];
    const near = live.filter(e => visible.has(e.x + "," + e.y) && Math.abs(e.x - player.x) + Math.abs(e.y - player.y) <= 3);
    if (player.hp < player.maxHp * 0.4 && inventory.indexOf("Vial of Ichor") < 0 && corruption < 85) return { key: "4" };
    if (near.length >= 2 && corruption < 75 && !near.every(e => e.st && (e.st.frozen > 0 || e.st.chill === 2))) return { key: "3" };
    if (threatened(player.x, player.y)) {
      const safe = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => [player.x + dx, player.y + dy])
        .filter(([x, y]) => !isWall(x, y) && !enemyAt(x, y) && !threatened(x, y));
      if (safe.length) return { key: dir(safe[0][0] - player.x, safe[0][1] - player.y) };
    }
    if (adj && adj.st && adj.st.frozen > 0) return { key: dir(adj.x - player.x, adj.y - player.y) };
  }
  if (adj) return { key: dir(adj.x - player.x, adj.y - player.y) };
  const tgt = stairs.x >= 0 ? stairs : live[0];
  if (!tgt) return { key: "e" };
  const k = (x, y) => x + "," + y, prev = { [k(player.x, player.y)]: null }, q = [[player.x, player.y]];
  while (q.length) {
    const [x, y] = q.shift(); if (x === tgt.x && y === tgt.y) break;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (isWall(nx, ny) || k(nx, ny) in prev) continue;
      prev[k(nx, ny)] = [x, y]; q.push([nx, ny]);
    }
  }
  if (!(k(tgt.x, tgt.y) in prev)) return { key: "e" };
  let step = [tgt.x, tgt.y];
  while (prev[k(...step)] && !(prev[k(...step)][0] === player.x && prev[k(...step)][1] === player.y)) step = prev[k(...step)];
  return { key: dir(step[0] - player.x, step[1] - player.y) };
};

(async () => {
  const browser = await chromium.launch();
  const runs = [];
  let errors = [];
  for (let r = 0; r < RUNS; r++) {
    const ctx = await browser.newContext();
    // skip the first-run controls card; tips still fire
    await ctx.addInitScript(() => localStorage.setItem("aegis_guide_v1", JSON.stringify({ cardSeen: true, tips: {} })));
    const page = await ctx.newPage();
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(url);
    await page.waitForFunction(() => typeof player !== "undefined" && map.length > 0);
    let steps = 0, res = null;
    while (steps < MAX_STEPS) {
      const s = await page.evaluate(decide, SMART);
      if (s.over) { res = s; break; }
      await page.keyboard.press(s.key); steps++;
    }
    runs.push(res ? { steps, depth: res.depth, won: res.won, cause: res.won ? "-" : (res.cause === "blast" ? "Marrow Hound (blast)" : res.cause) }
                  : { steps, depth: await page.evaluate(() => depth), won: false, cause: "timeout" });
    await ctx.close();
  }
  await browser.close();

  const by = (f) => runs.reduce((m, x) => (m[f(x)] = (m[f(x)] || 0) + 1, m), {});
  const sorted = runs.map(x => x.steps).sort((a, b) => a - b);
  const summary = {
    runs: RUNS,
    wins: runs.filter(x => x.won).length,
    deepestFloor: by(x => x.depth),
    diedWithin10Steps: runs.filter(x => !x.won && x.steps < 10).length,
    medianSteps: sorted[Math.floor(sorted.length / 2)],
    killedBy: by(x => x.cause),
    pageErrors: [...new Set(errors)],
  };
  if (JSON_OUT) console.log(JSON.stringify(summary, null, 2));
  else {
    console.log(`AEGIS balance sim — ${RUNS} runs` + (SMART ? " (smart bot)" : ""));
    console.log(`  wins:                ${summary.wins}`);
    console.log(`  deepest floor:       ` + Object.entries(summary.deepestFloor).map(([d, n]) => `F${d}:${n}`).join("  "));
    console.log(`  died within 10 steps: ${summary.diedWithin10Steps}`);
    console.log(`  median steps:        ${summary.medianSteps}`);
    console.log(`  killed by:           ` + Object.entries(summary.killedBy).sort((a, b) => b[1] - a[1]).map(([c, n]) => `${c} ${n}`).join(", "));
    console.log(`  page errors:         ${summary.pageErrors.length ? summary.pageErrors.join(" | ") : "none"}`);
  }
  process.exit(errors.length ? 1 : 0);
})();
