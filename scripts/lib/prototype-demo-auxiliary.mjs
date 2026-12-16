// Read-only samples for auxiliary screens. Never imported by production source.
import { demoTeamBusinessDate } from './prototype-demo-events.mjs';
import { demoReferralBuyer } from './prototype-demo-identity.mjs';
import { demoExistingUser } from './prototype-demo-sign-in.mjs';
import { demoCommissionGroups, demoCommissionTotals, demoLifetimeEarningsUsdt, demoSettledTasks, demoTeamPeriod } from './prototype-demo-wallet.mjs';

import { demoBatchPage } from './prototype-demo-secondary.mjs';
import { demoHasLongTasks } from './prototype-demo-long-content.mjs';
import { demoPurchaseBudgetPolicy, demoPurchaseNexPerUsdt, demoPurchasePolicy, demoRewardNexUsdtPrice, rankDevicePolicies, usesRankPreset } from './prototype-demo-rank-presets.mjs';

const day=86400000;
const proof={source:'server',sourceEnvironment:'PRODUCTION',runId:''};

// I5 published matrix (20260920), v2 defaults (20261103) and App display names (20261118).
const disclosureByCountry={
  CN:{jurisdiction:'CN',jurisdictionName:'Mainland China'},
  US:{jurisdiction:'US',jurisdictionName:'United States'},
  EU:{jurisdiction:'EU',jurisdictionName:'European Union'},
  SG:{jurisdiction:'SG',jurisdictionName:'Singapore'},
  VN:{jurisdiction:'SBV',jurisdictionName:'State Bank of Vietnam'},
};

// CountryCodeNormalizer recognizes some countries without a published disclosure.
function disclosureCountry(value) {
  const raw=String(value??'').trim().toUpperCase();
  if(/^[A-Z]{2}$/.test(raw))return raw;
  const alias=raw.normalize('NFD').replace(/\p{M}+/gu,'').replace(/\s+/g,' ');
  if(['84','+84','VIETNAM','VIET NAM','越南'].includes(alias))return 'VN';
  if(['86','+86','CHINA','中国'].includes(alias))return 'CN';
  if(['852','+852','HONG KONG','中国香港'].includes(alias))return 'HK';
  if(['65','+65','SINGAPORE','新加坡'].includes(alias))return 'SG';
  if(['44','+44','UNITED KINGDOM','英国'].includes(alias))return 'GB';
  return '';
}

export function recordDemoTaskCancellation(state, assignment, task) {
  const {deviceId,instanceNo,deviceType}=assignment;
  const {taskNo,startedAt,completableAt,queuedAt,actualDurationSec}=task;
  (state.cancelledReplacementTasks??={})[taskNo]={deviceId,instanceNo,deviceType,taskNo,startedAt,completableAt,queuedAt,actualDurationSec};
  // A cancelled job must no longer be eligible for the fleet's automatic settlement.
  if(state.slotReplacementTasks?.[taskNo]?.completedAt===null)delete state.slotReplacementTasks[taskNo];
}

export function demoTaskAssignments(state, devices, assignment, cancelledTask) {
  const assignments=new Map(devices.map(device=>[device.id,assignment(device)]));
  for(const saved of Object.values(state.cancelledReplacementTasks??{})){
    const {deviceId,instanceNo,deviceType,taskNo}=saved;
    // Recycled devices leave the fleet, but their task history remains readable.
    const row=assignments.get(deviceId)??assignment({id:deviceId,instanceNo,deviceType,activatedAt:null});
    if(row.currentTask?.taskNo===taskNo)row.currentTask=null;
    if(!row.currentTask&&'simulationState' in row)row.simulationState='STOPPED';
    row.recentTasks.unshift(cancelledTask(saved));
    assignments.set(deviceId,row);
  }
  return [...assignments.values()];
}

// The opening job is five minutes old when the scenario's fleet and orders are seeded.
const openingTaskStart=(state,now)=>(state.sampleOrdersAt??state.previewFactsAt??now)-300000;

export function demoCurrentTaskSample(state, device, settlement, now) {
  if(device.id!==settlement?.deviceId||device.activatedAt==null)return null;
  const restartedAt=state.deviceActivations?.[device.id]?.activatedAt;
  const taskNo=restartedAt?`DEMO-TASK-${device.id}-${restartedAt}`:'DEMO-TASK-4';
  if(state.cancelledReplacementTasks?.[taskNo])return null;
  const retained=state.slotReplacementTasks?.[taskNo];
  if(retained?.completedAt!=null)return null;
  // The long-name toggle changes the sample fields without restarting the job.
  if(retained&&Boolean(retained.simulation)===Boolean(settlement.simulation))return retained;
  const durationSec=600,deadline=state.slotReplacements?.[device.id]?.taskEndsAt;
  const startedAt=restartedAt??(deadline!=null?deadline-durationSec*1000:openingTaskStart(state,now));
  return {...settlement,taskNo,durationSec,completedAt:null,postedAt:null,
    startedAt:retained?.startedAt??new Date(startedAt).toISOString(),
    completableAt:retained?.completableAt??new Date(startedAt+durationSec*1000).toISOString(),
    ...(settlement.simulation&&{amount:0.031874,simulation:{...settlement.simulation,rewardAmount:'0.031874'}})};
}

export function auxiliaryDemo(url,locale,state,request,read,walletBills,fleetDevices,referralFacts,networkMembers) {
  if(request.method()!=='GET')return undefined;
  const p=url.pathname,now=Date.now(),iso=new Date(now).toISOString(),empty=state.dataState==='empty';
  const lang=(url.searchParams.get('locale')||url.searchParams.get('language')||locale).split('-')[0];
  const text=(zh,en,vi)=>lang==='zh'?zh:lang==='vi'?vi:en;
  // No published overrides in this demo: keep the App's bundled dictionary.
  if(p==='/api/content/i18n')return {namespace:'*',locale:{zh:'zh-CN',en:'en-US',vi:'vi-VN'}[lang],messages:{},serverCanonical:true};
  // Existing src/store/commission.ts mock rates; other fields mirror the public projection's shipped defaults.
  if(p==='/api/config/commission/rates'&&url.searchParams.get('schemaVersion')==='2'){
    const { influenceClampMin, influenceClampMax, promoMultiplier } = demoPurchaseBudgetPolicy;
    return {...proof,serverCanonical:true,runId:null,schemaVersion:2,unilevel:[10,5,3,2,1,.5,.5].map((usdtPct,i)=>({level:'L'+(i+1),usdtPct,nexReward:demoPurchaseNexPerUsdt[i]})),unilevelPaused:Object.fromEntries([1,2,3,4,5,6,7].map(i=>['L'+i,false])),partnerTiersJson:{standard:0,verified:5000,premium:50000,diamond:500000},influenceClampMin,influenceClampMax,coolingDays:null,promoMultiplier};
  }
  const sample=text('原型演示资料，正式内容以发布版本为准。','Prototype sample. Refer to the published version for formal content.','Tài liệu nguyên mẫu. Nội dung chính thức theo phiên bản công bố.');
  if(p==='/api/app/proof') {
    const {createdAt:joinedAt}=read('/api/app/profile');
    const devices=fleetDevices();
    const members=networkMembers();
    const totalMembers=members.length,activeMembers=members.filter(member=>member.status==='ACTIVE').length;
    const {streak}=read('/api/points/state');
    const {referralCode,invitedCount,lifetimeInviterNex}=referralFacts();
    const earningsTotalUsdt=demoLifetimeEarningsUsdt(walletBills());
    const onlineDevices=devices.filter(device=>device.activatedAt!==null
      &&['ONLINE','BUSY','ACTIVE','RUNNING'].includes(device.runtimeStatus??device.status)).length;
    return {...proof,serverCanonical:true,generatedAt:iso,serverTime:iso,asOf:demoTeamBusinessDate(now),
      provenance:{source:'server',environment:'PRODUCTION',runId:'',timeZone:'Asia/Ho_Chi_Minh',businessDateBoundary:'Vietnam business date at Asia/Ho_Chi_Minh (UTC+07:00)',streakRule:'A missing business date breaks the current streak',percentileRule:'PROTOTYPE_SAMPLE'},
      joinedAt,activeDays:Math.max(0,Math.floor((now-Date.parse(joinedAt))/day)),onlineDevices,
      currentStreak:!streak.lastCheckInDate?null:streak.currentStreak,longestStreak:!streak.lastCheckInDate?null:streak.longestStreak,topPercentile:empty?null:7,earningsTotalUsdt,
      referralCode,referral:{invitedCount,lifetimeInviterNex},team:{totalMembers,activeMembers},
      availability:empty||!streak.lastCheckInDate?{status:'PARTIAL',...(!streak.lastCheckInDate&&{streak:'UNAVAILABLE'}),...(empty&&{percentile:'UNAVAILABLE'})}:{status:'READY'}};
  }
  if(p==='/api/config/commission/direct-referral'){
    const purchasePolicy=demoPurchasePolicy(state);
    const {coolingDays,usdtSharePct,enabled}=purchasePolicy;
    const rankBased=usesRankPreset(state);
    const purchase={...purchasePolicy,totalRatePct:empty?0:10};
    const {current}=rankDevicePolicies(state,state.previewFactsAt??now);
    const {effectiveAt,policyVersion,...deviceEarning}=current;
    const v2=url.searchParams.get('schemaVersion')==='2';
    return {...proof,serverCanonical:true,configured:!empty,policyVersion:empty?0:policyVersion,
      effectiveAt:empty?null:new Date(effectiveAt).toISOString(),
      nexUsdtPrice:empty?null:demoRewardNexUsdtPrice,purchase,deviceEarning,
      ...(v2&&{schemaVersion:2,settlementMode:'SEVEN_V2',purchaseSplitConfigured:!empty,
        purchaseSplit:{enabled,usdtSharePct},
        sevenLayerReference:{revision:empty?0:3,baseRatePct:empty||rankBased?null:10,coolingDays:empty?null:coolingDays,legacyNexPerUsd:0,
          ...(rankBased&&{purchaseBaseRateSource:'BENEFICIARY_RANK'})}})};
  }
  if(p==='/api/app/team/insights/direct-referral') {
    const version=Number(url.searchParams.get('schemaVersion')??1);
    const filter=version===2?url.searchParams.get('kind')??'all':'all';
    const period=url.searchParams.get('period')??'month';
    const page=Number(url.searchParams.get('page')??1),pageSize=Number(url.searchParams.get('pageSize')??20);
    if(![1,2].includes(version)||!['all','purchase','device_earning','direct_device_earning'].includes(filter)
      ||!['today','week','month','all'].includes(period)||!Number.isInteger(page)||page<1||page>2147483647
      ||!Number.isInteger(pageSize)||pageSize<1||pageSize>100){
      throw Object.assign(new Error('DIRECT_REFERRAL_QUERY_INVALID'),{status:422});
    }
    const window=demoTeamPeriod(period,now,url.searchParams.get('snapshotAt'));
    const all=demoCommissionGroups(state,state.previewFactsAt??now).filter(event=>
      event.kind.startsWith('direct_')&&window.contains(event.ts));
    const kind=filter==='purchase'?'direct_purchase':'direct_device_earning';
    const selected=filter==='all'?all:all.filter(event=>event.kind===kind);
    const events=selected.slice((page-1)*pageSize,page*pageSize).map(event=>({...event,settlementNo:event.id,
      sourceDeviceId:event.sourceDeviceId??null,basisUsdt:event.orderAmountUSD,policyVersion:event.policyVersion??3,nexUsdtPrice:demoRewardNexUsdtPrice,
      recoveryPendingUSDT:0,recoveryPendingNEX:0,cancelledUSDT:0,cancelledNEX:0,
      creditedUSDTAt:event.status==='unlocked'?new Date(event.unlockAt).toISOString():null,
      creditedNEXAt:event.status==='unlocked'?new Date(event.unlockAt).toISOString():null,
    }));
    return {...proof,serverCanonical:true,period,page,pageSize,totalRows:selected.length,events,
      split:{purchase:demoCommissionTotals(selected.filter(row=>row.kind==='direct_purchase')),
        deviceEarning:demoCommissionTotals(selected.filter(row=>row.kind==='direct_device_earning'))},
      ...(version===2&&{schemaVersion:2,kind:filter,summary:demoCommissionTotals(selected)}),
      generatedAt:iso,snapshotAt:window.snapshotAt};
  }
  // The simulated sample uses the v3 projection on the canonical assignment route.
  if(p==='/api/tasks/assignments'||p==='/api/tasks/v2/assignments') {
    const devices=fleetDevices();
    const v2=p.includes('/v2/');
    const phone=device=>['PHONE','MOBILE'].includes(device.deviceType);
    const longTasks=demoHasLongTasks(state);
    const v3=longTasks||(state.computeState==='cycles'&&devices.some(phone));
    if(v2&&(v3||!devices.some(device=>device.activatedAt!==null)))
      throw Object.assign(new Error('COMPUTE_V2_NOT_AVAILABLE'),{status:404});
    let settledTasks=demoSettledTasks(state,state.previewFactsAt??now);
    const [settlement]=settledTasks;
    const activeDevice=devices.find(row=>row.id===settlement?.deviceId);
    let running=activeDevice&&demoCurrentTaskSample(state,activeDevice,settlement,now);
    if(running&&(state.computeState??'app')==='app'){
      // Reuse the fleet's receipt and wallet settlement, including a first read after the deadline.
      const tasks=state.slotReplacementTasks??={},prior=tasks[running.taskNo];
      if(prior!==running)tasks[running.taskNo]={...running,receiptId:prior?.receiptId??11+Object.keys(tasks).length};
      if(Date.parse(running.completableAt)<=now){
        fleetDevices();
        settledTasks=demoSettledTasks(state,state.previewFactsAt??now);
        running=null;
      }
    }
    const task=(sample,status)=>{
      const completed=status==='COMPLETED';
      const cancelled=status==='CANCELLED';
      const completedAt=completed?new Date(sample.completedAt).toISOString():null;
      const startedAt=sample.startedAt??new Date(completed?sample.completedAt-sample.durationSec*1000:openingTaskStart(state,now)).toISOString();
      const elapsed=completed?sample.durationSec:cancelled?(sample.actualDurationSec??300)
        :Math.max(0,Math.min(sample.durationSec,Math.floor((now-Date.parse(startedAt))/1000)));
      const simulation=cancelled&&sample.simulation?{...sample.simulation,rewardAmount:'0.000000'}:sample.simulation;
      // A V3 assignment may still carry an existing V2 task on a different device.
      const v3Task=longTasks||(v3&&simulation);
      return {...proof,serverCanonical:true,
        ...((v2||v3)&&{protocolVersion:v3Task?3:2,queuedAt:v3Task?(sample.queuedAt??startedAt):null,
          actualDurationSec:v3Task?elapsed:null,pausedAt:null,pausedSeconds:0,configVersion:v3Task?sample.configVersion:null,
          settlementStatus:completed?'POSTED':'NONE',settlementBatchNo:completed?sample.batchNo:null,
          settledAt:completed?new Date(sample.postedAt).toISOString():null}),
        taskNo:sample.taskNo,deviceId:sample.deviceId,taskId:'demo-'+sample.taskClass.toLowerCase(),
        taskName:sample.taskName,taskClass:sample.taskClass,model:sample.model,client:sample.client,
        status,rewardUsdt:cancelled?0:sample.amount,requiredSeconds:sample.durationSec,...simulation,
        startedAt,
        completableAt:sample.completableAt??completedAt??new Date(Date.parse(startedAt)+sample.durationSec*1000).toISOString(),completedAt,
        receiptNo:completed?sample.receiptNo:null,proofNonce:null,proofExpiresAt:null};
    };
    const currentSample=settlement?{...settlement,taskNo:'DEMO-TASK-4',durationSec:600}:null;
    const assignment=device=>{
      if(v3&&phone(device)){
        const {id,instanceNo,deviceType}=device;
        const row={deviceId:id,instanceNo,deviceType,lockUntil:null,currentTask:null,recentTasks:[],phoneValidUntil:null};
        if(device.activatedAt==null||state.stoppedDevices?.includes(id))return {...row,simulationState:'STOPPED'};
        const snapshot=state.computeTaskSnapshots?.[id],first=state.computeCycleStarts?.[id];
        if(state.computeState!=='cycles'||snapshot?.device?.id!==id||snapshot.device.instanceNo!==instanceNo
          ||snapshot.device.deviceType!==deviceType||first==null||first>now||state.computeAnchor==null)
          return {...row,simulationState:'WAITING_CONFIG'};
        // The last phone check-in, not an assignment read or the next task, owns the one-hour lease.
        const phoneValidUntil=state.computeAnchor+3_600_000;
        if(now>=phoneValidUntil)return {...row,phoneValidUntil,simulationState:'EXPIRED'};
        const start=first+Math.floor((now-first)/60_000)*60_000;
        const currentTask=task({taskNo:'DEMO-TASK-'+id+'-'+start,deviceId:id,taskClass:'IG',taskName:deviceType+' task cycle',
          client:'UVEL',model:'',configVersion:'compute-demo-3',durationSec:60,startedAt:new Date(start).toISOString(),
          amount:Number(snapshot.amount),simulation:{executionMode:'SIMULATED',proofKind:'TASK_RECEIPT',
            modelExecuted:false,rewardAsset:'USDT',rewardAmount:snapshot.amount}},'RUNNING');
        return {...row,phoneValidUntil,simulationState:'RUNNING',currentTask};
      }
      const hasSample=device.id===currentSample?.deviceId;
      const sample=hasSample?running:null;
      const completed=settledTasks.filter(job=>job.deviceId===device.id&&state.slotReplacementTasks?.[job.taskNo]);
      const history=hasSample?(settlement.simulation?settledTasks:[...completed,settlement]):[];
      return {deviceId:device.id,instanceNo:device.instanceNo,deviceType:device.deviceType,lockUntil:null,
        currentTask:sample?task(sample,'RUNNING'):null,
        recentTasks:history.map(job=>task(job,'COMPLETED')),
        ...(v3&&{phoneValidUntil:null,simulationState:sample?'CLOSING':'WAITING_CONFIG'}),
        ...(v2&&{recoveryPending:false,recoveryReason:null})};
    };
    // The v1 history contract accepts completed tasks only.
    const assignments=v2||v3
      ?demoTaskAssignments(state,devices,assignment,saved=>task({...currentSample,...saved},'CANCELLED'))
      :devices.map(assignment);
    return {...proof,serverCanonical:true,serverNow:iso,devices:assignments,...(v3?{protocolVersion:3,pendingEarned:[]}:v2?{protocolVersion:2,pendingEarned:[{asset:'USDT',amount:'0.000000',taskCount:0},{asset:'NEX',amount:'0.000000',taskCount:0}]}:{})};
  }
  if(p==='/api/tasks/v2/settlements'||p.startsWith('/api/tasks/v2/settlements/')) {
    const tasks=demoSettledTasks(state,state.previewFactsAt??now).filter(task=>task.batchNo);
    const records=tasks.map(task=>({batchNo:task.batchNo,asset:'USDT',amount:task.amount.toFixed(6),taskCount:1,status:'POSTED',
      windowStart:task.completedAt-3600000,windowEnd:task.completedAt,postedAt:task.postedAt}));
    if(p==='/api/tasks/v2/settlements')return demoBatchPage(url.searchParams,records);
    const index=records.findIndex(batch=>p.endsWith('/'+batch.batchNo));
    if(index<0)throw Object.assign(new Error('COMPUTE_V2_SETTLEMENT_NOT_FOUND'),{status:404});
    const {taskNo,receiptNo,deviceId,taskClass:taskType,completedAt}=tasks[index];
    return {...proof,serverCanonical:true,...records[index],items:[{taskNo,receiptNo,deviceId,taskType,amount:records[index].amount,completedAt}]};
  }
  if(p==='/api/app/support/faqs'||p==='/api/app/support/faqs/page') {
    const surface=(url.searchParams.get('surface')??'Help Center').trim().toLowerCase();
    if(surface!=='help center') throw Object.assign(new Error('SUPPORT_FAQ_SURFACE_UNSUPPORTED'),{status:422});
    const questions=[
      ['account-details','account','如何查看账户信息？','Where can I view account details?','Xem thông tin tài khoản ở đâu?','在“我的”中打开账户资料；修改后可返回核对。','Open your profile from Me, then return to verify any changes.','Mở hồ sơ từ Tôi và kiểm tra lại sau thay đổi.'],
      ['earning-estimates','earnings','预估收益和已结算有什么区别？','How do estimates differ from settled earnings?','Ước tính khác thu nhập đã ghi nhận thế nào?','预估不是到账承诺。已结算金额以收益明细为准。','Estimates are not payment commitments. Settled amounts follow the earnings record.','Ước tính không phải cam kết trả tiền. Số đã quyết toán theo chi tiết thu nhập.'],
      ['device-jobs','hardware','在哪里查看设备作业？','Where can I view device jobs?','Xem tác vụ thiết bị ở đâu?','打开设备详情，查看当前作业和完成记录。','Open device details for current jobs and completed records.','Mở chi tiết thiết bị để xem tác vụ hiện tại và lịch sử.'],
      ['compute-points','general','算力点是美元吗？','Are compute points dollars?','Điểm tính toán có phải USD?','不是。平台算力点用于统计算力；价格和奖励使用各自货币单位。','No. Platform compute points count compute; prices and rewards use their stated currency.','Không. Điểm nền tảng đếm năng lực; giá và thưởng dùng đơn vị tiền tương ứng.'],
    ];
    const published=questions.flatMap(([key,category,zh,en,vi,zhAnswer,enAnswer,viAnswer],sortOrder)=>[
      ['zh-CN',zh,zhAnswer], ['en-US',en,enAnswer], ['vi-VN',vi,viAnswer],
    ].map(([language,question,answer])=>({id:`demo-faq-${key}-${language}`,category,surface:'Help Center',
      status:'PUBLISHED',language,question,answer,sortOrder,version:1,updatedAt:iso})));
    const category=url.searchParams.get('category')?.trim().toLowerCase();
    const requested=url.searchParams.get('language')?.trim().toLowerCase()??'';
    const baseLanguage=/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/.test(requested)?requested.split('-')[0]:'en';
    const extended=['id','ms','fil','ru','kk','uz'].includes(baseLanguage);
    const language=extended?baseLanguage:({zh:'zh-CN',vi:'vi-VN',en:'en-US'}[baseLanguage]??'en-US');
    const matching=empty?[]:published.filter(row=>row.surface.toLowerCase()===surface&&(!category||row.category===category));
    let rows=matching.filter(row=>row.language===language||(extended&&row.language==='en-US'));
    if(language==='vi-VN'&&!rows.length) rows=matching.filter(row=>row.language==='en-US');
    rows.sort((left,right)=>left.sortOrder-right.sortOrder||left.id.localeCompare(right.id));
    const paginated=p.endsWith('/page');
    const pageNum=paginated?Math.max(1,Number(url.searchParams.get('pageNum')||1)):1;
    const pageSize=paginated?Math.max(1,Math.min(50,Number(url.searchParams.get('pageSize')||20))):50;
    const offset=(pageNum-1)*pageSize;
    if(!Number.isSafeInteger(offset)||offset>2147483647||!Number.isInteger(pageSize)) {
      throw Object.assign(new Error('SUPPORT_FAQ_PAGE_INVALID'),{status:422});
    }
    if(!paginated&&rows.length>pageSize) throw Object.assign(new Error('SUPPORT_FAQ_PAGE_REQUIRED'),{status:409});
    const records=rows.slice(offset,offset+pageSize).map(({translations,...row})=>{
      const translated=extended&&row.language==='en-US'?translations?.[language]:null;
      return translated?{...row,...translated,language}:row;
    });
    return paginated?{records,total:rows.length,pageNum,pageSize}:records;
  }
  if(p==='/api/app/network/regions') {
    const regions=empty?[]:[['sg','Singapore',1.35,103.82,40,12],['jp','Tokyo',35.68,139.69,20,6],['vn','Ho Chi Minh City',10.82,106.63,10,3]].map(([id,name,latitude,longitude,activeNodes,activeJobs],i)=>({id,displayName:name,location:name,latitude,longitude,activeNodes,activeJobs,jobsPerHour:activeJobs*5,isUserRegion:i===0}));
    return {source:'server',generatedAt:iso,countryCount:regions.length,activeNodes:regions.reduce((n,r)=>n+r.activeNodes,0),activeJobs:regions.reduce((n,r)=>n+r.activeJobs,0),regions};
  }
  // Exchange guide = backend default publication text (APP-COPY-AUDIT 2026-10-29).
  if(p==='/api/content/how-it-works/wallet-exchange-how')return {...proof,contentKey:'wallet-exchange-how',version:'default-2026.10.29',versionSource:'ENTRY',locale:lang,status:'PUBLISHED',blocks:[
    {id:'intro',kind:'text',title:text('UVT 与 USDT 兑换','UVT and USDT exchange','Quy đổi UVT và USDT'),body:text('在钱包里把 UVT 兑换成 USDT，或把 USDT 兑换成 UVT，按确认时的报价完成。','Exchange UVT for USDT, or USDT for UVT, right in your wallet at the quote shown when you confirm.','Quy đổi UVT sang USDT, hoặc USDT sang UVT, ngay trong ví theo báo giá tại thời điểm bạn xác nhận.')},
    {id:'steps',kind:'list',title:text('怎么兑换','How to exchange','Cách quy đổi'),body:text('三步完成兑换：','Three steps to exchange:','Ba bước để quy đổi:'),items:[text('选择方向，输入金额。','Choose a direction and enter an amount.','Chọn chiều quy đổi và nhập số tiền.'),text('确认到账金额和费用。','Check the amount you\u2019ll receive and any fees.','Kiểm tra số tiền nhận được và phí.'),text('提交后在「最近兑换」查看结果。','After submitting, see the result under Recent exchanges.','Sau khi gửi, xem kết quả trong mục Quy đổi gần đây.')]},
    {id:'daily-limit',kind:'text',title:text('每日额度','Daily limit','Hạn mức mỗi ngày'),body:text('每天的兑换额度有限。额度用完时，可选择排到次日处理，处理前可以取消。','Daily exchange limits apply. When the limit is reached, you may be able to queue the exchange for the next day and cancel it before it\u2019s processed.','Hạn mức quy đổi mỗi ngày có giới hạn. Khi đã hết hạn mức, bạn có thể chọn xếp hàng sang ngày hôm sau và hủy trước khi giao dịch được xử lý.')},
    {id:'note',kind:'callout',title:text('需要了解','Good to know','Lưu ý'),body:text('报价随市场变化，以确认时为准。UVT 价格可能波动，平台不承诺价格。','Quotes change with the market; the quote at confirmation applies. The UVT price can go up or down, and we don\u2019t promise a price.','Báo giá thay đổi theo thị trường; áp dụng báo giá tại thời điểm xác nhận. Giá UVT có thể biến động và nền tảng không cam kết về giá.')},
  ]};
  // Mirrors the backend's shipped default publication (published-defaults/how-it-works.json).
  if(p==='/api/content/how-it-works/wallet-repurchase-how') {
    return {...proof,contentKey:'wallet-repurchase-how',version:'default-2026.10.29',versionSource:'ENTRY',locale:lang,status:'PUBLISHED',blocks:[
      {id:"intro",kind:"text",title:text("锁定计划","Lock Plan","Gói khóa USDT"),body:text("把 USDT 锁定一段时间，到期领回锁定金额和锁定奖励；参与时还可获得额外权益。","Lock USDT for a set period and get back your locked amount plus a lock reward at maturity. Joining also gives you extra benefits.","Khóa USDT trong một khoảng thời gian, khi đáo hạn bạn nhận lại số tiền khóa cùng thưởng khóa. Khi tham gia, bạn còn nhận thêm các quyền lợi bổ sung.")},
      {id:"steps",kind:"list",title:text("怎么参与","How it works","Cách tham gia"),body:text("三步完成：","Three steps:","Ba bước:"),items:[text("选择锁定金额。","Choose how much to lock.","Chọn số tiền muốn khóa."),text("确认锁定期限、预计奖励和提前解锁的扣费。","Check the lock period, estimated reward and the early-unlock charge.","Kiểm tra thời hạn khóa, phần thưởng dự kiến và khoản khấu trừ khi mở khóa sớm."),text("到期后领取。","Claim at maturity.","Nhận khi đáo hạn.")]},
      {id:"early-unlock",kind:"text",title:text("提前解锁","Unlocking early","Mở khóa sớm"),body:text("可以提前解锁，但会按确认页显示的比例从锁定金额中扣费，并放弃锁定奖励和本单的额外权益。","You can unlock early, but the charge shown on the confirmation page is deducted from your locked amount, and you give up the lock reward and this order’s extra benefits.","Bạn có thể mở khóa trước hạn, nhưng sẽ bị khấu trừ trên số tiền khóa theo tỷ lệ ở trang xác nhận và mất thưởng khóa cùng các quyền lợi bổ sung của gói này.")},
      {id:"note",kind:"callout",title:text("需要了解","Good to know","Lưu ý"),body:text("预计奖励按当前参考奖励率计算，以实际到账为准。规则如有调整，以平台最新公布为准。","Estimated rewards use the current reference rate; actual payouts may differ. If the rules change, the latest published rules apply.","Phần thưởng dự kiến tính theo tỷ lệ tham khảo hiện tại; số thực nhận có thể khác. Nếu quy tắc thay đổi, quy tắc mới nhất do nền tảng công bố sẽ được áp dụng.")},
    ]};
  }
  // Mirrors the backend's shipped default publication (published-defaults/how-it-works.json).
  if(p==='/api/content/how-it-works/genesis-how')return {...proof,contentKey:'genesis-how',version:'default-2026.11.04',versionSource:'ENTRY',locale:lang,status:'PUBLISHED',blocks:[
    {id:"intro",kind:"text",title:text("创世席位","Genesis seats","Suất Genesis"),body:text("创世席位是限量发行的平台权益，持有人可按平台公布的安排获得 UVT 预留额度和专属权益。","Genesis seats are a limited-edition platform benefit. Holders receive a UVT allocation and exclusive benefits under the published rules.","Suất Genesis là quyền lợi của nền tảng, phát hành với số lượng giới hạn. Người nắm giữ nhận hạn mức UVT và các quyền lợi riêng theo quy tắc nền tảng công bố.")},
    {id:"benefits",kind:"list",title:text("持有权益","Holder benefits","Quyền lợi người nắm giữ"),body:text("持有创世席位可获得：","Holding a Genesis seat gives you:","Khi nắm giữ suất Genesis, bạn nhận được:"),items:[text("UVT 预留额度，上线交易后按平台公布的安排释放。","A UVT allocation, released after listing under the published schedule.","Hạn mức UVT, phát hành sau khi niêm yết theo lịch nền tảng công bố."),text("创始成员身份标识。","A founding member badge.","Huy hiệu thành viên sáng lập."),text("可在转让市场转让给其他用户。","The option to transfer it to other users on the resale market.","Có thể chuyển nhượng cho người dùng khác trên chợ chuyển nhượng.")]},
    {id:"how-to-get",kind:"text",title:text("怎么获得","How to get one","Cách sở hữu"),body:text("开放认购时可直接认购，价格分档，以认购页为准；认购结束后，可在转让市场向其他持有人购买。","Subscribe directly while subscriptions are open; prices are tiered as shown on the subscription page. After that, you can buy from other holders on the resale market.","Bạn có thể đăng ký mua trực tiếp khi mở bán; giá theo từng mức hiển thị trên trang đăng ký. Sau đó, bạn có thể mua lại từ người nắm giữ khác trên chợ chuyển nhượng.")},
    {id:"note",kind:"callout",title:text("需要了解","Good to know","Lưu ý"),body:text("UVT 释放数量和时间以平台公布的规则为准。UVT 价格可能波动，席位转让价由买卖双方决定，平台不承诺收益或价格。","UVT release amounts and timing follow the published rules. The UVT price can go up or down, resale prices are set by buyers and sellers, and we don’t promise earnings or prices.","Số lượng và thời điểm phát hành UVT theo quy tắc nền tảng công bố. Giá UVT có thể biến động, giá chuyển nhượng do người mua và người bán quyết định, nền tảng không cam kết thu nhập hay giá.")},
  ]};
  if(/^\/api\/public\/referrals\/[^/]+\/preview$/.test(p))return {code:decodeURIComponent(p.split('/')[4]),sourceEnvironment:'PRODUCTION',sponsor:{displayName:'A•••',vRank:'V3'},gift:{status:'DISABLED',usdtAmount:0,nexAmount:0}};
  // Mirrors the backend's shipped default (published-defaults/developer-docs.json).
  if(p==='/api/developer/docs'){const d={"zh": {"example": {"request": "curl \"$UVEL_API_BASE/openapi/v1/developer/home-overview\" \\\n  -H \"Authorization: Bearer sk_live_••••\"", "response": "{\n  \"code\": 0,\n  \"message\": \"success\",\n  \"data\": {\n    \"today\": {\n      \"earningsUsdt\": \"16.24\",\n      \"settledJobs\": 10\n    },\n    \"todayVsYesterdayPct\": \"0.0\",\n    \"week\": {\n      \"earningsUsdt\": \"98.40\"\n    },\n    \"month\": {\n      \"earningsUsdt\": \"412.75\"\n    },\n    \"all\": {\n      \"earningsUsdt\": \"1288.10\"\n    },\n    \"earnings\": {\n      \"currency\": \"USDT\"\n    },\n    \"marketBoard\": [\n      {\n        \"code\": \"IG\",\n        \"priceUsdt\": \"0.003\",\n        \"deltaPct\": \"4.2\"\n      }\n    ],\n    \"generatedAt\": \"2026-10-29T06:00:00Z\"\n  }\n}"}, "endpoints": [{"method": "GET", "path": "/openapi/v1/developer/home-overview", "description": "今日收益、在线设备与已完成作业概览"}, {"method": "GET", "path": "/openapi/v1/devices", "description": "设备列表与运行状态"}, {"method": "GET", "path": "/openapi/v1/devices/{deviceId}/metrics", "description": "设备实时指标：GPU 使用率、温度、功耗"}, {"method": "GET", "path": "/openapi/v1/earnings", "description": "收益明细，支持按日期筛选"}, {"method": "GET", "path": "/openapi/v1/market/workloads", "description": "作业类型价格与 24 小时变化"}, {"method": "POST", "path": "/openapi/v1/webhooks/{webhookId}/test", "description": "发送一条测试事件"}], "events": ["order.updated", "order.completed", "compute.job.completed", "compute.job.failed", "earnings.updated", "market.updated"]}, "en": {"example": {"request": "curl \"$UVEL_API_BASE/openapi/v1/developer/home-overview\" \\\n  -H \"Authorization: Bearer sk_live_••••\"", "response": "{\n  \"code\": 0,\n  \"message\": \"success\",\n  \"data\": {\n    \"today\": {\n      \"earningsUsdt\": \"16.24\",\n      \"settledJobs\": 10\n    },\n    \"todayVsYesterdayPct\": \"0.0\",\n    \"week\": {\n      \"earningsUsdt\": \"98.40\"\n    },\n    \"month\": {\n      \"earningsUsdt\": \"412.75\"\n    },\n    \"all\": {\n      \"earningsUsdt\": \"1288.10\"\n    },\n    \"earnings\": {\n      \"currency\": \"USDT\"\n    },\n    \"marketBoard\": [\n      {\n        \"code\": \"IG\",\n        \"priceUsdt\": \"0.003\",\n        \"deltaPct\": \"4.2\"\n      }\n    ],\n    \"generatedAt\": \"2026-10-29T06:00:00Z\"\n  }\n}"}, "endpoints": [{"method": "GET", "path": "/openapi/v1/developer/home-overview", "description": "Today's earnings, online devices and completed jobs"}, {"method": "GET", "path": "/openapi/v1/devices", "description": "Devices and their status"}, {"method": "GET", "path": "/openapi/v1/devices/{deviceId}/metrics", "description": "Live device metrics: GPU usage, temperature, power"}, {"method": "GET", "path": "/openapi/v1/earnings", "description": "Earnings history, filterable by date"}, {"method": "GET", "path": "/openapi/v1/market/workloads", "description": "Job-type prices and 24h change"}, {"method": "POST", "path": "/openapi/v1/webhooks/{webhookId}/test", "description": "Send a test event"}], "events": ["order.updated", "order.completed", "compute.job.completed", "compute.job.failed", "earnings.updated", "market.updated"]}, "vi": {"example": {"request": "curl \"$UVEL_API_BASE/openapi/v1/developer/home-overview\" \\\n  -H \"Authorization: Bearer sk_live_••••\"", "response": "{\n  \"code\": 0,\n  \"message\": \"success\",\n  \"data\": {\n    \"today\": {\n      \"earningsUsdt\": \"16.24\",\n      \"settledJobs\": 10\n    },\n    \"todayVsYesterdayPct\": \"0.0\",\n    \"week\": {\n      \"earningsUsdt\": \"98.40\"\n    },\n    \"month\": {\n      \"earningsUsdt\": \"412.75\"\n    },\n    \"all\": {\n      \"earningsUsdt\": \"1288.10\"\n    },\n    \"earnings\": {\n      \"currency\": \"USDT\"\n    },\n    \"marketBoard\": [\n      {\n        \"code\": \"IG\",\n        \"priceUsdt\": \"0.003\",\n        \"deltaPct\": \"4.2\"\n      }\n    ],\n    \"generatedAt\": \"2026-10-29T06:00:00Z\"\n  }\n}"}, "endpoints": [{"method": "GET", "path": "/openapi/v1/developer/home-overview", "description": "Thu nhập hôm nay, thiết bị trực tuyến và tác vụ đã hoàn thành"}, {"method": "GET", "path": "/openapi/v1/devices", "description": "Danh sách thiết bị và trạng thái"}, {"method": "GET", "path": "/openapi/v1/devices/{deviceId}/metrics", "description": "Chỉ số thiết bị: mức dùng GPU, nhiệt độ, công suất"}, {"method": "GET", "path": "/openapi/v1/earnings", "description": "Lịch sử thu nhập, lọc theo ngày"}, {"method": "GET", "path": "/openapi/v1/market/workloads", "description": "Giá theo loại tác vụ và biến động 24 giờ"}, {"method": "POST", "path": "/openapi/v1/webhooks/{webhookId}/test", "description": "Gửi một sự kiện thử"}], "events": ["order.updated", "order.completed", "compute.job.completed", "compute.job.failed", "earnings.updated", "market.updated"]}}[lang==='zh'||lang==='vi'?lang:'en'];return {...proof,status:'PUBLISHED',version:"default-2026.10.29",locale:lang,...d};}
  if(p==='/api/app/developer/access-requests/latest')return empty?null:{...proof,requestNo:'DEMO-ACCESS-1',idempotencyKey:'demo-access-1',status:'APPROVED',submittedAt:iso};
  if(p==='/api/app/developer/api-keys')return empty?[]:[{...proof,id:1,keyId:'DEMO-KEY-1',name:text('演示应用','Demo app','Ứng dụng mẫu'),prefix:'demo_',last4:'0000',status:'ACTIVE',createdAt:iso}];
  if(p==='/api/app/developer/webhooks')return empty?[]:[{...proof,id:1,name:text('演示通知','Demo notification','Thông báo mẫu'),url:'https://example.invalid/demo-webhook',events:['compute.job.completed'],status:'DISABLED',deliveryStatus:'NOT_DELIVERED',deliveryEnabled:false,createdAt:iso}];
  if(/^\/api\/app\/developer\/webhooks\/\d+\/deliveries$/.test(p))return {items:[],hasMore:false,nextCursor:null};
  const ambassador='/api/app/team/ambassador-applications';
  if(p===ambassador+'/policy')return {...proof,policyVersion:'prototype-v1',revision:1,defaultBudgetUsdt:1000,buckets:['venue','kol','print','dev'].map((id,i)=>({id,title:[text('活动场地','Event venue','Địa điểm'),text('社区推广','Community outreach','Cộng đồng'),text('宣传物料','Printed materials','Tài liệu in'),text('开发支持','Developer support','Hỗ trợ phát triển')][i],range:'100–10,000 USDT',rule:sample,minBudgetUsdt:100,maxBudgetUsdt:10000}))};
  if(p===ambassador+'/latest')return {...proof,applicationId:null,status:'NONE'};
  if(p===ambassador)return {...proof,rows:[],pageNum:Number(url.searchParams.get('pageNum')||1),pageSize:Number(url.searchParams.get('pageSize')||50),total:0,hasMore:false};
  if(p==='/api/legal/terms/current')return {...proof,requestedLocale:url.searchParams.get('locale')||lang,resolvedLocale:lang,requestedJurisdiction:url.searchParams.get('jurisdiction')||'GLOBAL',resolvedJurisdiction:'GLOBAL',provenance:'prototype-sample',version:'v1',effectiveAt:iso,title:text('服务条款','Terms of Service','Điều khoản dịch vụ'),summary:text('本条款适用于 UVEL AI LTD 运营的 UVEL 服务。注册或使用即表示你同意以下内容。','These terms apply to the UVEL service operated by UVEL AI LTD. By signing up or using UVEL, you agree to them.','Điều khoản này áp dụng cho dịch vụ UVEL do UVEL AI LTD vận hành. Khi đăng ký hoặc sử dụng UVEL, bạn đồng ý với các nội dung dưới đây.'),sections:[{key:'account',title:text('账户与安全','Account & security','Tài khoản và bảo mật'),body:text('你须年满 18 周岁并提供真实信息。请妥善保管登录密码、验证码和支付密码，账户内的操作由你负责；发现异常请立即联系客服。','You must be at least 18 and provide accurate information. Keep your password, verification codes and payment PIN safe. You are responsible for activity on your account; contact support right away if you notice anything unusual.','Bạn phải đủ 18 tuổi và cung cấp thông tin chính xác. Hãy bảo mật mật khẩu, mã xác minh và mã PIN thanh toán. Bạn chịu trách nhiệm về mọi thao tác trên tài khoản của mình; nếu phát hiện bất thường, hãy liên hệ bộ phận hỗ trợ ngay.'),sortOrder:10},{key:'service',title:text('服务内容','Our service','Dịch vụ'),body:text('UVEL 提供设备购买、算力任务、钱包及相关功能。功能、价格和规则以 App 内当前显示为准，可能因地区和时间调整。','UVEL offers device purchases, compute tasks, a wallet and related features. Features, prices and rules are as currently shown in the app and may vary by region and over time.','UVEL cung cấp tính năng mua thiết bị, tác vụ điện toán, ví và các tính năng liên quan. Tính năng, giá và quy định được áp dụng theo nội dung đang hiển thị trong ứng dụng và có thể thay đổi theo khu vực và thời gian.'),sortOrder:20},{key:'purchase',title:text('购买与售后','Purchases & after-sales','Mua hàng và hậu mãi'),body:text('下单前请确认商品、价格和费用。退款与售后以结算页「售后说明」为准。','Check the product, price and fees before you order. Refunds and after-sales service follow the After-sales information at checkout.','Hãy kiểm tra sản phẩm, giá và phí trước khi đặt hàng. Việc hoàn tiền và hậu mãi được áp dụng theo mục Hậu mãi tại trang thanh toán.'),sortOrder:30},{key:'earnings',title:text('收益与奖励','Earnings & rewards','Thu nhập và phần thưởng'),body:text('App 内显示的收益为预估，以实际到账为准，平台不承诺收益。奖励在满足当时公布的条件后发放。','Earnings shown in the app are estimates; the amount actually credited applies. UVEL does not promise any earnings. Rewards are issued once the conditions published at the time are met.','Thu nhập hiển thị trong ứng dụng là số ước tính, số tiền thực nhận là căn cứ cuối cùng. UVEL không cam kết bất kỳ khoản thu nhập nào. Phần thưởng được trao khi bạn đáp ứng điều kiện được công bố tại thời điểm đó.'),sortOrder:40},{key:'wallet',title:text('钱包与提现','Wallet & withdrawals','Ví và rút tiền'),body:text('提现前请核对收款信息、金额和手续费，链上转账确认后无法撤回。为保障账户安全，部分交易可能需要额外确认或延后处理。','Check the recipient details, amount and fees before you withdraw. On-chain transfers cannot be reversed once confirmed. To protect your account, some transactions may need extra confirmation or take longer.','Hãy kiểm tra thông tin người nhận, số tiền và phí trước khi rút. Giao dịch on-chain không thể hoàn tác sau khi đã được xác nhận. Để bảo vệ tài khoản, một số giao dịch có thể cần xác nhận thêm hoặc mất nhiều thời gian hơn.'),sortOrder:50},{key:'conduct',title:text('禁止行为','Prohibited conduct','Hành vi bị cấm'),body:text('禁止欺诈、多账户刷取奖励、攻击或干扰平台等行为。违规可能导致功能受限、奖励取消或账户停用。','Fraud, using multiple accounts to claim rewards, and attacking or disrupting the platform are prohibited. Violations may lead to restricted features, cancelled rewards or account suspension.','Nghiêm cấm gian lận, dùng nhiều tài khoản để nhận thưởng, tấn công hoặc gây gián đoạn nền tảng. Vi phạm có thể dẫn đến việc hạn chế tính năng, hủy phần thưởng hoặc tạm khóa tài khoản.'),sortOrder:60},{key:'updates',title:text('条款更新与联系','Updates & contact','Cập nhật và liên hệ'),body:text('条款如有重大变更，我们会在 App 内通知。如有疑问，请联系 App 内客服或 service@uvel.ai。','We will notify you in the app of any material change to these terms. For questions, contact in-app support or service@uvel.ai.','Chúng tôi sẽ thông báo trong ứng dụng khi điều khoản có thay đổi quan trọng. Nếu có thắc mắc, hãy liên hệ bộ phận hỗ trợ trong ứng dụng hoặc service@uvel.ai.'),sortOrder:70}],acknowledged:true,acknowledgedAt:iso};
  if(p==='/api/legal/risk-disclosure/current'||p==='/api/legal/risk-disclosure/public/current') {
    const publicRead=p.includes('/public/');
    const account=state.authUser??(state.promotionBuyer==='sponsored-new'?demoReferralBuyer.user:demoExistingUser);
    const country=disclosureCountry(publicRead?url.searchParams.get('country'):account.countryCode);
    // Only the authenticated read falls back to SBV.
    if(publicRead&&!country)throw Object.assign(new Error('RISK_DISCLOSURE_COUNTRY_REQUIRED'),{status:422});
    const disclosure=disclosureByCountry[country]??(publicRead?null:disclosureByCountry.VN);
    if(!disclosure)throw Object.assign(new Error('RISK_DISCLOSURE_JURISDICTION_NOT_CONFIGURED'),{status:404});
    const chapters=[['收益为预估，不构成承诺','Earnings are estimates, not promises','Thu nhập là ước tính, không phải cam kết','App 内显示的日收益、月收益均为预估，依据当前任务需求、价格和设备状态计算。实际收益以到账记录为准，可能低于预估，某些时段也可能没有收益。过往收益不代表未来结果。','Daily and monthly earnings shown in the app are estimates based on current task demand, prices and device status. Actual earnings follow your credited records, may be lower than estimated, and there may be periods with no earnings. Past earnings do not indicate future results.','Thu nhập ngày và tháng hiển thị trong ứng dụng là số ước tính, dựa trên nhu cầu tác vụ, giá và trạng thái thiết bị hiện tại. Thu nhập thực tế căn cứ theo lịch sử ghi nhận, có thể thấp hơn ước tính và có thể có giai đoạn không phát sinh thu nhập. Thu nhập trong quá khứ không phản ánh kết quả trong tương lai.'],['设备产出会变化','Device output varies','Sản lượng thiết bị có thể thay đổi','任务供给随市场需求变化，设备在线时长、网络、电力和维护都会影响产出。设备产能按平台规则随使用时长逐步下降，收益可能随之减少。手机参与算力时，产出受机型、电量和系统限制。','Task supply changes with market demand, and online time, network, power and maintenance all affect output. Device capacity declines gradually with use under platform rules, and earnings may decline with it. When a phone contributes compute, its output is limited by the phone model, battery and operating system.','Nguồn tác vụ thay đổi theo nhu cầu thị trường; thời gian trực tuyến, mạng, nguồn điện và bảo trì đều ảnh hưởng đến sản lượng. Công suất thiết bị giảm dần theo thời gian sử dụng theo quy định của nền tảng, thu nhập có thể giảm theo. Khi điện thoại tham gia điện toán, sản lượng bị giới hạn bởi dòng máy, pin và hệ điều hành.'],['UVT 价格波动','UVT price volatility','Biến động giá UVT','UVT 是平台奖励代币，价格和流动性可能大幅波动，也可能暂时无法交易。UVT 的获取、释放和使用以平台公布的规则为准。','UVT is the platform\'s reward token. Its price and liquidity can change sharply, and at times it may not be tradable. How UVT is earned, released and used follows the rules published by the platform.','UVT là token thưởng của nền tảng. Giá và thanh khoản của UVT có thể biến động mạnh, và có lúc có thể không giao dịch được. Việc nhận, mở khóa và sử dụng UVT tuân theo quy định do nền tảng công bố.'],['购买、退款与活动','Purchases, refunds and promotions','Mua hàng, hoàn tiền và khuyến mãi','设备购买后一般不支持退款，可按升级页规则置换。活动奖励、试用抵扣等以对应活动规则为准；发生退款时，相关奖励可能被收回。下单前请确认价格、费用和售后说明。','Devices are generally non-refundable after purchase and can be traded in under the rules on the upgrade page. Promotion rewards and trial credits follow the rules of each promotion; if a refund is made, related rewards may be reclaimed. Check the price, fees and after-sales information before ordering.','Thiết bị thường không được hoàn tiền sau khi mua và có thể được đổi lên đời theo quy định tại trang nâng cấp. Phần thưởng khuyến mãi và khoản khấu trừ dùng thử tuân theo quy định của từng chương trình; khi hoàn tiền, phần thưởng liên quan có thể bị thu hồi. Hãy kiểm tra giá, phí và thông tin hậu mãi trước khi đặt hàng.'],['充值与提现','Deposits and withdrawals','Nạp và rút tiền','充值和提现前请核对网络和地址，转错网络或地址的资产可能无法找回。链上转账确认后无法撤回，网络手续费和到账时间受网络状况影响，以页面显示为准。提现可能需要安全确认，处理时间以订单状态为准。','Check the network and address before depositing or withdrawing; assets sent to the wrong network or address may not be recoverable. On-chain transfers cannot be reversed once confirmed. Network fees and arrival times depend on network conditions and are shown on the page. Withdrawals may need a security check, and processing time follows the order status.','Hãy kiểm tra mạng lưới và địa chỉ trước khi nạp hoặc rút; tài sản gửi sai mạng hoặc sai địa chỉ có thể không lấy lại được. Giao dịch on-chain không thể hoàn tác sau khi đã xác nhận. Phí mạng và thời gian nhận tiền phụ thuộc vào tình trạng mạng và được hiển thị trên trang. Yêu cầu rút tiền có thể cần xác minh bảo mật, thời gian xử lý căn cứ theo trạng thái đơn.'],['推荐与团队奖励','Referral and team rewards','Phần thưởng giới thiệu và đội nhóm','推荐和团队奖励取决于被邀请用户的有效行为及当期规则，规则可能调整，不保证持续获得。通过虚假账户、批量注册或垃圾推广获得的奖励将作废，并可能导致账户停用。','Referral and team rewards depend on valid activity by invited users and the rules in effect at the time. Rules may change, and rewards are not guaranteed to continue. Rewards obtained through fake accounts, bulk sign-ups or spam are void and may lead to account suspension.','Phần thưởng giới thiệu và đội nhóm phụ thuộc vào hoạt động hợp lệ của người được mời và quy định đang áp dụng. Quy định có thể thay đổi và phần thưởng không được bảo đảm duy trì. Phần thưởng có được từ tài khoản giả, đăng ký hàng loạt hoặc quảng bá rác sẽ bị hủy và có thể dẫn đến việc tạm khóa tài khoản.'],['账户安全与服务变更','Account security and service changes','Bảo mật tài khoản và thay đổi dịch vụ','请妥善保管登录密码、验证码和支付密码，平台工作人员不会向你索要。为保障账户和资金安全或遵守适用法律，平台可能暂停部分功能或交易。服务可能因维护、网络或不可抗力中断，功能和规则调整会在 App 内通知。','Keep your password, verification codes and payment PIN safe; platform staff will never ask for them. To protect accounts and funds, or to comply with applicable law, the platform may pause some features or transactions. The service may be interrupted by maintenance, network problems or force majeure, and changes to features and rules are announced in the app.','Hãy bảo mật mật khẩu, mã xác minh và mã PIN thanh toán; nhân viên nền tảng sẽ không bao giờ yêu cầu bạn cung cấp. Để bảo vệ tài khoản, tài sản hoặc tuân thủ pháp luật hiện hành, nền tảng có thể tạm dừng một số tính năng hoặc giao dịch. Dịch vụ có thể bị gián đoạn do bảo trì, sự cố mạng hoặc bất khả kháng; thay đổi về tính năng và quy định sẽ được thông báo trong ứng dụng.']];
    return {source:'server',sourceEnvironment:'PRODUCTION',...disclosure,version:'v2',languageScope:'zh+vi+en',effectiveDate:iso.slice(0,10),acknowledged:!publicRead,acknowledgedAt:publicRead?null:iso,acknowledgmentToken:null,acknowledgmentTokenExpiresAt:null,minimumReadingSeconds:30,chapters:chapters.map(([zh,en,vi,zhBody,enBody,viBody],i)=>({no:String(i+1).padStart(2,'0'),zh,en,vi,zhBody,enBody,viBody}))};
  }
  // Mirrors the backend's shipped default (published-defaults/privacy-policy.json).
  if(p==='/api/legal/privacy-policy/current'){const d={"zh": {"hero": "UVEL AI LTD 尊重您的隐私。本政策说明 UVEL 面向越南及东南亚用户提供服务时如何处理个人信息，以及您如何联系我们行使相关权利。更新日期：2026年10月27日。隐私联系邮箱：service@uvel.ai。", "sections": [{"id": "controller", "title": "1. 责任主体与适用范围", "order": 1, "body": "UVEL AI LTD 是 UVEL 服务的运营主体，负责本政策所述的个人信息处理。您可以通过 service@uvel.ai 或 App 内的帮助与客服联系我们。本政策适用于 UVEL 账户、设备与任务、商品与订单、资产记录、团队与活动、学习及客服服务。独立第三方自行提供的服务还适用其各自的隐私说明。"}, {"id": "information", "title": "2. 我们处理的信息及用途", "order": 2, "body": "账户与安全：国家或地区代码、手机号、验证码与密码验证信息、账户标识、登录会话、访问时间、IP 地址及安全记录，用于注册登录、身份验证、账户保护和异常排查。您主动填写的显示名、邮箱、头像、简介、语言、地区和时区，用于资料展示、联系及本地化服务。\n\n设备与任务：使用设备绑定、能力校准、激活或任务功能时，我们处理安装标识、设备型号与品牌、系统或平台信息、处理器与图形能力、内存、核心数、屏幕特征，以及网络、电量、充电和任务状态，用于识别设备、评估能力、匹配服务、核实任务情况与维护运行安全。具体信息以设备可提供的内容和您使用的功能为限。\n\n订单与资产：使用购买、充值、提现、兑换或相关资产功能时，我们处理订单内容、金额、状态、必要的收付款资料、钱包地址、交易引用、交易哈希、余额及账本记录，用于执行请求、履约、对账、风险控制和处理争议。区块链交易信息可能公开可查，通常不能由平台单方面删除。\n\n团队、活动与学习：推荐关系、团队等级、奖励与活动参与记录，以及课程进度、答题和奖励状态，用于提供相应功能、核实参与条件及避免重复发放。"}, {"id": "support-analytics", "title": "3. 客服与使用记录", "order": 3, "body": "我们处理您主动提交的客服消息、问题描述、图片或附件及处理记录。请勿在消息或附件中提交密码、验证码、私钥或与请求无关的他人信息。\n\n我们处理页面访问、点击、停留时长、相对点击位置、会话标识、设备类型、语言及必要的错误和性能记录，用于分析功能使用情况、改善体验、排查故障及维护服务安全。"}, {"id": "basis-choices", "title": "4. 处理依据与您的选择", "order": 4, "body": "依法需要单独同意的个人信息处理，须在取得相应同意后开展。履行您的服务请求、法定义务或其他依法允许的处理，须满足相应法律条件。阅读本政策本身不替代依法需要的单独告知或同意。\n\n您可以选择不提供可选资料、管理设备权限，或联系 service@uvel.ai 撤回同意、反对或限制相关处理。拒绝提供某项功能必需的信息可能使该功能无法使用；撤回同意不影响撤回前依法进行的处理。"}, {"id": "permissions", "title": "5. 设备权限与本地存储", "order": 5, "body": "相关功能可能使用设备权限；具体权限及用途以实际功能提示和系统授权界面为准。您可以在系统设置中管理权限，关闭后可能影响依赖该权限的功能。\n\nUVEL 使用本地存储保存登录状态、语言、偏好及必要的临时数据。清除本地数据可能使您退出登录；清除本地数据或卸载应用不会自动注销账户，也不会自动删除服务端记录。"}, {"id": "sharing", "title": "6. 服务提供者与信息共享", "order": 6, "body": "为提供您选择的功能，我们按相应目的向必要的云基础设施、短信、支付与数字资产、身份登录或客服服务提供者传输相关信息。使用范围取决于实际启用的功能：短信服务处理手机号和验证码消息；支付或数字资产服务处理必要的订单、金额、收付款信息和交易引用；第三方登录处理授权结果和账户关联信息。相关集成包括 ITNIO、HDPay、Cregis 及您主动选择的登录服务，只有相应功能启用且需要处理时才适用。\n\n依法需要单独同意的信息共享，须在取得相应同意后开展；收到具有合法依据的监管或司法要求时，可能按适用法律提供必要信息。您可通过 service@uvel.ai 咨询所用功能的接收方及处理范围。"}, {"id": "storage", "title": "7. 处理地点、保存与安全", "order": 7, "body": "UVEL 使用云基础设施处理服务数据。根据您访问的服务及所选功能，信息可能在新加坡及其他服务运行地点处理，包括您居住国家或地区以外的地点。涉及跨境提供个人信息时，我们按照适用法律履行告知、授权及其他必要要求。您可联系 service@uvel.ai 查询具体功能的处理地点和接收方。\n\n信息保存期限根据处理目的、账户状态、交易与争议处理需要及适用义务确定。停止使用某项功能不意味着相关交易、安全记录或备份立即消失；不再需要且没有继续保存依据的信息，按适用规则进行删除或匿名化，备份的处理与在线数据可能存在时间差。\n\n我们使用身份验证、访问控制、传输保护和操作审计等措施保护信息。任何系统均无法保证绝对安全；发现账户异常时，请及时使用安全设置并联系我们。"}, {"id": "rights-deletion", "title": "8. 您的权利与账户注销", "order": 8, "body": "您可以通过个人资料与安全设置管理相关信息，并通过 service@uvel.ai 或 App 内的帮助与客服提出知情、访问、获取副本、更正、删除、撤回同意、限制或反对处理等适用的个人信息请求。我们会进行与请求风险相称的身份核验，并按适用法律规定的期限处理；存在合法限制时说明原因。您也可依法向有管辖权的主管机关投诉。\n\n您可以在 App 安全设置中发起账户注销、查看状态，或在完成前按页面提示取消。存在未结资金、订单或其他待处理事项时，需要先处理相关事项。完成注销后账户停用、登录会话撤销，相关个人资料按注销处理流程清除或匿名化。依法或为处理未结争议仍需保留的交易、必要证据及其他记录，不因账户停用自动删除；如需进一步删除相关信息，请提出具体请求，我们会说明处理范围及依法保留的依据。"}, {"id": "minors-updates", "title": "9. 未成年人信息与政策更新", "order": 9, "body": "涉及未成年人的服务使用及个人信息处理，应符合适用法律、监护要求和相应功能的资格条件。监护人认为相关信息处理不适当时，可通过 service@uvel.ai 联系我们。\n\n政策更新时，我们公布版本及更新日期。涉及处理目的、信息类别、共享范围或用户权利的重大变化时，通过适当方式告知；依法需要另行取得同意的处理，不以政策更新替代该同意。隐私联系邮箱：service@uvel.ai。"}]}, "en": {"hero": "UVEL AI LTD respects your privacy. This policy explains how UVEL handles personal information when serving users in Vietnam and Southeast Asia and how you can exercise your rights. Updated: 27 October 2026. Privacy contact: service@uvel.ai.", "sections": [{"id": "controller", "title": "1. Who is responsible and what this policy covers", "order": 1, "body": "UVEL AI LTD operates UVEL and is responsible for the processing described in this policy. Contact us at service@uvel.ai or through Help and Support in the App. This policy covers accounts, devices and tasks, products and orders, asset records, teams and activities, learning and support. Services independently provided by third parties are also subject to their own privacy notices."}, {"id": "information", "title": "2. Information we handle and its purposes", "order": 2, "body": "Accounts and security: country or region codes, phone numbers, verification and password authentication information, account identifiers, sessions, access times, IP addresses and security records support registration, sign-in, verification, account protection and troubleshooting. Optional profile details, such as display name, email, avatar, biography, language, region and time zone, support profiles, contact and localization.\n\nDevices and tasks: binding, calibration, activation and task features may process installation identifiers, device model and brand, system or platform information, processor and graphics capabilities, memory, core count, screen characteristics, and network, battery, charging and task status. These support device identification, capability assessment, service matching, task verification and operational security. The information depends on the device and features you use.\n\nOrders and assets: purchases, deposits, withdrawals, exchanges and related features process order details, amounts, status, necessary payment details, wallet addresses, transaction references and hashes, balances and ledger records to fulfil requests, reconcile records, manage risk and resolve disputes. Blockchain transaction information may be publicly visible and generally cannot be removed by the platform alone.\n\nTeams, activities and learning: referral relationships, team levels, rewards, participation, course progress, answers and reward status support these features, eligibility checks and prevention of duplicate rewards."}, {"id": "support-analytics", "title": "3. Support and usage records", "order": 3, "body": "We process support messages, issue descriptions, images or attachments you submit and related handling records. Do not include passwords, verification codes, private keys or unrelated information about others in messages or attachments.\n\nWe process page visits, clicks, time spent, relative click positions, session identifiers, device type, language, and necessary error and performance records to understand feature use, improve the experience, diagnose problems and maintain security."}, {"id": "basis-choices", "title": "4. Processing grounds and your choices", "order": 4, "body": "Personal information processing that requires separate consent may take place only after that consent has been obtained. Processing to fulfil your service requests, meet legal obligations or rely on another lawful ground must satisfy the applicable legal conditions. Reading this policy does not replace any separately required notice or consent.\n\nYou can decline optional information, manage device permissions, or contact service@uvel.ai to withdraw consent, object to or restrict relevant processing. A feature may be unavailable without information it needs. Withdrawing consent does not affect earlier lawful processing."}, {"id": "permissions", "title": "5. Device permissions and local storage", "order": 5, "body": "Features may use device permissions. The actual feature notices and system permission screens identify the requested permissions and purposes. You can manage permissions in system settings; turning one off may affect the feature that depends on it.\n\nUVEL uses local storage for sign-in state, language, preferences and necessary temporary data. Clearing local data may sign you out. Clearing local data or uninstalling the App does not automatically close your account or delete server records."}, {"id": "sharing", "title": "6. Service providers and sharing", "order": 6, "body": "To provide features you choose, we transmit relevant information to necessary cloud infrastructure, messaging, payment and digital asset, sign-in or support providers. This depends on the enabled features: messaging handles phone numbers and verification messages; payment or digital asset services handle necessary orders, amounts, payment information and transaction references; third-party sign-in handles authorization results and account links. Integrations include ITNIO, HDPay, Cregis and sign-in services you choose, where the corresponding feature is enabled and the processing is needed.\n\nSharing that requires separate consent may take place only after that consent has been obtained. We may provide necessary information in response to valid regulatory or judicial requirements under applicable law. Contact service@uvel.ai for information about recipients and processing for a feature you use."}, {"id": "storage", "title": "7. Processing locations, retention and security", "order": 7, "body": "UVEL uses cloud infrastructure. Depending on the service and features you access, information may be processed in Singapore and other service locations, including outside your country or region of residence. Cross-border provision of personal information is subject to applicable notice, authorization and other legal requirements. Contact service@uvel.ai for the locations and recipients relevant to a particular feature.\n\nRetention depends on processing purposes, account status, transaction and dispute handling needs and applicable obligations. Stopping use of a feature does not mean that transaction or security records or backups immediately disappear. Information no longer needed and without a continuing retention basis is handled for deletion or anonymization under applicable rules. Backup handling may occur at a different time from online records.\n\nWe use authentication, access controls, transmission protection and operational audit measures. No system can guarantee absolute security. Use the security settings and contact us promptly if you notice unusual account activity."}, {"id": "rights-deletion", "title": "8. Your rights and account deletion", "order": 8, "body": "You can manage relevant information through profile and security settings and contact service@uvel.ai or in-App Help and Support to request information, access, a copy, correction, deletion, withdrawal of consent, restriction or objection, as applicable. We verify identity in proportion to the risk and handle requests within applicable legal time limits, explaining any lawful restriction. You may also complain to a competent authority as provided by law.\n\nYou can request account deletion in the App security settings, view its status or cancel before completion as the interface allows. Unsettled funds, orders or other outstanding matters must first be addressed. Completion disables the account, revokes sign-in sessions and clears or anonymizes relevant profile information through the deletion workflow. Transaction records, necessary evidence and other records that must be retained by law or for unresolved disputes are not automatically deleted merely because the account is disabled. For further deletion, submit a specific request; we will explain its scope and any lawful retention grounds."}, {"id": "minors-updates", "title": "9. Minors and policy updates", "order": 9, "body": "Use of services and processing involving minors must comply with applicable law, guardianship requirements and feature eligibility conditions. Guardians can contact service@uvel.ai with concerns about information handling.\n\nWe publish the version and update date when this policy changes. Material changes to purposes, information categories, sharing or rights are communicated appropriately. Updating the policy does not replace a separate consent required by law. Privacy contact: service@uvel.ai."}]}, "vi": {"hero": "UVEL AI LTD tôn trọng quyền riêng tư của bạn. Chính sách này giải thích cách UVEL xử lý thông tin cá nhân khi cung cấp dịch vụ cho người dùng tại Việt Nam và Đông Nam Á, cũng như cách thực hiện các quyền của bạn. Cập nhật: ngày 27 tháng 10 năm 2026. Liên hệ về quyền riêng tư: service@uvel.ai.", "sections": [{"id": "controller", "title": "1. Đơn vị chịu trách nhiệm và phạm vi áp dụng", "order": 1, "body": "UVEL AI LTD vận hành UVEL và chịu trách nhiệm đối với việc xử lý được mô tả trong chính sách này. Bạn có thể liên hệ service@uvel.ai hoặc mục Trợ giúp và Hỗ trợ trong ứng dụng. Chính sách áp dụng cho tài khoản, thiết bị và nhiệm vụ, sản phẩm và đơn hàng, hồ sơ tài sản, đội nhóm và hoạt động, học tập và hỗ trợ. Dịch vụ do bên thứ ba cung cấp độc lập còn tuân theo thông báo riêng tư của bên đó."}, {"id": "information", "title": "2. Thông tin được xử lý và mục đích", "order": 2, "body": "Tài khoản và bảo mật: mã quốc gia hoặc khu vực, số điện thoại, thông tin xác thực mã và mật khẩu, mã tài khoản, phiên đăng nhập, thời gian truy cập, địa chỉ IP và hồ sơ bảo mật phục vụ đăng ký, đăng nhập, xác minh, bảo vệ tài khoản và xử lý sự cố. Thông tin hồ sơ bạn tự cung cấp như tên hiển thị, email, ảnh đại diện, giới thiệu, ngôn ngữ, khu vực và múi giờ phục vụ hiển thị hồ sơ, liên hệ và bản địa hóa.\n\nThiết bị và nhiệm vụ: khi dùng liên kết thiết bị, hiệu chỉnh năng lực, kích hoạt hoặc nhiệm vụ, chúng tôi xử lý mã cài đặt, mẫu và nhãn hiệu thiết bị, hệ thống hoặc nền tảng, năng lực bộ xử lý và đồ họa, bộ nhớ, số lõi, đặc điểm màn hình và trạng thái mạng, pin, sạc, nhiệm vụ. Mục đích là nhận diện thiết bị, đánh giá năng lực, kết nối dịch vụ, xác minh nhiệm vụ và bảo đảm an toàn vận hành. Thông tin phụ thuộc thiết bị và chức năng bạn dùng.\n\nĐơn hàng và tài sản: khi mua hàng, nạp, rút, quy đổi hoặc dùng chức năng tài sản liên quan, chúng tôi xử lý nội dung, số tiền, trạng thái đơn hàng, thông tin thanh toán cần thiết, địa chỉ ví, tham chiếu và mã băm giao dịch, số dư và sổ cái để thực hiện yêu cầu, đối soát, quản lý rủi ro và giải quyết tranh chấp. Thông tin giao dịch trên chuỗi khối có thể công khai và thường không thể bị nền tảng đơn phương xóa.\n\nĐội nhóm, hoạt động và học tập: quan hệ giới thiệu, cấp đội nhóm, phần thưởng, việc tham gia, tiến độ khóa học, câu trả lời và trạng thái phần thưởng phục vụ các chức năng tương ứng, kiểm tra điều kiện và tránh cấp thưởng trùng."}, {"id": "support-analytics", "title": "3. Hỗ trợ và hồ sơ sử dụng", "order": 3, "body": "Chúng tôi xử lý tin nhắn hỗ trợ, mô tả vấn đề, hình ảnh hoặc tệp đính kèm bạn gửi cùng hồ sơ xử lý. Không gửi mật khẩu, mã xác minh, khóa riêng tư hoặc thông tin của người khác không liên quan.\n\nChúng tôi xử lý lượt truy cập trang, thao tác nhấp, thời gian sử dụng, vị trí nhấp tương đối, mã phiên, loại thiết bị, ngôn ngữ và hồ sơ lỗi, hiệu năng cần thiết để hiểu việc dùng chức năng, cải thiện trải nghiệm, xử lý sự cố và duy trì an toàn."}, {"id": "basis-choices", "title": "4. Căn cứ xử lý và lựa chọn của bạn", "order": 4, "body": "Việc xử lý thông tin cá nhân cần sự đồng ý riêng theo pháp luật chỉ được thực hiện sau khi đã có sự đồng ý đó. Việc xử lý để thực hiện yêu cầu dịch vụ, nghĩa vụ pháp lý hoặc căn cứ hợp pháp khác phải đáp ứng các điều kiện pháp luật áp dụng. Việc đọc chính sách này không thay thế thông báo hoặc sự đồng ý riêng nếu pháp luật yêu cầu.\n\nBạn có thể không cung cấp thông tin tùy chọn, quản lý quyền thiết bị hoặc liên hệ service@uvel.ai để rút lại sự đồng ý, phản đối hay hạn chế việc xử lý liên quan. Thiếu thông tin cần thiết có thể khiến một chức năng không sử dụng được. Việc rút lại sự đồng ý không ảnh hưởng đến việc xử lý hợp pháp trước đó."}, {"id": "permissions", "title": "5. Quyền thiết bị và lưu trữ cục bộ", "order": 5, "body": "Một số chức năng có thể sử dụng quyền thiết bị. Thông báo chức năng và màn hình cấp quyền của hệ thống xác định quyền được yêu cầu và mục đích. Bạn có thể quản lý quyền trong cài đặt hệ thống; tắt quyền có thể ảnh hưởng chức năng phụ thuộc vào quyền đó.\n\nUVEL dùng lưu trữ cục bộ để lưu trạng thái đăng nhập, ngôn ngữ, tùy chọn và dữ liệu tạm cần thiết. Xóa dữ liệu cục bộ có thể đăng xuất tài khoản. Xóa dữ liệu cục bộ hoặc gỡ ứng dụng không tự động đóng tài khoản hay xóa hồ sơ trên máy chủ."}, {"id": "sharing", "title": "6. Nhà cung cấp dịch vụ và chia sẻ", "order": 6, "body": "Để cung cấp chức năng bạn chọn, chúng tôi chuyển thông tin liên quan cho các nhà cung cấp hạ tầng đám mây, tin nhắn, thanh toán và tài sản số, đăng nhập hoặc hỗ trợ cần thiết. Phạm vi phụ thuộc chức năng đang bật: dịch vụ tin nhắn xử lý số điện thoại và nội dung mã xác minh; dịch vụ thanh toán hoặc tài sản số xử lý đơn hàng, số tiền, thông tin thanh toán và tham chiếu giao dịch cần thiết; đăng nhập bên thứ ba xử lý kết quả ủy quyền và liên kết tài khoản. Các tích hợp gồm ITNIO, HDPay, Cregis và dịch vụ đăng nhập bạn chọn, chỉ áp dụng khi chức năng tương ứng được bật và cần xử lý.\n\nViệc chia sẻ cần sự đồng ý riêng theo pháp luật chỉ được thực hiện sau khi đã có sự đồng ý đó. Khi có yêu cầu hợp pháp từ cơ quan quản lý hoặc tư pháp, thông tin cần thiết có thể được cung cấp theo pháp luật. Liên hệ service@uvel.ai để hỏi về bên nhận và phạm vi xử lý của chức năng bạn dùng."}, {"id": "storage", "title": "7. Địa điểm xử lý, lưu giữ và an toàn", "order": 7, "body": "UVEL sử dụng hạ tầng đám mây. Tùy dịch vụ và chức năng bạn truy cập, thông tin có thể được xử lý tại Singapore và các địa điểm vận hành khác, kể cả ngoài quốc gia hoặc khu vực bạn cư trú. Việc cung cấp thông tin cá nhân xuyên biên giới tuân theo các yêu cầu thông báo, ủy quyền và nghĩa vụ pháp lý liên quan. Liên hệ service@uvel.ai để hỏi về địa điểm và bên nhận của một chức năng cụ thể.\n\nThời gian lưu giữ phụ thuộc mục đích xử lý, trạng thái tài khoản, nhu cầu xử lý giao dịch và tranh chấp, cùng nghĩa vụ áp dụng. Ngừng dùng một chức năng không có nghĩa hồ sơ giao dịch, bảo mật hoặc bản sao lưu biến mất ngay. Thông tin không còn cần thiết và không có căn cứ tiếp tục lưu giữ được xử lý để xóa hoặc ẩn danh theo quy định áp dụng; thời điểm xử lý bản sao lưu có thể khác dữ liệu trực tuyến.\n\nChúng tôi áp dụng xác thực, kiểm soát truy cập, bảo vệ đường truyền và ghi nhận thao tác. Không hệ thống nào bảo đảm an toàn tuyệt đối. Nếu thấy hoạt động tài khoản bất thường, hãy dùng cài đặt bảo mật và sớm liên hệ chúng tôi."}, {"id": "rights-deletion", "title": "8. Quyền của bạn và xóa tài khoản", "order": 8, "body": "Bạn có thể quản lý thông tin qua cài đặt hồ sơ và bảo mật, đồng thời liên hệ service@uvel.ai hoặc mục Trợ giúp và Hỗ trợ để yêu cầu được biết, truy cập, nhận bản sao, sửa, xóa, rút lại sự đồng ý, hạn chế hoặc phản đối xử lý trong phạm vi áp dụng. Chúng tôi xác minh danh tính phù hợp mức độ rủi ro và xử lý yêu cầu trong thời hạn pháp luật quy định; giải thích hạn chế hợp pháp nếu có. Bạn cũng có thể khiếu nại với cơ quan có thẩm quyền theo pháp luật.\n\nBạn có thể gửi yêu cầu xóa tài khoản trong cài đặt bảo mật, xem trạng thái hoặc hủy trước khi hoàn tất theo hướng dẫn giao diện. Cần giải quyết trước các khoản tiền, đơn hàng hoặc vấn đề còn tồn đọng. Khi hoàn tất, tài khoản bị vô hiệu hóa, phiên đăng nhập bị thu hồi và thông tin hồ sơ liên quan được xóa hoặc ẩn danh theo quy trình. Hồ sơ giao dịch, chứng cứ cần thiết và dữ liệu khác phải lưu giữ theo pháp luật hoặc để giải quyết tranh chấp không tự động bị xóa chỉ vì tài khoản bị vô hiệu hóa. Để yêu cầu xóa thêm thông tin, hãy gửi yêu cầu cụ thể; chúng tôi sẽ giải thích phạm vi xử lý và căn cứ lưu giữ hợp pháp."}, {"id": "minors-updates", "title": "9. Người chưa thành niên và cập nhật chính sách", "order": 9, "body": "Việc sử dụng dịch vụ và xử lý thông tin liên quan đến người chưa thành niên phải phù hợp pháp luật, yêu cầu giám hộ và điều kiện của chức năng tương ứng. Người giám hộ có thể liên hệ service@uvel.ai nếu có quan ngại về việc xử lý thông tin.\n\nKhi cập nhật chính sách, chúng tôi công bố phiên bản và ngày cập nhật. Các thay đổi quan trọng về mục đích, loại thông tin, chia sẻ hoặc quyền sẽ được thông báo phù hợp. Cập nhật chính sách không thay thế sự đồng ý riêng mà pháp luật yêu cầu. Liên hệ về quyền riêng tư: service@uvel.ai."}]}}[lang==='zh'||lang==='vi'?lang:'en'];return {...proof,status:'PUBLISHED',version:"default-2026.10.29",locale:lang,hero:d.hero,sections:d.sections};}
}
