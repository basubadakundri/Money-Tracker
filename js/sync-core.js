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

  // Left-to-spend: cap is budget total if set, else income. perDay spreads
  // what is left over remaining days (incl. today); 0 when over.
  function leftToSpend(cap, spent, daysLeft) {
    cap = +cap || 0; spent = +spent || 0;
    var left = cap - spent;
    var pct = cap > 0 ? Math.round(spent / cap * 100) : 0;
    var perDay = left > 0 && daysLeft > 0 ? left / daysLeft : 0;
    return { cap: cap, spent: spent, left: left, pct: pct, perDay: perDay, over: left < 0 };
  }

  // Most-used expense categories first (recent tie-break), then defaults.
  function frequentCats(tx, defaults, limit) {
    var count = {}, last = {};
    (tx || []).forEach(function (x, i) {
      if (!x || x.type !== "expense" || !x.cat) return;
      count[x.cat] = (count[x.cat] || 0) + 1; last[x.cat] = i;
    });
    var used = Object.keys(count).sort(function (a, b) {
      return count[b] - count[a] || last[b] - last[a];
    });
    var out = used.slice();
    (defaults || []).forEach(function (c) { if (out.indexOf(c) < 0) out.push(c); });
    return out.slice(0, limit || 8);
  }

  // Budget state for one category: ok <80%, near 80-100%, over >100%.
  function budgetStatus(limit, spent) {
    limit = +limit || 0; spent = +spent || 0;
    if (!(limit > 0)) return { state: "none", pct: 0, left: 0 };
    var pct = Math.round(spent / limit * 100);
    return { state: spent > limit ? "over" : pct >= 80 ? "near" : "ok", pct: pct, left: limit - spent };
  }

  // Debt due state vs today (YYYY-MM-DD strings compare correctly).
  function dueStatus(due, today, remaining) {
    if (!due || !(remaining > 0)) return "none";
    if (due < today) return "overdue";
    var d = (Date.parse(due) - Date.parse(today)) / 86400000;
    return d <= 7 ? "soon" : "later";
  }

  // Monthly saving needed to hit a goal by a target month (YYYY-MM).
  // Months left counts the target month; past target = all remaining now.
  function goalMonthly(target, saved, byMonth, thisMonth) {
    var left = Math.max(0, (+target || 0) - (+saved || 0));
    if (!left) return { left: 0, months: 0, perMonth: 0, done: true };
    if (!/^\d{4}-\d{2}$/.test(byMonth || "") || !/^\d{4}-\d{2}$/.test(thisMonth || ""))
      return { left: left, months: 0, perMonth: 0, done: false };
    var months = (+byMonth.slice(0,4) - +thisMonth.slice(0,4)) * 12 +
      (+byMonth.slice(5,7) - +thisMonth.slice(5,7)) + 1;
    if (months < 1) months = 1;
    return { left: left, months: months, perMonth: Math.ceil(left / months), done: false };
  }

  function initials(name) {
    var parts = String(name || "?").trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return "?";
    return (parts[0][0] + (parts.length > 1 ? parts[parts.length-1][0] : "")).toUpperCase();
  }

  return {
    budgetStatus: budgetStatus,
    dueStatus: dueStatus,
    goalMonthly: goalMonthly,
    initials: initials,
    leftToSpend: leftToSpend,
    frequentCats: frequentCats,
    isEmptyState: isEmptyState,
    shouldBlockEmptyOverwrite: shouldBlockEmptyOverwrite,
    isCacheMiss: isCacheMiss,
    rotateBackups: rotateBackups,
    dailyBackupKey: dailyBackupKey,
    shouldDailyBackup: shouldDailyBackup,
    exportReminderDue: exportReminderDue
  };
});
