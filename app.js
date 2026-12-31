/* ============================================================
   SUPPLY BAY — PUBG × IVE pull planner
   State, calculations and UI rendering
   ============================================================ */

"use strict";

const STORAGE_KEY = "pubg_the_squad_ive_calc_v13";
const GIST_CFG_KEY = "pubg_ive_gist_cfg_v1";
const GIST_FILENAME = "pubg-ive-calc-state.json";
const THEME_KEY = "pubg_ive_theme_v1";
const NEWS_SEEN_KEY = "pubg_ive_news_seen_v1";
const NEWS_LIMIT = 30;

/* ------------------------------------------------------------
   Defaults & data
   ------------------------------------------------------------ */

function makeBannerDefaults(drawMode = "max") {
  return {
    invTickets: 0,
    openedPulls: 0,
    ownedTokens: 0,
    bpBought: 0,
    bpToPlan: 0,
    step1: "none",
    step2: "none",
    step3: "none",
    step4: "none",
    gcoinDrawMode: drawMode,
    customGCoinDraws: 0,
    tradeMode: "all",
    extraTickets: 0,
    extraBp: 0,
    extraGCoin: 0,
    customEvents: []
  };
}

const GLOBAL_SLIDER_KEYS = new Set([
  "currentBp", "currentGCoin", "limitedGCoin",
  "goldenEggBalance", "goldenEggChests", "goldenEggPolymers", "novIveUniqueItems",
  "starlightPractice", "starlightBanked", "starlightLuckyGCoin", "starlightPoints", "starlightSpecialCrates", "starlightStatBoosts",
  "xmasSpinsUsed", "xmasTicketsOnHand"
]);

const DEFAULT_STATE = {
  updatedAt: 0,
  activeBanner: "squad",
  currentBp: 0,
  currentGCoin: 0,
  limitedGCoin: 0,
  limitedGCoinExpiry: "2026-12-18",
  limitedBatches: [],
  orig: makeBannerDefaults("none"),
  squad: makeBannerDefaults("none"),
  goldenEggBalance: 0,
  goldenEggIncludeToday: true,
  goldenEggPlayTier: 0,
  goldenEggSkipDays: {},
  goldenEggChests: 0,
  goldenEggPolymers: 0,
  goldenEggSets: [false, false, false, false],
  starlightPractice: 0,
  starlightBanked: 0,
  starlightLuckyGCoin: 0,
  starlightIncludeToday: true,
  starlightDailyTier: 1000,
  starlightPoints: 0,
  starlightSpecialCrates: 0,
  starlightStatBoosts: 0,
  starlightShopItems: [false, false, false],
  xmasSpinsUsed: 7,
  xmasTicketsOnHand: 6,
  novIveCargoComp: "none",
  novIveUniqueItems: 0,
  novReward2Claimed: false,
  passPgc: "none",
  passFestive: "none",
  passFestivePremium: "none",
  starterPack: "none",
  doneTasks: {},
  doneTimeline: {}
};

const STEP_PACKS = [
  { id: "step1", label: "Step 1", cost: 200, tickets: 4, tokens: 16, note: "4 tickets + 16 tokens" },
  { id: "step2", label: "Step 2", cost: 800, tickets: 8, tokens: 32, note: "8 tickets + 32 tokens" },
  { id: "step3", label: "Step 3", cost: 1875, tickets: 15, tokens: 60, note: "15 tickets + 60 tokens" },
  { id: "step4", label: "Step 4", cost: 3750, tickets: 25, tokens: 100, note: "25 tickets + 100 tokens" }
];

const STARLIGHT_DEBUTS = [
  { debut: 1, req: 5000, reward: "Lucky G-Coin Box (100–10,000 G-Coin, 7-day)", sub: "Cumulative Debut reward • random 7-day G-Coin box (not counted as guaranteed income)" },
  { debut: 2, req: 10000, reward: "Crystalline – M249 skin", sub: "Cumulative Debut reward • weapon skin" },
  { debut: 3, req: 15000, reward: "Lucky G-Coin Box (100–10,000 G-Coin, 7-day)", sub: "Cumulative Debut reward • random 7-day G-Coin box (not counted as guaranteed income)" },
  { debut: 4, req: 20000, reward: "Lucky G-Coin Box (300–10,000 G-Coin, 7-day)", sub: "Cumulative Debut reward • random 7-day G-Coin box (not counted as guaranteed income)" },
  { debut: 5, req: 25000, reward: "LAND LOOT SURVIVE vest", sub: "Cumulative Debut reward • outfit" },
  { debut: 6, req: 30000, reward: "500 G-Coin (7-day)", sub: "Cumulative Debut reward • fixed 7-day G-Coin (needs 30,000 Practice; event max is 33,000 from December 3)", tier: "optional", tierNote: "Needs 30,000 Practice" }
];

const TODO_FREE = {
  egg: [
    { id: "egg_0", title: "Golden Egg Week 1", sub: "December 3 to December 10 (9:59 AM)", gcoin: 400, bp: 5000, bucket: "mid", reward: "+400 G-Coin + 5,000 BP" },
    { id: "egg_1", title: "Golden Egg Week 2", sub: "December 10 to December 17 (9:59 AM)", gcoin: 400, bp: 5000, bucket: "mid", reward: "+400 G-Coin + 5,000 BP" },
    { id: "egg_2", title: "Golden Egg Week 3", sub: "December 17 to December 24 (9:59 AM)", gcoin: 400, bp: 5000, bucket: "late", reward: "+400 G-Coin + 5,000 BP" },
    { id: "egg_3", title: "Golden Egg Week 4", sub: "December 24 to December 31 (9:59 AM)", gcoin: 400, bp: 5000, bucket: "late", reward: "+400 G-Coin + 5,000 BP" }
  ],
  renegade: [
    { id: "ren_0", title: "RENEGADE Week 1", sub: "December 2 to December 9", tickets: 2, reward: "+2 tickets" },
    { id: "ren_1", title: "RENEGADE Week 2", sub: "December 9 to December 16", tickets: 2, reward: "+2 tickets" },
    { id: "ren_2", title: "RENEGADE Week 3", sub: "December 16 to December 23", tickets: 2, reward: "+2 tickets" }
  ],
  checkin: [
    { id: "chk_0", title: "December Check-in 1", sub: "December 2 to December 9", tickets: 2, bp: 2500, reward: "+2 tickets + 2,500 BP" },
    { id: "chk_1", title: "December Check-in 2", sub: "December 9 to December 16", tickets: 2, bp: 2500, reward: "+2 tickets + 2,500 BP" },
    { id: "chk_2", title: "December Check-in 3", sub: "December 16 to December 23", tickets: 0, bp: 2500, reward: "+2,500 BP + 20 Coupons" },
    { id: "chk_3", title: "Check-in Event 4", sub: "December 23 to December 30", tickets: 0, bp: 2500, reward: "+2,500 BP + Outfits" }
  ],
  supply: [
    { id: "sup_0", title: "Weekly Supply (December 2)", sub: "Resets Wednesday 10:00 AM", bp: 23000, reward: "+23,000 BP" },
    { id: "sup_1", title: "Weekly Supply (December 9)", sub: "Resets Wednesday 10:00 AM", bp: 23000, reward: "+23,000 BP" },
    { id: "sup_2", title: "Weekly Supply (December 16)", sub: "Resets Wednesday 10:00 AM", bp: 23000, reward: "+23,000 BP" },
    { id: "sup_3", title: "Weekly Supply (December 23)", sub: "Resets Wednesday 10:00 AM", bp: 23000, reward: "+23,000 BP" },
    { id: "sup_4", title: "Weekly Supply (December 30)", sub: "Resets Wednesday 10:00 AM", bp: 23000, reward: "+23,000 BP" }
  ],
  onetime: [
    { id: "one_born", title: "Born to SurvIVE", sub: "December 12 to December 24 (10:00 AM)", tickets: 1, tier: "optional", tierNote: "Optional (2+ friends)", reward: "+1 ticket" },
    { id: "one_demo", title: "Demolition Veteran", sub: "December 2 to December 30 (10:00 AM)", bp: 5000, reward: "+5,000 BP" },
    { id: "one_drops", title: "Additional Drops (Enter Lobby)", sub: "December 9 to December 16 (10:00 AM)", gcoin: 500, bucket: "mid", reward: "+500 G-Coin (7-day)" },
    { id: "one_heat", title: "Weekend Heatwave", sub: "December 25 (7:00 PM to 1:00 AM)", gcoin: 300, bucket: "late", tier: "optional", tierNote: "Optional (Dec 25, 7 PM–1 AM)", reward: "+300 G-Coin (7-day)" },
    { id: "one_xmas_10", title: "Christmas Dinner! (10 Spins)", sub: "December 24 to December 31 (10:00 AM) • cumulative spin reward", gcoin: 200, bucket: "late", reward: "+200 G-Coin (7-day)" },
    { id: "one_xmas_20", title: "Christmas Dinner! (20 Spins)", sub: "December 24 to December 31 (10:00 AM) • cumulative spin reward", gcoin: 300, bucket: "late", tier: "optional", tierNote: "Conditional (check spin tracker)", reward: "+300 G-Coin (7-day)" },
    { id: "one_vault", title: "Weapon Vault (10 Rookie Skins)", sub: "Event Center > Weapon Vault", bp: 30000, reward: "+30,000 BP" }
  ],
  starlight: STARLIGHT_DEBUTS.map((d) => ({
    id: `star_${d.debut}`,
    title: `Starlight Debut ${d.debut} (${d.req.toLocaleString("en-US")} Practice)`,
    sub: d.sub,
    reward: d.reward,
    ...(d.tier ? { tier: d.tier, tierNote: d.tierNote } : {})
  }))
};

const ALL_FREE_TODOS = Object.values(TODO_FREE).flat();

const GOLDEN_EGG_CALENDAR = [
  { date: "2026-12-03", label: "December 3", eggs: 50, note: "Weekday" },
  { date: "2026-12-04", label: "December 4", eggs: 50, note: "Weekday" },
  { date: "2026-12-05", label: "December 5", eggs: 200, note: "Weekend" },
  { date: "2026-12-06", label: "December 6", eggs: 200, note: "Weekend" },
  { date: "2026-12-07", label: "December 7", eggs: 50, note: "Weekday" },
  { date: "2026-12-08", label: "December 8", eggs: 50, note: "Weekday" },
  { date: "2026-12-09", label: "December 9", eggs: 50, note: "Weekday" },
  { date: "2026-12-10", label: "December 10", eggs: 50, note: "Weekday" },
  { date: "2026-12-11", label: "December 11", eggs: 50, note: "Weekday" },
  { date: "2026-12-12", label: "December 12", eggs: 200, note: "Weekend" },
  { date: "2026-12-13", label: "December 13", eggs: 200, note: "Weekend" },
  { date: "2026-12-14", label: "December 14", eggs: 50, note: "Weekday" },
  { date: "2026-12-15", label: "December 15", eggs: 50, note: "Weekday" },
  { date: "2026-12-16", label: "December 16", eggs: 50, note: "Weekday" },
  { date: "2026-12-17", label: "December 17", eggs: 50, note: "Weekday" },
  { date: "2026-12-18", label: "December 18", eggs: 50, note: "Weekday" },
  { date: "2026-12-19", label: "December 19", eggs: 200, note: "Weekend" },
  { date: "2026-12-20", label: "December 20", eggs: 200, note: "Weekend" },
  { date: "2026-12-21", label: "December 21", eggs: 50, note: "Weekday" },
  { date: "2026-12-22", label: "December 22", eggs: 50, note: "Weekday" },
  { date: "2026-12-23", label: "December 23", eggs: 50, note: "Weekday" },
  { date: "2026-12-24", label: "December 24", eggs: 50, note: "Weekday" },
  { date: "2026-12-25", label: "December 25", eggs: 400, note: "Christmas" },
  { date: "2026-12-26", label: "December 26", eggs: 400, note: "Christmas" },
  { date: "2026-12-27", label: "December 27", eggs: 400, note: "Christmas" },
  { date: "2026-12-28", label: "December 28", eggs: 50, note: "Weekday" },
  { date: "2026-12-29", label: "December 29", eggs: 50, note: "Weekday" },
  { date: "2026-12-30", label: "December 30", eggs: 50, note: "Weekday" }
];

const GOLDEN_EGG_SETS = [
  { title: "Stranded Pilot Set", sub: "Week 1 • 300 Golden Eggs" },
  { title: "Beach Bum Set", sub: "Week 2 • 300 Golden Eggs" },
  { title: "Agent Hopper Set", sub: "Week 3 • 300 Golden Eggs" },
  { title: "Golden Egg Emblem", sub: "Week 4 • 300 Golden Eggs" }
];

const STARLIGHT_SHOP_ITEMS = [
  { title: "Kitty T-Shirt", sub: "200 Points • Point Shop" },
  { title: "Night Stalker Gloves", sub: "500 Points • Point Shop" },
  { title: "Glacier Edge Jacket", sub: "500 Points • Point Shop" }
];
const STARLIGHT_SHOP_COSTS = [200, 500, 500];

const TIMELINE_EVENTS = [
  { id: "tl_demo", start: "2026-12-02T08:00:00+08:00", end: "2026-12-30T10:00:00+08:00", date: "December 2 to December 30 (10:00 AM)", title: "Demolition Veteran + Weapon Vault", tag: "5,000+ Free BP", detail: "Play 1 Demolition match (3+ minutes) for 5,000 BP; disassemble up to 10 free Rookie skins in Event Center > Weapon Vault (Casual Mode counts) without losing Veteran Mk14." },
  { id: "tl_egg", start: "2026-12-03T15:00:00+08:00", end: "2026-12-31T10:00:00+08:00", date: "December 3 (3:00 PM) to December 31 (10:00 AM)", title: "Golden Egg Web Event (2026goldenegg)", tag: "1,600 G-Coin + 20,000 BP", url: "https://pubg.com/en/events/2026goldenegg", detail: "Resets Thursdays at 10:00 AM Philippine Time. Weekly Exchange Shop: 400 G-Coin (15-day expiry) + 5,000 BP. Complete daily check-in and 1, 3, and 5 Erangel matches." },
  { id: "tl_fantasy", start: "2026-12-02T08:00:00+08:00", end: "2026-12-21T08:00:00+08:00", date: "Finals December 11 to 13 • Claim December 14 to 21", title: "PUBG Fantasy: PGC 2026", tag: "100 to 300+ G-Coin", detail: "Lock 4-team rosters before 6:59 PM Philippine Time (4:59 PM on December 13). Manually click Claim Rewards between December 14 and December 21." },
  { id: "tl_mobile", start: "2026-12-07T00:00:00+08:00", end: "2026-12-10T00:00:00+08:00", date: "December 7, 2026", title: "PUBG Mobile IVE Launch", tag: "Mobile Check", detail: "Only spend if An Yujin is in a ~600 UC Prize Path; skip heavy UC Lucky Spins." },
  { id: "tl_born", start: "2026-12-12T10:00:00+08:00", end: "2026-12-24T10:00:00+08:00", date: "December 12 to December 24 (10:00 AM)", title: "Born to SurvIVE", tag: "1 Ticket + Camo Chic", detail: "Form a team with 2 or more friends and send 7 Duo or Squad compliments (daily reset at 10:00 AM Philippine Time)." },
  { id: "tl_orig", start: "2026-12-02T08:00:00+08:00", end: "2026-12-16T08:00:00+08:00", date: "December 16 (8:00 AM)", title: "Original IVE Cutoff & PGC Pass Ends", tag: "Ended • Retired", detail: "Original IVE ended December 16, 2026 at 8:00 AM Philippine Time and is kept as read-only history. Its leftover tokens expired December 21 at 8:00 AM. PGC Event Pass also ended." },
  { id: "tl_nov_comp", start: "2026-12-09T08:00:00+08:00", end: "2026-12-22T23:59:59+08:00", date: "December 9 (Reward 1) & December 22 (Reward 2) • Snapshot Dec 21", title: "November IVE Collaboration Rewards (Dec 5 Update)", tag: "+10 Tickets & 5-Year Bonus G-Coin", url: "https://pubg.com/en/news/11481", urlLabel: "Open official notice ↗", detail: "Updated Dec 5: Reward 1 & 2 now grant 5-year Bonus G-Coin (no 7-day expiry). Reward 1 (+10 THE SQUAD Tickets + 1,000 Bonus G-Coin) starts rolling out December 9. Reward 2 (+1,000 Bonus G-Coin per unique IVE Character Appearance or Member Set Imprint, up to 12 items) snapshots December 21 at 8:00 AM Philippine Time (spend Selection Tickets before Dec 16 & IVE Tokens before Dec 21) and distributes starting December 22." },
  { id: "tl_add_drops", start: "2026-12-09T10:00:00+08:00", end: "2026-12-16T10:00:00+08:00", date: "December 9 (10:00 AM) to December 16 (10:00 AM)", title: "Additional Drops: Enter the Lobby", tag: "+500 G-Coin (7-Day Expiry)", url: "https://pubg.com/en/news/11481", urlLabel: "Open official notice ↗", detail: "Open to all players: simply enter the in-game lobby once during this window to earn 500 G-Coin (7-day expiry). Use it for Step-Up Pack Step 2 so Golden Egg Week 2 can roll forward to Step 3." },
  { id: "tl_xmas", start: "2026-12-24T10:00:00+08:00", end: "2026-12-31T10:00:00+08:00", date: "December 24 to December 31 (10:00 AM)", title: "Christmas Dinner! (Year-End Roulette)", tag: "10 & 20 Spin Milestones (+200 / +300 G-Coin)", detail: "One spin ticket per spin. Cumulative spin milestones: 10 total spins = 200 G-Coin and 20 total spins = 300 more G-Coin (7-day expiry each); 30 total spins = Autumn Camo Coat. These milestones are separate from random wheel G-Coin drops — the 300 random-drop G-Coin in the wallet does not replace the 20-spin reward." },
  { id: "tl_heat", start: "2026-12-25T19:00:00+08:00", end: "2026-12-26T01:00:00+08:00", date: "December 25 (7:00 PM to 1:00 AM)", title: "Weekend Heatwave", tag: "300 Guaranteed G-Coin", detail: "Survive 60 minutes in this 6-hour PC window (+100 Contraband Coupons)." },
  { id: "tl_festive", start: "2026-12-02T08:00:00+08:00", end: "2026-12-30T08:00:00+08:00", date: "December 30 (8:00 AM)", title: "Survivor Pass: Festive Fiasco Ends", tag: "Pass Cutoff", detail: "Track 1–3 + Bonus Track verified in-game: +44,000 BP (14,000 Free + 30,000 Premium, plus 1,500 BP repeats) and +500 G-Coin (100 Free + 400 Premium on Track 3). Wrapping up 2026 (December 30 to January 6) gives crates/coupons only." },
  { id: "tl_squad_end", start: "2026-12-02T08:00:00+08:00", end: "2027-01-06T08:00:00+08:00", date: "January 6, 2027 (8:00 AM)", title: "THE SQUAD Sales & Supply Bay Close", tag: "Final Ticket Cutoff", detail: "Last day to buy 10,000 BP tickets, trade tokens for Cargo Tickets, and open Supply Bay." },
  { id: "tl_craft_end", start: "2026-12-02T08:00:00+08:00", end: "2027-01-11T08:00:00+08:00", date: "January 11, 2027 (8:00 AM)", title: "Special Crafting Closes", tag: "Token Expiry", detail: "750 = Renegade Emote Set, 500 = ACE32/Helmet/Backpack, 2,000 = Member Set." }
];

const ACTION_PLAN_STEPS = [
  { id: "plan_1", start: "2026-12-02T08:00:00+08:00", end: "2026-12-16T08:00:00+08:00", date: "Now to December 13 (Lock Before Daily Cutoffs)", title: "1. Lock PUBG Fantasy & Level Both Passes", tag: "PGC Fantasy-Only Missions", detail: "Lock PUBG Fantasy rosters every Game Day (December 2 to 6 and Grand Finals December 11 to 13) to level Event Pass: PGC 2026 ($3.99 USD, +78,500 BP & +400 G-Coin). Level Survivor Pass: Festive Fiasco ($4.99 USD, +44,000 BP & +500 G-Coin) toward Track 3 Level 30 before deciding to buy." },
  { id: "plan_2", start: "2026-12-03T15:00:00+08:00", end: "2026-12-31T10:00:00+08:00", date: "Daily 10:00 AM Reset & Weekly Thursdays", title: "2. Ongoing Daily & Weekly Routine", tag: "Save Week 2–4 G-Coin!", detail: "Do daily Golden Egg Check-in + Erangel matches (+400 check-in on December 25, 26, and 27), Weekly Supply (+23,000 BP each), December Check-ins 1–4, RENEGADE (ends December 23 at 10:00 AM), Demolition Veteran (+5,000 BP), and Weapon Vault (+30,000 BP). Keep Golden Egg Week 2 for December 15–16 so it rolls into late December, and save Week 3 and Week 4 for Late December." },
  { id: "plan_3", start: "2026-12-09T10:00:00+08:00", end: "2026-12-10T09:59:00+08:00", date: "December 9 (After 10:00 AM Philippine Time)", title: "3. Claim Additional Drops, Golden Egg Week 1 & November Reward 1", tag: "5-Yr Bonus + 7-Day G-Coin", detail: "Enter the lobby for Additional Drops (+500 G-Coin, 7-day expiry), claim Golden Egg Week 1 (+400 G-Coin, 15-day) before December 10 at 9:59 AM, and receive November Reward 1 (+10 THE SQUAD tickets + 1,000 5-year Bonus G-Coin; Reward 2 pays separately starting December 22)." },
  { id: "plan_4", start: "2026-12-10T10:00:00+08:00", end: "2026-12-16T08:00:00+08:00", date: "December 10 (10:00 AM) to December 15 (Before December 16 at 8:00 AM!)", title: "4. Stage 1 — Original IVE Cutoff & Selection Ticket Deadline", tag: "Snapshot Before Dec 16 / Dec 21", detail: "Because November Reward 2 now pays starting December 22, only wallet G-Coin + Reward 1 (1,000) + Additional Drops (500) + Golden Egg Weeks 1–2 (800) + PGC Pass (400) are available before December 16. Open all Original IVE Cargo Tickets and Member Set Selection Tickets before December 16 at 8:00 AM, and craft remaining Original IVE Tokens before December 21 at 8:00 AM so every new unique item counts toward +1,000 Bonus G-Coin on December 22." },
  { id: "plan_5", start: "2026-12-12T10:00:00+08:00", end: "2026-12-24T10:00:00+08:00", date: "December 12 (10:00 AM) to December 24 (10:00 AM)", title: "5. Complete Born to SurvIVE", tag: "+1 THE SQUAD Ticket", detail: "Queue with 2 or more friends and send 7 Duo or Squad compliments before December 24 at 10:00 AM." },
  { id: "plan_6", start: "2026-12-14T00:00:00+08:00", end: "2026-12-16T08:00:00+08:00", date: "December 14 to December 15 (Strictly Before December 16 at 8:00 AM!)", title: "6. Claim Fantasy Rewards & Decide on PGC 2026 Pass", tag: "+78,500 BP & +400 G-Coin", detail: "Claim PUBG Fantasy rewards starting December 14 (10:00 AM Philippine Time), and if buying Event Pass: PGC 2026 ($3.99 USD), buy it strictly before December 16 at 8:00 AM (31+ day G-Coin validity)." },
  { id: "plan_7", start: "2026-12-22T00:00:00+08:00", end: "2026-12-24T09:59:00+08:00", date: "December 22 or December 23 (Before December 24 at 9:59 AM)", title: "7. Claim Golden Egg Week 3 & Receive November Reward 2", tag: "+400 G-Coin + 1,000/Item Bonus", detail: "Receive November Reward 2 (+1,000 5-year Bonus G-Coin per unique Member Appearance or Imprint owned at December 21 8:00 AM) starting December 22, and wait until December 22 or 23 to claim Golden Egg Week 3 (+400 G-Coin, 15-day) so it stays active through January 6–7, 2027." },
  { id: "plan_8", start: "2026-12-25T19:00:00+08:00", end: "2026-12-26T01:00:00+08:00", date: "December 25 (7:00 PM) to December 26 (1:00 AM Philippine Time)", title: "8. Play Weekend Heatwave (6-Hour Window!)", tag: "+300 G-Coin (7-Day Expiry)", detail: "Be in-game during this exact 6-hour PC window and survive 60 minutes total (spectating teammates counts) for +300 G-Coin and 100 Contraband Coupons." },
  { id: "plan_9", start: "2026-12-25T10:00:00+08:00", end: "2026-12-30T08:00:00+08:00", date: "December 25 to December 29 (Before December 30 at 8:00 AM)", title: "9. Stage 2 — Late December Overlap & THE SQUAD Step-Up Packs", tag: "2,675 G-Coin Overlap (Step 2 + Step 3)", detail: "On December 25 to 26: claim Golden Egg Week 4 (+400 G-Coin, 15-day) and claim any Christmas Dinner! spin milestones you reach (10 total spins = 200 G-Coin, 20 total spins = 300 more, each 7-day — separate from random wheel drops; check the spin tracker in Free events). Before December 30 at 8:00 AM: if buying Survivor Pass: Festive Fiasco ($4.99 USD, +44,000 BP & +500 G-Coin), buy it now and combine your rolled-over G-Coin to purchase THE SQUAD Step 1, Step 2 (800), and Step 3 (1,875) before 7-day timers expire." },
  { id: "plan_10", start: "2026-12-30T08:00:00+08:00", end: "2027-01-11T08:00:00+08:00", date: "Before January 6, 2027 (8:00 AM) / Special Crafting January 11", title: "10. Buy Store BP Tickets & Claim An Yujin at 85 Pulls", tag: "Final Cutoff!", detail: "Convert remaining BP into 10,000 BP Cargo Tickets (50 Store limit), trade tokens (200 = 1 ticket, or save 750 Emote / 500 Gear / 2,000 Member Set), open Supply Bay before January 6 at 8:00 AM, and spend leftover Special Crafting tokens before January 11 at 8:00 AM." }
];

/* ------------------------------------------------------------
   State
   ------------------------------------------------------------ */

let state = loadState();

function active() {
  // Original IVE is retired to read-only history, so THE SQUAD is the only active banner.
  return state.squad;
}

function computeXmasStats() {
  const used = Math.max(0, Math.floor(Number(state.xmasSpinsUsed) || 0));
  const tickets = Math.max(0, Math.floor(Number(state.xmasTicketsOnHand) || 0));
  const reachableNow = used + tickets;
  const to10 = Math.max(0, 10 - used);
  const to20 = Math.max(0, 20 - used);
  return {
    used,
    tickets,
    reachableNow,
    to10,
    to20,
    ticketsNeededFor10: Math.max(0, to10 - tickets),
    ticketsNeededFor20: Math.max(0, to20 - tickets),
    reach10Now: used >= 10 || tickets >= to10,
    reach20Now: used >= 20 || tickets >= to20
  };
}

function getSliderTarget(key) {
  return GLOBAL_SLIDER_KEYS.has(key) ? state : active();
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_STATE);
    return normalizeState(JSON.parse(raw));
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}

function saveState() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch {}
}

function getTaskStatus(id) {
  const v = state.doneTasks[id];
  if (v === "plan" || v === "done" || v === "todo") return v;
  return v === true ? "done" : "todo";
}

function isPlanTask(id) {
  return getTaskStatus(id) === "plan";
}

function isDone(id) {
  return getTaskStatus(id) === "done";
}

/* ------------------------------------------------------------
   Small helpers
   ------------------------------------------------------------ */

function fmt(n) {
  return Number(n || 0).toLocaleString();
}

function formatFullDate(iso) {
  if (!iso) return "not set";
  const d = new Date(`${iso}T00:00:00+08:00`);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "Asia/Manila" });
}

function actionIcon(kind) {
  const paths = {
    ticket: '<path d="M3 9V7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a2.5 2.5 0 0 0 0 6v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a2.5 2.5 0 0 0 0-6Z"/><path d="M13 5v2M13 11v2M13 17v2"/>',
    bolt: '<path d="M13 2 4 14h6l-1 8 9-12h-6l1-8Z"/>',
    coin: '<circle cx="12" cy="12" r="8"/><path d="M9.5 9.5h5M9.5 12h5M12 9.5V16"/>',
    calendar: '<path d="M4 6h16v14H4zM8 3v4M16 3v4M4 10h16"/><path d="m9 15 2 2 4-4"/>',
    check: '<path d="m4 12 5 5L20 6"/>'
  };
  return `<span class="action-ico" aria-hidden="true"><svg viewBox="0 0 24 24">${paths[kind] || paths.check}</svg></span>`;
}

function setSelected(btn, selected, done = false) {
  btn.classList.toggle("is-done", selected && done);
  btn.classList.toggle("is-active", selected && !done);
  btn.classList.toggle("is-selected", selected && !done && btn.dataset.val === "none");
  if (selected && done) btn.classList.remove("is-selected");
}

/* ------------------------------------------------------------
   Controls
   ------------------------------------------------------------ */

function makeSliderRow({ key, label, min, max, step = 1, hint = "", editable = false, hardMax = false }) {
  const wrap = document.createElement("div");
  wrap.className = "control";
  wrap.id = `row_${key}`;
  const clampVal = (v) => {
    const clean = Math.max(min, Math.floor(Number(v) || 0));
    return hardMax ? Math.min(max, clean) : clean;
  };
  const readout = editable
    ? `<input id="num_${key}" type="number" inputmode="numeric" min="${min}"${hardMax ? ` max="${max}"` : ""} step="1" class="step-input" />`
    : `<span id="val_${key}" class="step-val"></span>`;
  wrap.innerHTML = `
    <div class="control-head">
      <span class="control-label">
        <span id="lbl_${key}">${label}</span>
        ${hint ? `<span class="control-hint">${hint}</span>` : ""}
      </span>
      <div class="stepper">
        <button data-dec="${key}" type="button" class="stepper-btn" aria-label="Decrease ${label}">−</button>
        ${readout}
        <button data-inc="${key}" type="button" class="stepper-btn" aria-label="Increase ${label}">+</button>
      </div>
    </div>
    <input id="rng_${key}" type="range" min="${min}" max="${max}" step="${step}" aria-label="${label}" />
  `;
  const rng = wrap.querySelector(`#rng_${key}`);
  rng.value = Math.min(max, getSliderTarget(key)[key]);
  rng.addEventListener("input", (e) => {
    getSliderTarget(key)[key] = Number(e.target.value);
    updateAll();
  });
  if (editable) {
    const num = wrap.querySelector(`#num_${key}`);
    num.value = getSliderTarget(key)[key];
    num.addEventListener("input", (e) => {
      getSliderTarget(key)[key] = clampVal(e.target.value);
      rng.value = Math.min(max, getSliderTarget(key)[key]);
      updateAll();
    });
    num.addEventListener("blur", () => { num.value = getSliderTarget(key)[key]; });
  }
  wrap.querySelector(`[data-dec="${key}"]`).addEventListener("click", () => {
    const tgt = getSliderTarget(key);
    tgt[key] = Math.max(min, tgt[key] - step);
    rng.value = Math.min(max, tgt[key]);
    updateAll();
  });
  wrap.querySelector(`[data-inc="${key}"]`).addEventListener("click", () => {
    const tgt = getSliderTarget(key);
    tgt[key] = editable && !hardMax ? tgt[key] + step : Math.min(max, tgt[key] + step);
    rng.value = Math.min(max, tgt[key]);
    updateAll();
  });
  return wrap;
}

function buildTodoGroup(containerId, items) {
  const box = document.getElementById(containerId);
  if (!box) return;
  box.innerHTML = "";

  items.forEach((item) => {
    const row = document.createElement("div");
    row.id = `todo_${item.id}`;
    row.className = "todo-row";
    const isOptional = item.tier === "optional";
    const badgeHtml = isOptional
      ? `<span class="badge badge-warn todo-tier-badge">${item.tierNote || "Optional"}</span>`
      : `<span class="badge badge-ok todo-tier-badge">Recommended</span>`;
    row.innerHTML = `
      <div class="todo-info">
        <div class="todo-title-wrap">
          <span class="todo-title">${item.title}</span>
          ${badgeHtml}
        </div>
        <div class="todo-sub">${item.sub}</div>
      </div>
      <div class="todo-right">
        <span class="todo-reward mono">${item.reward}</span>
        <div class="seg todo-seg" role="group" aria-label="${item.title} status">
          <button data-task="${item.id}" data-val="todo" type="button" class="task-mode-btn">To do</button>
          <button data-task="${item.id}" data-val="plan" type="button" class="task-mode-btn">Plan</button>
          <button data-task="${item.id}" data-val="done" type="button" class="task-mode-btn">Done</button>
        </div>
      </div>
    `;
    row.querySelectorAll(".task-mode-btn").forEach((b) => {
      b.addEventListener("click", () => {
        state.doneTasks[item.id] = b.dataset.val;
        updateAll();
      });
    });
    box.appendChild(row);
  });

  const oldMeter = document.getElementById(`meter_${containerId}`);
  if (oldMeter) oldMeter.remove();
  const meter = document.createElement("div");
  meter.className = "group-meter";
  meter.id = `meter_${containerId}`;
  meter.innerHTML = `
    <div class="group-meter-track"><div class="group-meter-fill"></div></div>
    <span class="group-meter-text"></span>
  `;
  box.insertAdjacentElement("afterend", meter);
}

function buildWeekToggleGrid(containerId, items, stateKey) {
  const box = document.getElementById(containerId);
  if (!box) return;
  box.innerHTML = "";
  items.forEach((w, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = `${stateKey}_${idx}`;
    btn.className = "week-toggle";
    btn.innerHTML = `<strong>${w.title}</strong><span>${w.sub}</span>`;
    btn.addEventListener("click", () => {
      state[stateKey][idx] = !state[stateKey][idx];
      updateAll();
    });
    box.appendChild(btn);
  });
}

function buildControls() {
  /* --- banner inventory --- */
  const prog = document.getElementById("progressControls");
  prog.innerHTML = "";
  [
    { key: "invTickets", label: "THE SQUAD tickets in inventory", min: 0, max: 60, editable: true },
    { key: "openedPulls", label: "THE SQUAD pulls already opened", min: 0, max: 120, editable: true },
    { key: "ownedTokens", label: "THE SQUAD tokens owned", min: 0, max: 2000, editable: true },
    { key: "bpBought", label: "THE SQUAD Store BP bought", min: 0, max: 50, editable: true, hardMax: true, hint: "(50 maximum)" }
  ].forEach((cfg) => prog.appendChild(makeSliderRow(cfg)));

  /* --- shared wallet --- */
  const wallet = document.getElementById("walletControls");
  wallet.innerHTML = "";
  [
    { key: "currentBp", label: "Account BP owned now", min: 0, max: 200000, step: 500, editable: true },
    { key: "currentGCoin", label: "Account permanent G-Coin", min: 0, max: 20000, step: 50, editable: true },
    { key: "limitedGCoin", label: "Account limited-time G-Coin", min: 0, max: 20000, step: 50, editable: true }
  ].forEach((cfg) => wallet.appendChild(makeSliderRow(cfg)));

  const expRow = document.createElement("div");
  expRow.className = "control";
  expRow.innerHTML = `
    <div class="control-head">
      <span class="control-label">Limited-time G-Coin expires on</span>
      <input id="inpLimitedExpiry" type="date" class="step-input date-input" />
    </div>
  `;
  const dateInp = expRow.querySelector("#inpLimitedExpiry");
  dateInp.value = state.limitedGCoinExpiry || "2026-12-18";
  dateInp.addEventListener("change", (e) => {
    state.limitedGCoinExpiry = e.target.value || "2026-12-18";
    updateAll();
  });
  wallet.appendChild(expRow);

  /* --- G-Coin draw mode --- */
  const gWrap = document.getElementById("customGCoinDrawWrap");
  gWrap.innerHTML = "";
  gWrap.appendChild(makeSliderRow({ key: "customGCoinDraws", label: "Single draws to buy", min: 0, max: 200, editable: true, hint: "(250 G-Coin each)" }));

  const starBox = document.getElementById("starlightControls");
  if (starBox) {
    starBox.innerHTML = "";
    [
      { key: "starlightPractice", label: "Invested Practice so far", min: 0, max: 30000, step: 100, editable: true, hint: "(5,000 per Debut)" },
      { key: "starlightBanked", label: "Unspent Practice in bank", min: 0, max: 5000, step: 100, editable: true },
      { key: "starlightLuckyGCoin", label: "Starlight Lucky box G-Coin counted", min: 0, max: 1000, step: 50, editable: true, hint: "(random 7-day; enter actual rolls only — Debut 3’s 200 is already in the wallet batch; Debut 4 not opened yet)" }
    ].forEach((cfg) => starBox.appendChild(makeSliderRow(cfg)));
  }

  const xmasBox = document.getElementById("xmasTrackerControls");
  if (xmasBox) {
    xmasBox.innerHTML = "";
    [
      { key: "xmasSpinsUsed", label: "Christmas Dinner! spins used", min: 0, max: 40, step: 1, editable: true, hint: "(one spin ticket per spin)" },
      { key: "xmasTicketsOnHand", label: "Christmas Dinner! spin tickets on hand", min: 0, max: 40, step: 1, editable: true }
    ].forEach((cfg) => xmasBox.appendChild(makeSliderRow(cfg)));
  }

  const starPointBox = document.getElementById("starlightPointControls");
  if (starPointBox) {
    starPointBox.innerHTML = "";
    [
      { key: "starlightPoints", label: "Points owned now", min: 0, max: 2000, step: 10, editable: true },
      { key: "starlightSpecialCrates", label: "Special Crate (Unlimited)", min: 0, max: 40, step: 1, editable: true, hint: "(50 Points each — outfits/timed gear)" },
      { key: "starlightStatBoosts", label: "Trainee Stat Boost (+10 attribute)", min: 0, max: 20, step: 1, editable: true, hint: "(100 Points each — stage stats only, no Practice)" }
    ].forEach((cfg) => starPointBox.appendChild(makeSliderRow(cfg)));
  }
  buildWeekToggleGrid("starlightShopGrid", STARLIGHT_SHOP_ITEMS, "starlightShopItems");

  /* --- Golden Egg tracker --- */
  const eggBalBox = document.getElementById("eggBalanceControl");
  eggBalBox.innerHTML = "";
  eggBalBox.appendChild(makeSliderRow({ key: "goldenEggBalance", label: "Golden Eggs owned now", min: 0, max: 15000, step: 50, editable: true }));

  const eggExtraBox = document.getElementById("eggExtraControls");
  eggExtraBox.innerHTML = "";
  [
    { key: "goldenEggChests", label: "Hunter's Chest x 1", min: 0, max: 4, step: 1, hint: "(100 Golden Eggs each, 1 per week)" },
    { key: "goldenEggPolymers", label: "Polymer x 30", min: 0, max: 4, step: 1, hint: "(100 Golden Eggs each, 1 per week)" }
  ].forEach((cfg) => eggExtraBox.appendChild(makeSliderRow(cfg)));

  buildWeekToggleGrid("eggSetGrid", GOLDEN_EGG_SETS, "goldenEggSets");

  const eggCal = document.getElementById("eggCalendarGrid");
  eggCal.innerHTML = "";
  GOLDEN_EGG_CALENDAR.forEach((d) => {
    const dayNum = Number(d.date.slice(8, 10));
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = `eggday_${d.date}`;
    btn.className = "egg-day";
    btn.title = `${d.label} — +${d.eggs} check-in eggs (${d.note})`;
    btn.innerHTML = `<strong>${dayNum}</strong><span>+${d.eggs}</span>`;
    btn.addEventListener("click", () => {
      if (state.goldenEggSkipDays[d.date]) delete state.goldenEggSkipDays[d.date];
      else state.goldenEggSkipDays[d.date] = true;
      updateAll();
    });
    eggCal.appendChild(btn);
  });

  /* --- Step-up packs --- */
  const stepGrid = document.getElementById("stepUpGrid");
  stepGrid.innerHTML = "";
  STEP_PACKS.forEach((p) => {
    const card = document.createElement("article");
    card.id = `btn_${p.id}`;
    card.className = "step-card";
    card.innerHTML = `
      <div class="step-top">
        <span class="step-name">${p.label}</span>
        <span class="step-cost">${fmt(p.cost)} <small>G-Coin</small></span>
      </div>
      <div class="step-reward">${p.note}</div>
      <div class="seg step-modes" role="group" aria-label="${p.label} status">
        <button data-step="${p.id}" data-val="none" type="button" class="step-mode-btn">Skip</button>
        <button data-step="${p.id}" data-val="plan" type="button" class="step-mode-btn">Plan</button>
        <button data-step="${p.id}" data-val="bought" type="button" class="step-mode-btn">Bought</button>
      </div>
    `;
    card.querySelectorAll(".step-mode-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        active()[p.id] = btn.dataset.val;
        updateAll();
      });
    });
    stepGrid.appendChild(card);
  });

  /* --- free event groups --- */
  buildTodoGroup("goldenEggGrid", TODO_FREE.egg);
  buildTodoGroup("renegadeGrid", TODO_FREE.renegade);
  buildTodoGroup("checkinGrid", TODO_FREE.checkin);
  buildTodoGroup("supplyGrid", TODO_FREE.supply);
  buildTodoGroup("oneTimeGrid", TODO_FREE.onetime);
  buildTodoGroup("starlightGrid", TODO_FREE.starlight);

  /* --- November unique items --- */
  const evtSliders = document.getElementById("eventSliders");
  evtSliders.innerHTML = "";
  evtSliders.appendChild(makeSliderRow({ key: "novIveUniqueItems", label: "November IVE unique member items owned", min: 0, max: 12, step: 1, hint: "(1,000 Bonus G-Coin each • Dec 22 — counted unless already claimed in wallet)" }));
}

/* ------------------------------------------------------------
   Core calculation engine (unchanged logic)
   ------------------------------------------------------------ */

function getLimitedBatchStats(eventDay) {
  const raw = [];
  const mainAmt = Math.max(0, Number(state.limitedGCoin) || 0);
  if (mainAmt > 0) {
    raw.push({ amount: mainAmt, exp: state.limitedGCoinExpiry || "2026-12-18", isPrimary: true });
  }
  (Array.isArray(state.limitedBatches) ? state.limitedBatches : []).forEach((b) => {
    const amt = Math.max(0, Number(b && b.amount) || 0);
    const exp = (b && b.exp) || "2026-12-24";
    if (amt > 0) raw.push({ amount: amt, exp, isPrimary: false });
  });
  raw.sort((a, b) => a.exp.localeCompare(b.exp));

  let earlyTotal = 0, midTotal = 0, lateTotal = 0, expiredTotal = 0;
  const batches = raw.map((item) => {
    let bucket = "late";
    if (item.exp < eventDay) {
      bucket = "expired";
      expiredTotal += item.amount;
    } else if (item.exp < "2026-12-10") {
      bucket = "early";
      earlyTotal += item.amount;
    } else if (item.exp < "2026-12-25") {
      bucket = "mid";
      midTotal += item.amount;
    } else {
      lateTotal += item.amount;
    }
    return { ...item, bucket };
  });

  const usableTotal = earlyTotal + midTotal + lateTotal;
  let overallBucket = "none";
  if (usableTotal > 0) {
    if (midTotal > 0) overallBucket = "mid";
    else if (earlyTotal > 0) overallBucket = "early";
    else overallBucket = "late";
  } else if (expiredTotal > 0) {
    overallBucket = "expired";
  }

  return { earlyTotal, midTotal, lateTotal, expiredTotal, usableTotal, overallBucket, batches };
}

function computeStarlightStats(eventDay) {
  const startTotal = Math.max(0, Number(state.starlightPractice) || 0) + Math.max(0, Number(state.starlightBanked) || 0);
  const dailyPace = Math.max(0, Number(state.starlightDailyTier) || 0);
  const endDay = "2027-01-04";
  const startMs = new Date(`${eventDay}T00:00:00Z`).getTime();
  const endMs = new Date(`${endDay}T00:00:00Z`).getTime();
  const thresholds = STARLIGHT_DEBUTS;
  const milestoneDates = {};
  thresholds.forEach((t) => {
    if (startTotal >= t.req) milestoneDates[t.debut] = "Reached";
  });

  let running = startTotal;
  let preDec16Total = startTotal;
  let activeDays = 0;
  if (!isNaN(startMs) && !isNaN(endMs) && startMs <= endMs) {
    for (let ms = startMs; ms <= endMs; ms += 86400000) {
      const iso = new Date(ms).toISOString().slice(0, 10);
      const isToday = iso === eventDay;
      if (isToday && !state.starlightIncludeToday) continue;
      activeDays += 1;
      running += dailyPace;
      if (iso <= "2026-12-15") preDec16Total = running;
      thresholds.forEach((t) => {
        if (!milestoneDates[t.debut] && running >= t.req) {
          milestoneDates[t.debut] = new Date(`${iso}T00:00:00+08:00`).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "Asia/Manila" });
        }
      });
    }
  }
  const debutsUnlockedNow = Math.min(6, Math.floor(startTotal / 5000));
  const debutsProjected = Math.min(6, Math.floor(running / 5000));
  const pointsOwned = Math.max(0, Number(state.starlightPoints) || 0);
  const dailyPointsPace = dailyPace >= 1000 ? 50 : (dailyPace >= 700 ? 30 : 0);
  const remainingCyclePoints = activeDays * dailyPointsPace;
  const projectedPoints = pointsOwned + remainingCyclePoints;
  const shopItemsCost = STARLIGHT_SHOP_COSTS.reduce((sum, cost, idx) => sum + (state.starlightShopItems?.[idx] ? cost : 0), 0);
  const specialCratesCost = Math.max(0, Number(state.starlightSpecialCrates) || 0) * 50;
  const statBoostsCost = Math.max(0, Number(state.starlightStatBoosts) || 0) * 100;
  const plannedPointsCost = shopItemsCost + specialCratesCost + statBoostsCost;
  const pointSurplus = projectedPoints - plannedPointsCost;
  return {
    startTotal, dailyPace, activeDays, projectedTotal: running, preDec16Total, debutsUnlockedNow, debutsProjected, milestoneDates, thresholds,
    pointsOwned, dailyPointsPace, remainingCyclePoints, projectedPoints, shopItemsCost, specialCratesCost, statBoostsCost, plannedPointsCost, pointSurplus
  };
}

function calculateBanner(bannerKey) {
  const b = bannerKey === "orig" ? state.orig : state.squad;
  const isSquad = bannerKey === "squad";

  if (!isSquad) {
    // Original IVE is retired to read-only history: report the recorded final
    // record only. It never plans, reserves BP/G-Coin, or counts shared events.
    const opened = Math.max(0, Math.floor(Number(b.openedPulls) || 0));
    const tokensLeft = Math.max(0, Math.floor(Number(b.ownedTokens) || 0));
    const guaranteeSecured = opened >= 85;
    return {
      bannerKey, retired: true, openedPulls: opened, guaranteeSecured,
      totalBp: 0, bpTickets: 0, totalBpUsedCap: 0, remainingBpCap: 0, bpToNextTicket: 0, neededBpTicketsFor85: null, bpGapFor85: null,
      eggCount: 0, eggBp: 0, eggGCoin: 0, eggWeek1GCoin: 0, eggWeek2GCoin: 0, eggMidGCoin: 0, lateDecGCoin: 0, addDropsGCoin: 0, compTickets: 0, compReward1GCoin: 0, compReward2GCoin: 0, compGCoin: 0,
      customGCoin: 0,
      limitedBucket: "none", limitedGCoinUsable: 0, limitedStats: { earlyTotal: 0, midTotal: 0, lateTotal: 0, usableTotal: 0, overallBucket: "none", batches: [] }, limitedBatchDetails: [], starlightStats: null,
      activeMissionDate: "", activeEggDaysCount: 0, remainingCheckinEggs: 0, remainingPlayEggs: 0, projectedGoldenEggs: 0, plannedGoldenEggCost: 0, goldenEggSurplus: 0,
      renegadeTickets: 0, checkinTickets: 0, checkinBp: 0, supplyBp: 0, bornTickets: 0, demoBp: 0, vaultBpDone: 0, heatwaveGCoin: 0, xmasTenGCoin: 0, xmasTwentyGCoin: 0, xmasGCoinDone: 0,
      passBp: 0, passGCoin: 0, starterBp: 0, starterGCoin: 0, starlightLuckyGCoin: 0, customBp: 0, customGCoin: 0,
      remFreeTickets: 0, remFreeBp: 0, remFreeGCoin: 0, remEggCount: 0,
      rawAvailableGCoin: 0, preDec16Pool: 0, origGCoinReserved: 0, origBpReserved: 0, availableGCoin: 0, stepCost: 0, afterStepGCoin: 0, maxSingleDraws: 0, singleDrawCost: 0, totalGCoinSpent: 0, gCoinDiff: 0, gCoinRemaining: 0, planAffordable: true, gCoinShortfall: 0, gCoinToNextDraw: 0,
      eventTickets: 0, stepTickets: 0, directGCoinTickets: 0, customTickets: 0,
      milestoneBonus: 0, tokenTrades: 0, totalPulls: opened, ticketsToOpen: 0, totalTokensAfterTrade: tokensLeft
    };
  }

  const customTickets = b.customEvents.reduce((s, e) => s + e.tickets, 0) + b.extraTickets;
  const customBp = b.customEvents.reduce((s, e) => s + e.bp, 0) + b.extraBp;
  const customGCoin = b.customEvents.reduce((s, e) => s + e.gcoin, 0) + b.extraGCoin;

  let eggCount = 0, eggBp = 0, eggWeek1GCoin = 0, eggWeek2GCoin = 0, eggLateGCoin = 0;
  let remEggCount = 0, remEggBp = 0, remEggGCoin = 0;
  TODO_FREE.egg.forEach((item) => {
    const st = getTaskStatus(item.id);
    if (st === "plan") {
      eggCount += 1;
      eggBp += item.bp;
      if (item.id === "egg_0") eggWeek1GCoin += item.gcoin;
      else if (item.id === "egg_1") eggWeek2GCoin += item.gcoin;
      else eggLateGCoin += item.gcoin;
    } else if (st === "todo") {
      remEggCount += 1;
      remEggBp += item.bp;
      remEggGCoin += item.gcoin;
    }
  });
  const eggMidGCoin = eggWeek1GCoin + eggWeek2GCoin;
  const eggGCoin = eggMidGCoin + eggLateGCoin;

  const renegadeTickets = isSquad ? TODO_FREE.renegade.reduce((s, x) => s + (isPlanTask(x.id) ? x.tickets : 0), 0) : 0;
  const checkinTickets = isSquad ? TODO_FREE.checkin.reduce((s, x) => s + (isPlanTask(x.id) ? x.tickets : 0), 0) : 0;
  const checkinBp = TODO_FREE.checkin.reduce((s, x) => s + (isPlanTask(x.id) ? x.bp : 0), 0);
  const supplyBp = TODO_FREE.supply.reduce((s, x) => s + (isPlanTask(x.id) ? x.bp : 0), 0);

  const bornTickets = isSquad && isPlanTask("one_born") ? 1 : 0;
  const demoBp = isPlanTask("one_demo") ? 5000 : 0;
  const vaultBpDone = isPlanTask("one_vault") ? 30000 : 0;
  const addDropsGCoin = isPlanTask("one_drops") ? 500 : 0;
  const heatwaveGCoin = isPlanTask("one_heat") ? 300 : 0;
  const xmasTenGCoin = isPlanTask("one_xmas_10") ? 200 : 0;
  const xmasTwentyGCoin = isPlanTask("one_xmas_20") ? 300 : 0;
  const xmasGCoinDone = xmasTenGCoin + xmasTwentyGCoin;

  const xmasStats = computeXmasStats();
  const remFreeTickets = isSquad ? (TODO_FREE.renegade.reduce((s, x) => s + (getTaskStatus(x.id) === "todo" ? x.tickets : 0), 0) + TODO_FREE.checkin.reduce((s, x) => s + (getTaskStatus(x.id) === "todo" ? x.tickets : 0), 0) + (getTaskStatus("one_born") === "todo" ? 1 : 0)) : 0;
  const remFreeBp = isSquad ? (remEggBp + TODO_FREE.checkin.reduce((s, x) => s + (getTaskStatus(x.id) === "todo" ? x.bp : 0), 0) + TODO_FREE.supply.reduce((s, x) => s + (getTaskStatus(x.id) === "todo" ? x.bp : 0), 0) + (getTaskStatus("one_demo") === "todo" ? 5000 : 0) + (getTaskStatus("one_vault") === "todo" ? 30000 : 0)) : 0;
  // Christmas Dinner! milestones only count as unclaimed To Do potential when
  // the spin tickets on hand can actually carry the tracker to that milestone.
  const xmasTodoGCoin = (getTaskStatus("one_xmas_10") === "todo" && xmasStats.reach10Now ? 200 : 0)
    + (getTaskStatus("one_xmas_20") === "todo" && xmasStats.reach20Now ? 300 : 0);
  const remFreeGCoin = remEggGCoin + (getTaskStatus("one_drops") === "todo" ? 500 : 0) + (getTaskStatus("one_heat") === "todo" ? 300 : 0) + xmasTodoGCoin;

  const novCompPlanned = state.novIveCargoComp === "plan";
  const pgcPlanned = state.passPgc === "plan";
  const festPlanned = state.passFestive === "plan";
  const festPremiumPlanned = state.passFestivePremium === "plan";
  const starterPlanned = state.starterPack === "plan";
  const compTickets = isSquad && novCompPlanned ? 10 : 0;
  const compReward1GCoin = novCompPlanned ? 1000 : 0;
  const compReward2GCoin = state.novReward2Claimed ? 0 : Math.max(0, Number(state.novIveUniqueItems) || 0) * 1000;
  const compGCoin = compReward1GCoin + (isSquad ? compReward2GCoin : 0);

  const passBp = (pgcPlanned ? 78500 : 0) + (festPlanned ? 14000 : 0) + (festPremiumPlanned ? 30000 : 0);
  const passGCoin = (pgcPlanned ? 400 : 0) + (festPlanned ? 100 : 0) + (festPremiumPlanned ? 400 : 0);
  const starterBp = starterPlanned ? 10000 : 0;
  const starterGCoin = starterPlanned ? 500 : 0;

  const preDec16CheckinBp = (isPlanTask("chk_0") ? 2500 : 0) + (isPlanTask("chk_1") ? 2500 : 0);
  const preDec16SupplyBp = (isPlanTask("sup_0") ? 23000 : 0) + (isPlanTask("sup_1") ? 23000 : 0);
  const preDec16EggBp = (isPlanTask("egg_0") ? 5000 : 0) + (isPlanTask("egg_1") ? 5000 : 0);
  // Original IVE is retired to read-only history: it never reserves G-Coin or BP anymore.
  const origGCoinReserved = 0;
  const origBpReserved = 0;

  const remainingBpCap = Math.max(0, 50 - b.bpBought);
  let totalBp = 0, bpTickets = 0;
  if (isSquad) {
    totalBp = Math.max(0, state.currentBp + supplyBp + checkinBp + demoBp + vaultBpDone + eggBp + passBp + starterBp + customBp - origBpReserved);
    bpTickets = Math.min(remainingBpCap, Math.floor(totalBp / 10000));
  } else {
    totalBp = state.currentBp + preDec16SupplyBp + preDec16CheckinBp + demoBp + vaultBpDone + preDec16EggBp + (pgcPlanned ? 78500 : 0) + customBp;
    const maxOrigBpTickets = Math.min(remainingBpCap, Math.floor(totalBp / 10000));
    bpTickets = Math.min(maxOrigBpTickets, Math.max(0, Math.floor(Number(b.bpToPlan) || 0)));
  }
  const totalBpUsedCap = Math.min(50, b.bpBought + bpTickets);
  const bpRemainder = totalBp - (bpTickets * 10000);
  const bpToNextTicket = bpTickets >= remainingBpCap ? 0 : (10000 - (bpRemainder % 10000));

  const lateDecGCoin = isSquad ? (eggLateGCoin + xmasGCoinDone + heatwaveGCoin) : 0;
  const eventDay = new Date(Date.now() - 2 * 3600 * 1000).toISOString().slice(0, 10);
  const limitedStats = getLimitedBatchStats(eventDay);
  const limitedGCoinUsable = limitedStats.usableTotal;
  const limitedBucket = limitedStats.overallBucket;
  const starlightStats = computeStarlightStats(eventDay);
  const starlightLuckyGCoin = Math.max(0, Number(state.starlightLuckyGCoin) || 0);
  const preDec16Pool = state.currentGCoin + limitedGCoinUsable + eggMidGCoin + addDropsGCoin + compReward1GCoin + (pgcPlanned ? 400 : 0);
  const rawAvailableGCoin = isSquad
    ? (state.currentGCoin + limitedGCoinUsable + eggMidGCoin + addDropsGCoin + compGCoin + lateDecGCoin + passGCoin + starterGCoin + starlightLuckyGCoin + customGCoin)
    : (preDec16Pool + customGCoin);
  const availableGCoin = Math.max(0, rawAvailableGCoin - origGCoinReserved);

  let stepTickets = 0, stepTokens = 0, stepCost = 0;
  STEP_PACKS.forEach((p) => {
    if (b[p.id] === "plan") {
      stepTickets += p.tickets;
      stepTokens += p.tokens;
      stepCost += p.cost;
    }
  });

  const afterStepGCoin = availableGCoin - stepCost;
  const maxSingleDraws = afterStepGCoin >= 250 ? Math.floor(afterStepGCoin / 250) : 0;
  let directGCoinTickets = 0;
  if (b.gcoinDrawMode === "max") {
    directGCoinTickets = maxSingleDraws;
  } else if (b.gcoinDrawMode === "custom") {
    directGCoinTickets = Math.max(0, b.customGCoinDraws);
  }
  const singleDrawCost = directGCoinTickets * 250;
  const totalGCoinSpent = stepCost + singleDrawCost;
  const gCoinDiff = availableGCoin - totalGCoinSpent;
  const gCoinRemaining = gCoinDiff;
  const planAffordable = gCoinRemaining >= 0;
  const gCoinShortfall = Math.max(0, -gCoinRemaining);
  const gCoinToNextDraw = gCoinRemaining <= 0
    ? (250 - Math.min(0, gCoinRemaining))
    : (250 - (gCoinRemaining % 250));

  const eventTickets = renegadeTickets + checkinTickets + bornTickets + compTickets;

  function runPullSimulation(bpTicketsInput) {
    const baseTickets = b.invTickets + eventTickets + bpTicketsInput + stepTickets + directGCoinTickets + customTickets;
    let simPulls = b.openedPulls + baseTickets;
    let got15 = b.openedPulls >= 15;
    let got55 = b.openedPulls >= 55;
    let simMilestone = 0;

    function applyMilestones() {
      let added = 0;
      if (!got15 && simPulls >= 15) { got15 = true; added += 1; }
      if (!got55 && simPulls >= 55) { got55 = true; added += 2; }
      simPulls += added;
      simMilestone += added;
      return added;
    }

    applyMilestones();
    const uncountedDraws = simPulls - b.openedPulls;
    let simTokens = b.ownedTokens + stepTokens + (uncountedDraws * 15);
    let simTrades = 0;

    const reserve = b.tradeMode === "keep750" ? (bannerKey === "orig" ? 2000 : 750) : 0;
    if (b.tradeMode !== "none") {
      while (simTokens - reserve >= 200) {
        const canTrade = Math.floor((simTokens - reserve) / 200);
        simTokens -= canTrade * 200;
        simTrades += canTrade;
        simPulls += canTrade;
        const ms = applyMilestones();
        simTokens += (canTrade + ms) * 15;
      }
    }
    return { totalPulls: simPulls, milestoneBonus: simMilestone, tokenTrades: simTrades, tokenPool: simTokens };
  }

  const simMain = runPullSimulation(bpTickets);
  const totalPulls = simMain.totalPulls;
  const milestoneBonus = simMain.milestoneBonus;
  const tokenTrades = simMain.tokenTrades;
  const tokenPool = simMain.tokenPool;
  const ticketsToOpen = totalPulls - b.openedPulls;
  // Projected pulls only secure the 85-draw guarantee when the planned G-Coin
  // spending (Step-Up packs / custom singles) is actually funded.
  const guaranteeSecured = totalPulls >= 85 && planAffordable;

  let neededBpTicketsFor85 = null;
  for (let testBp = bpTickets; testBp <= remainingBpCap; testBp++) {
    if (runPullSimulation(testBp).totalPulls >= 85) {
      neededBpTicketsFor85 = testBp;
      break;
    }
  }
  const bpGapFor85 = neededBpTicketsFor85 === null ? null : Math.max(0, (neededBpTicketsFor85 * 10000) - totalBp);

  const activeMissionDate = new Date(Date.now() - 2 * 3600 * 1000).toISOString().slice(0, 10);
  const activeEggDaysList = GOLDEN_EGG_CALENDAR.filter((d) => {
    if (d.date < activeMissionDate) return false;
    if (d.date === activeMissionDate && !state.goldenEggIncludeToday) return false;
    return !state.goldenEggSkipDays[d.date];
  });
  const remainingCheckinEggs = activeEggDaysList.reduce((s, d) => s + d.eggs, 0);
  const remainingPlayEggs = activeEggDaysList.length * (Number(state.goldenEggPlayTier) || 0);
  const projectedGoldenEggs = (Number(state.goldenEggBalance) || 0) + remainingCheckinEggs + remainingPlayEggs;
  const squadEggCount = TODO_FREE.egg.filter((item) => isPlanTask(item.id)).length;
  const weeklyCoreEggCost = squadEggCount * 500;
  const chestEggCost = (Number(state.goldenEggChests) || 0) * 100;
  const polymerEggCost = (Number(state.goldenEggPolymers) || 0) * 100;
  const setEggCost = state.goldenEggSets.filter(Boolean).length * 300;
  const plannedGoldenEggCost = weeklyCoreEggCost + chestEggCost + polymerEggCost + setEggCost;
  const goldenEggSurplus = projectedGoldenEggs - plannedGoldenEggCost;

  return {
    bannerKey, openedPulls: b.openedPulls,
    totalBp, bpTickets, totalBpUsedCap, remainingBpCap, bpToNextTicket, neededBpTicketsFor85, bpGapFor85,
    eggCount, eggBp, eggGCoin, eggWeek1GCoin, eggWeek2GCoin, eggMidGCoin, lateDecGCoin, addDropsGCoin, compTickets, compReward1GCoin, compReward2GCoin, compGCoin, limitedBucket, limitedGCoinUsable, limitedStats, limitedBatchDetails: limitedStats.batches, starlightStats,
    activeMissionDate, activeEggDaysCount: activeEggDaysList.length, remainingCheckinEggs, remainingPlayEggs, projectedGoldenEggs, plannedGoldenEggCost, goldenEggSurplus,
    renegadeTickets, checkinTickets, checkinBp, supplyBp, bornTickets, demoBp, vaultBpDone, heatwaveGCoin, xmasTenGCoin, xmasTwentyGCoin, xmasGCoinDone, passBp, passGCoin, starterBp, starterGCoin, starlightLuckyGCoin, customBp, customGCoin,
    remFreeTickets, remFreeBp, remFreeGCoin, remEggCount, xmasStats,
    rawAvailableGCoin, preDec16Pool, origGCoinReserved, origBpReserved, availableGCoin, stepCost, afterStepGCoin, maxSingleDraws, singleDrawCost, totalGCoinSpent, gCoinDiff, gCoinRemaining, planAffordable, gCoinShortfall, guaranteeSecured, gCoinToNextDraw,
    eventTickets, stepTickets, directGCoinTickets, customTickets,
    milestoneBonus, tokenTrades, totalPulls, ticketsToOpen, totalTokensAfterTrade: tokenPool
  };
}

function calculate() {
  return calculateBanner(state.activeBanner);
}

function computeGCoinOverlapSummary(res) {
  const isOrigBanner = res.bannerKey === "orig";
  const b = isOrigBanner ? state.orig : state.squad;
  const extraGNow = res.customGCoin;
  const earlyLimited = res.limitedStats ? res.limitedStats.earlyTotal : 0;
  const midLimited = res.limitedStats ? res.limitedStats.midTotal : 0;
  const lateLimited = res.limitedStats ? res.limitedStats.lateTotal : 0;

  // Original IVE is retired and no longer reserves any G-Coin from THE SQUAD.
  const midExpiringLeft = res.eggWeek1GCoin + res.addDropsGCoin + midLimited;
  const eggWeek2AfterOrig = res.eggWeek2GCoin;
  const pgcAfterOrig = state.passPgc === "plan" ? 400 : 0;
  const comp1AfterOrig = res.compReward1GCoin;
  const lateLimitedAfterOrig = lateLimited;
  const permAfterOrig = state.currentGCoin;

  let remStep2 = isOrigBanner ? 0 : (b.step2 === "plan" ? 800 : 0);
  const takeStep2 = (avail) => {
    const used = Math.min(avail, remStep2);
    remStep2 -= used;
    return avail - used;
  };
  takeStep2(midExpiringLeft);
  const eggWeek2Rollover = takeStep2(eggWeek2AfterOrig);
  const comp1Rollover = takeStep2(comp1AfterOrig);
  const pgcRollover = takeStep2(pgcAfterOrig);
  const lateLimitedRollover = takeStep2(lateLimitedAfterOrig);
  const permRollover = takeStep2(permAfterOrig);

  const comp2Bonus = isOrigBanner ? 0 : res.compReward2GCoin;
  const festiveG = !isOrigBanner
    ? (state.passFestive === "plan" ? 100 : 0) + (state.passFestivePremium === "plan" ? 400 : 0)
    : 0;
  const starterG = !isOrigBanner && state.starterPack === "plan" ? 500 : 0;
  const starlightG = !isOrigBanner ? res.starlightLuckyGCoin : 0;
  const midPoolTotal = res.eggWeek1GCoin + res.addDropsGCoin + res.eggWeek2GCoin + res.compReward1GCoin + midLimited;
  const latePeakPool = res.lateDecGCoin + comp2Bonus + eggWeek2Rollover + comp1Rollover + pgcRollover + permRollover + festiveG + starterG + starlightG + lateLimitedRollover + extraGNow;

  const lateSources = [];
  if (comp1Rollover > 0) lateSources.push(`November Reward 1 Bonus G-Coin (${fmt(comp1Rollover)} G-Coin)`);
  if (comp2Bonus > 0) lateSources.push(`November Reward 2 Dec 22 Bonus G-Coin (${fmt(comp2Bonus)} G-Coin)`);
  if (eggWeek2Rollover > 0) lateSources.push(`Golden Egg Week 2 rolled forward (${fmt(eggWeek2Rollover)} G-Coin)`);
  if (!isOrigBanner && isPlanTask("egg_2")) lateSources.push("Golden Egg Week 3 (400 G-Coin)");
  if (!isOrigBanner && isPlanTask("egg_3")) lateSources.push("Golden Egg Week 4 (400 G-Coin)");
  if (res.xmasTenGCoin > 0) lateSources.push(`Christmas Dinner! 10-spin reward (${res.xmasTenGCoin} G-Coin)`);
  if (res.xmasTwentyGCoin > 0) lateSources.push(`Christmas Dinner! 20-spin reward (${res.xmasTwentyGCoin} G-Coin)`);
  if (res.heatwaveGCoin > 0) lateSources.push("Weekend Heatwave (300 G-Coin)");
  if (permRollover > 0) lateSources.push(`Permanent G-Coin (${fmt(permRollover)} G-Coin)`);
  if (lateLimitedRollover > 0) lateSources.push(`Late-December Limited-time G-Coin (${fmt(lateLimitedRollover)} G-Coin)`);
  if (pgcRollover + festiveG > 0) lateSources.push(`Event Passes (${fmt(pgcRollover + festiveG)} G-Coin)`);
  if (starterG > 0) lateSources.push(`Starter Pack (${fmt(starterG)} G-Coin)`);
  if (starlightG > 0) lateSources.push(`Starlight Lucky boxes (${fmt(starlightG)} G-Coin counted, not guaranteed)`);
  if (extraGNow > 0) lateSources.push(`Custom or extra G-Coin (${fmt(extraGNow)} G-Coin)`);

  return { midPoolTotal, origReserved: 0, latePeakPool, lateSources, stage2Need: 1875 };
}

function updateAll(markDirty = true) {
  if (markDirty) {
    state.updatedAt = Date.now();
    scheduleCloudPush();
  }
  saveState();

  const isOrig = state.activeBanner === "orig";
  const b = isOrig ? state.orig : state.squad;

  /* --- banner switch & page copy --- */
  document.querySelectorAll(".banner-btn").forEach((btn) => {
    const on = btn.dataset.banner === state.activeBanner;
    btn.classList.toggle("is-active", on);
    btn.setAttribute("aria-selected", on ? "true" : "false");
  });

  document.getElementById("heroTitle").textContent = isOrig
    ? "Original IVE — Retired"
    : "THE SQUAD (IVE) Pull Calculator";
  document.getElementById("heroSub").textContent = isOrig
    ? "PUBG PC • Returning IVE skins • Ended December 16, 2026 (8:00 AM Philippine Time) • Kept as read-only history"
    : "PUBG PC • New IVE skins • Ends January 6, 2027 (8:00 AM Philippine Time)";
  document.getElementById("milestoneBarTitle").textContent = isOrig
    ? "Original IVE — final record"
    : "THE SQUAD milestones";
  const m85Small = document.querySelector("#m85 small");
  if (m85Small) m85Small.textContent = isOrig ? "Guarantee" : "An Yujin";
  updateHeroCountdown();

  document.getElementById("statsSectionTitle").textContent = isOrig
    ? "Original IVE — read-only history"
    : "THE SQUAD inventory";
  document.getElementById("statsSectionHint").textContent = isOrig
    ? "Retired banner. Its record is view-only; all planning now counts toward THE SQUAD."
    : "THE SQUAD items, plus the shared account wallet.";

  const rowBpPlan = document.getElementById("row_bpToPlan");
  if (rowBpPlan) rowBpPlan.classList.add("hidden");

  document.getElementById("lbl_invTickets").textContent = isOrig ? "Original IVE tickets in inventory (ended)" : "THE SQUAD tickets in inventory";
  document.getElementById("lbl_openedPulls").textContent = isOrig ? "Original IVE pulls already opened" : "THE SQUAD pulls already opened";
  document.getElementById("lbl_ownedTokens").textContent = isOrig ? "Original IVE tokens owned at end" : "THE SQUAD tokens owned";
  document.getElementById("lbl_bpBought").textContent = isOrig ? "Original IVE Store BP bought" : "THE SQUAD Store BP bought";

  document.getElementById("squadOnlyStatsWrap").classList.toggle("hidden", isOrig);
  document.getElementById("origSharedHint").classList.toggle("hidden", !isOrig);
  document.getElementById("origEventsNotice").classList.toggle("hidden", !isOrig);
  document.getElementById("squadEventsWrap").classList.toggle("hidden", isOrig);
  // Retired Original IVE history is read-only: hide every planning control and
  // show only its final record. Shared wallet stays editable (it is THE SQUAD's wallet now).
  document.getElementById("progressControls").classList.toggle("hidden", isOrig);
  const origRecordEl = document.getElementById("origRecordBox");
  if (origRecordEl) {
    origRecordEl.classList.toggle("hidden", !isOrig);
    if (isOrig) {
      const o = state.orig;
      origRecordEl.innerHTML = `<strong>Original IVE final record (read-only)</strong>
        <p>Ended December 16, 2026 at 8:00 AM Philippine Time. ${fmt(o.openedPulls)} pulls opened${o.openedPulls >= 85 ? " (85-draw guarantee reached)" : ""} &bull; ${fmt(o.invTickets)} tickets left in inventory &bull; ${fmt(o.ownedTokens)} tokens left (expired December 21, 2026 at 8:00 AM Philippine Time) &bull; ${fmt(o.bpBought)} Store BP tickets bought.</p>
        <p>This banner is retired and cannot be planned. Nothing here reserves G-Coin or BP, and free December events count only toward THE SQUAD. Switch to THE SQUAD to edit inventory.</p>`;
    }
  }
  ["stepUpCard", "passesCard", "tokenTradeCard", "customCard"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.classList.toggle("hidden", isOrig);
  });

  /* --- numeric readouts --- */
  const units = {
    invTickets: " tickets", openedPulls: " pulls", ownedTokens: " tokens",
    bpBought: " tickets", bpToPlan: " tickets",
    currentBp: " BP", currentGCoin: " G-Coin", limitedGCoin: " G-Coin",
    customGCoinDraws: " pulls",
    goldenEggBalance: " Golden Eggs", goldenEggChests: " chests", goldenEggPolymers: " sets",
    starlightPractice: " Practice", starlightBanked: " Practice", starlightLuckyGCoin: " G-Coin",
    starlightPoints: " Points", starlightSpecialCrates: " crates", starlightStatBoosts: " boosts",
    novIveUniqueItems: " items",
    xmasSpinsUsed: " spins", xmasTicketsOnHand: " tickets"
  };
  Object.entries(units).forEach(([k, u]) => {
    const src = getSliderTarget(k);
    const span = document.getElementById(`val_${k}`);
    const num = document.getElementById(`num_${k}`);
    const rng = document.getElementById(`rng_${k}`);
    if (span) span.textContent = Number(src[k]).toLocaleString() + u;
    if (num && document.activeElement !== num) num.value = src[k];
    if (rng) rng.value = Math.min(Number(rng.max), src[k]);
  });

  /* --- step-up cards --- */
  STEP_PACKS.forEach((p) => {
    const st = b[p.id];
    const card = document.getElementById(`btn_${p.id}`);
    if (card) {
      card.classList.toggle("is-plan", st === "plan");
      card.classList.toggle("is-bought", st === "bought");
    }
    document.querySelectorAll(`[data-step="${p.id}"]`).forEach((btn) => {
      const val = btn.dataset.val;
      const on = val === st;
      btn.classList.toggle("is-done", on && val === "bought");
      btn.classList.toggle("is-active", on && val === "plan");
      btn.classList.toggle("is-selected", on && val === "none");
    });
  });

  /* --- event to-dos --- */
  ALL_FREE_TODOS.forEach((item) => {
    const row = document.getElementById(`todo_${item.id}`);
    if (!row) return;
    const st = getTaskStatus(item.id);
    row.classList.toggle("is-plan", st === "plan");
    row.classList.toggle("is-done", st === "done");
    row.querySelectorAll(".task-mode-btn").forEach((btn) => {
      const val = btn.dataset.val;
      const on = val === st;
      btn.classList.toggle("is-done", on && val === "done");
      btn.classList.toggle("is-active", on && val === "plan");
      btn.classList.toggle("is-selected", on && val === "todo");
    });
  });

  state.goldenEggSets.forEach((on, i) => {
    const el = document.getElementById(`goldenEggSets_${i}`);
    if (el) el.className = on ? "week-toggle is-active" : "week-toggle";
  });
  (state.starlightShopItems || []).forEach((on, i) => {
    const el = document.getElementById(`starlightShopItems_${i}`);
    if (el) el.className = on ? "week-toggle is-active" : "week-toggle";
  });
  document.getElementById("chkEggIncludeToday").checked = !!state.goldenEggIncludeToday;
  document.querySelectorAll(".eggplay-btn").forEach((btn) => {
    btn.className = Number(btn.dataset.eggplay) === Number(state.goldenEggPlayTier)
      ? "eggplay-btn is-active"
      : "eggplay-btn";
  });
  const chkStar = document.getElementById("chkStarlightIncludeToday");
  if (chkStar) chkStar.checked = !!state.starlightIncludeToday;
  const chkReward2 = document.getElementById("chkNovReward2Claimed");
  if (chkReward2) chkReward2.checked = !!state.novReward2Claimed;
  document.querySelectorAll(".starplay-btn").forEach((btn) => {
    btn.className = Number(btn.dataset.starplay) === Number(state.starlightDailyTier)
      ? "starplay-btn is-active"
      : "starplay-btn";
  });

  document.getElementById("customGCoinDrawWrap").classList.toggle("hidden", b.gcoinDrawMode !== "custom");
  document.querySelectorAll(".gmode-btn").forEach((btn) => {
    btn.className = btn.dataset.gmode === b.gcoinDrawMode ? "gmode-btn is-active" : "gmode-btn";
  });
  ["passPgc", "passFestive", "passFestivePremium", "starterPack", "novIveCargoComp"].forEach((k) => {
    const st = state[k];
    document.querySelectorAll(`[data-opt="${k}"]`).forEach((btn) => {
      const val = btn.dataset.val;
      const on = val === st;
      btn.classList.toggle("is-done", on && val === "done");
      btn.classList.toggle("is-active", on && val === "plan");
      btn.classList.toggle("is-selected", on && val === "none");
    });
  });
  document.getElementById("inpExtraTickets").value = b.extraTickets;
  document.getElementById("inpExtraBp").value = b.extraBp;
  document.getElementById("inpExtraGCoin").value = b.extraGCoin;

  const keepTradeBtn = document.getElementById("tradeKeepBtn");
  if (keepTradeBtn) keepTradeBtn.textContent = isOrig ? "Keep 2,000 for Rei" : "Save 750 for emote";
  document.querySelectorAll(".trade-btn").forEach((btn) => {
    btn.className = btn.dataset.trade === b.tradeMode ? "trade-btn is-active" : "trade-btn";
  });

  /* --- calculations --- */
  const res = calculate();
  const resOrig = calculateBanner("orig");
  const resSquad = calculateBanner("squad");

  const origPoolEl = document.getElementById("origPoolBannerNote");
  if (origPoolEl) origPoolEl.classList.add("hidden");

  document.getElementById("lblGoldenEgg").textContent = `+${fmt(res.eggGCoin)} G-Coin • +${fmt(res.eggBp)} BP`;
  document.getElementById("lblEggBalanceSummary").textContent = `${fmt(res.projectedGoldenEggs)} projected Golden Eggs`;
  document.getElementById("lblEggDaysActive").textContent = `${res.activeEggDaysCount} active days`;
  GOLDEN_EGG_CALENDAR.forEach((d) => {
    const el = document.getElementById(`eggday_${d.date}`);
    if (!el) return;
    const past = d.date < res.activeMissionDate || (d.date === res.activeMissionDate && !state.goldenEggIncludeToday);
    const skipped = !!state.goldenEggSkipDays[d.date];
    if (past) el.className = "egg-day is-past";
    else el.className = skipped ? "egg-day is-skipped" : "egg-day is-active";
  });

  const surplusLine = res.goldenEggSurplus >= 0
    ? `<strong class="text-ok">+${fmt(res.goldenEggSurplus)} Golden Eggs extra</strong> (enough for ${Math.floor(res.goldenEggSurplus / 300)} Lucky Draw entries at 300 Golden Eggs each, or extra Exchange Shop items)`
    : `<strong class="text-err">Short by ${fmt(Math.abs(res.goldenEggSurplus))} Golden Eggs</strong> for your selected rewards (play more Erangel matches or uncheck optional rewards)`;
  document.getElementById("eggTrackerStatus").innerHTML = `
    <div><strong>Projected Golden Eggs until December 30:</strong> <span class="mono">${fmt(res.projectedGoldenEggs)}</span> (${fmt(state.goldenEggBalance)} owned + ${fmt(res.remainingCheckinEggs)} check-in + ${fmt(res.remainingPlayEggs)} Erangel play)</div>
    <div><strong>Selected rewards cost:</strong> <span class="mono">${fmt(res.plannedGoldenEggCost)}</span> (${res.eggCount * 500} for ${res.eggCount} checked weeks of 400 G-Coin + 5,000 BP + ${res.plannedGoldenEggCost - (res.eggCount * 500)} optional extras)</div>
    <div><strong>Remaining after redemptions:</strong> ${surplusLine}</div>
  `;

  document.getElementById("lblRenegade").textContent = `+${res.renegadeTickets} tickets`;
  document.getElementById("lblCheckins").textContent = `+${res.checkinTickets} tickets • +${fmt(res.checkinBp)} BP`;
  document.getElementById("lblSupply").textContent = `+${fmt(res.supplyBp)} BP`;
  document.getElementById("lblStarlight").textContent = res.starlightLuckyGCoin > 0
    ? `${fmt(res.starlightLuckyGCoin)} counted (not guaranteed)`
    : "Lucky boxes not counted";
  const stStats = res.starlightStats;
  const starSumEl = document.getElementById("lblStarlightSummary");
  if (starSumEl && stStats) {
    starSumEl.textContent = `${fmt(stStats.projectedTotal)} Practice (${stStats.debutsProjected}/6 Debuts) • ${fmt(stStats.projectedPoints)} Points`;
  }
  const starBoxEl = document.getElementById("starlightTrackerStatus");
  if (starBoxEl && stStats) {
    const debutRows = stStats.thresholds.map((t) => {
      const when = stStats.milestoneDates[t.debut];
      const status = when
        ? (when === "Reached" ? `<span class="text-ok">Reached</span>` : `<span class="text-prim">Projected ${when}</span>`)
        : `<span class="muted">Not reached</span>`;
      return `<div><strong>Debut ${t.debut} (${fmt(t.req)} Practice):</strong> ${t.reward} &mdash; ${status}</div>`;
    }).join("");
    const shortToDebut6 = Math.max(0, 30000 - stStats.projectedTotal);
    const debut6Note = shortToDebut6 > 0
      ? `Debut 6's fixed 500 G-Coin (7-day) needs 30,000 Practice; your projection is ${fmt(shortToDebut6)} short before January 5, so it is not counted.`
      : `Debut 6's fixed 500 G-Coin (7-day) is projected to be reached, but it is not auto-counted — add it as extra G-Coin once claimed.`;
    const pointSurplusText = stStats.pointSurplus >= 0
      ? `<strong class="text-ok">+${fmt(stStats.pointSurplus)} Points left</strong> (enough for ${Math.floor(stStats.pointSurplus / 50)} Special Crates at 50 Points each)`
      : `<strong class="text-err">Short by ${fmt(Math.abs(stStats.pointSurplus))} Points</strong> for your Point Shop plan`;
    starBoxEl.innerHTML = `
      <div><strong>Projected Practice by January 5 (10:00 AM):</strong> <span class="mono">${fmt(stStats.projectedTotal)}</span> (${fmt(stStats.startTotal)} now + ${stStats.activeDays} cycles &times; ${fmt(stStats.dailyPace)}/day) &rarr; <strong class="${stStats.debutsProjected >= 4 ? "text-ok" : "text-warn"}">${stStats.debutsProjected} / 6 Debuts</strong></div>
      ${debutRows}
      <div><strong>Lucky G-Coin Boxes are random 7-day rewards, not guaranteed income:</strong> ${res.starlightLuckyGCoin > 0 ? `counted in your plan: ${fmt(res.starlightLuckyGCoin)} G-Coin (adjustable above; enter only actual rolls from boxes you have opened).` : "none are counted in your plan."} Enter the actual rolls when claimed — any amount shrinks the Step 4 gap. ${debut6Note}</div>
      <div><strong>Point Shop (/03) by January 5 (10:00 AM):</strong> <span class="mono">${fmt(stStats.projectedPoints)} Points</span> (${fmt(stStats.pointsOwned)} now + ${stStats.activeDays} cycles &times; ${fmt(stStats.dailyPointsPace)}/day) &minus; <span class="mono">${fmt(stStats.plannedPointsCost)}</span> planned = ${pointSurplusText}</div>
    `;
  }
  document.getElementById("lblTokenTrades").textContent = `+${res.tokenTrades} pulls`;
  document.getElementById("lblGCoinDraws").textContent = `+${res.directGCoinTickets} pulls (−${fmt(res.singleDrawCost)} G-Coin)`;
  document.getElementById("gcoinTrackerInfo").textContent =
    res.afterStepGCoin >= 0
      ? `After Step-Up packs: ${fmt(res.afterStepGCoin)} G-Coin left, enough for up to ${res.maxSingleDraws} single draws at 250 G-Coin each.`
      : `Short by ${fmt(Math.abs(res.afterStepGCoin))} G-Coin for the selected Step-Up packs.`;

  const xmasBoxEl = document.getElementById("xmasTrackerStatus");
  if (xmasBoxEl) {
    const xs = computeXmasStats();
    const xmasStatusLabel = (taskId) => {
      const st = getTaskStatus(taskId);
      if (st === "plan") return "Planned — counted as future income";
      if (st === "done") return "Done — already in wallet (not added again)";
      return "To Do — not counted yet";
    };
    const xmasMilestoneLine = (spins, gcoin, taskId) => {
      const st = getTaskStatus(taskId);
      const status = xmasStatusLabel(taskId);
      if (xs.used >= spins) {
        return `<div><strong>${spins}-spin milestone (+${fmt(gcoin)} G-Coin, 7-day):</strong> Reached with ${xs.used} total spins. Claim it in-game if not yet claimed. ${status}.</div>`;
      }
      const need = spins - xs.used;
      const spinWord = need === 1 ? "spin" : "spins";
      if (need <= xs.tickets) {
        const left = xs.tickets - need;
        const leftText = left === 0 ? "no tickets would remain" : `${left} ticket${left === 1 ? "" : "s"} would remain`;
        const warn = st === "done" ? " — warning: the tracker shows fewer spins used than this milestone needs, so remove it from Done or update spins used." : "";
        return `<div><strong>${spins}-spin milestone (+${fmt(gcoin)} G-Coin, 7-day):</strong> ${need} more ${spinWord} needed — reachable with tickets on hand (${leftText}). ${status}.${warn}</div>`;
      }
      const extra = need - xs.tickets;
      const warnPlan = st === "plan"
        ? ` <span class="text-err">Warning: tickets on hand do not reach this milestone yet — get ${extra} more spin ticket${extra === 1 ? "" : "s"} or this planned income may not be claimable.</span>`
        : (st === "done" ? " <span class=\"text-err\">Warning: the tracker shows fewer spins used than this milestone needs — update spins used or remove it from Done.</span>" : "");
      return `<div><strong>${spins}-spin milestone (+${fmt(gcoin)} G-Coin, 7-day):</strong> ${need} more ${spinWord} needed — ${xs.tickets} ticket${xs.tickets === 1 ? "" : "s"} on hand covers ${xs.tickets}, so ${extra} more spin ticket${extra === 1 ? "" : "s"} needed. ${status}.${warnPlan}</div>`;
    };
    xmasBoxEl.innerHTML = `
      <div><strong>Progress:</strong> <span class="mono">${xs.used}</span> spin${xs.used === 1 ? "" : "s"} used + <span class="mono">${xs.tickets}</span> ticket${xs.tickets === 1 ? "" : "s"} on hand = <span class="mono">${xs.reachableNow}</span> total spin${xs.reachableNow === 1 ? "" : "s"} reachable now.</div>
      ${xmasMilestoneLine(10, 200, "one_xmas_10")}
      ${xmasMilestoneLine(20, 300, "one_xmas_20")}
      <div><strong>Random wheel G-Coin drops are separate from these cumulative spin milestones.</strong> A random 300 G-Coin win does not fulfil the 20-spin milestone (and a milestone claim is not a random drop). Enter random wheel G-Coin you already hold as expiring G-Coin in Shared wallet; claim the 10-spin and 20-spin rewards in-game, then mark them Done.</div>
    `;
  }

  const expInp = document.getElementById("inpLimitedExpiry");
  if (expInp) expInp.value = state.limitedGCoinExpiry || "2026-12-18";

  /* --- BP guidance --- */
  const todoNoteHtml = (res.remFreeTickets > 0 || res.remFreeBp > 0 || res.remFreeGCoin > 0)
    ? `<div class="plan-note"><strong>Still on To Do (not counted above):</strong> +${fmt(res.remFreeTickets)} tickets &bull; +${fmt(res.remFreeBp)} BP &bull; +${fmt(res.remFreeGCoin)} G-Coin. Claim them, or switch them to Plan to count them.</div>`
    : "";
  const bpGapBadge = document.getElementById("lblBpGapSummary");
  const bpGuideEl = document.getElementById("bpGrindGuide");
  if (isOrig) {
    bpGapBadge.textContent = "Ended";
    bpGapBadge.className = "";
    const origRecord = res.guaranteeSecured
      ? `The 85-draw guarantee was reached with ${res.totalPulls} pulls opened.`
      : `${res.totalPulls} pulls were opened before the banner ended — the 85-draw guarantee was not reached.`;
    bpGuideEl.innerHTML = `<div><strong>Original IVE ended December 16, 2026 (8:00 AM Philippine Time) and is retired to read-only history.</strong> ${origRecord} It no longer reserves G-Coin or BP, and free December events apply only to THE SQUAD.</div>`;
  } else if (res.guaranteeSecured) {
    bpGapBadge.textContent = "Target met";
    bpGapBadge.className = "text-ok";
    bpGuideEl.innerHTML = `<div class="text-ok"><strong>You have enough funded BP and pulls (${res.totalPulls} / 85).</strong></div>${todoNoteHtml}`;
  } else if (res.totalPulls >= 85) {
    bpGapBadge.textContent = "G-Coin short";
    bpGapBadge.className = "text-err";
    bpGuideEl.innerHTML = `<div class="text-err"><strong>${res.totalPulls} / 85 pulls projected, but the plan is ${fmt(res.gCoinShortfall)} G-Coin short.</strong> The 85-draw guarantee is not counted until the planned Step-Up packs and G-Coin draws are funded — lower the direct draws, switch a Step-Up pack to Skip, or plan another G-Coin source.</div>${todoNoteHtml}`;
  } else if (res.bpGapFor85 === null) {
    bpGapBadge.textContent = "50 BP cap not enough";
    bpGapBadge.className = "text-warn";
    bpGuideEl.innerHTML = `<div class="text-warn">Even with all 50 Store BP tickets, you need more pulls from G-Coin, Step-Up Packs, Passes, or extra tickets.</div>${res.planAffordable ? "" : `<div class="text-err"><strong>Also ${fmt(res.gCoinShortfall)} G-Coin short:</strong> the planned packs or draws are not funded yet.</div>`}${todoNoteHtml}`;
  } else {
    bpGapBadge.textContent = `${fmt(res.bpGapFor85)} more BP needed${res.remFreeBp > 0 ? " (before To Do)" : ""}`;
    bpGapBadge.className = "text-warn";
    const afterVault = Math.max(0, res.bpGapFor85 - (getTaskStatus("one_vault") === "todo" ? 30000 : 0));
    bpGuideEl.innerHTML = `
      ${res.planAffordable ? "" : `<div class="text-err"><strong>Also ${fmt(res.gCoinShortfall)} G-Coin short:</strong> the planned packs or draws are not funded yet, so this BP gap assumes that plan is paid for.</div>`}
      <div><strong>Remaining BP needed for 85 pulls:</strong> <span class="mono">${fmt(res.bpGapFor85)} BP</span> more (reach <span class="mono">${res.neededBpTicketsFor85 + b.bpBought}</span> of 50 Store BP tickets).</div>
      <div><strong>Weapon Vault (+30,000 BP):</strong> ${isPlanTask("one_vault") ? "Planned in Free events." : (isDone("one_vault") ? "Marked done (already in inventory)." : `Open Free events and set it to Plan to drop the gap to ${fmt(afterVault)} BP.`)}</div>
      <div><strong>Daily Casual Mode (1-man squad vs bots):</strong> play all 3 daily Casual matches on Erangel for placement and bot kills (~2,500 to 3,500+ BP per day).</div>
      <div><strong>Optional passes &amp; packs:</strong> Event Pass PGC 2026 (+78,500 BP + 400 G-Coin), Survivor Pass Festive Fiasco free track (+14,000 BP + 100 G-Coin) plus premium track (+30,000 BP + 400 G-Coin), and Starter Pack (+10,000 BP + 500 G-Coin).</div>
      ${todoNoteHtml}
    `;
  }

  /* --- G-Coin narrative --- */
  if (isOrig) {
    document.getElementById("gcoinWindowNote").innerHTML =
      "Original IVE is retired — no G-Coin is reserved for it. The shared wallet and every planned source below count toward THE SQUAD only.";
  } else {
    document.getElementById("gcoinWindowNote").innerHTML =
      `Planned G-Coin: <span class="mono">${fmt(res.eggMidGCoin + res.addDropsGCoin + res.compReward1GCoin)}</span> mid-December • <span class="mono">${fmt(res.lateDecGCoin + res.compReward2GCoin)}</span> Dec 22 / late December${res.passGCoin + res.starterGCoin > 0 ? ` • <span class="mono">${fmt(res.passGCoin + res.starterGCoin)}</span> paid packs/pass` : ""}${res.remFreeGCoin > 0 ? ` • <span class="mono">+${fmt(res.remFreeGCoin)}</span> still on To Do` : ""}. ${res.starlightLuckyGCoin > 0 ? `Starlight Lucky boxes counted: <span class="mono">${fmt(res.starlightLuckyGCoin)}</span> G-Coin (random 7-day, not guaranteed).` : "Starlight Lucky G-Coin Boxes are random and not counted."}`;
  }

  const { midPoolTotal, origReserved, latePeakPool, lateSources, stage2Need } = computeGCoinOverlapSummary(res);
  const lateBreakdownText = lateSources.length ? lateSources.join(" + ") : "No late-December G-Coin sources selected yet";
  const step3Status = latePeakPool >= stage2Need
    ? `<strong class="text-ok">Ready for Step 3 (${fmt(latePeakPool)} out of ${fmt(stage2Need)} G-Coin needed).</strong>`
    : `<strong class="text-warn">${fmt(latePeakPool)} out of ${fmt(stage2Need)} G-Coin needed</strong> (need ${fmt(stage2Need - latePeakPool)} more by December 29 for Step 3 — Fantasy or Roulette bonus rolls, or extra G-Coin).`;

  const batchLines = (res.limitedBatchDetails || []).map((batch) => {
    const expDateLabel = formatFullDate(batch.exp);
    const label = batch.isPrimary ? "Main limited-time G-Coin" : "Extra limited-time batch";
    if (batch.bucket === "expired") {
      return `<div class="plan-note"><strong class="text-err">${label} expired:</strong> your ${fmt(batch.amount)} G-Coin expired on <strong>${expDateLabel}</strong> and is excluded. Set it to 0 or remove it.</div>`;
    }
    if (batch.bucket === "early") {
      return `<div class="plan-note"><strong class="text-err">${label} warning:</strong> your ${fmt(batch.amount)} G-Coin expires on <strong>${expDateLabel}</strong> (before December 10). Spend it before expiry.</div>`;
    }
    if (batch.bucket === "mid") {
      return `<div class="plan-note"><strong class="text-warn">${label} note:</strong> your ${fmt(batch.amount)} G-Coin expires on <strong>${expDateLabel}</strong>. It is consumed before permanent G-Coin for THE SQUAD Step-Up packs.</div>`;
    }
    return `<div class="plan-note"><strong class="text-ok">${label} note:</strong> your ${fmt(batch.amount)} G-Coin expires on <strong>${expDateLabel}</strong>, so any remainder carries into late December and counts toward Step 3.</div>`;
  });
  const limitedWarningHtml = batchLines.join("");

  const compNoteHtml = res.compGCoin > 0
    ? `<div><strong class="text-ok">November collaboration compensation (${fmt(res.compGCoin)} 5-year Bonus G-Coin):</strong> Reward 1 (${fmt(res.compReward1GCoin)} Bonus G-Coin) rolls out starting <strong>December 9</strong>; Reward 2 (${fmt(res.compReward2GCoin)} Bonus G-Coin, snapshot December 21 at 8:00 AM) rolls out starting <strong>December 22</strong> — none of it expires in 7 days, so it carries cleanly into THE SQUAD Step 2 and Step 3.</div>`
    : "";

  document.getElementById("gcoinExpiryPlan").innerHTML = isOrig
    ? `
      <div class="plan-note"><strong>Original IVE is retired (ended December 16, 2026 at 8:00 AM Philippine Time).</strong> Its record is kept as read-only history: ${res.totalPulls} pulls opened, ${fmt(state.orig.ownedTokens)} tokens left (expired December 21, 2026 at 8:00 AM Philippine Time). It no longer reserves G-Coin or BP, and free December events apply only to THE SQUAD.</div>
    `
    : `
      ${limitedWarningHtml}
      ${compNoteHtml}
      <div><strong>Mid-December Step 2 target (December 10 to 16):</strong> <span class="mono">${fmt(midPoolTotal)} G-Coin</span> earned in this window. Claim <strong>Additional Drops (500 G-Coin, 7-day expiry)</strong> and <strong>Golden Egg Week 1 (400 G-Coin)</strong> for Step 2, and wait until <strong>December 15 or 16</strong> to claim <strong>Golden Egg Week 2 (400 G-Coin, 15-day expiry)</strong> so it rolls forward to Step 3. Starlight Lucky boxes are handled separately below.</div>
      <div><strong>Late-December Step 3 overlap (December 25 to 31):</strong> combine November Reward 1 &amp; Reward 2 Bonus G-Coin + rolled-forward Golden Egg Week 2 + Weeks 3–4 + Christmas Dinner! milestones (+200 at 10 total spins, +300 more at 20 total spins) + Weekend Heatwave + Festive Fiasco Pass + Starter Pack for <strong>Step-Up Pack Step 3 (1,875 G-Coin for 15 tickets and 60 tokens)</strong>. ${step3Status}</div>
      <div class="plan-note"><strong>Starlight Lucky G-Coin Boxes (Debuts 1, 3, and 4) are random 7-day rewards, not guaranteed income.</strong> ${res.starlightLuckyGCoin > 0 ? `Your plan counts <span class="mono">${fmt(res.starlightLuckyGCoin)}</span> G-Coin from them (adjustable in the Starlight tracker; enter only actual rolls from opened boxes).` : "None are currently counted."} Enter the actual rolls when claimed — Debut 3’s 200 is already inside the wallet batch, so do not enter it again. Debut 6’s 500 G-Coin needs 30,000 Practice and is not counted.</div>
      <div class="plan-note"><strong>What combines in your Step 3 pool:</strong> ${lateBreakdownText}.</div>
      <div>• <strong>Golden Egg Week 2 (400 G-Coin, 15-day expiry):</strong> claim on <strong>December 15 or 16</strong> (before December 17 at 9:59 AM) so it lasts through December 30 or 31.</div>
      <div>• <strong>Golden Egg Week 3 (400 G-Coin, 15-day expiry) &amp; Reward 2 (December 22):</strong> Reward 2 distributes from December 22 (5-year Bonus G-Coin); claim Golden Egg Week 3 on <strong>December 22 or 23</strong> (before December 24 at 9:59 AM) so it remains active through January 6, 2027.</div>
      <div>• <strong>Golden Egg Week 4, Christmas Dinner! milestones and Weekend Heatwave:</strong> claim and earn these on <strong>December 25 or 26</strong> so every 7-day and 15-day timer overlaps through January 1, 2027.</div>
      ${todoNoteHtml}
    `;

  /* --- headline metrics --- */
  document.getElementById("sumPulls").textContent = res.totalPulls;
  document.getElementById("sumMilestones").textContent = isOrig
    ? `${res.totalPulls} opened • final record`
    : `${b.openedPulls} opened • +${res.ticketsToOpen} planned`;
  document.getElementById("sumTickets").textContent = res.ticketsToOpen;
  document.getElementById("sumBpTickets").textContent = isOrig
    ? "Banner ended • 0/50 Store BP"
    : `${res.totalBpUsedCap}/50 Store BP • +${res.bpTickets} new`;
  document.getElementById("sumTokens").textContent = fmt(res.totalTokensAfterTrade);
  document.getElementById("sumOpened").textContent = b.openedPulls;
  document.getElementById("sumOpenedSub").textContent = isOrig
    ? "Final record"
    : `+${res.milestoneBonus} milestone • ${res.tokenTrades} trades`;

  const tokGoal = document.getElementById("sumTokenGoal");
  if (isOrig) {
    tokGoal.textContent = `${fmt(b.ownedTokens)} owned at end • expired December 21, 2026`;
    tokGoal.className = "stat-sub";
  } else {
    if (res.totalTokensAfterTrade >= 2000) {
      tokGoal.textContent = "Member Set ready"; tokGoal.className = "stat-sub text-ok";
    } else if (res.totalTokensAfterTrade >= 750) {
      tokGoal.textContent = "Emote Set ready"; tokGoal.className = "stat-sub text-ok";
    } else if (res.totalTokensAfterTrade >= 500) {
      tokGoal.textContent = "Gear / ACE32 ready"; tokGoal.className = "stat-sub text-prim";
    } else {
      tokGoal.textContent = `${Math.max(0, 750 - res.totalTokensAfterTrade)} to Emote`; tokGoal.className = "stat-sub";
    }
    tokGoal.textContent = `${fmt(b.ownedTokens)} owned now • ${tokGoal.textContent}`;
  }

  const gStatus = document.getElementById("sumGCoinStatus");
  if (isOrig) {
    document.getElementById("sumGCoin").textContent = "0";
    gStatus.textContent = "Retired — reserves no G-Coin";
    gStatus.className = "stat-sub";
  } else {
    document.getElementById("sumGCoin").textContent = fmt(res.gCoinRemaining);
    if (res.gCoinDiff < 0) {
      gStatus.textContent = `Need ${fmt(Math.abs(res.gCoinDiff))} more${res.totalPulls >= 85 ? " — guarantee not secured" : ""}${res.remFreeGCoin > 0 ? ` • +${fmt(res.remFreeGCoin)} on To Do` : ""}`;
      gStatus.className = "stat-sub text-err";
    } else {
      gStatus.textContent = `${fmt(res.availableGCoin)} in − ${fmt(res.totalGCoinSpent)} out`;
      gStatus.className = "stat-sub text-ok";
    }
  }

  /* --- token deadlines & To Do potential --- */
  const tokenExpiryEl = document.getElementById("origTokenExpiryNote");
  if (tokenExpiryEl) {
    const origTokens = Number(state.orig.ownedTokens) || 0;
    const tokenMsLeft = new Date(ORIG_TOKEN_EXPIRY).getTime() - Date.now();
    const showTokenNote = origTokens > 0 && tokenMsLeft > 0;
    tokenExpiryEl.classList.toggle("hidden", !showTokenNote);
    if (showTokenNote) {
      const withGaeul = origTokens + 500;
      let body;
      if (origTokens >= 2000) {
        body = "Rei costs 2,000 and is already covered.";
      } else if (origTokens >= 1500) {
        body = `Rei costs 2,000 &mdash; disassemble Gaeul (+500) to reach ${fmt(withGaeul)}. Without disassembling, an IVE Gear or Weapon Set (1,000) plus an emote (500) uses 1,500.`;
      } else if (withGaeul >= 2000) {
        body = `Rei costs 2,000 &mdash; disassemble Gaeul (+500) to reach ${fmt(withGaeul)}.`;
      } else if (origTokens >= 1000) {
        body = "An IVE Gear or Weapon Set (1,000) is within reach.";
      } else if (origTokens >= 500) {
        body = "A 500-token emote is within reach.";
      } else if (origTokens >= 200) {
        body = "That is below the smallest craft (a 500-token emote); only the 200-token ticket trade is available.";
      } else {
        body = "That is below the 200-token ticket trade and the smallest craft (a 500-token emote), so they cannot buy anything.";
      }
      tokenExpiryEl.innerHTML = `<strong>${fmt(origTokens)} Original IVE ${origTokens === 1 ? "token expires" : "tokens expire"} December 21 at 8:00 AM Philippine Time.</strong> ${body} These tokens only buy Original IVE items and do not carry into THE SQUAD.`;
    }
  }

  const todoPotentialEl = document.getElementById("todoPotentialNote");
  if (todoPotentialEl) {
    const showTodoNote = !isOrig && (res.remFreeTickets > 0 || res.remFreeBp > 0 || res.remFreeGCoin > 0);
    todoPotentialEl.classList.toggle("hidden", !showTodoNote);
    if (showTodoNote) {
      const ticketWord = res.remFreeTickets === 1 ? "ticket" : "tickets";
      const bpPotential = state.currentBp + res.remFreeBp;
      const gcoinPotential = Math.max(0, res.availableGCoin - res.passGCoin - res.starterGCoin - res.starlightLuckyGCoin) + res.remFreeGCoin;
      todoPotentialEl.innerHTML = `<strong>Still on To Do &mdash; not counted in the projection:</strong> +${fmt(res.remFreeTickets)} ${ticketWord} &bull; +${fmt(res.remFreeBp)} BP &bull; +${fmt(res.remFreeGCoin)} G-Coin. Claiming them raises your pool to <strong>${fmt(bpPotential)} BP</strong> and <strong>${fmt(gcoinPotential)} G-Coin</strong>. Claim them, or switch them to <strong>Plan</strong> when you want the projection to include them.`;
    }
  }

  /* --- progress ring & rail --- */
  const pct = Math.min(100, Math.round((res.totalPulls / 85) * 100));
  const ringFill = document.getElementById("ringFill");
  if (ringFill) {
    ringFill.style.strokeDashoffset = String(100 - pct);
    ringFill.style.opacity = pct > 0 ? "1" : "0";
  }
  // Projected pulls only complete the hero/guarantee state when the planned
  // G-Coin spending is actually funded (guaranteeSecured), not merely >= 85.
  document.querySelector(".hero")?.classList.toggle("is-complete", res.guaranteeSecured);
  const mFill = document.getElementById("milestoneFill");
  mFill.style.width = `${pct}%`;
  if (mFill.parentElement) mFill.parentElement.setAttribute("aria-valuenow", String(Math.min(85, res.totalPulls)));
  document.getElementById("milestonePct").textContent = `${res.totalPulls} / 85`;
  [15, 30, 55].forEach((m) => {
    document.getElementById(`m${m}`).classList.toggle("is-hit", res.totalPulls >= m);
  });
  document.getElementById("m85").classList.toggle("is-hit", res.guaranteeSecured);

  const gapEl = document.getElementById("gap85Text");
  const targetName = isOrig ? "Original IVE guarantee" : "An Yujin guarantee";
  if (isOrig) {
    gapEl.textContent = `Original IVE ended — ${res.totalPulls} pulls opened${res.guaranteeSecured ? " • 85-draw guarantee reached" : ""}`;
    gapEl.className = res.guaranteeSecured ? "text-ok" : "";
  } else if (res.guaranteeSecured) {
    gapEl.textContent = `85-draw ${targetName} reached`;
    gapEl.className = "text-ok";
  } else if (res.totalPulls >= 85) {
    gapEl.textContent = `${res.totalPulls} projected — ${fmt(res.gCoinShortfall)} G-Coin short for the ${targetName}`;
    gapEl.className = "text-err";
  } else {
    gapEl.textContent = `Need ${85 - res.totalPulls} more projected pulls for the ${targetName}`;
    gapEl.className = "";
  }
  const bpHint = res.bpTickets >= res.remainingBpCap ? "50 of 50 BP Store limit reached" : `${fmt(res.bpToNextTicket)} BP to next ticket`;
  const gHint = `${fmt(res.gCoinToNextDraw)} G-Coin to a 250 G-Coin draw`;
  document.getElementById("nextBpText").textContent = isOrig ? "Original IVE ended December 16, 2026 • read-only history" : `${bpHint} • ${gHint}`;

  /* --- mini stats & sidebar wallet --- */
  document.getElementById("miniStats").textContent = isOrig
    ? `Original IVE (ended): ${res.totalPulls} / 85 pulls • ${fmt(b.ownedTokens)} tokens left • read-only history`
    : `THE SQUAD: ${res.totalPulls} / 85 pulls • ${fmt(b.ownedTokens)} \u2192 ${fmt(res.totalTokensAfterTrade)} tokens • ${fmt(res.gCoinRemaining)} G-Coin`;
  const sideBp = document.getElementById("sideBp");
  const sideGcoin = document.getElementById("sideGcoin");
  const sidePulls = document.getElementById("sidePulls");
  if (sideBp) sideBp.textContent = fmt(state.currentBp);
  if (sideGcoin) sideGcoin.textContent = fmt(state.currentGCoin + resSquad.limitedGCoinUsable);
  if (sidePulls) sidePulls.innerHTML = `${res.totalPulls}<span class="muted"> / 85</span>`;

  /* --- pull source breakdown --- */
  const bk = document.getElementById("breakdownGrid");
  const breakdownRows = isOrig
    ? [
        ["Pulls opened (final record)", "Original IVE ended December 16, 2026", `${b.openedPulls}`],
        ["Tickets left in inventory", "Banner ended — leftover tickets expired", `${b.invTickets}`],
        ["Tokens left", "Expired December 21, 2026 at 8:00 AM Philippine Time", `${fmt(b.ownedTokens)}`],
        ["Store BP tickets bought", "Historical record only", `${b.bpBought}`]
      ]
    : [
        ["Inventory + opened already", "Tickets owned plus draws already used", `${b.invTickets + b.openedPulls}`],
        ["BP Store (planned / eligible)", `${fmt(res.totalBp)} BP projected`, `+${res.bpTickets}`],
        ["Events (RENEGADE / check-in / Born / rewards)", "Planned free rewards", `+${res.eventTickets}`],
        ["Step-Up packs + direct G-Coin", "Packs planned plus single draws", `+${res.stepTickets + res.directGCoinTickets}`],
        ["Supply Bay milestones (15 / 55)", "Automatic bonus tickets", `+${res.milestoneBonus}`],
        ["Token trades (200 tokens per ticket)", `${res.tokenTrades} trades simulated`, `+${res.tokenTrades}`],
        ["Custom / extra tickets", "Manual adjustments", `+${res.customTickets}`]
      ];
  bk.innerHTML = breakdownRows.map(([l, s, v]) => `<div class="break-row"><div class="break-label">${l}<small>${s}</small></div><div class="break-value">${v}</div></div>`).join("");

  /* --- banner comparison --- */
  const doneCount = ALL_FREE_TODOS.filter((x) => isDone(x.id)).length;
  const planCount = ALL_FREE_TODOS.filter((x) => isPlanTask(x.id)).length;
  const todoCount = ALL_FREE_TODOS.length - doneCount - planCount;
  document.getElementById("lblDualTicketsBadge").textContent = `${doneCount} done • ${planCount} planned`;
  const dualBox = document.getElementById("dualTicketSummary");
  if (dualBox) {
    const origPct = Math.min(100, Math.round((resOrig.totalPulls / 85) * 100));
    const squadPct = Math.min(100, Math.round((resSquad.totalPulls / 85) * 100));
    const squadGcoinMeta = resSquad.gCoinRemaining < 0
      ? `<span class="text-err">${fmt(Math.abs(resSquad.gCoinRemaining))} G-Coin short</span> &mdash; guarantee not secured`
      : `${fmt(resSquad.gCoinRemaining)} G-Coin left`;
    dualBox.innerHTML = `
      <div class="compare-item">
        <div class="compare-top">
          <span class="compare-name"><span class="banner-dot dot-orig"></span>Original IVE <span class="muted">(retired)</span></span>
          <span class="compare-score ${resOrig.guaranteeSecured ? "text-ok" : ""}">${resOrig.totalPulls} / 85</span>
        </div>
        <div class="compare-bar"><div class="compare-fill is-alt" style="width:${origPct}%"></div></div>
        <div class="compare-meta">Ended December 16 &bull; read-only history &bull; ${state.orig.openedPulls} pulls opened &bull; ${fmt(state.orig.ownedTokens)} tokens left (expired Dec 21)</div>
      </div>
      <div class="compare-item">
        <div class="compare-top">
          <span class="compare-name"><span class="banner-dot dot-squad"></span>THE SQUAD (IVE)</span>
          <span class="compare-score ${resSquad.guaranteeSecured ? "text-ok" : "text-prim"}">${resSquad.totalPulls} / 85</span>
        </div>
        <div class="compare-bar"><div class="compare-fill" style="width:${squadPct}%"></div></div>
        <div class="compare-meta">${state.squad.openedPulls} opened + ${resSquad.ticketsToOpen} projected &bull; ${resSquad.totalBpUsedCap}/50 Store BP &bull; ${squadGcoinMeta}</div>
      </div>
      <div class="compare-foot"><strong>Events left to do (${todoCount}):</strong> <span class="mono">+${resSquad.remFreeTickets}</span> tickets &bull; <span class="mono">+${fmt(resSquad.remFreeBp)}</span> BP &bull; <span class="mono">+${fmt(resSquad.remFreeGCoin)}</span> G-Coin</div>
    `;
  }

  /* --- event group meters --- */
  [
    ["goldenEggGrid", TODO_FREE.egg],
    ["renegadeGrid", TODO_FREE.renegade],
    ["checkinGrid", TODO_FREE.checkin],
    ["supplyGrid", TODO_FREE.supply],
    ["oneTimeGrid", TODO_FREE.onetime],
    ["starlightGrid", TODO_FREE.starlight]
  ].forEach(([id, items]) => {
    const meter = document.getElementById(`meter_${id}`);
    if (!meter) return;
    const done = items.filter((x) => isDone(x.id)).length;
    const planned = items.filter((x) => isPlanTask(x.id)).length;
    const handledPct = items.length ? Math.round(((done + planned) / items.length) * 100) : 0;
    meter.querySelector(".group-meter-fill").style.width = `${handledPct}%`;
    meter.querySelector(".group-meter-text").textContent = `${done + planned}/${items.length} handled • ${planned} planned`;
  });

  renderNextActions(res);
  renderCustomChips();
}

/* ------------------------------------------------------------
   Dashboard helpers
   ------------------------------------------------------------ */

const DEADLINES = {
  orig: "2026-12-16T08:00:00+08:00",
  squad: "2027-01-06T08:00:00+08:00"
};

const ORIG_TOKEN_EXPIRY = "2026-12-21T08:00:00+08:00";

function updateHeroCountdown() {
  const el = document.getElementById("heroCountdown");
  if (!el) return;
  const diff = new Date(DEADLINES[state.activeBanner] || DEADLINES.squad).getTime() - Date.now();
  if (diff <= 0) {
    el.textContent = state.activeBanner === "orig" ? "Ended" : "Closed";
    return;
  }
  const d = Math.floor(diff / 86400000);
  const h = Math.floor((diff % 86400000) / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  el.textContent = `${d}d ${h}h ${m}m`;
}

function updateCountdownCards() {
  document.querySelectorAll("[data-deadline]").forEach((card) => {
    const diff = new Date(card.dataset.deadline).getTime() - Date.now();
    const days = Math.max(0, Math.ceil(diff / 86400000));
    const span = card.querySelector(".js-days");
    if (span) span.textContent = days;
    card.classList.toggle("is-urgent", days > 0 && days <= 7);
  });
}

function renderNextActions(res) {
  const isOrig = state.activeBanner === "orig";
  const items = [];

  if (isOrig) {
    items.push({
      kind: "check",
      title: "Original IVE is retired — read-only history",
      sub: `Final record: ${res.totalPulls} pulls opened${res.guaranteeSecured ? ", 85-draw guarantee reached" : ""}, ${fmt(state.orig.ownedTokens)} tokens left (expired December 21). All planning now counts toward THE SQUAD.`
    });
  } else if (res.guaranteeSecured) {
    items.push({
      kind: "check",
      title: "An Yujin guarantee secured",
      sub: `You are projecting ${res.totalPulls} funded pulls. Keep any leftovers for tokens, crafting, or the next banner.`
    });
  } else if (res.totalPulls >= 85) {
    items.push({
      kind: "coin",
      title: `${res.totalPulls} projected — ${fmt(res.gCoinShortfall)} G-Coin short of the guarantee`,
      sub: "The 85-draw An Yujin guarantee is not secured until the planned packs and draws are funded. Lower direct draws, skip a pack step, or add G-Coin.",
      go: "stats",
      cta: "Adjust"
    });
    if (res.remFreeGCoin > 0) {
      items.push({
        kind: "coin",
        title: `+${fmt(res.remFreeGCoin)} G-Coin still on To Do`,
        sub: "Claim reachable free G-Coin, or switch it to Plan to count it toward the shortfall.",
        go: "events",
        cta: "Events"
      });
    }
  } else {
    const gap = 85 - res.totalPulls;
    items.push({
      kind: "ticket",
      title: `${gap} more pull${gap === 1 ? "" : "s"} to reach the guarantee`,
      sub: `You are projecting ${res.totalPulls} of 85. Add tickets, G-Coin draws, or pack steps below.${res.planAffordable ? "" : ` The current plan is also ${fmt(res.gCoinShortfall)} G-Coin short.`}`
    });

    if (res.remFreeTickets > 0) {
      items.push({
        kind: "check",
        title: `${res.remFreeTickets} free ticket${res.remFreeTickets === 1 ? "" : "s"} still unplanned`,
        sub: "Open Free events and set remaining RENEGADE, check-in, and Born to SurvIVE rewards to Plan.",
        go: "events",
        cta: "Events"
      });
    }

    if (res.bpTickets < res.remainingBpCap) {
      items.push({
        kind: "bolt",
        title: `${fmt(res.bpToNextTicket)} BP to your next Store ticket`,
        sub: `${fmt(res.totalBp)} BP projected and ${res.bpTickets}/${res.remainingBpCap} Store tickets claimed so far.`,
        go: "stats",
        cta: "Wallet"
      });
    }

    if (res.stepCost === 0 && res.availableGCoin >= 200) {
      items.push({
        kind: "coin",
        title: "Convert spare G-Coin into pulls",
        sub: `${fmt(res.availableGCoin)} G-Coin available. Step 1 costs 200 and gives 4 tickets; Step 2 costs 800 for 8.`,
        go: "stats",
        cta: "Packs"
      });
    }

    if (res.gCoinDiff < 0) {
      items.push({
        kind: "coin",
        title: `Short ${fmt(Math.abs(res.gCoinDiff))} G-Coin for the current plan`,
        sub: "Lower the direct draws, switch a Step-Up pack to Skip, or plan another G-Coin source.",
        go: "stats",
        cta: "Adjust"
      });
    }
  }

  const nextEvent = TIMELINE_EVENTS
    .filter((e) => new Date(e.end).getTime() > Date.now())
    .sort((a, b) => new Date(a.end) - new Date(b.end))[0];
  if (nextEvent) {
    const nowMs = Date.now();
    const startMs = new Date(nextEvent.start).getTime();
    const endMs = new Date(nextEvent.end).getTime();
    const upcoming = nowMs < startMs;
    const days = Math.max(0, Math.ceil(((upcoming ? startMs : endMs) - nowMs) / 86400000));
    const when = days === 0
      ? (upcoming ? "starts today" : "ends today")
      : `${upcoming ? "starts" : "ends"} in ${days} day${days === 1 ? "" : "s"}`;
    items.push({
      kind: "calendar",
      title: `${nextEvent.title} ${when}`,
      sub: nextEvent.date,
      go: "events",
      cta: "Free events"
    });
  }

  const box = document.getElementById("nextActions");
  box.innerHTML = items.slice(0, 3).map((item) => {
    const inner = `
      ${actionIcon(item.kind)}
      <span class="action-copy">
        <span class="action-title">${item.title}</span>
        <span class="action-sub">${item.sub}</span>
      </span>
      ${item.go ? `<span class="action-go">${item.cta || "Open"} →</span>` : ""}
    `;
    return item.go
      ? `<button type="button" class="action-item" data-go="${item.go}">${inner}</button>`
      : `<div class="action-item">${inner}</div>`;
  }).join("");
}

function renderCustomChips() {
  const lbBox = document.getElementById("limitedBatchChips");
  if (lbBox) {
    lbBox.innerHTML = "";
    (state.limitedBatches || []).forEach((batch, idx) => {
      const chip = document.createElement("div");
      chip.className = "chip";
      const titleEl = document.createElement("strong");
      titleEl.textContent = `${fmt(batch.amount)} G-Coin`;
      const metaEl = document.createElement("span");
      metaEl.className = "mono muted";
      metaEl.textContent = `Expires ${formatFullDate(batch.exp)}`;
      const rmBtn = document.createElement("button");
      rmBtn.type = "button";
      rmBtn.className = "chip-x";
      rmBtn.textContent = "×";
      rmBtn.setAttribute("aria-label", `Remove ${batch.amount} G-Coin batch`);
      rmBtn.addEventListener("click", () => {
        state.limitedBatches.splice(idx, 1);
        updateAll();
      });
      chip.append(titleEl, metaEl, rmBtn);
      lbBox.appendChild(chip);
    });
  }

  const box = document.getElementById("customChips");
  box.innerHTML = "";
  active().customEvents.forEach((ev, idx) => {
    const chip = document.createElement("div");
    chip.className = "chip";
    const parts = [];
    if (ev.tickets) parts.push(`+${ev.tickets} tickets`);
    if (ev.bp) parts.push(`+${fmt(ev.bp)} BP`);
    if (ev.gcoin) parts.push(`+${fmt(ev.gcoin)} G-Coin`);

    const titleEl = document.createElement("strong");
    titleEl.textContent = ev.name;
    const metaEl = document.createElement("span");
    metaEl.className = "mono muted";
    metaEl.textContent = parts.join(" • ");
    const rmBtn = document.createElement("button");
    rmBtn.type = "button";
    rmBtn.className = "chip-x";
    rmBtn.textContent = "×";
    rmBtn.setAttribute("aria-label", `Remove ${ev.name}`);
    rmBtn.addEventListener("click", () => {
      active().customEvents.splice(idx, 1);
      updateAll();
    });
    chip.append(titleEl, metaEl, rmBtn);
    box.appendChild(chip);
  });
}

/* ------------------------------------------------------------
   Timeline & countdowns
   ------------------------------------------------------------ */

function renderTimeline() {
  const nowMs = Date.now();
  const targets = [
    { label: "Original IVE cutoff", date: "2026-12-16T08:00:00+08:00" },
    { label: "PGC Event Pass ends", date: "2026-12-16T08:00:00+08:00" },
    { label: "THE SQUAD ticket cutoff", date: "2027-01-06T08:00:00+08:00" },
    { label: "Token crafting expires", date: "2027-01-11T08:00:00+08:00" }
  ];
  const grid = document.getElementById("countdownGrid");
  if (!grid) return;
  grid.innerHTML = targets.map((t) => {
    const diffDays = Math.max(0, Math.ceil((new Date(t.date).getTime() - nowMs) / 86400000));
    return `
      <div class="countdown-card${diffDays <= 7 ? " is-urgent" : ""}" data-deadline="${t.date}">
        <div class="countdown-label">${t.label}</div>
        <div class="countdown-value"><span class="js-days">${diffDays}</span><small>days left</small></div>
      </div>
    `;
  }).join("");
}

/* ------------------------------------------------------------
   Copy summary
   ------------------------------------------------------------ */

function formatStepLabel(v) {
  return v === "plan" ? "Plan" : v === "bought" ? "Bought" : "Skip";
}

function formatOptLabel(v) {
  return v === "plan" ? "Plan" : v === "done" ? "Done" : "Skip";
}

function formatDrawMode(b, res) {
  if (b.gcoinDrawMode === "none") return "Save G-Coin (0 single draws)";
  if (b.gcoinDrawMode === "custom") return `Custom (${b.customGCoinDraws} planned, max ${res.maxSingleDraws} affordable)`;
  return `Use maximum (+${res.directGCoinTickets} single draws at 250 G-Coin each)`;
}

function formatTradeMode(mode, isOrig) {
  if (mode === "none") return "Keep tokens";
  if (mode === "keep750") return isOrig ? "Keep 2,000 for Rei" : "Save 750 for emote";
  return "Trade all (200 tokens per ticket)";
}

function formatBpGapLine(bannerState, res, isOrigBanner) {
  if (res.retired) {
    return `Banner ended — read-only history (${res.totalPulls} pulls opened, ${res.guaranteeSecured ? "85-draw guarantee reached" : "85-draw guarantee not reached"})`;
  }
  if (res.guaranteeSecured) return `Target met (${res.totalPulls} / 85 pulls, fully funded)`;
  if (res.totalPulls >= 85) return `${res.totalPulls} / 85 pulls projected, but ${fmt(res.gCoinShortfall)} G-Coin short of the plan — guarantee not secured yet`;
  if (res.bpGapFor85 === null) return "50 Store BP cap not enough on its own (need more G-Coin, passes, or extra tickets)";
  return `Need ${fmt(res.bpGapFor85)} more BP (reach ${res.neededBpTicketsFor85 + bannerState.bpBought}/50 Store BP tickets)`;
}

function formatCustomAdjustments(bannerState) {
  const parts = [];
  if (bannerState.extraTickets) parts.push(`+${fmt(bannerState.extraTickets)} extra tickets`);
  if (bannerState.extraBp) parts.push(`+${fmt(bannerState.extraBp)} extra BP`);
  if (bannerState.extraGCoin) parts.push(`+${fmt(bannerState.extraGCoin)} extra G-Coin`);
  bannerState.customEvents.forEach((ev) => {
    const sub = [];
    if (ev.tickets) sub.push(`+${fmt(ev.tickets)}t`);
    if (ev.bp) sub.push(`+${fmt(ev.bp)}BP`);
    if (ev.gcoin) sub.push(`+${fmt(ev.gcoin)}G`);
    parts.push(`${ev.name} (${sub.join(", ")})`);
  });
  return parts.length ? parts.join("; ") : "None";
}

function formatBannerReport(title, bannerState, res) {
  const isOrigBanner = res.bannerKey === "orig";
  if (res.retired) {
    return [
      `[${title}]`,
      `- Status: Ended December 16, 2026 (8:00 AM Philippine Time) — retired to read-only history; reserves no G-Coin or BP`,
      `- Pull Record: ${res.totalPulls} pulls opened (${res.guaranteeSecured ? "85-draw guarantee reached" : "85-draw guarantee not reached"})`,
      `- Final Inventory: ${bannerState.invTickets} tickets left in inventory | ${fmt(bannerState.ownedTokens)} tokens left (expired December 21, 2026 at 8:00 AM Philippine Time) | ${bannerState.bpBought} Store BP tickets bought`,
      `- Planning Status: Does not count toward or reserve THE SQUAD's BP, G-Coin, tokens, or free-event rewards`
    ];
  }
  const pullsGap = Math.max(0, 85 - res.totalPulls);
  const pullStatus = res.guaranteeSecured
    ? "85-draw guarantee reached and fully funded"
    : (res.totalPulls >= 85
      ? `${res.totalPulls} pulls projected, but ${fmt(res.gCoinShortfall)} G-Coin short of the plan — guarantee not secured yet`
      : `${pullsGap} more pulls needed`);
  const stepsText = STEP_PACKS.map((p) => `${p.label}: ${formatStepLabel(bannerState[p.id])}`).join(" | ");
  const storeBpText = `${bannerState.bpBought} bought + ${res.bpTickets} planned (${res.totalBpUsedCap}/50 limit)`;
  const gcoinLine = `${fmt(res.rawAvailableGCoin)} available | -${fmt(res.totalGCoinSpent)} planned = ${fmt(res.gCoinRemaining)} remaining${res.gCoinRemaining < 0 ? ` (short by ${fmt(res.gCoinShortfall)})` : ""}`;

  const lines = [
    `[${title}]`,
    `- Pull Progress: ${res.totalPulls} / 85 (${pullStatus})`,
    `- Current Inventory: ${bannerState.openedPulls} pulls opened already | ${bannerState.invTickets} tickets in inventory | ${fmt(bannerState.ownedTokens)} tokens owned`,
    `- Store BP (10,000 BP each): ${storeBpText} | BP Pool: ${fmt(res.totalBp)} BP (${fmt(res.bpToNextTicket)} BP to next ticket)`,
    `- Step-Up Packs: ${stepsText} (${fmt(res.stepCost)} G-Coin cost, +${res.stepTickets} tickets)`,
    `- Single Draws: ${formatDrawMode(bannerState, res)}`,
    `- Pull Breakdown: Inventory+Opened=${bannerState.invTickets + bannerState.openedPulls}, BP=+${res.bpTickets}, Events=+${res.eventTickets}, StepUps=+${res.stepTickets}, G-CoinDraws=+${res.directGCoinTickets}, Milestones(15/55)=+${res.milestoneBonus}, TokenTrades=+${res.tokenTrades}, Custom=+${res.customTickets}`,
    `- Tokens Left: ${fmt(res.totalTokensAfterTrade)} tokens (Trade mode: ${formatTradeMode(bannerState.tradeMode, isOrigBanner)})`,
    `- G-Coin: ${gcoinLine}`,
    `- BP Gap for 85: ${formatBpGapLine(bannerState, res, isOrigBanner)}`,
    `- Custom Adjustments: ${formatCustomAdjustments(bannerState)}`
  ];

  if (!isOrigBanner) {
    const overlap = computeGCoinOverlapSummary(res);
    const sourcesText = overlap.lateSources.length ? overlap.lateSources.join(" + ") : "None planned";
    lines.push(`- Mid-December Window (December 10 to 16): ${fmt(overlap.midPoolTotal)} G-Coin earned (Golden Egg Week 1 ${res.eggWeek1GCoin}, Week 2 ${res.eggWeek2GCoin}, Additional Drops ${res.addDropsGCoin}, November Reward 1 Bonus ${res.compReward1GCoin})`);
    lines.push(`- Late-December Step 3 Overlap (December 25 to 31 vs 1,875 G-Coin needed): ${fmt(overlap.latePeakPool)} / 1,875 G-Coin (${sourcesText})`);
  }
  return lines;
}

function buildProgressSummary() {
  const rOrig = calculateBanner("orig");
  const rSquad = calculateBanner("squad");
  const o = state.orig;
  const s = state.squad;

  const expLabel = formatFullDate(state.limitedGCoinExpiry);
  const primaryBatchBucket = (rSquad.limitedBatchDetails || []).find((x) => x.isPrimary)?.bucket || rSquad.limitedBucket;
  let limitedStatus = "None";
  if (state.limitedGCoin > 0) {
    if (primaryBatchBucket === "expired") limitedStatus = `EXPIRED on ${expLabel} (excluded from projections)`;
    else if (primaryBatchBucket === "early") limitedStatus = `Expires ${expLabel} (early — before December 10)`;
    else if (primaryBatchBucket === "mid") limitedStatus = `Expires ${expLabel} (mid-December window)`;
    else limitedStatus = `Expires ${expLabel} (late-December — counts toward Step 3)`;
  }

  const todoGroups = { done: [], plan: [], todo: [] };
  ALL_FREE_TODOS.forEach((item) => {
    todoGroups[getTaskStatus(item.id)].push(item.title);
  });

  const skippedEggDays = Object.keys(state.goldenEggSkipDays).filter((k) => state.goldenEggSkipDays[k]).sort();
  const checkedSets = GOLDEN_EGG_SETS.filter((_, i) => state.goldenEggSets[i]).map((x) => x.title);

  const capturedAt = new Date().toLocaleString("en-US", {
    timeZone: "Asia/Manila",
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit"
  });

  const extraBatchLine = (state.limitedBatches || []).length
    ? state.limitedBatches.map((b) => `- Extra Limited-Time Batch: ${fmt(b.amount)} G-Coin (Expires ${formatFullDate(b.exp)})`)
    : [];
  const checkedShopItems = STARLIGHT_SHOP_ITEMS.filter((_, i) => state.starlightShopItems?.[i]).map((x) => x.title);
  const stStats = rSquad.starlightStats;
  const xs = computeXmasStats();
  const xmasReportLine = (spins, gcoin, taskId) => {
    const st = getTaskStatus(taskId);
    const statusLabel = st === "plan" ? "Plan (counted as future income)" : st === "done" ? "Done (already in wallet — not added again)" : "To Do (not counted)";
    if (xs.used >= spins) {
      return `${spins}-Spin Milestone (+${fmt(gcoin)} G-Coin, 7-day): Reached (${xs.used} spins used) — ${statusLabel}`;
    }
    const need = spins - xs.used;
    const reachable = need <= xs.tickets;
    const reach = reachable
      ? `reachable with ${xs.tickets} ticket${xs.tickets === 1 ? "" : "s"} on hand (${xs.tickets - need} would remain)`
      : `${xs.tickets} ticket${xs.tickets === 1 ? "" : "s"} on hand covers ${xs.tickets} spin${xs.tickets === 1 ? "" : "s"}; ${need - xs.tickets} more spin ticket${need - xs.tickets === 1 ? "" : "s"} still needed`;
    const warn = st === "plan" && !reachable
      ? ` — WARNING: tickets on hand do not reach this milestone yet (${need - xs.tickets} more spin ticket${need - xs.tickets === 1 ? "" : "s"} needed)`
      : (st === "done" ? " — WARNING: tracker shows fewer spins used than this milestone needs" : "");
    return `${spins}-Spin Milestone (+${fmt(gcoin)} G-Coin, 7-day): ${need} more spin${need === 1 ? "" : "s"} needed — ${reach} — ${statusLabel}${warn}`;
  };

  return [
    "=== PUBG PC x IVE SUPPLY BAY — PROGRESS SNAPSHOT ===",
    `Captured: ${capturedAt} (Philippine Time) | Viewing Tab: ${state.activeBanner === "orig" ? "Original IVE (retired — read-only history)" : "THE SQUAD (IVE)"}`,
    "",
    "[SHARED ACCOUNT WALLET]",
    `- Account BP Owned Now: ${fmt(state.currentBp)} BP`,
    `- Account Permanent G-Coin: ${fmt(state.currentGCoin)} G-Coin`,
    `- Account Limited-Time G-Coin: ${fmt(state.limitedGCoin)} G-Coin (${limitedStatus})`,
    ...extraBatchLine,
    "",
    ...formatBannerReport("BANNER 1: ORIGINAL IVE (RETIRED — Ended December 16, 2026 8:00 AM Philippine Time)", o, rOrig),
    "",
    ...formatBannerReport("BANNER 2: THE SQUAD (IVE) (An Yujin Guarantee — Closes January 6, 2027 8:00 AM Philippine Time)", s, rSquad),
    "",
    "[PASSES & NOVEMBER IVE REWARDS (Shared)]",
    `- Event Pass: PGC 2026 ($3.99, +78,500 BP & +400 G-Coin): ${formatOptLabel(state.passPgc)}`,
    `- Survivor Pass: Festive Fiasco free track (100 G-Coin + 14,000 BP total): ${formatOptLabel(state.passFestive)}`,
    `- Festive Fiasco premium track (400 G-Coin + 30,000 BP total): ${formatOptLabel(state.passFestivePremium)}`,
    `- Starter Pack (₱127, +10,000 BP & +500 G-Coin): ${formatOptLabel(state.starterPack)}`,
    `- November IVE Pull Reward (+10 THE SQUAD tickets + 1,000 Bonus G-Coin, Dec 9): ${formatOptLabel(state.novIveCargoComp)}`,
    `- November IVE Unique Member Items Owned: ${state.novIveUniqueItems} (Reward 2 = ${fmt(state.novIveUniqueItems * 1000)} Bonus G-Coin ${state.novReward2Claimed ? "already claimed in wallet — not added again" : "counted as future income, starting Dec 22"})`,
    "",
    `[FREE EVENTS CHECKLIST (${ALL_FREE_TODOS.length} Total)]`,
    `- Planned (counted in THE SQUAD projections above — ${todoGroups.plan.length}): ${todoGroups.plan.length ? todoGroups.plan.join(", ") : "None"}`,
    `- Done (already in inventory — ${todoGroups.done.length}): ${todoGroups.done.length ? todoGroups.done.join(", ") : "None"}`,
    `- To Do (remaining unclaimed — ${todoGroups.todo.length}): ${todoGroups.todo.length ? todoGroups.todo.join(", ") : "None"}`,
    `- Unclaimed To-Do Potential Left: +${rSquad.remFreeTickets} tickets | +${fmt(rSquad.remFreeBp)} BP | +${fmt(rSquad.remFreeGCoin)} G-Coin`,
    "",
    "[CHRISTMAS DINNER! SPIN TRACKER]",
    `- Spins Used: ${xs.used} | Spin Tickets on Hand: ${xs.tickets} | Spins Reachable Now: ${xs.reachableNow}`,
    `- ${xmasReportLine(10, 200, "one_xmas_10")}`,
    `- ${xmasReportLine(20, 300, "one_xmas_20")}`,
    `- Random wheel G-Coin drops are separate from these cumulative spin milestones and are tracked as wallet G-Coin, not here.`,
    "",
    "[GOLDEN EGG WEB EVENT]",
    `- Balance Now: ${fmt(state.goldenEggBalance)} Golden Eggs | Include Today: ${state.goldenEggIncludeToday ? "Yes" : "No"} | Daily Erangel Mission: +${state.goldenEggPlayTier}/day`,
    `- Calendar Active Days Left: ${rSquad.activeEggDaysCount} | Skipped Dates: ${skippedEggDays.length ? skippedEggDays.join(", ") : "None"}`,
    `- Extra Redemptions: Hunter's Chests=${state.goldenEggChests}, Polymers=${state.goldenEggPolymers}, Cosmetic Sets=${checkedSets.length ? checkedSets.join(", ") : "None"}`,
    `- Projected Golden Eggs: ${fmt(rSquad.projectedGoldenEggs)} vs Planned Cost: ${fmt(rSquad.plannedGoldenEggCost)} (Net: ${rSquad.goldenEggSurplus >= 0 ? "+" : ""}${fmt(rSquad.goldenEggSurplus)})`,
    "",
    "[STARLIGHT TRAINEE WEB EVENT]",
    `- Invested=${fmt(state.starlightPractice)}, Unspent Bank=${fmt(state.starlightBanked)}, Daily Pace=+${fmt(state.starlightDailyTier)}/day, Include Today=${state.starlightIncludeToday ? "Yes" : "No"}`,
    `- Projected Practice by Jan 5: ${fmt(stStats.projectedTotal)} (${stStats.debutsProjected}/6 Debuts; Pre-Dec 16=${fmt(stStats.preDec16Total)})`,
    `- Cumulative Debut Rewards: ${STARLIGHT_DEBUTS.map((d) => `${d.debut} Debut${d.debut === 1 ? "" : "s"} (${fmt(d.req)} Practice) = ${d.reward}`).join(" | ")}`,
    `- G-Coin counted from Starlight: ${fmt(rSquad.starlightLuckyGCoin)} (Lucky G-Coin Boxes are random 7-day rewards and not guaranteed; enter only actual rolls from opened boxes — Debut 3's 200 is already in the wallet batch; Debut 6's 500 G-Coin needs 30,000 Practice and is not counted)`,
    `- Point Shop (/03): Points=${fmt(state.starlightPoints)} (+${fmt(stStats.dailyPointsPace)}/day) | Projected=${fmt(stStats.projectedPoints)} vs Planned Cost=${fmt(stStats.plannedPointsCost)} (Crates=${state.starlightSpecialCrates}, StatBoosts=${state.starlightStatBoosts}, Items=${checkedShopItems.length ? checkedShopItems.join(", ") : "None"}, Net=${stStats.pointSurplus >= 0 ? "+" : ""}${fmt(stStats.pointSurplus)})`
  ].join("\n");
}

function showToast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => t.classList.add("hidden"), 2200);
}

let lastModalTrigger = null;

async function copyProgress(triggerEl = null) {
  const text = buildProgressSummary();
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      showToast("Progress copied to clipboard!");
      return;
    } catch {}
  }
  lastModalTrigger = triggerEl || document.activeElement;
  const ta = document.getElementById("copyTextArea");
  ta.value = text;
  document.getElementById("copyModal").classList.remove("hidden");
  ta.focus();
  ta.select();
}

function closeCopyModal() {
  const modal = document.getElementById("copyModal");
  if (!modal || modal.classList.contains("hidden")) return;
  modal.classList.add("hidden");
  if (lastModalTrigger && typeof lastModalTrigger.focus === "function") lastModalTrigger.focus();
  lastModalTrigger = null;
}

function closeSyncModal() {
  const modal = document.getElementById("syncModal");
  if (!modal || modal.classList.contains("hidden")) return;
  modal.classList.add("hidden");
  if (lastModalTrigger && typeof lastModalTrigger.focus === "function") lastModalTrigger.focus();
  lastModalTrigger = null;
}

/* ------------------------------------------------------------
   Sync, theme, navigation & wiring
   ------------------------------------------------------------ */

function normStepMode(v) {
  if (v === "plan" || v === "bought" || v === "none") return v;
  return v === true ? "plan" : "none";
}

function normOptMode(v) {
  if (v === "plan" || v === "done" || v === "none") return v;
  return v === true ? "plan" : "none";
}

function normalizeBannerState(src, defaultDrawMode = "max") {
  const b = src && typeof src === "object" ? src : {};
  return {
    ...makeBannerDefaults(defaultDrawMode),
    ...b,
    step1: normStepMode(b.step1),
    step2: normStepMode(b.step2),
    step3: normStepMode(b.step3),
    step4: normStepMode(b.step4),
    gcoinDrawMode: b.gcoinDrawMode || defaultDrawMode,
    customEvents: Array.isArray(b.customEvents) ? b.customEvents : []
  };
}

function normalizeState(parsed) {
  const p = parsed && typeof parsed === "object" ? parsed : {};
  const squadSrc = p.squad && typeof p.squad === "object" ? p.squad : p;
  const doneRaw = p.doneTasks && typeof p.doneTasks === "object" ? p.doneTasks : {};
  const doneTasks = {};
  Object.entries(doneRaw).forEach(([k, v]) => {
    const status = (v === "plan" || v === "done" || v === "todo") ? v : (v === true ? "done" : "todo");
    if (k === "one_xmas") {
      // Legacy single Christmas Dinner! task: its 500 G-Coin was never actually
      // claimed (7 spins used, 6 tickets on hand), so a legacy "done" migrates to
      // To Do and only a legacy "plan" carries over to the reachable 10-spin reward.
      if (status === "plan") doneTasks.one_xmas_10 = doneTasks.one_xmas_10 || "plan";
      return;
    }
    doneTasks[k] = status;
  });
  return {
    ...structuredClone(DEFAULT_STATE),
    ...p,
    activeBanner: "squad",
    currentBp: Number(p.currentBp ?? squadSrc.currentBp) || 0,
    currentGCoin: Number(p.currentGCoin ?? squadSrc.currentGCoin) || 0,
    limitedGCoin: Number(p.limitedGCoin ?? squadSrc.limitedGCoin) || 0,
    limitedGCoinExpiry: p.limitedGCoinExpiry || squadSrc.limitedGCoinExpiry || "2026-12-18",
    limitedBatches: Array.isArray(p.limitedBatches)
      ? p.limitedBatches
        .map((b) => ({ amount: Math.max(0, Math.floor(Number(b && b.amount) || 0)), exp: (b && b.exp) || "2026-12-24" }))
        .filter((b) => b.amount > 0)
      : [],
    starlightPractice: Math.max(0, Math.floor(Number(p.starlightPractice) || 0)),
    starlightBanked: Math.max(0, Math.floor(Number(p.starlightBanked) || 0)),
    starlightLuckyGCoin: Math.max(0, Math.floor(Number(p.starlightLuckyGCoin ?? DEFAULT_STATE.starlightLuckyGCoin) || 0)),
    starlightIncludeToday: p.starlightIncludeToday !== undefined ? !!p.starlightIncludeToday : true,
    starlightDailyTier: Number(p.starlightDailyTier) || 1000,
    starlightPoints: Math.max(0, Math.floor(Number(p.starlightPoints) || 0)),
    starlightSpecialCrates: Math.max(0, Math.floor(Number(p.starlightSpecialCrates) || 0)),
    starlightStatBoosts: Math.max(0, Math.floor(Number(p.starlightStatBoosts) || 0)),
    starlightShopItems: [0, 1, 2].map((i) => !!(Array.isArray(p.starlightShopItems) && p.starlightShopItems[i])),
    xmasSpinsUsed: Math.max(0, Math.floor(Number(p.xmasSpinsUsed ?? DEFAULT_STATE.xmasSpinsUsed) || 0)),
    xmasTicketsOnHand: Math.max(0, Math.floor(Number(p.xmasTicketsOnHand ?? DEFAULT_STATE.xmasTicketsOnHand) || 0)),
    orig: normalizeBannerState(p.orig, "none"),
    squad: normalizeBannerState(squadSrc, "max"),
    passPgc: normOptMode(p.passPgc),
    passFestive: normOptMode(p.passFestive),
    passFestivePremium: normOptMode(p.passFestivePremium),
    starterPack: normOptMode(p.starterPack),
    novIveCargoComp: normOptMode(p.novIveCargoComp),
    novReward2Claimed: !!p.novReward2Claimed,
    goldenEggSets: Array.isArray(p.goldenEggSets) ? p.goldenEggSets : [...DEFAULT_STATE.goldenEggSets],
    goldenEggSkipDays: p.goldenEggSkipDays && typeof p.goldenEggSkipDays === "object" ? p.goldenEggSkipDays : {},
    doneTasks,
    doneTimeline: p.doneTimeline && typeof p.doneTimeline === "object" ? p.doneTimeline : {}
  };
}

function encodeSyncToken(obj) {
  const json = JSON.stringify(obj);
  const bytes = new TextEncoder().encode(json);
  let bin = "";
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeSyncToken(raw) {
  let token = String(raw || "").trim();
  const hashMatch = token.match(/#s=([A-Za-z0-9\-_]+)/);
  if (hashMatch) token = hashMatch[1];
  else if (token.startsWith("IVE1:")) token = token.slice(5);
  const pad = token.length % 4 ? "=".repeat(4 - (token.length % 4)) : "";
  const b64 = token.replace(/-/g, "+").replace(/_/g, "/") + pad;
  const bin = atob(b64);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  const parsed = JSON.parse(new TextDecoder().decode(bytes));
  if (!parsed || typeof parsed !== "object") throw new Error("Invalid sync data");
  return normalizeState(parsed);
}

function getSyncUrl() {
  return `${location.origin}${location.pathname}#s=${encodeSyncToken(state)}`;
}

function getSyncCode() {
  return `IVE1:${encodeSyncToken(state)}`;
}

/* --- Private GitHub Gist auto-sync --- */
let gistCfg = loadGistCfg();
let syncPushTimer = null;
let isSyncing = false;

function loadGistCfg() {
  try {
    const raw = localStorage.getItem(GIST_CFG_KEY);
    if (!raw) return { token: "", gistId: "" };
    const p = JSON.parse(raw);
    return { token: String(p.token || ""), gistId: String(p.gistId || "") };
  } catch {
    return { token: "", gistId: "" };
  }
}

function saveGistCfg() {
  try { localStorage.setItem(GIST_CFG_KEY, JSON.stringify(gistCfg)); } catch {}
}

function setSyncUi(statusLabel, badgeClass = "badge") {
  const badge = document.getElementById("gistStatusBadge");
  const btn = document.getElementById("btnSync");
  if (badge) {
    badge.textContent = statusLabel;
    badge.className = badgeClass;
  }
  if (btn) {
    const busy = /Saving|Checking|Syncing/i.test(statusLabel);
    btn.classList.toggle("is-busy", busy);
    btn.setAttribute("aria-label", `Sync: ${statusLabel}`);
    btn.title = statusLabel;
  }
  const idRow = document.getElementById("gistIdRow");
  const discBtn = document.getElementById("btnGistDisconnect");
  if (idRow) {
    if (gistCfg.gistId) {
      idRow.textContent = `Private Gist: ${gistCfg.gistId}`;
      idRow.classList.remove("hidden");
    } else {
      idRow.classList.add("hidden");
    }
  }
  if (discBtn) discBtn.classList.toggle("hidden", !gistCfg.token);
}

function gistHeaders(token) {
  return {
    "Accept": "application/vnd.github+json",
    "Authorization": `Bearer ${token}`,
    "Content-Type": "application/json"
  };
}

async function findOrCreateGist() {
  const listRes = await fetch("https://api.github.com/gists?per_page=100", {
    headers: gistHeaders(gistCfg.token),
    cache: "no-store"
  });
  if (!listRes.ok) throw new Error(`GitHub ${listRes.status}`);
  const gists = await listRes.json();
  const existing = gists.find((g) => g.files && g.files[GIST_FILENAME]);
  if (existing) {
    gistCfg.gistId = existing.id;
    saveGistCfg();
    return existing.id;
  }
  const createRes = await fetch("https://api.github.com/gists", {
    method: "POST",
    headers: gistHeaders(gistCfg.token),
    body: JSON.stringify({
      description: "PUBG THE SQUAD (IVE) Calculator State",
      public: false,
      files: { [GIST_FILENAME]: { content: JSON.stringify(state, null, 2) } }
    })
  });
  if (!createRes.ok) throw new Error(`Create Gist ${createRes.status}`);
  const created = await createRes.json();
  gistCfg.gistId = created.id;
  saveGistCfg();
  return created.id;
}

async function pushToGist(quiet = true) {
  if (!gistCfg.token || !navigator.onLine) {
    if (gistCfg.token && !navigator.onLine) setSyncUi("Offline (saved locally)", "badge badge-warn");
    return;
  }
  if (isSyncing) return;
  isSyncing = true;
  setSyncUi("Saving...", "badge");
  try {
    if (!gistCfg.gistId) await findOrCreateGist();
    const res = await fetch(`https://api.github.com/gists/${gistCfg.gistId}`, {
      method: "PATCH",
      headers: gistHeaders(gistCfg.token),
      body: JSON.stringify({
        files: { [GIST_FILENAME]: { content: JSON.stringify(state, null, 2) } }
      })
    });
    if (!res.ok) throw new Error(`Save ${res.status}`);
    const t = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    setSyncUi(`Synced at ${t}`, "badge badge-ok");
    if (!quiet) showToast("Synced to private GitHub Gist!");
  } catch (err) {
    setSyncUi(`Error (${err.message})`, "badge badge-warn");
    if (!quiet) showToast(`Sync failed: ${err.message}`);
  } finally {
    isSyncing = false;
  }
}

async function pullFromGist(quiet = true) {
  if (!gistCfg.token) {
    setSyncUi("Not connected", "badge");
    return;
  }
  if (!navigator.onLine) {
    setSyncUi("Offline (saved locally)", "badge badge-warn");
    return;
  }
  if (isSyncing) return;
  isSyncing = true;
  setSyncUi("Checking GitHub...", "badge");
  try {
    if (!gistCfg.gistId) await findOrCreateGist();
    const res = await fetch(`https://api.github.com/gists/${gistCfg.gistId}`, {
      headers: gistHeaders(gistCfg.token),
      cache: "no-store"
    });
    if (res.status === 404) {
      gistCfg.gistId = "";
      saveGistCfg();
      await findOrCreateGist();
      isSyncing = false;
      return pushToGist(quiet);
    }
    if (!res.ok) throw new Error(`GitHub ${res.status}`);
    const data = await res.json();
    const file = data.files && data.files[GIST_FILENAME];
    let remote = null;
    if (file) {
      const text = file.truncated && file.raw_url
        ? await (await fetch(file.raw_url, { cache: "no-store" })).text()
        : file.content;
      remote = JSON.parse(text);
    }
    const remoteTs = Number((remote && remote.updatedAt) || 0);
    const localTs = Number(state.updatedAt || 0);
    isSyncing = false;

    if (remote && remoteTs > localTs) {
      state = normalizeState(remote);
      saveState();
      buildControls();
      renderTimeline();
      updateAll(false);
      const t = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      setSyncUi(`Pulled at ${t}`, "badge badge-ok");
      if (!quiet) showToast("Loaded latest progress from GitHub!");
    } else if (localTs > remoteTs) {
      await pushToGist(quiet);
    } else {
      const t = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      setSyncUi(`Synced at ${t}`, "badge badge-ok");
      if (!quiet) showToast("Already up to date!");
    }
  } catch (err) {
    isSyncing = false;
    setSyncUi(`Error (${err.message})`, "badge badge-warn");
    if (!quiet) showToast(`Sync failed: ${err.message}`);
  }
}

function scheduleCloudPush() {
  if (!gistCfg.token) return;
  clearTimeout(syncPushTimer);
  syncPushTimer = setTimeout(() => { pushToGist(true); }, 1200);
}

function openSyncModal(triggerEl = null) {
  lastModalTrigger = triggerEl || document.activeElement;
  document.getElementById("syncOutPreview").value = getSyncUrl();
  document.getElementById("syncInInput").value = "";
  document.getElementById("gistTokenInput").value = gistCfg.token || "";
  setSyncUi(
    gistCfg.token ? (navigator.onLine ? "Connected" : "Offline") : "Not connected",
    gistCfg.token ? "badge badge-ok" : "badge"
  );
  document.getElementById("syncModal").classList.remove("hidden");
  document.getElementById("gistTokenInput").focus();
}

async function copyTextSafe(text, msg) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(msg);
      return true;
    } catch {}
  }
  return false;
}

/* ------------------------------------------------------------
   Navigation & theme
   ------------------------------------------------------------ */

const TAB_PANELS = {
  overview: "panelOverview",
  stats: "panelStats",
  events: "panelEvents",
  news: "panelNews"
};

const TAB_LABELS = {
  overview: "Dashboard",
  stats: "My inventory",
  events: "Free events",
  news: "News"
};

function setTab(name) {
  if (!TAB_PANELS[name]) name = "overview";
  Object.entries(TAB_PANELS).forEach(([key, id]) => {
    const panel = document.getElementById(id);
    if (panel) panel.classList.toggle("is-active", key === name);
  });
  document.querySelectorAll("[data-tab]").forEach((btn) => {
    const on = btn.dataset.tab === name;
    btn.classList.toggle("is-active", on);
    if (on) btn.setAttribute("aria-current", "page");
    else btn.removeAttribute("aria-current");
  });
  const page = document.getElementById("topbarPage");
  if (page) page.textContent = TAB_LABELS[name] || "Dashboard";
  if (name === "news") markNewsSeen();
}

function applyTheme(theme) {
  const next = theme === "light" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem(THEME_KEY, next); } catch {}
  const btn = document.getElementById("themeToggle");
  if (btn) {
    btn.setAttribute("aria-label", next === "light" ? "Switch to dark theme" : "Switch to light theme");
    btn.title = next === "light" ? "Switch to dark theme" : "Switch to light theme";
  }
}

try {
  const savedTheme = localStorage.getItem(THEME_KEY);
  if (savedTheme === "light") document.documentElement.dataset.theme = "light";
} catch {}

/* ------------------------------------------------------------
   News feed
   ------------------------------------------------------------ */

const NEWS_CATEGORY_META = {
  patch_notes: { label: "Patch notes", cls: "patch", initials: "PN" },
  notice: { label: "Notice", cls: "notice", initials: "NT" },
  dev_notes: { label: "Dev letter", cls: "dev", initials: "DL" },
  universe: { label: "Universe", cls: "universe", initials: "UV" },
  news: { label: "News", cls: "news", initials: "NW" }
};
const NEWS_FILTER_ORDER = ["patch_notes", "notice", "dev_notes", "universe", "news"];

const newsState = {
  items: [],
  updatedAt: "",
  filter: "all",
  status: "loading",
  error: "",
  seen: "",
  initialized: false,
  newIds: new Set()
};

const NEWS_SUMMARY_ARTICLE_LIMIT = 8;
const NEWS_SUMMARY_POINT_LIMIT = 6;
const NEWS_SUMMARY_ACTION_LIMIT = 6;

const newsSummaryState = {
  status: "loading",
  overview: "",
  actions: [],
  articles: [],
  generatedAt: "",
  model: ""
};

function newsMeta(category) {
  return NEWS_CATEGORY_META[category] || NEWS_CATEGORY_META.news;
}

function safeHttps(value, hosts) {
  try {
    const url = new URL(String(value));
    if (url.protocol !== "https:") return "";
    if (hosts && !hosts.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`))) return "";
    return url.href;
  } catch {
    return "";
  }
}

function normalizeNewsItem(raw) {
  if (!raw || typeof raw !== "object") return null;
  const id = Number(raw.id);
  const title = typeof raw.title === "string" ? raw.title.replace(/\s+/g, " ").trim() : "";
  const published = typeof raw.published === "string" ? raw.published : "";
  const url = safeHttps(raw.url, ["pubg.com"]);
  if (!Number.isInteger(id) || id <= 0 || !title || !url || !/^\d{4}-\d{2}-\d{2}/.test(published)) return null;
  const category = typeof raw.category === "string" && NEWS_CATEGORY_META[raw.category] ? raw.category : "news";
  const labels = Array.isArray(raw.labels)
    ? raw.labels.filter((l) => l === "pc" || l === "console" || l === "esports")
    : [];
  const image = raw.image ? safeHttps(raw.image, ["krafton.com", "pubg.com"]) : "";
  return { id, title, published, category, labels, image, url };
}

function loadNewsSeen() {
  try {
    const raw = localStorage.getItem(NEWS_SEEN_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (data && typeof data.seen === "string") {
      newsState.seen = data.seen;
      newsState.initialized = true;
    }
  } catch {}
}

function saveNewsSeen() {
  try {
    localStorage.setItem(NEWS_SEEN_KEY, JSON.stringify({ seen: newsState.seen }));
  } catch {}
}

function computeNewNewsIds() {
  if (!newsState.initialized || !newsState.seen) return new Set();
  return new Set(newsState.items.filter((item) => item.published > newsState.seen).map((item) => item.id));
}

function updateNewsBadge() {
  const count = newsState.initialized && newsState.seen
    ? newsState.items.filter((item) => item.published > newsState.seen).length
    : 0;
  ["newsBadgeSide", "newsBadgeBottom"].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (count > 0) {
      el.textContent = count > 9 ? "9+" : String(count);
      el.title = `${count} unread headline${count === 1 ? "" : "s"}`;
      el.hidden = false;
    } else {
      el.textContent = "";
      el.title = "";
      el.hidden = true;
    }
  });
}

function markNewsSeen() {
  if (!newsState.items.length) return;
  const latest = newsState.items[0].published;
  if (newsState.initialized && newsState.seen >= latest) return;
  newsState.seen = latest;
  newsState.initialized = true;
  saveNewsSeen();
  updateNewsBadge();
}

function newsDateLabel(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || "");
  if (!m) return "";
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function newsUpdateStamp() {
  const date = new Date(newsState.updatedAt);
  if (!newsState.updatedAt || Number.isNaN(date.getTime())) return "";
  const day = date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const time = date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return `${day}, ${time}`;
}

function renderNewsFilters() {
  const box = document.getElementById("newsFilters");
  if (!box) return;
  const present = new Set(newsState.items.map((item) => item.category));
  const filters = ["all", ...NEWS_FILTER_ORDER.filter((key) => present.has(key))];
  if (!filters.includes(newsState.filter)) newsState.filter = "all";
  box.innerHTML = "";
  filters.forEach((key) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "news-filter" + (newsState.filter === key ? " is-active" : "");
    btn.dataset.newsFilter = key;
    btn.setAttribute("aria-pressed", String(newsState.filter === key));
    btn.textContent = key === "all" ? "All" : newsMeta(key).label;
    box.appendChild(btn);
  });
}

function newsThumb(item) {
  const link = document.createElement("a");
  link.className = "news-thumb";
  link.href = item.url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.tabIndex = -1;
  link.setAttribute("aria-hidden", "true");

  const fallback = document.createElement("span");
  fallback.className = "news-thumb-fallback";
  fallback.textContent = newsMeta(item.category).initials;
  link.appendChild(fallback);

  if (item.image) {
    const img = document.createElement("img");
    img.src = item.image;
    img.alt = "";
    img.loading = "lazy";
    img.decoding = "async";
    img.referrerPolicy = "no-referrer";
    img.addEventListener("error", () => img.remove());
    link.appendChild(img);
  }
  return link;
}

function buildNewsItem(item) {
  const card = document.createElement("article");
  card.className = "news-item";
  const isNew = newsState.newIds.has(item.id);
  if (isNew) card.classList.add("is-new");
  card.appendChild(newsThumb(item));

  const body = document.createElement("div");
  body.className = "news-body";

  const meta = document.createElement("div");
  meta.className = "news-meta";

  const metaInfo = newsMeta(item.category);
  const chip = document.createElement("span");
  chip.className = `news-chip is-${metaInfo.cls}`;
  chip.textContent = metaInfo.label;
  meta.appendChild(chip);

  const date = document.createElement("time");
  date.className = "news-date";
  date.dateTime = item.published;
  date.textContent = newsDateLabel(item.published);
  meta.appendChild(date);

  item.labels.forEach((label) => {
    const tag = document.createElement("span");
    tag.className = "news-label";
    tag.textContent = label === "pc" ? "PC" : label === "console" ? "Console" : "Esports";
    meta.appendChild(tag);
  });

  if (isNew) {
    const badge = document.createElement("span");
    badge.className = "news-new";
    badge.textContent = "New";
    meta.appendChild(badge);
  }

  const title = document.createElement("a");
  title.className = "news-title";
  title.href = item.url;
  title.target = "_blank";
  title.rel = "noopener noreferrer";
  title.textContent = item.title;

  body.append(meta, title);
  card.appendChild(body);
  return card;
}

function renderNewsList() {
  const list = document.getElementById("newsList");
  const status = document.getElementById("newsStatus");
  if (!list || !status) return;
  list.innerHTML = "";

  if (newsState.status === "loading" && !newsState.items.length) {
    status.hidden = false;
    status.className = "news-status";
    status.textContent = "Loading the latest headlines…";
    return;
  }

  if (newsState.status === "error" && !newsState.items.length) {
    status.hidden = false;
    status.className = "news-status is-error";
    status.textContent = newsState.error;
    return;
  }

  const visible = newsState.filter === "all"
    ? newsState.items
    : newsState.items.filter((item) => item.category === newsState.filter);

  if (!visible.length) {
    status.hidden = false;
    status.className = "news-status";
    status.textContent = "No headlines in this category yet.";
    return;
  }

  status.hidden = true;
  const frag = document.createDocumentFragment();
  visible.forEach((item) => frag.appendChild(buildNewsItem(item)));
  list.appendChild(frag);
}

function renderDashNews() {
  const box = document.getElementById("dashNewsList");
  const meta = document.getElementById("dashNewsMeta");
  if (!box) return;
  box.innerHTML = "";

  if (!newsState.items.length) {
    const note = document.createElement("p");
    note.className = "news-mini-empty";
    note.textContent = newsState.status === "error"
      ? "Headlines are unavailable right now. Open the News tab for the official source."
      : "Loading the latest headlines…";
    box.appendChild(note);
    return;
  }

  if (meta) {
    const stamp = newsUpdateStamp();
    meta.textContent = stamp ? `Official news • updated ${stamp}` : "Official news, patch notes and events";
  }

  newsState.items.slice(0, 3).forEach((item) => {
    const row = document.createElement("a");
    row.className = "news-mini";
    row.href = item.url;
    row.target = "_blank";
    row.rel = "noopener noreferrer";

    const date = document.createElement("span");
    date.className = "news-mini-date";
    date.textContent = newsDateLabel(item.published);

    const title = document.createElement("span");
    title.className = "news-mini-title";
    title.textContent = item.title;

    const info = newsMeta(item.category);
    const chip = document.createElement("span");
    chip.className = `news-chip is-${info.cls}`;
    chip.textContent = info.label;

    row.append(date, title, chip);
    box.appendChild(row);
  });
}

function newsUpdatedLabel() {
  if (newsState.status === "loading") return "Checking for new headlines…";
  if (newsState.status === "error") return "Could not check for updates";
  const stamp = newsUpdateStamp();
  return stamp ? `${newsState.items.length} headlines • updated ${stamp}` : `${newsState.items.length} headlines`;
}

function cleanSummaryText(value, max) {
  if (typeof value !== "string") return "";
  const text = value.replace(/\s+/g, " ").trim();
  if (!text) return "";
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

function normalizeNewsSummary(raw) {
  if (!raw || typeof raw !== "object") return null;
  const overview = cleanSummaryText(raw.overview, 1600);

  const actions = [];
  if (Array.isArray(raw.actions)) {
    raw.actions.forEach((action) => {
      if (actions.length >= NEWS_SUMMARY_ACTION_LIMIT) return;
      const text = cleanSummaryText(action, 280);
      if (text && !actions.includes(text)) actions.push(text);
    });
  }

  const articles = [];
  const seen = new Set();
  if (Array.isArray(raw.articles)) {
    raw.articles.forEach((entry) => {
      if (articles.length >= NEWS_SUMMARY_ARTICLE_LIMIT || !entry || typeof entry !== "object") return;
      const id = Number(entry.id);
      if (!Number.isInteger(id) || id <= 0 || seen.has(id)) return;
      const summary = cleanSummaryText(entry.summary, 1600);
      if (!summary) return;

      const points = [];
      if (Array.isArray(entry.points)) {
        entry.points.forEach((point) => {
          if (points.length >= NEWS_SUMMARY_POINT_LIMIT) return;
          const text = cleanSummaryText(point, 280);
          if (text && !points.includes(text)) points.push(text);
        });
      }

      seen.add(id);
      articles.push({ id, summary, points });
    });
  }

  if (!overview && !articles.length && !actions.length) return null;
  return {
    overview,
    actions,
    articles,
    generatedAt: typeof raw.generatedAt === "string" ? raw.generatedAt : "",
    model: typeof raw.model === "string" ? raw.model.slice(0, 40) : ""
  };
}

function summaryStampLabel() {
  const date = new Date(newsSummaryState.generatedAt);
  if (!newsSummaryState.generatedAt || Number.isNaN(date.getTime())) return "";
  const day = date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const time = date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return `Generated ${day}, ${time}`;
}

function summaryNewsItem(id) {
  return newsState.items.find((entry) => entry.id === id) || null;
}

function buildSummaryArticle(entry, item) {
  const article = document.createElement("article");
  article.className = "ai-brief-article";

  const meta = document.createElement("div");
  meta.className = "ai-brief-article-meta";

  const info = newsMeta(item.category);
  const chip = document.createElement("span");
  chip.className = `news-chip is-${info.cls}`;
  chip.textContent = info.label;
  meta.appendChild(chip);

  const time = document.createElement("time");
  time.className = "news-date";
  time.dateTime = item.published;
  time.textContent = newsDateLabel(item.published);
  meta.appendChild(time);

  const title = document.createElement("a");
  title.className = "ai-brief-article-title";
  title.href = item.url;
  title.target = "_blank";
  title.rel = "noopener noreferrer";
  title.textContent = item.title;

  const summary = document.createElement("p");
  summary.className = "ai-brief-article-summary";
  summary.textContent = entry.summary;

  article.append(meta, title, summary);

  if (entry.points.length) {
    const points = document.createElement("ul");
    points.className = "ai-brief-points";
    entry.points.forEach((point) => {
      const li = document.createElement("li");
      li.textContent = point;
      points.appendChild(li);
    });
    article.appendChild(points);
  }

  return article;
}

function renderNewsSummary() {
  const card = document.getElementById("newsBrief");
  const dash = document.getElementById("dashNewsBrief");
  const dashText = document.getElementById("dashNewsBriefText");
  const ready = newsSummaryState.status === "ready"
    && (newsSummaryState.overview || newsSummaryState.actions.length || newsSummaryState.articles.length);

  if (!ready) {
    if (card) card.hidden = true;
    if (dash) dash.hidden = true;
    return;
  }

  if (card) {
    card.hidden = false;

    const overview = document.getElementById("newsBriefOverview");
    if (overview) {
      overview.textContent = newsSummaryState.overview;
      overview.hidden = !newsSummaryState.overview;
    }

    const stamp = document.getElementById("newsBriefStamp");
    if (stamp) {
      stamp.textContent = summaryStampLabel();
      stamp.title = newsSummaryState.model ? `Model: ${newsSummaryState.model}` : "";
    }

    const actionsBox = document.getElementById("newsBriefActionsBox");
    const actionsList = document.getElementById("newsBriefActions");
    if (actionsBox && actionsList) {
      actionsList.innerHTML = "";
      newsSummaryState.actions.forEach((action) => {
        const li = document.createElement("li");
        li.textContent = action;
        actionsList.appendChild(li);
      });
      actionsBox.hidden = !newsSummaryState.actions.length;
    }

    const articlesBox = document.getElementById("newsBriefArticles");
    if (articlesBox) {
      articlesBox.innerHTML = "";
      newsSummaryState.articles.forEach((entry) => {
        const item = summaryNewsItem(entry.id);
        if (item) articlesBox.appendChild(buildSummaryArticle(entry, item));
      });
    }
  }

  if (dash && dashText) {
    const line = newsSummaryState.overview || newsSummaryState.articles[0]?.summary || "";
    if (line) {
      const stamp = summaryStampLabel();
      dashText.textContent = line;
      dash.hidden = false;
      dash.title = stamp ? `${stamp}. Open News for the full briefing.` : "Open News for the full briefing.";
    } else {
      dash.hidden = true;
    }
  }
}

function renderNews() {
  renderNewsFilters();
  renderNewsList();
  renderDashNews();
  renderNewsSummary();
  const updated = document.getElementById("newsUpdated");
  if (updated) updated.textContent = newsUpdatedLabel();
  updateNewsBadge();
}

async function fetchNews({ silent = false } = {}) {
  newsState.status = "loading";
  newsState.error = "";
  renderNews();

  const btn = document.getElementById("btnNewsRefresh");
  if (btn) {
    btn.disabled = true;
    btn.classList.add("is-busy");
  }

  try {
    const res = await fetch("./news.json", { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!data || !Array.isArray(data.items)) throw new Error("invalid feed");

    const items = data.items.map(normalizeNewsItem).filter(Boolean).slice(0, NEWS_LIMIT);
    if (!items.length) throw new Error("empty feed");

    newsState.items = items;
    newsState.updatedAt = typeof data.updatedAt === "string" ? data.updatedAt : "";
    newsState.status = "ready";

    if (!newsState.initialized) {
      newsState.seen = items[0].published;
      newsState.initialized = true;
      saveNewsSeen();
      newsState.newIds = new Set();
    } else {
      newsState.newIds = computeNewNewsIds();
    }

    renderNews();
    if (!silent) showToast("News updated");
  } catch {
    newsState.status = "error";
    newsState.error = "The news feed could not be loaded. It refreshes automatically after deployment; you can also open the official newsroom.";
    newsState.newIds = new Set();
    renderNews();
    if (!silent) showToast("Could not load the news feed");
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.classList.remove("is-busy");
    }
  }
}

async function fetchNewsSummary() {
  try {
    const res = await fetch("./news-summary.json", { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const summary = normalizeNewsSummary(data);
    if (!summary) throw new Error("invalid summary");
    Object.assign(newsSummaryState, summary, { status: "ready" });
  } catch {
    newsSummaryState.status = "missing";
    newsSummaryState.overview = "";
    newsSummaryState.actions = [];
    newsSummaryState.articles = [];
    newsSummaryState.generatedAt = "";
    newsSummaryState.model = "";
  }
  renderNewsSummary();
}

/* ------------------------------------------------------------
   Event wiring
   ------------------------------------------------------------ */

document.getElementById("btnCopy").addEventListener("click", (e) => copyProgress(e.currentTarget));
document.getElementById("btnCopySide").addEventListener("click", (e) => copyProgress(e.currentTarget));

document.getElementById("closeCopyModal").addEventListener("click", closeCopyModal);
document.getElementById("copyModal").addEventListener("click", (e) => {
  if (e.target.id === "copyModal") closeCopyModal();
});
document.getElementById("modalCopyBtn").addEventListener("click", () => {
  const ta = document.getElementById("copyTextArea");
  ta.focus();
  ta.select();
  ta.setSelectionRange(0, ta.value.length);
  try {
    if (document.execCommand("copy")) {
      closeCopyModal();
      showToast("Progress copied to clipboard!");
      return;
    }
  } catch {}
  showToast("Long-press the text box → Copy");
});

function resetAll() {
  if (!confirm("Reset all entered inventory stats, wallets, Step-Up choices, and event checklists back to 0?")) return;
  state = structuredClone(DEFAULT_STATE);
  buildControls();
  renderTimeline();
  updateAll();
  showToast("Reset to verified defaults");
}

document.getElementById("btnReset").addEventListener("click", resetAll);
document.getElementById("btnResetSide").addEventListener("click", resetAll);

document.querySelectorAll(".banner-btn").forEach((b) => {
  b.addEventListener("click", () => {
    state.activeBanner = b.dataset.banner === "orig" ? "orig" : "squad";
    updateAll();
  });
  b.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const next = b.dataset.banner === "orig" ? "squad" : "orig";
    state.activeBanner = next;
    updateAll();
    document.querySelector(`.banner-btn[data-banner="${next}"]`)?.focus();
  });
});

document.getElementById("btnGoSquadEvents").addEventListener("click", () => {
  state.activeBanner = "squad";
  updateAll();
});

document.querySelectorAll(".gmode-btn").forEach((b) => {
  b.addEventListener("click", () => {
    const cur = active();
    cur.gcoinDrawMode = b.dataset.gmode;
    if (cur.gcoinDrawMode === "custom" && cur.customGCoinDraws === 0) {
      cur.customGCoinDraws = Math.min(200, calculate().maxSingleDraws);
    }
    updateAll();
  });
});

document.querySelectorAll(".opt-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    state[btn.dataset.opt] = btn.dataset.val;
    updateAll();
  });
});

document.querySelectorAll(".trade-btn").forEach((b) => {
  b.addEventListener("click", () => { active().tradeMode = b.dataset.trade; updateAll(); });
});

function planRecommendedEvents() {
  let added = 0;
  ALL_FREE_TODOS.forEach((item) => {
    if (item.tier !== "optional" && getTaskStatus(item.id) === "todo") {
      state.doneTasks[item.id] = "plan";
      added += 1;
    }
  });
  updateAll();
  showToast(added > 0
    ? `Planned ${added} recommended event${added === 1 ? "" : "s"}`
    : "All recommended events are already handled");
}

document.getElementById("btnPlanRecommended").addEventListener("click", planRecommendedEvents);

document.getElementById("btnPlanAllTodo").addEventListener("click", () => {
  ALL_FREE_TODOS.forEach((item) => {
    if (getTaskStatus(item.id) === "todo") state.doneTasks[item.id] = "plan";
  });
  updateAll();
  showToast("All unfinished events planned");
});

document.getElementById("btnClearPlanned").addEventListener("click", () => {
  ALL_FREE_TODOS.forEach((item) => {
    if (getTaskStatus(item.id) === "plan") state.doneTasks[item.id] = "todo";
  });
  updateAll();
  showToast("Planned events cleared");
});

document.getElementById("chkEggIncludeToday").addEventListener("change", (e) => {
  state.goldenEggIncludeToday = e.target.checked;
  updateAll();
});

document.querySelectorAll(".eggplay-btn").forEach((b) => {
  b.addEventListener("click", () => {
    state.goldenEggPlayTier = Number(b.dataset.eggplay) || 0;
    updateAll();
  });
});

["inpExtraTickets", "inpExtraBp", "inpExtraGCoin"].forEach((id) => {
  const map = { inpExtraTickets: "extraTickets", inpExtraBp: "extraBp", inpExtraGCoin: "extraGCoin" };
  document.getElementById(id).addEventListener("input", (e) => {
    active()[map[id]] = Math.max(0, Math.floor(Number(e.target.value) || 0));
    updateAll();
  });
});

document.getElementById("customEventForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const name = document.getElementById("ceName").value.trim() || "Custom event";
  const tickets = Math.max(0, Math.floor(Number(document.getElementById("ceTickets").value) || 0));
  const bp = Math.max(0, Math.floor(Number(document.getElementById("ceBp").value) || 0));
  const gcoin = Math.max(0, Math.floor(Number(document.getElementById("ceGCoin").value) || 0));
  if (!tickets && !bp && !gcoin) return;
  active().customEvents.push({ name, tickets, bp, gcoin });
  document.getElementById("ceName").value = "";
  document.getElementById("ceTickets").value = "";
  document.getElementById("ceBp").value = "";
  document.getElementById("ceGCoin").value = "";
  updateAll();
  showToast("Custom event added");
});

const lbForm = document.getElementById("limitedBatchForm");
if (lbForm) {
  lbForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const amount = Math.max(0, Math.floor(Number(document.getElementById("lbAmount").value) || 0));
    const exp = document.getElementById("lbExpiry").value || "2026-12-24";
    if (!amount) return;
    state.limitedBatches.push({ amount, exp });
    document.getElementById("lbAmount").value = "";
    updateAll();
    showToast("Expiring G-Coin batch added");
  });
}

const chkStarToday = document.getElementById("chkStarlightIncludeToday");
if (chkStarToday) {
  chkStarToday.addEventListener("change", (e) => {
    state.starlightIncludeToday = e.target.checked;
    updateAll();
  });
}

const chkReward2Claimed = document.getElementById("chkNovReward2Claimed");
if (chkReward2Claimed) {
  chkReward2Claimed.addEventListener("change", (e) => {
    state.novReward2Claimed = e.target.checked;
    updateAll();
  });
}

document.querySelectorAll(".starplay-btn").forEach((b) => {
  b.addEventListener("click", () => {
    state.starlightDailyTier = Number(b.dataset.starplay) || 1000;
    updateAll();
  });
});

document.querySelectorAll("[data-tab]").forEach((btn) => {
  btn.addEventListener("click", () => {
    setTab(btn.dataset.tab);
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
});

const newsFilters = document.getElementById("newsFilters");
if (newsFilters) {
  newsFilters.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-news-filter]");
    if (!btn) return;
    newsState.filter = btn.dataset.newsFilter;
    renderNewsFilters();
    renderNewsList();
  });
}

const newsRefresh = document.getElementById("btnNewsRefresh");
if (newsRefresh) {
  newsRefresh.addEventListener("click", () => {
    fetchNews();
    fetchNewsSummary();
  });
}

document.getElementById("main").addEventListener("click", (e) => {
  const actBtn = e.target.closest("[data-action]");
  if (actBtn && actBtn.dataset.action === "plan-recommended") {
    planRecommendedEvents();
    return;
  }
  const btn = e.target.closest("[data-go]");
  if (!btn) return;
  setTab(btn.dataset.go);
  window.scrollTo({ top: 0, behavior: "smooth" });
});

document.getElementById("themeToggle").addEventListener("click", () => {
  const current = document.documentElement.dataset.theme === "light" ? "light" : "dark";
  applyTheme(current === "light" ? "dark" : "light");
});

document.getElementById("btnSync").addEventListener("click", (e) => openSyncModal(e.currentTarget));
document.getElementById("btnSyncSide").addEventListener("click", (e) => openSyncModal(e.currentTarget));
document.getElementById("closeSyncModal").addEventListener("click", closeSyncModal);
document.getElementById("syncModal").addEventListener("click", (e) => {
  if (e.target.id === "syncModal") closeSyncModal();
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  closeSyncModal();
  closeCopyModal();
});

document.getElementById("btnGistConnect").addEventListener("click", async () => {
  const tok = document.getElementById("gistTokenInput").value.trim();
  if (!tok) { showToast("Paste your GitHub token first"); return; }
  if (tok !== gistCfg.token) gistCfg.gistId = "";
  gistCfg.token = tok;
  saveGistCfg();
  await pullFromGist(false);
});

document.getElementById("btnGistDisconnect").addEventListener("click", () => {
  gistCfg = { token: "", gistId: "" };
  saveGistCfg();
  document.getElementById("gistTokenInput").value = "";
  setSyncUi("Not connected", "badge");
  showToast("Disconnected from GitHub Gist");
});

window.addEventListener("online", () => { if (gistCfg.token) pullFromGist(true); });
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && gistCfg.token) pullFromGist(true);
});

document.getElementById("btnCopySyncLink").addEventListener("click", async () => {
  const url = getSyncUrl();
  document.getElementById("syncOutPreview").value = url;
  if (!(await copyTextSafe(url, "Sync link copied!"))) {
    const inp = document.getElementById("syncOutPreview");
    inp.focus();
    inp.select();
    showToast("Long-press the box → Copy");
  }
});

document.getElementById("btnCopySyncCode").addEventListener("click", async () => {
  const code = getSyncCode();
  document.getElementById("syncOutPreview").value = code;
  if (!(await copyTextSafe(code, "Sync code copied!"))) {
    const inp = document.getElementById("syncOutPreview");
    inp.focus();
    inp.select();
    showToast("Long-press the box → Copy");
  }
});

document.getElementById("btnLoadSync").addEventListener("click", () => {
  try {
    const next = decodeSyncToken(document.getElementById("syncInInput").value);
    state = next;
    buildControls();
    renderTimeline();
    updateAll();
    closeSyncModal();
    showToast("Progress synced!");
  } catch {
    showToast("Invalid sync link or code");
  }
});

function checkUrlHashSync() {
  if (location.hash && location.hash.startsWith("#s=")) {
    try {
      state = decodeSyncToken(location.hash);
      saveState();
      history.replaceState(null, "", location.pathname + location.search);
      showToast("Synced from link!");
    } catch {}
  }
}

/* ------------------------------------------------------------
   Boot
   ------------------------------------------------------------ */

if ("serviceWorker" in navigator && location.protocol === "https:") {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}

checkUrlHashSync();
buildControls();
renderTimeline();
updateAll(false);
setTab("overview");
loadNewsSeen();
fetchNews({ silent: true });
fetchNewsSummary();

setInterval(() => {
  updateHeroCountdown();
  updateCountdownCards();
}, 30000);

if (gistCfg.token) {
  setSyncUi("Checking GitHub...", "badge");
  pullFromGist(true);
}
