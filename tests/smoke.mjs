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

async function fillNum(id, value) {
  await page.locator(`#${id}`).fill(String(value));
  await page.locator(`#${id}`).dispatchEvent("input");
}

try {
  const res = await page.goto("http://127.0.0.1:4173/", { waitUntil: "networkidle" });
  assert.equal(res?.status(), 200, "Index page must return HTTP 200");
  assert.match(await page.title(), /SUPPLY BAY/i);
  assert.equal(await page.locator("#sumPulls").textContent(), "0");
  assert.equal(await page.locator(".track-rail").getAttribute("aria-valuenow"), "0");

  // Fresh defaults: THE SQUAD is the active banner; Christmas Dinner! tracker starts at 7 spins used + 6 tickets on hand.
  assert.equal(await page.locator("#btnBannerSquad").getAttribute("aria-selected"), "true");
  await openTab("events");
  assert.equal(await page.locator("#num_xmasSpinsUsed").inputValue(), "7");
  assert.equal(await page.locator("#num_xmasTicketsOnHand").inputValue(), "6");
  assert.equal(await page.locator("#rng_xmasSpinsUsed").inputValue(), "7");
  assert.equal(await page.locator("#rng_xmasTicketsOnHand").inputValue(), "6");
  assert.equal(await page.locator("#lbl_xmasSpinsUsed").textContent(), "Christmas Dinner! spins used");
  assert.equal(await page.locator("#lbl_xmasTicketsOnHand").textContent(), "Christmas Dinner! spin tickets on hand");
  assert.equal(await page.locator("#todo_one_xmas_10 .todo-title").textContent(), "Christmas Dinner! (10 Spins)");
  assert.equal(await page.locator("#todo_one_xmas_20 .todo-title").textContent(), "Christmas Dinner! (20 Spins)");
  assert.equal(await page.locator("#todo_one_xmas_20 .todo-tier-badge").textContent(), "Conditional (check spin tracker)");
  // Fresh defaults: Starlight Lucky boxes are random 7-day rewards, so 0 are counted until an actual roll is entered.
  assert.equal(await page.locator("#num_starlightLuckyGCoin").inputValue(), "0");
  assert.equal(await page.locator("#lblStarlight").textContent(), "Lucky boxes not counted");
  assert.match(await page.locator("#starlightTrackerStatus").textContent(), /none are counted in your plan\. Enter the actual rolls when claimed/);
  assert.equal(await page.evaluate(() => calculateBanner("squad").starlightLuckyGCoin), 0);
  await openTab("overview");

  // Theme toggle dark <-> light and persists on reload.
  await page.locator("#themeToggle").click();
  assert.equal(await page.locator("html").getAttribute("data-theme"), "light");
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await page.locator("html").getAttribute("data-theme"), "light");
  await page.locator("#themeToggle").click();
  assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");

  // Keyboard arrow on Dashboard switches to the retired Original IVE history view.
  await openTab("overview");
  await page.locator("#btnBannerSquad").focus();
  await page.keyboard.press("ArrowLeft");
  assert.equal(await page.locator("#btnBannerOrig").getAttribute("aria-selected"), "true");
  assert.equal(await page.locator("#heroTitle").textContent(), "Original IVE — Retired");
  assert.match(await page.locator("#heroSub").textContent(), /Kept as read-only history/);
  assert.match(await page.locator("#gap85Text").textContent(), /Original IVE ended/);

  // Original IVE is retired to read-only history: record visible, planning controls hidden.
  await openTab("stats");
  for (const [id, expected] of [
    ["lbl_invTickets", "Original IVE tickets in inventory (ended)"],
    ["lbl_openedPulls", "Original IVE pulls already opened"],
    ["lbl_ownedTokens", "Original IVE tokens owned at end"],
    ["lbl_bpBought", "Original IVE Store BP bought"]
  ]) {
    assert.equal((await page.locator(`#${id}`).textContent()).trim(), expected, `Mismatch for ${id}`);
  }
  assert.equal(await page.locator("#statsSectionTitle").textContent(), "Original IVE — read-only history");
  assert.equal(await page.locator("#origRecordBox").isVisible(), true, "Original IVE read-only record must be visible");
  assert.match(await page.locator("#origRecordBox").textContent(), /Original IVE final record \(read-only\)/);
  assert.match(await page.locator("#origRecordBox").textContent(), /cannot be planned/);
  assert.equal(await page.locator("#progressControls").isVisible(), false, "Original IVE planning controls must be hidden");
  assert.equal(await page.locator("#row_bpToPlan").count(), 0, "Retired Original IVE BP planning slider must be removed");
  for (const id of ["stepUpCard", "passesCard", "tokenTradeCard", "customCard"]) {
    assert.equal(await page.locator(`#${id}`).isVisible(), false, `#${id} must be hidden on retired Original IVE tab`);
  }
  assert.equal(await page.locator("#origSharedHint").isVisible(), false);
  await openTab("events");
  assert.equal(await page.locator("#origEventsNotice").isVisible(), true);
  assert.match(await page.locator("#origEventsNotice").textContent(), /free events now count only toward THE SQUAD/);
  assert.equal(await page.locator("#squadEventsWrap").isVisible(), false, "Squad free-event checklist must be hidden on Original IVE tab");

  // The "Switch to THE SQUAD events" button returns to the active banner.
  await page.locator("#btnGoSquadEvents").click();
  assert.equal(await page.locator("#btnBannerSquad").getAttribute("aria-selected"), "true");
  assert.equal(await page.locator("#heroTitle").textContent(), "THE SQUAD (IVE) Pull Calculator");
  assert.equal(await page.locator("#squadEventsWrap").isVisible(), true);
  assert.equal(await page.locator("#origEventsNotice").isVisible(), false);
  await openTab("stats");
  assert.equal(await page.locator("#progressControls").isVisible(), true);
  assert.equal(await page.locator("#stepUpCard").isVisible(), true);
  assert.equal(await page.locator("#origRecordBox").isVisible(), false);

  // Inventory numeric edit updates total pulls and persists across reload (reload reopens on THE SQUAD).
  await fillNum("num_invTickets", 4);
  assert.equal(await page.locator("#sumPulls").textContent(), "4");
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await page.locator("#sumPulls").textContent(), "4");
  assert.equal(await page.locator("#btnBannerSquad").getAttribute("aria-selected"), "true");

  // Reset confirmation returns the active banner to 0 / 85 and the tracker to its 7 / 6 defaults.
  page.once("dialog", (d) => d.accept());
  await page.locator("#btnReset").click();
  assert.equal(await page.locator("#sumPulls").textContent(), "0");
  assert.equal(await page.evaluate(() => calculateBanner("squad").xmasStats.used), 7);
  assert.equal(await page.evaluate(() => calculateBanner("squad").xmasStats.tickets), 6);

  // Legacy saved state migration (v63 and older): activeBanner "orig" reopens on THE SQUAD,
  // legacy one_xmas "done" is NOT treated as claimed, missing spin-tracker keys default to 7 / 6.
  await page.evaluate(() => {
    const legacy = JSON.parse(JSON.stringify(state));
    legacy.activeBanner = "orig";
    legacy.doneTasks = { one_xmas: "done", egg_2: "plan" };
    legacy.starlightLuckyGCoin = 200;
    delete legacy.xmasSpinsUsed;
    delete legacy.xmasTicketsOnHand;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(legacy));
  });
  await page.reload({ waitUntil: "networkidle" });
  const migDone = await page.evaluate(() => ({
    active: state.activeBanner,
    one10: getTaskStatus("one_xmas_10"),
    one20: getTaskStatus("one_xmas_20"),
    used: state.xmasSpinsUsed,
    tickets: state.xmasTicketsOnHand,
    starlight: state.starlightLuckyGCoin,
    hasLegacy: Object.prototype.hasOwnProperty.call(state.doneTasks, "one_xmas"),
    egg2: getTaskStatus("egg_2")
  }));
  assert.deepEqual(migDone, {
    active: "squad", one10: "todo", one20: "todo", used: 7, tickets: 6, starlight: 200, hasLegacy: false, egg2: "plan"
  }, "Legacy state must reopen on THE SQUAD with one_xmas done reset and tracker defaults");
  assert.equal(await page.locator("#btnBannerSquad").getAttribute("aria-selected"), "true");
  await openTab("events");
  assert.equal(await page.locator("#num_xmasSpinsUsed").inputValue(), "7");
  assert.equal(await page.locator("#num_xmasTicketsOnHand").inputValue(), "6");
  // Legacy one_xmas "plan" carries over only to the reachable 10-spin milestone (+200), never the 20-spin one (+300).
  await page.evaluate(() => {
    const legacy = JSON.parse(localStorage.getItem(STORAGE_KEY));
    legacy.activeBanner = "orig";
    legacy.doneTasks = { one_xmas: "plan" };
    legacy.starlightLuckyGCoin = 0;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(legacy));
  });
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await page.evaluate(() => getTaskStatus("one_xmas_10")), "plan");
  assert.equal(await page.evaluate(() => getTaskStatus("one_xmas_20")), "todo");
  assert.equal(await page.evaluate(() => calculateBanner("squad").xmasTenGCoin), 200);
  assert.equal(await page.evaluate(() => calculateBanner("squad").xmasTwentyGCoin), 0);
  page.once("dialog", (d) => d.accept());
  await page.locator("#btnReset").click();
  assert.equal(await page.evaluate(() => getTaskStatus("one_xmas_10")), "todo");

  // Retired Original IVE no longer reserves G-Coin or BP: plan shared sources, then plan THE SQUAD Step 4.
  // Wallet permanent 2,000 + Golden Egg W1+W2 (800) + Add Drops (500) + Nov Reward 1 (1,000) + Reward 2 (2,000) = 6,300 (Starlight counted 0 by default).
  await openTab("events");
  await page.locator("#todo_egg_0 [data-val='plan']").click();
  await page.locator("#todo_egg_1 [data-val='plan']").click();
  await page.locator("#todo_one_drops [data-val='plan']").click();
  await openTab("stats");
  await fillNum("num_currentGCoin", 2000);
  await page.locator("[data-opt='novIveCargoComp'][data-val='plan']").click();
  await page.locator("#rng_novIveUniqueItems").fill("2");
  await page.locator("#rng_novIveUniqueItems").dispatchEvent("input");
  await page.locator("[data-gmode='none']").click();
  await page.locator("[data-step='step4'][data-val='plan']").click();
  const retiredReserve = await page.evaluate(() => {
    const r = calculateBanner("squad");
    const o = calculateBanner("orig");
    return {
      squadAvailable: r.availableGCoin, squadRemaining: r.gCoinRemaining, squadStepCost: r.stepCost,
      origGCoinReserved: r.origGCoinReserved, origBpReserved: r.origBpReserved,
      origRetired: o.retired, origTotalBp: o.totalBp, origSpent: o.totalGCoinSpent, origStepCost: o.stepCost
    };
  });
  assert.equal(retiredReserve.squadAvailable, 6300, "Full shared pool counts toward THE SQUAD; Starlight defaults to 0; nothing is reserved for Original IVE");
  assert.equal(retiredReserve.squadRemaining, 2550, "6,300 − 3,750 THE SQUAD Step 4 = 2,550 left");
  assert.equal(retiredReserve.origGCoinReserved, 0);
  assert.equal(retiredReserve.origBpReserved, 0);
  assert.equal(retiredReserve.origRetired, true);
  assert.equal(retiredReserve.origTotalBp, 0);
  assert.equal(retiredReserve.origSpent, 0);
  assert.equal(retiredReserve.origStepCost, 0);
  assert.equal(await page.locator("#sumGCoin").textContent(), "2,550");
  await openTab("overview");
  const gNoteAfterShared = await page.locator("#gcoinWindowNote").textContent();
  assert.doesNotMatch(gNoteAfterShared, /reserved for Original IVE/);
  assert.match(gNoteAfterShared, /Starlight Lucky G-Coin Boxes are random and not counted/);
  assert.doesNotMatch(gNoteAfterShared, /Starlight Lucky boxes counted/);
  assert.match(gNoteAfterShared, /1,300 still on To Do/);
  assert.doesNotMatch(gNoteAfterShared, /paid packs\/pass/, "No pass or Starter Pack planned in this scenario");
  assert.doesNotMatch(await page.locator("#gcoinExpiryPlan").textContent(), /reserved for the Original IVE plan/);
  await switchBanner("orig");
  await openTab("stats");
  assert.equal(await page.locator("[data-step='step4'][data-val='plan']").isVisible(), false, "Original IVE Step 4 cannot be planned anymore");
  await switchBanner("squad");

  // Detailed AI-ready copy summary builds cleanly with all key sections (4-tab UI without Action Plan).
  const copySummary = await page.evaluate(() => buildProgressSummary());
  assert.match(copySummary, /\[SHARED ACCOUNT WALLET\]/);
  assert.match(copySummary, /\[BANNER 1: ORIGINAL IVE \(RETIRED/);
  assert.match(copySummary, /\[BANNER 2: THE SQUAD/);
  assert.match(copySummary, /\[FREE EVENTS CHECKLIST/);
  assert.match(copySummary, /\[CHRISTMAS DINNER! SPIN TRACKER\]/);
  assert.match(copySummary, /\[GOLDEN EGG WEB EVENT\]/);
  assert.doesNotMatch(copySummary, /\[ACTION PLAN CHECKLIST/);

  // 4 focused tabs only (no Action plan tab); static plan ledger & Best Move never mutate on toggles.
  await openTab("overview");
  assert.equal(await page.locator("[data-tab='plan']").count(), 0);
  assert.equal(await page.locator("#staticPlanGrid .advisor-box").count(), 2);
  const stage1Ledger = await page.locator("#staticPlanGrid .advisor-ledger").first().textContent();
  assert.match(stage1Ledger, /Original IVE complete/);
  assert.match(stage1Ledger, /Rei crafted for 2,000/);
  assert.match(stage1Ledger, /no longer reserves G-Coin or BP/);
  assert.match(stage1Ledger, /13 leftover tokens expired December 21/);
  assert.match(await page.locator("#advisorCard .card-desc").first().textContent(), /December 31 plan \(10:10 PM Philippine Time snapshot\)/);
  assert.match(await page.locator("#advisorCard .card-desc").first().textContent(), /The 2,710 G-Coin tally is the wallet alone: 1,010 permanent \+ 350 expiring January 11 \+ 1,350 expiring January 7 \(includes the Christmas Dinner! wheel drops and Debut 3’s 200\)/);
  assert.match(await page.locator("#advisorCard .card-desc").first().textContent(), /No box minimum is assumed/);
  assert.match(await page.locator("#staticPlanGrid .advisor-move").first().textContent(), /claimed December 22 and is already inside the permanent G-Coin/);
  assert.match(await page.locator("#staticPlanGrid .advisor-move").first().textContent(), /Starter Pack bought and marked Done/);
  assert.match(await page.locator("#staticPlanGrid .advisor-move").first().textContent(), /23 Store BP tickets planned for 98 pulls/);
  const stage2Ledger = await page.locator("#staticPlanGrid .advisor-ledger").nth(1).textContent();
  assert.match(stage2Ledger, /2,710 \(G-Coin in your wallet — 1,010 permanent \+ 350 expiring January 11 \+ 1,350 expiring January 7, including the Christmas Dinner! wheel drops and Debut 3’s 200\)/);
  assert.match(stage2Ledger, /\+ 0 \(Starter Pack — bought and marked Done; its \+500 G-Coin and \+10,000 BP are already inside the wallet\)/);
  assert.match(stage2Ledger, /\+ 0 \(Starlight Lucky boxes counted — Debut 4 not opened yet; random 7-day box, 300–10,000 G-Coin, not guaranteed\)/);
  assert.match(stage2Ledger, /2,710 planned G-Coin before Step 4/);
  assert.match(stage2Ledger, /Step 4 costs 3,750/);
  assert.match(stage2Ledger, /1,040 short/);
  assert.match(stage2Ledger, /no Lucky box minimum is counted — Debut 4’s roll of 1,040 or more covers it outright/);
  assert.doesNotMatch(stage2Ledger, /2,110|1,640|1,440|100–10,000|5,885|540 top-up/, "Plan card must use the December 31 10:10 PM snapshot and the 300–10,000 Debut 4 box");
  const stage2Move = await page.locator("#staticPlanGrid .advisor-move").nth(1).textContent();
  assert.match(stage2Move, /Best Move for An Yujin|Best Move for An Yujin \(98 \/ 85\)/);
  assert.match(stage2Move, /Hold Step 4; do not buy it yet/);
  assert.match(stage2Move, /Starter Pack is bought and Done \(its \+500 G-Coin and \+10,000 BP are already inside the wallet\)/);
  assert.match(stage2Move, /Debut 3’s Lucky box \(100–10,000 G-Coin\) opened at 200 and is already inside the 1,350 batch/);
  assert.match(stage2Move, /Debut 4’s Lucky box is 300–10,000 G-Coin \(7-day\), projected for January 3 at 17,000 Practice/);
  assert.match(stage2Move, /only once the full 3,750 G-Coin is funded/);
  assert.match(stage2Move, /until then the app shows the 1,040 shortfall/);
  assert.match(stage2Move, /roll 300 \(66\.31%\) leaves a 740 gap → 1× 500\+10 \+ 3× 100 = 810 → ₱462\.11/);
  assert.match(stage2Move, /roll 500 \(22\.31%\) leaves 540 → 1× 500\+10 \+ 1× 100 = 610 → ₱345\.63/);
  assert.match(stage2Move, /roll 700 \(11\.31%\) leaves 340 → 4× 100 = 400 → ₱232\.96/);
  assert.match(stage2Move, /roll 1,000 \(0\.01%\) leaves 40 → 1× 100 = ₱58\.24; roll 2,000\+ \(0\.06%\) → ₱0\. Expected top-up ≈ ₱409\.89/);
  assert.match(stage2Move, /if Debut 4 is not reached at all, the 1,040 gap takes 1× 1,000\+50 = ₱578\.11/i);
  assert.match(stage2Move, /300 = 66\.31%, 500 = 22\.31%, 700 = 11\.31%, 1,000 = 0\.01%, 2,000 = 0\.01%, 4,000 = 0\.01%, 6,000 = 0\.01%, 8,000 = 0\.01%, 10,000 = 0\.02% \(sums to 100\.00%\)/);
  assert.match(stage2Move, /Average roll ≈ 393\.75 G-Coin; chance of 500\+ = 33\.69%, 700\+ = 11\.38%, 1,000\+ = 0\.07%, 2,000\+ = 0\.06%/);
  assert.match(stage2Move, /The 300 minimum is the most likely roll \(about 2 in 3\), so budget for a 300 roll and the ₱462\.11 top-up rather than the average/);
  assert.match(stage2Move, /refund request is pending with PUBG Support and is not counted/);
  assert.match(stage2Move, /gap before Debut 4 drops to 540 → roll 300 leaves 240 \(₱174\.72\), 500 leaves 40 \(₱58\.24\), 700\+ is fully funded \(₱0\)/);
  assert.match(stage2Move, /17,000 Practice invested \(December 31, 10:10 PM; Include Today = No\) projects 21,000 by January 5, 10:00 AM \(4 of 6 Debuts\) → Debut 4 projected January 3/);
  assert.match(stage2Move, /Keep claiming the \+1,000 daily through January 4 \(10:00 AM reset\) to lock it in/);
  assert.match(stage2Move, /Points: 800 now \(\+50\/day\) → 1,000 projected/);
  assert.match(stage2Move, /counted at 0; Debut 3’s 200 is already in the wallet, so do not enter it again/);
  assert.match(stage2Move, /47 inventory tickets \(Steps 1–3 already bought and included\) \+ 25 from Step 4 \+ 23 Store BP tickets \+ 3 milestone tickets \(15 and 55\) = 98 pulls/);
  assert.match(stage2Move, /108 owned \+ 100 from Step 4 \+ 98 × 15 = 1,678/);
  assert.match(stage2Move, /233,711 → 23 Store BP tickets \(6,289 BP to the next ticket at 240,000\)/);
  assert.match(stage2Move, /Festive Fiasco premium track is skipped/);
  assert.match(stage2Move, /263,711 BP → 26 BP tickets → 101 pulls and 1,723 tokens/);
  assert.match(stage2Move, /Weapon Vault, Weekly Supply, and Weekend Heatwave are Done\/claimed/);
  assert.match(stage2Move, /keep claiming the Starlight daily before 10:00 AM each day through January 4; Starlight ends January 5, 10:00 AM; the banner and Supply Bay close January 6, 8:00 AM/);
  assert.match(stage2Move, /token crafting closes January 11, 8:00 AM/);
  assert.match(stage2Move, /Starlight Debuts 1–3 Done and Debut 4 Plan \(checklist only\)/);
  assert.match(stage2Move, /spins used 20 and spin tickets on hand 0/);
  assert.match(stage2Move, /Starlight Lucky box G-Coin counted 0 \(enter Debut 4’s actual roll when claimed\)/);
  assert.match(await page.locator("#staticPlanGrid .advisor-move").nth(1).locator(".advisor-move-title").textContent(), /98 \/ 85/);
  assert.doesNotMatch(stage2Move, /1,640|1,440|2,110|97 pulls|220,636|16,000 Practice|6:08 PM|₱553\.18|₱574\.78|1,663|Weekly Supply’s \+23,000|Weekend Heatwave was missed|Weekend Heatwave unplanned/, "Old Dec 31 6:08 PM plan numbers and stale text must be gone from the fixed plan card");
  assert.match(await page.locator("#staticPlanGrid .advisor-move").first().textContent(), /No Further Action Needed/);
  const planHtmlBefore = await page.locator("#staticPlanGrid").innerHTML();
  assert.ok((await page.locator("#countdownGrid .countdown-card").count()) >= 1);

  // Plan recommended on Free events leaves Optional events (incl. the 20-spin milestone) on To do,
  // keeps the static plan unchanged, and has no strikethrough even on Done.
  await openTab("events");
  assert.equal(await page.locator("#btnPlanRecommended").isVisible(), true);
  await page.locator("#btnPlanRecommended").click();
  assert.equal(await page.evaluate(() => getTaskStatus("one_vault")), "plan");
  assert.equal(await page.evaluate(() => getTaskStatus("egg_2")), "plan");
  assert.equal(await page.evaluate(() => getTaskStatus("one_xmas_10")), "plan");
  assert.equal(await page.evaluate(() => getTaskStatus("one_xmas_20")), "todo");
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
  await fillNum("num_limitedGCoin", 500);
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
  assert.doesNotMatch(starGridText, /\+100\+|\+300\+|66%|22%|11%|66\.31|22\.31|11\.31/);
  assert.equal((await page.locator("#todo_star_1 .todo-reward").textContent()).includes("100–10,000"), true, "Debut 1 box stays 100–10,000 G-Coin");
  assert.equal((await page.locator("#todo_star_4 .todo-reward").textContent()).includes("300–10,000"), true, "Debut 4 box is 300–10,000 G-Coin");
  assert.equal(await page.locator("#lblStarlight").textContent(), "Lucky boxes not counted");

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
  assert.match(starStatusText, /Debut 3 \(15,000 Practice\): Lucky G-Coin Box \(100–10,000 G-Coin, 7-day\)/);
  assert.match(starStatusText, /Debut 4 \(20,000 Practice\): Lucky G-Coin Box \(300–10,000 G-Coin, 7-day\)/);
  assert.doesNotMatch(starStatusText, /Debut 4 \(20,000 Practice\): Lucky G-Coin Box \(100–10,000/);
  assert.match(starStatusText, /Debut 5 \(25,000 Practice\): LAND LOOT SURVIVE vest/);
  assert.match(starStatusText, /Debut 6 \(30,000 Practice\): 500 G-Coin \(7-day\)/);
  assert.match(starStatusText, /not guaranteed income/);
  assert.match(starStatusText, /counted in your plan: 200 G-Coin \(adjustable above; enter only actual rolls from boxes you have opened\)/);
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

  // ============================================================================
  // Paid route (December 28, 1:38 AM PHT snapshot):
  // Steps 2–3 bought, Step 4 held, Starter Pack planned, premium skipped,
  // Reward 2 already inside the 510 permanent G-Coin,
  // wallet = 1,210 (510 permanent + 400 exp Jan 11 + 300 random Christmas Dinner! drop exp Jan 4),
  // Starlight minima = 400, Christmas Dinner! 10-spin milestone = Plan (+200), 20-spin = To Do.
  // ============================================================================
  page.once("dialog", (d) => d.accept());
  await page.locator("#btnReset").click();
  await openTab("stats");
  await fillNum("num_currentBp", 195399);
  await fillNum("num_currentGCoin", 510);
  await fillNum("num_invTickets", 47);
  await fillNum("num_ownedTokens", 108);
  await page.locator("#lbAmount").fill("400");
  await page.locator("#lbExpiry").fill("2027-01-11");
  await page.locator("#limitedBatchForm button[type='submit']").click();
  await page.locator("#lbAmount").fill("300");
  await page.locator("#lbExpiry").fill("2027-01-04");
  await page.locator("#limitedBatchForm button[type='submit']").click();
  assert.equal(await page.locator("#limitedBatchChips .chip").count(), 2);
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
  // Free events already claimed before this snapshot are Done (their rewards are already inside the
  // 510 permanent G-Coin and 195,399 BP wallet, so Done adds nothing again and leaves the To Do list clean).
  for (const id of ["todo_egg_0", "todo_egg_1", "todo_egg_2", "todo_egg_3", "todo_one_drops", "todo_ren_0", "todo_ren_1", "todo_ren_2", "todo_chk_0", "todo_chk_1", "todo_chk_2", "todo_sup_0", "todo_sup_1", "todo_sup_2", "todo_sup_3"]) {
    await page.locator(`#${id} [data-val='done']`).click();
  }
  await page.locator("#todo_chk_3 [data-val='plan']").click();
  await page.locator("#todo_sup_4 [data-val='plan']").click();
  assert.equal(await page.evaluate(() => getTaskStatus("one_heat")), "todo");
  assert.equal(await page.evaluate(() => getTaskStatus("one_vault")), "todo");

  // Christmas Dinner! tracker: default 7 spins + 6 tickets = 13 reachable → 10-spin milestone is reachable now,
  // 20-spin milestone needs 7 more spin tickets and is NOT counted in To Do potential until tickets on hand reach it.
  assert.match(await page.locator("#xmasTrackerStatus").textContent(), /7 spins used \+ 6 tickets on hand = 13 total spins reachable now/);
  assert.match(await page.locator("#xmasTrackerStatus").textContent(), /10-spin milestone \(\+200 G-Coin, 7-day\): 3 more spins needed — reachable with tickets on hand \(3 tickets would remain\)\. To Do — not counted yet\./);
  assert.match(await page.locator("#xmasTrackerStatus").textContent(), /20-spin milestone \(\+300 G-Coin, 7-day\): 13 more spins needed — 6 tickets on hand covers 6, so 7 more spin tickets needed\. To Do — not counted yet\./);
  assert.match(await page.locator("#xmasTrackerStatus").textContent(), /Random wheel G-Coin drops are separate from these cumulative spin milestones/);
  const remBeforeTickets = await page.evaluate(() => calculateBanner("squad").remFreeGCoin);
  assert.equal(remBeforeTickets, 500, "Reachable To Do G-Coin potential: Weekend Heatwave (300) + reachable 10-spin milestone (200); 20-spin is not reachable yet");
  await fillNum("num_xmasTicketsOnHand", 13);
  assert.equal(await page.locator("#num_xmasTicketsOnHand").inputValue(), "13");
  assert.equal(await page.locator("#rng_xmasTicketsOnHand").inputValue(), "13");
  assert.equal(await page.evaluate(() => calculateBanner("squad").remFreeGCoin), remBeforeTickets + 300, "With 13 tickets on hand the 20-spin To Do milestone becomes reachable potential");
  assert.match(await page.locator("#xmasTrackerStatus").textContent(), /20-spin milestone \(\+300 G-Coin, 7-day\): 13 more spins needed — reachable with tickets on hand \(no tickets would remain\)\. To Do — not counted yet\./);
  await fillNum("num_xmasTicketsOnHand", 6);
  assert.equal(await page.evaluate(() => calculateBanner("squad").remFreeGCoin), remBeforeTickets);
  assert.equal(await page.evaluate(() => calculateBanner("squad").reach20Now), undefined);
  assert.equal(await page.evaluate(() => calculateBanner("squad").xmasStats.reach20Now), false);

  // Marking the 20-spin milestone Plan while unreachable adds +300 to the projection but the tracker warns.
  await page.locator("#todo_one_xmas_20 [data-val='plan']").click();
  assert.match(await page.locator("#xmasTrackerStatus").textContent(), /20-spin milestone \(\+300 G-Coin, 7-day\): 13 more spins needed — 6 tickets on hand covers 6, so 7 more spin tickets needed\. Planned — counted as future income\. Warning: tickets on hand do not reach this milestone yet — get 7 more spin tickets or this planned income may not be claimable\./);
  assert.equal(await page.evaluate(() => calculateBanner("squad").availableGCoin), 2010, "1,210 wallet + 500 Starter + 300 planned 20-spin milestone (Starlight counted 0 at this point)");
  let xmasWarnSummary = await page.evaluate(() => buildProgressSummary());
  assert.match(xmasWarnSummary, /- 20-Spin Milestone \(\+300 G-Coin, 7-day\): 13 more spins needed — 6 tickets on hand covers 6 spins; 7 more spin tickets still needed — Plan \(counted as future income\) — WARNING: tickets on hand do not reach this milestone yet \(7 more spin tickets needed\)/);
  // Done while the tracker shows too few spins also warns and adds no G-Coin.
  await page.locator("#todo_one_xmas_20 [data-val='done']").click();
  assert.match(await page.locator("#xmasTrackerStatus").textContent(), /Done — already in wallet \(not added again\)\. Warning: the tracker shows fewer spins used than this milestone needs/);
  assert.equal(await page.evaluate(() => calculateBanner("squad").xmasTwentyGCoin), 0);
  await page.locator("#todo_one_xmas_20 [data-val='todo']").click();

  // Plan only the reachable 10-spin milestone (+200 G-Coin): counted as income, no longer To Do potential.
  await page.locator("#todo_one_xmas_10 [data-val='plan']").click();
  assert.equal(await page.evaluate(() => calculateBanner("squad").xmasTenGCoin), 200);
  assert.equal(await page.evaluate(() => calculateBanner("squad").xmasTwentyGCoin), 0);
  assert.match(await page.locator("#xmasTrackerStatus").textContent(), /10-spin milestone \(\+200 G-Coin, 7-day\): 3 more spins needed — reachable with tickets on hand \(3 tickets would remain\)\. Planned — counted as future income\./);
  assert.equal(await page.evaluate(() => calculateBanner("squad").remFreeGCoin), 300, "Once 10-spin is Plan, only unreachable non-Xmas To Do G-Coin remains");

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
      planAffordable: r.planAffordable, gCoinShortfall: r.gCoinShortfall, guaranteeSecured: r.guaranteeSecured,
      xmasTenGCoin: r.xmasTenGCoin, xmasTwentyGCoin: r.xmasTwentyGCoin, remFreeGCoin: r.remFreeGCoin,
      passGCoin: r.passGCoin, passBp: r.passBp, starterGCoin: r.starterGCoin, starterBp: r.starterBp,
      starlightLuckyGCoin: r.starlightLuckyGCoin, starlightProjected: st.projectedTotal,
      debutsProjected: st.debutsProjected, debut3Date: st.milestoneDates[3], debut4Date: st.milestoneDates[4], debut5Date: st.milestoneDates[5],
      totalPulls: r.totalPulls, ticketsToOpen: r.ticketsToOpen, totalTokensAfterTrade: r.totalTokensAfterTrade,
      origGCoinReserved: r.origGCoinReserved, origBpReserved: r.origBpReserved
    };
  });
  assert.equal(dec28.limitedGCoinUsable, 700, "400 expiring Jan 11 + 300 expiring Jan 4 are both usable");
  assert.equal(dec28.compReward2GCoin, 0, "Reward 2 already claimed inside the 510 permanent G-Coin");
  assert.equal(dec28.xmasTenGCoin, 200, "10-spin Christmas Dinner! milestone is planned");
  assert.equal(dec28.xmasTwentyGCoin, 0, "20-spin milestone is not reachable and stays To Do");
  assert.equal(dec28.availableGCoin, 2310, "1,210 wallet + 500 Starter + 400 Starlight + 200 10-spin Christmas Dinner! = 2,310");
  assert.equal(dec28.passGCoin, 0, "Free Festive track already claimed; premium skipped");
  assert.equal(dec28.passBp, 0, "Free Festive track already claimed; premium skipped");
  assert.equal(dec28.starterGCoin, 500);
  assert.equal(dec28.starterBp, 10000);
  assert.equal(dec28.starlightLuckyGCoin, 400);
  assert.equal(dec28.stepCost, 3750);
  assert.equal(dec28.totalGCoinSpent, 3750);
  assert.equal(dec28.gCoinRemaining, -1440, "Step 4 is 1,440 short: 2,310 available vs 3,750 (1,640 at box minimums minus the 200 milestone)");
  assert.equal(dec28.planAffordable, false);
  assert.equal(dec28.gCoinShortfall, 1440);
  assert.equal(dec28.guaranteeSecured, false, "98 projected pulls do not secure the guarantee while the plan is 1,440 G-Coin short");
  assert.equal(dec28.remFreeGCoin, 300, "Weekend Heatwave remains the only reachable unreached To Do G-Coin");
  assert.equal(dec28.totalBp, 230899, "195,399 + 10,000 Starter + 2,500 Check-in Event 4 + 23,000 Weekly Supply Dec 30");
  assert.equal(dec28.bpTickets, 23);
  assert.equal(dec28.totalPulls, 98, "47 inventory (includes Steps 2–3) + 25 Step 4 + 23 BP tickets + 3 milestones = 98 pulls");
  assert.equal(dec28.ticketsToOpen, 98);
  assert.equal(dec28.totalTokensAfterTrade, 1678, "108 owned + 100 Step 4 + 98 × 15 pulls = 1,678 tokens");
  assert.equal(dec28.origGCoinReserved, 0);
  assert.equal(dec28.origBpReserved, 0);
  assert.equal(dec28.starlightProjected, 22000, "14,000 + 8 cycles × 1,000 (Dec 28–Jan 4) = 22,000");
  assert.equal(dec28.debutsProjected, 4);
  assert.equal(dec28.debut3Date, "December 28");
  assert.equal(dec28.debut4Date, "January 2");
  assert.equal(dec28.debut5Date, undefined, "Debut 5 is 3,000 short");

  // Guarantee-status fix: 98 projected pulls are NOT shown as secured while 1,440 G-Coin short.
  await openTab("overview");
  assert.equal(await page.locator("#gap85Text").textContent(), "98 projected — 1,440 G-Coin short for the An Yujin guarantee");
  assert.equal(await page.locator(".hero").evaluate((el) => el.classList.contains("is-complete")), false, "Hero must not show complete while the plan is G-Coin short");
  assert.equal(await page.locator("#m85").evaluate((el) => el.classList.contains("is-hit")), false, "85 marker must not light up until Step 4 is funded");
  assert.equal(await page.locator("#m55").evaluate((el) => el.classList.contains("is-hit")), true);
  assert.equal(await page.locator("#lblBpGapSummary").textContent(), "G-Coin short");
  assert.match(await page.locator("#bpGrindGuide").textContent(), /98 \/ 85 pulls projected, but the plan is 1,440 G-Coin short\./);
  assert.match(await page.locator("#bpGrindGuide").textContent(), /not counted until the planned Step-Up packs and G-Coin draws are funded/);
  assert.match(await page.locator("#nextActions").textContent(), /98 projected — 1,440 G-Coin short of the guarantee/);
  assert.match(await page.locator("#nextActions").textContent(), /not secured until the planned packs and draws are funded/);
  assert.match(await page.locator("#sumGCoinStatus").textContent(), /Need 1,440 more — guarantee not secured/);
  assert.match(await page.locator("#dualTicketSummary").textContent(), /98 \/ 85/);
  assert.match(await page.locator("#dualTicketSummary").textContent(), /1,440 G-Coin short — guarantee not secured/);
  assert.match(await page.locator("#dualTicketSummary").textContent(), /Original IVE \(retired\)/);
  assert.match(await page.locator("#dualTicketSummary").textContent(), /read-only history/);
  const dec28GNote = await page.locator("#gcoinWindowNote").textContent();
  assert.match(dec28GNote, /500 paid packs\/pass/);
  assert.match(dec28GNote, /Starlight Lucky boxes counted: 400 G-Coin/);
  const dec28Summary = await page.evaluate(() => buildProgressSummary());
  assert.match(dec28Summary, /\[BANNER 1: ORIGINAL IVE \(RETIRED — Ended December 16, 2026 8:00 AM Philippine Time\)\]/);
  assert.match(dec28Summary, /- Status: Ended December 16, 2026 \(8:00 AM Philippine Time\) — retired to read-only history; reserves no G-Coin or BP/);
  assert.match(dec28Summary, /- Pull Progress: 98 \/ 85 \(98 pulls projected, but 1,440 G-Coin short of the plan — guarantee not secured yet\)/);
  assert.match(dec28Summary, /- G-Coin: 2,310 available \| -3,750 planned = -1,440 remaining \(short by 1,440\)/);
  assert.match(dec28Summary, /- BP Gap for 85: 98 \/ 85 pulls projected, but 1,440 G-Coin short of the plan — guarantee not secured yet/);
  assert.match(dec28Summary, /- Starter Pack \(₱127, \+10,000 BP & \+500 G-Coin\): Plan/);
  assert.match(dec28Summary, /- Survivor Pass: Festive Fiasco free track \(100 G-Coin \+ 14,000 BP total\): Done/);
  assert.match(dec28Summary, /- Festive Fiasco premium track \(400 G-Coin \+ 30,000 BP total\): Skip/);
  assert.match(dec28Summary, /- November IVE Unique Member Items Owned: 3 \(Reward 2 = 3,000 Bonus G-Coin already claimed in wallet — not added again\)/);
  assert.match(dec28Summary, /- G-Coin counted from Starlight: 400/);
  assert.match(dec28Summary, /\[CHRISTMAS DINNER! SPIN TRACKER\]/);
  assert.match(dec28Summary, /- Spins Used: 7 \| Spin Tickets on Hand: 6 \| Spins Reachable Now: 13/);
  assert.match(dec28Summary, /- 10-Spin Milestone \(\+200 G-Coin, 7-day\): 3 more spins needed — reachable with 6 tickets on hand \(3 would remain\) — Plan \(counted as future income\)/);
  assert.match(dec28Summary, /- 20-Spin Milestone \(\+300 G-Coin, 7-day\): 13 more spins needed — 6 tickets on hand covers 6 spins; 7 more spin tickets still needed — To Do \(not counted\)/);
  assert.match(dec28Summary, /- Random wheel G-Coin drops are separate from these cumulative spin milestones and are tracked as wallet G-Coin, not here\./);

  // Original IVE tab read-only record with the real final numbers (87 pulls, 13 tokens) and no leakage into THE SQUAD.
  await page.evaluate(() => {
    state.orig.openedPulls = 87;
    state.orig.ownedTokens = 13;
    state.orig.invTickets = 0;
    updateAll(false);
  });
  assert.equal(await page.evaluate(() => calculateBanner("squad").totalTokensAfterTrade), 1678, "Original IVE tokens must not change THE SQUAD token ledger");
  await switchBanner("orig");
  assert.equal(await page.locator("#sumPulls").textContent(), "87");
  assert.equal(await page.locator("#sumTokens").textContent(), "13");
  assert.equal(await page.locator("#sumTokenGoal").textContent(), "13 owned at end • expired December 21, 2026");
  assert.equal(await page.locator("#sumGCoin").textContent(), "0");
  assert.equal(await page.locator("#sumGCoinStatus").textContent(), "Retired — reserves no G-Coin");
  assert.equal(await page.locator("#gap85Text").textContent(), "Original IVE ended — 87 pulls opened • 85-draw guarantee reached");
  assert.equal(await page.locator("#lblBpGapSummary").textContent(), "Ended");
  assert.match(await page.locator("#bpGrindGuide").textContent(), /retired to read-only history\. The 85-draw guarantee was reached with 87 pulls opened\./);
  assert.match(await page.locator("#gcoinWindowNote").textContent(), /no G-Coin is reserved for it/);
  assert.match(await page.locator("#gcoinExpiryPlan").textContent(), /87 pulls opened, 13 tokens left \(expired December 21, 2026 at 8:00 AM Philippine Time\)/);
  await openTab("stats");
  const origRecord = await page.locator("#origRecordBox").textContent();
  assert.match(origRecord, /87 pulls opened \(85-draw guarantee reached\)/);
  assert.match(origRecord, /0 tickets left in inventory/);
  assert.match(origRecord, /13 tokens left \(expired December 21, 2026 at 8:00 AM Philippine Time\)/);
  assert.equal(await page.locator("#origRecordBox").isVisible(), true);
  assert.equal(await page.locator("#progressControls").isVisible(), false);
  await openTab("overview");
  assert.match(await page.locator("#dualTicketSummary").textContent(), /87 \/ 85/);
  assert.match(await page.locator("#minStatsProbe, #miniStats").last().textContent(), /Original IVE \(ended\): 87 \/ 85 pulls/);
  const origViewSummary = await page.evaluate(() => buildProgressSummary());
  assert.match(origViewSummary, /Viewing Tab: Original IVE \(retired — read-only history\)/);
  assert.match(origViewSummary, /\[BANNER 1: ORIGINAL IVE \(RETIRED/);
  await switchBanner("squad");
  assert.equal(await page.locator("#sumPulls").textContent(), "98");

  // Guarantee becomes secured once the plan is actually funded: add 1,440 extra G-Coin → 3,750 available, 0 left.
  await openTab("stats");
  await fillNum("inpExtraGCoin", 1440);
  const funded = await page.evaluate(() => {
    const r = calculateBanner("squad");
    return { availableGCoin: r.availableGCoin, gCoinRemaining: r.gCoinRemaining, planAffordable: r.planAffordable, guaranteeSecured: r.guaranteeSecured, gCoinShortfall: r.gCoinShortfall, totalPulls: r.totalPulls };
  });
  assert.deepEqual(funded, { availableGCoin: 3750, gCoinRemaining: 0, planAffordable: true, guaranteeSecured: true, gCoinShortfall: 0, totalPulls: 98 });
  await openTab("overview");
  assert.equal(await page.locator("#gap85Text").textContent(), "85-draw An Yujin guarantee reached");
  assert.equal(await page.locator("#gap85Text").evaluate((el) => el.classList.contains("text-ok")), true);
  assert.equal(await page.locator(".hero").evaluate((el) => el.classList.contains("is-complete")), true, "Hero completes once the 98-pull plan is fully funded");
  assert.equal(await page.locator("#m85").evaluate((el) => el.classList.contains("is-hit")), true);
  assert.equal(await page.locator("#lblBpGapSummary").textContent(), "Target met");
  assert.match(await page.locator("#bpGrindGuide").textContent(), /You have enough funded BP and pulls \(98 \/ 85\)\./);
  assert.match(await page.locator("#nextActions").textContent(), /An Yujin guarantee secured/);
  assert.match(await page.locator("#sumGCoinStatus").textContent(), /3,750 in − 3,750 out/);
  assert.doesNotMatch(await page.locator("#dualTicketSummary").textContent(), /G-Coin short/);
  const fundedSummary = await page.evaluate(() => buildProgressSummary());
  assert.match(fundedSummary, /- Pull Progress: 98 \/ 85 \(85-draw guarantee reached and fully funded\)/);
  assert.match(fundedSummary, /- G-Coin: 3,750 available \| -3,750 planned = 0 remaining/);
  assert.match(fundedSummary, /- BP Gap for 85: Target met \(98 \/ 85 pulls, fully funded\)/);
  await openTab("stats");
  await fillNum("inpExtraGCoin", 0);
  assert.equal(await page.evaluate(() => calculateBanner("squad").guaranteeSecured), false);
  await openTab("overview");
  assert.equal(await page.locator("#gap85Text").textContent(), "98 projected — 1,440 G-Coin short for the An Yujin guarantee");
  assert.equal(await page.locator(".hero").evaluate((el) => el.classList.contains("is-complete")), false);

  // Optional Festive premium track before Dec 30: +400 G-Coin and +30,000 BP.
  // With the 10-spin milestone: 2,710 available → 1,040 short, 26 BP tickets → 101 pulls, 1,723 tokens.
  await openTab("stats");
  await page.locator("[data-opt='passFestivePremium'][data-val='plan']").click();
  const withPremium = await page.evaluate(() => {
    const r = calculateBanner("squad");
    return { availableGCoin: r.availableGCoin, totalBp: r.totalBp, bpTickets: r.bpTickets, remaining: r.gCoinRemaining, shortfall: r.gCoinShortfall, secured: r.guaranteeSecured, pulls: r.totalPulls, tokens: r.totalTokensAfterTrade, passGCoin: r.passGCoin, passBp: r.passBp };
  });
  assert.equal(withPremium.availableGCoin, 2710, "2,310 + 400 premium = 2,710");
  assert.equal(withPremium.remaining, -1040);
  assert.equal(withPremium.shortfall, 1040);
  assert.equal(withPremium.secured, false);
  assert.equal(withPremium.passGCoin, 400);
  assert.equal(withPremium.passBp, 30000);
  assert.equal(withPremium.totalBp, 260899);
  assert.equal(withPremium.bpTickets, 26);
  assert.equal(withPremium.pulls, 101);
  assert.equal(withPremium.tokens, 1723);
  // Adding the 20-spin milestone (+300) too: 3,010 available → 740 short, still 26 BP tickets / 101 pulls.
  await openTab("events");
  await page.locator("#todo_one_xmas_20 [data-val='plan']").click();
  const withPremiumBoth = await page.evaluate(() => {
    const r = calculateBanner("squad");
    return { availableGCoin: r.availableGCoin, remaining: r.gCoinRemaining, shortfall: r.gCoinShortfall, secured: r.guaranteeSecured, pulls: r.totalPulls, bpTickets: r.bpTickets };
  });
  assert.deepEqual(withPremiumBoth, { availableGCoin: 3010, remaining: -740, shortfall: 740, secured: false, pulls: 101, bpTickets: 26 });
  await page.locator("#todo_one_xmas_20 [data-val='todo']").click();
  await openTab("stats");
  await page.locator("[data-opt='passFestivePremium'][data-val='none']").click();
  assert.equal(await page.evaluate(() => calculateBanner("squad").availableGCoin), 2310);

  // Optional Weapon Vault adds 30,000 BP -> 26 tickets; with Step 4 and the 10-spin milestone: 101 pulls, 1,723 tokens, still 1,440 short (no premium, no 20-spin milestone).
  await openTab("events");
  await page.locator("#todo_one_vault [data-val='plan']").click();
  const withVault = await page.evaluate(() => {
    const r = calculateBanner("squad");
    return { totalBp: r.totalBp, bpTickets: r.bpTickets, totalPulls: r.totalPulls, tokens: r.totalTokensAfterTrade, remaining: r.gCoinRemaining, shortfall: r.gCoinShortfall, secured: r.guaranteeSecured };
  });
  assert.equal(withVault.totalBp, 260899);
  assert.equal(withVault.bpTickets, 26);
  assert.equal(withVault.totalPulls, 101);
  assert.equal(withVault.tokens, 1723);
  assert.equal(withVault.remaining, -1440);
  assert.equal(withVault.shortfall, 1440);
  assert.equal(withVault.secured, false);
  await page.locator("#todo_one_vault [data-val='todo']").click();
  assert.equal(await page.evaluate(() => calculateBanner("squad").totalBp), 230899);

  // Skip-Step-4 fallback with Weapon Vault (premium skipped, no Christmas Dinner! milestones):
  // 47 + 26 BP + 3 milestones + 7 singles (1,750) = 83 pulls; 3 token trades = 86 pulls, 798 tokens, 360 G-Coin left.
  await page.locator("#todo_one_xmas_10 [data-val='todo']").click();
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
      totalBp: r.totalBp, bpTickets: r.bpTickets, totalPulls: r.totalPulls, tokens: r.totalTokensAfterTrade,
      affordable: r.planAffordable, secured: r.guaranteeSecured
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
  assert.equal(fallback.affordable, true, "The 86-pull fallback fits inside the 2,110 G-Coin pool");
  assert.equal(fallback.secured, true, "86 funded pulls secure the 85-draw guarantee");
  await openTab("overview");
  assert.equal(await page.locator("#gap85Text").textContent(), "85-draw An Yujin guarantee reached");
  assert.equal(await page.locator(".hero").evaluate((el) => el.classList.contains("is-complete")), true);
  // Adding the 10-spin milestone to the fallback leaves 560 G-Coin and keeps the guarantee funded.
  await openTab("events");
  await page.locator("#todo_one_xmas_10 [data-val='plan']").click();
  const fallbackWithMilestone = await page.evaluate(() => {
    const r = calculateBanner("squad");
    return { remaining: r.gCoinRemaining, secured: r.guaranteeSecured, totalPulls: r.totalPulls, tokens: r.totalTokensAfterTrade };
  });
  assert.deepEqual(fallbackWithMilestone, { remaining: 560, secured: true, totalPulls: 86, tokens: 798 });

  // Token pools stay separate: Original IVE tokens are historical only and never feed THE SQUAD ledger.
  // Move the frozen clock before December 21 so the Original IVE token expiry note is active for this check.
  await page.clock.setFixedTime(new Date("2026-12-20T12:00:00+08:00"));
  const squadTokensBeforeOrigEdit = await page.evaluate(() => calculateBanner("squad").totalTokensAfterTrade);
  await page.evaluate(() => {
    state.orig.ownedTokens = 1513;
    updateAll(false);
  });
  await switchBanner("orig");
  await openTab("stats");
  assert.equal(await page.locator("#tradeKeepBtn").isVisible(), false, "Original IVE token trade controls must be hidden");
  await openTab("overview");
  assert.equal(await page.locator("#sumTokens").textContent(), "1,513");
  assert.equal(await page.locator("#sumTokenGoal").textContent(), "1,513 owned at end • expired December 21, 2026");
  assert.equal(await page.locator("#sumGCoin").textContent(), "0");
  const origTokenNote = await page.locator("#origTokenExpiryNote").textContent();
  assert.match(origTokenNote, /1,513 Original IVE tokens expire December 21 at 8:00 AM Philippine Time/);
  assert.match(origTokenNote, /only buy Original IVE items/);
  assert.doesNotMatch(origTokenNote, /Renegade/, "Original IVE tokens must never point at THE SQUAD emote");
  await page.evaluate(() => {
    state.orig.ownedTokens = 13;
    updateAll(false);
  });
  assert.equal(await page.evaluate(() => calculateBanner("squad").totalTokensAfterTrade), squadTokensBeforeOrigEdit, "Editing the Original IVE record must not change THE SQUAD tokens");
  assert.equal(await page.locator("#sumTokens").textContent(), "13");
  assert.match(await page.locator("#origTokenExpiryNote").textContent(), /below the 200-token ticket trade/);
  await switchBanner("squad");
  await openTab("stats");
  assert.equal(await page.locator("#tradeKeepBtn").textContent(), "Save 750 for emote");
  assert.equal(await page.locator("#tradeKeepBtn").isVisible(), true);
  await openTab("overview");
  assert.doesNotMatch(await page.locator("#staticPlanGrid .advisor-move").first().textContent(), /Renegade Emote Set \(750\) plus/);

  // Clean reset at end + responsive overflow check across 320px..1280px (including expanded Starlight Point Shop steppers and the Christmas Dinner! tracker).
  page.once("dialog", (d) => d.accept());
  await page.locator("#btnReset").click();
  await openTab("events");
  await page.locator("#starlightTrackerDetails").evaluate((el) => { el.open = true; });
  await page.setViewportSize({ width: 390, height: 844 });
  const stepperOverflow = await page.evaluate(() => {
    const boxes = ["starlightPointControls", "xmasTrackerControls"].map((id) => {
      const box = document.getElementById(id).getBoundingClientRect();
      const btns = Array.from(document.querySelectorAll(`#${id} .stepper-btn`));
      return btns.some((btn) => btn.getBoundingClientRect().right > box.right + 1);
    });
    return boxes.some(Boolean);
  });
  assert.equal(stepperOverflow, false, "Point Shop and Christmas Dinner! stepper buttons must not overflow at 390px");
  const eventsOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  assert.equal(eventsOverflow, false, "Horizontal overflow detected on Free events at 390px");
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
