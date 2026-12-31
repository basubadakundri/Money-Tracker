// Money Tracker — state, normalize, local backup, cloud save guard.
// Split from index.html (Step 1); behavior unchanged. Load order: sync-core, state, ui, sync, app.
// ==================== FIREBASE CONFIGURATION ====================
const firebaseConfig = {
  apiKey: "AIzaSyCAeTJvQSeD69WsBPTgY5OawhwpOew-fIU",
  authDomain: "money-tracker-2061e.firebaseapp.com",
  projectId: "money-tracker-2061e",
  storageBucket: "money-tracker-2061e.firebasestorage.app",
  messagingSenderId: "81116364692",
  appId: "1:81116364692:web:ccbbcb900b47ec652d5981"
};

let auth = null, db = null, currentUser = null, unsubSnapshot = null;
let syncStatus = "offline", lastSyncError = "";

try {
  if (typeof firebase !== "undefined" && firebaseConfig.apiKey) {
    firebase.initializeApp(firebaseConfig);
    auth = firebase.auth();
    db = firebase.firestore();
    try {
      db.settings({ experimentalAutoDetectLongPolling: true });
    } catch(e){}
    // LOCAL persistence keeps Raj signed in inside the home-screen shortcut.
    // Keep the promise: listeners/sign-in must wait for it, otherwise a
    // session can be created with default persistence and lost on reopen.
    try {
      window.__authReady = auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(function(){});
    } catch(e){ window.__authReady = Promise.resolve(); }
    db.enablePersistence().catch(function(err){
      console.warn("Firestore persistence notice:", err ? err.code : err);
    });
  }
} catch(err) {
  console.warn("Firebase initialization warning:", err);
  lastSyncError = err ? (err.message || String(err)) : "Init failed";
}

// ==================== APP ENGINE ====================
var KEY = "ledger.pro.v1";
var CATS = {
  expense: {
    "Rent and Bills":"🏠",
    "Home Essentials":"🧺",
    "Groceries and Daily Food":"🛒",
    "Family Support":"👨‍👩‍👧‍👦",
    "Dining and Orders":"🍽️",
    "Shopping":"🛍️",
    "Fun and Trips":"✈️",
    "Family and Gifts":"🎁",
    "SIP & Market Investments":"📈",
    "Health and Fitness":"🏋️",
    "Fuel and Travel":"⛽",
    "Charity and Aid":"🤲",
    "Others":"📦"
  },
  income: { Salary:"💼", Freelance:"💻", Investments:"📈", Gift:"🎁", Other:"💰" }
};
var LEGACY_ICONS = { Food:"🍽️", Fuel:"⛽", Transport:"🚗", Housing:"🏠", Family:"👨‍👩‍👧‍👦", Bills:"💡", Fitness:"🏋️", Health:"💊", Donation:"🤲", Fun:"🎬", Travel:"✈️", Interest:"🏦", Other:"📦" };
var CHART_GROUPS = [
  { key:"Needs", label:"Needs", color:"var(--ac)", cats:["Rent and Bills","Home Essentials","Groceries and Daily Food","Family Support","Health and Fitness"] },
  { key:"Wants", label:"Wants", color:"var(--wa)", cats:["Dining and Orders","Shopping","Fun and Trips","Family and Gifts","Fuel and Travel","Others"] },
  { key:"Investments", label:"Investments", color:"var(--in)", cats:["SIP & Market Investments"] },
  { key:"Charity", label:"Charity", color:"#d946ef", cats:["Charity and Aid"] }
];
var CAT_GROUP_MAP = {};
CHART_GROUPS.forEach(function(g){ g.cats.forEach(function(c){ CAT_GROUP_MAP[c] = g.key; }); });
var MODES = ["UPI", "Card", "Cash", "Bank"];
var COL = ["#5b45e0","#0f9d76","#e5484d","#f5a524","#0ea5e9","#d946ef","#84cc16","#f97316","#64748b"];
var LOC = { INR:"en-IN", USD:"en-US", EUR:"de-DE", GBP:"en-GB" };

var S = { tx:[], budgets:{}, goals:[], rules:[], debts:[], cur:"INR", theme:"", style:"glass", updatedAt:0, resetAt:0 };

try { Object.assign(S, JSON.parse(localStorage.getItem(KEY))); } catch(x){}

var $ = function(s){ return document.querySelector(s); };
var p = function(n){ return String(n).padStart(2,"0"); };
var uid = function(){ return Date.now() + Math.floor(Math.random()*1e4); };
var e = function(s){ return String(s).replace(/[&<>"']/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); };
var ym = function(d){ return d.getFullYear()+"-"+p(d.getMonth()+1); };
var td = function(){ var d=new Date(); return ym(d)+"-"+p(d.getDate()); };
var addM = function(m,n){ var a=m.split("-"); return ym(new Date(+a[0],+a[1]-1+n,1)); };
var ML = function(m,s){ var a=m.split("-"); return new Date(+a[0],+a[1]-1,1).toLocaleString("en",s?{month:"short"}:{month:"long",year:"numeric"}); };
var fd = function(d){ return new Date(d+"T00:00:00").toLocaleDateString("en",{day:"numeric",month:"short"}); };

var nf, V = { view:"overview", month:ym(new Date()), q:"", ft:"all", fc:"all", trendMode:"daily", debtFilter:"all", debtSettledOpen:false };
function mk(){ nf = new Intl.NumberFormat(LOC[S.cur]||"en-IN",{ style:"currency", currency:S.cur, minimumFractionDigits:0, maximumFractionDigits:2 }); }
var $m = function(n){ return nf.format(n); };
var curSym = function(){ try{ var p=nf.formatToParts(0).find(function(x){return x.type==="currency";}); return p?p.value:S.cur; }catch(e){ return S.cur; } };
var icon = function(t,c){ return (CATS[t] && CATS[t][c]) || CATS.income[c] || CATS.expense[c] || LEGACY_ICONS[c] || "📦"; };

var cloudSaveTimer = null;
var lastPushedKey = "";
var queuedSnap = null;
var cloudReady = false; // true only after first SERVER snapshot/fetch
var knownRemote = null; // last server-confirmed remote state (null = none confirmed)
var BACKUP_KEY = "ledger.pro.backups.v1";

function num(v){ var n = +v; return isFinite(n) ? n : 0; }
function validDate(s){
  if(typeof s!=="string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  var y=+s.slice(0,4), m=+s.slice(5,7), d=+s.slice(8,10);
  if(m<1||m>12||d<1) return false;
  return d <= new Date(y, m, 0).getDate();
}
function cleanStr(v, max){ return String(v==null ? "" : v).slice(0, max); }

// Derive legacy kind/amt/paid/adds/pays from canonical signed moves[].
function syncDebt(d){
  if(!d) return d;
  if(!Array.isArray(d.moves) || !d.moves.length) d.moves = SyncCore.legacyDebtMoves(d);
  d.moves.forEach(function(m){ m.delta = SyncCore.debtMoveDelta(m); });
  var der = SyncCore.debtDerived(d);
  d.kind = der.kind; d.amt = der.amt; d.paid = der.paid;
  var sign = der.kind==="lent" ? -1 : 1;
  d.adds = []; d.pays = [];
  d.moves.forEach(function(m){
    var delta = SyncCore.debtMoveDelta(m);
    if(delta * sign > 0) d.adds.push({ date:m.date||"", amt:Math.abs(delta), note:m.note||"" });
    else if(delta * sign < 0) d.pays.push({ date:m.date||"", amt:Math.abs(delta)+(m.type==="repay"?Math.max(0,+m.int||0):0), int:m.type==="repay"?Math.max(0,+m.int||0):0, note:m.note||"" });
  });
  return d;
}
function debtNet(d){ return SyncCore.debtNet(d); }

function normalize(raw){
  raw = raw || {};
  var tx = [];
  (Array.isArray(raw.tx) ? raw.tx : []).forEach(function(x){
    if(!x) return;
    var type = x.type==="income" || x.type==="expense" ? x.type : "";
    var date = typeof x.date==="string" ? x.date.slice(0,10) : "";
    var amt = Math.round(num(x.amt)*100)/100;
    if(!type || !validDate(date) || !(amt>0)) return;
    var row = {
      id: x.id!=null ? x.id : uid(),
      type: type,
      amt: amt,
      cat: cleanStr(x.cat||"Other", 40),
      mode: cleanStr(x.mode||"UPI", 20),
      note: cleanStr(x.note||"", 60),
      date: date
    };
    if(x.rid!=null && x.rid!=="") row.rid = x.rid;
    tx.push(row);
  });

  var budgets = {};
  if(raw.budgets && typeof raw.budgets==="object" && !Array.isArray(raw.budgets)){
    Object.keys(raw.budgets).sort().forEach(function(k){
      var v = num(raw.budgets[k]);
      if(v>0) budgets[k] = v;
    });
  }

  var goals = [];
  (Array.isArray(raw.goals) ? raw.goals : []).forEach(function(g){
    if(!g) return;
    var name = cleanStr(g.name||"", 40).trim();
    var target = num(g.target);
    if(!name || !(target>0)) return;
    goals.push({ id: g.id!=null ? g.id : uid(), name: name, target: target, saved: Math.max(0, num(g.saved)), by: (typeof g.by==="string" && /^\d{4}-\d{2}$/.test(g.by)) ? g.by : "" });
  });

  var rules = [];
  (Array.isArray(raw.rules) ? raw.rules : []).forEach(function(r){
    if(!r) return;
    var type = r.type==="income" || r.type==="expense" ? r.type : "";
    var amt = Math.round(num(r.amt)*100)/100;
    var gen = typeof r.gen==="string" && /^\d{4}-\d{2}$/.test(r.gen) ? r.gen : "";
    if(!type || !(amt>0) || !gen) return;
    rules.push({
      id: r.id!=null ? r.id : uid(),
      type: type,
      amt: amt,
      cat: cleanStr(r.cat||"Other", 40),
      mode: cleanStr(r.mode||"UPI", 20),
      note: cleanStr(r.note||"", 60),
      day: Math.min(31, Math.max(1, parseInt(r.day,10)||1)),
      gen: gen
    });
  });

  var debts = [];
  (Array.isArray(raw.debts) ? raw.debts : []).forEach(function(d){
    if(!d) return;
    var who = cleanStr(d.who||"", 40).trim();
    var amt = num(d.amt);
    if(!who || (!(amt>0) && !(Array.isArray(d.moves) && d.moves.length))) return;
    var pays = [];
    (Array.isArray(d.pays) ? d.pays : []).forEach(function(p){
      if(!p || !(num(p.amt)>0) || typeof p.date!=="string") return;
      pays.push({ date: validDate(p.date.slice(0,10)) ? p.date.slice(0,10) : "", amt: num(p.amt), int: Math.max(0, num(p.int)), note: cleanStr(p.note||"", 60) });
    });
    var adds = [];
    (Array.isArray(d.adds) ? d.adds : []).forEach(function(p){
      if(!p || !(num(p.amt)>0) || typeof p.date!=="string") return;
      adds.push({ date: validDate(p.date.slice(0,10)) ? p.date.slice(0,10) : "", amt: num(p.amt), note: cleanStr(p.note||"", 60) });
    });
    var base = {
      id: d.id!=null ? d.id : uid(),
      kind: d.kind==="lent" ? "lent" : "owe",
      who: who,
      amt: amt,
      rate: Math.max(0, num(d.rate)),
      term: Math.max(0, parseInt(d.term,10)||0),
      emi: Math.max(0, num(d.emi)),
      due: validDate(d.due) ? d.due : "",
      date: validDate(d.date) ? d.date : "",
      note: cleanStr(d.note||"", 60),
      paid: Math.max(0, num(d.paid)),
      pays: pays,
      adds: adds
    };
    var moves = [];
    (Array.isArray(d.moves) ? d.moves : []).forEach(function(m, i){
      if(!m) return;
      var type = ["borrow","lend","repay","receive","opening","earlier","adjust"].indexOf(m.type) > -1 ? m.type : "";
      if(!type) return;
      var mAmt = Math.abs(num(m.amt));
      var delta = num(m.delta);
      if(!(mAmt>0) && Math.abs(delta)>0) mAmt = Math.abs(delta);
      if(!(mAmt>0)) return;
      var row = {
        id: m.id!=null && m.id!=="" ? String(m.id) : "m"+base.id+"-"+i,
        type: type,
        date: typeof m.date==="string" && validDate(m.date.slice(0,10)) ? m.date.slice(0,10) : "",
        amt: Math.round(mAmt*100)/100,
        int: Math.max(0, num(m.int)),
        note: cleanStr(m.note||"", 60),
        delta: 0
      };
      row.delta = (type==="opening"||type==="earlier"||type==="adjust")
        ? Math.round((delta || (base.kind==="lent" ? -row.amt : row.amt))*100)/100
        : SyncCore.debtMoveDelta(row);
      moves.push(row);
    });
    base.moves = moves.length ? moves : SyncCore.legacyDebtMoves(base);
    syncDebt(base);
    debts.push(base);
  });

  var theme = ["light","dark","frost","ocean"].indexOf(raw.theme) > -1 ? raw.theme : "";
  var style = raw.style === "clay" ? "clay" : "glass";
  return {
    tx: tx,
    budgets: budgets,
    goals: goals,
    rules: rules,
    debts: debts,
    cur: LOC[raw.cur] ? raw.cur : "INR",
    theme: theme,
    style: style,
    updatedAt: Math.max(0, num(raw.updatedAt)),
    resetAt: Math.max(0, num(raw.resetAt))
  };
}

function stateKey(s){
  function rows(list){
    return (list||[]).map(function(x){ return JSON.stringify(x); }).sort().join("|");
  }
  var buds = Object.keys(s.budgets||{}).sort().map(function(k){ return k+":"+s.budgets[k]; }).join("|");
  return [rows(s.tx), buds, rows(s.goals), rows(s.rules), rows(s.debts), s.cur, s.theme||"", s.style||"glass", s.resetAt||0].join("#");
}

function dedupeKey(x){ return x && x.rid!=null && x.rid!=="" ? ("r:"+x.rid+":"+x.date) : ("i:"+(x?x.id:"")); }
function unionList(primary, secondary, keyFn){
  var seen = {}, out = [];
  (primary||[]).concat(secondary||[]).forEach(function(item){
    if(!item) return;
    var k = keyFn(item);
    if(seen[k]) return;
    seen[k] = 1;
    out.push(item);
  });
  return out;
}

function saveLocal(){
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch(x){}
}

function isEmptyState(st){ return SyncCore.isEmptyState(st); }
function readBackups(){
  try { var b = JSON.parse(localStorage.getItem(BACKUP_KEY)); return Array.isArray(b) ? b : []; }
  catch(x){ return []; }
}
var lastBackupKey = "";
function backupLocal(reason){
  try {
    var quickKey = S.updatedAt + ":" + stateKey(S);
    if(quickKey === lastBackupKey) return;
    var snap = normalize(S);
    if(isEmptyState(snap)) return; // never let an empty copy push out real backups
    var list = readBackups();
    var key = snap.updatedAt + ":" + stateKey(snap);
    if(list.length && list[0].key === key){ lastBackupKey = quickKey; return; }
    var rotated = SyncCore.rotateBackups(list, { at: Date.now(), reason: reason || "sync", key: key, state: snap }, 5);
    localStorage.setItem(BACKUP_KEY, JSON.stringify(rotated));
    lastBackupKey = quickKey;
  } catch(x){}
}

function saveCloud(opts){
  opts = opts || {};
  if(!currentUser || !db) return false;
  if(!cloudReady){
    // Never write before the first server snapshot: a fresh device's local
    // cache miss must not be treated as "cloud is empty, upload mine".
    syncStatus = "syncing";
    updateSyncBadge();
    return false;
  }
  if(!navigator.onLine){
    syncStatus = "offline";
    updateSyncBadge();
    return false;
  }
  S = normalize(S);
  if(SyncCore.shouldBlockEmptyOverwrite(S, knownRemote, opts.allowEmpty)){
    console.warn("Blocked: empty local state must not overwrite non-empty cloud data.");
    lastSyncError = "Empty data blocked from overwriting cloud";
    syncStatus = "synced";
    updateSyncBadge();
    return false;
  }
  var key = S.updatedAt + ":" + stateKey(S);
  if(key === lastPushedKey){
    syncStatus = "synced";
    updateSyncBadge();
    return true;
  }
  backupLocal("before-sync");
  syncStatus = "syncing";
  updateSyncBadge();
  clearTimeout(cloudSaveTimer);
  var uidAtSave = currentUser.uid;
  var allowEmpty = !!opts.allowEmpty;
  var sendNow = function(){
    if(!currentUser || currentUser.uid !== uidAtSave || !cloudReady) return;
    var payload = normalize(S);
    if(SyncCore.shouldBlockEmptyOverwrite(payload, knownRemote, allowEmpty)){
      console.warn("Blocked empty overwrite at send time.");
      syncStatus = "synced";
      updateSyncBadge();
      return;
    }
    var sentKey = payload.updatedAt + ":" + stateKey(payload);
    db.collection("users").doc(uidAtSave).set({
      state: payload,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true })
    .then(function(){
      lastPushedKey = sentKey;
      knownRemote = payload;
      if(typeof maybeDailyCloudBackup === "function") maybeDailyCloudBackup();
      syncStatus = "synced";
      lastSyncError = "";
      updateSyncBadge();
      if(V.view === "set") render();
    })
    .catch(function(err){
      console.error("Cloud save failed:", err);
      lastPushedKey = "";
      syncStatus = "offline";
      lastSyncError = err ? (err.message || err.code) : "Cloud save failed";
      updateSyncBadge();
      if(V.view === "set") render();
    });
  };
  if(opts.immediate){ sendNow(); }
  else cloudSaveTimer = setTimeout(sendNow, 120);
  return true;
}

function commit(doRender, msg, opts){
  S.updatedAt = Date.now();
  S = normalize(S);
  saveLocal();
  saveCloud(opts);
  if(doRender) render();
  else updateSyncBadge();
  if(msg) toast(msg);
}

function save(){ commit(false); }
function persist(msg, opts){ commit(true, msg, opts); }
function saveSettings(){
  // Theme/currency/style are device preferences: keep updatedAt unchanged
  // and never push, so they cannot win sync or overwrite data.
  var keep = S.updatedAt;
  S = normalize(S);
  S.updatedAt = keep;
  saveLocal();
  updateSyncBadge();
}

function applyTheme(){
  if(S.theme) document.documentElement.setAttribute("data-theme",S.theme);
  else document.documentElement.removeAttribute("data-theme");
  if(S.style && S.style !== "glass") document.documentElement.setAttribute("data-style", S.style);
  else document.documentElement.removeAttribute("data-style");
  var meta = document.querySelector('meta[name="theme-color"]');
  if(meta){
    var bg = getComputedStyle(document.documentElement).getPropertyValue("--b0").trim();
    if(bg) meta.setAttribute("content", bg);
  }
}

function updateSyncBadge(){
  var el = $("#sync-indicator");
  if(!el) return;
  if(!navigator.onLine){
    el.innerHTML = '<span class="sync-dot"></span> Offline (local)';
  } else if(!currentUser){
    el.innerHTML = '<span class="sync-dot"></span> Local only';
  } else if(syncStatus === "syncing"){
    el.innerHTML = '<span class="sync-dot syncing"></span> Syncing...';
  } else if(syncStatus === "timeout"){
    el.innerHTML = '<span class="sync-dot"></span> Sync timed out · saved on this device';
  } else if(syncStatus === "synced"){
    el.innerHTML = '<span class="sync-dot on"></span> Cloud synced';
  } else {
    el.innerHTML = '<span class="sync-dot"></span> Offline';
  }
}

