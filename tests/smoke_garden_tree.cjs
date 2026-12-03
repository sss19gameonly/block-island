/* Browser smoke test for D-20261128-05. Requires Playwright and Chromium.
 * Run: BI_CHROME=/path/to/chromium node tests/smoke_garden_tree.cjs
 * Old snapshots synthesized with legal 1x1 placements from actual game state.
 */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'), http=require('node:http');
const {chromium}=require('playwright');
const index=fs.readFileSync(require('node:path').join(__dirname,'../index.html'));
const saveKey='blockIslandV2Alpha';
const mobile={viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,locale:'ja-JP'};
const id='originTree',uid='originTree-1';
const treeAt=(x,y)=>({id,uid,x,y});
function overlap(x,y,size,p){
 return x<p.x+p.size&&x+size>p.x&&y<p.y+p.size&&y+size>p.y;
}
const server=http.createServer((req,res)=>{
 res.writeHead(200,{'Content-Type':'text/html; charset=UTF-8'});
 res.end(index);
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const url='http://127.0.0.1:'+server.address().port+'/?qa';
 const browser=await chromium.launch({executablePath:process.env.BI_CHROME,args:['--no-sandbox']});
 try {
  const seed=await browser.newPage(mobile);
  await seed.goto(url);
  const fixture=await seed.evaluate(()=>{
   const q=BI_QA;q.home();
   q.set({motherState:{resources:Object.fromEntries(Object.keys(q.get().motherState.resources).map(k=>[k,10000]))}});
   for(let i=0;i<75;i++){const id=q.available()[0];if(!id)break;const prev=q.get().motherState.built[id]||0;q.build(id);if(q.placement.draft())q.placement.confirm();if((q.get().motherState.built[id]||0)!==prev+1)throw Error(id);}
   q.save();
   if(!q.decor.tree().unlocked||!q.placement.valid())throw Error('Fixture invalid');
   return JSON.parse(localStorage.getItem('blockIslandV2Alpha'));
  });
  await seed.close();
  const facilities=fixture.mother.layout.placements;
  const slots=[];
  for(let y=0;y<=18;y++)for(let x=0;x<=18;x++)slots.push({x,y});
  const free=slots.filter(({x,y})=>facilities.every(p=>!overlap(x,y,2,p)));
  const blocked=slots.find(({x,y})=>facilities.every(p=>!overlap(x,y,1,p))&&facilities.some(p=>overlap(x,y,2,p)));
  assert.ok(blocked&&free.length>=2);
  assert.ok(facilities.every(p=>!overlap(18,18,2,p)));
  const setup=async(items)=>{
   const page=await browser.newPage(mobile);
   const errors=[];page.on('pageerror',err=>errors.push(err.message));
   const snapshot={...fixture,mother:{...fixture.mother,decorations:{version:2,width:20,height:20,items}}};
   await page.addInitScript(({key,snapshot})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(snapshot));},{key:saveKey,snapshot});
   await page.goto(url);
   await page.waitForFunction(()=>!!window.BI_QA);
   assert.deepEqual(await page.evaluate(()=>BI_QA.get().motherState.layout.placements),facilities);
   assert.ok(await page.evaluate(()=>BI_QA.placement.valid()));
   return {page,errors};
  };
  const getDecors=p=>p.evaluate(()=>BI_QA.decor.state().items);
  const getTree=p=>p.evaluate(()=>BI_QA.decor.tree());
  const saved=p=>p.evaluate(()=>{BI_QA.save();return JSON.parse(localStorage.getItem('blockIslandV2Alpha'));});
  const {x,y}=free[0];
  const ordinary={id:'bench',uid:'bench-1',x:x+1,y:y+1};
  for(const [label,items,retained] of [
   ['exact',[treeAt(x,y)],true],
   ['decor conflict',[treeAt(x,y),ordinary],false],
   ['facility conflict',[treeAt(blocked.x,blocked.y)],false],
   ['edge',[treeAt(19,19)],false]
  ]){
   const {page,errors}=await setup(items);
   assert.deepEqual(await getTree(page),{unlocked:true,owned:1,placed:retained?1:0});
   assert.deepEqual(await getDecors(page),retained?items:items.filter(p=>p.id!==id));
   assert.equal((await saved(page)).mother.decorations.version,3);
   if(!retained)await page.getByText('大樹を手元に戻しました',{exact:false}).waitFor({state:'visible',timeout:2000});
   await page.reload();
   await page.waitForFunction(()=>!!window.BI_QA);
   assert.deepEqual(await getDecors(page),retained?items:items.filter(p=>p.id!==id));
   assert.equal(await page.locator('.unlockToast').getByText('大樹を手元に戻しました',{exact:false}).count(),0);
   assert.deepEqual(errors,[]);
   await page.close();
   console.log('PASS migration and reload:',label);
  }
  const {page,errors}=await setup([]);
  await page.evaluate(()=>BI_QA.decor.open());
  await page.locator('button[data-decor="originTree"]').click();
  const panel=page.locator('.decorSheet'), confirm=panel.locator('.placementConfirm');
  await page.evaluate(()=>BI_QA.decor.put(19,19));
  assert.match(await panel.locator('.decorInfo').innerText(),/2×2/);
  assert.equal(await confirm.isEnabled(),false);
  await page.evaluate(({x,y})=>BI_QA.decor.put(x,y),blocked);
  assert.match(await panel.locator('.decorInfo').innerText(),/施設/);
  assert.equal(await confirm.isEnabled(),false);
  await page.evaluate(()=>BI_QA.decor.put(18,18));
  assert.deepEqual(await page.evaluate(()=>BI_QA.decor.draft().items),[treeAt(18,18)]);
  await confirm.click();
  assert.deepEqual(await getDecors(page),[treeAt(18,18)]);
  await page.evaluate(()=>BI_QA.decor.open('originTree-1'));
  await page.evaluate(({x,y})=>BI_QA.decor.put(x,y),free[1]);
  await confirm.click();
  assert.deepEqual(await getDecors(page),[treeAt(free[1].x,free[1].y)]);
  await page.reload();
  await page.waitForFunction(()=>!!window.BI_QA);
  assert.deepEqual(await getDecors(page),[treeAt(free[1].x,free[1].y)]);
  await page.evaluate(()=>BI_QA.decor.open('originTree-1'));
  await panel.locator('.decorStore').click();
  await confirm.click();
  assert.deepEqual(await getTree(page),{unlocked:true,owned:1,placed:0});
  await page.reload();
  await page.waitForFunction(()=>!!window.BI_QA);
  assert.deepEqual(await getTree(page),{unlocked:true,owned:1,placed:0});
  await page.evaluate(()=>{BI_QA.decor.open();BI_QA.decor.choose('originTree');BI_QA.decor.put(18,18);});
  await confirm.click();
  assert.deepEqual(await getTree(page),{unlocked:true,owned:1,placed:1});
  assert.deepEqual(errors,[]);
  console.log('PASS mobile-width placement, edge rejection, collision, move, store, restore, redeploy');
  // An ordinary selected item must retain its last valid anchor after a rejected arrow.
  const benchAt=(x,y)=>({id:'bench',uid:'bench-1',x,y});
  assert.ok(facilities.every(p=>!overlap(17,18,1,p)&&!overlap(17,17,1,p)));
  const start=[treeAt(18,18),benchAt(17,18)];
  const ordinaryPage=await setup(start);
  const op=ordinaryPage.page, shelf=op.locator('.decorSheet');
  await op.evaluate(()=>BI_QA.decor.open('bench-1'));
  await shelf.locator('button[data-dx="1"][data-dy="0"]').click();
  assert.match(await shelf.locator('.decorInfo').innerText(),/装飾/);
  assert.deepEqual(await op.evaluate(()=>BI_QA.decor.draft().items),start);
  await shelf.locator('button[data-dx="0"][data-dy="-1"]').click();
  await shelf.locator('.placementConfirm').click();
  await op.reload();
  await op.waitForFunction(()=>!!window.BI_QA);
  assert.deepEqual(await getDecors(op),[start[0],benchAt(17,17)]);
  assert.deepEqual(ordinaryPage.errors,[]);
  await op.close();
  console.log('PASS blocked arrow keeps the ordinary item at its last valid anchor, then valid arrow moves one cell');
 }finally{
  await browser.close();
 }
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close());
