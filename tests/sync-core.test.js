// Run: node tests/sync-core.test.js
"use strict";
const assert = require("assert");
const C = require("../js/sync-core.js");

const empty = { tx: [], goals: [], rules: [], debts: [], budgets: {} };
const full = { tx: [{ id: 1, amt: 100 }], goals: [], rules: [], debts: [], budgets: {} };
const debtOnly = { tx: [], goals: [], rules: [], debts: [{ id: 1 }], budgets: {} };

// isEmptyState
assert.strictEqual(C.isEmptyState(empty), true);
assert.strictEqual(C.isEmptyState(full), false);
assert.strictEqual(C.isEmptyState(debtOnly), false);
assert.strictEqual(C.isEmptyState(null), true);
assert.strictEqual(C.isEmptyState({ budgets: { Food: 100 } }), false);

// Empty-overwrite guard: the 2026-12-26 data-loss case
assert.strictEqual(C.shouldBlockEmptyOverwrite(empty, full, false), true, "empty device must not overwrite cloud");
assert.strictEqual(C.shouldBlockEmptyOverwrite(empty, full, true), false, "explicit reset allowed");
assert.strictEqual(C.shouldBlockEmptyOverwrite(full, full, false), false, "normal save allowed");
assert.strictEqual(C.shouldBlockEmptyOverwrite(empty, empty, false), false);
assert.strictEqual(C.shouldBlockEmptyOverwrite(empty, null, false), false, "no known remote yet");

// Cache miss: fresh device, first snapshot from cache, doc not there yet
assert.strictEqual(C.isCacheMiss(true, false), true, "wait for server");
assert.strictEqual(C.isCacheMiss(true, true), false);
assert.strictEqual(C.isCacheMiss(false, false), false, "server confirms absence");

// Backup rotation: cap 5, dedupe, empty never stored
let list = [];
for (let i = 1; i <= 7; i++) list = C.rotateBackups(list, { key: "k" + i, state: full }, 5);
assert.strictEqual(list.length, 5);
assert.strictEqual(list[0].key, "k7");
assert.strictEqual(list[4].key, "k3");
list = C.rotateBackups(list, { key: "k7", state: full }, 5);
assert.strictEqual(list.length, 5, "dedupe same key");
list = C.rotateBackups(list, { key: "empty", state: empty }, 5);
assert.strictEqual(list[0].key, "k7", "empty backup must not push out real ones");

// Daily cloud backup
assert.strictEqual(C.dailyBackupKey(new Date(2026, 11, 28)), "2026-12-28");
assert.strictEqual(C.shouldDailyBackup(full, "", "2026-12-28"), true);
assert.strictEqual(C.shouldDailyBackup(full, "2026-12-28", "2026-12-28"), false, "once per day");
assert.strictEqual(C.shouldDailyBackup(empty, "", "2026-12-28"), false, "never back up empty");

// Export reminder
const now = Date.now();
assert.strictEqual(C.exportReminderDue(0, now), true);
assert.strictEqual(C.exportReminderDue(now - 29 * 864e5, now), false);
assert.strictEqual(C.exportReminderDue(now - 31 * 864e5, now), true);

console.log("sync-core tests: all pass");
