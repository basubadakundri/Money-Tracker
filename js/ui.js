// Money Tracker — views, modals, gSelect, Debts ledger UI, export.
var inM = function(m){ return S.tx.filter(function(x){ return x.date && x.date.slice(0,7)===m; }); };
var sum = function(a,t){ return a.filter(function(x){ return x.type===t; }).reduce(function(s,x){ return s+x.amt; },0); };
function spentBy(m){ var o={}; inM(m).forEach(function(x){ if(x.type==="expense") o[x.cat]=(o[x.cat]||0)+x.amt; }); return o; }

function gen(){
  var t = td(), changed = false, have = {};
  S.tx.forEach(function(x){ if(x && x.rid!=null) have[x.rid+"@"+x.date] = 1; });
  S.rules.forEach(function(r){
    if(!r || typeof r.gen!=="string" || !/^\d{4}-\d{2}$/.test(r.gen)) return;
    var guard = 0;
    while(guard++ < 240){
      var m = addM(r.gen, 1);
      if(!/^\d{4}-\d{2}$/.test(m)) break;
      var lastDay = new Date(+m.slice(0,4), +m.slice(5,7), 0).getDate();
      var d = m+"-"+p(Math.min(+r.day||1, lastDay));
      if(d > t) break;
      var k = r.id+"@"+d;
      if(!have[k]){
        S.tx.push({ id:uid()+S.tx.length, type:r.type, amt:r.amt, cat:r.cat, mode:r.mode||"UPI", note:r.note||"", date:d, rid:r.id });
        have[k] = 1;
      }
      if(r.gen !== m) changed = true;
      r.gen = m;
    }
  });
  return changed;
}

var SHORT_CAT={"Groceries and Daily Food":"Groceries","Dining and Orders":"Dining","Fuel and Travel":"Fuel","Family Support":"Family","Family and Gifts":"Gifts","Health and Fitness":"Health","Rent and Bills":"Rent & Bills"};
function shortCat(c){ return SHORT_CAT[c]||c; }
function txRow(x,act){
  var modeTag = x.mode ? ' · '+e(x.mode) : '';
  var actsHtml = act ? (
    '<div class="li-acts">'+
      '<button type="button" class="ib edit-btn" data-act="edit" data-id="'+x.id+'" aria-label="Edit transaction">✎</button>'+
      '<button type="button" class="ib del-btn" data-act="del" data-id="'+x.id+'" aria-label="Delete transaction">✕</button>'+
    '</div>'
  ) : '';
  return '<div class="li" data-id="'+x.id+'">'+
    '<span class="ic '+x.type+'">'+icon(x.type,x.cat)+'</span>'+
    '<div class="mt"><b>'+e(x.note||x.cat)+'</b><small class="tx-sub">'+e(shortCat(x.cat))+modeTag+' · '+fd(x.date)+(x.rid?' · repeats':'')+'</small></div>'+
    '<span class="am '+x.type+'">'+(x.type==="income"?"+":"-")+$m(x.amt)+'</span>'+
    actsHtml+
  '</div>';
}

function bRow(c,l,s){
  var bs = SyncCore.budgetStatus(l,s), pc = l ? s/l : 0;
  var col = bs.state==="over" ? "var(--ex)" : bs.state==="near" ? "var(--wa)" : "var(--in)";
  var st = bs.state==="over" ? 'Over by '+$m(s-l)+' · '+bs.pct+'%'
    : bs.state==="near" ? 'Near limit · '+$m(l-s)+' left · '+bs.pct+'%'
    : $m(l-s)+' left · '+bs.pct+'%';
  return '<div class="bt'+(bs.state==="near"||bs.state==="over"?' bt-warn':'')+'"><div class="li"><span class="ic expense">'+icon("expense",c)+'</span><div class="mt"><b>'+e(c)+'</b><small>'+(l?$m(s)+' of '+$m(l):$m(s)+' spent · no limit')+'</small></div>'+(bs.state==="near"?'<span class="bdg warn">Near limit</span>':bs.state==="over"?'<span class="bdg">Over</span>':'')+'<button class="chip" data-act="blim" data-c="'+e(c)+'">'+(l?"Edit":"Set limit")+'</button></div>'+(l?'<div class="tr" role="progressbar" aria-valuenow="'+Math.min(100,bs.pct)+'" aria-valuemin="0" aria-valuemax="100" aria-label="'+e(c)+' '+bs.pct+'% of limit"><div class="fl" style="width:'+Math.min(100,pc*100)+'%;background:'+col+'"></div></div><small class="st" style="color:'+col+'">'+st+'</small>':'')+'</div>';
}

// ==================== VIEWS ====================
function ord(n){ var s=["th","st","nd","rd"], v=n%100; return n+(s[(v-20)%10]||s[v]||s[0]); }
function vTrend(inc, ex){
  var isDaily = V.trendMode !== "monthly";
  var header = '<div class="trend-header"><h2>Spending Trends</h2><div class="trend-tabs">'+
    '<button type="button" class="trend-tab" data-act="trend" data-m="daily" aria-pressed="'+isDaily+'">Daily Pace</button>'+
    '<button type="button" class="trend-tab" data-act="trend" data-m="monthly" aria-pressed="'+(!isDaily)+'">6 Months</button>'+
  '</div></div>';

  if(!isDaily){
    var ms = [0,1,2,3,4,5].map(function(i){ return addM(V.month,i-5); }), d = ms.map(function(m){ var t=inM(m); return[sum(t,"income"),sum(t,"expense")]; });
    var mx = Math.max.apply(null,[1].concat([].concat.apply([],d)));
    var bars = ms.map(function(m,i){
      var x = i*48+10, h1 = d[i][0]/mx*88, h2 = d[i][1]/mx*88;
      return '<rect x="'+x+'" y="'+(100-h1)+'" width="14" height="'+h1+'" rx="3" fill="var(--in)"><title>Income '+$m(d[i][0])+'</title></rect><rect x="'+(x+17)+'" y="'+(100-h2)+'" width="14" height="'+h2+'" rx="3" fill="var(--ex)"><title>Expenses '+$m(d[i][1])+'</title></rect><text x="'+(x+16)+'" y="114" text-anchor="middle">'+ML(m,1)+'</text>';
    }).join("");
    return '<div class="card">'+header+
      '<svg viewBox="0 0 300 120"><line x1="0" x2="300" y1="100" y2="100" stroke="var(--ln)"/>'+bars+'</svg>'+
      '<div class="lg" style="gap:14px;margin-top:6px"><span><i style="display:inline-block;background:var(--in);width:10px;height:10px;border-radius:3px"></i> Income</span><span><i style="display:inline-block;background:var(--ex);width:10px;height:10px;border-radius:3px"></i> Expenses</span></div></div>';
  }

  // Daily Pace curve
  var yr = +V.month.split("-")[0], mo = +V.month.split("-")[1];
  var totalDays = new Date(yr, mo, 0).getDate();
  var isCurrentMonth = V.month === ym(new Date());
  var todayDay = isCurrentMonth ? Math.min(new Date().getDate(), totalDays) : totalDays;

  var expByDay = {};
  inM(V.month).forEach(function(x){
    if(x.type==="expense"){
      var dayNum = parseInt(x.date.slice(8), 10);
      if(dayNum > 0) expByDay[dayNum] = (expByDay[dayNum]||0) + x.amt;
    }
  });

  var cumSpend = [], runTotal = 0;
  for(var day = 1; day <= totalDays; day++){
    if(day <= todayDay){
      runTotal += (expByDay[day]||0);
      cumSpend.push({ day: day, total: runTotal });
    } else {
      cumSpend.push({ day: day, total: null });
    }
  }

  var tl = 0;
  Object.keys(S.budgets).forEach(function(c){ tl += S.budgets[c]; });
  var benchmark = tl > 0 ? tl : (inc > 0 ? inc : ex);
  var maxY = Math.max(benchmark, ex, 1) * 1.15;

  var getX = function(d){ return 15 + ((d - 1) / Math.max(1, totalDays - 1)) * 270; };
  var getY = function(v){ return 95 - (Math.max(0, v) / maxY) * 80; };

  var pts = cumSpend.filter(function(d){ return d.total !== null; });
  var linePath = "", areaPath = "";
  if(pts.length > 0){
    linePath = "M " + getX(pts[0].day) + " " + getY(pts[0].total);
    areaPath = "M " + getX(pts[0].day) + " 95 L " + getX(pts[0].day) + " " + getY(pts[0].total);
    for(var i = 1; i < pts.length; i++){
      var x0 = getX(pts[i-1].day), y0 = getY(pts[i-1].total);
      var x1 = getX(pts[i].day), y1 = getY(pts[i].total);
      var cx = (x0 + x1) / 2;
      var seg = " C " + cx + " " + y0 + ", " + cx + " " + y1 + ", " + x1 + " " + y1;
      linePath += seg;
      areaPath += seg;
    }
    var last = pts[pts.length - 1];
    areaPath += " L " + getX(last.day) + " 95 Z";
  }

  var benchY = getY(benchmark);
  var benchLine = benchmark > 0 ? '<line x1="15" y1="'+benchY+'" x2="285" y2="'+benchY+'" stroke="var(--mu)" stroke-width="1" stroke-dasharray="4 3" opacity="0.6"/>' : '';

  var statusText = 'Cumulative spend: <b>'+$m(ex)+'</b>' + (tl > 0 ? ' · Budget: <b>'+$m(tl)+'</b>' : '');

  var lastPt = pts.length ? pts[pts.length - 1] : null;
  var endDot = lastPt ? '<circle cx="'+getX(lastPt.day)+'" cy="'+getY(lastPt.total)+'" r="4" fill="var(--ac)" stroke="var(--sf2)" stroke-width="2"/>' : '';

  var dataStr = e(JSON.stringify({ totalDays: totalDays, todayDay: todayDay, maxY: maxY, data: cumSpend, benchmark: benchmark }));

  return '<div class="card">'+header+
    '<div class="trend-status" id="trend-status" data-default="'+e(statusText)+'">'+statusText+'</div>'+
    '<div style="position:relative">'+
      '<svg viewBox="0 0 300 120" class="daily-svg" data-info="'+dataStr+'">'+
        '<defs>'+
          '<linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">'+
            '<stop offset="0%" stop-color="var(--ac)" stop-opacity="0.38"/>'+
            '<stop offset="100%" stop-color="var(--ac)" stop-opacity="0.0"/>'+
          '</linearGradient>'+
        '</defs>'+
        '<line x1="15" x2="285" y1="95" y2="95" stroke="var(--ln)"/>'+
        benchLine+
        (areaPath ? '<path d="'+areaPath+'" fill="url(#areaGrad)"/>' : '')+
        (linePath ? '<path d="'+linePath+'" fill="none" stroke="var(--ac)" stroke-width="2.5" stroke-linecap="round"/>' : '')+
        endDot+
        '<g class="chart-guide" style="display:none">'+
          '<line class="guide-line" x1="0" y1="15" x2="0" y2="95" stroke="var(--ink)" stroke-width="1" stroke-dasharray="2 2" opacity="0.6"/>'+
          '<circle class="guide-dot" cx="0" cy="0" r="4.5" fill="var(--ac)" stroke="#fff" stroke-width="2"/>'+
        '</g>'+
        '<text x="15" y="112" text-anchor="start">1st</text>'+
        '<text x="150" y="112" text-anchor="middle">15th</text>'+
        '<text x="285" y="112" text-anchor="end">'+ord(totalDays)+'</text>'+
         '<text x="15" y="'+(getY(maxY/1.15)+3)+'" text-anchor="start">'+$m(Math.round(maxY/1.15))+'</text>'+'<text x="15" y="'+(getY(maxY/2.3)+3)+'" text-anchor="start">'+$m(Math.round(maxY/2.3))+'</text>'+'<text x="15" y="92" text-anchor="start">'+$m(0)+'</text>'+
        '<rect class="chart-hover-hit" x="15" y="10" width="270" height="90" fill="transparent" style="cursor:crosshair"/>'+
      '</svg>'+
    '</div>'+
    '<div class="lg" style="gap:14px;margin-top:2px">'+
      '<span><i style="display:inline-block;background:var(--ac);width:10px;height:10px;border-radius:3px"></i> Actual Spend</span>'+
      (tl > 0 ? '<span><i style="display:inline-block;border-top:2px dashed var(--mu);width:14px;height:0;vertical-align:middle"></i> Budget Cap</span>' : '')+
    '</div>'+
  '</div>';
}

function vSplit(inc, ex, sp){
  var totals = {};
  CHART_GROUPS.forEach(function(g){ totals[g.key] = 0; });
  Object.keys(sp).forEach(function(c){
    var g = CAT_GROUP_MAP[c] || "Wants";
    totals[g] += sp[c];
  });
  var items = CHART_GROUPS.map(function(g){
    return { key:g.key, label:g.label, color:g.color, cats:g.cats, amt:totals[g.key] };
  });
  var bar = ex > 0
    ? '<div class="split-bar" role="img" aria-label="Spending breakdown across Needs, Wants, Investments, and Charity">' +
      items.filter(function(it){ return it.amt > 0; }).map(function(it){
        var pct = it.amt / ex * 100;
        return '<div class="split-seg" style="width:'+pct.toFixed(2)+'%;background:'+it.color+'" title="'+e(it.label)+': '+$m(it.amt)+' ('+Math.round(pct)+'%)"></div>';
      }).join("") +
      '</div>'
    : '<div class="split-bar split-empty" aria-hidden="true"></div>';
  var tiles = items.map(function(it){
    var share = ex > 0 ? Math.round(it.amt / ex * 100) : 0;
    var incPct = inc > 0 ? Math.round(it.amt / inc * 100) : 0;
    var sub = ex > 0
      ? (share + '% of spend' + (inc > 0 ? ' · ' + incPct + '% of income' : ''))
      : '0% · No spend yet';
    var tip = it.cats.length ? ' title="'+e(it.cats.join(", "))+'"' : '';
    return '<div class="split-item" style="--gc:'+it.color+'"'+tip+'>'+
      '<div class="split-top"><i style="background:'+it.color+'"></i><span>'+e(it.label)+'</span></div>'+
      '<b>'+$m(it.amt)+'</b>'+
      '<small>'+sub+'</small>'+
    '</div>';
  }).join("");
  var headerRight = ex > 0
    ? '<span class="split-cap">Total: <b>'+$m(ex)+'</b></span>'
    : '<span class="split-cap">Preview</span>';
  return '<div class="card split-card">'+
    '<div class="split-head"><h2>Needs, Wants, Investments &amp; Charity</h2>'+headerRight+'</div>'+
    bar+
    '<div class="split-grid">'+tiles+'</div>'+
  '</div>';
}

function vOv(){
  var a = inM(V.month), inc = sum(a,"income"), ex = sum(a,"expense"), sp = spentBy(V.month);
  var cs = Object.keys(sp).sort(function(x,y){ return sp[y]-sp[x]; });
  var rate = inc ? Math.round((inc-ex)/inc*100) : 0, C = 2*Math.PI*40, off = 0;
  var top = cs.slice(0,5), restAmt = cs.slice(5).reduce(function(s,c){ return s+sp[c]; },0);
  var segCats = restAmt>0 ? top.concat(["__other__"]) : cs;
  var segs = segCats.map(function(c,i){
    var amt = c==="__other__" ? restAmt : sp[c], label = c==="__other__" ? "Other" : c;
    var l = ex ? amt/ex*C : 0, gap = Math.max(C-l, 0.01), s = '<circle r="40" cx="60" cy="60" fill="none" stroke="'+COL[i%9]+'" stroke-width="16" stroke-dasharray="'+l+' '+gap+'" stroke-dashoffset="'+(-off)+'"'+(c==="__other__"?'':' data-act="slice" data-c="'+e(c)+'"')+'><title>'+e(label)+': '+$m(amt)+'</title></circle>';
    off += l; return s;
  }).join("");
  var lg = segCats.map(function(c,i){
    var amt = c==="__other__" ? restAmt : sp[c], label = c==="__other__" ? "Other ("+(cs.length-5)+" categories)" : c;
    return '<div class="lg"'+(c==="__other__"?'':' data-act="slice" data-c="'+e(c)+'"')+'><i style="background:'+COL[i%9]+'"></i>'+e(label)+'<b>'+$m(amt)+'</b></div>';
  }).join("");
  var bl = Object.keys(S.budgets).filter(function(c){ return S.budgets[c]>0; }).sort(function(x,y){ return(sp[y]||0)/S.budgets[y]-(sp[x]||0)/S.budgets[x]; }).slice(0,4);
  var rec = a.sort(function(x,y){ return y.date.localeCompare(x.date)||y.id-x.id; }).slice(0,5);

  var budgetCap = Object.keys(S.budgets).reduce(function(t,c){ return t+(S.budgets[c]>0?S.budgets[c]:0); },0);
  var cap = inc>0 ? inc : budgetCap, capLabel = inc>0 ? "income" : "budget";
  var now = new Date(), isCur = V.month===ym(now);
  var totalDays = new Date(+V.month.slice(0,4), +V.month.slice(5,7), 0).getDate();
  var daysLeft = isCur ? totalDays-now.getDate()+1 : (V.month>ym(now) ? totalDays : 0);
  var lts = SyncCore.leftToSpend(cap, ex, daysLeft);
  var todaySpend = isCur ? sum(a.filter(function(x){ return x.date===td(); }),"expense") : 0;
  var heroSub = cap>0
    ? 'Today '+$m(todaySpend)+' · Month '+$m(ex)+' of '+$m(cap)+' '+capLabel
    : 'Today '+$m(todaySpend)+' · Month spent '+$m(ex)+' · add income or a budget';
  var heroBar = cap>0 ? '<div class="hero-bar" role="progressbar" aria-valuenow="'+Math.min(100,lts.pct)+'" aria-valuemin="0" aria-valuemax="100" aria-label="'+lts.pct+'% of '+capLabel+' spent"><i style="width:'+Math.min(100,lts.pct)+'%'+(lts.over?';background:#fecaca':'')+'"></i></div><small class="hero-pace">'+lts.pct+'% spent'+(lts.over?' · over by '+$m(-lts.left):daysLeft>0?' · '+$m(lts.perDay)+'/day for '+daysLeft+' day'+(daysLeft>1?'s':'')+' left':'')+'</small>' : '';
  return '<div class="hero"><small>Left to spend · '+ML(V.month)+'</small><div class="hb" data-n="'+lts.left+'">'+$m(lts.left)+'</div><small class="hero-sub">'+heroSub+'</small>'+heroBar+'<div class="hs"><div>Income<b data-n="'+inc+'">'+$m(inc)+'</b></div><div>Expenses<b data-n="'+ex+'">'+$m(ex)+'</b></div><div>Savings rate<b>'+rate+'%</b></div></div></div>'+
  vSplit(inc, ex, sp)+
  '<div class="g2"><div class="card"><h2>Spending by category</h2>'+(ex?'<div class="dn"><svg viewBox="0 0 120 120"><g transform="rotate(-90 60 60)">'+segs+'</g><text x="60" y="58" text-anchor="middle">Spent</text><text x="60" y="70" text-anchor="middle" style="fill:var(--ink);font-weight:700;font-size:10px">'+$m(ex)+'</text></svg><div>'+lg+'</div></div>':'<p class="empty">No expenses this month.</p>')+'</div>'+
  vTrend(inc, ex)+'</div>'+
  '<div class="g2"><div class="card"><h2>Budget watch</h2>'+(bl.length?bl.map(function(c){ return bRow(c,S.budgets[c],sp[c]||0); }).join(""):'<p class="empty">Set monthly limits in Budgets to see progress here.</p>')+'</div>'+
  '<div class="card"><h2>Recent activity</h2>'+(rec.length?rec.map(function(x){ return txRow(x,1); }).join(""):'<p class="empty">Nothing this month yet.</p>')+'</div></div>';
}

function txList(){
  var q = V.q.toLowerCase().replace(/[₹,\s]+/g,""), a = inM(V.month).filter(function(x){
    if(!(V.ft==="all"||x.type===V.ft) || !(V.fc==="all"||x.cat===V.fc)) return false;
    if(!q) return true;
    var hay = (x.note+" "+x.cat+" "+(x.mode||"")+" "+x.amt+" "+x.amt.toFixed(2)+" "+x.date+" "+fd(x.date)+" "+ML(x.date.slice(0,7))+" "+(+x.date.slice(8))).toLowerCase().replace(/[₹,\s]+/g,"");
    return hay.indexOf(q)>-1;
  }).sort(function(x,y){ return y.date.localeCompare(x.date)||y.id-x.id; });
  var g = "", o = "", dayTot = {};
  a.forEach(function(x){ var t = dayTot[x.date] || (dayTot[x.date]={inc:0,ex:0}); t[x.type==="income"?"inc":"ex"] += x.amt; });
  a.forEach(function(x){ if(x.date!==g){ g=x.date; var t=dayTot[g];
    o+='<div class="gh"><span>'+dl(g)+'</span><span class="gh-tot">'+(t.ex?'-'+$m(t.ex):'')+(t.inc&&t.ex?' · ':'')+(t.inc?'+'+$m(t.inc):'')+'</span></div>'; } o += txRow(x,1); });
  return o || '<p class="empty">No transactions found for this month.</p>';
}

function vTx(){
  var used = {}, monthTx = inM(V.month);
  monthTx.forEach(function(x){ if(V.ft==="all"||x.type===V.ft) used[x.cat]=1; });
  var order = Object.keys(CATS.expense).concat(Object.keys(CATS.income).filter(function(c){ return !CATS.expense[c]; }));
  var all = order.filter(function(c){ return used[c]; }).concat(Object.keys(used).filter(function(c){ return order.indexOf(c)===-1; }).sort());
  if(V.fc!=="all" && all.indexOf(V.fc)===-1) V.fc="all";
  var inc = sum(monthTx,"income"), ex = sum(monthTx,"expense");
  var chips = ['<button type="button" class="cat-chip" data-act="catchip" data-c="all" aria-pressed="'+(V.fc==="all")+'">All</button>']
    .concat(all.map(function(c){ return '<button type="button" class="cat-chip" data-act="catchip" data-c="'+e(c)+'" aria-pressed="'+(V.fc===c)+'">'+icon(V.ft==="income"?"income":"expense",c)+' '+e(c)+'</button>'; })).join("");
  return '<div class="card"><div class="act-head"><div><small>'+ML(V.month)+' total</small><div class="big2">-'+$m(ex)+(inc?' <small>+'+$m(inc)+' income</small>':'')+'</div></div><small class="mu">'+monthTx.length+' entr'+(monthTx.length===1?'y':'ies')+'</small></div>'+
  '<div class="tb"><input id="q" type="search" placeholder="Search note, amount, date…" value="'+e(V.q)+'" aria-label="Search"><select id="ft" aria-label="Type">'+[["all","All types"],["income","Income"],["expense","Expenses"]].map(function(o){ return'<option value="'+o[0]+'"'+(V.ft===o[0]?" selected":"")+'>'+o[1]+'</option>'; }).join("")+'</select></div>'+
  '<div class="cat-chips" role="group" aria-label="Filter by category">'+chips+'</div><div id="txl">'+txList()+'</div></div>'+
  (S.rules.length?'<div class="card"><h2>Recurring</h2>'+S.rules.map(function(r){ return'<div class="li"><span class="ic '+r.type+'">'+icon(r.type,r.cat)+'</span><div class="mt"><b>'+e(r.note||r.cat)+'</b><small>Monthly on day '+r.day+'</small></div><span class="am '+r.type+'">'+$m(r.amt)+'</span><button class="ib" data-act="delr" data-id="'+r.id+'" aria-label="Stop repeating">✕</button></div>'; }).join("")+'</div>':'');
}

function vBu(){
  var sp = spentBy(V.month), tl = 0, ts = 0, rows = Object.keys(CATS.expense).map(function(c){ var l = S.budgets[c]||0, s = sp[c]||0; if(l){ tl+=l; ts+=s; } return bRow(c,l,s); }).join("");
  var warn = Object.keys(CATS.expense).filter(function(c){ var st=SyncCore.budgetStatus(S.budgets[c]||0, sp[c]||0).state; return st==="near"||st==="over"; }).length;
  return '<div class="card"><small>Total budgeted for '+ML(V.month)+(warn?' · <b style="color:var(--wa)">'+warn+' near/over limit</b>':'')+'</small><div class="big2">'+(tl?$m(ts)+' <small>of '+$m(tl)+' spent</small>':'No limits yet')+'</div>'+(tl?'<div class="tr"><div class="fl" style="width:'+Math.min(100,ts/tl*100)+'%;background:'+(ts>tl?"var(--ex)":"var(--ac)")+'"></div></div>':'<small>Set a limit on any category below. Limits repeat every month.</small>')+'</div><div class="card">'+rows+'</div>';
}

function vGo(){
  return S.goals.length ? '<div class="g3">'+S.goals.map(function(g){
    var pc = g.target ? Math.min(100, g.saved/g.target*100) : 0;
    var gm = SyncCore.goalMonthly(g.target, g.saved, g.by, ym(new Date()));
    var gsub = gm.done ? 'Goal reached 🎉' : $m(gm.left)+' to go'+(g.by?' · save '+$m(gm.perMonth)+'/month by '+ML(g.by):'');
    return '<div class="card"><div class="li" style="border:0;padding:0"><span class="ic income">🎯</span><div class="mt"><b>'+e(g.name)+'</b><small>'+Math.round(pc)+'% reached</small></div><button class="ib" data-act="gedit" data-id="'+g.id+'" aria-label="Edit goal">✎</button><button class="ib" data-act="gdel" data-id="'+g.id+'" aria-label="Delete goal">✕</button></div><div class="big2">'+$m(g.saved)+' <small>of '+$m(g.target)+'</small></div><div class="tr"><div class="fl" style="width:'+pc+'%;background:var(--ac)"></div></div><div class="row"><button class="chip" data-act="gfund" data-id="'+g.id+'">+ Add funds</button></div></div>';
  }).join("")+'</div>' : '<div class="card empty">Save for something specific, like an emergency fund or gadgets.<br><button class="btn" style="margin-top:12px" data-act="gnew">Create a goal</button></div>';
}

function rem(d){ return Math.abs(debtNet(d)); }
function debtOwn(d){ var n=debtNet(d); return n>0 || (n===0 && d.kind!=="lent"); }
function debtNetText(d){
  var n=debtNet(d);
  return n>0 ? "You owe "+$m(n) : n<0 ? e(d.who)+" owes you "+$m(-n) : "Settled";
}
function vDe(){
  var ds = S.debts, t = td(), ow = 0, lt = 0;
  ds.forEach(function(d){ var n=debtNet(d); if(n>0) ow+=n; else lt+=-n; });
  var card = function(d){
    syncDebt(d);
    var n=debtNet(d), r=Math.abs(n), pc=d.amt?Math.min(100,d.paid/d.amt*100):0,
        ds2=SyncCore.dueStatus(d.due,t,r), od=ds2==="overdue", own=debtOwn(d);
    return '<div class="wallet-card '+(own?"owe":"lent")+(od?' due-over':ds2==="soon"?' due-soon':'')+'" data-wid="'+d.id+'">'+
      '<div class="wallet-card-header"><div class="wallet-chip-group">'+
        '<div class="emv-chip" aria-hidden="true"></div>'+
        '<svg class="nfc-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M7 6a9 9 0 0 1 0 12"/><path d="M11 8a5 5 0 0 1 0 8"/><path d="M15 10a2 2 0 0 1 0 4"/></svg>'+
        '<span class="avatar" aria-hidden="true">'+e(SyncCore.initials(d.who))+'</span><div><b>'+e(d.who)+'</b><small style="display:block;opacity:0.75;font-size:0.7rem;text-transform:uppercase;letter-spacing:0.06em">'+(n>0?"You owe":n<0?"Owes you":"Settled")+'</small></div>'+
      '</div><div style="display:flex;align-items:center;gap:6px">'+
        (r<=0?'<span class="bdg ok">Settled</span>':od?'<span class="bdg">Overdue</span>':ds2==="soon"?'<span class="bdg warn">Due soon</span>':"")+
        '<button class="ib" data-act="dedit" data-id="'+d.id+'" aria-label="Edit" style="color:inherit">✎</button>'+
        '<button class="ib" data-act="ddel" data-id="'+d.id+'" aria-label="Delete" style="color:inherit">✕</button>'+
      '</div></div>'+
      '<div class="wallet-card-body"><div class="wallet-balance">'+$m(r)+' <small>'+(n>0?"you owe":n<0?"owes you":"settled")+' · net left of '+$m(d.amt)+'</small></div>'+
        '<div class="tr" style="background:rgba(255,255,255,0.18);margin:6px 0 2px"><div class="fl" style="width:'+pc+'%;background:'+(own?"linear-gradient(90deg, #60a5fa, #818cf8)":"linear-gradient(90deg, #34d399, #10b981)")+'"></div></div></div>'+
      '<div class="wallet-card-footer"><div class="wallet-meta">'+
        '<div><span>Rate</span><b>'+(d.rate?d.rate+'% APR':'0%')+'</b></div>'+
        (d.emi?'<div><span>Monthly EMI</span><b>'+$m(d.emi)+'</b></div>':(d.due?'<div><span>Next Due</span><b>'+fd(d.due)+'</b></div>':''))+
        '<div><span>History</span><b>'+(d.moves?d.moves.length:0)+' entries</b></div>'+
        (d.note?'<div style="max-width:110px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"><span>Note</span><b>'+e(d.note)+'</b></div>':'')+
      '</div><div class="wallet-actions">'+
        '<button class="chip" data-act="dhist" data-id="'+d.id+'">History</button>'+
        '<button class="chip" data-act="dadd" data-id="'+d.id+'">+ Add amount</button>'+
        (r>0?'<button class="chip" data-act="dpay" data-id="'+d.id+'">'+(n>0?"Record Payment":"Record Repayment")+'</button>':"")+
      '</div></div></div>';
  };
  var f=V.debtFilter||"all";
  var match=function(d){ return f==="all" || debtOwn(d)===(f==="owe"); };
  var active=ds.filter(function(d){ return match(d)&&rem(d)>0; })
    .sort(function(x,y){ return String(x.due||"9999").localeCompare(String(y.due||"9999")); });
  var settled=ds.filter(function(d){ return match(d)&&rem(d)<=0; });
  var shortCard=function(d){
    return '<div class="debt-settled-row"><span class="avatar" aria-hidden="true">'+e(SyncCore.initials(d.who))+'</span><div class="mt"><b>'+e(d.who)+'</b><small>Settled</small></div>'+
      '<button class="chip" data-act="dhist" data-id="'+d.id+'">History</button>'+
      '<button class="chip" data-act="dadd" data-id="'+d.id+'">+ Add</button>'+
      '<button class="ib" data-act="dedit" data-id="'+d.id+'" aria-label="Edit">✎</button>'+
      '<button class="ib" data-act="ddel" data-id="'+d.id+'" aria-label="Delete">✕</button></div>';
  };
  var sumBtn=function(key,label,val,color){
    return '<button type="button" class="debt-sum'+(f===key?" on":"")+'" data-act="dfilter" data-f="'+key+'" aria-pressed="'+(f===key)+'">'+label+'<b style="color:'+color+'">'+$m(val)+'</b><small>'+(f===key&&key!=="all"?"Tap again for all":key==="all"?"Show all":"Tap to filter")+'</small></button>';
  };
  return '<div class="card"><div class="sm3 debt-sums">'+sumBtn("owe","You owe",ow,"var(--ex)")+sumBtn("lent","Owed to you",lt,"var(--in)")+sumBtn("all","Net / All",lt-ow,"inherit")+'</div><p class="mu" style="margin:10px 0 0">One net balance per person. Tap You owe or Owed to you to filter.</p></div>'+
  (!ds.length ? '<div class="card empty">Track personal loans, udhaar or credit card balances.<br><button class="btn" style="margin-top:12px" data-act="dnew">Add your first entry</button></div>' :
   (active.length?'<div class="g3" style="margin-bottom:18px">'+active.map(card).join("")+'</div>':'<div class="card empty">Nothing active here.</div>')+
   (settled.length?'<div class="card debt-settled"><button type="button" class="debt-settled-head" data-act="dsettled" aria-expanded="'+!!V.debtSettledOpen+'">Settled ('+settled.length+') <span>'+(V.debtSettledOpen?"▲":"▼")+'</span></button>'+(V.debtSettledOpen?settled.map(shortCard).join(""):"")+'</div>':""));
}

function vSe(){
  var authHtml = '';
  if (!auth) {
    authHtml = !navigator.onLine
      ? '<p class="mu">Offline mode — your changes are saved locally on this device and will sync once you are back online.</p>'
      : '<p class="err">Firebase is not configured yet.</p>';
  } else if (currentUser) {
    var statusText = syncStatus === "synced" ? "Cloud synced ✓" : syncStatus === "syncing" ? "Syncing in progress…" : syncStatus === "timeout" ? "Sync timed out — data is saved on this device" : "Offline / Unreachable";
    var dotClass = syncStatus === "synced" ? "on" : syncStatus === "syncing" ? "syncing" : "";
    authHtml = '<div class="user-card">'+
      (safePhoto(currentUser.photoURL) ? '<img src="'+safePhoto(currentUser.photoURL)+'" alt="">' : '<div class="ic income">👤</div>')+
      '<div style="flex:1;min-width:0"><b>'+e(currentUser.displayName||"User")+'</b><small style="display:block">'+e(currentUser.email)+'</small><span style="font-size:0.75rem;margin-top:2px;display:inline-block"><span class="sync-dot '+dotClass+'"></span> '+statusText+'</span></div>'+
      '<button class="chip dg" data-act="logout">Sign out</button>'+
    '</div>'+
    '<div class="row" style="margin-top:10px;gap:10px;align-items:center">'+
      '<button class="btn" data-act="syncnow" style="font-size:0.86rem;padding:8px 18px">☁ Sync Now</button>'+
      (lastSyncError ? '<span class="bdg" style="font-size:0.72rem">'+e(lastSyncError)+'</span>' : '<span class="mu" style="font-size:0.76rem">Connected to Firestore</span>')+
    '</div>'+
    '<p class="mu" style="font-size:0.8rem;margin-top:10px">Your transactions sync securely via Google Cloud Firestore across all your phones and computers.</p>';
  } else {
    authHtml = '<p class="mu">Sign in with Google to sync your transactions across all your mobile and desktop devices.</p>'+
      '<div class="row" style="margin-top:12px"><button class="btn" data-act="login">Sign in with Google</button></div>'+
      (lastSyncError ? '<div style="margin-top:12px;padding:10px 14px;border-radius:14px;background:var(--exs);color:var(--ex);font-size:0.82rem;font-weight:600">'+e(lastSyncError)+'</div>' : '')+
      '<p class="mu" style="font-size:0.76rem;margin-top:12px">Current domain: <code>'+window.location.hostname+'</code></p>';
  }

  return '<div class="card"><h2>Account & Cloud Sync</h2>'+authHtml+'</div>'+
  '<div class="card"><h2>Preferences</h2>'+
    '<label>Currency<select id="cur">'+Object.keys(LOC).map(function(c){ return'<option'+(c===S.cur?" selected":"")+'>'+c+'</option>'; }).join("")+'</select></label>'+
    '<label>Style'+
      '<select id="style-select">'+
        '<option value="glass"'+(S.style!=="clay"?" selected":"")+'>Glassmorphism</option>'+
        '<option value="clay"'+(S.style==="clay"?" selected":"")+'>Claymorphism</option>'+
      '</select>'+
    '</label>'+
    '<label>Appearance / Theme'+
      '<select id="theme-select">'+
        '<option value=""'+(!S.theme?" selected":"")+'>Auto (System Default)</option>'+
        '<option value="light"'+(S.theme==="light"?" selected":"")+'>Light Liquid Glass</option>'+
        '<option value="dark"'+(S.theme==="dark"?" selected":"")+'>Dark Liquid Glass</option>'+
        '<option value="frost"'+(S.theme==="frost"?" selected":"")+'>Nordic Frost (Light)</option>'+
        '<option value="ocean"'+(S.theme==="ocean"?" selected":"")+'>Deep Ocean</option>'+
      '</select>'+
    '</label>'+
  '</div>'+
  (typeof lockSettingsHtml==="function" ? lockSettingsHtml() : '')+
  '<div class="card"><h2>Backup & Export</h2><p class="mu">Download a spreadsheet CSV or export a full JSON backup file.</p>'+exportReminderHtml()+'<div class="row wrap"><button class="chip" data-act="csv">⬇ Export CSV</button><button class="chip" data-act="export">Export JSON</button><button class="chip" data-act="import">Import JSON</button><button class="chip" data-act="restorebackup">Restore local backup</button><button class="chip dg" data-act="reset">Reset all data</button></div></div>';
}


// ==================== HELPERS & MODALS ====================
function haptic(type){
  if(typeof navigator!=="undefined" && navigator.vibrate){
    try {
      if(type==="light") navigator.vibrate(12);
      else if(type==="medium") navigator.vibrate(25);
      else if(type==="danger") navigator.vibrate(45);
      else if(type==="success") navigator.vibrate([15, 30, 25]);
    } catch(e){}
  }
}

function toast(t, actionLabel, actionFn){
  var el = $("#toast"); el.innerHTML = "";
  var span = document.createElement("span"); span.textContent = t; el.appendChild(span);
  if(actionLabel && actionFn){
    var b = document.createElement("button"); b.type = "button"; b.className = "toast-act"; b.textContent = actionLabel;
    b.onclick = function(){ clearTimeout(toast.h); el.classList.remove("on"); actionFn(); };
    el.appendChild(b);
  }
  el.classList.add("on");
  clearTimeout(toast.h); toast.h = setTimeout(function(){ el.classList.remove("on"); }, actionLabel ? 5000 : 1900);
}

function confetti(){
  if(matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for(var i=0; i<40; i++){
    var c = document.createElement("i");
    c.className = "cf";
    c.style.cssText = "left:"+Math.random()*100+"vw;background:"+COL[i%9]+";animation-delay:"+Math.random()*.4+"s";
    document.body.appendChild(c);
    setTimeout(c.remove.bind(c), 2300);
  }
}

function dl(d){
  var y = new Date(); y.setDate(y.getDate()-1);
  return d===td() ? "Today" : d===ym(y)+"-"+p(y.getDate()) ? "Yesterday" : new Date(d+"T00:00:00").toLocaleDateString("en",{weekday:"long",day:"numeric",month:"short"});
}

function post(){
  var k = V.view + V.month, fresh = k !== post.k; post.k = k;
  document.querySelectorAll(".fl").forEach(function(f){
    var w = f.style.width; f.style.width = "0";
    requestAnimationFrame(function(){ requestAnimationFrame(function(){ f.style.width = w; }); });
  });
  if(fresh) document.querySelectorAll("[data-n]").forEach(function(el){
    var n = +el.dataset.n, t0 = performance.now();
    if(!n) return;
    (function st(ts){
      var q = Math.min(1,(ts-t0)/700);
      el.textContent = $m(n*(1-Math.pow(1-q,3)));
      if(q<1) requestAnimationFrame(st);
    })(t0);
  });
  updateSyncBadge();
}

function render(){
  var _lg=document.querySelector(".logo span"); if(_lg) _lg.textContent=curSym();
  var T = { overview:"Overview", tx:"Activity", budgets:"Budgets", goals:"Goals", debts:"Debts", set:"Settings" };
  var mn = ["overview","tx","budgets"].indexOf(V.view) > -1;
  document.querySelectorAll("nav button").forEach(function(b){ b.setAttribute("aria-current", b.dataset.v===V.view?"page":"false"); });
  
  var titleHtml = V.view === "overview"
    ? '<div><h1 style="margin:0;line-height:1.15">Money Tracker</h1><div style="display:flex;align-items:center;gap:8px;margin-top:4px"><span class="mu" style="font-size:0.84rem;font-weight:600;letter-spacing:0.02em">By Raj</span><span class="mu" style="opacity:0.4">•</span><small id="sync-indicator" class="mu" style="cursor:pointer" data-act="setview"></small></div></div>'
    : '<div><h1>'+T[V.view]+'</h1><small id="sync-indicator" class="mu" style="cursor:pointer" data-act="setview"></small></div>';

  var isClay = S.style === "clay";
  var isDark = S.theme ? (S.theme==="dark"||S.theme==="ocean") : (window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches);
  var ovToggles = V.view === "overview"
    ? '<div class="ov-toggles" aria-label="Appearance">'+
        '<button type="button" class="ov-btn" data-act="styletoggle" aria-pressed="'+isClay+'" title="Switch between Glassmorphism and Claymorphism">'+(isClay?'Clay':'Glass')+'</button>'+
        '<button type="button" class="ov-btn ov-btn-ic" data-act="themetoggle" aria-pressed="'+isDark+'" aria-label="'+(isDark?'Switch to light mode':'Switch to dark mode')+'" title="'+(isDark?'Light mode':'Dark mode')+'">'+(isDark?'\u2600':'\u263E')+'</button>'+
      '</div>'
    : '';

  var headStart = V.view === "overview"
    ? '<div class="ov-top-row">'+ titleHtml + ovToggles + '</div>'
    : titleHtml;

  $("#main").innerHTML = '<header>'+
    headStart +
    '<div class="hr">'+
      (mn ? '<div class="mn"><button data-act="pm" aria-label="Previous month">‹</button><span>'+ML(V.month)+'</span><button data-act="nm" aria-label="Next month">›</button></div>'+(V.month!==ym(new Date())?'<button class="chip" data-act="today">Today</button>':'') : '')+
      (V.view==="debts" ? '<button class="btn" data-act="dnew">+ New</button>' : V.view==="goals" ? '<button class="btn" data-act="gnew">+ New goal</button>' : V.view==="set" ? '' : '<button class="btn" data-act="add">+ Add</button>')+
    '</div></header>'+
    ({ overview:vOv, tx:vTx, budgets:vBu, goals:vGo, debts:vDe, set:vSe })[V.view]() +
    (["overview","tx","budgets"].indexOf(V.view)>-1 ? '<button type="button" class="fab" data-act="quick" aria-label="Quick add expense">+</button>' : '');
  post();
}

function modal(t,body,ok,label){
  haptic("medium");
  $("#m").innerHTML = '<div class="sheet" role="dialog" aria-modal="true" aria-label="'+e(t)+'"><div class="sheet-handle" aria-hidden="true"></div><h2>'+t+'</h2>'+body+'<div class="row modal-actions"><button type="button" class="btn ghost" data-act="close">Cancel</button><button type="button" class="btn" id="mok">'+(label||"Save")+'</button></div></div>';
  $("#m").hidden = false;
  $("#mok").onclick = function(){
    var btn = $("#mok");
    if(!btn || btn.disabled) return;
    btn.disabled = true;
    var stay = false;
    try { stay = ok()===false; }
    catch(err){ stay = true; console.error(err); var _er=$("#er"); if(_er) _er.textContent="Could not save. Please check the values and try again."; }
    if(stay) btn.disabled = false;
    else { haptic("success"); closeM(); }
  };
  var f = $("#m input,#m textarea"); if(f) f.focus();
}
function closeM(){
  closeGSelects();
  $("#m").hidden = true;
  var s = $("#m .sheet"); if(s) s.style.transform = "";
  $("#m").innerHTML = "";
  if(queuedSnap){
    var doc = queuedSnap;
    queuedSnap = null;
    consumeSnap(doc);
  }
}
var MODE_ICONS = { UPI:"⚡", Card:"💳", Cash:"💵", Bank:"🏦" };
function catItems(t, sel){
  var list = Object.keys(CATS[t]);
  if(sel && list.indexOf(sel)<0) list = list.concat([sel]);
  return list.map(function(c){ return { val:c, label:c, ico:icon(t,c) }; });
}
function modeItems(){
  return MODES.map(function(m){ return { val:m, label:m, ico:MODE_ICONS[m]||"💳" }; });
}
function gSelectBody(items, sel){
  var cur = items.find(function(it){ return it.val===sel; }) || items[0] || { val:"", label:"", ico:"" };
  return {
    val: cur.val,
    btnHtml: '<span class="gselect-val"><span class="gselect-ico">'+cur.ico+'</span><span class="gselect-txt">'+e(cur.label)+'</span></span><span class="gselect-chev" aria-hidden="true">▾</span>',
    menuHtml: items.map(function(it){
      var on = it.val === cur.val;
      return '<button type="button" class="gselect-opt'+(on?" on":"")+'" role="option" aria-selected="'+on+'" data-act="gsopt" data-v="'+e(it.val)+'">'+
        '<span class="gselect-ico">'+it.ico+'</span><span>'+e(it.label)+'</span>'+
        (on?'<span class="gselect-chk" aria-hidden="true">✓</span>':'')+
      '</button>';
    }).join("")
  };
}
function gSelect(pid, hid, label, items, sel){
  var b = gSelectBody(items, sel);
  return '<div class="field"><span class="field-lbl">'+e(label)+'</span>'+
    '<div class="gselect" id="'+pid+'" data-label="'+e(label)+'">'+
      '<input type="hidden" id="'+hid+'" value="'+e(b.val)+'">'+
      '<button type="button" class="gselect-btn" data-act="gsbtn" aria-haspopup="listbox" aria-expanded="false">'+b.btnHtml+'</button>'+
      '<div class="gselect-tpl" hidden>'+b.menuHtml+'</div>'+
    '</div></div>';
}
function closeGSelects(){
  var pop = $("#gpop");
  if(pop){ pop.hidden = true; pop.innerHTML = ""; }
  document.querySelectorAll(".gselect").forEach(function(gs){
    var btn = gs.querySelector(".gselect-btn");
    if(btn) btn.setAttribute("aria-expanded", "false");
    gs.classList.remove("open");
  });
}
function openGSelect(gs){
  var tpl = gs && gs.querySelector(".gselect-tpl"), btn = gs && gs.querySelector(".gselect-btn"), pop = $("#gpop");
  if(!tpl || !btn || !pop) return;
  closeGSelects();
  pop.innerHTML = '<div class="gselect-menu" role="listbox" aria-label="'+e(gs.dataset.label||"Select")+'" data-for="'+e(gs.id)+'">'+tpl.innerHTML+'</div>';
  pop.hidden = false;
  pop.style.position = "fixed";
  pop.style.inset = "0";
  pop.style.zIndex = "65";
  gs.classList.add("open");
  btn.setAttribute("aria-expanded", "true");
  var menu = pop.querySelector(".gselect-menu"), r = btn.getBoundingClientRect();
  menu.style.position = "fixed";
  var vw = window.innerWidth, vh = window.innerHeight, pad = 14;
  menu.style.maxHeight = (vh - pad * 2) + "px";
  menu.style.minWidth = Math.min(Math.max(r.width, 165), vw - pad * 2) + "px";
  var mr = menu.getBoundingClientRect();
  var left = Math.max(pad, Math.min(vw - mr.width - pad, r.left));
  var top;
  if(r.bottom + 6 + mr.height <= vh - pad) top = r.bottom + 6;
  else if(r.top - 6 - mr.height >= pad) top = r.top - 6 - mr.height;
  else top = Math.max(pad, Math.round((vh - mr.height) / 2));
  menu.style.left = left + "px";
  menu.style.top = top + "px";
  var active = menu.querySelector(".gselect-opt.on");
  if(active && menu.scrollHeight > menu.clientHeight) active.scrollIntoView({ block:"nearest" });
}
function updateGSelect(gs, items, sel){
  if(!gs) return;
  var b = gSelectBody(items, sel);
  var hid = gs.querySelector('input[type="hidden"]'), btn = gs.querySelector(".gselect-btn"), tpl = gs.querySelector(".gselect-tpl");
  if(hid) hid.value = b.val;
  if(btn) btn.innerHTML = b.btnHtml;
  if(tpl) tpl.innerHTML = b.menuHtml;
}

function quickModal(){
  var cats = SyncCore.frequentCats(S.tx, Object.keys(CATS.expense), Object.keys(CATS.expense).length);
  var last = S.tx.filter(function(x){ return x.type==="expense"; }).sort(function(a,b){ return b.date.localeCompare(a.date)||b.id-a.id; })[0];
  var notes = [];
  S.tx.slice().reverse().forEach(function(x){ if(x.type==="expense" && x.note && notes.indexOf(x.note)<0 && notes.length<12) notes.push(x.note); });
  modal("Quick add",
    '<label class="q-amt">Amount<input id="qa" type="number" inputmode="decimal" min="0" step="0.01" placeholder="0"></label>'+
    '<div class="q-chips"><button type="button" class="q-chip" data-act="qamt2" data-v="50">+50</button><button type="button" class="q-chip" data-act="qamt2" data-v="100">+100</button><button type="button" class="q-chip" data-act="qamt2" data-v="500">+500</button>'+(last?'<button type="button" class="q-chip" data-act="qrepeat">↻ Repeat last · '+$m(last.amt)+'</button>':'')+'</div>'+
    '<input type="hidden" id="qc" value="'+e(cats[0]||"Others")+'"><div class="q-grid" role="group" aria-label="Category">'+
    cats.map(function(c,i){ return '<button type="button" class="q-cat" data-act="qcat" data-v="'+e(c)+'" aria-pressed="'+(i===0)+'"><span>'+icon("expense",c)+'</span>'+e(c)+'</button>'; }).join("")+'</div>'+
    '<input type="hidden" id="qm" value="UPI"><div class="q-modes" role="group" aria-label="Mode">'+
    MODES.map(function(m){ return '<button type="button" class="q-chip" data-act="qmode" data-v="'+m+'" aria-pressed="'+(m==="UPI")+'">'+(MODE_ICONS[m]||"")+' '+m+'</button>'; }).join("")+'</div>'+
    '<label>Note<input id="qn" maxlength="60" list="qnotes" placeholder="Eggs, Petrol, Rapido…"></label><datalist id="qnotes">'+notes.map(function(n){ return '<option value="'+e(n)+'">'; }).join("")+'</datalist>'+
    '<label>Date<input id="qd" type="date" value="'+td()+'"></label><p class="err" id="er"></p>',
    function(){
      var amt = parseFloat($("#qa").value), d = $("#qd").value;
      if(!(amt>0) || !isFinite(amt) || !validDate(d)){ $("#er").textContent = "Enter an amount above 0 and a valid date."; return false; }
      S.tx.push({ id:uid(), type:"expense", amt:Math.round(amt*100)/100, cat:$("#qc").value, mode:$("#qm").value, date:d, note:$("#qn").value.trim() });
      V.month = d.slice(0,7);
      persist("Transaction added");
    }, "Add expense");
}

function txModal(id){
  var x = S.tx.find(function(t){ return t.id==id; }) || { type:"expense", date:td(), mode:"UPI" };
  modal(id?"Edit transaction":"Add transaction",
    '<div class="seg"><button data-act="mtype" data-t="expense" aria-pressed="'+(x.type==="expense")+'">Expense</button><button data-act="mtype" data-t="income" aria-pressed="'+(x.type==="income")+'">Income</button></div>'+
    '<label>Amount<input id="fa" type="number" inputmode="decimal" min="0" step="0.01" placeholder="0.00" value="'+(x.amt||"")+'"></label>'+
    '<div class="q-chips"><button type="button" class="q-chip" data-act="qamt" data-v="100">+100</button><button type="button" class="q-chip" data-act="qamt" data-v="500">+500</button><button type="button" class="q-chip" data-act="qamt" data-v="1000">+1,000</button><button type="button" class="q-chip" data-act="qamt" data-v="2000">+2,000</button></div>'+
    '<div class="g2 keep2 gselect-row" style="margin:0;gap:10px">'+
      gSelect("cat-picker", "mc", "Category", catItems(x.type, x.cat), x.cat)+
      gSelect("mode-picker", "mm", "Mode", modeItems(), x.mode||"UPI")+
    '</div>'+
    '<label>Date<input id="fd" type="date" value="'+x.date+'"></label>'+
    '<label>Note<input id="fn" maxlength="60" placeholder="Optional description..." value="'+e(x.note||"")+'"></label>'+
    (id ? '' : '<label class="ck"><input type="checkbox" id="fr"> Repeat every month</label>')+
    '<p class="err" id="er"></p>',
    function(){
      var t = $("#m").dataset.t || x.type, amt = parseFloat($("#fa").value), d = $("#fd").value;
      if(!(amt>0) || !isFinite(amt) || !validDate(d)){ $("#er").textContent = "Enter an amount above 0 and a valid date."; return false; }
      var o = { type:t, amt:Math.round(amt*100)/100, cat:$("#mc").value, mode:$("#mm").value, date:d, note:$("#fn").value.trim() };
      if(id) Object.assign(x,o);
      else {
        o.id = uid();
        if($("#fr") && $("#fr").checked){
          var r = { id:uid(), type:t, amt:o.amt, cat:o.cat, mode:o.mode, note:o.note, day:+d.slice(8), gen:d.slice(0,7) };
          S.rules.push(r); o.rid = r.id;
        }
        S.tx.push(o);
      }
      V.month = d.slice(0,7);
      persist(id?"Changes saved":"Transaction added");
    }
  );
  $("#m").dataset.t = x.type;
}

function limModal(c){
  modal("Monthly limit for "+e(c),'<label>Limit (0 removes it)<input id="fl" type="number" min="0" step="1" value="'+(S.budgets[c]||"")+'"></label><p class="err" id="er"></p>',function(){
    var raw = $("#fl").value.trim(), v = parseFloat(raw);
    if(raw==="" || !isFinite(v) || v<0){ $("#er").textContent = "Enter a limit of 0 or more."; return false; }
    if(v>0) S.budgets[c] = Math.round(v*100)/100;
    else {
      if(S.budgets[c] && !confirm("Remove the monthly limit for "+c+"?")) return false;
      delete S.budgets[c];
    }
    persist();
  });
}

function goalModal(id){
  var g = S.goals.find(function(x){ return x.id==id; }) || {};
  modal(id?"Edit goal":"New goal",
    '<label>Name<input id="gn" maxlength="40" value="'+e(g.name||"")+'" placeholder="e.g. Emergency fund"></label><label>Target amount<input id="gt" type="number" min="1" value="'+(g.target||"")+'"></label><label>Saved so far<input id="gs" type="number" min="0" value="'+(g.saved||0)+'"></label><label>Target month (optional)<input id="gby" type="month" value="'+e(g.by||"")+'"></label><p class="err" id="er"></p>',
    function(){
      var n = $("#gn").value.trim(), t = parseFloat($("#gt").value), sRaw = $("#gs").value.trim(), s = sRaw==="" ? 0 : parseFloat(sRaw);
      if(!n || !(t>0) || !isFinite(t)){ $("#er").textContent = "Add a name and a target above 0."; return false; }
      if(!isFinite(s) || s<0){ $("#er").textContent = "Saved amount cannot be negative."; return false; }
      var by = $("#gby").value; if(by && !/^\d{4}-\d{2}$/.test(by)) by = "";
      if(id){ g.name=n; g.target=t; g.saved=s; g.by=by; } else S.goals.push({ id:uid(), name:n, target:t, saved:s, by:by });
      persist();
    }
  );
}

function fundModal(id){
  var g = S.goals.find(function(x){ return x.id==id; });
  modal("Add funds to "+e(g.name),'<label>Amount<input id="ga" type="number" step="1" placeholder="Use negative number to withdraw"></label><p class="err" id="er"></p>',function(){
    var amt = parseFloat($("#ga").value);
    if(!isFinite(amt) || amt===0){ $("#er").textContent = "Enter an amount (negative to withdraw)."; return false; }
    if(amt<0 && -amt>g.saved){ $("#er").textContent = "You can withdraw at most "+$m(g.saved)+"."; return false; }
    var was = g.saved >= g.target;
    g.saved = Math.round(Math.max(0, g.saved + amt)*100)/100;
    var hit = !was && g.saved >= g.target;
    persist(hit ? "Goal reached 🎉" : "Funds updated");
    if(hit) confetti();
  },"Add");
}

function debtModal(id){
  var existing = S.debts.find(function(x){ return x.id==id; });
  var d = existing || { kind:"owe" };
  if(existing) syncDebt(d);
  var net = existing ? debtNet(d) : 0;
  var kind = existing ? (net<0?"lent":"owe") : d.kind;
  var amount = existing ? Math.abs(net) : (d.amt||"");
  modal(id?"Edit loan":"New loan or lending",
    '<label>Type<select id="dk"><option value="owe"'+(kind==="owe"?" selected":"")+'>I owe (Loan, credit card)</option><option value="lent"'+(kind==="lent"?" selected":"")+'>Owed to me</option></select></label><label>Person or lender<input id="dw" maxlength="40" placeholder="e.g. Home loan, Friend" value="'+e(d.who||"")+'"></label><label>'+(id?"Net amount left":"Amount")+'<input id="da" type="number" min="0" step="0.01" value="'+amount+'"></label>'+(id?'<p class="mu" style="margin:-4px 0 8px">Changing type/amount adds an Adjustment in History. Old entries stay.</p>':'')+'<label>Interest rate, % a year (optional)<input id="dr" type="number" min="0" step="0.01" value="'+(d.rate||"")+'"></label><label>Term in months (optional)<input id="dt" type="number" min="1" value="'+(d.term||"")+'"></label><label>Next due date (optional)<input id="dd" type="date" value="'+(d.due||"")+'"></label><label>Note<input id="dn" maxlength="60" value="'+e(d.note||"")+'"></label><p class="err" id="er"></p>',
    function(){
      var w=$("#dw").value.trim(), a=parseFloat($("#da").value), rt=parseFloat($("#dr").value)||0, n=parseInt($("#dt").value)||0;
      if(!w || !isFinite(a) || a<0 || (!id && !(a>0))){ $("#er").textContent=id?"Add a name and a net amount of 0 or more.":"Add a name and an amount above 0."; return false; }
      if(rt<0 || n<0){ $("#er").textContent="Rate and term cannot be negative."; return false; }
      if($("#dd").value && !validDate($("#dd").value)){ $("#er").textContent="Pick a valid due date."; return false; }
      a=Math.round(a*100)/100;
      var targetNet = $("#dk").value==="lent" ? -a : a;
      var r=rt/1200, emi=n?Math.round((r?a*r*Math.pow(1+r,n)/(Math.pow(1+r,n)-1):a/n)*100)/100:0;
      if(id){
        d.who=w; d.rate=rt; d.term=n; d.emi=emi; d.due=$("#dd").value; d.note=$("#dn").value.trim();
        var diff=Math.round((targetNet-debtNet(d))*100)/100;
        if(Math.abs(diff)>0.004) d.moves.push({ id:"m"+uid(), type:"adjust", date:td(), amt:Math.abs(diff), int:0, note:"Balance edited", delta:diff });
        syncDebt(d);
      } else {
        var nd={ id:uid(), kind:$("#dk").value, who:w, amt:a, rate:rt, term:n, emi:emi, due:$("#dd").value, note:$("#dn").value.trim(), paid:0, pays:[], adds:[],
          moves:[{ id:"m"+uid(), type:"opening", date:td(), amt:a, int:0, note:$("#dn").value.trim(), delta:targetNet }] };
        syncDebt(nd); S.debts.push(nd);
      }
      persist();
    }
  );
}

function payModal(id){
  var d=S.debts.find(function(x){ return x.id==id; }); if(!d) return;
  syncDebt(d);
  var net=debtNet(d), own=net>0, r=Math.abs(net), ii=own&&d.rate?Math.round(r*d.rate/1200*100)/100:0;
  modal(own?"Record payment":"Record repayment",
    '<p class="mu" style="margin:0 0 10px">'+debtNetText(d)+'.</p>'+
    '<label>Amount '+(own?"paid":"received")+'<input id="pa" type="number" min="0" step="0.01" value="'+(own&&d.emi?Math.min(d.emi,Math.round((r+ii)*100)/100):"")+'"></label>'+
    (own?'<label>Of which interest<input id="pi" type="number" min="0" step="0.01" value="'+ii+'"></label>':'')+
    '<label>Date<input id="pd" type="date" value="'+td()+'"></label><label>Note (optional)<input id="pn" maxlength="60" placeholder="e.g. UPI"></label><p class="err" id="er"></p>',
    function(){
      var a=parseFloat($("#pa").value), i=own?(parseFloat($("#pi").value)||0):0, dt=$("#pd").value;
      if(!(a>0)||!isFinite(a)||i<0||i>a||!validDate(dt)){ $("#er").textContent="Enter an amount above 0 and a valid date."; return false; }
      a=Math.round(a*100)/100; i=Math.round(i*100)/100;
      d.moves.push({ id:"m"+uid(), type:own?"repay":"receive", date:dt, amt:a, int:i, note:$("#pn").value.trim(), delta:0 });
      syncDebt(d);
      if(i>0) S.tx.push({ id:uid(), type:"expense", cat:"Interest", amt:i, date:dt, note:"Interest · "+d.who });
      if(own&&d.emi&&d.due&&debtNet(d)>0){ var nm=addM(d.due.slice(0,7),1), ld=new Date(+nm.slice(0,4),+nm.slice(5,7),0).getDate(); d.due=nm+"-"+p(Math.min(+d.due.slice(8),ld)); }
      var sd=debtNet(d)===0;
      persist(sd?"Fully settled 🎉":"Payment recorded — "+debtNetText(d));
      if(sd) confetti();
    }
  );
}

function topupModal(id){
  var d=S.debts.find(function(x){ return x.id==id; }); if(!d) return;
  syncDebt(d);
  var net=debtNet(d);
  modal("Add amount — "+e(d.who),
    '<p class="mu" style="margin:0 0 10px">Now: <b>'+debtNetText(d)+'</b>. Add money either way — net updates automatically.</p>'+
    '<label>Who took the money?<select id="tdir"><option value="borrow"'+(net>=0?" selected":"")+'>I took from '+e(d.who)+'</option><option value="lend"'+(net<0?" selected":"")+'>'+e(d.who)+' took from me</option></select></label>'+
    '<label>Amount<input id="ta" type="number" min="1" step="0.01" placeholder="e.g. 500"></label>'+
    '<label>Date<input id="td2" type="date" value="'+td()+'"></label>'+
    '<label>Note (optional)<input id="tn" maxlength="60" placeholder="e.g. For groceries"></label><p class="err" id="er"></p>',
    function(){
      var a=parseFloat($("#ta").value), dt=$("#td2").value;
      if(!(a>0)||!isFinite(a)||!validDate(dt)){ $("#er").textContent="Enter an amount above 0 and a valid date."; return false; }
      a=Math.round(a*100)/100;
      d.moves.push({ id:"m"+uid(), type:$("#tdir").value, date:dt, amt:a, int:0, note:$("#tn").value.trim(), delta:0 });
      syncDebt(d);
      if(d.emi&&d.term&&debtNet(d)>0){ var r2=d.rate/1200, bal=debtNet(d); d.emi=Math.round((r2?bal*r2*Math.pow(1+r2,d.term)/(Math.pow(1+r2,d.term)-1):bal/d.term)*100)/100; }
      persist("Amount added — "+debtNetText(d));
    }, "Add amount");
}

function debtMoveLabel(d,m){
  if(m.type==="borrow") return "I took";
  if(m.type==="lend") return d.who+" took";
  if(m.type==="repay") return "I paid back";
  if(m.type==="receive") return d.who+" paid back";
  if(m.type==="opening") return SyncCore.debtMoveDelta(m)>=0?"Borrowed":"Lent";
  if(m.type==="earlier") return SyncCore.debtMoveDelta(m)>=0?"Earlier received":"Earlier repaid";
  return "Adjustment";
}
function debtLedger(d){
  syncDebt(d);
  var rows=(d.moves||[]).map(function(m,i){
    return { id:m.id, type:m.type, date:m.date||"", label:debtMoveLabel(d,m),
      note:(m.note||"")+(+m.int>0?((m.note?" · ":"")+"incl. interest "+$m(m.int)):""),
      delta:SyncCore.debtMoveDelta(m), seq:i };
  });
  rows.sort(function(a,b){
    if(!a.date&&!b.date) return a.seq-b.seq;
    if(!a.date) return -1;
    if(!b.date) return 1;
    return a.date<b.date?-1:a.date>b.date?1:a.seq-b.seq;
  });
  var bal=0;
  rows.forEach(function(x){ bal=Math.round((bal+x.delta)*100)/100; x.balance=bal; });
  return rows;
}
function debtBalanceText(d,bal){
  return bal>0?"You owe "+$m(bal):bal<0?e(d.who)+" owes you "+$m(-bal):"Settled";
}
function historyModal(id){
  var d=S.debts.find(function(x){ return x.id==id; }); if(!d) return;
  syncDebt(d);
  var rows=debtLedger(d);
  var fdate=function(x){ return x?new Date(x+"T00:00:00").toLocaleDateString("en",{day:"numeric",month:"short",year:"numeric"}):"—"; };
  var body='<p class="mu" style="margin:0 0 10px">Net: <b>'+debtNetText(d)+'</b>'+(debtNet(d)===0?' ✓':'')+'<br><small>+ increases what you owe - decreases it. Tap ✎ to edit/delete any record.</small></p>'+
    (rows.length?'<div class="ledger">'+rows.map(function(x){
      return '<div class="ledger-row"><div class="ledger-main"><b>'+e(x.label)+'</b><small>'+fdate(x.date)+(x.note?' · '+e(x.note):'')+'</small></div>'+
        '<div class="ledger-amt '+(x.delta>=0?"plus":"minus")+'">'+(x.delta>=0?"+":"-")+$m(Math.abs(x.delta))+'<small>'+debtBalanceText(d,x.balance)+'</small></div>'+
        '<button type="button" class="ib ledger-edit" data-act="dmoveedit" data-id="'+d.id+'" data-mid="'+e(x.id)+'" aria-label="Edit record">✎</button></div>';
    }).join("")+'</div>':'<p class="mu">No history yet.</p>');
  haptic("medium");
  $("#m").innerHTML='<div class="sheet" role="dialog" aria-modal="true" aria-label="History — '+e(d.who)+'"><div class="sheet-handle" aria-hidden="true"></div><h2>History — '+e(d.who)+'</h2>'+body+'<div class="row"><button class="btn" data-act="close">Close</button></div></div>';
  $("#m").hidden=false;
}
function debtMoveModal(id,mid){
  var d=S.debts.find(function(x){ return x.id==id; }); if(!d) return;
  syncDebt(d);
  var m=(d.moves||[]).find(function(x){ return String(x.id)===String(mid); }); if(!m) return;
  var isPay=m.type==="repay"||m.type==="receive";
  modal("Edit record — "+e(debtMoveLabel(d,m)),
    '<label>Amount<input id="ma" type="number" min="0.01" step="0.01" value="'+m.amt+'"></label>'+
    (m.type==="repay"?'<label>Of which interest<input id="mi" type="number" min="0" step="0.01" value="'+(m.int||0)+'"></label>':'')+
    '<label>Date<input id="md" type="date" value="'+(m.date||td())+'"></label>'+
    '<label>Note<input id="mn" maxlength="60" value="'+e(m.note||"")+'"></label>'+
    '<div class="row"><button type="button" class="chip dg" data-act="dmovedel" data-id="'+d.id+'" data-mid="'+e(m.id)+'">Delete record</button></div><p class="err" id="er"></p>',
    function(){
      var a=parseFloat($("#ma").value), dt=$("#md").value;
      var intr=m.type==="repay"?(parseFloat($("#mi").value)||0):0;
      if(!(a>0)||!isFinite(a)||intr<0||intr>a||!validDate(dt)){ $("#er").textContent="Enter an amount above 0 and a valid date."; return false; }
      m.amt=Math.round(a*100)/100; m.int=Math.round(intr*100)/100; m.date=dt; m.note=$("#mn").value.trim();
      if(m.type==="opening"||m.type==="earlier"||m.type==="adjust")
        m.delta=(SyncCore.debtMoveDelta(m)<0?-1:1)*m.amt;
      syncDebt(d);
      persist("Record updated — "+debtNetText(d));
      setTimeout(function(){ historyModal(d.id); },0);
    }, "Save record");
}

function exportCSV(){
  if(!S.tx.length){ toast("No transactions to export"); return; }
  var rows = ["Date,Type,Category,Mode,Amount,Note"];
  S.tx.slice().sort(function(a,b){ return b.date.localeCompare(a.date); }).forEach(function(x){
    rows.push([x.date, x.type, '"'+String(x.cat||"").replace(/"/g,'""')+'"', '"'+(x.mode||"UPI")+'"', x.amt, '"'+(x.note||"").replace(/"/g,'""')+'"'].join(","));
  });
  var blob = new Blob(["\uFEFF" + rows.join("\n")], { type:"text/csv;charset=utf-8;" });
  var a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "Ledger-Transactions-"+td()+".csv";
  a.click();
  setTimeout(function(){ URL.revokeObjectURL(a.href); }, 1500);
  markExported();
  toast("CSV downloaded!");
}

function exportJSONFile(){
  var blob = new Blob([JSON.stringify(S, null, 2)], { type:"application/json;charset=utf-8;" });
  var a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "Ledger-Backup-"+td()+".json";
  a.click();
  setTimeout(function(){ URL.revokeObjectURL(a.href); }, 1500);
  markExported();
  toast("Backup file downloaded!");
}
function scrollMainToTop(){
  var m = $("#main");
  if(m){
    if(m.scrollTo) m.scrollTo({ top: 0, behavior: "instant" });
    else m.scrollTop = 0;
  }
  window.scrollTo(0, 0);
}


var EXPORT_KEY = "ledger.pro.lastExportAt.v1";
function markExported(){
  try { localStorage.setItem(EXPORT_KEY, String(Date.now())); } catch(x){}
}
function exportReminderHtml(){
  var last = 0;
  try { last = +localStorage.getItem(EXPORT_KEY) || 0; } catch(x){}
  if(!SyncCore.exportReminderDue(last, Date.now())){
    return '<p class="mu" style="font-size:0.8rem">Last export: '+new Date(last).toLocaleDateString("en",{day:"numeric",month:"short",year:"numeric"})+'</p>';
  }
  return '<p class="mu" style="font-size:0.8rem">⚠️ '+(last ? "Last export was over 30 days ago." : "No export backup yet on this device.")+' Export JSON once in a while and keep it safe.</p>';
}
