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
      style: local.style || remote.style || "clay",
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


// Sync watchdog: never spin on "Syncing..." forever. If stuck >10s, try one
// direct server fetch (12s timeout); then show a clear timed-out status.
// Data stays saved on device; nothing is pushed blindly.
var syncWatchdogTimer = null, syncWatchdogTried = false;
function armSyncWatchdog(){
  if(syncWatchdogTimer || syncWatchdogTried) return;
  syncWatchdogTimer = setTimeout(function(){
    syncWatchdogTimer = null;
    if(syncStatus !== "syncing" || !currentUser || !db) return;
    syncWatchdogTried = true;
    fetchServerSnap();
  }, 10000);
}
function clearSyncWatchdog(){ if(syncWatchdogTimer){ clearTimeout(syncWatchdogTimer); syncWatchdogTimer = null; } syncWatchdogTried = false; }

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
  var fetchP = db.collection("users").doc(currentUser.uid).get({ source: "server" });
  var timeoutP = new Promise(function(_, reject){ setTimeout(function(){ reject(new Error("Sync timed out")); }, 12000); });
  return Promise.race([fetchP, timeoutP])
    .then(function(doc){ clearSyncWatchdog(); consumeSnap(doc); return true; })
    .catch(function(err){
      console.error("Server fetch failed:", err);
      lastSyncError = err ? (err.message || err.code) : "Sync failed";
      syncStatus = (err && /timed out/i.test(err.message||"")) ? "timeout" : "offline";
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
