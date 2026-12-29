// Simulation: fresh empty device meets non-empty cloud.
// Loads the real js/state.js + js/sync.js in a stubbed browser context.
// Run: node tests/empty-device.sim.js
"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..");
const store = {};
let cloudWrites = [];
let backupWrites = [];

const remoteState = {
  tx: [{ id: 1, type: "expense", amt: 190, cat: "Dining and Orders", mode: "UPI", note: "Shashi foods", date: "2026-12-28" }],
  budgets: {}, goals: [], rules: [], debts: [],
  cur: "INR", theme: "", style: "glass", updatedAt: 1000, resetAt: 0
};

const el = () => ({ innerHTML: "", hidden: true, style: {}, dataset: {}, setAttribute() {}, removeAttribute() {}, querySelector: () => null });
const sandbox = {
  console, setTimeout, clearTimeout, setInterval: () => 0, Promise, Date, Math, JSON, Object, Array, String, Number, Intl,
  navigator: { onLine: true },
  localStorage: {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
  },
  document: {
    querySelector: () => el(), querySelectorAll: () => [],
    documentElement: el(), addEventListener() {}, createElement: () => el(), body: el()
  },
  matchMedia: () => ({ matches: false }),
  getComputedStyle: () => ({ getPropertyValue: () => "" }),
  firebase: {
    initializeApp() {},
    auth: Object.assign(() => ({ setPersistence: () => Promise.resolve(), onAuthStateChanged() {}, getRedirectResult: () => Promise.resolve({}) }),
      { Auth: { Persistence: { LOCAL: "local" } }, GoogleAuthProvider: function () {} }),
    firestore: Object.assign(() => dbStub, { FieldValue: { serverTimestamp: () => "ts" } })
  }
};
const dbStub = {
  settings() {}, enablePersistence: () => Promise.resolve(),
  collection: () => ({
    doc: () => ({
      set: (data) => { cloudWrites.push(data); return Promise.resolve(); },
      get: () => Promise.resolve(serverDoc),
      collection: () => ({ doc: (id) => ({ set: (data) => { backupWrites.push({ id, data }); return Promise.resolve(); } }) })
    })
  })
};
sandbox.window = sandbox;
sandbox.self = sandbox;
vm.createContext(sandbox);

for (const f of ["js/sync-core.js", "js/state.js", "js/ui.js", "js/sync.js"]) {
  vm.runInContext(fs.readFileSync(path.join(root, f), "utf8"), sandbox, { filename: f });
}

(async () => {
// Signed in, empty local state (fresh shortcut)
vm.runInContext(`currentUser = { uid: "u1", displayName: "Raj", email: "r@example.com" }; S = normalize({tx:[],budgets:{},goals:[],rules:[],debts:[],updatedAt:999999});`, sandbox);

// 1. Cache-miss snapshot must not write anything
const cacheMiss = { exists: false, metadata: { fromCache: true }, data: () => null };
sandbox.__doc = cacheMiss;
vm.runInContext("consumeSnap(__doc)", sandbox);
assert.strictEqual(cloudWrites.length, 0, "cache miss must not push empty state");
assert.strictEqual(vm.runInContext("cloudReady", sandbox), false, "not ready before server snapshot");

// 2. saveCloud before server snapshot is blocked
assert.strictEqual(vm.runInContext("saveCloud()", sandbox), false);
assert.strictEqual(cloudWrites.length, 0);

// 3. Server snapshot with real data: empty device downloads it
const serverDoc = { exists: true, metadata: { fromCache: false }, data: () => ({ state: remoteState }) };
sandbox.__doc = serverDoc;
vm.runInContext("consumeSnap(__doc)", sandbox);
assert.strictEqual(vm.runInContext("S.tx.length", sandbox), 1, "cloud data downloaded to empty device");
assert.strictEqual(vm.runInContext("S.tx[0].amt", sandbox), 190);
assert.strictEqual(cloudWrites.length, 0, "download must not push back");

// 4. Daily cloud backup written once, non-empty
assert.strictEqual(backupWrites.length, 1, "daily backup written");
assert.strictEqual(backupWrites[0].data.txCount, 1);
await new Promise(r=>setTimeout(r,10)); vm.runInContext("maybeDailyCloudBackup()", sandbox);
assert.strictEqual(backupWrites.length, 1, "daily backup only once per day");

// 5. Now empty local again (simulated wipe): guard blocks overwrite
vm.runInContext(`S = normalize({tx:[],budgets:{},goals:[],rules:[],debts:[],updatedAt:Date.now()});`, sandbox);
assert.strictEqual(vm.runInContext("saveCloud()", sandbox), false, "empty overwrite blocked");
assert.strictEqual(cloudWrites.length, 0);

// 6. Local backup rotation through real backupLocal()
vm.runInContext(`S = normalize(${JSON.stringify(remoteState)}); backupLocal("test");`, sandbox);
const backups = JSON.parse(store["ledger.pro.backups.v1"] || "[]");
assert.ok(backups.length >= 1 && backups[0].state.tx.length === 1, "local backup stored");

console.log("empty-device simulation: all pass");
})().catch(e=>{console.error(e);process.exit(1)});
