
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, writeFile, mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { createHash } from "node:crypto";
import { createApp } from "../server/dist/src/app.js";
import { createAuth } from "../server/dist/src/auth.js";
import { validateStaticRoot } from "../server/dist/src/static.js";
import { createNotionAdapter } from "../server/dist/notion/adapter.js";
import { createProviderBudget } from "../server/dist/notion/provider-budget.js";
import { makeFakeClient, makeNotionPage } from "../server/dist/notion/test-support.js";

assert.equal(process.env.AQ_OFFLINE,"1");
for (const key of ["NOTION_TOKEN","NOTION_DATA_SOURCE_ID","GITHUB_OAUTH_CLIENT_ID","GITHUB_OAUTH_CLIENT_SECRET","GITHUB_ALLOWED_IDS","APP_ORIGIN"]) assert(!process.env[key], "Unexpected provider configuration");
const evidence = process.argv[2] ? resolve(process.argv[2]) : await mkdtemp(join(tmpdir(), "aq-r07f-browser-"));
await mkdir(evidence,{recursive:true});
const staticRoot = await validateStaticRoot(resolve("frontend/dist"));
const chrome = process.env.AQ_TEST_CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const seedId = "22222222-2222-2222-2222-222222222222";
const createdId = "33333333-3333-3333-3333-333333333333";
const seedTitle = "Synthetic private fixture";
const summary = [];
const keyboardOnly = process.argv.includes("--custom-keyboard-only");
function text(items){return items?.map(i=>i.text?.content??i.plain_text??"").join("")??"";}
async function fixture(port) {
  const base = "http://127.0.0.1:" + port;
  let clock = 0, identity = 42, expectedChallenge = "", oauthCalls = 0, holdQuery;
  const rows = new Map([[seedId,makeNotionPage({id:seedId,title:seedTitle,description:"Simulated test record"})]]);
  const client = makeFakeClient({
    query: async () => {
      const hold=holdQuery; holdQuery=undefined; if(hold){hold.began();await hold.wait;}
      return {type:"page_or_data_source",page_or_data_source:{},object:"list",has_more:false,next_cursor:null,results:[...rows.values()]};
    },
    create: async ({properties:p}) => {
      const row=makeNotionPage({id:createdId,title:text(p.Title.title),description:text(p.Description.rich_text),priority:p.Priority.select.name,status:p.Status.select.name,community:text(p.Community.rich_text),scenario:text(p.Scenario.rich_text)});
      rows.set(createdId,row); return row;
    },
    retrieve: async ({page_id}) => { const row=rows.get(page_id);assert(row);return row; },
    update: async ({page_id,properties}) => {const row=rows.get(page_id);assert(row); const newRow={...row,properties:{...row.properties,Status:{...row.properties.Status,select:{id:"synthetic",name:properties.Status.select.name,color:"default"}}}};rows.set(page_id,newRow);return newRow;}
  });
  const allowedIds=new Set(["42","54"]);
  const auth=createAuth({origin:base,clientId:"browser-synthetic-client",clientSecret:"browser-synthetic-secret",allowedIds,now:()=>Date.now()+clock,fetch:async(url,init)=>{
    oauthCalls++;
    if(url==="https://github.com/login/oauth/access_token"){
      const form=new URLSearchParams(String(init.body));
      assert.equal(createHash("sha256").update(form.get("code_verifier")).digest("base64url"),expectedChallenge);
      assert.equal(form.get("redirect_uri"),base+"/auth/callback");
      return Response.json({access_token:"browser-synthetic-token",scope:"",token_type:"bearer"});
    }
    assert.equal(url,"https://api.github.com/user");return Response.json({id:identity});
  }});
  const adapter=createNotionAdapter({config:{notionToken:"browser-synthetic-notion",dataSourceId:"11111111111111111111111111111111"},client,budget:createProviderBudget()});
  const server=createApp({staticRoot,auth,getAdapter:()=>adapter,log:()=>{}});
  server.listen(port,"127.0.0.1");await once(server,"listening");
  return {base,auth,rows,client,count:()=>client.queryCalls.length+client.createCalls.length+client.retrieveCalls.length+client.updateCalls.length,
    oauthCalls:()=>oauthCalls,setIdentity:id=>{identity=id;},advance:ms=>{clock+=ms;},challenge:value=>{expectedChallenge=value;},
    hold:()=>{let began,release;const started=new Promise(r=>{began=r;});const wait=new Promise(r=>{release=r;});holdQuery={began,wait};return {started,release};},
    close:async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));}};
}
async function browserSession(f,width,height,run){
  const profile=await mkdtemp(join(tmpdir(),"aq-r07c1-chrome-"));
  const browser=spawn(chrome,["--headless=new","--disable-background-networking","--disable-component-update","--no-first-run","--no-default-browser-check","--disable-sync","--disable-extensions","--no-proxy-server","--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost","--remote-debugging-port=0","--user-data-dir="+profile,"about:blank"],{windowsHide:true,stdio:"ignore"});
  let ws;const pending=new Map();let serial=0;const exceptions=[];const network=[];const violations=[];
  try {
    let port;
    for(let i=0;i<100;i++){try{port=(await readFile(join(profile,"DevToolsActivePort"),"utf8")).split(/\r?\n/)[0];break;}catch{await delay(100);}}
    assert(port,"Chrome debugging port unavailable");
    const tab=(await(await fetch("http://127.0.0.1:"+port+"/json/list")).json()).find(t=>t.type==="page");assert(tab);
    ws=new WebSocket(tab.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.addEventListener("open",r,{once:true});ws.addEventListener("error",j,{once:true});});
    const cdp=(method,params={})=>new Promise((r,j)=>{const id=++serial;pending.set(id,{r,j});ws.send(JSON.stringify({id,method,params}));});
    ws.addEventListener("message",event=>{
      const m=JSON.parse(event.data);
      if(m.id){const cb=pending.get(m.id);if(cb){pending.delete(m.id);m.error?cb.j(Error(m.error.message)):cb.r(m.result);}}
      else if(m.method==="Runtime.exceptionThrown")exceptions.push("Page exception");
      else if(m.method==="Network.requestWillBeSent"){const u=new URL(m.params.request.url);if(u.origin===f.base)network.push({method:m.params.request.method,path:u.pathname});}
      else if(m.method==="Fetch.requestPaused"){
        void(async()=>{const {requestId,request}=m.params;const u=new URL(request.url);
          if(u.origin===f.base||u.protocol==="data:"){await cdp("Fetch.continueRequest",{requestId});return;}
          if(u.origin==="https://github.com"&&u.pathname==="/login/oauth/authorize"){
            assert.equal(u.searchParams.get("code_challenge_method"),"S256");f.challenge(u.searchParams.get("code_challenge"));
            assert.equal(u.searchParams.get("redirect_uri"),f.base+"/auth/callback");
            await cdp("Fetch.fulfillRequest",{requestId,responseCode:302,responseHeaders:[{name:"Location",value:f.base+"/auth/callback?code=synthetic&state="+encodeURIComponent(u.searchParams.get("state"))},{name:"Cache-Control",value:"no-store"}],body:""});return;
          }
          violations.push(u.origin);await cdp("Fetch.failRequest",{requestId,errorReason:"BlockedByClient"});
        })().catch(()=>violations.push("interception failure"));
      }
    });
    const evaluate=async expression=>{const r=await cdp("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error("Browser evaluation failed");return r.result.value;};
    const wait=async(expression,label)=>{for(let i=0;i<200;i++){try{if(await evaluate(expression))return;}catch{}await delay(100);}console.log("Browser timeout context",label,await evaluate("({path:location.pathname, text:document.body?.innerText.slice(-450)})"),network.map(r=>r.method+" "+r.path));throw Error("Browser condition timed out: "+label);};
    const has=message=>"document.body?.innerText.includes("+JSON.stringify(message)+")";
    const click=async(selector)=>{await evaluate("document.querySelector("+JSON.stringify(selector)+").click()");};
    const button=async(text)=>{await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim() === "+JSON.stringify(text)+").click()");};
    const screenshot=async(name,selector)=>{if(selector)await evaluate("document.querySelector("+JSON.stringify(selector)+").scrollIntoView({block:'start'})");await delay(200);const s=await cdp("Page.captureScreenshot",{format:"png"});await writeFile(join(evidence,name+".png"),Buffer.from(s.data,"base64"));};
    const checkLayout=async()=>assert((await evaluate("document.documentElement.scrollWidth"))<=width+1,"Horizontal overflow");
    const login=async(id)=>{f.setIdentity(id);await delay(400);const before=network.filter(r=>r.path==="/auth/login").length;await wait("!!document.querySelector('a[href=\"/auth/login\"]')","sign in");await evaluate("document.querySelector('a[href=\"/auth/login\"]').focus()");assert(await evaluate("document.activeElement.matches('a[href=\"/auth/login\"]')"));await cdp("Input.dispatchKeyEvent",{type:"keyDown",key:"Enter",code:"Enter",windowsVirtualKeyCode:13});await cdp("Input.dispatchKeyEvent",{type:"keyUp",key:"Enter",code:"Enter",windowsVirtualKeyCode:13});await delay(350);if(network.filter(r=>r.path==="/auth/login").length===before){await wait("!!document.querySelector('a[href=\"/auth/login\"]')","stable sign in");await click('a[href="/auth/login"]');}};
    const logout=async()=>{await button("Sign out");await wait(has("Sign in with GitHub"),"logout public");await wait("!document.querySelector('[id^=\"saved-action-\"]')","private records cleared");};
    const sample=async()=>{await wait(has("Load simulated sample"),"sample button");await button("Load simulated sample");await wait([has("6.2"),has("6,800"),has("8,400"),has("58,800"),has("52,000"),has("Check alternative sources")].join(" && "),"simulated readiness");};
    await cdp("Page.enable");await cdp("Runtime.enable");await cdp("Network.enable");await cdp("Fetch.enable",{patterns:[{urlPattern:"*"}]});
    await cdp("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width===375});
    await cdp("Page.navigate",{url:f.base});
    await run({evaluate,wait,has,click,button,screenshot,checkLayout,login,logout,sample,network,cdp});
    assert.deepEqual(violations,[]);assert.deepEqual(exceptions,[]);
    await Promise.race([cdp("Browser.close").catch(()=>{}),delay(1000)]);
  }finally{ws?.close();if(browser.exitCode===null)browser.kill();}
}

async function verifyTour(b, width, f) {
  const open = "!!document.querySelector('dialog.product-tour[open]')";
  const progress = step => "document.querySelector('dialog progress')?.value === " + step;
  const snapshot = "Array.from(document.querySelectorAll('form input, form select')).map(el => [el.id, el.value, el.checked])";
  const bounds = "(()=>{const r=document.querySelector('.product-tour-card').getBoundingClientRect();return r.left>=0 && r.top>=0 && r.right<=innerWidth && r.bottom<=innerHeight})()";
  const targets = ["sample","planning","inventory","readiness","recommendations","saved","ussd"];
  const aligned = step => `(()=>{
    const target=document.querySelector('[data-tour-target="${targets[step-1]}"]');
    const spotlight=document.querySelector('.product-tour-spotlight');
    const card=document.querySelector('.product-tour-card');
    if(!target||!spotlight||!card)return false;
    const t=target.getBoundingClientRect(), s=spotlight.getBoundingClientRect(), c=card.getBoundingClientRect();
    const overlap=(a,b)=>Math.min(a.right,b.right)>Math.max(a.left,b.left)&&Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top);
    return overlap(t,s)&&!overlap(c,s)&&s.left>=0&&s.top>=0&&s.right<=innerWidth&&s.bottom<=innerHeight;
  })()`;
  const readinessHeadingVisible = "(()=>{const h=document.querySelector('#readiness h2').getBoundingClientRect(),s=document.querySelector('.product-tour-spotlight')?.getBoundingClientRect();return !!s&&h.top>=s.top&&h.bottom<=s.bottom&&h.left>=s.left&&h.right<=s.right})()";
  async function checkAccessibleDialog() {
    const {nodes}=await b.cdp("Accessibility.getFullAXTree");
    const modal=nodes.find(node=>!node.ignored && node.role?.value==="dialog");
    assert(modal,"Modal missing from Chrome accessibility tree");
    assert.equal(modal.name?.value,await b.evaluate("document.getElementById('tour-heading').textContent.trim()"));
    assert.equal(modal.description?.value,await b.evaluate("document.getElementById('tour-description').textContent.trim()"));
    assert(modal.properties?.some(property=>property.name==="modal" && property.value?.value===true),"Dialog must be exposed as modal");
  }
  async function expectStep(step) {
    await b.wait(progress(step), "tour step "+step);
    await b.wait(aligned(step), "Spotlight overlaps the intended target at step "+step);
    assert(await b.evaluate(bounds), "Tour card clipped");
    assert(await b.evaluate("document.activeElement.id === 'tour-heading'"), "Step heading focus");
    await checkAccessibleDialog();
    assert(await b.evaluate("document.documentElement.scrollWidth <= innerWidth+1"),"Horizontal overflow");
  }
  async function resizeDuringStep(step, nextWidth, nextHeight, label) {
    const control = step === 7 ? "Finish" : "Next";
    await b.evaluate(`Array.from(document.querySelectorAll('dialog.product-tour button')).find(el=>el.textContent.trim()===${JSON.stringify(control)}).focus()`);
    await b.screenshot("tour-before-"+label);
    await b.cdp("Emulation.setDeviceMetricsOverride",{width:nextWidth,height:nextHeight,deviceScaleFactor:1,mobile:nextWidth===375});
    await b.wait("innerWidth === "+nextWidth,"Viewport resized");
    await delay(350);
    await b.screenshot("tour-after-"+label);
    assert(await b.evaluate(progress(step)),"Resize changed the active step");
    assert(await b.evaluate(aligned(step)),"Resize lost the intended target spotlight: "+label);
    if(step===4) assert(await b.evaluate(readinessHeadingVisible),"Resize lost the readiness heading: "+label);
    assert(await b.evaluate(bounds),"Resize clipped the tutorial card");
    assert(await b.evaluate(`document.activeElement.textContent.trim()===${JSON.stringify(control)}`),"Resize displaced keyboard focus");
    assert(await b.evaluate("document.documentElement.scrollWidth <= innerWidth+1"),"Resize caused horizontal overflow");
  }
  async function verifyRecommendationExplanation() {
    const explanation=await b.evaluate("document.getElementById('tour-description').innerText");
    assert(/overall assessment/i.test(explanation)&&/water.resource/i.test(explanation),"Step 5 must describe overall assessment and water-resource validity");
  }
  await b.wait(open, "first-visit welcome");
  assert(await b.evaluate(b.has("Welcome to AquaResilience")));
  assert(await b.evaluate(bounds));
  await checkAccessibleDialog();
  await b.screenshot("tour-welcome-"+width);
  const empty = await b.evaluate(snapshot);
  await b.button("Start tutorial");
  await expectStep(1);
  await b.screenshot("tour-step-1-"+width);
  await b.evaluate("document.getElementById('population').focus()");
  assert(await b.evaluate("document.activeElement.id === 'tour-heading'"), "Background must be inert");
  await b.cdp("Input.dispatchKeyEvent",{type:"keyDown",key:"Tab",code:"Tab",windowsVirtualKeyCode:9,modifiers:8});
  await b.cdp("Input.dispatchKeyEvent",{type:"keyUp",key:"Tab",code:"Tab",windowsVirtualKeyCode:9,modifiers:8});
  assert(await b.evaluate("document.activeElement.textContent.trim() === 'Next'"), "Reverse tab wraps");
  await b.cdp("Input.dispatchKeyEvent",{type:"keyDown",key:"Tab",code:"Tab",windowsVirtualKeyCode:9});
  await b.cdp("Input.dispatchKeyEvent",{type:"keyUp",key:"Tab",code:"Tab",windowsVirtualKeyCode:9});
  assert(await b.evaluate("document.activeElement.textContent.trim() === 'Skip tutorial'"), "Forward tab wraps");
  for (let step=2;step<=7;step++) {
    await b.button("Next");
    await expectStep(step);
    if(step===3) { await b.button("Back"); await expectStep(2); await b.button("Next"); await expectStep(3); }
    await b.screenshot("tour-step-"+step+"-"+width);
  }
  await b.button("Finish");
  await b.wait("!("+open+")", "finish");
  assert.deepEqual(await b.evaluate(snapshot),empty);
  assert(await b.evaluate("document.activeElement.textContent.trim()==='Take a tour'"));
  await b.cdp("Page.reload"); await delay(800);
  await b.wait(b.has("Load simulated sample"),"refresh");
  assert(!await b.evaluate(open), "Completion survives refresh");
  await b.sample();
  await b.evaluate("(()=>{const el=document.getElementById('population');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'840');el.dispatchEvent(new Event('input',{bubbles:true}));})()");
  const populated=await b.evaluate(snapshot);
  await b.button("Dark");
  await b.cdp("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]});
  await b.button("Take a tour");
  await expectStep(1);
  assert(await b.evaluate("matchMedia('(prefers-reduced-motion: reduce)').matches && document.documentElement.classList.contains('dark')"));
  await b.button("Next"); await expectStep(2);
  await b.screenshot("tour-dark-"+width);
  const alternateWidth=width===1440?375:1440, alternateHeight=width===1440?812:1000;
  // A small height change while the target remains visible must not pull the
  // page elsewhere or advance the tour.
  const originalHeight=width===1440?1000:812;
  const scrollBefore=await b.evaluate("scrollY");
  await b.cdp("Emulation.setDeviceMetricsOverride",{width,height:originalHeight+20,deviceScaleFactor:1,mobile:width===375});
  await b.wait("innerHeight === "+(originalHeight+20),"Small viewport height change");
  await delay(250);
  assert(await b.evaluate(aligned(2)),"Visible target lost its spotlight after a small resize");
  assert(Math.abs((await b.evaluate("scrollY"))-scrollBefore)<=1,"Visible target was unnecessarily scrolled");
  await b.cdp("Emulation.setDeviceMetricsOverride",{width,height:originalHeight,deviceScaleFactor:1,mobile:width===375});
  await b.wait("innerHeight === "+originalHeight,"Original viewport height restored");
  await expectStep(2);
  await resizeDuringStep(2,alternateWidth,alternateHeight,"planning-"+width+"-to-"+alternateWidth);
  await resizeDuringStep(2,width,width===1440?1000:812,"planning-"+alternateWidth+"-to-"+width+"-return");
  await b.button("Next"); await expectStep(3);
  await b.button("Next"); await expectStep(4);
  await resizeDuringStep(4,alternateWidth,alternateHeight,"readiness-"+width+"-to-"+alternateWidth);
  await b.button("Back"); await expectStep(3);
  await b.button("Next"); await expectStep(4);
  await resizeDuringStep(4,width,width===1440?1000:812,"readiness-"+alternateWidth+"-to-"+width+"-return");
  await b.button("Next"); await expectStep(5);
  await verifyRecommendationExplanation();
  assert(await b.evaluate("document.querySelector('[data-tour-target=recommendations]').innerText.includes('Check alternative sources')"),"Valid assessment should show recommendations");
  await b.screenshot("tour-valid-recommendations-"+width);
  await resizeDuringStep(5,alternateWidth,alternateHeight,"recommendations-"+width+"-to-"+alternateWidth);
  await resizeDuringStep(5,width,width===1440?1000:812,"recommendations-"+alternateWidth+"-to-"+width+"-return");
  await b.button("Next"); await expectStep(6);
  await b.button("Next"); await expectStep(7);
  await b.screenshot("tour-ussd-dark-"+width);
  await resizeDuringStep(7,alternateWidth,alternateHeight,"ussd-"+width+"-to-"+alternateWidth);
  await resizeDuringStep(7,width,originalHeight,"ussd-"+alternateWidth+"-to-"+width+"-return");
  await b.evaluate("document.querySelector('[data-tour-target=ussd]').click()");
  assert(!await b.evaluate("document.getElementById('ussd-demonstration').open"),"Tutorial and simulator must not overlap");
  await b.cdp("Input.dispatchKeyEvent",{type:"keyDown",key:"Escape",code:"Escape",windowsVirtualKeyCode:27});
  await b.cdp("Input.dispatchKeyEvent",{type:"keyUp",key:"Escape",code:"Escape",windowsVirtualKeyCode:27});
  await b.wait("!("+open+")","Escape dismisses");
  assert.deepEqual(await b.evaluate(snapshot),populated);
  await b.button("Light");
  await b.cdp("Emulation.setEmulatedMedia",{features:[]});
  await b.evaluate("(()=>{const el=document.querySelector('form input[placeholder=\"Community borehole\"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'');el.dispatchEvent(new Event('input',{bubbles:true}));})()");
  await b.wait(b.has("Fix the inventory first"),"Invalid water resource with valid planning figures");
  assert.deepEqual(await b.evaluate("['population','litres-per-person','planning-days'].map(id=>document.getElementById(id).value)"),["840","20","7"]);
  const invalidInputs=await b.evaluate(snapshot);
  await b.button("Take a tour"); await expectStep(1);
  for(let step=2;step<=5;step++){await b.button("Next");await expectStep(step);}
  await verifyRecommendationExplanation();
  assert(await b.evaluate("document.querySelector('[data-tour-target=recommendations]').innerText.includes('Fix the inventory first')"),"Invalid resource must prevent recommendations");
  await b.screenshot("tour-invalid-resource-"+width);
  await b.button("Skip tutorial");
  await b.wait("!("+open+")","Invalid resource tour dismissed");
  assert.deepEqual(await b.evaluate(snapshot),invalidInputs);
  await b.evaluate("localStorage.removeItem('aquaresilience.tour.v1')");
  await b.cdp("Page.reload"); await delay(800); await b.wait(open,"welcome after clearing preference");
  await b.button("Skip tutorial"); await b.wait("!("+open+")","welcome skipped");
  await b.cdp("Page.reload"); await delay(800); await b.wait(b.has("Load simulated sample"),"skip refresh");
  assert(!await b.evaluate(open),"Skip survives refresh");
  const {identifier}=await b.cdp("Page.addScriptToEvaluateOnNewDocument",{source:"Storage.prototype.getItem=Storage.prototype.setItem=function(){throw new DOMException('Unavailable','SecurityError')}"});
  await b.cdp("Page.reload"); await delay(800); await b.wait(open,"storage unavailable welcome");
  await b.button("Skip tutorial"); await b.wait("!("+open+")","storage unavailable dismissal");
  await b.button("Take a tour"); await expectStep(1);
  await b.evaluate("document.querySelector('[data-tour-target=planning]').removeAttribute('data-tour-target')");
  await b.button("Next"); await b.wait(progress(2),"missing target step");
  assert(!await b.evaluate("!!document.querySelector('.product-tour-spotlight')"));
  await b.button("Next"); await expectStep(3);
  await b.button("Back"); await b.wait(progress(2),"Missing target revisited safely");
  assert(!await b.evaluate("!!document.querySelector('.product-tour-spotlight')"));
  await b.evaluate("document.getElementById('population').closest('fieldset').setAttribute('data-tour-target','planning');window.dispatchEvent(new Event('resize'))");
  await expectStep(2);
  await b.button("Skip tutorial");
  await b.cdp("Page.removeScriptToEvaluateOnNewDocument",{identifier});
  await b.cdp("Page.reload"); await delay(800); await b.wait(b.has("Load simulated sample"),"restored storage");
  assert(!await b.evaluate(open));
  assert.equal(f.count(),0);
  assert.equal(f.oauthCalls(),0);
  assert(!b.network.some(r=>r.path.startsWith("/api/actions") || r.path==="/auth/login"));
}

async function verifyUssd(b, width, f) {
  const open = "document.getElementById('ussd-demonstration').open";
  const message = text => `document.querySelector('[data-ussd-message]').textContent.includes(${JSON.stringify(text)})`;
  const snapshot = "Array.from(document.querySelectorAll('main form input,main form select')).filter(el=>el.id!=='ussd-choice').map(el=>[el.id,el.value,el.checked])";
  async function key(key, code, virtualKey, modifiers=0) {
    for (const type of ["keyDown", "keyUp"]) await b.cdp("Input.dispatchKeyEvent", {type,key,code,windowsVirtualKeyCode:virtualKey,modifiers});
  }
  async function pointerButton(label) {
    const point = await b.evaluate(`(()=>{const el=Array.from(document.querySelectorAll('#ussd-demonstration button')).find(el=>el.textContent.trim()===${JSON.stringify(label)});el.scrollIntoView({block:'center',inline:'nearest'});const r=el.getBoundingClientRect();const x=r.left+r.width/2,y=r.top+r.height/2;return {x,y,hit:el.contains(document.elementFromPoint(x,y))}})()`);
    assert(point.hit, `Control ${label} is blocked or clipped`);
    await b.cdp("Input.dispatchMouseEvent",{type:"mousePressed",x:point.x,y:point.y,button:"left",clickCount:1});
    await b.cdp("Input.dispatchMouseEvent",{type:"mouseReleased",x:point.x,y:point.y,button:"left",clickCount:1});
  }
  async function choose(number) {
    await pointerButton(String(number));
    await pointerButton("Send");
  }
  async function input(value, textarea=false) {
    await b.evaluate(`(()=>{const el=document.getElementById('ussd-choice');el.focus();Object.getOwnPropertyDescriptor(${textarea ? "HTMLTextAreaElement" : "HTMLInputElement"}.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  }
  async function dial() {
    await pointerButton("Use example code");
    await pointerButton("Dial");
    await b.wait(message("AquaResilience Farmer"),"USSD main menu");
  }
  async function restart() {
    await pointerButton("Restart USSD session");
    await b.wait(message("*000#"),"simulated dialer restarted");
  }
  async function layout() {
    await b.checkLayout();
    assert(await b.evaluate(`(()=>{const el=document.getElementById('ussd-demonstration'),r=el.getBoundingClientRect();return r.top>=0&&r.left>=0&&r.bottom<=innerHeight+1&&r.right<=innerWidth+1&&el.scrollWidth<=el.clientWidth+1})()`),"Simulator bounds or horizontal overflow");
  }
  async function launch() {
    await b.evaluate("document.querySelector('[data-tour-target=ussd]').focus()");
    assert(await b.evaluate("document.activeElement.matches('[data-tour-target=ussd]')"),"Launcher keyboard focus");
    await key(" ","Space",32);
    await b.wait(open,"simulator opened by keyboard");
    await layout();
    const {nodes}=await b.cdp("Accessibility.getFullAXTree");
    assert(nodes.some(node=>!node.ignored&&node.role?.value==="dialog"&&node.name?.value==="USSD demonstration"&&node.properties?.some(p=>p.name==="modal"&&p.value?.value===true)),"Accessible modal missing");
    await b.evaluate("document.getElementById('population').focus()");
    assert(await b.evaluate("document.getElementById('ussd-demonstration').contains(document.activeElement)"),"Background not inert");
  }
  await b.sample();
  await b.wait(b.has("Sign in with GitHub"),"initial public session check settled");
  const before = f.count(), oauthBefore=f.oauthCalls(), netBefore=b.network.length, values=await b.evaluate(snapshot);
  await b.evaluate("window.ussdRevalidationEvents=[];window.addEventListener('focus',()=>window.ussdRevalidationEvents.push('focus'));window.addEventListener('pageshow',()=>window.ussdRevalidationEvents.push('pageshow'));document.addEventListener('visibilitychange',()=>window.ussdRevalidationEvents.push('visibilitychange'))");
  await b.screenshot("ussd-launcher-"+width);
  await launch();
  await b.screenshot("ussd-dialer-"+width);
  await key("Tab","Tab",9,8);
  assert(await b.evaluate("document.activeElement.textContent.trim()==='Restart USSD session'"),"Reverse focus wrap");
  await key("Tab","Tab",9);
  assert(await b.evaluate("document.activeElement.getAttribute('aria-label')==='Close USSD simulator'"),"Forward focus wrap");
  await input("*123#"); await pointerButton("Dial");
  await b.wait(b.has("Enter the simulated code"),"wrong code rejected");
  await pointerButton("Clear");
  for(const digit of ["*","0","0","0","#"]) await pointerButton(digit);
  await pointerButton("Dial"); await b.wait(message("AquaResilience Farmer"),"dial code accepted");
  await b.screenshot("ussd-menu-"+width);
  await choose(9); await b.wait(b.has("Choose a number from 1 to 3"),"invalid option stays in menu");
  await choose(1); await b.wait(message("Select your region"),"region menu");
  await choose(1); await b.wait(message("Which crop"),"crop menu");
  await choose(1); await b.wait(message("rainfall"),"rainfall menu");
  await choose(1); await b.wait(message("How reliable"),"water menu");
  await choose(1); await b.wait(message("GOOD PREPAREDNESS"),"supported planting result");
  await layout(); await b.screenshot("ussd-assessment-"+width);
  await restart(); await dial();
  await choose(1); await choose(2); await choose(7);
  await b.wait(message("Enter the name"),"custom crop");
  await input("x".repeat(61),true); await pointerButton("Send");
  await b.wait(b.has("Enter 1-60 characters"),"excessive crop rejected");
  await input("Matooke",true); await pointerButton("Send");
  await choose(5); await b.wait(message("Describe the rainfall"),"rainfall text");
  await input("Two short showers",true); await pointerButton("Send");
  await choose(5); await b.wait(message("Describe your water access"),"water text");
  await input("Shared tank often empty",true);
  await b.screenshot("ussd-custom-text-"+width);
  await pointerButton("Close"); await b.wait("!("+open+")","close button");
  assert(await b.evaluate("document.activeElement.matches('[data-tour-target=ussd]')"),"Close focus restoration");
  await launch();
  assert.equal(await b.evaluate("document.getElementById('ussd-choice').value"),"Shared tank often empty");
  await pointerButton("Send"); await b.wait(message("Insufficient information"),"custom context result");
  for(const value of ["Matooke","Two short showers","Shared tank often empty"]) assert(await b.evaluate(message(value)),"Context lost: "+value);
  await layout(); await b.screenshot("ussd-insufficient-"+width);
  await key("Escape","Escape",27); await b.wait("!("+open+")","Escape closes simulator");
  assert(await b.evaluate("document.activeElement.matches('[data-tour-target=ussd]')"),"Escape focus restoration");
  await b.button("Dark"); await launch();
  assert(await b.evaluate(message("Matooke")),"Closed completed session was lost");
  await restart(); await dial(); await choose(1); await choose(1); await choose(1); await choose(4); await choose(4);
  await b.wait(message("Insufficient information"),"unknown rainfall and water result");
  assert(await b.evaluate(message("Not sure")),"Uncertain answers lost");
  await restart(); await dial(); await choose(2); await choose(3);
  await b.wait(message("backup source"),"water shortage guidance");
  await layout(); await b.screenshot("ussd-guidance-dark-"+width);
  await restart(); await dial(); await choose(3); await b.wait(message("simulated service"),"about service");
  await restart(); assert(!await b.evaluate(message("Matooke")),"Restart retained context");
  await pointerButton("Close"); await b.wait("!("+open+")","simulator closed");
  await b.button("Light");
  assert.deepEqual(await b.evaluate(snapshot),values,"Planning figures changed during simulator use");
  assert.equal(f.count(),before);
  assert.equal(f.oauthCalls(),oauthBefore);
  const operations=b.network.slice(netBefore).filter(r=>r.path.startsWith("/api/actions")||r.path.startsWith("/auth/"));
  const revalidationEvents=await b.evaluate("window.ussdRevalidationEvents");
  console.log("USSD network evidence",width,JSON.stringify({operations,revalidationEvents}));
  assert(operations.every(r=>r.path==="/auth/session"&&r.method==="GET"),"Unexpected authentication or persistence operation");
  assert(operations.length<=revalidationEvents.length,"Unexpected session probes outside existing revalidation events");
  return {sessionProbes:operations.length,revalidationEvents};
}
async function verifyCustomKeyboard(b, width, f) {
  const checks=[];
  const snapshot=()=>b.evaluate(`(()=>{const d=document.getElementById('ussd-demonstration'),el=document.getElementById('ussd-choice');return {screen:d.querySelector('[data-ussd-message]').textContent,value:el?.value,error:d.querySelector('[role=alert]')?.textContent??null,submits:window.ussdSubmissions,focus:document.activeElement?.id||document.activeElement?.hasAttribute('data-ussd-message')}})()`);
  const record=(label,pass,observed={})=>checks.push({label,pass,...observed});
  const contains=(state,part)=>state.screen.includes(part);
  async function fill(value){
    await b.evaluate("(()=>{const el=document.getElementById('ussd-choice');el.focus();el.select()})()");
    if(value) await b.cdp("Input.insertText",{text:value});
    else {await b.cdp("Input.dispatchKeyEvent",{type:"keyDown",key:"Backspace",code:"Backspace",windowsVirtualKeyCode:8});await b.cdp("Input.dispatchKeyEvent",{type:"keyUp",key:"Backspace",code:"Backspace",windowsVirtualKeyCode:8});}
    assert.equal((await snapshot()).value,value,"Browser text entry");
  }
  async function keyDown(key,code,virtualKey,text,modifiers=0,autoRepeat=false){
    await b.cdp("Input.dispatchKeyEvent",{type:"keyDown",key,code,windowsVirtualKeyCode:virtualKey,nativeVirtualKeyCode:virtualKey,text,unmodifiedText:text,modifiers,autoRepeat});
  }
  async function keyUp(key,code,virtualKey,modifiers=0){await b.cdp("Input.dispatchKeyEvent",{type:"keyUp",key,code,windowsVirtualKeyCode:virtualKey,nativeVirtualKeyCode:virtualKey,modifiers});}
  async function enter(modifiers=0){await keyDown("Enter","Enter",13,"\r",modifiers);await keyUp("Enter","Enter",13,modifiers);}
  async function press(label,selector="#ussd-demonstration button"){
    const point=await b.evaluate(`(()=>{const el=Array.from(document.querySelectorAll(${JSON.stringify(selector)})).find(el=>el.textContent.trim()===${JSON.stringify(label)});el.scrollIntoView({block:'center',inline:'nearest'});const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;return {x,y,hit:el.contains(document.elementFromPoint(x,y))}})()`);
    assert(point.hit,`Control ${label} is blocked`);
    if(width===375){await b.cdp("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:point.x,y:point.y}]});await b.cdp("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});}
    else {await b.cdp("Input.dispatchMouseEvent",{type:"mousePressed",x:point.x,y:point.y,button:"left",clickCount:1});await b.cdp("Input.dispatchMouseEvent",{type:"mouseReleased",x:point.x,y:point.y,button:"left",clickCount:1});}
  }
  async function number(value,target){
    await fill(value);const before=await snapshot();await enter();const after=await snapshot();
    assert(contains(after,target)&&after.submits===before.submits+1,`Single numeric/dial submission ${target}`);
  }
  async function custom(label,value,target,limit){
    await fill("Two");const beforeSpace=await snapshot();await keyDown(" ","Space",32," ");await keyUp(" ","Space",32);let after=await snapshot();
    record(`${label}: Space inserts text`,after.value==="Two "&&after.submits===beforeSpace.submits);
    await fill(value);const beforeShift=await snapshot();await enter(8);after=await snapshot();
    record(`${label}: Shift+Enter inserts newline`,after.value===value+"\n"&&after.submits===beforeShift.submits);
    // The existing validator rejects control characters including newlines; do not bypass it.
    const beforeNewline=await snapshot();await enter();after=await snapshot();
    record(`${label}: newline validation`,after.submits===beforeNewline.submits+1&&after.screen===beforeNewline.screen&&Boolean(after.error),{submissions:after.submits-beforeNewline.submits,error:after.error});
    await fill("");const beforeBlank=await snapshot();await keyDown("Enter","Enter",13,"\r");
    await keyDown("Enter","Enter",13,"\r",0,true);await keyDown("Enter","Enter",13,"\r",0,true);await keyUp("Enter","Enter",13);after=await snapshot();
    record(`${label}: blank and repeated Enter`,after.submits===beforeBlank.submits+1&&after.screen===beforeBlank.screen&&Boolean(after.error)&&after.focus==="ussd-choice",{submissions:after.submits-beforeBlank.submits,error:after.error});
    await fill("x".repeat(limit+1));const beforeExcess=await snapshot();await enter();after=await snapshot();
    record(`${label}: excessive input rejected`,after.submits===beforeExcess.submits+1&&after.screen===beforeExcess.screen&&Boolean(after.error),{submissions:after.submits-beforeExcess.submits,error:after.error});
    await fill(value);const beforeComposition=await snapshot();
    const compositionDefault=await b.evaluate(`(()=>{const el=document.getElementById('ussd-choice');return el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',bubbles:true,cancelable:true,isComposing:true}))})()`);
    const legacyCompositionDefault=await b.evaluate(`(()=>{const el=document.getElementById('ussd-choice');return el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',keyCode:229,bubbles:true,cancelable:true}))})()`);
    after=await snapshot();record(`${label}: composition Enter does not submit`,compositionDefault&&legacyCompositionDefault&&after.submits===beforeComposition.submits&&after.value===value);
    const before=await snapshot();await keyDown("Enter","Enter",13,"\r");await keyDown("Enter","Enter",13,"\r",0,true);await keyUp("Enter","Enter",13);after=await snapshot();
    const pass=contains(after,target)&&after.submits===before.submits+1&&after.focus===true;
    record(`${label}: Enter submits exactly once and moves focus`,pass,{submissions:after.submits-before.submits,screen:after.screen,value:after.value,error:after.error});
    if(!pass){await b.screenshot(`keyboard-failure-${label}-${width}`);await fill(value);await press("Send");assert(contains(await snapshot(),target));}
  }
  if(width===375) await b.cdp("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:1});
  await b.wait(b.has("Sign in with GitHub"),"public session settled");
  const before=f.count(),oauth=f.oauthCalls();
  await b.evaluate("window.ussdSubmissions=0;document.addEventListener('submit',e=>{if(e.target.closest('#ussd-demonstration'))window.ussdSubmissions++},true)");
  await press("USSD demo","[data-tour-target=ussd]");await number("*000#","AquaResilience Farmer");
  await number("1","Select your region");await number("2","Which crop");await number("7","Enter the name");
  await custom("crop","Matooke","rainfall",60);await number("5","Describe the rainfall");
  await custom("rainfall","Two short showers","How reliable",120);await number("5","Describe your water access");
  await custom("water","Shared tank often empty","Insufficient information",120);
  let result=await snapshot(); for(const value of ["Matooke","Two short showers","Shared tank often empty"])assert(contains(result,value));
  await b.screenshot(`keyboard-result-${width}`);
  // Run the same journey with the onscreen controls; at 375px use CDP touch events.
  await press("Restart USSD session");for(const digit of ["*","0","0","0","#"])await press(digit);await press("Dial");
  for(const digit of ["1","2","7"]){await press(digit);await press("Send");}
  for(const [value,target] of [["Matooke","rainfall"],["Two short showers","How reliable"],["Shared tank often empty","Insufficient information"]]){
    await fill(value);const before=await snapshot();await press("Send");const after=await snapshot();assert(contains(after,target)&&after.submits===before.submits+1,`Onscreen submit ${target}`);
    if(!contains(after,"Insufficient information")){await press("5");await press("Send");}
  }
  result=await snapshot();for(const value of ["Matooke","Two short showers","Shared tank often empty"])assert(contains(result,value));
  await b.screenshot(`onscreen-result-${width}`);await press("Restart USSD session");await press("Close");
  assert.equal(f.count(),before);assert.equal(f.oauthCalls(),oauth);
  assert(!b.network.some(r=>r.path.startsWith("/api/actions")||r.path==="/auth/login"));
  if(width===375) await b.cdp("Emulation.setTouchEmulationEnabled",{enabled:false});
  return {viewport:width,customKeyboard:checks.every(c=>c.pass)?"PASS":"FAIL",checks,onscreen:"PASS",providerCalls:0,oauthCalls:0};
}
for(const [width,height,port] of [[1440,1000,43129],[375,812,43130]]){
  const f=await fixture(port);
  try{
    await browserSession(f,width,height,async b=>{
      if(keyboardOnly){
        await b.wait("!!document.querySelector('dialog.product-tour[open]')","welcome");
        await b.button("Skip tutorial");
        summary.push(await verifyCustomKeyboard(b,width,f));
        return;
      }
      await verifyTour(b,width,f);
      const ussdNetwork=await verifyUssd(b,width,f);
      summary.push(await verifyCustomKeyboard(b,width,f));
      await b.sample();await b.checkLayout();
      assert.equal(f.count(),0);assert(!b.network.some(r=>r.path.startsWith("/api/actions")));
      await b.screenshot("public-"+width);
      await b.evaluate("(()=>{const el=document.getElementById('population');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'840');el.dispatchEvent(new Event('input',{bubbles:true}));})()");
      await b.wait(b.has("16,800"),"modified calculations");
      await b.login(42);await b.wait(b.has(seedTitle),"approved saved record");await b.sample();
      assert(!await b.evaluate("!!document.querySelector('dialog.product-tour[open]')"),"Tour dismissal survives authentication redirect");
      const mutationsBefore=f.client.createCalls.length+f.client.updateCalls.length;
      const oauthBefore=f.oauthCalls();
      const authorizedInputs=await b.evaluate("Array.from(document.querySelectorAll('form input, form select')).map(el=>[el.id,el.value,el.checked])");
      await b.button("Take a tour");
      for(let step=1;step<6;step++) { await b.wait("document.querySelector('dialog progress')?.value === "+step,"authorized tour");await b.button("Next"); }
      await b.wait("document.querySelector('dialog progress')?.value === 6","authorized saved-actions tour");
      await b.screenshot("tour-authorized-"+width);
      await b.button("Next");
      await b.wait("document.querySelector('dialog progress')?.value === 7","authorized USSD tour");
      await b.button("Finish");
      assert.deepEqual(await b.evaluate("Array.from(document.querySelectorAll('form input, form select')).map(el=>[el.id,el.value,el.checked])"),authorizedInputs);
      assert.equal(f.client.createCalls.length+f.client.updateCalls.length,mutationsBefore);
      assert.equal(f.oauthCalls(),oauthBefore);
      await b.wait("!!document.querySelector('button[aria-label^=\"Save action:\"][aria-disabled=\"false\"]')","save enabled");
      await b.click('button[aria-label^="Save action:"][aria-disabled="false"]');
      await b.wait("!!document.getElementById('saved-action-"+createdId+"')","saved recommendation rendered");
      const select="#saved-action-"+createdId+" select";
      await b.evaluate("(()=>{const el=document.querySelector("+JSON.stringify(select)+");el.focus();el.value='Done';el.dispatchEvent(new Event('change',{bubbles:true}));})()");
      await b.wait("document.querySelector("+JSON.stringify(select)+")?.value==='Done' && document.querySelector("+JSON.stringify(select)+")?.getAttribute('aria-disabled')==='false'","status persisted and refreshed");
      await b.click("#saved-actions-refresh");await b.wait("document.querySelector("+JSON.stringify(select)+")?.value==='Done' && document.getElementById('saved-actions-refresh')?.getAttribute('aria-disabled')==='false'","authoritative refresh");
      assert.equal(f.client.createCalls.length,1);assert.equal(f.client.updateCalls.length,1);
      await b.evaluate("document.querySelector("+JSON.stringify(select)+").focus()");assert(await b.evaluate("document.activeElement.matches("+JSON.stringify(select)+")"));await b.checkLayout();await b.screenshot("authorized-"+width,"#saved-actions-title");
      const hold=f.hold();await b.click("#saved-actions-refresh");await hold.started;
      await b.logout();hold.release();await b.wait("fetch(\'/auth/session\').then(r=>r.json()).then(s=>s.authorized===false)","server logout");await delay(500);assert(!await b.evaluate(b.has(seedTitle)));
      assert(await b.evaluate(b.has("6.2")));await b.cdp("Page.navigate",{url:f.base+"/?history=1"});await b.wait("location.search===\"?history=1\" && document.body?.innerText.includes(\"Sign in with GitHub\")","history destination");const history=await b.cdp("Page.getNavigationHistory");await b.cdp("Page.navigateToHistoryEntry",{entryId:history.entries[history.currentIndex-1].id});await b.wait(b.has("Sign in with GitHub"),"history restoration");assert(!await b.evaluate(b.has(seedTitle)));
      const before=f.count();const oauth=f.oauthCalls();await b.login(43);await b.wait(b.has("Sign-in was not authorized"),"unapproved sign-in");assert.equal(f.oauthCalls()-oauth,2);assert.equal(f.count(),before);assert(!await b.evaluate(b.has(seedTitle)));await b.sample();
      await b.screenshot("denied-"+width,"#saved-actions-title");
      summary.push({viewport:width,ussd:"PASS",ussdNetwork,tour:"PASS",tourResponsiveSpotlight:"PASS",tourRecommendationsAccuracy:"PASS",tourStorageFallback:"PASS",tourInputPreservation:"PASS",tourAuthenticationRedirect:"PASS",tourKeyboard:"PASS",tourAccessibilityTree:"PASS",tourReducedMotion:"PASS",publicProviderCalls:0,unapprovedProviderCalls:0,approvedProviderCalls:f.count(),createCalls:f.client.createCalls.length,updateCalls:f.client.updateCalls.length,delayedLogout:"PASS",historyRevalidation:"PASS",keyboardSignIn:"PASS"});
    });
  }finally{await f.close();}
}
if(!keyboardOnly){
const f=await fixture(43131);
try{
  await browserSession(f,1440,1000,async b=>{
    await b.wait("!!document.querySelector('dialog.product-tour[open]')","first-visit welcome");
    await b.button("Skip tutorial");
    await b.sample();await b.login(42);await b.wait(b.has(seedTitle),"approved fixture");
    f.advance(31*60*1000);await b.evaluate("window.dispatchEvent(new Event('focus'))");await b.wait(b.has("Sign in with GitHub"),"expired session");assert(!await b.evaluate(b.has(seedTitle)));
    await b.sample();await b.screenshot("expired-1440","#saved-actions-title");
    await b.login(42);await b.wait(b.has(seedTitle),"reauthorized");
    f.auth.revoke("42");await b.evaluate("window.dispatchEvent(new Event('focus'))");await b.wait(b.has("Sign in with GitHub"),"revoked session");assert(!await b.evaluate(b.has(seedTitle)));
    f.rows.clear();f.rows.set(createdId,makeNotionPage({id:createdId,title:"Synthetic second participant fixture"}));
    await b.login(54);await b.wait(b.has("Synthetic second participant fixture"),"switched account");assert(!await b.evaluate(b.has(seedTitle)));
    // Reserve both active provider slots with delayed reads, then queue the real refresh.
    const first=f.hold();await b.evaluate("void fetch('/api/actions')");await first.started;
    const second=f.hold();await b.evaluate("void fetch('/api/actions')");await second.started;
    const count=f.count();await b.click("#saved-actions-refresh");await delay(100);
    f.auth.revoke("54");first.release();second.release();
    await b.wait(b.has("Sign in with GitHub"),"queued authorization revoked");await delay(500);
    assert.equal(f.count(),count);assert(!await b.evaluate(b.has("Synthetic second participant fixture")));
    summary.push({authorizationLoss:"PASS",expiry:"PASS",revocation:"PASS",switch:"PASS",queuedProviderCallsAfterRevocation:0});
  });
}finally{await f.close();}
}
await writeFile(join(evidence,"browser-summary.json"),JSON.stringify(summary,null,2)+"\n");
console.log(JSON.stringify(summary,null,2));
assert(summary.every(item=>item.customKeyboard!=="FAIL"),"Custom response keyboard regression failed");
