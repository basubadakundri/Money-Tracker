// Debt filter + settled collapsed (Prod 2026-12-31)
const fs=require("fs"),vm=require("vm"),path=require("path");const root=path.join(__dirname,"..");const store={};
const ctx={console,setTimeout,clearTimeout,Intl,Date,Math,JSON,localStorage:{getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=v},removeItem:k=>{delete store[k]}},navigator:{},matchMedia:()=>({matches:false}),document:{querySelector:()=>null,querySelectorAll:()=>[],addEventListener:()=>{},createElement:()=>({style:{},classList:{add(){},remove(){}}})},window:{}};
ctx.window=ctx;ctx.globalThis=ctx;vm.createContext(ctx);
for(const f of["js/sync-core.js","js/state.js","js/ui.js"])vm.runInContext(fs.readFileSync(path.join(root,f),"utf8"),ctx,{filename:f});
ctx.mk();let n=0;function ok(c,m){n++;if(!c){console.error("FAIL",m);process.exit(1)}console.log("ok -",m)}
ctx.S=ctx.normalize({debts:[
 {id:1,kind:"owe",who:"OweActive",amt:5000,paid:0},
 {id:2,kind:"lent",who:"LentActive",amt:3000,paid:0},
 {id:3,kind:"owe",who:"OweSettled",amt:2000,paid:2000},
 {id:4,kind:"lent",who:"LentSettled",amt:1000,paid:1000}]});
ctx.V.debtFilter="all";ctx.V.debtSettledOpen=false;let h=ctx.vDe();
ok(h.includes("OweActive")&&h.includes("LentActive"),"all shows active both");
ok(h.includes("Settled (2)")&&!h.includes("OweSettled"),"settled collapsed bottom, short hidden");
ok(h.indexOf("OweActive")<h.indexOf("Settled (2)"),"active above settled");
ctx.V.debtFilter="owe";h=ctx.vDe();
ok(h.includes("OweActive")&&!h.includes("LentActive")&&h.includes("Settled (1)"),"owe filter only owe");
ctx.V.debtFilter="lent";ctx.V.debtSettledOpen=true;h=ctx.vDe();
ok(!h.includes("OweActive")&&h.includes("LentActive")&&h.includes("LentSettled")&&h.includes("debt-settled-row"),"lent filter + settled short row open");
ok(h.includes('data-act="dfilter"')&&h.includes("Tap again for all"),"summary tap filter + tap again");
console.log(n+" checks pass");
