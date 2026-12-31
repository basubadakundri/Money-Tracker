// App lock unit tests: PIN validation, hashing (never plain), 1-min relock, cooldown.
const assert = require("assert");
const L = require("../js/lock.js");
(async () => {
  let n = 0; const ok = (c, m) => { assert(c, m); n++; };
  ok(L.validatePin("1234") && L.validatePin("123456"), "4-6 digit PIN ok");
  ok(!L.validatePin("123") && !L.validatePin("1234567") && !L.validatePin("12a4") && !L.validatePin(""), "bad PIN rejected");
  ok(L.LOCK_AFTER_MS === 60000, "relock after 1 minute");
  ok(!L.shouldLock(1000, 1000 + 59999), "no lock before 1 min background");
  ok(L.shouldLock(1000, 1000 + 60000), "lock at 1 min background");
  ok(!L.shouldLock(0, Date.now()), "no hidden time = no lock");
  ok(L.cooldownLeft({ cooldownUntil: 5000 }, 2000) === 3000, "cooldown left");
  ok(L.cooldownLeft({ cooldownUntil: 1000 }, 2000) === 0, "cooldown over");
  const rec = await L.makePinRecord("2468");
  ok(rec.hash && rec.hash !== "2468" && !JSON.stringify(rec).includes("2468"), "PIN hashed, never plain");
  ok(rec.salt && rec.algo.includes("PBKDF2"), "salted PBKDF2 record");
  ok(await L.verifyPin("2468", rec), "correct PIN verifies");
  ok(!(await L.verifyPin("2469", rec)), "wrong PIN rejected");
  const rec2 = await L.makePinRecord("2468");
  ok(rec2.salt !== rec.salt && rec2.hash !== rec.hash, "unique salt per record");
  ok(L.LOCK_KEY.startsWith("ledger.pro."), "prod storage key, no dev keys");
  ok(L.canResetLock({ enabled: true, ownerUid: "u1" }, "u1"), "same Google account can reset lock");
  ok(!L.canResetLock({ enabled: true, ownerUid: "u1" }, "u2"), "different Google account cannot reset lock");
  ok(!L.canResetLock({ enabled: true }, "u1"), "no owner recorded = no reset");
  ok(!L.canResetLock(null, "u1") && !L.canResetLock({ enabled: true, ownerUid: "u1" }, ""), "missing cfg/uid = no reset");
  console.log("lock.test.js: " + n + "/" + n + " pass");
})().catch(e => { console.error(e); process.exit(1); });
