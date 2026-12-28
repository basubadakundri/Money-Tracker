// Pure sync-safety decisions, shared by the app and Node tests.
// No DOM, no Firebase, no storage access in this file.
(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.SyncCore = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  function isEmptyState(st) {
    st = st || {};
    return !(st.tx && st.tx.length) && !(st.goals && st.goals.length) &&
      !(st.rules && st.rules.length) && !(st.debts && st.debts.length) &&
      !Object.keys(st.budgets || {}).length;
  }

  // Empty local data must never overwrite a known non-empty cloud copy,
  // except for an explicit user reset (allowEmpty).
  function shouldBlockEmptyOverwrite(local, remote, allowEmpty) {
    return !!(!allowEmpty && isEmptyState(local) && remote && !isEmptyState(remote));
  }

  // A first snapshot served from local cache that does not exist yet is a
  // cache miss, not proof the cloud document is absent. Wait for server.
  function isCacheMiss(fromCache, exists) {
    return !!(fromCache && !exists);
  }

  // Newest first, deduped by key, capped. Empty snapshots are never stored,
  // so they cannot push real backups out of the rotation.
  function rotateBackups(list, entry, max) {
    list = Array.isArray(list) ? list.slice() : [];
    if (!entry || isEmptyState(entry.state)) return list.slice(0, max || 5);
    if (list.length && list[0].key === entry.key) return list.slice(0, max || 5);
    list.unshift(entry);
    return list.slice(0, max || 5);
  }

  function dailyBackupKey(date) {
    var d = date || new Date();
    function p(n) { return String(n).padStart(2, "0"); }
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }

  // One cloud snapshot per day, only for signed-in non-empty data.
  function shouldDailyBackup(state, lastKey, todayKey) {
    return !!(!isEmptyState(state) && lastKey !== todayKey);
  }

  // Export reminder: never exported, or last export is 30+ days old.
  function exportReminderDue(lastExportAt, now) {
    if (!lastExportAt) return true;
    return (now - lastExportAt) >= 30 * 24 * 60 * 60 * 1000;
  }

  return {
    isEmptyState: isEmptyState,
    shouldBlockEmptyOverwrite: shouldBlockEmptyOverwrite,
    isCacheMiss: isCacheMiss,
    rotateBackups: rotateBackups,
    dailyBackupKey: dailyBackupKey,
    shouldDailyBackup: shouldDailyBackup,
    exportReminderDue: exportReminderDue
  };
});
