import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Script } from "node:vm";
import { chromium } from "playwright";

const appJs = readFileSync(new URL("../app.js", import.meta.url), "utf8");
const workerJs = readFileSync(new URL("../sw.js", import.meta.url), "utf8");

// Validate JS syntax before launching Chromium.
new Script(appJs, { filename: "app.js" });
new Script(workerJs, { filename: "sw.js" });

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ serviceWorkers: "block", timezoneId: "UTC" });
await context.addInitScript(() => {
  if (!sessionStorage.getItem("__smoke_initialized")) {
    localStorage.clear();
    sessionStorage.setItem("__smoke_initialized", "1");
  }
});

const page = await context.newPage();
// Freeze the clock at December 28, 2026 1:38 AM Philippine Time (December 27, 17:38 UTC)
// so eventDay stays December 27 and Starlight projections are deterministic.
await page.clock.setFixedTime(new Date("2026-12-27T17:38:00Z"));
const pageErrors = [];
const consoleErrors = [];
const failedRequests = [];
page.on("pageerror", (err) => pageErrors.push(err.message));
page.on("console", (msg) => {
  if (msg.type() !== "error") return;
  const text = msg.text();
  const url = msg.location()?.url || "";
  // Third-party news thumbnails or fonts may 403/fail in isolated CI runners; keep same-origin & script errors strict.
  if (url && !url.startsWith("http://127.0.0.1:4173/")) return;
  consoleErrors.push(text);
});
page.on("requestfailed", (req) => {
  if (req.url().startsWith("http://127.0.0.1:4173/")) {
    failedRequests.push(`${req.url()}: ${req.failure()?.errorText}`);
  }
});

async function openTab(tab) {
  await page.locator(`.sidebar [data-tab='${tab}']`).click();
}

async function switchBanner(banner) {
  await openTab("overview");
  await page.locator(banner === "orig" ? "#btnBannerOrig" : "#btnBannerSquad").click();
}

try {
  const res = await page.goto("http://127.0.0.1:4173/", { waitUntil: "networkidle" });
  assert.equal(res?.status(), 200, "Index page must return HTTP 200");
  assert.match(await page.title(), /SUPPLY BAY/i);
  assert.equal(await page.locator("#sumPulls").textContent(), "0");
  assert.equal(await page.locator(".track-rail").getAttribute("aria-valuenow"), "0");

  // Theme toggle dark <-> light and persists on reload.
  await page.locator("#themeToggle").click();
  assert.equal(await page.locator("html").getAttribute("data-theme"), "light");
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await page.locator("html").getAttribute("data-theme"), "light");
  await page.locator("#themeToggle").click();
  assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");

  // Keyboard arrow on Dashboard switches banner tabs cleanly; Original IVE shows banner-specific labels.
  await openTab("overview");
  await page.locator("#btnBannerSquad").focus();
  await page.keyboard.press("ArrowLeft");
  assert.equal(await page.locator("#btnBannerOrig").getAttribute("aria-selected"), "true");

  await openTab("stats");
  for (const [id, expected] of [
    ["lbl_invTickets", "Original IVE tickets in inventory"],
    ["lbl_openedPulls", "Original IVE pulls already opened"],
    ["lbl_ownedTokens", "Original IVE tokens owned"],
    ["lbl_bpBought", "Original IVE Store BP bought"]
  ]) {
    assert.equal((await page.locator(`#${id}`).textContent()).trim(), expected, `Mismatch for ${id}`);
  }
  assert.equal(await page.locator("#row_bpToPlan").isVisible(), true);
  assert.equal(await page.locator("#origSharedHint").isVisible(), true);
  assert.equal(await page.locator("#squadOnlyStatsWrap").isVisible(), false);

  // Inventory numeric edit updates total pulls and persists across reload.
  await page.locator("#num_invTickets").fill("4");
  await page.locator("#num_invTickets").dispatchEvent("input");
  assert.equal(await page.locator("#sumPulls").textContent(), "4");
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await page.locator("#sumPulls").textContent(), "4");

  // Reset confirmation returns both banners to 0 / 85.
  page.once("dialog", (d) => d.accept());
  await page.locator("#btnReset").click();
  assert.equal(await page.locator("#sumPulls").textContent(), "0");

  // Test Pre-Dec 16 vs Dec 22 Reward 2 G-Coin split:
  // Wallet permanent 2,000 + Golden Egg W1+W2 (800) + Add Drops (500) + Nov Reward 1 (1,000) = 4,300 Pre-Dec 16;
  // Nov Reward 2 (2 unique items = 2,000 Dec 22 Bonus G-Coin) stays for THE SQUAD only.
  await switchBanner("squad");
  await openTab("events");
  await page.locator("#todo_egg_0 [data-val='plan']").click();
  await page.locator("#todo_egg_1 [data-val='plan']").click();
  await page.locator("#todo_one_drops [data-val='plan']").click();
  await openTab("stats");
  await page.locator("#num_currentGCoin").fill("2000");
  await page.locator("#num_currentGCoin").dispatchEvent("input");
  await page.locator("[data-opt='novIveCargoComp'][data-val='plan']").click();
  await page.locator("#rng_novIveUniqueItems").fill("2");
  await page.locator("#rng_novIveUniqueItems").dispatchEvent("input");

  // Original IVE Step 4 = Plan spends 3,750 -> leaves 550 for THE SQUAD (+ 2,000 Reward 2 + 400 Starlight counted = 2,950 in SQUAD).
  await switchBanner("orig");
  await openTab("stats");
  assert.match(await page.locator("#origPoolBannerNote").textContent(), /4,300 G-Coin/);
  await page.locator("[data-step='step4'][data-val='plan']").click();
  assert.equal(await page.locator("#sumGCoin").textContent(), "550");

  await switchBanner("squad");
  assert.match(await page.locator("#gcoinWindowNote").textContent(), /3,750/);
  assert.match(await page.locator("#sumGCoinStatus").textContent(), /2,950 in/);

  await switchBanner("orig");
  await openTab("stats");
  await page.locator("[data-step='step4'][data-val='bought']").click();

  await switchBanner("squad");
  assert.doesNotMatch(await page.locator("#gcoinWindowNote").textContent(), /reserved for Original IVE/);

  // Detailed AI-ready copy summary builds cleanly with all key sections (4-tab UI without Action Plan).
  const copySummary = await page.evaluate(() => buildProgressSummary());
  assert.match(copySummary, /\[SHARED ACCOUNT WALLET\]/);
  assert.match(copySummary, /\[BANNER 1: ORIGINAL IVE/);
  assert.match(copySummary, /\[BANNER 2: THE SQUAD/);
  assert.match(copySummary, /\[FREE EVENTS CHECKLIST/);
  assert.match(copySummary, /\[GOLDEN EGG WEB EVENT\]/);
  assert.doesNotMatch(copySummary, /\[ACTION PLAN CHECKLIST/);

  // 4 focused tabs only (no Action plan tab); static plan ledger & Best Move Right Now never mutate on toggles.
  await openTab("overview");
  assert.equal(await page.locator("[data-tab='plan']").count(), 0);
  assert.equal(await page.locator("#staticPlanGrid .advisor-box").count(), 2);
  assert.match(await page.locator("#staticPlanGrid .advisor-ledger").first().textContent(), /Original IVE complete/);
  assert.match(await page.locator("#staticPlanGrid .advisor-ledger").first().textContent(), /Rei crafted for 2,000/);
  assert.match(await page.locator("#advisorCard .card-desc").first().textContent(), /December 28 plan/);
  const stage1Ledger = await page.locator("#staticPlanGrid .advisor-ledger").first().textContent();
  assert.match(stage1Ledger, /13 leftover tokens expired December 21/);
  assert.match(await page.locator("#staticPlanGrid .advisor-move").first().textContent(), /claimed December 22 and is already inside the 510 permanent G-Coin/);
  const stage2Ledger = await page.locator("#staticPlanGrid .advisor-ledger").nth(1).textContent();
  assert.match(stage2Ledger, /1,210 \(G-Coin in your wallet/);
  assert.match(stage2Ledger, /510 permanent \+ 400 expiring January 11 \+ 300 expiring January 4/);
  assert.match(stage2Ledger, /\+ 500 \(Starter Pack/);
  assert.match(stage2Ledger, /\+ 100 \(Starlight Debut 3 Lucky box/);
  assert.match(stage2Ledger, /\+ 300 \(Starlight Debut 4 Lucky box/);
  assert.match(stage2Ledger, /2,110 planned G-Coin/);
  assert.match(stage2Ledger, /Step 4 costs 3,750/);
  assert.match(stage2Ledger, /1,640 short/);
  assert.doesNotMatch(stage2Ledger, /5,885|540 top-up/, "Plan card must use the December 28 snapshot, not the Dec 19 tally");
  const stage2Move = await page.locator("#staticPlanGrid .advisor-move").nth(1).textContent();
  assert.match(stage2Move, /Hold Step 4; do not buy it yet/);
  assert.match(stage2Move, /1,640 short/);
  assert.match(stage2Move, /1,240/);
  assert.match(stage2Move, /230,899/);
  assert.match(stage2Move, /23 Store BP tickets/);
  assert.match(stage2Move, /98 pulls/);
  assert.match(stage2Move, /1,678/);
  assert.match(stage2Move, /22,000/);
  assert.match(stage2Move, /Debut 5 at 25,000 is 3,000 short/);
  assert.match(stage2Move, /Skip-Step-4 fallback/);
  assert.match(stage2Move, /86 pulls/);
  assert.match(stage2Move, /798 tokens/);
  assert.match(stage2Move, /360 G-Coin/);
  assert.match(await page.locator("#staticPlanGrid .advisor-move").first().textContent(), /No Further Action Needed/);
  const planHtmlBefore = await page.locator("#staticPlanGrid").innerHTML();
  assert.ok((await page.locator("#countdownGrid .countdown-card").count()) >= 1);

  // Plan recommended on Free events leaves Optional events on To do, keeps static plan unchanged, and has no strikethrough even on Done.
  await openTab("events");
  assert.equal(await page.locator("#btnPlanRecommended").isVisible(), true);
  await page.locator("#btnPlanRecommended").click();
  assert.equal(await page.evaluate(() => getTaskStatus("one_vault")), "plan");
  assert.equal(await page.evaluate(() => getTaskStatus("egg_2")), "plan");
  assert.equal(await page.evaluate(() => getTaskStatus("star_1")), "plan");
  assert.equal(await page.evaluate(() => getTaskStatus("star_2")), "plan");
  assert.equal(await page.evaluate(() => getTaskStatus("star_4")), "plan");
  assert.equal(await page.evaluate(() => getTaskStatus("star_6")), "todo");
  assert.equal(await page.evaluate(() => getTaskStatus("one_born")), "todo");
  assert.equal(await page.evaluate(() => getTaskStatus("one_heat")), "todo");
  await page.locator("#todo_chk_0 [data-val='done']").click();
  const titleDecoTodo = await page.locator("#todo_one_born .todo-title").evaluate((el) => getComputedStyle(el).textDecorationLine);
  const titleDecoDone = await page.locator("#todo_chk_0 .todo-title").evaluate((el) => getComputedStyle(el).textDecorationLine);
  assert.equal(titleDecoTodo.includes("line-through"), false, "Expected no strikethrough on Free events titles");
  assert.equal(titleDecoDone.includes("line-through"), false, "Expected no strikethrough on Done Free events titles");
  assert.equal(await page.locator("#todo_one_born .todo-tier-badge").textContent(), "Optional (2+ friends)");
  await openTab("overview");
  assert.equal(await page.locator("#staticPlanGrid").innerHTML(), planHtmlBefore, "Static plan must never change");

  // Dialog accessibility: Sync opens with focus on token input and Escape restores opener focus.
  await page.locator("#btnSync").click();
  assert.equal(await page.locator("#syncModal").evaluate((el) => !el.classList.contains("hidden")), true);
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#syncModal").evaluate((el) => el.classList.contains("hidden")), true);
  assert.equal(await page.evaluate(() => document.activeElement?.id), "btnSync");

  // News panel renders items and AI briefing.
  await openTab("news");
  assert.ok((await page.locator("#newsList .news-item").count()) >= 1, "Expected rendered news items");
  assert.equal(await page.locator("#newsBrief").isHidden(), false, "Expected seeded AI news briefing");

  // Multiple Limited-Time G-Coin expiry batches sum cleanly and route late-Dec batches into Step 3.
  await openTab("stats");
  await page.locator("#num_limitedGCoin").fill("500");
  await page.locator("#num_limitedGCoin").dispatchEvent("input");
  await page.locator("#inpLimitedExpiry").fill("2026-12-16");
  await page.locator("#inpLimitedExpiry").dispatchEvent("change");
  await page.locator("#lbAmount").fill("400");
  await page.locator("#lbExpiry").fill("2026-12-26");
  await page.locator("#limitedBatchForm button[type='submit']").click();
  assert.equal(await page.locator("#limitedBatchChips .chip").count(), 1);
  await openTab("overview");
  assert.match(await page.locator("#gcoinExpiryPlan").textContent(), /Main limited-time G-Coin/);
  assert.match(await page.locator("#gcoinExpiryPlan").textContent(), /Extra limited-time batch/);

  // Starlight cumulative Debut table matches the official rewards (random Lucky G-Coin Boxes are not shown as fixed G-Coin).
  await openTab("events");
  assert.equal(await page.locator("#starlightGrid .todo-row").count(), 6);
  assert.equal(await page.locator("#starlightGrid .todo-title").nth(0).textContent(), "Starlight Debut 1 (5,000 Practice)");
  assert.equal(await page.locator("#todo_star_1 .todo-reward").textContent(), "Lucky G-Coin Box (100–10,000 G-Coin, 7-day)");
  assert.equal(await page.locator("#todo_star_2 .todo-reward").textContent(), "Crystalline – M249 skin");
  assert.equal(await page.locator("#todo_star_3 .todo-reward").textContent(), "Lucky G-Coin Box (100–10,000 G-Coin, 7-day)");
  assert.equal(await page.locator("#todo_star_4 .todo-reward").textContent(), "Lucky G-Coin Box (300–10,000 G-Coin, 7-day)");
  assert.equal(await page.locator("#todo_star_5 .todo-reward").textContent(), "LAND LOOT SURVIVE vest");
  assert.equal(await page.locator("#todo_star_6 .todo-reward").textContent(), "500 G-Coin (7-day)");
  assert.equal(await page.locator("#todo_star_6 .todo-tier-badge").textContent(), "Needs 30,000 Practice");
  const starGridText = await page.locator("#starlightGrid").textContent();
  assert.doesNotMatch(starGridText, /\+100\+|\+300\+|66%|22%|11%/);
  assert.equal(await page.locator("#lblStarlight").textContent(), "400 counted (not guaranteed)");

  // Starlight Trainee tracker range slider, stepper +, Point Shop (/03), and numeric input all stay in sync and update projections.
  await page.locator("#starlightTrackerDetails summary").click();
  await page.locator("#rng_starlightPractice").fill("5000");
  await page.locator("#rng_starlightPractice").dispatchEvent("input");
  assert.equal(await page.locator("#num_starlightPractice").inputValue(), "5000");
  await page.locator("[data-inc='starlightPractice']").click();
  assert.equal(await page.locator("#num_starlightPractice").inputValue(), "5100");
  assert.equal(await page.locator("#rng_starlightPractice").inputValue(), "5100");
  await page.locator("#rng_starlightLuckyGCoin").fill("0");
  await page.locator("#rng_starlightLuckyGCoin").dispatchEvent("input");
  assert.equal(await page.locator("#num_starlightLuckyGCoin").inputValue(), "0");
  assert.equal(await page.locator("#lblStarlight").textContent(), "Lucky boxes not counted");
  const availWithoutStar = await page.evaluate(() => calculateBanner("squad").availableGCoin);
  await page.locator("#rng_starlightLuckyGCoin").fill("200");
  await page.locator("#rng_starlightLuckyGCoin").dispatchEvent("input");
  assert.equal(await page.locator("#num_starlightLuckyGCoin").inputValue(), "200");
  assert.equal(await page.locator("#lblStarlight").textContent(), "200 counted (not guaranteed)");
  assert.equal(await page.evaluate(() => calculateBanner("squad").availableGCoin), availWithoutStar + 200);
  await page.locator("#rng_starlightPoints").fill("100");
  await page.locator("#rng_starlightPoints").dispatchEvent("input");
  assert.equal(await page.locator("#num_starlightPoints").inputValue(), "100");
  await page.locator("#starlightShopItems_0").click();
  await page.locator("[data-inc='starlightSpecialCrates']").click();
  assert.equal(await page.locator("#num_starlightSpecialCrates").inputValue(), "1");
  assert.match(await page.locator("#lblStarlightSummary").textContent(), /Debuts/);
  const starStatusText = await page.locator("#starlightTrackerStatus").textContent();
  assert.match(starStatusText, /Debut 1 \(5,000 Practice\): Lucky G-Coin Box \(100–10,000 G-Coin, 7-day\)/);
  assert.match(starStatusText, /Debut 2 \(10,000 Practice\): Crystalline – M249 skin/);
  assert.match(starStatusText, /Debut 4 \(20,000 Practice\): Lucky G-Coin Box \(300–10,000 G-Coin, 7-day\)/);
  assert.match(starStatusText, /Debut 5 \(25,000 Practice\): LAND LOOT SURVIVE vest/);
  assert.match(starStatusText, /Debut 6 \(30,000 Practice\): 500 G-Coin \(7-day\)/);
  assert.match(starStatusText, /not guaranteed income/);
  assert.match(starStatusText, /counted in your plan: 200 G-Coin/);
  assert.match(starStatusText, /Point Shop \(\/03\)/);
  assert.match(starStatusText, /250 planned/);

  // Starlight rows are checklist milestones only: toggling rows never changes G-Coin; the separate counted-box control does.
  await page.locator("#todo_star_1 [data-val='todo']").click();
  await page.locator("#todo_star_3 [data-val='todo']").click();
  await page.locator("#todo_star_4 [data-val='todo']").click();
  const remWithStarTodo = await page.evaluate(() => calculateBanner("squad").remFreeGCoin);
  await openTab("overview");
  const gcoinNoteWithStarTodo = await page.locator("#gcoinWindowNote").textContent();
  assert.match(gcoinNoteWithStarTodo, /2,300 mid-December/);
  await openTab("events");
  await page.locator("#todo_star_1 [data-val='plan']").click();
  await page.locator("#todo_star_3 [data-val='plan']").click();
  await page.locator("#todo_star_4 [data-val='plan']").click();
  assert.equal(await page.evaluate(() => calculateBanner("squad").remFreeGCoin), remWithStarTodo);
  await page.locator("#todo_star_1 [data-val='done']").click();
  assert.equal(await page.evaluate(() => calculateBanner("squad").remFreeGCoin), remWithStarTodo);
  await openTab("overview");
  assert.equal(await page.locator("#gcoinWindowNote").textContent(), gcoinNoteWithStarTodo);
  assert.doesNotMatch(gcoinNoteWithStarTodo, /2,400 mid-December/);

  // Paid route (December 28, 1:38 AM PHT snapshot): Steps 2–3 bought, Step 4 held, Starter Pack planned, premium skipped,
  // Reward 2 already inside 510 permanent G-Coin, wallet = 1,210 with 400 + 300 limited batches, 2 × minimum Starlight boxes = 2,110.
  page.once("dialog", (d) => d.accept());
  await page.locator("#btnReset").click();
  await openTab("stats");
  await page.locator("#num_currentBp").fill("195399");
  await page.locator("#num_currentBp").dispatchEvent("input");
  await page.locator("#num_currentGCoin").fill("510");
  await page.locator("#num_currentGCoin").dispatchEvent("input");
  await page.locator("#num_invTickets").fill("47");
  await page.locator("#num_invTickets").dispatchEvent("input");
  await page.locator("#num_ownedTokens").fill("108");
  await page.locator("#num_ownedTokens").dispatchEvent("input");
  await page.locator("#lbAmount").fill("400");
  await page.locator("#lbExpiry").fill("2027-01-11");
  await page.locator("#limitedBatchForm button[type='submit']").click();
  await page.locator("#lbAmount").fill("300");
  await page.locator("#lbExpiry").fill("2027-01-04");
  await page.locator("#limitedBatchForm button[type='submit']").click();
  assert.equal(await page.evaluate(() => formatFullDate("2027-01-04")), "January 4, 2027", "Game expiry dates must format in Philippine Time even on a UTC browser");
  await page.locator("[data-opt='novIveCargoComp'][data-val='done']").click();
  await page.locator("#rng_novIveUniqueItems").fill("3");
  await page.locator("#rng_novIveUniqueItems").dispatchEvent("input");
  assert.equal(await page.evaluate(() => calculateBanner("squad").compReward2GCoin), 3000, "Reward 2 adds 3,000 until marked already claimed");
  await page.locator("#chkNovReward2Claimed").check();
  assert.equal(await page.evaluate(() => calculateBanner("squad").compReward2GCoin), 0, "Already-claimed Reward 2 must add 0 G-Coin");

  // Festive Fiasco split: free track = 100 G-Coin + 14,000 BP total; premium track = 400 G-Coin + 30,000 BP total.
  assert.match(await page.locator("#bonusPassFestive").textContent(), /Survivor Pass: Festive Fiasco — free track/);
  assert.match(await page.locator("#bonusPassFestive").textContent(), /100 G-Coin \+ 14,000 BP total/);
  assert.match(await page.locator("#bonusPassFestive .bonus-value").textContent(), /\+14,000 BP.*\+ 100 G-Coin/);
  assert.match(await page.locator("#bonusPassFestivePremium").textContent(), /Festive Fiasco premium track/);
  assert.match(await page.locator("#bonusPassFestivePremium").textContent(), /400 G-Coin \+ 30,000 BP total/);
  assert.match(await page.locator("#bonusPassFestivePremium .bonus-value").textContent(), /\+30,000 BP.*\+ 400 G-Coin/);
  await page.locator("[data-opt='passFestive'][data-val='plan']").click();
  let passRes = await page.evaluate(() => { const r = calculateBanner("squad"); return { g: r.passGCoin, bp: r.passBp }; });
  assert.deepEqual(passRes, { g: 100, bp: 14000 }, "Free track Plan must add 100 G-Coin and 14,000 BP");
  await page.locator("[data-opt='passFestivePremium'][data-val='plan']").click();
  passRes = await page.evaluate(() => { const r = calculateBanner("squad"); return { g: r.passGCoin, bp: r.passBp }; });
  assert.deepEqual(passRes, { g: 500, bp: 44000 }, "Both tracks Plan must add 500 G-Coin and 44,000 BP once, not double-count");
  await page.locator("[data-opt='passFestive'][data-val='done']").click();
  passRes = await page.evaluate(() => { const r = calculateBanner("squad"); return { g: r.passGCoin, bp: r.passBp }; });
  assert.deepEqual(passRes, { g: 400, bp: 30000 }, "Free track Done + premium Plan must add only the premium 400 G-Coin and 30,000 BP");
  await page.locator("[data-opt='passFestivePremium'][data-val='none']").click();
  passRes = await page.evaluate(() => { const r = calculateBanner("squad"); return { g: r.passGCoin, bp: r.passBp }; });
  assert.deepEqual(passRes, { g: 0, bp: 0 }, "Free track Done + premium Skip must add nothing: free rewards are already in the wallet");
  await page.locator("[data-opt='starterPack'][data-val='plan']").click();
  await page.locator("[data-step='step1'][data-val='bought']").click();
  await page.locator("[data-step='step2'][data-val='bought']").click();
  await page.locator("[data-step='step3'][data-val='bought']").click();
  await page.locator("[data-step='step4'][data-val='plan']").click();
  await openTab("events");
  assert.equal(await page.locator("#eggday_2026-12-03 strong").textContent(), "3", "Golden Egg calendar day numbers must not shift in UTC");
  await page.locator("#todo_chk_3 [data-val='plan']").click();
  await page.locator("#todo_sup_4 [data-val='plan']").click();
  await page.locator("#todo_one_xmas [data-val='done']").click();
  assert.equal(await page.evaluate(() => getTaskStatus("one_heat")), "todo");
  assert.equal(await page.evaluate(() => getTaskStatus("one_vault")), "todo");
  await page.locator("#starlightTrackerDetails").evaluate((el) => { el.open = true; });
  await page.locator("#rng_starlightPractice").fill("14000");
  await page.locator("#rng_starlightPractice").dispatchEvent("input");
  await page.locator("[data-starplay='1000']").click();
  if (await page.locator("#chkStarlightIncludeToday").isChecked()) await page.locator("#chkStarlightIncludeToday").uncheck();
  await page.locator("#rng_starlightLuckyGCoin").fill("400");
  await page.locator("#rng_starlightLuckyGCoin").dispatchEvent("input");
  // Keep tokens and save G-Coin: isolate the BP-only pull ledger.
  await openTab("stats");
  await page.locator("[data-gmode='none']").click();
  await page.locator("[data-trade='none']").click();
  const dec28 = await page.evaluate(() => {
    const r = calculateBanner("squad");
    const st = r.starlightStats;
    return {
      availableGCoin: r.availableGCoin, totalBp: r.totalBp, bpTickets: r.bpTickets,
      limitedGCoinUsable: r.limitedGCoinUsable, compReward2GCoin: r.compReward2GCoin,
      stepCost: r.stepCost, totalGCoinSpent: r.totalGCoinSpent, gCoinRemaining: r.gCoinRemaining,
      passGCoin: r.passGCoin, passBp: r.passBp, starterGCoin: r.starterGCoin, starterBp: r.starterBp,
      starlightLuckyGCoin: r.starlightLuckyGCoin, starlightProjected: st.projectedTotal,
      debutsProjected: st.debutsProjected, debut3Date: st.milestoneDates[3], debut4Date: st.milestoneDates[4], debut5Date: st.milestoneDates[5],
      totalPulls: r.totalPulls, totalTokensAfterTrade: r.totalTokensAfterTrade
    };
  });
  assert.equal(dec28.limitedGCoinUsable, 700, "400 expiring Jan 11 + 300 expiring Jan 4 are both usable");
  assert.equal(dec28.compReward2GCoin, 0, "Reward 2 already claimed inside the 510 permanent G-Coin");
  assert.equal(dec28.availableGCoin, 2110, "1,210 wallet + 500 Starter + 100 Debut 3 minimum + 300 Debut 4 minimum = 2,110");
  assert.equal(dec28.passGCoin, 0, "Free Festive track already claimed; premium skipped");
  assert.equal(dec28.passBp, 0, "Free Festive track already claimed; premium skipped");
  assert.equal(dec28.starterGCoin, 500);
  assert.equal(dec28.starterBp, 10000);
  assert.equal(dec28.starlightLuckyGCoin, 400);
  assert.equal(dec28.stepCost, 3750);
  assert.equal(dec28.totalGCoinSpent, 3750);
  assert.equal(dec28.gCoinRemaining, -1640, "Step 4 is 1,640 short at the Starlight box minimums");
  assert.equal(dec28.totalBp, 230899, "195,399 + 10,000 Starter + 2,500 Check-in Event 4 + 23,000 Weekly Supply Dec 30");
  assert.equal(dec28.bpTickets, 23);
  assert.equal(dec28.totalPulls, 98, "47 inventory (includes Steps 2–3) + 25 Step 4 + 23 BP tickets + 3 milestones = 98 pulls");
  assert.equal(dec28.totalTokensAfterTrade, 1678, "108 owned + 100 Step 4 + 98 × 15 pulls = 1,678 tokens");
  assert.equal(dec28.starlightProjected, 22000, "14,000 + 8 cycles × 1,000 (Dec 28–Jan 4) = 22,000");
  assert.equal(dec28.debutsProjected, 4);
  assert.equal(dec28.debut3Date, "December 28");
  assert.equal(dec28.debut4Date, "January 2");
  assert.equal(dec28.debut5Date, undefined, "Debut 5 is 3,000 short");
  await openTab("overview");
  const dec28GNote = await page.locator("#gcoinWindowNote").textContent();
  assert.match(dec28GNote, /500 paid packs\/pass/);
  assert.match(dec28GNote, /Starlight Lucky boxes counted: 400 G-Coin/);
  const dec28Summary = await page.evaluate(() => buildProgressSummary());
  assert.match(dec28Summary, /- Starter Pack \(₱127, \+10,000 BP & \+500 G-Coin\): Plan/);
  assert.match(dec28Summary, /- Survivor Pass: Festive Fiasco free track \(100 G-Coin \+ 14,000 BP total\): Done/);
  assert.match(dec28Summary, /- Festive Fiasco premium track \(400 G-Coin \+ 30,000 BP total\): Skip/);
  assert.match(dec28Summary, /- November IVE Unique Member Items Owned: 3 \(Reward 2 = 3,000 Bonus G-Coin already claimed in wallet — not added again\)/);
  assert.match(dec28Summary, /- G-Coin counted from Starlight: 400/);

  // Optional Festive premium track before Dec 30: +400 G-Coin and +30,000 BP cuts the Step 4 gap to 1,240 and raises BP to 26 tickets.
  await openTab("stats");
  await page.locator("[data-opt='passFestivePremium'][data-val='plan']").click();
  const withPremium = await page.evaluate(() => {
    const r = calculateBanner("squad");
    return { availableGCoin: r.availableGCoin, totalBp: r.totalBp, bpTickets: r.bpTickets, remaining: r.gCoinRemaining, passGCoin: r.passGCoin, passBp: r.passBp };
  });
  assert.equal(withPremium.availableGCoin, 2510);
  assert.equal(withPremium.remaining, -1240);
  assert.equal(withPremium.passGCoin, 400);
  assert.equal(withPremium.passBp, 30000);
  assert.equal(withPremium.totalBp, 260899);
  assert.equal(withPremium.bpTickets, 26);
  await page.locator("[data-opt='passFestivePremium'][data-val='none']").click();
  assert.equal(await page.evaluate(() => calculateBanner("squad").availableGCoin), 2110);

  // Optional Weapon Vault adds 30,000 BP -> 26 tickets; with Step 4 that is 101 pulls and 1,723 tokens.
  await openTab("events");
  await page.locator("#todo_one_vault [data-val='plan']").click();
  const withVault = await page.evaluate(() => {
    const r = calculateBanner("squad");
    return { totalBp: r.totalBp, bpTickets: r.bpTickets, totalPulls: r.totalPulls, tokens: r.totalTokensAfterTrade };
  });
  assert.equal(withVault.totalBp, 260899);
  assert.equal(withVault.bpTickets, 26);
  assert.equal(withVault.totalPulls, 101);
  assert.equal(withVault.tokens, 1723);
  await page.locator("#todo_one_vault [data-val='todo']").click();
  assert.equal(await page.evaluate(() => calculateBanner("squad").totalBp), 230899);

  // Skip-Step-4 fallback with Weapon Vault: 47 + 26 BP + 3 milestones + 7 singles (1,750) = 83 pulls; 3 token trades = 86 pulls, 798 tokens, 360 G-Coin left.
  await openTab("stats");
  await page.locator("[data-step='step4'][data-val='none']").click();
  await page.locator("[data-gmode='custom']").click();
  await page.locator("#rng_customGCoinDraws").fill("7");
  await page.locator("#rng_customGCoinDraws").dispatchEvent("input");
  await page.locator("[data-trade='keep750']").click();
  await openTab("events");
  await page.locator("#todo_one_vault [data-val='plan']").click();
  const fallback = await page.evaluate(() => {
    const r = calculateBanner("squad");
    return {
      stepCost: r.stepCost, totalGCoinSpent: r.totalGCoinSpent, remaining: r.gCoinRemaining, singleDraws: r.directGCoinTickets,
      totalBp: r.totalBp, bpTickets: r.bpTickets, totalPulls: r.totalPulls, tokens: r.totalTokensAfterTrade
    };
  });
  assert.equal(fallback.stepCost, 0);
  assert.equal(fallback.singleDraws, 7);
  assert.equal(fallback.totalGCoinSpent, 1750);
  assert.equal(fallback.remaining, 360, "2,110 at box minimums − 1,750 for 7 single draws = 360 G-Coin left");
  assert.equal(fallback.totalBp, 260899);
  assert.equal(fallback.bpTickets, 26);
  assert.equal(fallback.totalPulls, 86, "47 inventory + 26 BP + 7 singles + 3 milestones = 83, then 3 token trades = 86 pulls");
  assert.equal(fallback.tokens, 798, "798 tokens remain: enough for the 750 emote, not the 500 gear");
  await openTab("overview");

  // Token pools stay separate: Original IVE reserves 2,000 for Rei, THE SQUAD reserves 750 for the emote.
  // Move the frozen clock before December 21 so the Original IVE token expiry note is active for this check.
  await page.clock.setFixedTime(new Date("2026-12-20T12:00:00+08:00"));
  await switchBanner("orig");
  await openTab("stats");
  await page.locator("#num_ownedTokens").fill("1513");
  await page.locator("#num_ownedTokens").dispatchEvent("input");
  assert.equal(await page.locator("#tradeKeepBtn").textContent(), "Keep 2,000 for Rei");
  await page.locator("#tradeKeepBtn").click();
  await openTab("overview");
  assert.equal(await page.locator("#sumPulls").textContent(), "0");
  assert.equal(await page.locator("#sumTokens").textContent(), "1,513");
  const origTokenNote = await page.locator("#origTokenExpiryNote").textContent();
  assert.match(origTokenNote, /only buy Original IVE items/);
  assert.doesNotMatch(origTokenNote, /Renegade/, "Original IVE tokens must never point at THE SQUAD emote");
  await openTab("stats");
  await page.locator("#num_ownedTokens").fill("13");
  await page.locator("#num_ownedTokens").dispatchEvent("input");
  await openTab("overview");
  assert.equal(await page.locator("#sumTokens").textContent(), "13");
  assert.match(await page.locator("#origTokenExpiryNote").textContent(), /below the 200-token ticket trade/);
  assert.match(await page.locator("#sumTokenGoal").textContent(), /Too few tokens to use/);
  await switchBanner("squad");
  await openTab("stats");
  assert.equal(await page.locator("#tradeKeepBtn").textContent(), "Save 750 for emote");
  await openTab("overview");
  assert.doesNotMatch(await page.locator("#staticPlanGrid .advisor-move").first().textContent(), /Renegade Emote Set \(750\) plus/);

  // Clean reset at end + responsive overflow check across 320px..1280px (including expanded Starlight Point Shop steppers).
  page.once("dialog", (d) => d.accept());
  await page.locator("#btnReset").click();
  await openTab("events");
  await page.locator("#starlightTrackerDetails").evaluate((el) => { el.open = true; });
  await page.setViewportSize({ width: 390, height: 844 });
  const stepperOverflow = await page.evaluate(() => {
    const box = document.getElementById("starlightPointControls").getBoundingClientRect();
    const btns = Array.from(document.querySelectorAll("#starlightPointControls .stepper-btn"));
    return btns.some((btn) => btn.getBoundingClientRect().right > box.right + 1);
  });
  assert.equal(stepperOverflow, false, "Point Shop stepper button overflows container at 390px");
  await page.setViewportSize({ width: 1280, height: 800 });
  await openTab("overview");
  for (const [width, height] of [[320, 640], [390, 844], [768, 1024], [1280, 800]]) {
    await page.setViewportSize({ width, height });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    assert.equal(overflow, false, `Horizontal overflow detected at ${width}px`);
  }

  assert.deepEqual(pageErrors, [], `Uncaught page errors: ${pageErrors.join("; ")}`);
  assert.deepEqual(consoleErrors, [], `Console errors: ${consoleErrors.join("; ")}`);
  assert.deepEqual(failedRequests, [], `Same-origin request failures: ${failedRequests.join("; ")}`);
  console.log("All SUPPLY BAY smoke tests passed.");
} finally {
  await browser.close();
}
