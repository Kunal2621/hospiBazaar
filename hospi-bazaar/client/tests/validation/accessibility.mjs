import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdtempSync } from 'node:fs';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const server = await createServer({ root:'client', configFile:false, envFile:false, plugins:[react()],
  server:{host:'127.0.0.1',port:5199,hmr:false,open:false} });
await server.listen();
const baseURL = server.resolvedUrls.local[0];
try {
  for (const channel of ['chrome','msedge']) {
    const profile = mkdtempSync(join(tmpdir(),'hb02-zoom-'));
    const ctx=await chromium.launchPersistentContext(profile,{baseURL,channel,headless:true,viewport:null,serviceWorkers:'block',args:['--window-size=1280,800']});
    try {
      await ctx.route('**/*',route=>{
        const url=new URL(route.request().url());
        if(url.origin!==new URL(baseURL).origin||url.pathname.startsWith('/api/'))return route.abort();
        return route.continue();
      });
      const page=await ctx.newPage();
      await page.goto('/unknown-page',{timeout:90000});
      await page.locator('.hb-error h1').waitFor();
      if (channel==='chrome') {
        const prefs=await ctx.newPage();
        await prefs.goto('chrome://settings/appearance');
        const zoom=prefs.locator('select').filter({has:prefs.locator('option',{hasText:'200%'})}).first();
        await zoom.waitFor({timeout:8000});
        await zoom.selectOption({label:'200%'});
        await prefs.close();
        await page.reload();
        await page.locator('.hb-error h1').waitFor();
      }
      const metrics=await page.evaluate(()=>[devicePixelRatio,innerWidth,outerWidth,visualViewport.scale,document.documentElement.scrollWidth]);
      console.log(channel,metrics);
      if(channel==='chrome')assert(metrics[0]===2 && metrics[1] <= metrics[2]/2 && metrics[3]===1);
      assert(metrics[4]<=metrics[1]);
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(()=>document.activeElement.innerText),'Go to homepage');
      await page.screenshot({path:join(tmpdir(),'HB02-'+channel+'-zoom.png')});
      await page.goto('/login');
      await page.locator('[name=email]').fill('invalid');
      await page.keyboard.press('Tab');
      await page.locator('[aria-invalid=true]').waitFor();
      const client=await ctx.newCDPSession(page);
      const tree=await client.send('Accessibility.getFullAXTree');
      assert(tree.nodes.some(n=>n.role?.value==='textbox' && n.description?.value.includes('valid email')));
      assert(tree.nodes.some(n=>n.role?.value==='status'));
      console.log(channel,'AX field description and status passed');
      const contrast=await page.evaluate(()=>{
        const luminance=css=>css.match(/\d+/g).slice(0,3).map(s=>+s/255).map(v=>v<=0.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,n,i)=>s+n*[.2126,.7152,.0722][i],0);
        return ['.field__error','.btn'].map(sel=>{
          let el=document.querySelector(sel),fg=luminance(getComputedStyle(el).color);
          while(el && getComputedStyle(el).backgroundColor==='rgba(0, 0, 0, 0)')el=el.parentElement;
          const bg=luminance(getComputedStyle(el).backgroundColor);
          return (Math.max(bg,fg)+.05)/(Math.min(bg,fg)+.05);
        });
      });
      console.log(channel,'contrast',contrast);
      assert(contrast.every(v=>v>=4.5));
    } finally {await ctx.close();}
  }
} finally {await server.close();}
