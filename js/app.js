// Money Tracker — events, gestures, init, service-worker update prompt.
// ==================== EVENT LISTENERS ====================
document.addEventListener("click",function(ev){
  if(!ev.target.closest(".gselect") && !ev.target.closest(".gselect-menu")) closeGSelects();
  var el = ev.target.closest("[data-act],[data-v]");
  if(!el){ if(ev.target.id==="m") closeM(); else if(ev.target.id==="gpop") closeGSelects(); return; }
  
  if(el.dataset.v && !el.dataset.act){
    if(V.view !== el.dataset.v){
      V.view = el.dataset.v;
      render();
      scrollMainToTop();
    }
    return;
  }
  
  var a = el.dataset.act, id = el.dataset.id;
  if(a==="pm"||a==="nm"){ V.month = addM(V.month, a==="pm"?-1:1); render(); }
  else if(a==="today"){ V.month = ym(new Date()); render(); }
  else if(a==="add") txModal();
  else if(a==="quick") quickModal();
  else if(a==="qamt2"){ var qi=$("#qa"); if(qi) qi.value=(parseFloat(qi.value)||0)+(+el.dataset.v); }
  else if(a==="qcat"){ $("#qc").value=el.dataset.v; document.querySelectorAll(".q-cat").forEach(function(b){ b.setAttribute("aria-pressed", b===el); }); }
  else if(a==="qmode"){ $("#qm").value=el.dataset.v; document.querySelectorAll(".q-modes .q-chip").forEach(function(b){ b.setAttribute("aria-pressed", b===el); }); }
  else if(a==="qrepeat"){
    var last=S.tx.filter(function(x){ return x.type==="expense"; }).sort(function(x,y){ return y.date.localeCompare(x.date)||y.id-x.id; })[0];
    if(last){ $("#qa").value=last.amt; $("#qn").value=last.note||"";
      var cb=document.querySelector('.q-cat[data-v="'+CSS.escape(last.cat)+'"]'); if(cb) cb.click(); else $("#qc").value=last.cat;
      var mb=document.querySelector('.q-modes .q-chip[data-v="'+(last.mode||"UPI")+'"]'); if(mb) mb.click();
    }
  }
  else if(a==="edit") txModal(id);
  else if(a==="qamt"){
    haptic("light");
    var inp = $("#fa");
    if(inp) inp.value = (parseFloat(inp.value)||0) + (+el.dataset.v);
  }
  else if(a==="del"){
    haptic("danger");
    var rw = el.closest(".swipe-wrap, .li"); if(rw) rw.classList.add("out");
    setTimeout(function(){
      var idx = S.tx.findIndex(function(x){ return x.id == id; });
      if(idx<0) return;
      var removed = S.tx[idx];
      S.tx.splice(idx,1);
      persist();
      toast("Deleted "+(removed.note||removed.cat), "Undo", function(){
        if(!S.tx.some(function(x){ return x.id == removed.id; })){
          S.tx.splice(Math.min(idx, S.tx.length), 0, removed);
          persist("Restored");
        }
      });
    }, rw ? 220 : 0);
  }
  else if(a==="catchip"){ V.fc = el.dataset.c; render(); }

  else if(a==="slice"){ V.view="tx"; V.ft="expense"; V.fc=el.dataset.c; V.q=""; render(); scrollMainToTop(); }
  else if(a==="trend"){ V.trendMode = el.dataset.m; render(); }
  else if(a==="delr"){ if(confirm("Stop recurring entry?")){ S.rules = S.rules.filter(function(r){ return r.id!=id; }); persist("Rule stopped"); } }
  else if(a==="blim") limModal(el.dataset.c);
  else if(a==="gnew") goalModal();
  else if(a==="gedit") goalModal(id);
  else if(a==="gfund") fundModal(id);
  else if(a==="gdel"){ if(confirm("Delete this goal?")){ S.goals = S.goals.filter(function(g){ return g.id!=id; }); persist(); } }
  else if(a==="dfilter"){ V.debtFilter = (V.debtFilter===el.dataset.f && el.dataset.f!=="all") ? "all" : el.dataset.f; render(); }
  else if(a==="dsettled"){ V.debtSettledOpen=!V.debtSettledOpen; render(); }
  else if(a==="dnew") debtModal();
  else if(a==="dedit") debtModal(id);
  else if(a==="dpay") payModal(id);
  else if(a==="dadd") topupModal(id);
  else if(a==="dhist") historyModal(id);
  else if(a==="dmoveedit") debtMoveModal(id, el.dataset.mid);
  else if(a==="dmovedel"){
    var dd=S.debts.find(function(x){ return x.id==id; });
    if(dd && confirm("Delete this record? Net balance will update.")){
      dd.moves=(dd.moves||[]).filter(function(x){ return String(x.id)!==String(el.dataset.mid); });
      syncDebt(dd); persist("Record deleted — "+debtNetText(dd));
      setTimeout(function(){ historyModal(dd.id); },0);
    }
  }
  else if(a==="ddel"){ if(confirm("Delete this loan entry?")){ S.debts = S.debts.filter(function(x){ return x.id!=id; }); persist(); } }
  else if(a==="close") closeM();
  else if(a==="gsbtn"){
    var gs = el.closest(".gselect"), wasOpen = gs && gs.classList.contains("open");
    if(wasOpen) closeGSelects();
    else openGSelect(gs);
  }
  else if(a==="gsopt"){
    var menu = el.closest(".gselect-menu"), pid = menu && menu.dataset.for, gs = pid && document.getElementById(pid);
    if(gs){
      var val = el.dataset.v;
      if(gs.id === "cat-picker") updateGSelect(gs, catItems($("#m").dataset.t || "expense", val), val);
      else if(gs.id === "mode-picker") updateGSelect(gs, modeItems(), val);
      closeGSelects();
    }
  }
  else if(a==="mtype"){
    var t = el.dataset.t; $("#m").dataset.t = t;
    document.querySelectorAll(".seg button").forEach(function(b){ b.setAttribute("aria-pressed", b===el); });
    updateGSelect($("#cat-picker"), catItems(t));
    closeGSelects();
  }
  else if(a==="theme"){
    var dk = S.theme ? S.theme==="dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    S.theme = dk ? "light" : "dark"; applyTheme(); saveSettings();
  }
  else if(a==="themetoggle"){
    var dk2 = S.theme ? (S.theme==="dark"||S.theme==="ocean") : matchMedia("(prefers-color-scheme: dark)").matches;
    S.theme = dk2 ? "light" : "dark"; applyTheme(); saveSettings(); render();
  }
  else if(a==="styletoggle"){
    S.style = S.style === "clay" ? "glass" : "clay"; applyTheme(); saveSettings(); render();
  }
  else if(a==="setview"){ if(V.view!=="set"){ V.view = "set"; render(); scrollMainToTop(); } }
  else if(a==="login"){ loginGoogle(); }
  else if(a==="logout"){ logoutGoogle(); }
  else if(a==="syncnow"){
    haptic("light");
    toast("Syncing with cloud…");
    syncNowFast();
  }
  else if(a==="restorebackup"){
    var backups = readBackups();
    if(!backups.length){ toast("No local backup on this device"); }
    else {
      var rows = backups.map(function(b, i){
        var st = normalize(b.state);
        return '<div class="row" style="justify-content:space-between;align-items:center;margin:8px 0"><span>'+new Date(b.at).toLocaleString()+'<br><small class="mu">'+st.tx.length+' transactions · '+st.debts.length+' debts</small></span><button class="chip" data-act="restoreidx" data-id="'+i+'">Restore</button></div>';
      }).join("");
      modal("Restore local backup", '<p class="mu">Backups saved on this device before sync. Restoring replaces current data.</p>'+rows, function(){ return false; }, "Close");
    }
  }
  else if(a==="restoreidx"){
    var list = readBackups();
    var pick = list[+id];
    if(pick && confirm("Restore this backup? Current data will be backed up first.")){
      backupLocal("before-restore");
      S = normalize(pick.state);
      S.resetAt = 0;
      mk(); applyTheme(); closeM(); persist("Local backup restored");
    }
  }
  else if(a==="csv"){ exportCSV(); }
  else if(a==="export"){
    modal("Export backup",'<p class="mu">Download the backup file and keep it safe. You can also copy the text.</p><textarea readonly id="ex">'+e(JSON.stringify(S))+'</textarea><div class="row"><button type="button" class="chip" data-act="exportcopy">Copy text</button></div>',function(){
      exportJSONFile();
    },"Download file");
  }
  else if(a==="exportcopy"){
    var ta = $("#ex");
    if(ta){
      if(navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(ta.value).then(function(){ markExported(); toast("Copied to clipboard!"); });
      } else {
        ta.focus(); ta.select(); document.execCommand("copy"); markExported(); toast("Copied to clipboard!");
      }
    }
  }
  else if(a==="import"){
    modal("Import backup",'<p class="mu">Paste an exported backup JSON to restore.</p><textarea id="im"></textarea><p class="err" id="er"></p>',function(){
      try {
        var o = JSON.parse($("#im").value);
        if(!o || typeof o !== "object" || !Array.isArray(o.tx)) throw 0;
        backupLocal("before-import");
        S = normalize(o);
        mk(); applyTheme(); persist("Backup restored");
      } catch(x){ $("#er").textContent = "Invalid backup format."; return false; }
    },"Import");
  }
  else if(a==="reset"){
    modal("Reset everything?",'<p class="mu">This deletes all local and synced records. This cannot be undone.</p>',function(){
      backupLocal("before-reset");
      S = { tx:[], budgets:{}, goals:[], rules:[], debts:[], cur:S.cur, theme:S.theme, style:S.style, updatedAt:Date.now(), resetAt:Date.now() };
      persist("All data cleared", { allowEmpty:true });
    },"Delete all");
  }
});

// Spotlight Hover Effect on Cards, Chart Crosshair & 3D Wallet Tilt
document.addEventListener("pointermove",function(ev){
  var c = ev.target.closest && ev.target.closest(".card,.hero");
  if(c){
    var r = c.getBoundingClientRect();
    c.style.setProperty("--mx", (ev.clientX - r.left) + "px");
    c.style.setProperty("--my", (ev.clientY - r.top) + "px");
  }

  var wc = ev.target.closest && ev.target.closest(".wallet-card");
  if(wc){
    var wr = wc.getBoundingClientRect();
    var px = (ev.clientX - wr.left) / wr.width - 0.5;
    var py = (ev.clientY - wr.top) / wr.height - 0.5;
    wc.style.transform = "perspective(900px) rotateY(" + (px * 14).toFixed(2) + "deg) rotateX(" + (-py * 14).toFixed(2) + "deg) translateY(-3px)";
    wc.style.setProperty("--mx", (ev.clientX - wr.left) + "px");
    wc.style.setProperty("--my", (ev.clientY - wr.top) + "px");
  } else {
    var allW = document.querySelectorAll(".wallet-card");
    if(allW.length && allW[0].style.transform && allW[0].style.transform !== "none"){
      allW.forEach(function(el){ el.style.transform = "perspective(900px) rotateY(0deg) rotateX(0deg) translateY(0)"; });
    }
  }

  var hit = ev.target.closest && ev.target.closest(".chart-hover-hit");
  if(hit){
    trackChart(hit, ev.clientX);
  } else {
    resetChart();
  }
});

function trackChart(hit, clientX){
  var svg = hit.closest("svg");
  if(!svg) return;
  var raw = svg.dataset.info;
  if(!raw) return;
  try {
    var info = JSON.parse(raw);
    var rect = hit.getBoundingClientRect();
    var xRatio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    var hoverDay = Math.round(1 + xRatio * (info.totalDays - 1));
    hoverDay = Math.max(1, Math.min(info.totalDays, hoverDay));
    
    var guide = svg.querySelector(".chart-guide");
    var guideLine = svg.querySelector(".guide-line");
    var guideDot = svg.querySelector(".guide-dot");
    var statusEl = document.getElementById("trend-status");

    var dItem = info.data[hoverDay - 1];
    var hasData = dItem && dItem.total !== null;

    var svgX = 15 + ((hoverDay - 1) / Math.max(1, info.totalDays - 1)) * 270;
    var val = hasData ? dItem.total : 0;
    var svgY = 95 - (val / info.maxY) * 80;

    if(guide && guideLine && guideDot){
      guide.style.display = "block";
      guideLine.setAttribute("x1", svgX);
      guideLine.setAttribute("x2", svgX);
      if(hasData){
        guideDot.style.display = "block";
        guideDot.setAttribute("cx", svgX);
        guideDot.setAttribute("cy", svgY);
      } else {
        guideDot.style.display = "none";
      }
    }

    if(statusEl){
      if(hasData){
        statusEl.innerHTML = '<b>Day '+hoverDay+' ('+ML(V.month,1)+'):</b> '+$m(val)+' spent';
      } else {
        statusEl.innerHTML = '<b>Day '+hoverDay+':</b> Future date';
      }
    }
  } catch(err){}
}

function resetChart(){
  var openGuides = document.querySelectorAll(".chart-guide");
  openGuides.forEach(function(g){ g.style.display = "none"; });
  var statusEl = document.getElementById("trend-status");
  if(statusEl && statusEl.dataset.default){
    statusEl.innerHTML = statusEl.dataset.default;
  }
}

document.addEventListener("input",function(ev){ if(ev.target.id==="q"){ V.q = ev.target.value; $("#txl").innerHTML = txList(); } });
document.addEventListener("change",function(ev){
  var t = ev.target;
  if(t.id==="ft"){ V.ft = t.value; V.fc = "all"; render(); }
  else if(t.id==="fc"){ V.fc = t.value; $("#txl").innerHTML = txList(); }
  else if(t.id==="cur"){ S.cur = t.value; mk(); saveSettings(); render(); }
  else if(t.id==="theme-select"){
    S.theme = t.value;
    applyTheme();
    saveSettings();
    toast("Theme updated!");
  }
  else if(t.id==="style-select"){
    S.style = t.value === "clay" ? "clay" : "glass";
    applyTheme();
    saveSettings();
    toast("Style updated!");
  }
});

document.addEventListener("keydown",function(ev){
  var fi = /INPUT|TEXTAREA|SELECT/.test(ev.target.tagName), mo = !$("#m").hidden;
  if(!mo && !fi && !ev.metaKey && !ev.ctrlKey){
    if(ev.key==="n"||ev.key==="N"){ ev.preventDefault(); txModal(); return; }
    if(ev.key==="ArrowLeft"||ev.key==="ArrowRight"){ V.month = addM(V.month, ev.key==="ArrowLeft"?-1:1); render(); return; }
  }
  if(ev.key==="Escape" && mo){
    if(document.querySelector(".gselect.open")) closeGSelects();
    else closeM();
  }
  else if(ev.key==="Enter" && !$("#m").hidden && ev.target.tagName==="INPUT"){ ev.preventDefault(); var _b=$("#mok"); if(_b) _b.click(); }
});

// ==================== TACTILE GESTURES & TOUCH ENGINE ====================

// 1. Mobile Touch Tracking on SVG Chart
document.addEventListener("touchmove", function(ev){
  var hit = ev.target.closest && ev.target.closest(".chart-hover-hit");
  if(hit){
    var t = ev.touches && ev.touches[0];
    if(t){
      ev.preventDefault();
      trackChart(hit, t.clientX);
    }
  }
}, { passive:false });

document.addEventListener("touchstart", function(ev){
  var hit = ev.target.closest && ev.target.closest(".chart-hover-hit");
  if(hit){
    var t = ev.touches && ev.touches[0];
    if(t) trackChart(hit, t.clientX);
  }
}, { passive:true });

document.addEventListener("touchend", function(ev){
  var hit = ev.target.closest && ev.target.closest(".chart-hover-hit");
  if(hit) resetChart();
}, { passive:true });

// 2. Sliding Tab Picker on Bottom Navigation Dock
var navSliding = false;
function pickNavFromPoint(x, y){
  var el = document.elementFromPoint(x, y);
  var btn = el && el.closest("#nav button[data-v]");
  if(btn && btn.dataset.v && btn.dataset.v !== V.view){
    V.view = btn.dataset.v;
    haptic("light");
    render();
    scrollMainToTop();
  }
}

document.addEventListener("touchstart", function(ev){
  var nav = ev.target.closest && ev.target.closest("#nav");
  if(nav){
    navSliding = true;
    var t = ev.touches && ev.touches[0];
    if(t) pickNavFromPoint(t.clientX, t.clientY);
  }
}, { passive:true });

document.addEventListener("touchmove", function(ev){
  if(navSliding){
    var t = ev.touches && ev.touches[0];
    if(t) pickNavFromPoint(t.clientX, t.clientY);
  }
}, { passive:true });

document.addEventListener("touchend", function(){
  navSliding = false;
}, { passive:true });

// 3. Bottom Sheet Pull-down on Mobile
var sheetDrag = null;
document.addEventListener("touchstart", function(ev){
  var handle = ev.target.closest && ev.target.closest(".sheet-handle, .sheet > h2");
  var sheet = $("#m:not([hidden]) .sheet");
  if(handle && sheet){
    var st = ev.changedTouches && ev.changedTouches[0];
    if(st){
      sheetDrag = { sheet: sheet, startY: st.clientY, dy: 0 };
      sheet.style.transition = "none";
    }
  }
}, { passive:true });

document.addEventListener("touchmove", function(ev){
  if(!sheetDrag) return;
  var t = ev.changedTouches && ev.changedTouches[0];
  if(!t) return;
  var sdy = t.clientY - sheetDrag.startY;
  if(sdy > 0){
    sheetDrag.dy = sdy;
    sheetDrag.sheet.style.transform = "translateY(" + sdy + "px)";
  }
}, { passive:true });

document.addEventListener("touchend", function(){
  if(!sheetDrag) return;
  var s = sheetDrag.sheet;
  var sdy = sheetDrag.dy;
  sheetDrag = null;
  s.style.transition = "transform 0.25s cubic-bezier(0.2, 0.8, 0.2, 1)";
  if(sdy > 75){
    s.style.transform = "translateY(100%)";
    haptic("light");
    setTimeout(closeM, 200);
  } else {
    s.style.transform = "";
  }
}, { passive:true });

// 4. Unified Slide for Month (Touch on mobile, Mouse drag on desktop)
var slideStart = null;
function startSlide(x, y, target){
  if(target.closest && target.closest("input,textarea,select,button,a,#nav,#m,.daily-svg,.li-acts,.wallet-card")){
    slideStart = null;
    return;
  }
  slideStart = { x: x, y: y, dx: 0, dy: 0 };
}
function moveSlide(x, y){
  if(!slideStart) return;
  slideStart.dx = x - slideStart.x;
  slideStart.dy = y - slideStart.y;
}
function endSlide(){
  if(!slideStart) return;
  var dx = slideStart.dx, dy = slideStart.dy;
  slideStart = null;
  if(!$("#m").hidden) return;
  if(["overview","tx","budgets"].indexOf(V.view) < 0) return;
  if(Math.abs(dx) > 65 && Math.abs(dx) > Math.abs(dy) * 1.3){
    haptic("light");
    V.month = addM(V.month, dx > 0 ? -1 : 1);
    render();
  }
}

document.addEventListener("touchstart", function(ev){
  var t = ev.touches && ev.touches[0];
  if(t) startSlide(t.clientX, t.clientY, ev.target);
}, { passive:true });

document.addEventListener("touchmove", function(ev){
  var t = ev.touches && ev.touches[0];
  if(t) moveSlide(t.clientX, t.clientY);
}, { passive:true });

document.addEventListener("touchend", endSlide, { passive:true });

document.addEventListener("mousedown", function(ev){
  if(ev.button === 0) startSlide(ev.clientX, ev.clientY, ev.target);
});
document.addEventListener("mousemove", function(ev){
  if(slideStart) moveSlide(ev.clientX, ev.clientY);
});
document.addEventListener("mouseup", endSlide);

// iOS standalone: dvh/fill-available can report a viewport shorter than the
// physical screen (black band below nav). Pin height to the real screen.
function fixViewportHeight(){
  try{
    var standalone = window.navigator.standalone || (window.matchMedia && matchMedia("(display-mode: standalone)").matches);
    var h = window.innerHeight;
    if(standalone && window.screen && screen.height > h && window.innerWidth <= 820) h = screen.height;
    if(h) document.documentElement.style.setProperty("--app-h", h + "px");
  }catch(x){}
}
fixViewportHeight();
window.addEventListener("resize", fixViewportHeight);
window.addEventListener("orientationchange", function(){ setTimeout(fixViewportHeight, 60); });

// App Startup
S = normalize(S);
mk();
applyTheme();
gen();
saveLocal();
render();
initAuth();

window.addEventListener("online", function(){
  if(currentUser && !cloudReady) fetchServerSnap();
  else if(currentUser) saveCloud();
  else updateSyncBadge();
  if(V.view === "set") render();
});

window.addEventListener("offline", function(){
  syncStatus = "offline";
  updateSyncBadge();
  if(V.view === "set") render();
});

if("serviceWorker" in navigator){
  var swReg = null, updateShown = false;
  function showUpdatePrompt(){
    if(updateShown) return; updateShown = true;
    var bar = document.createElement("div");
    bar.setAttribute("role","alert");
    bar.className="update-bar"; bar.style.cssText = "position:fixed;left:12px;right:92px;bottom:calc(92px + env(safe-area-inset-bottom));z-index:9999;background:#111827;color:#fff;border-radius:14px;padding:12px 14px;display:flex;gap:10px;align-items:center;justify-content:space-between;box-shadow:0 8px 30px rgba(0,0,0,.35);font:600 14px system-ui,sans-serif";
    bar.innerHTML = '<span>Update available</span>';
    var btn = document.createElement("button");
    btn.textContent = "Refresh";
    btn.style.cssText = "background:#fff;color:#111827;border:0;border-radius:10px;padding:8px 14px;font:700 14px system-ui,sans-serif";
    btn.onclick = function(){ location.reload(); };
    var x = document.createElement("button");
    x.textContent = "Later";
    x.style.cssText = "background:transparent;color:#cbd5e1;border:0;padding:8px 4px;font:600 14px system-ui,sans-serif";
    x.onclick = function(){ bar.remove(); updateShown = false; };
    bar.appendChild(btn); bar.appendChild(x);
    document.body.appendChild(bar);
  }
  function checkForUpdate(){ if(swReg) swReg.update().catch(function(){}); }
  navigator.serviceWorker.addEventListener("message", function(e){
    if(e.data && e.data.type === "SW_UPDATED") showUpdatePrompt();
  });
  var hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", function(){
    if(hadController) showUpdatePrompt(); hadController = true;
  });
  window.addEventListener("load", function(){
    // updateViaCache:"none" — always check the server for a new sw.js,
    // never the HTTP cache. This is what lets the existing shortcut update.
    navigator.serviceWorker.register("./sw.js", { scope: "./", updateViaCache: "none" })
      .then(function(reg){
        swReg = reg;
        if(reg.waiting && navigator.serviceWorker.controller) showUpdatePrompt();
        reg.addEventListener("updatefound", function(){
          var nw = reg.installing;
          if(!nw) return;
          nw.addEventListener("statechange", function(){
            if(nw.state === "installed" && navigator.serviceWorker.controller) showUpdatePrompt();
          });
        });
        checkForUpdate();
      }).catch(function(err){
        console.warn("Service worker registration failed:", err);
      });
  });
  // iOS standalone shortcuts resume a frozen page without navigating,
  // so check for updates every time the app comes back to the foreground.
  document.addEventListener("visibilitychange", function(){
    if(document.visibilityState === "visible") checkForUpdate();
  });
  window.addEventListener("focus", checkForUpdate);
  window.addEventListener("online", checkForUpdate);
  setInterval(checkForUpdate, 60 * 60 * 1000);
}

