import { importantNoticePath, importantNoticeResponse, selectImportantNotice } from './lib/important-notice-preview-fixture.mjs';
import { strongReminderOpenedPath } from './lib/strong-reminder-preview-fixture.mjs';
// Loopback-only presentation server. No request is proxied to a real backend.
import http from 'node:http';
import path from 'node:path';
import { readFile, stat } from 'node:fs/promises';
import { handlesWithdrawalRequest, restoreDemoWithdrawalOrders, seedWithdrawalRecovery, withdrawalRecoveryResponse } from './lib/prototype-demo-withdraw-recovery.mjs';
import { installFormalProbeSession } from './lib/formal-probe-session.mjs';
import { demoDefaults, demoFixture, demoFleetFacts, demoOptions, demoProducts, initializeDemoPreviewAccount, setDemoPromotionReward } from './lib/prototype-demo-data.mjs';
import { seedDemoDayOneClaim, selectDemoDayOneAccount } from './lib/prototype-demo-day-one.mjs';
import { previewInterfaceLanguages, updatePreviewHomeDisplay } from './lib/design-review-fixture.mjs';
import { demoBadgeScenes, demoChainDepositAddress, demoChainDepositPolicyFee, demoWalletUsdt, initializeDemoWalletHistory, initializeLegacyStreakSavers, postDemoWalletEntries, recordDemoChainDeposit, seedDemoRewardClawback } from './lib/prototype-demo-wallet.mjs';
import { removeUnreservedLongBankOrder, seedBankSelectionScene, seedLongBankOrder } from './lib/prototype-demo-bank.mjs';
import { disabledLongOptions, normalizeDemoLongContent } from './lib/prototype-demo-long-content.mjs';
import { demoUserSelectedBank, restoreDemoBankWithdrawals, updateDemoBankWithdrawals } from './lib/prototype-demo-secondary.mjs';
import { beginDelayedDemoH4EventCommand, demoH4EventCommandResponse, initializeDemoH4State, seedDemoH4Gift, setDemoH4PromotionTiming, setDemoH4Scene } from './lib/prototype-demo-events.mjs';
import { ambassadorBinaryRoute, ambassadorBinaryResponse } from './lib/prototype-demo-ambassador.mjs';
import { createPrototypeMessages } from './lib/prototype-message-demo.mjs';
import { restoreSupportConversationNumbers, setTransferSampleOutcome, supportStateFor } from './lib/prototype-demo-support.mjs';
import { createPrototypeRealtime } from './lib/prototype-realtime.mjs';
import { demoAccountId, demoPurchasingAccountId, previewAccountId, previewSelectedAccountId } from './lib/prototype-demo-identity.mjs';
import { demoPaymentIntentMissing, demoPaymentScenario, selectDemoPaymentState } from './lib/prototype-demo-payment-mode.mjs';
import { createAuthDemo } from './lib/prototype-demo-auth.mjs';
import { createCheckoutFlowFixture } from './lib/checkout-flow-fixture.mjs';
import { previewPurchaseCashier } from './lib/purchase-payment-preview-fixture.mjs';
import { recordDemoTaskCancellation } from './lib/prototype-demo-auxiliary.mjs';
import { createMeEntryDotsFixture } from './lib/me-entry-dots-fixture.mjs';
import { applyDemoOrderTopupEvent, applyDemoOrderTopupScene, demoOrderTopupResponse, planDemoOrderTopupScene } from './lib/prototype-demo-order-topup.mjs';
import { demoTradeinRecovery, tradeinRecoveryStates } from './lib/prototype-demo-tradein-recovery.mjs';
import { demoRankSalaryCommand, isRankSalaryCommand } from './lib/prototype-demo-rank-salary.mjs';
import { createTrialLifecyclePreview } from './lib/trial-lifecycle-preview-fixture.mjs';
import { launchExchange } from './lib/prototype-demo-launch-exchange.mjs';
const root=path.resolve(process.env.DEMO_BUILD_ROOT||path.join(import.meta.dirname,'../dist/build/h5'));
const port=Number(process.env.DEMO_PORT||5190);
const state=structuredClone(demoDefaults),routes=[],init=[];
// A first-install API instance accepts case inputs only, never a demo wallet, purchase history or UI settings.
const launchMode=process.env.DEMO_LAUNCH_API;
if(launchMode==='1'||launchMode==='chains-open'){
  Object.assign(state,{launchPreview:true,interfaceLanguagesState:'default',inviteCodeRequiredState:'on',
    genesisShowcaseState:'hidden',withdrawNetworksState:'bep20',paymentState:launchMode==='chains-open'?'waiting':'usdt-off'});
  if(process.env.DEMO_STATE_FILE){
    const sample=JSON.parse(await readFile(process.env.DEMO_STATE_FILE,'utf8')).state;
    for(const key of ['launchExchangeEnabled','launchPlatformUsedUsdt','accountCreatedAt','withdrawAddressReputation'])
      if(Object.hasOwn(sample,key))state[key]=sample[key];
  }
}else if(process.env.DEMO_STATE_FILE){
  const saved=JSON.parse(await readFile(process.env.DEMO_STATE_FILE,'utf8')).state;
  Object.assign(state,saved,{walletLegacySeed:saved.walletLegacySeed??!saved.walletMovements});
  delete state.launchPreview;
  // Legacy snapshots put unscoped trade-in receipts in the general promotion command table.
  for(const [key,entry] of Object.entries(state.commands??{}))if(entry.operation==='tradeinSubmit')delete state.commands[key];
  restoreSupportConversationNumbers(state);
  for(const assignment of Object.values(saved.cancelledReplacementAssignments??{})){
    for(const task of assignment.recentTasks){
      if(task.status==='CANCELLED')recordDemoTaskCancellation(state,assignment,task);
    }
  }
  delete state.cancelledReplacementAssignments;
}
const authDemo=createAuthDemo(state);
const meEntryDots=createMeEntryDotsFixture(state);
const startedAt=Date.now();
normalizeDemoLongContent(state);
const unreservedBankQuote=removeUnreservedLongBankOrder(state);
if(process.env.DEMO_STATE_FILE&&!state.launchPreview){
  restoreDemoWithdrawalOrders(state);
  restoreDemoBankWithdrawals(state,startedAt);
  initializeDemoH4State(state,startedAt);
  initializeLegacyStreakSavers(state);
  if(state.computeTaskSnapshots){
    state.computeResumeAt=startedAt;
    for(const {device} of Object.values(state.computeTaskSnapshots)){
      if(device.productCode==='CLOUD-SHARE'&&device.deviceType==='CLOUD')device.deviceType='SHARE';
    }
  }
}else state.catalogAvailableAt=startedAt;
initializeDemoPreviewAccount(state,startedAt);
if (state.dayOnePreviewSkuTarget === undefined) selectDemoDayOneAccount(state,startedAt);
if(state.dataState==='empty')state.withdrawLimitState='open';
else if(state.withdrawLimitState==='used')state.withdrawLimitCreatedAt??=startedAt;
initializeDemoWalletHistory(state,state.previewFactsAt);
seedDemoDayOneClaim(state,previewSelectedAccountId(state),startedAt);
seedLongBankOrder(state,startedAt,unreservedBankQuote);
let locale=state.launchPreview?'en':'zh';
demoFleetFacts(new URL('http://127.0.0.1:'+port),locale,state);
// Wallet trade-ins and PIN verification stay together even when order checkout is disabled.
// Continue from an imported epoch, so the first scenario change never reuses it.
let scenarioEpoch=state.scenarioEpoch??0;
const walletFlow=createCheckoutFlowFixture(state,()=>locale,meEntryDots.orderProjection);
const checkoutFlow=process.env.DEMO_CHECKOUT_FLOW!=='0'?walletFlow:null;
// Preserve the Lite trial wallet's preconfigured credential in this mode.
if(!checkoutFlow)Object.assign(walletFlow.pin.state,{password:'246802',version:1});
const fixtureFor=(url,request)=>{
  if(['/api/app/team/quota','/api/store/purchase-eligibility'].includes(url.pathname))checkoutFlow?.observePayments();
  return demoFixture(url,locale,state,{...request,originalTrialPurchase:checkoutFlow?.originalTrialPurchase});
};
const trialLifecycle=createTrialLifecyclePreview(state,(url,request,mode)=>{
  if(state.trialReadState==='user-not-found')throw Object.assign(new Error('USER_NOT_FOUND'),{status:404});
  if(mode==='rejected-unknown'&&url.pathname==='/api/trial/start'){
    state.trialStartPhaseClosed=true;
    throw Object.assign(new Error('TRIAL_START_PREVIEW_UNKNOWN_DENIAL'),{status:409});
  }
  if(mode==='rejected'){
    if(url.pathname==='/api/trial/start')state.trialStartPhaseClosed=true;
    else if(state.trialRow?.state==='ACTIVE'&&!checkoutFlow?.originalTrialPurchase())
      checkoutFlow?.setTrialPurchaseSample(url.origin,'external');
  }
  return fixtureFor(url,request);
});
const messages=createPrototypeMessages({state,fixtureFor});
const realtime=createPrototypeRealtime({state,messages,fixtureFor});
await installFormalProbeSession({addInitScript:async(fn,arg)=>init.push(()=>{
  const snapshot=arg?.accountId==='user:'+demoAccountId
    ? {...arg,accountId:'user:'+demoPurchasingAccountId(state)}
    : arg;
  return '('+fn.toString()+')('+JSON.stringify(snapshot)+');';
}),route:async(matcher,handler)=>routes.push({matcher,handler}),routeWebSocket:realtime.routeWebSocket},{responseFor:fixtureFor,realtimeAccount:headers=>previewAccountId(state,headers)});
const seed=()=>'<script>'+init.map(script=>script()).join('\n')+"for(const [key,data] of [['nexgrid-locale-v1',{explicitChoice:'zh'}],['nexgrid-theme-v1',{mode:'dark'}]]){if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({type:'object',data}));}</script>";
// Browser records a scenario owns (design rule at demoSeedFleet): the App's account-scoped order, checkout, payment,
// trade-in and trial commands, event commands awaiting confirmation, recovery rows and caches. The payment PIN, profile, cart and preferences belong to the
// account and stay.
const scenarioStorageKeys=['nexgrid-orders-accounts-v1','nexgrid-order-action-accounts-v1','nexgrid-pending-checkout-accounts-v1','uvel-checkout-create-recovery-v1','nexgrid-checkout-server-order-recovery-v1','nexgrid-checkout-receipt-recovery-v1','nexgrid-remote-checkout-commands-v1','nexgrid-bundle-order-command-v1','nexgrid-bundle-receipt-recovery-v1','nexgrid-promotion-checkout-v1','nexgrid-promotion-commands-v1','uvel-purchase-payment-accounts-v1','uvel-purchase-payment-keys-accounts-v1','nexgrid-e3-capacity-payment-accounts-v1','nexgrid-e3-capacity-commands-accounts-v1','nexgrid-trial-accounts-v1','nexgrid-trial-purchase-preselection-accounts-v1','nexgrid-trial-convert-accounts-v1','nexgrid-trial-checkout-accounts-v1','nexgrid-trial-topup-return-accounts-v1','uvel-event-pending-accounts-v1'];
scenarioStorageKeys.push('nexgrid-rank-salary-command-v1','nexgrid-trial-lifecycle-commands-v1','nexgrid-bank-binding-receipt-accounts-v1');
const serverRun=Date.now().toString(36);
// The scenario a page or a reply belongs to: this server run and its scenario epoch.
const scenarioId=()=>serverRun+':'+(state.scenarioEpoch??0);
let tradeinRecoverySeed;
// Runs in every App page before the App starts (design rule at demoSeedFleet). It drops the records of another
// scenario, makes every same-origin request carry this page's scenario, and reloads the page when a reply comes from
// another scenario or another page has entered one, so a page of an old scenario never acts in the new one.
function previewScenarioPage(scenario,keys,purchaseCashierPrefix,eventScene,recoveryEntries){
  // No external IM request leaves the local preview.
  const openPopup=window.open;
  window.open=function(...args){
    if(args[0]==='https://t.me/uvel_preview'||args[0]==='https://wa.me/00000000000')args[0]='about:blank';
    return openPopup.apply(this,args);
  };
  // Keep the bank top-up placeholder on its current page.
  window.navigation?.addEventListener('navigate',event=>{if(event.destination.url==='https://api.hdpayadmin.com/pay/demo-preview-only')event.preventDefault();});
  // The app validates the hosted address first. Rewrite it before assigning the iframe's source.
  const iframeSrc=Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype,'src');
  Object.defineProperty(HTMLIFrameElement.prototype,'src',{...iframeSrc,set(value){
    const local=typeof value==='string'&&value.startsWith(purchaseCashierPrefix)?new URL(value).pathname:value;
    iframeSrc.set.call(this,local);
  }});
  const scenarioOwns=key=>typeof key==='string'&&(keys.includes(key)||key.startsWith('nexgrid.bank-withdraw.pending:'));
  if(localStorage.getItem('uvel-preview-scenario')!==scenario){
    for(const key of Object.keys(localStorage))if(scenarioOwns(key))localStorage.removeItem(key);
    for(const [key,value] of recoveryEntries)localStorage.setItem(key,JSON.stringify(value));
    localStorage.setItem('uvel-preview-scenario',scenario);
  }
  // An Activity preset replaces the event scene without a new scenario: the event commands awaiting confirmation go with it.
  if(localStorage.getItem('uvel-preview-event-scene')!==eventScene){localStorage.removeItem('uvel-event-pending-accounts-v1');localStorage.setItem('uvel-preview-event-scene',eventScene);}
  const follow=value=>{if(value&&value!==scenario)location.reload();};
  // Once another page has entered a new scenario the shared records are that scenario's: this page may neither write nor
  // remove them. A page still alone in the old scenario writes freely, and the next load of the new one clears its records.
  const {setItem,removeItem}=Storage.prototype,stale=(storage,key)=>storage===localStorage&&scenarioOwns(key)&&localStorage.getItem('uvel-preview-scenario')!==scenario;
  Storage.prototype.setItem=function(key,value){if(stale(this,key)){location.reload();return;}return setItem.call(this,key,value);};
  Storage.prototype.removeItem=function(key){if(stale(this,key)){location.reload();return;}return removeItem.call(this,key);};
  addEventListener('storage',event=>{if(event.key==='uvel-preview-scenario')follow(event.newValue);});
  const localPath=target=>{try{const url=new URL(target,location.href);return url.origin===location.origin?url.pathname:null;}catch{return null;}};
  const {open,send}=XMLHttpRequest.prototype;
  XMLHttpRequest.prototype.open=function(method,target,...rest){this.previewPath=localPath(target);return open.call(this,method,target,...rest);};
  XMLHttpRequest.prototype.send=function(body){
    if(this.previewPath){this.setRequestHeader('X-Preview-Scenario',scenario);this.addEventListener('loadend',()=>follow(this.getResponseHeader('X-Preview-Scenario')));}
    if(this.previewPath==='/api/points/state') this.setRequestHeader('X-Preview-Locale',document.documentElement.lang);
    return send.call(this,body);
  };
  const nativeFetch=window.fetch;
  window.fetch=function(input,init){
    const pathname=localPath(input instanceof Request?input.url:String(input));
    if(!pathname)return nativeFetch.call(this,input,init);
    const headers=new Headers(init?.headers??(input instanceof Request?input.headers:undefined));headers.set('X-Preview-Scenario',scenario);
    if(pathname==='/api/points/state') headers.set('X-Preview-Locale',document.documentElement.lang);
    return nativeFetch.call(this,input,{...init,headers}).then(response=>{follow(response.headers.get('X-Preview-Scenario'));return response;});
  };
}
function previewTransferOutbox(run,sample,defaultAccountId) {
  const marker='uvel-preview-support-transfer', previous=JSON.parse(sessionStorage.getItem(marker)||'null');
  if(previous?.run===run&&previous?.key===sample?.key&&previous?.accountId===sample?.accountId||!previous&&!sample)return;
  function update(row,add) {
    const account='user:'+(row.accountId??defaultAccountId);
    const outboxKey='support-human-outbox:'+account, pendingKey='support-pending-commands:'+account+':canonical-v1:conversations';
    const outbox=JSON.parse(sessionStorage.getItem(outboxKey)||'{}'), pending=JSON.parse(localStorage.getItem(pendingKey)||'{}');
    const slot='conversation:'+row.conversationNo;
    if(add) {
      outbox[slot]={text:'',failedSend:{text:row.text,kind:'unknown',settled:false,retryable:true,attempts:1}};
      pending[row.slot]=row.key;
    } else {
      delete outbox[slot];
      localStorage.removeItem('support-human-send:'+account+':'+row.key);
      localStorage.removeItem('support-human-send:'+account+':'+row.slot);
      const retainedKey='support-human-pending:'+account;
      const retained=JSON.parse(localStorage.getItem(retainedKey)||'{}');
      delete retained[slot];
      if(Object.keys(retained).length)localStorage.setItem(retainedKey,JSON.stringify(retained));
      else localStorage.removeItem(retainedKey);
      if(pending[row.slot]===row.key)delete pending[row.slot];
    }
    sessionStorage.setItem(outboxKey,JSON.stringify(outbox));
    localStorage.setItem(pendingKey,JSON.stringify(pending));
  }
  if(previous)update(previous,false);
  if(sample&&!sample.committed&&!sample.rejected)update(sample,true);
  sessionStorage.setItem(marker,JSON.stringify(sample?{run,key:sample.key,conversationNo:sample.conversationNo,slot:sample.slot,accountId:sample.accountId}:null));
}
function selectedSupportAccount(url) {
  const accountId=previewSelectedAccountId(state);
  if(!accountId)return null;
  if(state.messageState==='transferred')
    fixtureFor(new URL('/api/app/support/conversations/cursor',url),{method:()=> 'GET',accountId});
  return supportStateFor(state,accountId);
}
function scenarioSeed(url) {
  const sample=state.messageState==='transferred'?selectedSupportAccount(url)?.supportTransferSample:null;
  const recoveryEntries=tradeinRecoverySeed?.accountId===previewSelectedAccountId(state)?tradeinRecoverySeed.entries:[];
  const scenarioArgs=[scenarioId(),scenarioStorageKeys,previewPurchaseCashier.href,scenarioId()+':'+(state.eventSceneEpoch??0),recoveryEntries];
  return '<script>('+previewScenarioPage+')('+scenarioArgs.map(value=>JSON.stringify(value)).join(',')+');'
    +'('+previewTransferOutbox+')('+JSON.stringify(serverRun)+','+JSON.stringify(sample??null)+','+JSON.stringify(demoAccountId)+');</script>';
}
const mime={'.ico':'image/x-icon','.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.woff2':'font/woff2','.woff':'font/woff','.mp4':'video/mp4'};
const sendJson=(res,value,status=200)=>{res.writeHead(status,{'Content-Type':mime['.json'],'X-Preview-Scenario':scenarioId()});res.end(JSON.stringify(value));};
const recoveryReads = new Set(['/api/me/notification-preferences', '/api/vouchers', '/api/app/wallet/bills/summary']);
const modeledWrite=/^\/(auth\/users\/(refresh|logout|login)|api\/(me\/notification-preferences|goals(?:\/\d+(?:\/status)?)?|devices\/activate|devices\/slot-replacement(?:\/cancel)?|device\/\d+\/deactivate|orders(?:\/(quote|bundle|(?:DEMO-ORDER-\d+|DEMO-B84-[A-Z0-9-]+)\/(pay|cancel)))?|withdrawals\/eligibility|points\/sign-in|points\/streak-saver\/use|earnings\/milestones\/evaluate|points\/milestones\/\d+\/claim|points\/power-ups\/\d+\/activate|quests\/[^/]+\/claim|trial\/start|growth\/day-one\/page-observations\/(earn|store|s1-roi)|vouchers\/V-DESIGN\/claim|events\/demo-[^/]+\/(join|claim|spin|reminder)|events\/genesis-raffle\/demo-draw-0\/enter|content\/trust\/sections\/[^/]+\/view|content\/learning\/courses\/review-course-\d\/(start|complete|quiz)|notifications\/(read-all|\d+\/(read|actions))|app\/support\/conversations(?:\/DEMO-SUPPORT-\d+\/(read|replies|dismiss))?|app\/team\/ambassador-applications(?:\/\d+\/materials(?:\/files)?)?|app\/security\/(?:account-deletion(?:\/cancel)?|password)|app\/profile(?:\/language)?|app\/compute-share\/enrollments|app\/(?:download-clicks|presence\/heartbeat)|app\/trade-in\/(eligibility|quote|capacity-quote|submit)))$/;
const server=http.createServer(async(req,res)=>{
  // A write belongs to the scenario it started in: one whose body arrives after a scenario change is refused, and so
  // is any request from a page of another scenario (checked below).
  const startedIn=state.scenarioEpoch;
  const staleWrite=()=>req.method!=='GET'&&state.scenarioEpoch!==startedIn;
  const refuseStale=()=>sendJson(res,{code:409,message:'演示场景已切换，此操作未执行，请刷新页面',data:null},409);
  try {
    const url=new URL(req.url,'http://127.0.0.1:'+server.address().port);
    res.setHeader('Cache-Control','no-store');
    if(state.launchPreview&&!url.pathname.startsWith('/api/')&&!['/auth/users/login','/auth/users/logout','/auth/users/refresh'].includes(url.pathname))
      return sendJson(res,{code:404,message:'API_ONLY',data:null},404);
    if(req.method==='GET'&&url.pathname.startsWith(previewPurchaseCashier.pathname)){
      const intentNo=url.pathname.slice(previewPurchaseCashier.pathname.length);
      if(!/^PPI-PREVIEW-\d+$/.test(intentNo)){res.writeHead(404);return res.end();}
      res.setHeader('Content-Type',mime['.html']);
      return res.end(`<!doctype html><html lang="zh"><meta charset="utf-8"><title>模拟银行卡收银台</title><h1>模拟银行卡收银台</h1><p>${intentNo}</p></html>`);
    }
    if(checkoutFlow&&url.pathname==='/__checkout/state'){
      if(req.method==='POST'){
        let raw='';for await(const chunk of req)raw+=chunk;const update=JSON.parse(raw||'{}');
        if(update.resetPin){checkoutFlow.pin.state.password=null;checkoutFlow.pin.state.version=0;checkoutFlow.pin.state.attempts=5;checkoutFlow.pin.state.lockedUntil=null;}
        if(typeof update.dropNextPayment==='boolean')checkoutFlow.pin.state.dropNextPayment=update.dropNextPayment;
        if(update.observePayments===true)
          checkoutFlow.observePayments(Number.isSafeInteger(update.observedAt) ? update.observedAt : undefined);
        if(update.delayNextCreate===true)checkoutFlow.delayCreate();
        if('orderListScene' in update)checkoutFlow.selectOrderListScene(update.orderListScene);
        if('failNextHide' in update)checkoutFlow.failNextHide(update.failNextHide);
        if(typeof update.expireOrderPayment==='string'&&!checkoutFlow.expireOrderPayment(update.expireOrderPayment))
          return sendJson(res,{simulation:true,message:'PREVIEW_AWAITING_ORDER_PAYMENT_REQUIRED'},409);
        if(typeof update.observeLateOrderPayment==='string'&&!checkoutFlow.observeLateOrderPayment(update.observeLateOrderPayment))
          return sendJson(res,{simulation:true,message:'PREVIEW_EXPIRED_ORDER_PAYMENT_REQUIRED'},409);
        if(typeof update.confirmLateOrderPayment==='string'&&!checkoutFlow.confirmLateOrderPayment(update.confirmLateOrderPayment))
          return sendJson(res,{simulation:true,message:'PREVIEW_LATE_ORDER_PAYMENT_REQUIRED'},409);
        checkoutFlow.configureCheckoutReadback(update);
      }
      return sendJson(res,{simulation:true,payWrites:checkoutFlow.pin.state.payWrites,setupWrites:checkoutFlow.pin.state.setupWrites,configured:checkoutFlow.pin.state.password!==null,orders:state.createdOrders??[]});
    }
    if(req.method==='POST'&&url.pathname==='/__demo/me-entry-dots'){
      let raw='';for await(const chunk of req)raw+=chunk;
      const update=JSON.parse(raw||'{}'),accountId=String(update.accountId??previewSelectedAccountId(state)??'');
      if(!/^\d+$/.test(accountId))return sendJson(res,{code:422,message:'ME_DOTS_ACCOUNT_REQUIRED',data:null},422);
      return sendJson(res,{accountId,...meEntryDots.configure(accountId,update,checkoutFlow?.resetOrderHides)});
    }
    if(url.pathname==='/__demo/auth-requests')return sendJson(res,{simulation:true,requests:authDemo.trace});
    if(url.pathname==='/preview'){res.setHeader('Content-Type',mime['.html']);return res.end(await readFile(path.join(import.meta.dirname,'prototype-preview.html')));}
    if(url.pathname==='/__demo/state') {
      const reply=(status=200,message,withdrawalRecoverySeed)=>{
        const visibleOptions=demoOptions;
        const options=state.dataState==='empty'
          ? {...visibleOptions,withdrawLimitState:visibleOptions.withdrawLimitState.filter(([value])=>value==='open')}
          : visibleOptions;
        const supportReadbackState=selectedSupportAccount(url)?.supportReadbackState??'missing';
        const genesisHolder=!!state.genesisHolderAccount&&state.genesisHolderAccount===previewSelectedAccountId(state);
        return sendJson(res,{state,genesisHolder,options,simulation:true,withdrawalRecoverySeed,supportReadbackState,
          disabledLongOptions:disabledLongOptions(state),...(topupFlowDeposit?{topupFlowDeposit}:{}),...(message?{message}:{})},status);
      };
      let withdrawalRecoverySeed, longContentUnavailable, orderTopupFailure, topupFlowDeposit;
      if(req.method==='POST') {
        let body='';for await(const chunk of req)body+=chunk;
        const accountPayment=value=>['low-balance','reward-clawback-debt','urgent','late'].includes(value)?value:'';
        const update=JSON.parse(body||'{}'),wasEmpty=state.dataState==='empty',wasContent=state.contentState,
          wasPaymentMode=demoPaymentScenario(state),wasMissing=demoPaymentIntentMissing(state),
          wasTrialQuote=state.trialQuoteState,wasStreak=state.streakState,wasPowerUps=state.powerUpState,wasPromotionBuyer=state.promotionBuyer,
          wasBankAvailability=state.bankAvailabilityState;
        const now=Date.now();
        // Resolve linked reminder/showcase options before validating the prospective scenario.
        const noticeDraft={...state};
        selectImportantNotice(noticeDraft,update,locale);
        const optionChanges=Object.fromEntries(Object.entries(demoOptions)
          .filter(([key,options])=>!['promotionRewardState','homeDisplayState','jobsBaseState','supportReadbackState','orderTopupState','trialOriginalPurchaseState'].includes(key)
            &&options.some(([value])=>value===update[key]))
          .map(([key])=>[key,update[key]]));
        // API-only empty catalog, independent of the account's devices and wallet.
        if(update.catalogState==='empty')optionChanges.catalogState='empty';
        // API-only samples lacking a confirmed negative state in the legacy response.
        if(update.paymentState==='usdt-legacy-unknown')optionChanges.paymentState=update.paymentState;
        if(update.withdrawNetworksState==='legacy-unknown')optionChanges.withdrawNetworksState=update.withdrawNetworksState;
        if(update.bankAvailabilityState==='legacy-unknown')optionChanges.bankAvailabilityState=update.bankAvailabilityState;
        // A waiting slot replacement is a full-fleet scene.
        if(optionChanges.slotReplacementState==='pending')optionChanges.fleetState='full';
        else if(optionChanges.fleetState&&optionChanges.fleetState!=='full')optionChanges.slotReplacementState='none';
        if([null,'missing','FROZEN','RELEASED'].includes(update.walletGiftHoldState))
          optionChanges.walletGiftHoldState=update.walletGiftHoldState;
        const startsFrozenGift=optionChanges.walletGiftHoldState==='FROZEN'
          &&(update.reset||state.walletGiftHoldState!=='FROZEN');
        if(startsFrozenGift){
          optionChanges.promotionBuyer='sponsored-new';
          optionChanges.walletGiftReleaseBlocked=update.walletGiftReleaseBlocked===true;
        }
        const projected={...(update.reset?demoDefaults:state),...optionChanges};
        const taskSelection='taskState' in optionChanges;
        const dayOneSelection=taskSelection||('dayOneTargetState' in optionChanges
          &&projected.taskState==='pending'&&projected.catalogState==='sku-series');
        if(update.reset||dayOneSelection||'scopeState' in optionChanges)selectDemoDayOneAccount(projected,now);
        selectDemoPaymentState(projected,update.reset?demoDefaults.paymentState:wasPaymentMode,!update.reset&&wasMissing);
        const paymentMode=demoPaymentScenario(projected);
        const promotionBuyerChanged=projected.promotionBuyer!==wasPromotionBuyer;
        const resetAuth=update.reset||update.authState||update.savedAttemptState||promotionBuyerChanged||startsFrozenGift;
        normalizeDemoLongContent(projected);
        // A scenario change reseeds account facts; check B84 against the same prospective scenario before any mutation.
        const quotePolicyChange=['precision','precision-repriced'].includes(wasTrialQuote)&&['precision','precision-repriced'].includes(projected.trialQuoteState);
        const tradeinRecoverySelection=tradeinRecoveryStates.includes(update.tradeinRecoveryState)?update.tradeinRecoveryState:null;
        const bankSceneChange='bankAvailabilityState' in optionChanges
          && (demoUserSelectedBank(wasBankAvailability)||demoUserSelectedBank(projected.bankAvailabilityState));
        const genesisHolderSelection=typeof update.genesisHolder==='boolean';
        const scenarioChange=genesisHolderSelection||bankSceneChange||dayOneSelection||Boolean(tradeinRecoverySelection)||promotionBuyerChanged||startsFrozenGift||projected.contentState!==wasContent||['fleetState','slotReplacementState','checkoutState','trialState','benefitState','trialQuoteState','accountDeletionState','repurchaseState','scopeState','computeState'].some(key=>key in update&&(key!=='trialQuoteState'||!quotePolicyChange))||(projected.dataState==='empty')!==wasEmpty||accountPayment(paymentMode)!==accountPayment(wasPaymentMode);
        const scenarioFields=['fleetSeed','deviceActivations','deviceActivationReceipts','sampleOrdersAt','withdrawalSamplesAt','withdrawLimitCreatedAt','createdOrders','orderStatuses','retiredDeviceIds','cancelledReplacementTasks','slotReplacements','slotReplacementTasks','stoppedDevices','computeAnchor','computeTaskSnapshots','computeCycleStarts','computeResumeAt','deviceIds','deviceSequence','promotionGift','promotionGiftVersion','promotionRewardAt','commands','quotes','walletBalance','walletNexBalance','walletUsdtCheckpoint','walletLegacySeed','walletNexCheckpoint','walletMovements','withdrawalOrders','withdrawRecoveryDemo','walletOpeningMilestoneAt','walletOpeningStreak','streakSaverBalance','walletPurchaseDebits','milestoneClaimReceipts','trialRow','trialCommands','trialStartFailed','trialOrderNo','lastTrialConversion','lastTrialPaymentQuote','intentOrders','bankTopupDemo','ambassadorDemo','chainDepositEvents','chainDepositAddresses','orderTopupSamples','orderTopupPreview','genesisPurchases',
          'rankSalaryClaims','rankSalaryCommands','rankSalaryTransitions','rankSalaryExpirations','dayOneObservedRoi'];
        if(scenarioChange)for(const key of scenarioFields)delete projected[key];
        const topupSelection=demoOptions.orderTopupState.find(([value])=>value===update.orderTopupState);
        const scene=topupSelection?.[0]??projected.orderTopupState;
        const selectTopup=topupSelection||update.reset||scenarioChange;
        const chainPolicyChanged='topupChannels' in optionChanges||'paymentState' in optionChanges;
        const owner=projected.sessionState==='signed-out'||projected.authState==='signed-out' ? null
          : resetAuth?previewSelectedAccountId({...projected,authUser:null}):previewSelectedAccountId(state);
        const topupPlan=selectTopup||scene==='erc20-only'&&chainPolicyChanged
          ? planDemoOrderTopupScene(url,locale,projected,now,checkoutFlow,scene,owner)
          : null;
        if(topupPlan?.failure)return reply(409,topupPlan.failure);
        const reviewPlan=update.importantNoticeState==='review'
          ? planDemoOrderTopupScene(url,locale,projected,now,checkoutFlow,'finance-review',owner) : null;
        if(reviewPlan?.failure)return reply(409,reviewPlan.failure);
        if(update.reset){
          const {accountCreatedAt,supportConversationSequence}=state;
          for(const key of Object.keys(state))delete state[key];
          Object.assign(state,structuredClone(demoDefaults),{accountCreatedAt,supportConversationSequence});
        }
        state.previewFactsAt??=startedAt;
        updatePreviewHomeDisplay(state,update,Date.now());
        // A live trial conversion policy change keeps existing quotes and payment intents.
        if(typeof update.trialConversionEnabled==='boolean')state.trialConversionEnabled=update.trialConversionEnabled;
        if(['original','revised'].includes(update.rankGuideEdition))state.rankGuideEdition=update.rankGuideEdition;
        // API-only preview controls for live quota changes and pre-hold compatibility.
        if(Number.isSafeInteger(update.quotaMonthlyStock)&&update.quotaMonthlyStock>=0)state.quotaMonthlyStock=update.quotaMonthlyStock;
        if(update.quotaProductNo===null)delete state.quotaProductNo;
        else if(typeof update.quotaProductNo==='string'&&demoProducts(state).some(product=>
          product.id===update.quotaProductNo&&product.productType==='DEVICE'&&product.inventoryMode==='FINITE'))
          state.quotaProductNo=update.quotaProductNo;
        if(['normal','quote-loading','error'].includes(update.tradeinReadState))state.tradeinReadState=update.tradeinReadState;
        // A new B157 choice starts with the stale route unpublished again.
        if(demoOptions.purchaseTopupState.some(([value])=>value===update.purchaseTopupState))delete state.purchaseTopupStaleRefused;
        if(typeof update.quotaPaused==='boolean')state.quotaPaused=update.quotaPaused;
        if(['hold-on-create','legacy-live-quota'].includes(update.quotaHoldMode))state.quotaHoldMode=update.quotaHoldMode;
        if(update.reset&&update.quotaSalesSample==='sold-out')state.quotaSalesSample=update.quotaSalesSample;
        // Physical stock can run out while a payment quote is open, independently of E1.
        if(update.outOfStockProductNo===null)delete state.outOfStockProductNo;
        else if(typeof update.outOfStockProductNo==='string'&&demoProducts(state).some(product=>
          product.id===update.outOfStockProductNo&&product.inventoryMode==='FINITE')){
          state.outOfStockProductNo=update.outOfStockProductNo;
        }
        if(['single','paginated'].includes(update.securitySessionState))state.securitySessionState=update.securitySessionState;
        if(['credited','held','waiting-future','waiting','none','not-found'].includes(update.welcomeGiftState))
          state.welcomeGiftState=update.welcomeGiftState;
        if(['legacy','immediate','delayed','unfrozen','manual','disabled'].includes(update.referralRewardConfigState))
          state.referralRewardConfigState=update.referralRewardConfigState;
        Object.assign(state,optionChanges);
        if('importantNoticeState' in optionChanges)state.importantNoticeSample=noticeDraft.importantNoticeSample;
        if(update.failNextWelcomeGiftRead===true)state.failNextWelcomeGiftRead=true;
        if('withdrawQuoteState' in optionChanges)state.withdrawQuoteChangeConsumed=false;
        if('payoutAddressReadState' in optionChanges){
          state.payoutAddressInitialRead=optionChanges.payoutAddressReadState==='refresh-error';
          state.payoutAddressReadFailures=0;
        }
        if(update.reset||dayOneSelection||'scopeState' in optionChanges)selectDemoDayOneAccount(state,now);
        if(optionChanges.weekEndState)delete state.weekEndingAt;
        selectDemoPaymentState(state,update.reset?demoDefaults.paymentState:wasPaymentMode,!update.reset&&wasMissing);
        if(state.dataState==='empty')state.withdrawLimitState='open';
        if(resetAuth)authDemo.reset();
        if(genesisHolderSelection)state.genesisHolderAccount=update.genesisHolder?owner:null;
        if(update.registrationState)delete state.captchaInvalidReturned;
        if(update.authState)delete state.scopeCalls;
        if(update.stakingOpenState){delete state.stakingAttempts;delete state.stakingStatusReads;}
        longContentUnavailable=normalizeDemoLongContent(state);
        if(scenarioChange)for(const key of scenarioFields)delete state[key];
        if(scenarioChange){
          delete state.trialLifecycleAdvanceDays;
          delete state.trialStartPhaseClosed;
          delete state.trialBalancePurchase;
          delete state.trialBalanceCanResume;
          delete state.trialAccrualReductionUsdt;
          delete state.trialAccruedSeconds;
          delete state.trialNextWalletRefusal;
          delete state.trialDropNextExternalRefusal;
          delete state.trialExternalRefusalReadDelayMs;
          state.trialOriginalPurchaseState='none';
        }
        if(Number.isInteger(update.trialLifecycleAdvanceDays)&&update.trialLifecycleAdvanceDays>=0&&update.trialLifecycleAdvanceDays<=90) {
          state.trialLifecycleAdvanceDays=update.trialLifecycleAdvanceDays;
          checkoutFlow?.observePayments();
        }
        // API-only: make the retained App-mode sample job due. Lite compute cycles use their own settlement clock.
        if(update.finishSlotReplacementTask===true)for(const pair of Object.values(state.slotReplacements??{}))
          if(!pair.computeCycle)pair.taskEndsAt=Math.min(pair.taskEndsAt,now);
        if(state.billRefsState==='b84-deposit')demoChainDepositAddress(state,'ERC20');
        // The bank top-up selector starts that fixture afresh; ordinary reads and presentation changes keep its orders.
        if(scenarioChange||update.topupState)delete state.bankTopupUnknownByUser;
        if(update.topupState){
          delete state.bankTopupDemo;
          state.bankTopupReadbackState='confirming';
        }
        // The empty account's wallet holds nothing and the low-balance account's 820.64: facts every wallet payment
        // checks, not only numbers on screen.
        // Saved payout addresses and their OTP belong to the account scenario too.
        if(bankSceneChange)state.bankDemoByUser={};
        else if(scenarioChange)for(const demo of Object.values(state.bankDemoByUser??{})){
          Object.assign(demo,{quotes:{},orders:{},commands:{},addresses:{}});
          delete demo.addressOtp;
        }
        if(scenarioChange&&state.dataState==='empty')state.walletBalance=0;
        else if(scenarioChange&&paymentMode==='low-balance')state.walletBalance=820.64;
        else if((update.reset||scenarioChange)&&state.dataState!=='empty'&&paymentMode==='reward-clawback-debt')seedDemoRewardClawback(state,Date.now());
        const recoverySelection = demoOptions.withdrawRecoveryState.find(([value]) => value === update.withdrawRecoveryState);
        if (recoverySelection || update.reset || scenarioChange) {
          state.withdrawRecoveryState = recoverySelection?.[0] ?? 'off';
          withdrawalRecoverySeed = seedWithdrawalRecovery(state, state.withdrawRecoveryState);
        }
        if(update.reset||scenarioChange){
          state.scenarioEpoch=++scenarioEpoch;
          walletFlow.syncScenario();
          trialLifecycle.reset();
          tradeinRecoverySeed=undefined;
          delete state.tradeinRecoveryState;
        }
        if(update.trialStartReceiptState==='normal')trialLifecycle.release('start');
        if(update.trialStartReceiptState&&update.trialStartReceiptState!=='rejected')delete state.trialStartPhaseClosed;
        if(update.trialCancelReceiptState==='normal')trialLifecycle.release('cancel');
        if(taskSelection)delete state.weekClaims;
        if(update.riskState)delete state.riskDemo;
        // Install a different opening streak before the user records a streak or milestone command.
        const replaceStreak=(wasStreak!==state.streakState||wasPowerUps!==state.powerUpState)&&!state.walletLegacySeed
          &&!state.walletMovements?.some(row=>row.bizType==='DAILY_CHECK_IN'||row.bizType==='DAILY_MILESTONE')
          &&!state.milestoneClaimReceipts?.some(({result})=>result)&&!state.saverUsed;
        if(update.reset||scenarioChange||replaceStreak){
          for(const key of ['saverUsed','saverUsedAt','saverRestoredStreak','walletOpeningStreak','walletOpeningMilestoneAt',
            'streakSaverBalance','powerUps'])delete state[key];
          state.streakSeedAt=Date.now();
          state.checkedIn=false;
          state.milestoneClaims=[];
          initializeDemoWalletHistory(state,state.previewFactsAt??startedAt);
          const badgeScene=state.streakState==='normal'?demoBadgeScenes[state.powerUpState]:undefined;
          if(badgeScene)state.powerUps=state.walletOpeningStreak.days?[...badgeScene[1]]:[];
        }
        if(update.reset||scenarioChange)seedDemoDayOneClaim(state,previewSelectedAccountId(state),now);
        if(state.withdrawLimitState==='used'&&(update.reset||scenarioChange||update.withdrawLimitState==='used'))
          state.withdrawLimitCreatedAt=Date.now();
        if(typeof update.allCoursesDone==='boolean'){delete state.learningResults;delete state.learningReceipts;}
        if(update.ambassadorState)delete state.ambassadorDemo;
        if(update.eventState)delete state.raffleEntries;
        if(update.raffleState){state.raffleScenarioAt=Date.now();delete state.raffleEntries;}
        // Preview-only provider callback for trial checkout funding without a store order.
        if(Number.isFinite(update.trialTopupDepositUsdt)&&Number(update.trialTopupDepositUsdt.toFixed(6))===update.trialTopupDepositUsdt
          &&update.trialTopupDepositUsdt>0&&update.trialTopupDepositUsdt<=1000000){
          recordDemoChainDeposit(state,{network:'BEP20',
            grossAmountUsdt:(update.trialTopupDepositUsdt+Number(demoChainDepositPolicyFee(state))).toFixed(6),
            creditedUsdt:update.trialTopupDepositUsdt.toFixed(6),createdAt:now});
        }
        if(Number.isSafeInteger(update.trialWalletDebitUsdt)&&update.trialWalletDebitUsdt>0&&update.trialWalletDebitUsdt<=demoWalletUsdt(state)){
          postDemoWalletEntries(state,{bizNo:'TRIAL-PREVIEW-WALLET-'+now,bizType:'TRIAL_PREVIEW_WALLET',
            asset:'USDT',direction:'OUT',amount:update.trialWalletDebitUsdt,at:now,category:'purchase'});
        }
        if(Number.isSafeInteger(update.trialAccruedSeconds)&&update.trialAccruedSeconds>=0
            &&update.trialAccruedSeconds<=90*86400)state.trialAccruedSeconds=update.trialAccruedSeconds;
        if(typeof update.trialDropNextExternalRefusal==='boolean')state.trialDropNextExternalRefusal=update.trialDropNextExternalRefusal;
        if(Number.isInteger(update.trialExternalRefusalReadDelayMs)&&update.trialExternalRefusalReadDelayMs>=0
            &&update.trialExternalRefusalReadDelayMs<=6000)state.trialExternalRefusalReadDelayMs=update.trialExternalRefusalReadDelayMs;
        if([3,4].includes(update.trialPaymentFeePolicyVersion))state.trialPaymentFeePolicyVersion=update.trialPaymentFeePolicyVersion;
        if(['price-change','amount-mismatch','product-unlisted'].includes(update.trialNextWalletRefusal))state.trialNextWalletRefusal=update.trialNextWalletRefusal;
        if(state.catalogState==='available'&&(update.catalogState==='available'||update.reset||scenarioChange))
          state.catalogAvailableAt=now;
        if(update.promotionTiming)setDemoH4PromotionTiming(state,now);
        // A new Activity preset is a new event scene: pages drop the event commands of the old one (previewScenarioPage).
        if(update.eventState)state.eventSceneEpoch=(state.eventSceneEpoch??0)+1;
        if(update.eventState||scenarioChange)setDemoH4Scene(state,now);
        const rewardSelection=demoOptions.promotionRewardState.find(([value])=>value===update.promotionRewardState);
        if(rewardSelection||update.reset||scenarioChange){
          if(!setDemoPromotionReward(url,locale,state,now,rewardSelection?.[0]??state.promotionRewardState))
            return sendJson(res,{state,options:demoOptions,simulation:true,message:'PROMOTION_DEVICE_CAPACITY_UNAVAILABLE'},409);
        }
        if((update.eventState||scenarioChange)&&state.eventState==='claimed'&&state.dataState!=='empty'){
          const {slotCap,slotsUsed}=demoFleetFacts(url,locale,state);
          seedDemoH4Gift(state,now,slotCap-slotsUsed,demoProducts(state,url.origin));
        }
        if(update.benefitState)for(const key of ['trialStarted','voucherClaimed','voucherUsed'])delete state[key];
        if(typeof update.highestRank==='boolean')state.highestRank=update.highestRank;
        if(typeof update.allCoursesDone==='boolean')state.completed=update.allCoursesDone?[1,2,3]:[];
        if ('bankState' in update) updateDemoBankWithdrawals(state, Date.now());
        if (update.reset || scenarioChange) {
          demoFleetFacts(url,locale,state);
          if(bankSceneChange)seedBankSelectionScene(state,now);
          seedLongBankOrder(state, now);
        }
        realtime.stateChanged(update,previewSelectedAccountId(state));
        if(demoOptions.supportReadbackState.some(([value])=>value===update.supportReadbackState)){
          const supportAccount=selectedSupportAccount(url);
          if(supportAccount)setTransferSampleOutcome(supportAccount,update.supportReadbackState);
        }
        checkoutFlow?.selectPaymentMode(wasMissing);
        if(tradeinRecoverySelection&&tradeinRecoverySelection!=='off'){
          const accountId=previewSelectedAccountId(state);
          if(!checkoutFlow||!accountId||accountId!==demoPurchasingAccountId(state))
            return sendJson(res,{code:409,message:'PREVIEW_TRADEIN_RECOVERY_ACCOUNT_REQUIRED',data:null},409);
          const {entries,command}=demoTradeinRecovery(tradeinRecoverySelection,accountId,scenarioId(),(pathname,body)=>
            fixtureFor(new URL(pathname,url.origin),{accountId,method:()=>body?'POST':'GET',postDataJSON:()=>body,headers:()=>({})}),update.tradeinQuoteChanged===true);
          // Submitted wallet trade-ins already had a PIN. Enter 246810 manually on resume unless one was set earlier.
          const pin=checkoutFlow.pin.state;
          if((tradeinRecoverySelection==='tradein-unpaid'||tradeinRecoverySelection==='tradein-pending')&&pin.password===null){
            pin.password='246810';
            pin.version++;
          }
          if(command)checkoutFlow.pin.commands.set(command.kind+':'+command.commandKey,command);
          tradeinRecoverySeed={accountId,entries};
          state.tradeinRecoveryState=tradeinRecoverySelection;
        }
        const trialSample=demoOptions.trialOriginalPurchaseState.find(([value])=>value===update.trialOriginalPurchaseState);
        if(trialSample&&checkoutFlow){
          let result;
          try { result=checkoutFlow.setTrialPurchaseSample(url.origin,trialSample[0]); }
          catch(error){
            if(!error.status)throw error;
            result={status:error.status,message:error.message};
          }
          if(result.status!==200)return sendJson(res,{state,options:demoOptions,simulation:true,message:result.message},result.status);
        }
        if(state.paymentState==='remote-in-progress'&&(scenarioChange||wasPaymentMode!=='remote-in-progress')) {
          const payment=checkoutFlow?.seedRemoteOrderPayment(url.origin);
          if(payment&&payment.status!==200)throw Object.assign(new Error(payment.message),{status:payment.status});
        }
        if(reviewPlan){
          const result=applyDemoOrderTopupScene(url,state,now,checkoutFlow,'finance-review',reviewPlan);
          if(result.status!==200)return sendJson(res,result.body,result.status);
          state.importantNoticeSample.orderNo=result.body.data.orderNo;
        }
        if(selectTopup){
          const result=applyDemoOrderTopupScene(url,state,now,checkoutFlow,scene,topupPlan);
          if(result&&result.status!==200)orderTopupFailure={status:result.status,message:result.body.message};
          else {
            state.orderTopupState=scene;
            state.orderTopupPreview=result?.body.data??null;
          }
        }
        // API-only (scripts/topup-flow-preview.mjs): the current order sample gets a covering deposit, or is then paid.
        if(['credit','pay'].includes(update.orderTopupEvent)){
          const result=applyDemoOrderTopupEvent(state,Date.now(),update.orderTopupEvent);
          if(result.status!==200)orderTopupFailure={status:result.status,message:result.body.message};
        }
        // API-only (scripts/topup-flow-preview.mjs progress scene): one chain deposit credited to the shared demo wallet,
        // answered as its list row, so the deposit list, the wallet and its bills read the same entry (review N04).
        const flowDeposit=update.topupFlowDeposit;
        if(flowDeposit&&['BEP20','ERC20'].includes(flowDeposit.network)&&/^\d{1,7}(\.\d{1,6})?$/.test(String(flowDeposit.creditedUsdt))){
          const credited=String(flowDeposit.creditedUsdt);
          // The same deposit as its confirming row (review F07): its id, hash and address, credited at the actual time.
          const identity=/^CR-\d{1,12}$/.test(String(flowDeposit.depositId))&&/^0x[0-9a-f]{64}$/.test(String(flowDeposit.txHash))
            &&/^0x[0-9a-fA-F]{40}$/.test(String(flowDeposit.address))
            ?{depositId:flowDeposit.depositId,txHash:flowDeposit.txHash,address:flowDeposit.address}:{};
          topupFlowDeposit=recordDemoChainDeposit(state,{network:flowDeposit.network,...identity,
            grossAmountUsdt:(Number(credited)+Number(demoChainDepositPolicyFee(state))).toFixed(6),creditedUsdt:credited,
            createdAt:Number.isSafeInteger(flowDeposit.createdAt)?flowDeposit.createdAt:Date.now(),
            ...(Number.isSafeInteger(flowDeposit.creditedAt)?{creditedAt:flowDeposit.creditedAt}:{})});
        }
      }
      return reply(orderTopupFailure?.status,orderTopupFailure?.message
        ?? (longContentUnavailable?'LONG_CONTENT_UNAVAILABLE':undefined),withdrawalRecoverySeed);
    }
    if(url.pathname==='/preview-language'){locale=previewInterfaceLanguages().includes(url.searchParams.get('code'))?url.searchParams.get('code'):'en';if(state.profile)state.profile.language=previewInterfaceLanguages(state.interfaceLanguagesState).includes(locale)?locale:'en';return res.end('OK');}
    if(req.method==='GET'&&/^\/api\/promotions\/demo-promo-\d+\/banner\/[1-9][0-9]*$/.test(url.pathname)){res.setHeader('Content-Type','image/png');return res.end(await readFile(path.join(root,'static/promotion/purchase-gift-reference.png')));}
    const trustFile=req.method==='GET'&&url.pathname.match(/^\/api\/content\/trust\/documents\/(incorporation|msb|ein)\/file$/);
    if(trustFile&&process.env.DEMO_TRUST_DOCUMENTS_DIR){
      const entry=fixtureFor(new URL('/api/content/trust/documents',url.origin),{method:()=>'GET',postDataJSON:()=>({}),headers:()=>req.headers}).documents.find(item=>item.slot===trustFile[1]);
      res.setHeader('Content-Type','application/pdf');return res.end(await readFile(path.join(process.env.DEMO_TRUST_DOCUMENTS_DIR,entry.fileName)));
    }
    const trustPage=req.method==='GET'&&url.pathname.match(/^\/api\/content\/trust\/documents\/(whitepaper|incorporation|msb|ein)\/pages\/([1-9][0-9]?)$/);
    if(trustPage&&process.env.DEMO_TRUST_DOCUMENTS_DIR){res.setHeader('Content-Type','image/jpeg');return res.end(await readFile(path.join(process.env.DEMO_TRUST_DOCUMENTS_DIR,'pages',trustPage[1],`${trustPage[2]}.jpg`)));}
    if(url.pathname==='/api/app/support/advisor/avatar/1'&&req.method==='GET'){res.setHeader('Content-Type','image/webp');return res.end(await readFile(path.join(import.meta.dirname,'fixtures/demo-advisor-photo.webp')));}
    if(url.pathname==='/api/app/support/attachments/demo-image/content'&&req.method==='GET'){res.setHeader('Content-Type','image/webp');return res.end(await readFile(path.join(root,'static/img/home-glass-20260928/s1.webp')));}
    if(/onboarding|risk-disclosure|auth\/users\/register/.test(url.pathname)){state.scopeCalls??={};const key=req.method+' '+url.pathname;state.scopeCalls[key]=(state.scopeCalls[key]??0)+1;}
    // The signed-out switch refuses the refresh, so the App boots with no session at all.
    if(url.pathname==='/auth/users/refresh'&&state.sessionState==='signed-out')return sendJson(res,{code:401,message:'AUTH_REQUIRED',data:null},401);
    if(authDemo.handles(url.pathname)) {
      let raw='';for await(const chunk of req)raw+=chunk;
      const response=authDemo.handle(url,req.method,req.headers,raw?JSON.parse(raw):{});
      if(response.html){res.writeHead(response.status,{'Content-Type':mime['.html']});return res.end(response.html);}
      return sendJson(res,response.body,response.status);
    }
    if(/^\/(api|auth)\//.test(url.pathname)) {
      const page=req.headers['x-preview-scenario'];
      if(page&&page!==scenarioId())return refuseStale();
      if(['/api/app/trade-in/quote','/api/app/trade-in/eligibility','/api/app/trade-in/capacity-quote'].includes(url.pathname)
        ||state.launchPreview&&(url.pathname.startsWith('/api/withdrawals')||url.pathname==='/api/payout-addresses')){
        const buyer=previewAccountId(state,req.headers);
        if(!buyer)return sendJson(res,{code:401,message:'AUTH_REQUIRED',data:null},401);
        if(buyer!==demoPurchasingAccountId(state))return sendJson(res,{code:403,message:'PREVIEW_PURCHASE_ACCOUNT_REQUIRED',data:null},403);
      }
      if((url.pathname==='/api/legal/risk-disclosure/current'||url.pathname==='/api/legal/risk-disclosure/acknowledgment'
        ||(req.method==='GET'&&(url.pathname==='/api/store/catalog'||url.pathname==='/api/store/purchase-eligibility'))
        ||url.pathname==='/api/stakes'||url.pathname==='/api/stakes/open-status')
        &&!previewAccountId(state,req.headers))return sendJson(res,{code:401,message:'AUTH_REQUIRED',data:null},401);
      if(state.trialReadState==='user-not-found'&&/^\/api\/trial\/(?:state|eligibility|start|cancel|convert|purchase-options|commands\/[^/]+)$/.test(url.pathname)
          &&previewAccountId(state,req.headers))
        return sendJson(res,{code:404,message:'USER_NOT_FOUND',data:null},404);
      if(req.method==='GET'&&url.pathname==='/api/deposits/policy'&&state.orderTopupState==='policy-loading')
        await new Promise(resolve=>setTimeout(resolve,2500));
      if(req.method==='GET'&&url.pathname==='/api/trial/purchase-options'&&state.trialPurchaseReadState==='loading')
        await new Promise(resolve=>setTimeout(resolve,2800));
      const orderTopup=req.method==='GET'?demoOrderTopupResponse(url,state,locale,Date.now(),req.headers,checkoutFlow):undefined;
      if(orderTopup)return sendJson(res,orderTopup.body,orderTopup.status);
      if(req.method==='GET'){
        const accountId=previewAccountId(state,req.headers);
        const data=await meEntryDots.read(url,accountId,path=>
          fixtureFor(new URL(path,url.origin),{method:()=>req.method,headers:()=>req.headers,postDataJSON:()=>({})}),checkoutFlow?.paginateOrderPage);
        if(data!==undefined)return sendJson(res,{code:0,message:'OK',data});
      }
      // The legacy preset now reflects the closed App pool, independent of I5 acknowledgment.
      if(req.method==='POST'&&url.pathname==='/api/stakes'&&state.stakingOpenState!=='readonly') {
        let raw='';for await(const chunk of req)raw+=chunk;
        state.stakingAttempts??=[];state.stakingAttempts.push({key:req.headers['idempotency-key'],...JSON.parse(raw||'{}')});
        if(state.stakingOpenState==='disclosure')return sendJson(res,{code:409,message:'STAKING_POOL_STOPPED',data:null},409);
        return sendJson(res,{code:503,message:'DEMO_STAKING_RESULT_UNKNOWN',data:null},503);
      }
      if(req.method==='GET'&&url.pathname==='/api/stakes/open-status'&&state.stakingOpenState!=='readonly') {
        state.stakingStatusReads=(state.stakingStatusReads||0)+1;
        return sendJson(res,{code:0,message:'OK',data:{stakingCommandProtocol:1,sourceEnvironment:'PRODUCTION',runId:'',status:'NOT_FOUND'}});
      }
      if(req.method==='POST'&&meEntryDots.handlesCancel(url.pathname)){
        for await(const chunk of req) { /* Drain the command body before checking scenario ownership. */ }
        if(staleWrite())return refuseStale();
        const data=meEntryDots.cancelOrder(previewAccountId(state,req.headers),req.headers['idempotency-key']);
        return sendJson(res,{code:0,message:'OK',data});
      }
      if(state.launchPreview&&['/api/config/exchange/caps','/api/exchange','/api/exchange/recovery'].includes(url.pathname)){
        const accountId=previewAccountId(state,req.headers);
        let raw='';for await(const chunk of req)raw+=chunk;
        const data=launchExchange(url,state,{method:()=>req.method,headers:()=>req.headers,postDataJSON:()=>raw?JSON.parse(raw):{}},accountId);
        return sendJson(res,{code:0,message:'OK',data});
      }
      if(walletFlow.handlesWallet(url.pathname)||checkoutFlow?.handles(url.pathname)
        ||(!checkoutFlow&&/^\/api\/orders(?:\/|$)/.test(url.pathname)&&previewAccountId(state,req.headers)!==demoPurchasingAccountId(state))){
        let raw='';for await(const chunk of req)raw+=chunk;
        if(staleWrite())return refuseStale();
        const response=await walletFlow.handle(url,{method:()=>req.method,headers:()=>req.headers,postDataJSON:()=>raw?JSON.parse(raw):{}});
        if(response.drop){res.destroy();return;}
        const data=response.data;
        const trialSuccess=response.status===200&&(url.pathname==='/api/trial/convert'
          || data?.kind==='TRIAL_CONVERT'||data?.kind==='trial-convert');
        return sendJson(res,{code:response.status===200?0:response.status,message:trialSuccess?'success':response.message,data},response.status);
      }
      if(isRankSalaryCommand(url.pathname,req.method)){
        let request=null;
        if(req.method==='POST'){
          let raw='';for await(const chunk of req)raw+=chunk;
          request=raw?JSON.parse(raw):null;
          await new Promise(resolve=>setTimeout(resolve,350));
          if(staleWrite())return refuseStale();
        }
        const response=demoRankSalaryCommand(state,url.pathname,req.method,previewAccountId(state,req.headers),req.headers['idempotency-key'],request);
        return sendJson(res,response.body,response.status);
      }
      const withdrawalRequest = handlesWithdrawalRequest(url.pathname, req.method);
      const modeledBankWrite=/^\/api\/(withdrawals\/bank\/(beneficiary(?:\/(?:otp|bank))?|quotes(?:\/BQ-[a-f0-9]{32}\/abandon)?|orders)|payout-addresses(?:\/otp\/send)?)$/.test(url.pathname);
      const modeledBankTopup=req.method==='POST'&&/^\/api\/app\/deposits\/vietqr\/intents(?:\/[^/]+\/cancel)?$/.test(url.pathname);
      const bankTopupEndpoint=/^\/api\/app\/(payments\/(config|fx-quote)|deposits\/vietqr\/(receipts|intents(?:\/[^/]+(?:\/cancel)?)?))$/.test(url.pathname);
      if(bankTopupEndpoint&&!(req.method==='GET'&&!url.pathname.endsWith('/cancel'))&&!modeledBankTopup)return sendJson(res,{code:405,message:'METHOD_NOT_ALLOWED',data:null});
      const securityRevoke=req.method==='POST'&&/^\/api\/app\/security\/sessions\/(?:[^/]+\/revoke|revoke-others)$/.test(url.pathname);
      const realtimeTicket=req.method==='POST'&&url.pathname==='/api/app/support/realtime-ticket';
      const computeWrite=req.method==='POST'&&url.pathname==='/api/tasks/simulated/stop';
      const trialWrite=req.method==='POST'&&/^\/api\/trial\/(start|cancel|convert)$/.test(url.pathname);
      const conversationDelete=req.method==='DELETE'&&/^\/api\/app\/support\/conversations\/DEMO-SUPPORT-\d+$/.test(url.pathname);
      const notificationDelete=req.method==='DELETE'&&/^\/api\/notifications\/[^/]+$/.test(url.pathname);
      if(notificationDelete&&!previewAccountId(state,req.headers))return sendJson(res,{code:401,message:'AUTH_REQUIRED',data:null},401);
      const noticePath=importantNoticePath.exec(url.pathname);
      if(noticePath&&req.method===(noticePath[2]?'POST':'GET')){
        const account=previewAccountId(state,req.headers);
        if(!account)return sendJson(res,{code:401,message:'AUTH_REQUIRED',data:null},401);
        const data=importantNoticeResponse(state,account,noticePath,url.searchParams.get('locale')??locale);
        return sendJson(res,{code:0,message:'OK',data});
      }
      const strongReminderOpen=req.method==='POST'&&strongReminderOpenedPath.test(url.pathname);
      const genesisPurchase=req.method==='POST'&&url.pathname==='/api/genesis/purchase';
      if(req.method!=='GET'&&!genesisPurchase&&!securityRevoke&&!realtimeTicket&&!trialWrite&&!computeWrite&&!conversationDelete&&!notificationDelete&&!strongReminderOpen&&!modeledWrite.test(url.pathname)&&!withdrawalRequest&&!modeledBankWrite&&!modeledBankTopup&&url.pathname!=='/api/legal/risk-disclosure/acknowledgment')return sendJson(res,{code:409,message:'该演示操作尚未配置，请使用外侧面板切换状态',data:null},409);
      if(req.method==='GET'&&url.pathname==='/api/trial/state'&&state.trialReadState==='error')
        return sendJson(res,{code:503,message:'TRIAL_STATE_UNAVAILABLE',data:null},503);
      if(req.method==='GET'&&url.pathname==='/api/notifications'&&url.searchParams.has('cursor')&&state.notificationPageState==='error')
        return sendJson(res,{code:503,message:'NOTIFICATION_PAGE_UNAVAILABLE',data:null},503);
      if(req.method==='GET'&&url.pathname==='/api/notifications'&&!url.searchParams.has('cursor')&&state.notificationPageState==='head-error')
        return sendJson(res,{code:503,message:'NOTIFICATION_PAGE_UNAVAILABLE',data:null},503);
      const noticeList=req.method==='GET'&&url.pathname==='/api/notifications';
      const supportInbox=req.method==='GET'&&url.pathname==='/api/app/support/conversations/cursor';
      const messageCenterState=state.messageCenterState;
      if((noticeList&&messageCenterState==='notification-denied')||(supportInbox&&messageCenterState==='support-denied'))
        return sendJson(res,{code:403,message:'GEO_ENDPOINT_BLOCKED',data:null},403);
      if((noticeList||supportInbox)&&messageCenterState==='cold-cooldown'){
        res.setHeader('Retry-After','30');
        return sendJson(res,{code:429,message:'TOO_MANY_REQUESTS',data:null},429);
      }
      if(supportInbox&&['support-head-error','support-unread-unknown'].includes(messageCenterState))
        return sendJson(res,{code:503,message:'SUPPORT_CONVERSATIONS_LOAD_FAILED',data:null},503);
      if(req.method==='POST'&&url.pathname==='/api/notifications/read-all'&&messageCenterState==='clear-failed')
        return sendJson(res,{code:503,message:'NOTIFICATION_UPDATE_FAILED',data:null},503);
      const tradeinQuoteRead=req.method==='POST'&&url.pathname==='/api/app/trade-in/quote';
      const tradeinRead=tradeinQuoteRead||(req.method==='POST'&&url.pathname==='/api/app/trade-in/eligibility')
        ||(req.method==='GET'&&url.pathname==='/api/app/trade-in/config');
      if(tradeinQuoteRead&&state.tradeinReadState==='quote-loading')
        await new Promise(resolve=>setTimeout(resolve,10000)); // Keep the amount unknown within the App's 12-second timeout.
      if(tradeinRead&&state.tradeinReadState==='error')
        return sendJson(res,{code:503,message:'TRADEIN_READ_UNAVAILABLE',data:null},503);
      const businessRead=req.method==='GET'&&(recoveryReads.has(url.pathname)||/^\/api\/(config\/(platform|v-rank|exchange|repurchase|staking|commission)|store\/(catalog|purchase-eligibility)|team\/(rank|binary)|app\/(team|payments|deposits|home\/overview|proof|network|security|support|developer)|content\/(learning|trust|how-it-works|i18n)|quests\/state|events|points\/state|devices\/earnings|exchange|repurchase|withdrawals|payout-addresses|deposits|notifications|goals|promotions|promotion-rewards|tasks|payment-methods|developer|public\/referrals|legal\/(privacy|risk)|staking|stakes)/.test(url.pathname));
      if(bankTopupEndpoint&&state.dataState==='error')return sendJson(res,{code:503,message:url.pathname.endsWith('/config')?'PAYMENT_CONFIG_UNAVAILABLE':url.pathname.endsWith('/fx-quote')?'FX_QUOTE_UNAVAILABLE':'VIETQR_RUNTIME_PROFILE_INVALID',data:null},503);
      const walletBillsRead=req.method==='GET'&&url.pathname==='/api/app/wallet/bills';
      if((businessRead||walletBillsRead)&&state.dataState==='error')return sendJson(res,{code:503,message:'暂时无法加载，请重试',data:null},503);
      if(businessRead&&state.dataState==='loading')await new Promise(resolve=>setTimeout(resolve,5000));
      if(state.powerUpState==='slow'&&/^\/api\/points\/power-ups\/\d+\/activate$/.test(url.pathname))await new Promise(resolve=>setTimeout(resolve,4000));
      const eventCommand=demoH4EventCommandResponse(url,req.method,state,req.headers);
      if(eventCommand)return sendJson(res,eventCommand,eventCommand.code||200);
      // A material read that answers late with the facts it saw when it arrived (simulates a GET overtaken by a POST).
      if(req.method==='GET'&&state.ambassadorIoState==='late-read-once'&&/^\/api\/app\/team\/ambassador-applications\/\d+\/materials$/.test(url.pathname)){
        state.ambassadorIoState='normal';
        const data=fixtureFor(url,{method:()=>'GET',postDataJSON:()=>({}),headers:()=>req.headers});
        await new Promise(resolve=>setTimeout(resolve,4000));
        return sendJson(res,{code:0,message:'OK',data});
      }
      // Material uploads (multipart) and private material files carry raw bytes.
      const ambassadorBinary=ambassadorBinaryRoute(url.pathname,req.method);
      if(ambassadorBinary){
        const chunks=[];for await(const chunk of req)chunks.push(chunk);
        if(staleWrite())return refuseStale();
        const result=await ambassadorBinaryResponse(url,state,{method:req.method,headers:req.headers,body:Buffer.concat(chunks)},locale);
        if(result.file){res.writeHead(200,{'Content-Type':result.file.contentType,'Content-Disposition':"inline; filename*=UTF-8''"+encodeURIComponent(result.file.name),'X-Content-Type-Options':'nosniff','X-Preview-Scenario':scenarioId()});return res.end(result.file.bytes);}
        return sendJson(res,{code:0,message:'OK',data:result.data});
      }
      let body='';for await(const chunk of req)body+=chunk;
      if(staleWrite())return refuseStale();
      if(strongReminderOpen){
        const accountId=previewAccountId(state,req.headers);
        if(!accountId)return sendJson(res,{code:401,message:'AUTH_REQUIRED',data:null},401);
        const account=supportStateFor(state,accountId),seen=account.strongReminderSeenThrough;
        const data=fixtureFor(url,{method:()=>req.method,accountId,postDataJSON:()=>({})});
        if(account.strongReminderSeenThrough!==seen)realtime.strongReminderChanged(accountId);
        return sendJson(res,{code:0,message:'OK',data});
      }
      if(req.method==='POST'&&meEntryDots.handlesClaim(url.pathname)){
        const data=meEntryDots.claim(url.pathname,previewAccountId(state,req.headers),JSON.parse(body||'{}'),req.headers['idempotency-key']);
        return sendJson(res,{code:0,message:'OK',data});
      }
      const delayedEvent=beginDelayedDemoH4EventCommand(url,req.method,state,req.headers,Date.now());
      if(delayedEvent){
        await new Promise(resolve=>setTimeout(resolve,5000));
        if(staleWrite()||delayedEvent.record!==state.h4Events)return refuseStale();
      }
      if (withdrawalRequest) {
        const response = withdrawalRecoveryResponse(state, url.pathname, req.method, req.headers, JSON.parse(body || '{}'));
        return sendJson(res, response.body, response.status);
      }
      if(conversationDelete) {
        const data=fixtureFor(url,{method:()=>req.method,postDataJSON:()=>JSON.parse(body||'{}'),headers:()=>req.headers});
        return sendJson(res,{code:0,message:'OK',data});
      }
      if(messages.matches(url,req.method)) {
        const result=await messages.request(url,{method:()=>req.method,postDataJSON:()=>JSON.parse(body||'{}'),headers:()=>req.headers});
        return sendJson(res,result.body,result.status);
      }
      if(bankTopupEndpoint)return sendJson(res,{code:0,message:'success',data:fixtureFor(url,{method:()=>req.method,postDataJSON:()=>JSON.parse(body||'{}'),headers:()=>req.headers})});
      const trialCommandPath=/^\/api\/trial\/commands\/([^/]+)$/.exec(url.pathname);
      if(req.method==='GET'&&trialCommandPath){
        const result=trialLifecycle.read(url,trialCommandPath[1],req.headers);
        return sendJson(res,result.body,result.status);
      }
      const trialLifecyclePath=/^\/api\/trial\/(start|cancel)$/.exec(url.pathname);
      if(req.method==='POST'&&trialLifecyclePath){
        const result=trialLifecycle.submit(url,trialLifecyclePath[1],req.headers,JSON.parse(body||'{}'));
        return sendJson(res,result.body,result.status);
      }
      if(/^\/api\/trial\/(state|eligibility|purchase-options|convert)$/.test(url.pathname)) {
        const data=fixtureFor(url,{method:()=>req.method,postDataJSON:()=>JSON.parse(body||'{}'),headers:()=>req.headers});
        if(req.method==='GET'&&url.pathname==='/api/trial/state'&&state.trialReadState==='slow')
          await new Promise(resolve=>setTimeout(resolve,2800));
        return sendJson(res,{code:0,message:'success',data});
      }
      if(url.pathname==='/api/legal/terms/current')return sendJson(res,{code:0,message:'OK',data:demoFixture(url,locale,state,{method:()=>req.method,postDataJSON:()=>({}),headers:()=>req.headers})});
      for(const route of [...routes].reverse()) {
        if(route.matcher!=='**/*'&&!route.matcher(url))continue;
        await route.handler({request:()=>({url:()=>url.href,method:()=>req.method,headers:()=>req.headers,postDataJSON:()=>JSON.parse(body||'{}'),delayedEvent}),fulfill:async response=>{res.writeHead(response.status||200,{'Content-Type':response.contentType||mime['.json'],'X-Preview-Scenario':scenarioId()});res.end(response.body);},continue:async()=>{}});
        if(res.writableEnded)return;
      }
      return sendJson(res,{code:404,message:'暂无演示内容',data:null},404);
    }
    let file=path.resolve(root,'.'+decodeURIComponent(url.pathname));
    if(file!==root&&!file.startsWith(root+path.sep)){res.writeHead(403);return res.end();}
    if(url.pathname==='/'||(await stat(file).catch(()=>null))?.isDirectory())file=path.join(file,'index.html');
    const bytes=await readFile(file);res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');
    const savedAttempt=path.extname(file)==='.html'?authDemo.savedAttempt():null;
    const attemptSeed=savedAttempt?'<script>sessionStorage.setItem("uvel-login-attempt",'+JSON.stringify(JSON.stringify(savedAttempt))+');</script>':'';
    res.end(path.extname(file)==='.html'?bytes.toString().replace('<head>','<head>'+scenarioSeed(url)+seed()+attemptSeed+(state.authState==='signed-out'?'<script>localStorage.removeItem("nexgrid-auth-v1");</script>':'')):bytes);
  }catch(error){console.error(req.method,req.url,error.message);if(Number.isInteger(error.status)&&error.status>=400&&error.status<600)return sendJson(res,{code:error.status,message:error.message,data:error.data??null},error.status);res.writeHead(error.code==='ENOENT'?404:500);res.end('Preview resource unavailable');}
});
realtime.attach(server);
// QA can pause the provider clock and use POST /__checkout/state to observe on demand.
if(checkoutFlow&&process.env.DEMO_PAYMENT_AUTO_OBSERVE!=='0'){
  const observer=setInterval(()=>{
    try { checkoutFlow.observePayments(); }
    catch(error) { console.error('Preview payment observation failed:',error.message); }
  },1000);
  observer.unref();
  server.once('close',()=>clearInterval(observer));
}
server.listen(port,'127.0.0.1',()=>console.log('UVEL simulation: http://127.0.0.1:'+server.address().port+'/preview'));
