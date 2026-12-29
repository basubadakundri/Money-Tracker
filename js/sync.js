// Money Tracker — Firebase auth + Firestore snapshot sync + daily cloud backup.
// ==================== AUTH & SYNC ENGINE ====================
function safePhoto(url){
  return typeof url==="string" && /^https:\/\/[^\s"'<>]+$/.test(url) ? url : "";
}

function snapData(doc){
  if(!doc) return null;
  if(doc.state) return doc;
  try { return doc.exists && typeof doc.data==="function" ? doc.data() : null; }
  catch(err){ console.error(err); return null; }
}

function consumeSnap(doc){
  var fromCache = !!(doc && doc.metadata && doc.metadata.fromCache);
  var exists = !!(doc && (doc.exists || doc.state));
  if(SyncCore.isCacheMiss(fromCache, exists)){
    // Cache miss on a fresh device: server data may still exist. Wait.
    syncStatus = "syncing";
    updateSyncBadge();
    return;
  }
  var data = snapData(doc);
  if(!data || !data.state){
    if(fromCache){ syncStatus = "syncing"; updateSyncBadge(); return; }
    // Server confirms: no cloud document yet. Safe to create it.
    cloudReady = true;
    knownRemote = null;
    saveCloud();
    syncStatus = currentUser ? "synced" : "offline";
    updateSyncBadge();
    return;
  }
  var remote = normalize(data.state);
  var local = normalize(S);
  if(!fromCache){
    cloudReady = true;
    knownRemote = remote;
  }
  var lt = local.updatedAt, rt = remote.updatedAt;
  var next = local, push = false;
  if(isEmptyState(remote) && !isEmptyState(local) && !(remote.resetAt && remote.resetAt >= lt)){
    // Empty cloud (e.g. wiped by a fresh device) must not erase local data:
    // keep local and restore it to cloud once server-confirmed.
    next = local;
    push = true;
  } else if(isEmptyState(local) && !isEmptyState(remote) && !(local.resetAt && local.resetAt >= rt)){
    // Fresh/empty device downloads cloud data, whatever the timestamps say.
    next = remote;
  } else if(lt > rt){
    next = local;
    push = true;
  } else if(rt > lt){
    next = remote;
  } else if(stateKey(local) === stateKey(remote)){
    S = local;
    if(gen()){
      S.updatedAt = Date.now();
      S = normalize(S);
      saveLocal();
      saveCloud();
      mk(); applyTheme(); render();
    }
    syncStatus = cloudReady ? "synced" : "syncing";
    updateSyncBadge();
    return;
  } else {
    next = normalize({
      tx: unionList(local.tx, remote.tx, dedupeKey),
      budgets: Object.assign({}, remote.budgets, local.budgets),
      goals: unionList(local.goals, remote.goals, function(x){ return "i:"+x.id; }),
      rules: unionList(local.rules, remote.rules, function(x){ return "i:"+x.id; }),
      debts: unionList(local.debts, remote.debts, function(x){ return "i:"+x.id; }),
      cur: local.cur || remote.cur,
      theme: local.theme || remote.theme || "",
      style: local.style || remote.style || "glass",
      updatedAt: Date.now(),
      resetAt: Math.max(local.resetAt || 0, remote.resetAt || 0)
    });
    push = true;
  }
  var prev = stateKey(S);
  if(stateKey(next) !== prev) backupLocal("before-apply-remote");
  S = next;
  if(gen()){
    S.updatedAt = Date.now();
    S = normalize(S);
    push = true;
  }
  saveLocal();
  if(push) saveCloud();
  else if(cloudReady){ syncStatus = "synced"; lastSyncError = ""; maybeDailyCloudBackup(); }
  if(stateKey(S) !== prev){ mk(); applyTheme(); render(); }
  else updateSyncBadge();
}


// Sync watchdog: if status stays "syncing" (listener only delivered cache,
// write ack hung, network stall), do ONE direct server fetch like Sync Now.
// Never blind-push: fetchServerSnap only reads; consumeSnap's existing
// guards decide any push after a server-confirmed snapshot.
var SYNC_WATCHDOG_MS = 9000;
var SYNC_FETCH_TIMEOUT_MS = 12000;
var syncWatchdogTimer = null;
var syncWatchdogBusy = false;
var syncWatchdogTried = false;

function clearSyncWatchdog(){
  if(syncWatchdogTimer){ clearTimeout(syncWatchdogTimer); syncWatchdogTimer = null; }
}
function armSyncWatchdog(){
  if(syncStatus !== "syncing" || !currentUser || !db || !navigator.onLine){
    clearSyncWatchdog();
    if(syncStatus !== "syncing") syncWatchdogTried = false;
    return;
  }
  if(syncWatchdogTimer || syncWatchdogBusy || syncWatchdogTried) return;
  syncWatchdogTimer = setTimeout(runSyncWatchdog, SYNC_WATCHDOG_MS);
}
function runSyncWatchdog(){
  syncWatchdogTimer = null;
  if(syncStatus !== "syncing" || !currentUser || !db) return;
  syncWatchdogTried = true;
  syncWatchdogBusy = true;
  var uidAtFetch = currentUser.uid;
  var timedOut = false;
  var timeout = new Promise(function(resolve){
    setTimeout(function(){ timedOut = true; resolve(false); }, SYNC_FETCH_TIMEOUT_MS);
  });
  Promise.race([fetchServerSnap(), timeout]).then(function(ok){
    syncWatchdogBusy = false;
    if(!currentUser || currentUser.uid !== uidAtFetch) return;
    if(syncStatus === "syncing" || timedOut){
      // Still not settled: stop spinning. Local data is untouched/saved.
      if(syncStatus === "syncing"){
        syncStatus = "timeout";
        lastSyncError = "Sync timed out — data is saved on this device";
        updateSyncBadge();
        if(V.view === "set") render();
      }
    }
    return ok;
  }).catch(function(){
    syncWatchdogBusy = false;
    if(syncStatus === "syncing"){
      syncStatus = "timeout";
      lastSyncError = "Sync timed out — data is saved on this device";
      updateSyncBadge();
    }
  });
}
// Central hook: every status change goes through updateSyncBadge(), so
// arming here covers open/listener/save paths without touching each caller.
var _updateSyncBadgeOrig = updateSyncBadge;
updateSyncBadge = function(){
  _updateSyncBadgeOrig();
  armSyncWatchdog();
};

function syncNowFast(){
  if(!currentUser || !db){ updateSyncBadge(); return Promise.resolve(false); }
  clearTimeout(cloudSaveTimer);
  syncStatus = "syncing"; updateSyncBadge();
  if(!cloudReady) return fetchServerSnap(); // fetch first: never blind-push
  // Ready: push local immediately (no debounce), then confirm from server.
  var pushed = saveCloud({ immediate:true });
  return fetchServerSnap().then(function(ok){
    if(ok && pushed) { syncStatus = "synced"; lastSyncError = ""; updateSyncBadge(); }
    return ok;
  });
}

function fetchServerSnap(){
  if(!currentUser || !db) return Promise.resolve(false);
  backupLocal("before-sync-now");
  syncStatus = "syncing";
  updateSyncBadge();
  return db.collection("users").doc(currentUser.uid).get({ source: "server" })
    .then(function(doc){ consumeSnap(doc); return true; })
    .catch(function(err){
      console.error("Server fetch failed:", err);
      lastSyncError = err ? (err.message || err.code) : "Sync failed";
      syncStatus = "offline";
      updateSyncBadge();
      if(V.view === "set") render();
      return false;
    });
}

function initAuth(){
  if (!auth) return;
  if (window.__authReady) { var _r = window.__authReady; window.__authReady = null; _r.then(initAuth); return; }

  // 1. Capture redirect sign-in result if returning from a mobile redirect
  auth.getRedirectResult().then(function(result){
    if(result && result.user){
      currentUser = result.user;
      lastSyncError = "";
      toast("Signed in as " + (result.user.displayName || result.user.email));
      syncStatus = "syncing";
      updateSyncBadge();
      if(V.view === "set") render();
    }
  }).catch(function(err){
    if(!err || err.code==="auth/no-auth-event") return;
    console.error("Redirect sign-in notice:", err);
    handleAuthError(err);
  });

  // 2. Auth state listener
  auth.onAuthStateChanged(function(user){
    var was = currentUser && currentUser.uid;
    currentUser = user;
    if(was !== (user && user.uid)){ cloudReady = false; knownRemote = null; lastPushedKey = ""; }
    if (user) {
      lastSyncError = "";
      if(was !== user.uid) toast("Signed in as " + (user.displayName || user.email));
      syncStatus = "syncing";
      updateSyncBadge();

      if (unsubSnapshot) unsubSnapshot();
      unsubSnapshot = db.collection("users").doc(user.uid).onSnapshot(function(doc){
        if(doc && doc.metadata && doc.metadata.hasPendingWrites) return; // own write echo
        if(!$("#m").hidden){ queuedSnap = doc; return; }
        lastSyncError = "";
        consumeSnap(doc);
      }, function(err){
        console.error("Firestore sync error:", err);
        lastSyncError = err ? (err.message || err.code) : "Sync error";
        syncStatus = "offline";
        updateSyncBadge();
        if(V.view === "set") render();
      });

    } else {
      if (unsubSnapshot) { unsubSnapshot(); unsubSnapshot = null; }
      queuedSnap = null;
      syncStatus = "offline";
      updateSyncBadge();
      if(was) render();
    }
  });
}

function handleAuthError(err){
  var msg = (err && err.message) ? err.message : "Authentication failed";
  if(err && err.code === "auth/unauthorized-domain"){
    msg = "This domain (" + window.location.hostname + ") is not authorized in Firebase yet. Add it to Firebase Console -> Authentication -> Settings -> Authorized domains.";
  }
  lastSyncError = msg;
  syncStatus = "offline";
  updateSyncBadge();
  if(V.view === "set") render();
  alert("Sign-in notice: " + msg);
}

function loginGoogle(){
  if (!auth) return;
  var provider = new firebase.auth.GoogleAuthProvider();
  // no prompt:"select_account" — one-tap re-login if session ever expires
  lastSyncError = "";

  toast("Opening Google Sign-in…");

  var startSignIn = function(){
  // Attempt Popup first on all platforms (bypasses Mobile Safari third-party redirect storage blocking)
  auth.signInWithPopup(provider).then(function(result){
    if(result && result.user){
      currentUser = result.user;
      lastSyncError = "";
      toast("Signed in as " + (result.user.displayName || result.user.email));
      syncStatus = "syncing";
      updateSyncBadge();
      render();
    }
  }).catch(function(err){
    console.warn("Popup sign-in notice:", err);
    if(err && (err.code === "auth/popup-blocked" || err.code === "auth/operation-not-supported-in-this-environment")){
      toast("Popup blocked, trying redirect…");
      auth.signInWithRedirect(provider).catch(function(rErr){
        console.error("Redirect sign-in failed:", rErr);
        handleAuthError(rErr);
      });
    } else if(err && err.code === "auth/unauthorized-domain"){
      handleAuthError(err);
    } else if(err && err.code !== "auth/popup-closed-by-user"){
      handleAuthError(err);
    }
  });
  };
  if (window.__authReady) window.__authReady.then(startSignIn); else startSignIn();
}

function logoutGoogle(){
  if (!auth) return;
  auth.signOut().then(function(){
    toast("Signed out");
    render();
  });
}


// One dated cloud snapshot per day: users/{uid}/backups/{YYYY-MM-DD}.
// Best-effort only: a failure here (e.g. Firestore rules not yet allowing
// the backups subcollection) must never break normal sync.
var CLOUD_BACKUP_KEY = "ledger.pro.cloudBackupDay.v1";
function maybeDailyCloudBackup(){
  try {
    if(!currentUser || !db || !cloudReady || !navigator.onLine) return;
    var today = SyncCore.dailyBackupKey(new Date());
    var last = "";
    try { last = localStorage.getItem(CLOUD_BACKUP_KEY + ":" + currentUser.uid) || ""; } catch(x){}
    var snap = normalize(S);
    if(!SyncCore.shouldDailyBackup(snap, last, today)) return;
    var uidAtBackup = currentUser.uid;
    db.collection("users").doc(uidAtBackup).collection("backups").doc(today).set({
      state: snap,
      txCount: snap.tx.length,
      debtCount: snap.debts.length,
      backedUpAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true }).then(function(){
      try { localStorage.setItem(CLOUD_BACKUP_KEY + ":" + uidAtBackup, today); } catch(x){}
    }).catch(function(err){
      console.warn("Daily cloud backup skipped:", err ? (err.code || err.message) : err);
    });
  } catch(x){}
}
