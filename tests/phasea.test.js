// Step 2 Phase A tests: validation, search, recurring last-day, ordinal, donut Other.
const fs = require("fs"), vm = require("vm"), path = require("path");
const root = path.join(__dirname, "..");
const store = {};
const ctx = {
  console, setTimeout, clearTimeout, Intl, Date, Math, JSON,
  localStorage: { getItem: k => store[k] ?? null, setItem: (k,v)=>{store[k]=v;}, removeItem: k=>{delete store[k];} },
  navigator: {}, matchMedia: () => ({ matches:false }),
  document: { querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {}, createElement: () => ({ style:{}, classList:{add(){},remove(){}} }) },
  window: {},
};
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
for (const f of ["js/sync-core.js","js/state.js","js/ui.js"])
  vm.runInContext(fs.readFileSync(path.join(root,f),"utf8"), ctx, { filename:f });

let n = 0;
function ok(cond, msg){ n++; if(!cond){ console.error("FAIL:", msg); process.exit(1); } console.log("ok -", msg); }

// validDate
ok(ctx.validDate("2026-02-28") && !ctx.validDate("2026-02-31") && !ctx.validDate("2026-13-01") && ctx.validDate("2024-02-29") && !ctx.validDate("2026-02-29"), "validDate real calendar");

// normalize: invalid tx dropped, debt paid clamped, rule day 31 kept, invalid due cleared
const s = ctx.normalize({
  tx: [
    { id:1, type:"expense", amt:70, cat:"Groceries and Daily Food", mode:"UPI", note:"Eggs", date:"2026-02-31" },
    { id:2, type:"expense", amt:70, cat:"Groceries and Daily Food", mode:"UPI", note:"Eggs", date:"2026-12-28" },
    { id:3, type:"expense", amt:-5, cat:"Others", date:"2026-12-28" },
  ],
  rules: [{ id:9, type:"expense", amt:10000, cat:"Rent and Bills", day:31, gen:"2026-01" }],
  debts: [{ id:5, kind:"owe", who:"A", amt:100, paid:150, due:"2026-02-31", pays:[{date:"2026-02-31",amt:150}], adds:[] }],
  budgets:{ "Dining and Orders": -10, "Fuel and Travel": 2000 },
  goals:[{ id:1, name:"G", target:1000, saved:-50 }],
});
ok(s.tx.length===1 && s.tx[0].id===2, "normalize drops invalid date + negative amount");
ok(ctx.debtNet(s.debts[0])===-50 && s.debts[0].kind==="lent", "debt overpaid flips net (not clamped)");
ok(s.debts[0].due==="" && s.debts[0].moves.some(m=>m.date===""), "invalid debt dates cleared, history kept");
ok(s.rules[0].day===31, "recurring day 31 preserved");
ok(!s.budgets["Dining and Orders"] && s.budgets["Fuel and Travel"]===2000, "negative budget dropped");
ok(s.goals[0].saved===0, "goal saved clamped >=0");

// ordinal
ok(ctx.ord(1)==="1st" && ctx.ord(2)==="2nd" && ctx.ord(3)==="3rd" && ctx.ord(11)==="11th" && ctx.ord(15)==="15th" && ctx.ord(21)==="21st" && ctx.ord(31)==="31st" && ctx.ord(30)==="30th", "ordinal 31st");

// Fuel stays Want (Raj decision)
ok(ctx.CAT_GROUP_MAP["Fuel and Travel"]==="Wants", "Fuel and Travel = Wants (kept)");

// search amount/date
ctx.S = ctx.normalize({ tx:[
  { id:1, type:"expense", amt:70, cat:"Groceries and Daily Food", mode:"UPI", note:"Eggs", date:"2026-12-28" },
  { id:2, type:"expense", amt:193.5, cat:"Groceries and Daily Food", mode:"UPI", note:"BigBasket vegetables", date:"2026-12-28" },
  { id:3, type:"expense", amt:52, cat:"Fuel and Travel", mode:"UPI", note:"Rapido", date:"2026-12-27" },
]});
ctx.mk(); ctx.V.month = "2026-12"; ctx.V.ft="all"; ctx.V.fc="all";
ctx.V.q = "70"; ok(ctx.txList().includes("Eggs") && !ctx.txList().includes("Rapido"), "search amount 70");
ctx.V.q = "193.5"; ok(ctx.txList().includes("BigBasket"), "search amount 193.5");
ctx.V.q = "2026-12-27"; ok(ctx.txList().includes("Rapido") && !ctx.txList().includes("Eggs"), "search ISO date");
ctx.V.q = "28 dec"; ok(ctx.txList().includes("Eggs"), "search '28 dec'");

// recurring gen: day 31 -> Feb last day, Mar 31
ctx.S = ctx.normalize({ tx:[], rules:[{ id:9, type:"expense", amt:10000, cat:"Rent and Bills", mode:"Bank", note:"Rent", day:31, gen:"2026-01" }] });
ctx.gen();
const dates = ctx.S.tx.map(x=>x.date);
ok(dates.includes("2026-02-28"), "rent day31 -> 28 Feb (last day)");
ok(dates.includes("2026-03-31"), "rent day31 -> 31 Mar");
ok(dates.includes("2026-04-30"), "rent day31 -> 30 Apr");

// donut Other grouping (>6 categories)
ctx.S = ctx.normalize({ tx: Object.keys(ctx.CATS.expense).slice(0,8).map((c,i)=>({ id:i+1, type:"expense", amt:(8-i)*100, cat:c, mode:"UPI", note:c, date:"2026-12-10" })) });
ctx.V.month="2026-12"; ctx.V.view="overview";
const ov = ctx.vOv();
ok(ov.includes("Other (3 categories)"), "donut legend groups tail as Other");
ok(ov.includes("Left to spend"), "hero label Left to spend");
ok(!ov.includes("31th"), "no 31th in overview");

console.log(`\nAll ${n} Phase A checks passed.`);
