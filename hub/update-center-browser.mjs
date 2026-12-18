// Visual smoke of the real dashboard on a disposable local panel.
import assert from 'node:assert/strict';
import path from 'node:path';
import {chromium} from '../frontend/node_modules/playwright/index.mjs';
let input='';for await(const chunk of process.stdin)input+=chunk;
const cfg=JSON.parse(input);
const browser=await chromium.launch({headless:true,executablePath:process.env.CONNECT_HUB_CHROMIUM || undefined,args:process.env.CONNECT_HUB_CHROMIUM?['--no-sandbox','--single-process','--no-zygote']:[]});
try {
 const page=await browser.newPage({locale:'en-US',viewport:{width:1440,height:900}});
 await page.goto(cfg.url);
 await page.locator('input[autocomplete=username]').fill(cfg.user);
 await page.locator('input[autocomplete=current-password]').fill(cfg.password);
 await page.locator('button[type=submit]').click();
 await page.waitForURL('**/panel/');
 for(const dark of [false,true]){
  await page.evaluate(dark=>localStorage.setItem('connect-hub-theme-mode',dark?'dark':'light'),dark);
  await page.reload();
  for(const width of [390,768,1440]){
   await page.setViewportSize({width,height:900});
   await page.locator('.ov-action-updates').click({timeout:30000});
   const modal=page.getByRole('dialog');
   await modal.getByText('Operating system',{exact:true}).waitFor();
   assert.equal(await page.locator('.ov-state-version').count(),0);
   assert.deepEqual(await modal.locator('.uc-name > strong').allTextContents(),['Connect Hub','Xray Core','Sudoku','Sudoku Connect','MTG / MTProto','GeoFiles','nginx','Fail2ban','acme.sh']);
   assert.equal(await modal.getByText('Check all',{exact:true}).count(),1);
   assert.equal(await modal.getByText('All versions',{exact:true}).count(),0);
   await modal.getByText('Sudoku Connect',{exact:true}).click();
   assert.equal(await modal.locator('a[href*="github.com"]').count(),0);
   await modal.getByText('Sudoku Connect',{exact:true}).click();
   assert.equal(await page.getByRole('dialog').count(),1);
   const r=await modal.boundingBox();
   assert.ok(r && r.x>=-1 && r.x+r.width<=width+1, 'Modal exceeds viewport');
   await page.waitForTimeout(400);await page.screenshot({path:path.join(cfg.output,`update-center-${dark?'dark':'light'}-${width}.png`)});
   await modal.locator('.ant-modal-close').click();
   console.log('PASS',dark?'dark':'light',width);
  }
 }
 let version;
 for(let attempt=0;attempt<30;attempt++){
   const status=await page.evaluate(async url=>(await (await fetch(url+'panel/api/server/status')).json()).obj,cfg.url);
   if(status?.xray?.state==='running' && status.xray.version!=='Unknown') { version=status.xray.version;break; }
   await page.waitForTimeout(300);
 }
 assert.ok(version,'No running Xray version');
 const started=await page.evaluate(async ({url,version})=>{
   const token=(await (await fetch(url+'csrf-token')).json()).obj;
   return (await fetch(url+'panel/hub/api/updates/component',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':token},body:JSON.stringify({component:'xray',version:'v'+version})})).json();
 },{url:cfg.url,version});
 assert.equal(started.success,true);
 let job;
 for(let attempt=0;attempt<30;attempt++){
   job=await page.evaluate(async url=>(await (await fetch(url+'panel/hub/api/updates/component-status')).json()).obj,cfg.url);
   if(job?.state==='failed'||job?.state==='success')break;
   await page.waitForTimeout(300);
 }
 assert.equal(job.state,'failed');
 assert.match(job.error,/already installed/);
 const history=await page.evaluate(async url=>(await (await fetch(url+'panel/hub/api/updates/history')).json()).obj,cfg.url);
 assert.ok(history.some(row=>row.component==='xray'&&row.state==='failed'));
 console.log('PASS current-version protection, persistent operation state and journal');
} finally {await browser.close();}
