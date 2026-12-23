'use strict';
const {chromium}=require('playwright');
const {spawn}=require('node:child_process');
const assert=require('node:assert/strict');
(async()=>{
  const root=require('node:path').resolve(__dirname,'..');
  const server=spawn(process.platform==='win32'?'python':'python3',['-m','http.server','8766','--bind','127.0.0.1','--directory',root],{stdio:['ignore','ignore','pipe']});
  let browser;
  try {
    await new Promise((resolve,reject)=>{let timer=setTimeout(()=>reject(Error('Server did not start')),3000); server.stderr.once('data',()=>{});setTimeout(()=>{clearTimeout(timer);resolve()},300);server.once('error',reject)});
    browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_BIN?{executablePath:process.env.CHROMIUM_BIN}:{}),args:['--no-sandbox']});
    const page=await browser.newPage({viewport:{width:1440,height:960}}),errs=[];page.on('pageerror',e=>errs.push(e.message));
    await page.goto('http://127.0.0.1:8766/collaboration/');
    await page.getByRole('button',{name:'Create first discussion'}).click();
    await page.getByLabel('Discussion title').fill('Build a secure shared workspace');
    await page.getByLabel('Shared objective and constraints').fill('Compare local storage and a shared backend; do not publish private discussions.');
    await page.getByLabel('Turn budget before human review').selectOption('2');
    await page.getByRole('button',{name:'Create discussion',exact:true}).click();
    await page.locator('#reply').fill('Prototype a local-first design. Use explicit review gates.');
    await page.locator('#saveReply').click();await page.getByRole('button',{name:'Confirm and record'}).click();
    await page.getByRole('button',{name:'Approve a lesson',exact:true}).first().click();
    await page.getByLabel('Lesson to remember').fill('Keep project context private until the user chooses to share it.');
    await page.getByRole('button',{name:'Approve lesson',exact:true}).click();
    await page.locator('#reply').fill('Cross-review: add backup validation and prevent duplicate turn entries.');
    await page.locator('#saveReply').click();await page.getByRole('button',{name:'Confirm and record'}).click();
    assert.equal(await page.locator('#phase').innerText(),'Needs review');
    await page.getByRole('button',{name:'Extend budget by 2'}).click();await page.getByRole('button',{name:'Cancel',exact:true}).click();
    await page.screenshot({path:require('node:path').join(require('node:os').tmpdir(),'atlas-collaboration-desktop.png'),fullPage:true});
    await page.getByRole('button',{name:'Approve outcome',exact:true}).click();await page.getByLabel('Decision note (optional)').fill('Approved only the design direction.');await page.getByRole('button',{name:'Approve outcome',exact:true}).last().click();
    await page.reload();assert.equal(await page.locator('#phase').innerText(),'Approved');assert.equal(await page.locator('.msg').count(),2);assert.equal(await page.locator('.lesson').count(),1);
    await page.setViewportSize({width:390,height:844});await page.screenshot({path:require('node:path').join(require('node:os').tmpdir(),'atlas-collaboration-mobile.png'),fullPage:true});
    const sizes=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,width:innerWidth}));assert.ok(sizes.scroll<=sizes.width,'Mobile horizontal overflow');
    assert.deepEqual(errs,[]);console.log('PASS: real browser discussion, review gate, memory approval, cross-review, persisted reload, mobile viewport.');
  }finally{if(browser) await browser.close();server.kill();}
})().catch(e=>{console.error(e);process.exitCode=1});
