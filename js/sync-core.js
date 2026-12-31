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

  function r2(n) { return Math.round((+n || 0) * 100) / 100; }

  // Signed debt net: positive = Raj owes the person, negative = person owes Raj.
  // moves[] is canonical; legacy kind/amt/paid are derived for old code/exports.
  function debtMoveDelta(m) {
    if (!m) return 0;
    var amt = Math.abs(+m.amt || 0), intr = Math.max(0, +m.int || 0);
    if (m.type === "borrow") return r2(amt);
    if (m.type === "lend") return r2(-amt);
    if (m.type === "repay") return r2(-Math.max(0, amt - intr));
    if (m.type === "receive") return r2(Math.max(0, amt - intr));
    return r2(+m.delta || 0); // opening / earlier / adjust keep stored sign
  }
  function debtNet(d) {
    d = d || {};
    if (Array.isArray(d.moves) && d.moves.length)
      return r2(d.moves.reduce(function (t, m) { return t + debtMoveDelta(m); }, 0));
    return r2((d.kind === "lent" ? -1 : 1) * ((+d.amt || 0) - (+d.paid || 0)));
  }
  function debtDerived(d) {
    var moves = Array.isArray(d && d.moves) ? d.moves : [];
    var net = debtNet(d), pos = 0, neg = 0;
    moves.forEach(function (m) { var x = debtMoveDelta(m); if (x > 0) pos += x; else neg -= x; });
    if (!moves.length) { if (net > 0) pos = net; else neg = -net; }
    var settled = Math.min(pos, neg);
    var amt = r2(Math.abs(net) + settled);
    return { net: net, left: Math.abs(net), kind: net > 0 ? "owe" : net < 0 ? "lent" : (d && d.kind === "lent" ? "lent" : "owe"), amt: amt, paid: r2(amt - Math.abs(net)) };
  }
  function legacyDebtMoves(d) {
    d = d || {};
    var sign = d.kind === "lent" ? -1 : 1, moves = [], seq = 0;
    function push(type, amt, date, note, intr, delta) {
      amt = r2(Math.abs(+amt || 0)); if (!(amt > 0) && !(Math.abs(+delta || 0) > 0)) return;
      moves.push({ id: "m" + (d.id != null ? d.id : "x") + "-" + (seq++), type: type, date: date || "", amt: amt, int: r2(Math.max(0, +intr || 0)), note: note || "", delta: delta != null ? r2(delta) : debtMoveDelta({ type: type, amt: amt, int: intr }) });
    }
    var adds = Array.isArray(d.adds) ? d.adds : [], pays = Array.isArray(d.pays) ? d.pays : [];
    var sumAdds = adds.reduce(function (t, x) { return t + Math.abs(+x.amt || 0); }, 0);
    var opening = r2((+d.amt || 0) - sumAdds);
    if (opening > 0) push("opening", opening, d.date || "", d.note || "", 0, sign * opening);
    adds.forEach(function (x) { push(sign > 0 ? "borrow" : "lend", x.amt, x.date, x.note, 0); });
    var principal = pays.reduce(function (t, x) { return t + Math.max(0, (+x.amt || 0) - (+x.int || 0)); }, 0);
    var earlier = r2((+d.paid || 0) - principal);
    if (earlier > 0) push("earlier", earlier, "", "Before history tracking", 0, -sign * earlier);
    pays.forEach(function (x) { push(sign > 0 ? "repay" : "receive", x.amt, x.date, x.note, x.int); });
    var target = r2(sign * ((+d.amt || 0) - (+d.paid || 0)));
    var got = r2(moves.reduce(function (t, m) { return t + debtMoveDelta(m); }, 0));
    if (Math.abs(target - got) > 0.004) push("adjust", Math.abs(target - got), "", "Total edited", 0, target - got);
    return moves;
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
    exportReminderDue: exportReminderDue,
    debtMoveDelta: debtMoveDelta,
    debtNet: debtNet,
    debtDerived: debtDerived,
    legacyDebtMoves: legacyDebtMoves
  };
});
