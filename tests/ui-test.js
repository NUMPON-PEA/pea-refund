// ทดสอบหน้าเว็บด้วย Playwright โดยจำลอง Supabase: node tests/ui-test.js [--baseline] [ชื่อการทดสอบ ...]
const {chromium}=require('playwright'), fs=require('fs'), path=require('path'), crypto=require('crypto');
const ROOT=path.join(__dirname,'..'), URL='file://'+path.join(ROOT,'index.html'), BASE=path.join(__dirname,'canvas-baseline.json');
const args=process.argv.slice(2), MAKE_BASE=args.includes('--baseline'), only=args.filter(a=>!a.startsWith('--'));
async function open(b,vp){
  const store={}, p=await b.newPage({viewport:vp||{width:1366,height:768}}); p.errors=[];
  p.on('pageerror',e=>p.errors.push(e.message));
  await p.route('**/fonts.googleapis.com/**',r=>r.fulfill({status:200,contentType:'text/css',body:''}));
  await p.route('**/rest/v1/**',async r=>{
    const u=new (require('url').URL)(r.request().url()), m=r.request().method();
    if(u.pathname.endsWith('/rpc/refund_staff')) return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify([{kind:'mgr',full_name:'นายอำนาจ เกษรบัว'},{kind:'emp',full_name:'นายนำพล บุญมีมาก'}])});
    if(m==='GET'){const c=(u.searchParams.get('col')||'').slice(3);return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(Object.entries(store).filter(([k])=>!c||k.startsWith(c+'|')).map(([,v])=>v))})}
    if(m==='POST'){const d=JSON.parse(r.request().postData());store[d.col+'|'+d.id]={id:d.id,updated:d.updated,data:d.data};return r.fulfill({status:201,body:''})}
    if(m==='DELETE'){delete store[u.searchParams.get('col').slice(3)+'|'+u.searchParams.get('id').slice(3)];return r.fulfill({status:204,body:''})}
  });
  await p.goto(URL); await p.waitForTimeout(1500); p.store=store; return p;
}
async function fillCust(p,v){await p.fill('#f_cust',v); await p.dispatchEvent('#f_cust','input');}
const inView=(p,sel)=>p.$eval(sel,e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth});
const T={
  async canvasHashes(b){
    const p=await open(b); await p.$eval('#clearBtn',e=>e.click()); await p.$eval('#clearBtn',e=>e.click()); await p.waitForTimeout(300); await fillCust(p,'020011112222');
    const h={}; for(const d of [1,2,3]){await p.click('#doc'+d); await p.waitForTimeout(500);
      h[d]=crypto.createHash('sha256').update(await p.$eval('#cv',c=>c.toDataURL())).digest('hex').slice(0,16);}
    if(MAKE_BASE){fs.writeFileSync(BASE,JSON.stringify(h,null,1));return 'baseline '+JSON.stringify(h)}
    const want=JSON.parse(fs.readFileSync(BASE,'utf8')); for(const d in want) if(want[d]!==h[d]) throw new Error('แบบที่ '+d+' ภาพเปลี่ยน '+h[d]+' != '+want[d]);
    return JSON.stringify(h);
  },
  async saveDelete(b){
    const p=await open(b); await fillCust(p,'020011112222'); await p.click('#saveBtn'); await p.waitForTimeout(1200);
    if(!p.store['records|020011112222']) throw new Error('ไม่ได้บันทึกขึ้น Supabase');
    if(!(await p.textContent('#saved')).includes('020011112222')) throw new Error('ไม่เห็นในรายการ');
    await p.$eval('#saved button[data-del]',e=>e.click()); await p.$eval('#saved button[data-del]',e=>e.click()); await p.waitForTimeout(1200);
    if(p.store['records|020011112222']) throw new Error('ลบไม่สำเร็จ'); return 'ok';
  },
  async layout(b){
    const p=await open(b);
    for(const s of ['#appbar','#topSearch','#mainTabs','#actionBar']) if(!(await p.$(s))) throw new Error('ไม่มี '+s);
    for(const s of ['#saveBtn','#pdfBtn','#bothBtn','#newBtn']) if(!(await inView(p,s))) throw new Error(s+' ไม่อยู่ในจอ 1366x768');
    if(!(await p.$eval('#actionBar',e=>e.contains(document.getElementById('saveBtn'))))) throw new Error('saveBtn ไม่อยู่ในแถบปุ่มล่าง');
    const m=await open(b,{width:390,height:844}); await m.click('#tabView'); await m.waitForTimeout(300);
    if(!(await m.$eval('#cv',e=>e.getBoundingClientRect().height>0))) throw new Error('มือถือ: ดูแบบฟอร์มไม่ขึ้น');
    if(!(await inView(m,'#saveBtn'))) throw new Error('มือถือ: ปุ่มบันทึกไม่อยู่ในจอ');
    if(p.errors.length||m.errors.length) throw new Error('JS error: '+p.errors.concat(m.errors)[0]);
    return 'ok';
  },
  async staff(b){const p=await open(b); if(!(await p.textContent('#people')).includes('นายอำนาจ เกษรบัว')) throw new Error('ไม่มีรายชื่อจากฐาน'); return 'ok'},
};
(async()=>{
  const b=await chromium.launch(); let fail=0;
  for(const [n,f] of Object.entries(T)){ if(only.length&&!only.includes(n)) continue;
    try{console.log('PASS',n,await f(b))}catch(e){fail++;console.log('FAIL',n,e.message.split('\n')[0])} }
  await b.close(); console.log(fail?fail+' failed':'all passed'); process.exit(fail?1:0);
})();
