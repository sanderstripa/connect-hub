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
   assert.equal(await page.getByRole('dialog').count(),1);
   const r=await modal.boundingBox();
   assert.ok(r && r.x>=-1 && r.x+r.width<=width+1, 'Modal exceeds viewport');
   await page.waitForTimeout(400);await page.screenshot({path:path.join(cfg.output,`update-center-${dark?'dark':'light'}-${width}.png`)});
   await modal.locator('.ant-modal-close').click();
   console.log('PASS',dark?'dark':'light',width);
  }
 }
} finally {await browser.close();}
