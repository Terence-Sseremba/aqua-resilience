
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
const evidence = resolve(process.argv[2] ?? "docs/aq-r07c.1-evidence");
await mkdir(evidence,{recursive:true});
const staticRoot = await validateStaticRoot(resolve("frontend/dist"));
const chrome = process.env.AQ_TEST_CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const seedId = "22222222-2222-2222-2222-222222222222";
const createdId = "33333333-3333-3333-3333-333333333333";
const seedTitle = "Synthetic private fixture";
const summary = [];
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
for(const [width,height,port] of [[1440,1000,43129],[375,812,43130]]){
  const f=await fixture(port);
  try{
    await browserSession(f,width,height,async b=>{
      await b.sample();await b.checkLayout();
      assert.equal(f.count(),0);assert(!b.network.some(r=>r.path.startsWith("/api/actions")));
      await b.screenshot("public-"+width);
      await b.evaluate("(()=>{const el=document.getElementById('population');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'840');el.dispatchEvent(new Event('input',{bubbles:true}));})()");
      await b.wait(b.has("16,800"),"modified calculations");
      await b.login(42);await b.wait(b.has(seedTitle),"approved saved record");await b.sample();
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
      summary.push({viewport:width,publicProviderCalls:0,unapprovedProviderCalls:0,approvedProviderCalls:f.count(),createCalls:f.client.createCalls.length,updateCalls:f.client.updateCalls.length,delayedLogout:"PASS",historyRevalidation:"PASS",keyboardSignIn:"PASS"});
    });
  }finally{await f.close();}
}
const f=await fixture(43131);
try{
  await browserSession(f,1440,1000,async b=>{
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
await writeFile(join(evidence,"browser-summary.json"),JSON.stringify(summary,null,2)+"\n");
console.log(JSON.stringify(summary,null,2));
