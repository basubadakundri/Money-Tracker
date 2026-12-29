const assert=require("assert"), SC=require("../js/sync-core.js");
let l=SC.leftToSpend(10000,505,2); assert.strictEqual(l.left,9495); assert.strictEqual(l.pct,5); assert.strictEqual(l.perDay,4747.5);
l=SC.leftToSpend(1000,1200,5); assert.strictEqual(l.over,true); assert.strictEqual(l.perDay,0); assert.strictEqual(l.pct,120);
l=SC.leftToSpend(0,500,3); assert.strictEqual(l.left,-500); assert.strictEqual(l.pct,0);
let tx=[{type:"expense",cat:"Fuel and Travel"},{type:"expense",cat:"Groceries and Daily Food"},{type:"expense",cat:"Fuel and Travel"},{type:"income",cat:"Salary"}];
assert.deepStrictEqual(SC.frequentCats(tx,["Others","Fuel and Travel"],3),["Fuel and Travel","Groceries and Daily Food","Others"]);
assert.deepStrictEqual(SC.frequentCats([],["A","B"],8),["A","B"]);
console.log("phaseb tests pass");
