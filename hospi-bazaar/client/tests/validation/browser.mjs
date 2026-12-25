import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { startClient } from './local-client.mjs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const engines = createRequire(import.meta.url)('playwright-core');
const engine = process.env.HB_ENGINE || 'chromium';
const server = await startClient();
let browser;
try {
  const {baseURL} = server;
  browser = await engines[engine].launch({channel:engine==='chromium'?'chrome':undefined,headless:true});
  const context = await browser.newContext({baseURL,serviceWorkers:'block'});
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.setDefaultNavigationTimeout(90000);
  const hospital = { id:1, type:'hospital_user', hospitalRole:'hospital_admin', fullName:'Test Buyer', emailVerified:true };
  const supplier = { ...hospital, type:'supplier_user', supplierRole:'owner' };
  const admin = { ...hospital, type:'admin', adminRole:'super_admin' };
  let profile = null;
  const calls = [], unexpected = [];
  const mock = new Map();
  const reply = (path,json,status=200,headers={}) => mock.set(path,route=>route.fulfill({json,status,headers}));
  const categories = [{id:1,name:'Equipment',children:[{id:2,name:'Test category',slug:'test'}]}];
  reply('/categories',{categories});
  reply('/terms/buyer',{terms:null});
  reply('/terms/supplier',{terms:null});
  reply('/notifications/unread-count',{unread:0});
  reply('/auth/forgot-password',{ok:true});
  reply('/summary',{});
  reply('/hospitals/me',{hospital:{hospital_name:'Test hospital', verification_status:'verified'}, role:'hospital_admin'});
  reply('/suppliers/me',{supplier:{company_name:'Test supplier',account_status:'active'},verification:{verification_status:'verified'}});
  reply('/suppliers/me/checklist',{checks:[]});
  reply('/favorites/membership',{ids:[]});
  page.on('pageerror',e=>unexpected.push(e.name));
  await context.route('**/*',async route=>{
    const req=route.request(), url=new URL(req.url());
    if(url.origin!==new URL(baseURL).origin){unexpected.push('external');return route.abort();}
    if(!url.pathname.startsWith('/api/')) return route.continue();
    const path=url.pathname.slice(4);
    const method=req.method();
    if(method!=='GET') calls.push({method,path,body:req.headers()['content-type']?.includes('json')?req.postDataJSON():null});
    if(mock.has(path)) return mock.get(path)(route);
    if(path==='/auth/me' && profile) return route.fulfill({json:{user:profile}});
    if(path==='/events'||path==='/events/public') return route.fulfill({status:200,headers:{'Content-Type':'text/event-stream'},body:'event: ready\ndata: {"epoch":"mock","cursor":"mock:0"}\n\n'});
    unexpected.push(method+' '+path);
    return route.fulfill({status:500,json:{}});
  });
  const go = async(path,who=null)=>{
    profile=who;
    if(page.url().startsWith(baseURL)) await page.evaluate(signed=>{
      sessionStorage.clear();
      if(signed)sessionStorage.setItem('hb_token',crypto.randomUUID());
    },!!who);
    await page.goto(path);
  };
  const show = selector=>page.locator(selector).first().waitFor();
  const fill = async values=>{for(const [k,v] of Object.entries(values))await page.locator('[name="'+k+'"]').fill(v);};
  const click = name=>page.getByRole('button',{name,exact:true}).first().click();
  const snap = name=>page.screenshot({path:join(tmpdir(),'HB02-'+name+'.png'),animations:'disabled'});
  const email='buyer+test@dept.example.org';
  const session = person=>({user:person,token:crypto.randomUUID()});
  reply('/auth/login',session(hospital));
  await go('/forgot-password');
  await page.locator('input').fill(email);
  await click('Send reset link');
  await page.getByText(/a reset link is on its way/).waitFor();
  assert.deepEqual(calls.shift(),{method:'POST',path:'/auth/forgot-password',body:{email}});
  console.log('B1 forgot OK');
  await go('/login');
  const login = async()=>{
    const password=crypto.randomUUID();
    await fill({email,password});
    await click('Sign in');
    await page.waitForURL('**/hospital');
    await page.getByText('Test hospital',{exact:true}).first().waitFor();
    const sent=calls.shift();
    assert(sent.method==='POST' && sent.path==='/auth/login' && sent.body.email===email && sent.body.password===password && Object.keys(sent.body).length===2);
  };
  await login();
  console.log('B2 login OK');
  reply('/cart',{items:[{id:2,name:'Test bed',slug:'bed',quantity:1,min_order_qty:1,unit_price:100,gst_rate:12,line_subtotal:100,available:true}],subtotal:100,gst_total:12,total:112});
  reply('/cart/checkout',{manual:true,message:'Test request accepted'});
  const address={delivery_address:'Street 1',delivery_city:'Pune',delivery_state:'MH',delivery_pincode:'012345'};
  const checkout = async()=>{
    await go('/hospital/cart',hospital);
    for(const [index,value] of Object.values(address).entries()) await page.locator('form input:not([type=checkbox])').nth(index).fill(value);
  };
  await checkout();
  const submit=()=>page.locator('form').last().evaluate(f=>f.requestSubmit());
  await submit();
  await page.getByText('Test request accepted').waitFor();
  assert.deepEqual(calls.shift(),{method:'POST',path:'/cart/checkout',body:{...address,installation_required:false,expected_total:112}});
  console.log('B3 checkout OK');
  for(const [route,who] of [['/register/hospital',null],['/register/supplier',null],['/hospital/rfqs/new',hospital],['/supplier/products/new',supplier],['/admin/users',admin]]){
    reply('/supplier/products/categories',{categories:[],default_gst_rate:12});
    reply('/admin/users',{users:[],counts:{}});
    await go(route,who);
    await show('h1');
    await page.waitForTimeout(200);
    console.log(route,await page.locator('input,select,textarea').count());
  }
  const sizes=[[320,568],[360,800],[390,844],[430,932],[768,1024],[1280,800],[1440,900],[1920,1080]];
  async function layout(name) {
    const overflow=[];
    for(const [width,height] of sizes){
      await page.setViewportSize({width,height});
      await page.evaluate(()=>document.fonts.ready);
      if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth ||
        [...document.querySelectorAll('dialog[open],form')].some(el=>el.scrollWidth>el.clientWidth+2))) overflow.push(width);
      if(width===390 || width===1280)await snap(name+'-'+width);
    }
    console.log(name, 'overflow',overflow);
    assert.deepEqual(overflow,[]);
    await page.setViewportSize({width:1280,height:800});
  }
  const by = key => page.locator('[data-field="'+key+'"]').last();
  const set = async obj=>{
    for(const [key,value] of Object.entries(obj)){
      const field=by(key);
      if(await field.evaluate(el=>el.tagName==='SELECT')) await field.selectOption(value);
      else await field.fill(value);
    }
  };
  const once=async(path,fn=submit)=>{
    assert.equal(calls.length,0);
    const sent=page.waitForRequest(req=>new URL(req.url()).pathname==='/api'+path && req.method()!=='GET',{timeout:15000});
    await Promise.all([fn(),sent]);
    await page.waitForTimeout(160);
    assert.equal(calls.length,1,path);
    const call=calls.shift();
    assert.equal(call.path,path);
    return call.body;
  };
  const bad=async(fn=submit)=>{
    await fn();
    await show('[aria-invalid=true]');
    assert.equal(calls.length,0);
  };
  const rapid=()=>page.locator('form').last().evaluate(f=>{f.requestSubmit();f.requestSubmit();});
  // Drive real React controls using the native setter and input event, including paste-like
  // multi-character changes. Return only field keys, never entered values.
  async function probe(scope='form') {
    const results=await page.evaluate(async scope=>{
      const tick=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const checks=[];
      const inputs=[...document.querySelectorAll(scope)].flatMap(parent=>[...parent.querySelectorAll('textarea,input,select')]);
      for(const el of inputs){
        if(el.matches(':disabled,[type=checkbox],[type=file],[type=date],[type=number]') || el.offsetParent===null)continue;
        const rule=el.dataset.rule||el.name;
        if(!rule||['key','spec','lookup','category','supplier_type','sort','role','admin_role','priority','status','resolution','method','stock_status','logistics_type','document_type','hospital_type','business_proof_type'].includes(rule))continue;
        const original=el.value;
        if(el.tagName==='SELECT'&&!el.querySelector('option[value=""]'))continue;
        const change=async v=>{
          el.focus();
          Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,v);
          el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));
          await tick();
          el.blur();
          await tick();
        };
        const sample=el.tagName==='SELECT'?'':'!'.repeat(8100);
        await change(sample);
        checks.push([rule,el.getAttribute('aria-invalid')==='true'&&!!el.getAttribute('aria-describedby')]);
        await change(original);
      }
      return checks;
    },scope);
    console.log('fields',results.length,'missing',results.filter(([,ok])=>!ok).map(([k])=>k));
    assert(results.every(([,ok])=>ok));
    assert.equal(calls.length,0);
  }
  async function choices(selector){
    const loc=page.locator(selector);
    await loc.first().waitFor();
    for(const el of await loc.all()){
      const original=await el.inputValue();
      const values=await el.locator('option:enabled').evaluateAll(opts=>opts.map(o=>o.value));
      assert(values.length>1 && !values.includes('invalid-option'));
      for(const value of values){
        await el.selectOption(value);
        assert.equal(await el.inputValue(),value);
      }
      await el.selectOption(original);
    }
    assert.equal(calls.length,0);
  }
  async function toggle(){
    const box=page.locator('form input[type=checkbox]').last();
    const original=await box.isChecked();
    await box.setChecked(!original);
    assert.equal(await box.isChecked(),!original);
    await box.setChecked(original);
    assert.equal(calls.length,0);
  }
  async function addEvidence(indices){
    reply('/uploads/registration',{url:'/files/'+'b'.repeat(32)+'.png'});
    for(const index of indices){
      await putFile(index,'text/plain');
      await show('.field__error');
      await once('/uploads/registration',()=>putFile(index));
    }
  }
  const tests=[];
  function test(name,fn){tests.push([name,fn]);}
  const product={id:1,name:'Demo bed',category_id:2,unit_price:6000,stock_status:'in_stock',min_order_qty:1,gst_rate:12,negotiable:true,service_states:[],images:[],documents:[],specifications:{},supplier_type:'manufacturer',status:'approved'};
  const items=[1,2].map(id=>({id,item_name:'Demo '+id,quantity:2}));
  const rfq={id:1,status:'open',title:'Request',quote_open:true,rfq_number:'Sample'};
  const order=(side,actions)=>({order:{id:1,order_number:'Example',status:'payment_pending',total_amount:112},side,items:[],hospital:{},supplier:{},payments:[],history:[],actions});
  const name='नमस्ते Example';
  const mobile='9000000000';
  const identity={full_name:name,user_mobile:mobile,user_email:email,password:crypto.randomUUID()+'1A'};
  const company={pan:'abcde1234f',gstin:'27abcde1234f1z5',phone:'+91 1234-567890',email,city:'Pune',state:'MH',pincode:'012345',registered_address:'Test street',website:'test.example'};
  const putFile=async(index,type='image/png')=>page.locator('input[type=file]').nth(index).setInputFiles({name:'example.png',mimeType:type,buffer:Buffer.from('simulated')});
  const reset=async()=>{await page.evaluate(()=>localStorage.removeItem('hb:payment:1'));await context.setOffline(false);mock.delete('/auth/me');};
  test('W1 hospital registration',async()=>{
    await go('/register/hospital');
    await bad(()=>click('Continue'));
    await layout('wizard');await choices('[name=hospital_type]');
    await probe();
    await fill({...company,hospital_name:name,registration_number:'Example'});
    await click('Continue');
    await probe();
    await fill({contact_person_name:name,contact_person_mobile:mobile,contact_person_designation:'Buyer',contact_person_email:email});
    await click('Back');
    assert.equal(await page.locator('[name=hospital_name]').inputValue(),name);
    await click('Continue');await click('Continue');
    await probe();await fill(identity);
    await bad();
    await page.locator('[name=terms_accepted]').check();
    reply('/auth/register/hospital',session(hospital));
    const body=await once('/auth/register/hospital',rapid);
    assert(body.hospital.pincode==='012345' && body.user.email===email);
    await page.waitForURL('**/hospital');
  });
  test('W2 supplier conditions and upload',async()=>{
    await go('/register/supplier');
    await choices('[name=business_proof_type]');await probe();await fill({...company,company_name:name,business_proof_number:'123'});
    await click('Continue');
    await bad(()=>click('Continue'));
    await page.locator('.choice').first().click();
    await probe();await fill({factory_address:'Test factory',trademark_number:'example',brands:'a,b',states:'MH,KA',service_capability_note:'On site'});
    await click('Continue');
    assert.equal(await page.locator('input[type=file]').count(),5);
    await addEvidence([1,2,3,4]);
    await click('Back');
    await page.locator('[name=has_own_factory]').uncheck();
    await click('Continue');await page.getByText(/Sample purchase invoice/).first().waitFor();await addEvidence([2]);
    await click('Back');await click('Back');
    await page.locator('[name=supplier_type]').selectOption('distributor');
    await click('Continue');await click('Continue');
    await page.getByText(/Dealer authorisation/).first().waitFor();await addEvidence([2]);
    await probe();await fill({account_number:'000001',account_holder_name:name,ifsc:'ABCD0123456'});
    await putFile(0,'text/plain');await show('.field__error');
    assert.equal(calls.length,0);
    reply('/uploads/registration',{url:'/files/'+'a'.repeat(32)+'.png'});
    await once('/uploads/registration',()=>putFile(0));
    reply('/uploads/registration',{},415);
    await once('/uploads/registration',()=>putFile(0));
    await show('.doc-list__link');
    await click('Continue');
    await fill(identity);await page.locator('[name=terms_accepted]').check();
    reply('/auth/register/supplier',session(supplier));
    reply('/suppliers/me',{supplier:{company_name:'Test supplier',supplier_type:'manufacturer'},verification:{verification_status:'verified'},documents:[],categories:[],brands:[],service_locations:[]});
    reply('/suppliers/me/checklist',{checks:[]});
    const body=await once('/auth/register/supplier');
    assert.deepEqual(body.documents.map(d=>d.document_type),['business_proof','dealer_authorisation','iso_13485']);
    assert(!body.supplier.has_own_factory && !body.supplier.factory_address && !body.supplier.trademark_number && body.bank.account_number==='000001');
  });
  test('V1 profile and password',async()=>{
    await go('/account',hospital);
    await show('form');await probe();
    await fill({full_name:name,mobile:'123'});
    const save=()=>click('Save details');
    await bad(save);
    await fill({mobile});
    reply('/auth/profile',{user:hospital});
    await once('/auth/profile',save);
    const pw=identity.password;
    await fill({current_password:'a',new_password:pw,confirm:'wrong'});
    await bad();await fill({confirm:pw});
    reply('/auth/change-password',session(hospital));
    await once('/auth/change-password',rapid);
  });
  test('V2 reset and bad login',async()=>{
    await go('/reset-password?token='+crypto.randomUUID());
    await set({password:identity.password,confirm:'no'});await bad();
    await set({confirm:identity.password});
    reply('/auth/reset-password',{ok:true});await once('/auth/reset-password');
    await page.waitForURL('**/login');
    reply('/auth/login',{},401);
    await fill({email,password:'a'});await once('/auth/login');
    await page.getByText('Incorrect email or password').waitFor();
    reply('/auth/login',session(hospital));
  });
  for(const [route,who,button,path] of [['/hospital/team',hospital,'Invite team member','/team/invite'],['/admin/users',admin,'Add admin','/admin/users']]){
    test('V3 '+route,async()=>{
      reply('/team',{members:[],limit:10});
      reply('/admin/users',{users:[],counts:{}});
      await go(route,who);
      await click(button);
      await choices('dialog select');await probe();await bad();await layout(who===admin?'admin':'team');
      await fill({full_name:name,email,mobile});
      const old=mock.get(path);
      mock.set(path,r=>r.request().method()==='GET'?old(r):r.fulfill({json:{emailed:false}}));
      await once(path,rapid);
    });
  }
  test('V4 marketplace and product',async()=>{
    reply('/products',{products:[],total:0});
    await go('/marketplace');
    await set({q:'x'.repeat(101)});await bad();
    await set({q:'bed'});await submit();await page.waitForURL('**/marketplace?q=bed');
    await set({min_price:'2x'});await by('min_price').blur();
    assert.equal(await by('min_price').inputValue(),'2x');
    reply('/products/demo',{product});
    await go('/products/demo',hospital);
    await page.locator('#qty').fill('1.5');await click('Make an offer');
    assert.equal(calls.length,0);
    await page.locator('#qty').fill('2');await click('Make an offer');
    await probe();await set({offer_amount:'6000',note:'www.example.org'});await bad();
    await set({offer_amount:'5900',note:'Please review'});
    reply('/negotiations',{id:1});reply('/negotiations/1',{negotiation:{status:'open',product,listed_price:6000,side:'buyer'},messages:[]});
    await once('/negotiations');
  });
  test('V5 hospital RFQ',async()=>{
    await go('/hospital/rfqs/new',hospital);
    await click('Add another item');
    await bad();
    await layout('rfq');await toggle();await probe();
    await set({...address,title:name,required_within_days:'0',warranty_years_required:'1.5',quotes_due_days:'90'});
    for(const i of [0,1])await set({['items.'+i+'.category_id']:'2',['items.'+i+'.item_name']:name,['items.'+i+'.quantity']:'1.5'});
    await bad();
    await set({'items.0.quantity':'1','items.1.quantity':'2'});
    reply('/rfqs',{fields:{items:[{}, {quantity:'Review quantity'}]}},422);
    await once('/rfqs');
    assert(await by('items.1.quantity').evaluate(el=>el===document.activeElement));
    await set({'items.1.quantity':'3'});
    reply('/rfqs',{id:1});reply('/rfqs/1',{items,rfq,quotations:[],recipients:{}});
    const body=await once('/rfqs',rapid);
    assert.equal(body.items[1].quantity,'3');
  });
  test('V6 supplier quotation',async()=>{
    reply('/supplier/rfqs/1',{items,rfq});
    await go('/supplier/rfqs/1',supplier);
    await show('form');
    await bad();await layout('quote');await probe();
    await set({'items.0.unit_price':'1','items.1.unit_price':'2',delivery_days:'1',warranty_months:'0',service_charge:'0'});
    reply('/supplier/rfqs/1/quote',{ok:true});
    await once('/supplier/rfqs/1/quote',rapid);
  });
  test('V7 product create/edit and quick update',async()=>{
    reply('/supplier/products/categories',{categories:[{id:2,name:'Demo'}],default_gst_rate:12});
    await go('/supplier/products/new',supplier);
    await show('form');
    await bad();
    await probe();await set({category_id:'2',name,unit_price:'4',gst_rate:'40',min_order_qty:'1',warranty_months:'0'});
    await click('Add a row');
    await layout('product');await toggle();await choices('[data-field=stock_status],[data-field=logistics_type],[data-field=document_type]');
    const path='/supplier/products';
    mock.set(path,r=>r.fulfill({json:{products:[],id:1}}));
    await once(path);
    reply(path+'/1',{product});
    await go(path+'/1',supplier);
    await show('form');
    await choices('[data-field=stock_status]');
    reply(path+'/1/price-stock',{ok:true});
    await once(path+'/1/price-stock',()=>page.locator('form').first().evaluate(f=>f.requestSubmit()));
    reply(path+'/1',{ok:true});
    await once(path+'/1');
  });
  test('F1 checkout uncertainty and 409',async()=>{
    await checkout();
    await toggle();
    const quantity=page.locator('[id^=qty-]').first();
    await quantity.fill('0');await quantity.blur();await submit();assert.equal(calls.length,0);
    await quantity.fill('1');await quantity.blur();
    reply('/cart/checkout',{error:'Review changed prices',details:{code:'CART_PRICE_CHANGED'}},409);
    await once('/cart/checkout');await page.getByText('Review changed prices').waitFor();
    reply('/cart/checkout',{},504);
    await once('/cart/checkout',rapid);await show('form [role=alert]');
    await context.setOffline(true);await context.setOffline(false);await submit();
    assert.equal(calls.length,0);
  });
  test('F2 payment delayed status',async()=>{
    const data=order('hospital',['pay']);
    reply('/orders/1',data);
    await go('/hospital/orders/1',hospital);
    mock.set('/orders/1/pay',r=>r.abort());
    await once('/orders/1/pay',()=>page.getByRole('button',{name:/^Pay /}).first().dblclick());
    await page.getByText(/couldn’t confirm/).waitFor();
    data.actions=[];data.order.status='paid';data.payments=[{id:1,status:'captured',amount:112}];
    reply('/orders/1',data);
    await click('Refresh and review');
    await page.locator('[role=alert]').waitFor({state:'detached'});
    assert.equal(await page.getByRole('button',{name:/^Pay /}).count(),0);
  });
  for(const [route,body,button,action,fields] of [
    ['payouts',{payouts:[{id:1,status:'eligible',net_amount:10}]},'Release','/admin/payouts/1/release',{bank_reference:'TEST'}],
    ['disputes',{disputes:[{id:1,status:'open',refunds:[],total_amount:10}]},'Decide','/admin/disputes/1/resolve',{resolution:'refund',note:'Test decision'}]
  ]) test('F3 '+route,async()=>{
    reply('/admin/'+route,body);reply(action,{},504);
    await go('/admin/'+route,admin);await click(button);await bad();
    await probe();await set(fields);await once(action,rapid);
    await show('dialog [role=alert]');await submit();
    reply('/admin/'+route,{[route]:[]});
    await click('Refresh and review');
    await page.locator('dialog[open]').waitFor({state:'detached'});
    assert.equal(calls.length,0);
  });
  test('S1 session startup and safe return',async()=>{
    let reads=0;
    mock.set('/auth/me',r=>{reads++;return r.fulfill({status:503,json:{error:'SQL exception'}});});
    await go('/hospital/team',hospital);
    await show('.hb-error');
    assert.equal(await page.locator('.shell').count(),0);
    assert.equal(await page.evaluate(()=>!!sessionStorage.length),true);
    assert.doesNotMatch(await page.locator('body').innerText(),/SQL/);
    const count=reads;
    await page.evaluate(()=>window.dispatchEvent(new Event('online')));
    assert.equal(reads,count);
    reply('/team',{members:[],limit:10});
    mock.delete('/auth/me');await click('Try again');await show('.shell');
    reply('/auth/me',{},401);
    await go('/hospital/team?ignored=1#remove',hospital);
    await show('.hb-error');
    assert.equal(await page.evaluate(()=>sessionStorage.length),0);
    await page.locator('.hb-error a').click();
    await show('[name=email]');
    assert.equal(await page.evaluate(()=>history.state.usr.returnTo),'/hospital/team');
    mock.delete('/auth/me');reply('/auth/login',session(hospital));
    await fill({email,password:identity.password});await once('/auth/login');
    await page.waitForURL('**/hospital/team',{timeout:10000});
    await show('.shell');
  });
  test('S2 in-use expiry and wrong role return',async()=>{
    reply('/team',{},401);
    await go('/hospital/team',hospital);
    await show('.hb-error');
    await page.locator('.hb-error a').click();
    reply('/auth/login',session({...hospital,hospitalRole:'doctor'}));
    await fill({email,password:identity.password});await once('/auth/login');
    await page.waitForURL('**/hospital');
    reply('/auth/login',session(hospital));
  });
  test('S3 offline startup and malformed response',async()=>{
    mock.set('/auth/me',r=>r.abort());
    await go('/hospital',hospital);await show('.hb-error');
    assert(await page.evaluate(()=>!!sessionStorage.length));
    mock.set('/auth/me',r=>r.fulfill({body:'<html>diagnostic</html>'}));
    await click('Try again');
    await page.getByText(/unreadable/).waitFor();
    mock.delete('/auth/me');
    await click('Try again');await show('.shell');
  });
  test('S4 detail statuses and deadline',async()=>{
    for(const status of [400,403,404,409,410,413,415,422,429,500,502,503,504]){
      reply('/orders/1',{error:'SQL exception'},status,{'Retry-After':'2'});
      await go('/hospital/orders/1',hospital);
      await show('.shell .hb-error');
      assert.match(await page.locator('.hb-error').innerText(),new RegExp(String(status)));
      assert.doesNotMatch(await page.locator('.hb-error').innerText(),/SQL/);
      if(status===429){
        assert(await page.locator('.hb-error button').isDisabled());
        await page.getByRole('timer').waitFor({state:'detached'});
        reply('/orders/1',order('hospital',[]));
        await click('Try again');
        await page.getByRole('heading',{name:'Example',exact:true}).waitFor();
      }
    }
  });
  test('S5 roles',async()=>{
    for(const [who,path] of [
      ...['hospital_admin','purchase_manager','purchase_executive','doctor','biomedical_engineer'].map(hospitalRole=>[{...hospital,hospitalRole},'hospital']),
      ...['owner','sales','operations','service'].map(supplierRole=>[{...supplier,supplierRole},'supplier']),
      ...['super_admin','support','verifier','catalog_manager'].map(adminRole=>[{...admin,adminRole},'admin'])
    ]){
      reply('/reports/summary',{
        totals:{orders:0},party:path,statuses:[],products:[],
        range:{from:'2028-02-29',to:'2028-02-29'},period:{grain:'day'},
        events:{metrics:[{key:'placed',label:'Placed order value'}],totals:{placed:0},series:[{bucket:'2028-02-29',placed:0}]},
      });
      await go('/'+path+'/reports',who);
      const allowed=['hospital_admin','purchase_manager','owner','operations','super_admin','support'].includes(who[path+'Role']);
      if(allowed){
        if(path==='hospital')await page.getByLabel('Period').selectOption('custom');
        await show('[data-field=from]');
        await set({from:'2030-01-01',to:'2028-02-29'});
        await show('[aria-invalid=true]');
        await set({from:'2028-02-29'});
        await page.getByText('No orders placed in this period.').waitFor();
      }else await page.getByText('Error 403').waitFor();
    }
  });
  test('D1 service and warranty',async()=>{
    reply('/warranties',{warranties:[{id:1,item_name:'Demo'}]});
    await go('/hospital/warranty',hospital);await click('Edit serial');
    await page.getByLabel('Serial number').fill('X'.repeat(101));await click('Save');
    assert.equal(calls.length,0);
    await page.getByLabel('Serial number').fill('000001');
    await page.getByLabel('Installation date').fill('2024-02-29');
    reply('/warranties/1',{ok:true});await once('/warranties/1',()=>click('Save'));
    await go('/hospital/service/new',hospital);await show('form');await bad();
    await probe();await set({warranty_id:'1',issue_summary:'Example issue',description:'Check motor',priority:'high'});
    reply('/service-requests',{id:1,ticket_number:'Example'});
    reply('/service-requests/1',{request:{ticket_number:'Example',status:'open',priority:'high'},updates:[]});
    await once('/service-requests');await page.waitForURL('**/hospital/service/1');
    reply('/service-requests/1/updates',{ok:true});
    for (const party of ['hospital','supplier']){
      await go('/'+party+'/service/1',party==='supplier'?supplier:hospital);
      await set({message:'x'});await bad();
      await set({message:'Please check'});
      if(party==='supplier')await set({status:'in_progress'});
      await once('/service-requests/1/updates');
    }
  });
  test('D2 counteroffers',async()=>{
    for(const party of ['hospital','supplier']){
      reply('/negotiations/1',{negotiation:{status:'open',product,listed_price:6000,side:party==='hospital'?'buyer':'supplier',can_accept:true},messages:[]});
      await go('/'+party+'/negotiations/1',party==='hospital'?hospital:supplier);
      await set({offer_amount:'6001',note:'www.example.org'});await bad();
      await set({offer_amount:'6000',note:'Example offer'});
      reply('/negotiations/1/messages',{ok:true});
      await once('/negotiations/1/messages',rapid);
      await once('/negotiations/1/messages',()=>click('Accept the latest offer'));
    }
  });
  test('D3 dispatch and offline receipt',async()=>{
    reply('/orders/1',order('supplier',['dispatch']));
    await go('/supplier/orders/1',supplier);
    await click('Mark as dispatched');await bad();
    await probe();await set({carrier_name:'Courier',tracking_reference:'0001',supplier_invoice_number:'TEST'});
    await putFile(0,'text/plain');await show('.field__error');
    reply('/uploads',{url:'/files/'+'e'.repeat(32)+'.png'});
    await once('/uploads',()=>putFile(0));
    reply('/orders/1/dispatch',{ok:true});await once('/orders/1/dispatch');
    reply('/orders/1',order('admin',[]));
    await go('/admin/orders/1',admin);await click('Record a payment');
    await probe();await set({amount:'112.006',reference:'TEST'});await bad();
    await set({amount:'112',reference:'0001',method:'cheque'});
    reply('/admin/orders/1/payments',{paid:true});
    const sent=await once('/admin/orders/1/payments',rapid);
    assert.equal(sent.amount,112);assert.equal(sent.reference,'0001');
  });
  test('D4 order reasons',async()=>{
    for(const [key,party,label] of [['reject','supplier','Decline order'],['cancel','hospital','Cancel order'],['dispute','hospital','Report a problem']]){
      reply('/orders/1',order(party,[key]));
      await go('/'+party+'/orders/1',party==='supplier'?supplier:hospital);
      await click(label);
      await page.locator('textarea').fill('x'.repeat(key==='dispute'?2001:501));await bad();
      await page.locator('textarea').fill(key==='cancel'?'':'Test reason for this action');
      reply('/orders/1/'+key,{ok:true});await once('/orders/1/'+key);
    }
  });
  test('D5 manual orders',async()=>{
    reply('/admin/manual-requests',{requests:[{id:1,status:'new',source:'cart'}]});
    reply('/admin/lookup/hospitals',{hospitals:[{id:1,hospital_name:'Demo'}]});
    reply('/admin/lookup/suppliers',{suppliers:[{id:1,company_name:'Demo'}]});
    await go('/admin/manual',admin);await click('Create an order');
    await click('Add an item');await bad();
    await layout('manual');await toggle();await probe();
    await set({hospital_id:'1',supplier_id:'1',...address,freight:'0',installation:'0',service:'0'});
    for(const i of [0,1])await set({['items.'+i+'.item_name']:'Example',['items.'+i+'.unit_price']:'100.25'});
    reply('/admin/orders',{orders:[{id:1}]});
    await once('/admin/orders',rapid);
    await page.locator('dialog[open]').waitFor({state:'detached'});
    await click('Create order');
    await set({freight:'-1'});await bad();await set({freight:'0',payment_terms:'Example'});
    await once('/admin/orders',rapid);
  });
  test('D6 settings',async()=>{
    reply('/admin/settings',{settings:[{setting_key:'online_order_cap',setting_value:'100'}]});
    await go('/admin/settings',admin);
    await set({value:'-1'});await click('Save');await show('[aria-invalid=true]');
    assert.equal(calls.length,0);
    reply('/admin/settings/online_order_cap',{ok:true});
    await set({value:'0'});await once('/admin/settings/online_order_cap',()=>click('Save'));
  });
  test('D7 verification',async()=>{
    for(const kind of ['suppliers','hospitals']){
      const root='/admin/'+kind;
      const row={id:1,supplier_type:'manufacturer',hospital_type:'private',business_proof_type:'udyam',verification_status:'under_review'};
      reply(root,{[kind]:[row]});
      reply(root+'/1',{hospital:row,supplier:row,evidence:{evidence_type:'facility_registration',issuing_authority:'Test authority',certificate_url:'/files/'+'a'.repeat(32)+'.pdf'},verification:{verification_status:'under_verification'},required_checks:[{key:'test',label:'Test check'}],bank_accounts:[],terms_acceptances:[],documents:[],categories:[],brands:[]});
      await go(root,admin);await page.locator('.queue__item').first().click();
      if(kind==='suppliers')await page.getByText('Test check').click();
      else {
        await page.getByLabel('Test check').check();
        await page.getByLabel('Registry reference or confirmation details').fill('Test registry record');
      }
      await click('Reject');
      await by('reason').fill('bad');await by('reason').blur();await show('[aria-invalid=true]');
      await by('reason').fill('Example reason');
      reply(root+'/1/reject',{ok:true});
      await once(root+'/1/reject',()=>page.locator('dialog .btn--danger').click());
    }
  });
  test('D8 moderation and suspension',async()=>{
    reply('/admin/products',{products:[product]});
    reply('/admin/products/1',{product:{...product,status:'pending_approval'},images:[],documents:[]});
    await go('/admin/products',admin);await page.locator('.queue__item').first().click();
    await click('Send back');await bad();await page.locator('textarea').fill('Example reason');
    reply('/admin/products/1/reject',{ok:true});await once('/admin/products/1/reject');
    reply('/admin/users',{users:[{id:3,user_type:'admin',status:'active',admin_role:'support',full_name:'Sample'}],counts:{}});
    await go('/admin/users',admin);await click('Suspend');
    await bad();await page.locator('textarea').fill('Example reason');
    reply('/admin/users/3/suspend',{ok:true});await once('/admin/users/3/suspend');
  });
  test('D9 RFQ acceptance',async()=>{
    reply('/rfqs/1',{items,rfq,quotations:[{id:1,company_name:'Demo',items:[],status:'submitted'}],recipients:{}});
    await go('/hospital/rfqs/1',hospital);
    reply('/rfqs/1/accept',{},504);
    await once('/rfqs/1/accept',()=>page.getByRole('button',{name:/Accept quotation/}).dblclick());
    await show('.alert--warn');
    assert(await page.getByRole('button',{name:/Accept quotation/}).isDisabled());
  });
  test('E1 verification links and resend',async()=>{
    await go('/verify-email?token=bad');
    await page.getByText(/invalid. Request/).waitFor();
    assert.equal(calls.length,0);
    reply('/auth/verify-email',{ok:true});
    await go('/verify-email?token='+crypto.randomUUID());
    await page.getByRole('heading',{name:'Email confirmed'}).waitFor();
    assert.equal(calls.length,1);
    assert.equal(calls.shift().path,'/auth/verify-email');
    await go('/hospital',{...hospital,emailVerified:false,email});
    reply('/auth/resend-verification',{ok:true});
    await once('/auth/resend-verification',()=>click('Send it again'));
  });
  test('E2 identity management',async()=>{
    const user={id:3,status:'active',role:'doctor',full_name:'Sample',user_type:'admin',admin_role:'support'};
    reply('/team',{members:[user],limit:10});
    reply('/team/3/role',{ok:true});
    await go('/hospital/team',hospital);
    await once('/team/3/role',()=>page.locator('select').first().selectOption('purchase_manager'));
    reply('/team/3/deactivate',{ok:true});
    await click('Remove');
    await once('/team/3/deactivate',()=>page.locator('dialog .btn--danger').click());
    reply('/admin/users',{users:[user],counts:{}});
    reply('/admin/users/3/role',{ok:true});
    await go('/admin/users',admin);
    await once('/admin/users/3/role',()=>page.locator('select').first().selectOption('verifier'));
    await page.locator('input[type=search]').fill('q'.repeat(101));
    await show('#search-hint');
  });
  test('E3 cart edit and duplicate payment capture',async()=>{
    reply('/products/demo',{product});
    await go('/products/demo',hospital);
    reply('/cart/items',{ok:true});
    await once('/cart/items',()=>click('Add to cart'));
    await page.waitForURL('**/hospital/cart');
    reply('/cart/items/2',{ok:true});
    const qty=page.locator('[id^=qty-]').first();
    await qty.fill('3');
    const edited=await once('/cart/items/2',()=>qty.blur());assert.equal(edited.quantity,3);
    reply('/orders/1',order('hospital',['pay']));
    reply('/orders/1/pay',{mode:'mock',amount_paise:11200,razorpay_order_id:'example'});
    await go('/hospital/orders/1',hospital);
    await once('/orders/1/pay',()=>page.getByRole('button',{name:/^Pay /}).first().click());
    reply('/payments/mock-capture',{},504);
    await once('/payments/mock-capture',()=>page.getByRole('button',{name:'Simulate payment'}).dblclick());
    await page.getByText(/couldn’t confirm/).waitFor();
    assert.equal(await page.getByRole('button',{name:/^Pay /}).count(),0);
  });
  test('E4 product upload and specification rows',async()=>{
    reply('/supplier/products/categories',{categories:[{id:2,name:'Demo'}],default_gst_rate:12});
    await go('/supplier/products/new',supplier);
    await show('form');
    await set({category_id:'2',name,unit_price:'1',gst_rate:'0',min_order_qty:'1'});
    await set({'specifications.key':'Height'});
    await by('specifications.Height').fill('x'.repeat(301));await bad();
    await by('specifications.Height').fill('20 cm');
    await click('Add a row');
    await page.getByRole('button',{name:'Remove this row'}).last().click();
    await putFile(0,'application/pdf');await show('.field__error');
    let finish;
    mock.set('/uploads',route=>new Promise(resolve=>{finish=async()=>{await route.fulfill({json:{url:'/uploads/'+'c'.repeat(32)+'.png'}});resolve();};}));
    await once('/uploads',()=>putFile(0));
    await submit();
    await page.getByText('Wait for uploads to finish before continuing.').waitFor();
    assert.equal(calls.length,0);
    await finish();await page.locator('[data-uploading=true]').waitFor({state:'detached'});
    reply('/uploads',{url:'/uploads/'+'d'.repeat(32)+'.png'});
    await set({document_type:'manual'});
    await once('/uploads',()=>putFile(1));
    reply('/supplier/products',{products:[],id:1});
    const sent=await once('/supplier/products');
    assert.equal(sent.specifications.Height,'20 cm');
    assert.equal(sent.images.length,1);
    assert.equal(sent.documents[0].document_type,'manual');
  });
  test('E5 RFQ cancel decline and existing quote',async()=>{
    reply('/rfqs/1',{items,rfq,quotations:[],recipients:{}});
    reply('/rfqs/1/cancel',{ok:true});
    await go('/hospital/rfqs/1',hospital);
    await click('Cancel this RFQ');await once('/rfqs/1/cancel');
    reply('/supplier/rfqs/1',{items,rfq});
    reply('/supplier/rfqs/1/decline',{ok:true});
    await go('/supplier/rfqs/1',supplier);
    await click('Not for us');
    await once('/supplier/rfqs/1/decline',()=>page.locator('dialog form').evaluate(f=>f.requestSubmit()));
    const quotation={status:'submitted',freight_charge:0,installation_charge:0,service_charge:0,delivery_days:1,warranty_months:0,valid_until:'2030-12-31',
      items:items.map(({id})=>({rfq_item_id:id,unit_price:100,gst_rate:0}))};
    reply('/supplier/rfqs/1',{items,rfq,quotation});
    await go('/supplier/rfqs/1',supplier);
    assert.equal(await by('warranty_months').inputValue(),'0');
    reply('/supplier/rfqs/1/quote',{ok:true});await once('/supplier/rfqs/1/quote');
    reply('/supplier/rfqs/1/withdraw',{ok:true});await once('/supplier/rfqs/1/withdraw',()=>click('Withdraw my quotation'));
  });
  test('E6 transition controls and filters',async()=>{
    const actions=[
      ['confirm','Confirm order'],['mark-delivered','Mark as delivered'],['mark-installed','Mark as installed'],
      ['confirm-delivery','Confirm delivery'],['confirm-installation','Confirm installation'],
    ];
    for (const party of ['hospital','supplier']) {
      const group=party==='hospital'?actions.slice(3):actions.slice(0,3);
      reply('/orders/1',order(party,group.map(([k])=>k.replaceAll('-','_'))));
      await go('/'+party+'/orders/1',party==='hospital'?hospital:supplier);
      for(const [path,label] of group){
        reply('/orders/1/'+path,{ok:true});
        await once('/orders/1/'+path,()=>click(label));
      }
    }
    reply('/orders',{orders:[]});
    await go('/hospital/orders',hospital);
    await show('.segmented');
    for(const button of await page.locator('.segmented button').all()) await button.click();
    await show('.empty');
    reply('/cart/items/2',{ok:true});await go('/hospital/cart',hospital);
    await once('/cart/items/2',()=>click('Remove'));
    reply('/negotiations/1',{negotiation:{status:'open',product,listed_price:6000,side:'buyer'},messages:[]});
    reply('/negotiations/1/close',{ok:true});
    await go('/hospital/negotiations/1',hospital);
    await once('/negotiations/1/close',()=>click('Walk away'));
    reply('/negotiations/1',{negotiation:{status:'agreed',product,listed_price:6000,side:'buyer',can_add_to_cart:true,agreed_price:5700},messages:[]});
    await go('/hospital/negotiations/1',hospital);
    reply('/cart/items/negotiated',{ok:true});
    await once('/cart/items/negotiated',()=>page.getByRole('button',{name:/Add to cart at/}).click());
  });
  test('E7 notifications and team actions',async()=>{
    reply('/notifications/unread-count',{unread:1});
    reply('/notifications',{unread:1,notifications:[{id:1,title:'Sample notice',is_read:false}]});
    reply('/notifications/read-all',{ok:true});
    await go('/hospital',hospital);
    await page.getByRole('button',{name:/Notifications/}).first().click();
    await once('/notifications/read-all',()=>click('Mark all as read'));
    const m={id:3,role:'doctor',full_name:'Sample',user_type:'admin',admin_role:'support'};
    for(const [status,action,label] of [['invited','resend','Send again'],['suspended','reactivate','Add back']]){
      reply('/team',{members:[{...m,status}],limit:10});
      reply('/team/3/'+action,{ok:true});
      await go('/hospital/team',hospital);
      await once('/team/3/'+action,()=>click(label));
    }
    for(const [status,action,label] of [['active','send-reset','Reset link'],['suspended','activate','Reactivate']]){
      reply('/admin/users',{users:[{...m,status}],counts:{}});
      reply('/admin/users/3/'+action,{ok:true});
      await go('/admin/users',admin);await once('/admin/users/3/'+action,()=>click(label));
    }
    reply('/service-requests/1',{request:{ticket_number:'Example',status:'open',priority:'high'},updates:[]});
    reply('/service-requests/1/close',{ok:true});
    await go('/hospital/service/1',hospital);
    await once('/service-requests/1/close',()=>click('Close request'));
  });
  test('E8 marketplace search, price and history',async()=>{
    reply('/products',{total:0,products:[]});
    await go('/marketplace?min_price=1.5');
    await show('[data-field=min_price]');
    await set({category:'test',supplier_type:'manufacturer',sort:'price_asc',max_price:'5.5'});
    await page.locator('input[type=checkbox]').first().check();
    await click('Clear filters');await page.waitForURL('**/marketplace');
    await page.goBack();assert.equal(await by('max_price').inputValue(),'5.5');
    await page.goForward();assert.equal(await by('max_price').inputValue(),'');
    await by('q').focus();await page.keyboard.insertText('test');
    await page.keyboard.press('Enter');
    await page.waitForURL('**/marketplace?q=test');
  });
  test('E9 safe login targets',async()=>{
    reply('/auth/login',session(hospital));
    for(const path of ['//invalid.example','/hospital/../admin','/login','/hospital/%2e%2e/admin','/hospital/cart?token=x','/admin/users','/hospital/unknown','/hospital/orders/1#x','/hospital/\\admin']){
      await go('/login');
      await page.evaluate(path=>{
        history.replaceState({...history.state,usr:{returnTo:path}},'', '/login');
        dispatchEvent(new PopStateEvent('popstate'));
      },path);
      await login();
    }
  });
  test('E10 approve queues',async()=>{
    for(const kind of ['suppliers','hospitals']){
      const root='/admin/'+kind;
      const row={id:1,supplier_type:'manufacturer',hospital_type:'private',business_proof_type:'udyam',verification_status:'under_review'};
      reply(root,{[kind]:[row]});
      reply(root+'/1',{hospital:row,supplier:row,verification:{verification_status:'under_verification'},required_checks:[{key:'test',label:'Test check'}],bank_accounts:[],terms_acceptances:[],documents:[],categories:[],brands:[],
        evidence:{evidence_type:'facility_registration',issuing_authority:'Synthetic Registry',certificate_url:'/files/'+'a'.repeat(32)+'.pdf'}});
      await go(root,admin);await page.locator('.queue__item').first().click();
      if(kind==='suppliers')await page.getByText('Test check').click();
      else {
        await page.getByLabel('Test check').check();
        await page.getByLabel('Registry reference or confirmation details').fill('Synthetic reference');
      }
      reply(root+'/1/verify',{ok:true});
      await once(root+'/1/verify',()=>click(kind==='suppliers'?'Verify supplier':'Verify hospital'));
    }
  });
  test('E11 product actions',async()=>{
    for(const [status,action,label] of [['draft','submit','Send for approval'],['approved','deactivate','Take offline'],['inactive','activate','Put online']]){
      reply('/supplier/products',{products:[{...product,status}]});
      reply('/supplier/products/1/'+action,{ok:true});
      await go('/supplier/products',supplier);
      await once('/supplier/products/1/'+action,()=>click(label));
    }
    reply('/admin/products',{products:[product]});
    reply('/admin/products/1',{product:{...product,status:'pending_approval'},images:[],documents:[]});
    reply('/admin/products/1/approve',{ok:true});
    await go('/admin/products',admin);await page.locator('.queue__item').first().click();
    await once('/admin/products/1/approve',()=>click('Approve'));
  });
  test('E12 report range and export',async()=>{
    reply('/reports/summary',{totals:{orders:0},months:[],party:'hospital'});
    await go('/hospital/reports',hospital);
    const periodSelect=page.getByLabel('Period');
    for(const period of ['Today','This week','Last week','This month','Last three months','This financial year','Last 12 months'])await periodSelect.selectOption({label:period});
    await periodSelect.selectOption('custom');
    await set({from:'2028-02-29',to:'2028-03-01'});
    let query;
    mock.set('/reports/orders.xlsx',r=>{
      query=new URL(r.request().url()).search;
      return r.fulfill({body:'mock',contentType:'application/octet-stream'});
    });
    await Promise.all([page.waitForEvent('download'),click('Download Excel')]);
    assert.equal(query,'?from=2028-02-29&to=2028-03-01');
    assert.equal(calls.length,0);
  });
  test('E13 manual request status and stacked notices',async()=>{
    reply('/admin/manual-requests',{requests:[{id:1,status:'new',source:'cart'}]});
    reply('/admin/manual-requests/1',{ok:true});
    await go('/admin/manual',admin);
    await page.setViewportSize({width:320,height:568});
    for(const [label,status] of [['Mark contacted','contacted'],['Close','closed']]){
      const body=await once('/admin/manual-requests/1',()=>click(label));
      assert.equal(body.status,status);
    }
    await page.locator('.toast').nth(1).waitFor();
    assert(await page.locator('.toast').evaluateAll(nodes=>nodes.every(n=>{
      const rect=n.getBoundingClientRect();
      return rect.left>=0 && rect.right<=innerWidth && rect.top>=0 && rect.bottom<=innerHeight;
    })));
    assert(await page.evaluate(()=>document.querySelector('.toast-content').getBoundingClientRect().bottom <= document.querySelector('.toasts').getBoundingClientRect().top + 1));
    await snap('toasts-320');
    await page.setViewportSize({width:1280,height:800});
  });
  test('S6 late add result and detail navigation',async()=>{
    const next=async path=>page.evaluate(path=>{
      history.pushState({...history.state,key:crypto.randomUUID()},'',path);
      dispatchEvent(new PopStateEvent('popstate'));
    },path);
    reply('/products/demo',{product});
    reply('/products/other',{product:{...product,id:2,name:'Other bed'}});
    await go('/products/demo',hospital);
    let finish;
    mock.set('/cart/items',route=>new Promise(resolve=>{
      finish=async()=>{await route.fulfill({json:{ok:true}});resolve();};
    }));
    await page.locator('#qty').fill('8');
    await once('/cart/items',()=>click('Add to cart'));
    await next('/products/other');
    await page.getByRole('heading',{name:'Other bed'}).first().waitFor();
    await finish();await page.waitForTimeout(400);
    assert.equal(new URL(page.url()).pathname,'/products/other');
    assert.equal(await page.locator('#qty').inputValue(),'1');
    assert.equal(calls.length,0);
  });
  test('E14 dashboard requests and pending review',async()=>{
    for(const status of ['unverified','rejected']){
      reply('/hospitals/me',{hospital:{hospital_name:'Test hospital',verification_status:status},role:'hospital_admin',
        evidence:{evidence_type:'facility_registration',issuing_authority:'Test authority',certificate_url:'/files/'+'a'.repeat(32)+'.pdf'}});
      reply('/hospitals/me/verification-evidence',{ok:true});
      reply('/hospitals/me/request-verification',{ok:true});
      await go('/hospital',hospital);
      await click('Submit for verification');
      await page.getByText('Verification requested',{exact:true}).waitFor();
      assert.deepEqual(calls.splice(0).map(c=>c.path),['/hospitals/me/verification-evidence','/hospitals/me/request-verification']);
    }
    reply('/suppliers/me',{supplier:{company_name:'Test supplier',supplier_type:'manufacturer'},verification:{verification_status:'rejected'},documents:[],categories:[],brands:[],service_locations:[]});
    reply('/suppliers/me/checklist',{checks:[]});
    reply('/suppliers/me/reapply',{ok:true});
    await go('/supplier',supplier);await once('/suppliers/me/reapply',()=>click('Apply again'));
    const row={id:1,supplier_type:'manufacturer',business_proof_type:'udyam',verification_status:'pending'};
    reply('/admin/suppliers',{suppliers:[row]});
    reply('/admin/suppliers/1',{supplier:row,verification:row,required_checks:[],bank_accounts:[],terms_acceptances:[],documents:[],categories:[],brands:[]});
    reply('/admin/suppliers/1/start-verification',{ok:true});
    await go('/admin/suppliers',{...admin,adminRole:'verifier'});
    await page.locator('.queue__item').first().click();
    await once('/admin/suppliers/1/start-verification',()=>click('Start verification'));
  });
  test('E15 explicit reconciliation and notification',async()=>{
    reply('/admin/disputes',{disputes:[{id:1,status:'open',refunds:[],total_amount:10}]});
    reply('/admin/disputes/1/reconcile-refunds',{pending:true});
    await go('/admin/disputes',admin);
    await once('/admin/disputes/1/reconcile-refunds',()=>click('Check refund status'));
    await page.getByText(/dispute remains open/).waitFor();
    reply('/notifications/unread-count',{unread:1});
    reply('/notifications',{unread:1,notifications:[{id:1,title:'Test notice',is_read:false,entity_type:'order',entity_id:1}]});
    reply('/notifications/1/read',{ok:true});
    reply('/orders/1',order('hospital',[]));
    await go('/hospital',hospital);
    await page.getByRole('button',{name:/Notifications/}).first().click();
    await once('/notifications/1/read',()=>page.getByText('Test notice').first().click());
    await page.waitForURL('**/hospital/orders/1');
  });
  test('E16 synthetic EMI callback and lost verification',async()=>{
    const data={...order('hospital',['pay']),emi_eligible:true};
    reply('/orders/1',data);
    reply('/orders/1/pay',{mode:'synthetic',amount_paise:11200,emi_eligible:true,currency:'INR',razorpay_order_id:'synthetic'});
    await go('/hospital/orders/1',hospital);
    // Local stand-in only. No provider script, SDK, key or transport.
    await page.evaluate(()=>{
      window.Razorpay=class {
        constructor(options){this.options=options;}
        open(){
          if(this.options.amount!==11200 || this.options.config.display.sequence[0]!=='block.emi')throw Error('EMI options');
          window.simulateCompletion=()=>this.options.handler({razorpay_order_id:'synthetic'});
        }
      };
    });
    await once('/orders/1/pay',()=>click('Pay via EMI'));
    mock.set('/payments/verify',route=>route.abort());
    await once('/payments/verify',()=>page.evaluate(()=>window.simulateCompletion()));
    await page.getByText(/couldn’t confirm/).waitFor();
    data.actions=[];data.order.status='paid';reply('/orders/1',data);
    await click('Refresh and review');
    await page.locator('[role=alert]').waitFor({state:'detached'});
    assert.equal(await page.getByRole('button',{name:/^Pay /}).count(),0);
  });
  test('P1 concurrent tabs, duplicate callback, 202 and reload',async()=>{
    const data=order('hospital',['pay']);
    reply('/orders/1',data);
    reply('/orders/1/pay',{mode:'synthetic',amount_paise:11200,currency:'INR',razorpay_order_id:'synthetic'});
    await go('/hospital/orders/1',hospital);
    await page.evaluate(()=>{
      window.Razorpay=class {
        constructor(opts){this.opts=opts;}
        open(){window.complete=()=>this.opts.handler({razorpay_order_id:'synthetic'});}
      };
    });
    const pay=p=>p.getByRole('button',{name:/^Pay /}).first();
    await once('/orders/1/pay',()=>pay(page).click());
    const tab=await context.newPage();
    try {
      await tab.goto('/login');
      await tab.evaluate(()=>sessionStorage.setItem('hb_token',crypto.randomUUID()));
      await tab.goto('/hospital/orders/1');
      await pay(tab).click();
      await tab.getByText(/other tab/).waitFor();
      assert.equal(calls.length,0);
      let finish;
      const pending=new Promise(resolve=>finish=resolve);
      mock.set('/payments/verify',async route=>{
        await pending;
        await route.fulfill({status:202,json:{pending:true,status:'awaiting_capture'}});
      });
      const sent=page.waitForRequest(r=>r.url().endsWith('/payments/verify'));
      const verified=page.evaluate(()=>Promise.all([window.complete(),window.complete()]));
      await sent;
      await tab.getByText(/couldn’t confirm/).waitFor();
      assert.equal(await pay(tab).count(),0);
      assert.equal(await pay(page).count(),0);
      finish();await verified;
      assert.deepEqual(calls.splice(0).map(c=>c.path),['/payments/verify']);
      await page.getByText(/couldn’t confirm/).waitFor();
      assert.equal(await page.getByText('Payment received').count(),0);
      await page.reload();
      await page.getByText(/couldn’t confirm/).waitFor();
      assert.equal(await pay(page).count(),0);
      for(const status of ['pending','empty']){
        reply('/orders/1/payment-status',{status});
        await once('/orders/1/payment-status',()=>click('Refresh and review'));
        assert.equal(await pay(page).count(),0);
      }
      data.order.status='paid';data.actions=[];
      reply('/orders/1',data);
      await click('Refresh and review');
      await page.getByText(/couldn’t confirm/).waitFor({state:'detached'});
      assert.equal(await pay(page).count(),0);
    } finally {await tab.close();}
  });
  test('P2 confirmed failure, explicit retry, dismissal and successful verification',async()=>{
    const data=order('hospital',['pay']);
    reply('/orders/1',data);
    reply('/orders/1/pay',{status:'pending'},202);
    await go('/hospital/orders/1',hospital);
    const pay=()=>page.getByRole('button',{name:/^Pay /}).first().click();
    await once('/orders/1/pay',pay);
    await page.getByText(/couldn’t confirm/).waitFor();
    reply('/orders/1/payment-status',{status:'failed'});
    await once('/orders/1/payment-status',()=>click('Refresh and review'));
    await page.getByText(/No completed payment/).waitFor();
    reply('/orders/1/pay',{mode:'synthetic',amount_paise:11200,currency:'INR',razorpay_order_id:'synthetic'});
    await page.evaluate(()=>{
      window.Razorpay=class {
        constructor(opts){this.opts=opts;}
        open(){window.checkoutOptions=this.opts;}
      };
    });
    await once('/orders/1/pay',pay);
    await page.evaluate(()=>window.checkoutOptions.modal.ondismiss());
    await once('/orders/1/pay',pay);
    data.order.status='paid';data.actions=[];
    reply('/orders/1',data);
    reply('/payments/verify',{ok:true,order_id:1});
    await once('/payments/verify',()=>page.evaluate(()=>window.checkoutOptions.handler({razorpay_order_id:'synthetic'})));
    await page.getByText('Payment received',{exact:true}).waitFor();
    assert.equal(await page.getByRole('button',{name:/^Pay /}).count(),0);
    assert.equal(await page.evaluate(()=>localStorage.getItem('hb:payment:1')),null);
  });
  test('E17 paging and admin filters',async()=>{
    mock.set('/products',route=>route.fulfill({json:{products:[{...product,slug:'demo'}],pages:2,total:2,
      page:Number(new URL(route.request().url()).searchParams.get('page')||1)}}));
    await go('/marketplace');
    await click('Next');await page.getByText('Page 2 of 2').waitFor();
    await click('Previous');await page.getByText('Page 1 of 2').waitFor();
    for(const [path,endpoint,key] of [
      ['products','products','products'],['manual','manual-requests','requests'],['disputes','disputes','disputes'],
      ['payouts','payouts','payouts'],['suppliers','suppliers','suppliers'],['hospitals','hospitals','hospitals'],['users','users','users']
    ]){
      reply('/admin/'+endpoint,{[key]:[],counts:{}});
      await go('/admin/'+path,admin);
      const buttons=page.locator(path==='users'?'.utab':'.segmented button');
      await buttons.first().waitFor();
      assert(await buttons.count()>1);
      for(const button of await buttons.all()){
        await button.click();
        assert.equal(await button.getAttribute('aria-pressed'),'true');
      }
    }
  });
  test('E18 denied routes',async()=>{
    for(const [person,paths] of [
      [{...hospital,hospitalRole:'doctor'},['/hospital/cart','/hospital/rfqs/new','/hospital/negotiations','/hospital/negotiations/1','/hospital/team']],
      [{...admin,adminRole:'catalog_manager'},['/admin/manual','/admin/disputes','/admin/payouts','/admin/settings','/admin/users','/admin/suppliers','/admin/hospitals']],
      [{...admin,adminRole:'support'},['/admin/products']],
    ])for(const path of paths){
      await go(path,person);await page.getByText('Error 403').waitFor();
      assert.equal(await page.locator('form').count(),0);
    }
  });
  let failed=0;
  for(const [name,run] of tests){
    if(process.env.HB_CASE && !new RegExp(process.env.HB_CASE).test(name))continue;
    await reset();
    console.log('RUN',name);
    try{
      await run();
      assert.equal(calls.length,0);
      assert.deepEqual(unexpected,[]);
      console.log('OK',name);
    }catch(e){
      failed++;
      console.log('FAIL',name,e.name,e.stack.split('\n').filter(l=>l.includes('browser.mjs:')).slice(0,2).map(l=>l.trim().split('browser.mjs:').pop()),unexpected.map(x=>x.split('?')[0]),calls.map(c=>c.path));
      console.log('UI',await page.locator('h1, .field__error,.hb-error h2').allTextContents().then(a=>a.map(t=>t.slice(0,45))));
      calls.length=0;unexpected.length=0;
    }
  }
  assert.equal(failed,0);
  assert.deepEqual(unexpected,[]);
  assert.equal(calls.length,0);
  console.log('PASS');
} finally {
  await browser?.close();
  await server.close();
}
