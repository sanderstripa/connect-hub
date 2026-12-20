import {chromium} from 'playwright';
let body=''; for await(const chunk of process.stdin)body+=chunk;
const cfg=JSON.parse(body);
const browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
try {
 const page=await browser.newPage({locale:'en-US',viewport:{width:1440,height:900}});
 await page.goto(cfg.base);
 await page.locator('input[autocomplete=username]').fill('probe');
 await page.locator('input[autocomplete=current-password]').fill(cfg.pw);
 await page.locator('button[type=submit]').click();
 await page.waitForURL('**/panel/');
 await page.locator('.ov-action-updates').click();
 const panel=page.locator('.uc-row').filter({has:page.getByText('Connect Hub',{exact:true})});
 await panel.getByText('v1.3.1',{exact:true}).waitFor({timeout:90000});
 console.log('REAL 1.2.9 PANEL ROW:',await panel.innerText());
 await panel.click();
 await page.getByRole('button',{name:'Update',exact:true}).waitFor();
 console.log('Update button visible');
 await page.screenshot({path:'/tmp/ch-old-exact/update-visible.png'});
}finally{await browser.close()}
