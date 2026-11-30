import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {chromium} from '@playwright/test';

const server=await createServer({server:{host:'127.0.0.1',port:0}});
await server.listen();
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--enable-unsafe-swiftshader']});
try{
 const url=server.resolvedUrls.local[0];
 let expectedIds;
 for(let computer=0;computer<2;computer++){
  const context=await browser.newContext();
  try{
   const page=await context.newPage();
   await page.route('https://commons.wikimedia.org/**',route=>route.abort());
   await page.goto(url);
   assert.equal(await page.evaluate(()=>localStorage.getItem('athem-profiles')),null);
   const login=async(user,password)=>{
    await page.locator('[name=username]').fill(user);
    await page.locator('[name=password]').fill(password);
    await page.locator('#login-form button').click();
   };
   await login('presentation','incorrect');
   await page.locator('#login-error').filter({hasText:'incorrect'}).waitFor();
   await login('presentation','presentation');
   await page.locator('#logout').waitFor();
   const guide=page.locator('#onboarding-guide .guide-done');
   if(await guide.count())await guide.click();
   const result=await page.evaluate(async()=>{
    const access=await import('/access.js');
    const account=await access.authenticate('presentation','presentation');
    return {brands:account.brands,canAdd:account.canAdd,canEdit:account.canEdit,
     foreign:access.canReadBrand(account,'Nike','archive'),
     passportEdit:access.canEditField(account,'passport')};
   });
   assert.deepEqual(result,{brands:['Cartier'],canAdd:false,canEdit:true,foreign:false,passportEdit:false});
   assert.equal(await page.locator('#add-information').count(),0);
   assert.equal(await page.locator('#add-profile').count(),0);
   assert.equal(await page.locator('#manage-profiles').count(),0);
   assert.equal(await page.evaluate(async()=>{
    const a=await import('/access.js'),p=a.resolveAccount('presentation');
    if(p.canManage||a.canManageProfile(p,a.resolveAccount('cartier')))return false;
    try{await a.saveProfile(p,{name:'Unauthorized',username:'unauthorized'});return false;}catch{return true;}
   }),true);
   const ids=await page.locator('.card').evaluateAll(cards=>cards.map(card=>card.dataset.id));
   assert.ok(ids.length>0);
   if(expectedIds)assert.deepEqual(ids,expectedIds);
   expectedIds=ids;
   await page.locator('#logout').click();
   await login('cartier','cartier');
   await page.locator('#logout').waitFor();
   assert.deepEqual(await page.locator('.card').evaluateAll(cards=>cards.map(card=>card.dataset.id)),ids);
   await page.reload();
   await login('presentation','presentation');
   await page.locator('#logout').waitFor();
   await page.locator('#logout').click();
   await login('cartier','cartier');
   await page.locator('#logout').waitFor();
   if(await guide.count())await guide.click();
   await page.locator('#manage-profiles').click();
   await page.locator('[data-edit=presentation]').click();
   for(const box of await page.locator('[name=tabs]').all())await box.uncheck();
   await page.locator('[name=tabs][value=archive]').check();
   await page.locator('[name=fields][value=photos]').uncheck();
   for(const box of await page.locator('[name=editFields]').all())await box.uncheck();
   // Even an older stored management grant must not elevate presentation.
   await page.locator('[name=canManage]').check();
   await page.locator('#profile-form [type=submit]').click();
   await page.locator('#profile-saved').filter({hasText:'Saved profile'}).waitFor();
   await page.locator('[data-close]').click();
   await page.locator('#logout').click();
   await page.reload();
   await login('presentation','presentation');
   await page.locator('#logout').waitFor();
   // Primary Cartier accounts retain the public Past projects gallery.
   assert.deepEqual(await page.locator('[data-tab]:visible').evaluateAll(tabs=>tabs.map(tab=>tab.dataset.tab)),['archive','past']);
   assert.equal(await page.locator('#manage-profiles').count(),0);
   assert.deepEqual(await page.evaluate(async()=>{
    const a=await import('/access.js'),p=a.resolveAccount('presentation');
    return {brands:p.brands,photos:a.canReadField(p,'photos'),edit:a.canEditField(p,'notes')};
   }),{brands:['Cartier'],photos:false,edit:false});
  }finally{await context.close();}
 }
 console.log('Passed presentation login in two isolated browsers, reload, wrong-password rejection, Cartier inventory parity, brand permissions and Cartier-managed access changes persisting after reload.');
}finally{await browser.close();await server.close();}
