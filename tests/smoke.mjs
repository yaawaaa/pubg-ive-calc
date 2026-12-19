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
const context = await browser.newContext({ serviceWorkers: "block" });
await context.addInitScript(() => {
  if (!sessionStorage.getItem("__smoke_initialized")) {
    localStorage.clear();
    sessionStorage.setItem("__smoke_initialized", "1");
  }
});

const page = await context.newPage();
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

  // Original IVE Step 4 = Plan spends 3,750 -> leaves 550 for THE SQUAD (+ 2,000 Reward 2 + 200 Starlight counted = 2,750 in SQUAD).
  await switchBanner("orig");
  await openTab("stats");
  assert.match(await page.locator("#origPoolBannerNote").textContent(), /4,300 G-Coin/);
  await page.locator("[data-step='step4'][data-val='plan']").click();
  assert.equal(await page.locator("#sumGCoin").textContent(), "550");

  await switchBanner("squad");
  assert.match(await page.locator("#gcoinWindowNote").textContent(), /3,750/);
  assert.match(await page.locator("#sumGCoinStatus").textContent(), /2,750 in/);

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
  const stage2Ledger = await page.locator("#staticPlanGrid .advisor-ledger").nth(1).textContent();
  assert.match(stage2Ledger, /185 \(G-Coin in your wallet/);
  assert.match(stage2Ledger, /3,000/);
  assert.match(stage2Ledger, /5,885 planned G-Coin/);
  assert.match(stage2Ledger, /Starter Pack/);
  assert.match(stage2Ledger, /2 × 100 assumed/);
  assert.match(stage2Ledger, /Weekend Heatwave/);
  assert.match(stage2Ledger, /Festive Fiasco premium track/);
  assert.match(stage2Ledger, /6,425/);
  assert.match(stage2Ledger, /add 540/);
  assert.doesNotMatch(stage2Ledger, /4,385 guaranteed/, "Plan card must use the new 5,885 tally");
  const stage2Move = await page.locator("#staticPlanGrid .advisor-move").nth(1).textContent();
  assert.match(stage2Move, /Keep Steps 2–4 planned/);
  assert.match(stage2Move, /540 more than the 5,885 tally/);
  assert.match(stage2Move, /gap is 740/);
  assert.match(stage2Move, /1,040/);
  assert.match(stage2Move, /8 Store BP tickets/);
  assert.match(stage2Move, /194,576/);
  assert.match(stage2Move, /274,576/);
  assert.match(stage2Move, /1,483/);
  assert.match(stage2Move, /24,000/);
  assert.match(stage2Move, /Debut 5 at 25,000 is 1,000 short/);
  assert.match(stage2Move, /Debut 4's 300–10,000 box/);
  assert.match(stage2Move, /not reachable from the daily pace alone/);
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
  assert.equal(await page.locator("#lblStarlight").textContent(), "200 counted (not guaranteed)");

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

  // Paid route (Dec 19 snapshot): Festive free track Done + premium Plan + Starter Pack + Steps 2–4 + counted Starlight boxes + skipped Weapon Vault = 5,885 G-Coin / 274,576 BP, 540 short of Steps 2–4.
  page.once("dialog", (d) => d.accept());
  await page.locator("#btnReset").click();
  await openTab("stats");
  await page.locator("#num_currentBp").fill("143576");
  await page.locator("#num_currentBp").dispatchEvent("input");
  await page.locator("#num_currentGCoin").fill("185");
  await page.locator("#num_currentGCoin").dispatchEvent("input");
  await page.locator("#num_invTickets").fill("24");
  await page.locator("#num_invTickets").dispatchEvent("input");
  await page.locator("#num_ownedTokens").fill("16");
  await page.locator("#num_ownedTokens").dispatchEvent("input");
  await page.locator("[data-opt='novIveCargoComp'][data-val='done']").click();
  await page.locator("#rng_novIveUniqueItems").fill("3");
  await page.locator("#rng_novIveUniqueItems").dispatchEvent("input");
  await page.locator("[data-opt='passFestive'][data-val='done']").click();
  assert.equal(await page.evaluate(() => calculateBanner("squad").passGCoin), 0, "Done Festive pass must not add G-Coin again");
  assert.equal(await page.evaluate(() => calculateBanner("squad").passBp), 0, "Done Festive pass must not add BP again");
  await page.locator("[data-opt='passFestivePremium'][data-val='plan']").click();
  await page.locator("[data-opt='starterPack'][data-val='plan']").click();
  for (const step of ["step2", "step3", "step4"]) {
    await page.locator(`[data-step='${step}'][data-val='plan']`).click();
  }
  await openTab("events");
  for (const id of ["egg_2", "egg_3", "ren_2", "one_heat", "one_xmas", "sup_2", "sup_3", "sup_4", "chk_2", "chk_3"]) {
    await page.locator(`#todo_${id} [data-val='plan']`).click();
  }
  assert.equal(await page.evaluate(() => getTaskStatus("one_vault")), "todo");
  // Keep tokens and save G-Coin: isolate the BP-only pull ledger.
  await openTab("stats");
  await page.locator("[data-gmode='none']").click();
  await page.locator("[data-trade='none']").click();
  const paidRoute = await page.evaluate(() => {
    const r = calculateBanner("squad");
    return {
      availableGCoin: r.availableGCoin, totalBp: r.totalBp, bpTickets: r.bpTickets,
      stepCost: r.stepCost, totalGCoinSpent: r.totalGCoinSpent, gCoinRemaining: r.gCoinRemaining,
      passGCoin: r.passGCoin, starterGCoin: r.starterGCoin, starlightLuckyGCoin: r.starlightLuckyGCoin,
      starterBp: r.starterBp, passBp: r.passBp, totalPulls: r.totalPulls, totalTokensAfterTrade: r.totalTokensAfterTrade
    };
  });
  assert.equal(paidRoute.availableGCoin, 5885, "Premium + Starter + Heatwave + 2x100 Starlight + free events + wallet must equal 5,885");
  assert.equal(paidRoute.totalBp, 274576, "BP with free events, premium track, and Starter Pack (Weapon Vault skipped) must equal 274,576");
  assert.equal(paidRoute.bpTickets, 27);
  assert.equal(paidRoute.passGCoin, 400, "Done free track adds 0; premium track adds 400 G-Coin");
  assert.equal(paidRoute.passBp, 37000, "Done free track adds 0; premium track adds 37,000 BP");
  assert.equal(paidRoute.starterGCoin, 500);
  assert.equal(paidRoute.starterBp, 10000);
  assert.equal(paidRoute.starlightLuckyGCoin, 200);
  assert.equal(paidRoute.stepCost, 6425);
  assert.equal(paidRoute.totalGCoinSpent, 6425);
  assert.equal(paidRoute.gCoinRemaining, -540);
  assert.equal(paidRoute.totalPulls, 104, "24 inventory + 2 RENEGADE + 48 steps + 27 BP tickets + 3 milestones = 104 pulls");
  assert.equal(paidRoute.totalTokensAfterTrade, 1768);
  await openTab("overview");
  const paidGNote = await page.locator("#gcoinWindowNote").textContent();
  assert.match(paidGNote, /900 paid packs\/pass/);
  assert.match(paidGNote, /Starlight Lucky boxes counted: 200 G-Coin/);
  const paidSummary = await page.evaluate(() => buildProgressSummary());
  assert.match(paidSummary, /- Starter Pack \(₱127, \+10,000 BP & \+500 G-Coin\): Plan/);
  assert.match(paidSummary, /- Survivor Pass: Festive Fiasco .*: Done/);
  assert.match(paidSummary, /- Festive Fiasco premium track .*: Plan/);
  assert.match(paidSummary, /- G-Coin counted from Starlight: 200/);
  await openTab("events");
  await page.locator("#todo_one_vault [data-val='plan']").click();
  assert.equal(await page.evaluate(() => calculateBanner("squad").totalBp), 304576);
  assert.equal(await page.evaluate(() => calculateBanner("squad").bpTickets), 30);
  await page.locator("#todo_one_vault [data-val='todo']").click();
  assert.equal(await page.evaluate(() => calculateBanner("squad").totalBp), 274576);
  await openTab("overview");

  // Token pools stay separate: Original IVE reserves 2,000 for Rei, THE SQUAD reserves 750 for the emote.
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
