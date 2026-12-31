// Money Tracker — app lock (screen lock only, not data encryption).
// Face ID / fingerprint via WebAuthn platform authenticator when available,
// PIN fallback always. PIN stored only as salted PBKDF2-SHA256 hash.
// Recovery: "Forgot PIN" clears ONLY the lock config (data kept) and is
// gated behind Google re-authentication with the same account that set
// the lock up (ownerUid recorded at setup; setup requires sign-in).
(function (global) {
  "use strict";
  var LOCK_KEY = "ledger.pro.lock.v1";
  var HIDDEN_KEY = "ledger.pro.lock.hiddenAt";
  var RESET_PENDING_KEY = "ledger.pro.lock.resetPending";
  var LOCK_AFTER_MS = 60 * 1000; // lock after 1 minute in background
  var MAX_FAILS = 5, COOLDOWN_MS = 30 * 1000;

  // ---- pure helpers (unit-tested in tests/lock.test.js) ----
  function validatePin(pin) {
    return typeof pin === "string" && /^[0-9]{4,6}$/.test(pin);
  }
  function shouldLock(hiddenAt, now, afterMs) {
    if (!hiddenAt || !now) return false;
    return now - hiddenAt >= (afterMs == null ? LOCK_AFTER_MS : afterMs);
  }
  function canResetLock(cfg, uid) {
    return !!(cfg && cfg.enabled && cfg.ownerUid && uid && cfg.ownerUid === uid);
  }
  function cooldownLeft(cfg, now) {
    if (!cfg || !cfg.cooldownUntil) return 0;
    return Math.max(0, cfg.cooldownUntil - now);
  }
  function b64(buf) {
    var s = "", bytes = new Uint8Array(buf);
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  }
  function unb64(str) {
    var s = atob(str), bytes = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
    return bytes;
  }
  async function hashPin(pin, saltB64) {
    var enc = new TextEncoder();
    var key = await crypto.subtle.importKey("raw", enc.encode(pin), "PBKDF2", false, ["deriveBits"]);
    var bits = await crypto.subtle.deriveBits(
      { name: "PBKDF2", hash: "SHA-256", salt: unb64(saltB64), iterations: 120000 },
      key, 256);
    return b64(bits);
  }
  function newSalt() {
    var a = new Uint8Array(16);
    crypto.getRandomValues(a);
    return b64(a.buffer);
  }
  async function makePinRecord(pin) {
    var salt = newSalt();
    return { salt: salt, hash: await hashPin(pin, salt), algo: "PBKDF2-SHA256-120k" };
  }
  async function verifyPin(pin, rec) {
    if (!rec || !rec.salt || !rec.hash) return false;
    var h = await hashPin(pin, rec.salt);
    // constant-time-ish compare
    if (h.length !== rec.hash.length) return false;
    var diff = 0;
    for (var i = 0; i < h.length; i++) diff |= h.charCodeAt(i) ^ rec.hash.charCodeAt(i);
    return diff === 0;
  }

  var api = {
    LOCK_KEY: LOCK_KEY, LOCK_AFTER_MS: LOCK_AFTER_MS,
    validatePin: validatePin, shouldLock: shouldLock, cooldownLeft: cooldownLeft, canResetLock: canResetLock,
    hashPin: hashPin, makePinRecord: makePinRecord, verifyPin: verifyPin
  };
  if (typeof module !== "undefined" && module.exports) { module.exports = api; return; }
  global.AppLock = api;
  if (typeof document === "undefined") return;

  // ---- browser part ----
  function readCfg() {
    try { return JSON.parse(localStorage.getItem(LOCK_KEY) || "null"); } catch (e) { return null; }
  }
  function writeCfg(cfg) {
    if (cfg) localStorage.setItem(LOCK_KEY, JSON.stringify(cfg));
    else localStorage.removeItem(LOCK_KEY);
  }
  function isEnabled() { var c = readCfg(); return !!(c && c.enabled && c.pin); }
  var locked = false;

  function bioAvailable() {
    return !!(window.PublicKeyCredential && navigator.credentials &&
      PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable);
  }
  async function bioSupported() {
    if (!bioAvailable()) return false;
    try { return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); }
    catch (e) { return false; }
  }
  async function bioRegister() {
    var challenge = new Uint8Array(32); crypto.getRandomValues(challenge);
    var userId = new Uint8Array(16); crypto.getRandomValues(userId);
    var cred = await navigator.credentials.create({ publicKey: {
      challenge: challenge,
      rp: { name: "Money Tracker" },
      user: { id: userId, name: "raj", displayName: "Raj" },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "preferred" },
      timeout: 60000
    }});
    return b64(cred.rawId);
  }
  async function bioUnlock(credIdB64) {
    var challenge = new Uint8Array(32); crypto.getRandomValues(challenge);
    await navigator.credentials.get({ publicKey: {
      challenge: challenge, timeout: 60000, userVerification: "required",
      allowCredentials: [{ type: "public-key", id: unb64(credIdB64), transports: ["internal"] }]
    }});
    return true; // screen lock only: no server to verify assertion against
  }

  function el(html) { var d = document.createElement("div"); d.innerHTML = html; return d.firstElementChild; }
  function overlay() {
    var o = document.getElementById("app-lock");
    if (o) return o;
    o = el('<div id="app-lock" role="dialog" aria-modal="true" aria-label="App locked" style="position:fixed;inset:0;z-index:10000;background:rgba(8,12,24,.97);color:#fff;display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box;touch-action:pan-y;overflow-y:auto"></div>');
    document.body.appendChild(o);
    return o;
  }
  function pinField(id, label) {
    return '<label style="display:block;text-align:left;margin:12px 0 4px;font-weight:600">' + label + '</label>' +
      '<input id="' + id + '" type="password" inputmode="numeric" autocomplete="off" maxlength="6" pattern="[0-9]*" ' +
      'style="width:100%;box-sizing:border-box;font-size:22px;letter-spacing:8px;text-align:center;padding:14px;border-radius:14px;border:1px solid #475569;background:#0f172a;color:#fff">';
  }
  var btn = 'display:block;width:100%;margin-top:14px;padding:14px;border:0;border-radius:14px;font:700 16px system-ui;cursor:pointer';
  function card(inner) {
    return '<div style="width:100%;max-width:360px;text-align:center;font-family:system-ui">' +
      '<div style="font-size:44px">🔒</div><h2 style="margin:8px 0 4px">Money Tracker</h2>' + inner + '</div>';
  }

  function showLock() {
    if (!isEnabled() || locked) return;
    locked = true;
    var cfg = readCfg(), o = overlay();
    o.style.display = "flex";
    o.innerHTML = card(
      '<p style="color:#cbd5e1;margin:4px 0">Enter PIN to unlock</p>' +
      pinField("lock-pin", "PIN") +
      '<p id="lock-err" style="color:#fca5a5;min-height:20px;margin:8px 0 0"></p>' +
      '<button id="lock-go" style="' + btn + ';background:#3b82f6;color:#fff">Unlock</button>' +
      (cfg.bioId ? '<button id="lock-bio" style="' + btn + ';background:#1e293b;color:#fff">Use Face ID / fingerprint</button>' : '') +
      '<button id="lock-forgot" style="' + btn + ';background:transparent;color:#93c5fd">Forgot PIN?</button>');
    var err = o.querySelector("#lock-err"), input = o.querySelector("#lock-pin");
    setTimeout(function () { input.focus(); }, 50);
    async function tryPin() {
      var c = readCfg(), left = cooldownLeft(c, Date.now());
      if (left > 0) { err.textContent = "Too many tries. Wait " + Math.ceil(left / 1000) + "s."; return; }
      if (await verifyPin(input.value, c.pin)) {
        c.fails = 0; c.cooldownUntil = 0; writeCfg(c); unlock();
      } else {
        c.fails = (c.fails || 0) + 1;
        if (c.fails >= MAX_FAILS) { c.cooldownUntil = Date.now() + COOLDOWN_MS; c.fails = 0; }
        writeCfg(c);
        err.textContent = "Wrong PIN.";
        input.value = ""; input.focus();
      }
    }
    o.querySelector("#lock-go").onclick = tryPin;
    input.onkeydown = function (e) { if (e.key === "Enter") tryPin(); };
    var bioBtn = o.querySelector("#lock-bio");
    if (bioBtn) bioBtn.onclick = async function () {
      try { await bioUnlock(readCfg().bioId); unlock(); }
      catch (e) { err.textContent = "Face ID / fingerprint failed. Use PIN."; }
    };
    o.querySelector("#lock-forgot").onclick = function () {
      o.innerHTML = card(
        '<p style="color:#cbd5e1;text-align:left;line-height:1.5">Recovery removes <b>only the lock</b> — your data is not deleted. ' +
        'For safety, sign in again with the <b>same Google account</b> that set this lock up.</p>' +
        '<p id="lock-reset-err" style="color:#fca5a5;min-height:20px;margin:8px 0 0"></p>' +
        '<button id="lock-reset-go" style="' + btn + ';background:#dc2626;color:#fff">Verify with Google &amp; remove lock</button>' +
        '<button id="lock-back" style="' + btn + ';background:#1e293b;color:#fff">Back</button>');
      var rerr = o.querySelector("#lock-reset-err");
      o.querySelector("#lock-back").onclick = function () { locked = false; showLock(); };
      o.querySelector("#lock-reset-go").onclick = async function () {
        var cfg2 = readCfg();
        if (typeof auth === "undefined" || !auth || typeof firebase === "undefined") {
          rerr.textContent = "Google sign-in is not available right now. Check connection and reopen the app.";
          return;
        }
        var provider = new firebase.auth.GoogleAuthProvider();
        provider.setCustomParameters({ prompt: "select_account" });
        try {
          var cred;
          if (auth.currentUser && typeof auth.currentUser.reauthenticateWithPopup === "function") {
            cred = await auth.currentUser.reauthenticateWithPopup(provider);
          } else {
            cred = await auth.signInWithPopup(provider);
          }
          var uid = cred && cred.user && cred.user.uid;
          if (!canResetLock(cfg2, uid)) {
            rerr.textContent = "That Google account is not the one that set this lock up. Lock not removed.";
            return;
          }
          writeCfg(null); unlock();
          if (typeof render === "function") render();
        } catch (e) {
          if (e && (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment")) {
            // Redirect fallback: remember intent for this session only; the
            // returning Google account is checked against ownerUid on load.
            try { sessionStorage.setItem(RESET_PENDING_KEY, "1"); } catch (x) {}
            try {
              if (auth.currentUser && auth.currentUser.reauthenticateWithRedirect) {
                await auth.currentUser.reauthenticateWithRedirect(provider);
              } else {
                await auth.signInWithRedirect(provider);
              }
            } catch (e2) {
              try { sessionStorage.removeItem(RESET_PENDING_KEY); } catch (x) {}
              rerr.textContent = "Google verification failed. Lock not removed.";
            }
          } else if (e && e.code === "auth/user-mismatch") {
            rerr.textContent = "That Google account is not the one that set this lock up. Lock not removed.";
          } else if (e && e.code !== "auth/popup-closed-by-user" && e.code !== "auth/cancelled-popup-request") {
            rerr.textContent = "Google verification failed. Lock not removed.";
          }
        }
      };
    };
    // auto-prompt biometric once, PIN stays available
    if (cfg.bioId && bioBtn) setTimeout(function () { bioBtn.click(); }, 350);
  }
  function unlock() {
    locked = false;
    var o = document.getElementById("app-lock");
    if (o) { o.style.display = "none"; o.innerHTML = ""; }
    try { sessionStorage.removeItem(HIDDEN_KEY); } catch (e) {}
  }

  // ---- Settings UI (called from ui.js settings view) ----
  global.lockSettingsHtml = function () {
    var cfg = readCfg(), on = isEnabled();
    return '<div class="card"><h2>App Lock</h2>' +
      '<p class="mu">Face ID / fingerprint if available, PIN fallback. Locks on open and after 1 minute in background. Screen lock only — data is not encrypted.</p>' +
      '<p class="mu"><b>Status:</b> ' + (on ? 'On' + (cfg.bioId ? ' · Face ID / fingerprint set' : ' · PIN only') : 'Off') + '</p>' +
      '<div class="row wrap">' +
      (on
        ? '<button class="chip" data-lockact="changepin">Change PIN</button>' +
          '<button class="chip" data-lockact="bio">' + (cfg.bioId ? 'Re-set Face ID / fingerprint' : 'Set up Face ID / fingerprint') + '</button>' +
          '<button class="chip dg" data-lockact="off">Turn off lock</button>'
        : '<button class="chip" data-lockact="setup">Turn on app lock</button>') +
      '</div></div>';
  };

  function sheet(inner) {
    var o = overlay(); o.style.display = "flex"; o.innerHTML = card(inner);
    return o;
  }
  function closeSheet() { if (!locked) unlock(); }

  async function setupFlow() {
    if (typeof auth === "undefined" || !auth || !auth.currentUser) {
      var o0 = sheet('<p style="color:#cbd5e1;line-height:1.5">Sign in with Google first (Settings → Sign in), then turn on app lock. ' +
        'This links the lock to your account so only you can reset a forgotten PIN.</p>' +
        '<button id="lcancel" style="' + btn + ';background:#1e293b;color:#fff">OK</button>');
      o0.querySelector("#lcancel").onclick = closeSheet;
      return;
    }
    var o = sheet('<p style="color:#cbd5e1">Set a 4–6 digit PIN. You will need it if Face ID fails.</p>' +
      pinField("lp1", "New PIN") + pinField("lp2", "Confirm PIN") +
      '<p id="lerr" style="color:#fca5a5;min-height:20px"></p>' +
      '<button id="lgo" style="' + btn + ';background:#3b82f6;color:#fff">Save PIN</button>' +
      '<button id="lcancel" style="' + btn + ';background:#1e293b;color:#fff">Cancel</button>');
    o.querySelector("#lcancel").onclick = closeSheet;
    o.querySelector("#lgo").onclick = async function () {
      var p1 = o.querySelector("#lp1").value, p2 = o.querySelector("#lp2").value, err = o.querySelector("#lerr");
      if (!validatePin(p1)) { err.textContent = "PIN must be 4–6 digits."; return; }
      if (p1 !== p2) { err.textContent = "PINs do not match."; return; }
      var cfg = { enabled: true, pin: await makePinRecord(p1), bioId: null, fails: 0, cooldownUntil: 0, ownerUid: auth.currentUser.uid };
      writeCfg(cfg);
      if (await bioSupported()) {
        o.innerHTML = card('<p style="color:#cbd5e1">PIN saved. Set up Face ID / fingerprint also?</p>' +
          '<button id="lbio" style="' + btn + ';background:#3b82f6;color:#fff">Set up Face ID / fingerprint</button>' +
          '<button id="lskip" style="' + btn + ';background:#1e293b;color:#fff">PIN only</button>');
        o.querySelector("#lskip").onclick = function () { closeSheet(); if (typeof render === "function") render(); };
        o.querySelector("#lbio").onclick = async function () {
          try { cfg.bioId = await bioRegister(); writeCfg(cfg); } catch (e) {}
          closeSheet(); if (typeof render === "function") render();
        };
      } else { closeSheet(); if (typeof render === "function") render(); }
    };
  }
  async function requirePin(title, done) {
    var o = sheet('<p style="color:#cbd5e1">' + title + '</p>' + pinField("lpcur", "Current PIN") +
      '<p id="lerr" style="color:#fca5a5;min-height:20px"></p>' +
      '<button id="lgo" style="' + btn + ';background:#3b82f6;color:#fff">Continue</button>' +
      '<button id="lcancel" style="' + btn + ';background:#1e293b;color:#fff">Cancel</button>');
    o.querySelector("#lcancel").onclick = closeSheet;
    o.querySelector("#lgo").onclick = async function () {
      var cfg = readCfg();
      if (await verifyPin(o.querySelector("#lpcur").value, cfg.pin)) done(cfg);
      else o.querySelector("#lerr").textContent = "Wrong PIN.";
    };
  }
  document.addEventListener("click", function (ev) {
    var elx = ev.target.closest && ev.target.closest("[data-lockact]");
    if (!elx) return;
    var a = elx.dataset.lockact;
    if (a === "setup") setupFlow();
    else if (a === "off") requirePin("Enter PIN to turn off app lock.", function () {
      writeCfg(null); closeSheet(); if (typeof render === "function") render();
    });
    else if (a === "changepin") requirePin("Enter current PIN first.", function (cfg) {
      var o = sheet('<p style="color:#cbd5e1">Set new 4–6 digit PIN.</p>' +
        pinField("lp1", "New PIN") + pinField("lp2", "Confirm PIN") +
        '<p id="lerr" style="color:#fca5a5;min-height:20px"></p>' +
        '<button id="lgo" style="' + btn + ';background:#3b82f6;color:#fff">Save new PIN</button>' +
        '<button id="lcancel" style="' + btn + ';background:#1e293b;color:#fff">Cancel</button>');
      o.querySelector("#lcancel").onclick = closeSheet;
      o.querySelector("#lgo").onclick = async function () {
        var p1 = o.querySelector("#lp1").value;
        if (!validatePin(p1)) { o.querySelector("#lerr").textContent = "PIN must be 4–6 digits."; return; }
        if (p1 !== o.querySelector("#lp2").value) { o.querySelector("#lerr").textContent = "PINs do not match."; return; }
        cfg.pin = await makePinRecord(p1); writeCfg(cfg);
        closeSheet(); if (typeof render === "function") render();
      };
    });
    else if (a === "bio") requirePin("Enter PIN to set up Face ID / fingerprint.", async function (cfg) {
      if (!(await bioSupported())) { closeSheet(); alert("Face ID / fingerprint not available on this device/browser. PIN lock still works."); return; }
      try { cfg.bioId = await bioRegister(); writeCfg(cfg); } catch (e) {}
      closeSheet(); if (typeof render === "function") render();
    });
  });

  // ---- lock triggers: on open + after 1 min background ----
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden") {
      try { sessionStorage.setItem(HIDDEN_KEY, String(Date.now())); } catch (e) {}
    } else if (document.visibilityState === "visible") {
      var hiddenAt = 0;
      try { hiddenAt = +sessionStorage.getItem(HIDDEN_KEY) || 0; } catch (e) {}
      if (shouldLock(hiddenAt, Date.now())) showLock();
    }
  });
  window.addEventListener("pagehide", function () {
    try { sessionStorage.setItem(HIDDEN_KEY, String(Date.now())); } catch (e) {}
  });
  // Returning from a Google redirect during Forgot PIN: only the same
  // account that set the lock up may clear it; data is never touched.
  try {
    if (sessionStorage.getItem(RESET_PENDING_KEY) && typeof auth !== "undefined" && auth) {
      var unsubReset = auth.onAuthStateChanged(function (user) {
        if (!user) return;
        if (unsubReset) unsubReset();
        try { sessionStorage.removeItem(RESET_PENDING_KEY); } catch (e) {}
        if (canResetLock(readCfg(), user.uid)) {
          writeCfg(null); unlock();
          if (typeof render === "function") render();
        }
      });
    }
  } catch (e) {}
  showLock(); // lock on open
})(typeof window !== "undefined" ? window : this);
