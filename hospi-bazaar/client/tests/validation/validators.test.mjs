import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rules, validate, calendarDate, registrationErrors, uploadProblem, settingRule } from '../../src/validation.js';
import { ApiError, api, earliestServerDay, retryDeadline, setToken, onSessionExpired, downloadFile, uploadFile } from '../../src/api.js';

const valid = (key,v,ctx) => assert.equal(validate(key,v,ctx),'',key);
const invalid = (key,v,ctx) => assert.ok(validate(key,v,ctx),key);
const samples = {
  email:'test+shop@dept.example.org', user_email:'test@example.org', contact_person_email:'t@example.org',
  mobile:'6000000000', user_mobile:'7000000000', contact_person_mobile:'8000000000', phone:'+91 1234-567890',
  pan:'abcde1234f', gstin:'27abcde1234f1z5', ifsc:'abcd0123456', pincode:'012345', delivery_pincode:'012345',
  account_number:'000001', password:'1Abcdefg', new_password:'1abcdefg',
};
for (const [key,rule] of Object.entries(rules)) test('R.'+key,()=>{
  if (rule.consent) { valid(key,true);invalid(key,false);return; }
  if (key==='confirm') { valid(key,' ab1',{password:' ab1'});invalid(key,'ab1',{password:' ab1'});return; }
  (rule.optional?valid:invalid)(key,'');
  (rule.optional?valid:invalid)(key,undefined);
  if(!rule.raw && !rule.optional)invalid(key,'   ');
  if(rule.number){
    for(const value of ['1x','1,2','--2','1e','1e999','Infinity','NaN','-1','   '])invalid(key,value);
    valid(key,'01');valid(key,'1e0');
    (rule.integer?invalid:valid)(key,'1.25');
    (rule.positive || rule.min>0 ? invalid : valid)(key,'0');
    if(Number.isFinite(rule.max)){
      valid(key,rule.max-1);valid(key,rule.max);invalid(key,rule.max+1);
    }
  }else if(rule.date){
    valid(key,'2028-02-29');invalid(key,'2027-02-29');invalid(key,'2026-04-31');
  }else if(rule.count){
    valid(key,Array(rule.count).fill('名').join(','));invalid(key,Array(rule.count+1).fill('名').join(','));
    valid(key,'x'.repeat(rule.each));invalid(key,'x'.repeat(rule.each+1));
  }else if(rule.pattern){
    valid(key,samples[key]);invalid(key,'!!!');
    if(rule.raw){
      invalid(key,'a'.repeat(8));invalid(key,'12345678');invalid(key,'a123456');
      valid(key,'a1'+' '.repeat(98));invalid(key,'a1'+' '.repeat(99));
    }else valid(key,' '+samples[key]+' ');
  }else{
    valid(key,'名'.repeat(rule.min || 1));
    if(rule.min>1)invalid(key,'a'.repeat(rule.min-1));
    if(rule.max){
      valid(key,'a'.repeat(rule.max-1));valid(key,'a'.repeat(rule.max));invalid(key,'a'.repeat(rule.max+1));
    }
  }
  if(rule.contact){
    for(const value of ['www.example.org','test@example.org','98 76 54 32 10','Telegram'])invalid(key,value);
    valid(key,'Please quote ₹12,50,000');
  }
});
test('R.cross endpoint differences',()=>{
  valid('website','intranet');valid('current_password',' ');
  invalid('new_password','abc12345',{current:'abc12345'});
  valid('phone','12345678');invalid('phone','12--345678');invalid('phone','1'.repeat(16));
  invalid('mobile','5000000000');invalid('mobile','９０００００００００');
  valid('account_number','0'.repeat(20));invalid('account_number','0'.repeat(21));
  valid('email','a'.repeat(184)+'@a.org');invalid('email','a'.repeat(185)+'@a.org');
  invalid('initial',5000,{listed:5000});valid('counter',5000,{listed:5000});invalid('counter',5001,{listed:5000});
  invalid('quantity',4,{minimum:5});valid('amount',10.005,{balance:10});invalid('amount',10.006,{balance:10});
  valid('valid_until','2026-12-16',{today:'2026-12-16'});invalid('valid_until','2026-12-15',{today:'2026-12-16'});
  assert(!calendarDate('2026-13-01'));assert.equal(settingRule('online_order_cap'),'numericSetting');
  assert.equal(settingRule('other'),'setting');
  const factory={supplier_type:'manufacturer',has_own_factory:true};
  const fields=['factory_address','categories'];
  assert.equal(Object.keys(registrationErrors(factory,fields)).length,2);
  assert.deepEqual(registrationErrors({...factory,supplier_type:'distributor'},fields,[1]),{});
  assert(registrationErrors(factory,fields,Array(51).fill(1)).categories);
});
test('U.files',()=>{
  for(const type of ['application/pdf','image/png','image/webp','image/jpeg']){
    assert.equal(uploadProblem({type,size:10485760}),'');
    assert(uploadProblem({type,size:10485761}));
  }
  assert(uploadProblem({type:'application/pdf',size:25},true));
  assert(uploadProblem({type:'text/html',size:25}));
});
test('A.retry deadline and error envelopes',()=>{
  const now=Date.UTC(2026,0,1);
  for(const v of [undefined,null,'',0,'-1','1.1','NaN','1e5','not a date','999999999999999999',new Date(now).toUTCString()])assert.equal(retryDeadline(v,now),undefined);
  assert.equal(retryDeadline(' 7 ',now),now+7000);
  assert.equal(retryDeadline(new Date(now+8000).toUTCString(),now),now+8000);
  const e=new ApiError(422,{fields:{items:[{quantity:'Invalid'}]},details:{code:'SAMPLE'},reference_id:'TEST-1'});
  assert.equal(e.fields['items.0.quantity'],'Invalid');assert.equal(e.referenceId,'TEST-1');assert.equal(e.details.code,'SAMPLE');
  assert.doesNotMatch(new ApiError(500,{error:'SQL exception'}).message,/SQL/);
});
test('A.session races, timeout, structured file errors, network and pending guard',async()=>{
  let stored, count=0, release;
  global.sessionStorage={getItem:()=>stored,setItem:(_,v)=>{stored=v;},removeItem:()=>{stored=null;}};
  const unsubscribe=onSessionExpired(()=>{count++;setToken(null);});
  const old=global.fetch;
  try{
    setToken(crypto.randomUUID());
    global.fetch=()=>new Promise(resolve=>{release=resolve;});
    const stale=api('/orders');
    setToken(crypto.randomUUID());release(new Response('{}',{status:401}));
    await assert.rejects(stale,{kind:'cancelled'});assert.equal(count,0);
    const write=api('/cart/checkout',{method:'POST'});
    await assert.rejects(api('/cart/checkout',{method:'POST'}),{kind:'pending'});
    release(new Response('{}'));await write;
    global.fetch=async()=>new Response('{}',{status:401});
    await assert.rejects(api('/auth/login',{method:'POST'}),{status:401});assert.equal(count,0);
    await Promise.allSettled([api('/orders'),api('/cart')]);assert.equal(count,1);
    for(const [hour,day] of [[11,'2028-02-29'],[12,'2028-03-01']]){
      global.fetch=async()=>new Response('{}',{headers:{Date:new Date(Date.UTC(2028,2,1,hour)).toUTCString()}});
      await api('/supplier/rfqs/1');
      assert.equal(earliestServerDay(),day);
      valid('valid_until',day,{today:earliestServerDay()});
      invalid('valid_until','2028-02-28',{today:earliestServerDay()});
    }
    global.fetch=async()=>new Response('html');
    await assert.rejects(api('/products'),{kind:'malformed'});
    global.fetch=async()=>{throw new TypeError();};
    await assert.rejects(api('/orders'),{kind:'network'});
    global.fetch=(_,options)=>new Promise((_,reject)=>options.signal.addEventListener('abort',()=>reject(new Error())));
    await assert.rejects(api('/orders',{method:'POST',timeout:5}),{status:504,uncertain:true});
    global.fetch=async()=>new Response('{}',{status:429,headers:{'Retry-After':'60'}});
    for(const p of [downloadFile('/reports'),uploadFile(new Blob(['test']))])
      await assert.rejects(p,e=>e.status===429 && e.retryAt>Date.now());
  }finally{unsubscribe();global.fetch=old;delete global.sessionStorage;}
});
