// Debt net balance + editable payment records (Prod, 2026-12-31).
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

ctx.mk();
let n = 0;
function ok(cond, msg){ n++; if(!cond){ console.error("FAIL:", msg); process.exit(1); } console.log("ok -", msg); }

// Raj example: I took 2000, he took 4000 => he pays me 2000 net.
let s = ctx.normalize({ debts:[{ id:1, kind:"owe", who:"Friend", amt:2000, paid:0,
  adds:[{date:"2026-12-20",amt:2000,note:"I took"}], pays:[],
  moves:[
    {id:"a",type:"borrow",date:"2026-12-20",amt:2000,note:"I took"},
    {id:"b",type:"lend",date:"2026-12-28",amt:4000,note:"He took"},
  ]}]});
let d = s.debts[0];
ok(ctx.debtNet(d) === -2000, "net flip: took 2000, he took 4000 => -2000 (he owes Raj)");
ok(d.kind === "lent" && d.amt === 4000 && d.paid === 2000 && ctx.rem(d) === 2000, "card flips to lent, 2000 left of 4000");
ok(ctx.debtNetText(d).includes("owes you"), "net text says owes you");

// Old data unchanged: owe 10000, adds 2000 of it, paid 3000 (2500 in pays + 500 earlier)
s = ctx.normalize({ debts:[{ id:2, kind:"owe", who:"Bank", amt:10000, paid:3000,
  adds:[{date:"2026-12-01",amt:2000,note:"more"}],
  pays:[{date:"2026-12-10",amt:2600,int:100,note:"EMI"}] }]});
d = s.debts[0];
ok(ctx.debtNet(d) === 7000 && d.kind === "owe" && d.amt === 10000 && d.paid === 3000, "old owe data amount unchanged");
ok(d.moves.length === 4, "old data converted to opening+add+earlier+pay moves");
let rows = ctx.debtLedger(d);
ok(rows[rows.length-1].balance === 7000, "history running balance ends at net");

// Old lent unchanged
s = ctx.normalize({ debts:[{ id:3, kind:"lent", who:"A", amt:5000, paid:2000,
  adds:[{date:"2026-12-01",amt:5000,note:"Initial"}], pays:[{date:"2026-12-05",amt:2000,int:0}] }]});
d = s.debts[0];
ok(ctx.debtNet(d) === -3000 && d.kind === "lent" && d.amt === 5000 && d.paid === 2000, "old lent data amount unchanged");

// Editable payment: change pay amount/date/note, balance recalcs
let pay = d.moves.find(m => m.type === "receive");
pay.amt = 3500; pay.date = "2026-12-06"; pay.note = "UPI corrected";
ctx.syncDebt(d);
ok(ctx.debtNet(d) === -1500 && d.paid === 3500, "edited payment recalcs net");
s = ctx.normalize(s); d = s.debts[0];
ok(ctx.debtNet(d) === -1500 && d.moves.find(m=>m.type==="receive").note === "UPI corrected", "edited payment survives normalize/reload");

// Deletable payment
d.moves = d.moves.filter(m => m.type !== "receive");
ctx.syncDebt(d);
ok(ctx.debtNet(d) === -5000 && d.paid === 0, "deleted payment recalcs net");

// Overpay flips direction instead of clamping
s = ctx.normalize({ debts:[{ id:5, kind:"owe", who:"A", amt:100, paid:150, due:"2026-02-31",
  pays:[{date:"2026-02-31",amt:150}], adds:[] }]});
d = s.debts[0];
ok(ctx.debtNet(d) === -50 && d.kind === "lent" && ctx.rem(d) === 50, "paid more than owed flips net, not clamped/lost");
ok(d.due === "" && d.moves.some(m=>m.date===""), "invalid dates cleared, history kept");

// Settled then opposite add restarts
s = ctx.normalize({ debts:[{ id:6, kind:"owe", who:"B", amt:2000, paid:2000, adds:[], pays:[{date:"2026-12-10",amt:2000,int:0}] }]});
d = s.debts[0];
ok(ctx.debtNet(d) === 0, "settled net zero");
d.moves.push({id:"x",type:"lend",date:"2026-12-20",amt:500,int:0,note:"He took again",delta:0});
ctx.syncDebt(d);
ok(ctx.debtNet(d) === -500 && d.kind === "lent", "settled person can take again, flips");

// Prod safety markers: real cloud sync, no DEV artefacts
const idx = fs.readFileSync(path.join(root,"index.html"),"utf8");
const state = fs.readFileSync(path.join(root,"js/state.js"),"utf8");
ok(!idx.includes("DEV TEST SITE") && !idx.includes("dev-seed") && !idx.includes("dev-banner"), "no DEV banner/seed in prod");
ok(state.includes("ledger.pro.v1") && state.includes("ledger.pro.backups.v1") && !state.includes("ledger.dev"), "ledger.pro.* keys, no ledger.dev");
ok(idx.includes("firebasejs"), "Firebase scripts present in prod (cloud sync on)");

console.log(`\nAll ${n} debt-net checks passed.`);
