import { randomInt, randomUUID } from 'node:crypto';
import { demoAccountId, previewAccountId, previewSelectedAccountId } from './prototype-demo-identity.mjs';
// Shared facts for the managed activities in the loopback preview.
const day=86400000;
const teamCalendar=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit'});
export const demoTeamBusinessDate=at=>teamCalendar.format(at);
const localized=(locale,zh,en,vi)=>locale==='zh'?zh:locale==='vi'?vi:en;
const date=ms=>new Date(ms).toISOString();
const reject=(message,status=409)=>{throw Object.assign(new Error(message),{status});};
const commandOperations=['join','claim','reminder'];
const readCommandKey=headers=>(headers['idempotency-key']||headers['Idempotency-Key'])?.trim();
const isRejectionCode=code=>Number.isInteger(code)&&code>=400&&code<500;
const isReasonCode=message=>typeof message==='string'&&/^[A-Z][A-Z0-9_]{0,127}$/.test(message);

function isSavedReminderRefusal(error) {
  return isRejectionCode(error?.code)
    && ['EVENT_REMINDER_NOT_AVAILABLE','USER_NOT_FOUND_OR_INACTIVE'].includes(error.message);
}

function projectCommandReceipt(receipt) {
  if(receipt.status!=='FAILED')return receipt;
  const code=isRejectionCode(receipt.error?.code)?receipt.error.code:500;
  const message=code!==500&&isReasonCode(receipt.error?.message)?receipt.error.message:'EVENT_COMMAND_FAILED';
  return {status:'FAILED',error:{code,message}};
}

function eventCommandReceiptKey(owner,eventId,operation,key) {
  return owner&&key ? JSON.stringify([owner,eventId,operation,key]) : null;
}

export function demoH4EventCommandResponse(url,method,state,headers) {
  const match=url.pathname.match(/^\/api\/events\/([^/]+)\/commands\/([^/]+)$/);
  if(!match)return undefined;
  if(method!=='GET')reject('METHOD_NOT_ALLOWED',405);
  const owner=previewAccountId(state,headers);
  if(!owner)reject('AUTH_REQUIRED',401);
  const eventId=decodeURIComponent(match[1]),operation=match[2],key=readCommandKey(headers);
  if(!commandOperations.includes(operation))reject('EVENT_COMMAND_OPERATION_UNSUPPORTED',422);
  if(!key)reject('IDEMPOTENCY_KEY_REQUIRED',422);
  if(key.length>128)reject('IDEMPOTENCY_KEY_INVALID',422);
  const receipts=state.h4Events?.commandReceipts;
  const receipt=receipts?.[eventCommandReceiptKey(owner,eventId,operation,key)];
  if(receipt)return {code:0,message:'OK',data:projectCommandReceipt(receipt)};
  // Join and reminder keys are scoped to the account and operation. Managed claims also scope by event.
  if(operation!=='claim'&&events.some(([code])=>receipts?.[eventCommandReceiptKey(owner,'demo-'+code,operation,key)])){
    return {code:0,message:'OK',data:{status:'UNKNOWN'}};
  }
  return {code:404,message:'EVENT_COMMAND_NOT_FOUND',data:{status:'NOT_FOUND'}};
}

// Opt-in at the loopback request boundary so the receipt can be read while the write is in flight.
export function beginDelayedDemoH4EventCommand(url,method,state,headers,now) {
  if(method!=='POST'||headers['x-preview-delay-event-command']!=='1')return null;
  const match=url.pathname.match(/^\/api\/events\/(demo-[^/]+)\/(join|claim|reminder)$/);
  if(!match)return null;
  const [,eventId,operation]=match;
  if(!events.some(([code])=>eventId==='demo-'+code)||state.dataState==='empty'||state.eventState==='empty')return null;
  const owner=previewAccountId(state,headers),commandKey=readCommandKey(headers);
  const key=eventCommandReceiptKey(owner,eventId,operation,commandKey);
  if(!key||commandKey.length>128)return null;
  const record=scene(state,now),receipts=record.commandReceipts??={};
  if(receipts[key])return null;
  const receipt=receipts[key]={status:'PROCESSING'};
  return {record,owner,receipt};
}

function recordEventCommand(record,key,operation,admittedReceipt,execute) {
  if(!key)return execute();
  const receipts=record.commandReceipts??={};
  const previous=receipts[key];
  if(previous?.status==='SUCCEEDED')return previous.result;
  // A reminder availability refusal is a saved response. Managed rollbacks keep their reason for readback and can retry.
  if(previous?.status==='FAILED'&&operation==='reminder'&&isSavedReminderRefusal(previous.error)) {
    reject(previous.error.message,previous.error.code);
  }
  if(previous?.status==='PROCESSING'&&previous!==admittedReceipt)reject('IDEMPOTENCY_REQUEST_IN_PROGRESS');
  try {
    const result=execute();
    receipts[key]={status:'SUCCEEDED',result};
    return result;
  } catch(error) {
    const failure={code:error?.status,message:error?.message};
    const saved=operation==='reminder'
      ? isSavedReminderRefusal(failure)
      : isRejectionCode(failure.code)&&isReasonCode(failure.message);
    receipts[key]=saved?{status:'FAILED',error:failure}:{status:'FAILED'};
    throw error;
  }
}

const rulesByCode={
  upgrade:{promotionActivityId:'demo-promo-0'},
  invite:{targetInvites:5,windowDays:7,giftProductNo:'stellarbox-pro',giftQuantity:1},
  spin:{},
  weekend:{action:'CHECKIN_MULTIPLIER',multiplier:2,timeZone:'UTC',weekdays:[6,7],budgetNex:100},
  season:{voucherId:'demo-season-voucher'},
  welcome:{windowDays:7,minRank:5,rewardNex:100,streakSavers:1},
};
const events=[
  ['upgrade','discount','设备升级礼','Device upgrade offer','Ưu đãi nâng cấp','/pages/store/store'],
  ['invite','referral','邀请好友挑战','Invitation challenge','Thử thách mời bạn','/pages/team/team'],
  ['spin','wheel','每日幸运转盘','Daily lucky spin','Vòng quay mỗi ngày',''],
  ['weekend','boost','周末签到加成','Weekend check-in boost','Thưởng điểm danh cuối tuần','/pages/daily/daily'],
  ['season','seasonal','秋季算力季','Autumn compute season','Mùa tính toán thu','/pages/events/events'],
  ['welcome','onboarding','新用户成长礼','New member rewards','Quà thành viên mới','/pages/missions/missions'],
];
const wheelTiers=[
  ['comfort-nex-5','UVT',5,'+5 UVT',380],
  ['points-50','UVT',10,'+10 UVT',240],
  ['nex-30','UVT',30,'+30 UVT',180],
  ['nex-150','UVT',150,'+150 UVT',110],
  ['usdt-1','USDT',1,'$1 USDT',50],
  ['coupon-50','COUPON',50,'$50 device coupon',30,200],
  ['usdt-20','USDT',20,'$20 USDT',9,50],
  ['usdt-500','USDT',100,'$100 USDT',1,5],
].map(([tierId,rewardType,rewardAmount,rewardName,weight,dailyStock],displayOrder)=>({
  weight,dailyStock,segment:{tierId,rewardType,rewardAmount,rewardName,realOutflow:rewardType==='USDT',displayOrder},
}));
const wheelSegments=wheelTiers.map(({segment})=>segment);
export const wheelVoucherId='H4-WHEEL-DEVICE-50';
const joinedPresetEvents=['upgrade','invite','weekend','season'];

export function demoH4Account(state,now=Date.now(),presetDates=[]) {
  if(state.accountCreatedAt==null){
    const facts=[...presetDates,...(state.fleetSeed??[]).flatMap(device=>[device.purchasedAt,device.activatedAt]),
      ...(state.createdOrders??[]).flatMap(order=>[order.placedAt,order.paidAt,order.activatedAt])];
    // The ordinary team sample joins after registration. A saved invitation
    // sample has its own clock and can be older than the current process.
    if(state.h4Events&&hasInviteSample(state))facts.push(state.h4Events.at-day);
    const dates=facts.map(value=>typeof value==='number'?value:Date.parse(value))
      .filter(at=>Number.isFinite(at)&&at>0&&at<=now);
    state.accountCreatedAt=Math.min(now-42*day,...dates.map(at=>at-1));
  }
  return {createdAt:state.dayOnePreviewCreatedAt??state.accountCreatedAt,rank:state.dataState==='empty'?0:state.ambassadorRank==='v5'?5:state.highestRank?8:2};
}

function wheelAward(at,sourceType,spins=[],sample=false) {
  let pick=sample?0:randomInt(1000);
  const selected=wheelTiers.find(({weight})=>(pick-=weight)<0);
  const spinDate=date(at).slice(0,10);
  const today=spins.map(({result})=>result).filter(result=>result.spinDate===spinDate);
  const {segment,dailyStock}=selected;
  const outflow=today.filter(result=>result.rewardType==='USDT').reduce((total,result)=>total+result.rewardAmount,0);
  const reason=dailyStock&&today.filter(result=>result.tierId===segment.tierId).length>=dailyStock
    ?'TIER_DAILY_STOCK_EXHAUSTED'
    :segment.realOutflow&&outflow+segment.rewardAmount>200?'DAILY_BUDGET_EXHAUSTED':'NONE';
  const {tierId,rewardType,rewardAmount,rewardName}=reason==='NONE'?segment:wheelSegments[0];
  return {spinId:'SPIN-'+randomUUID().replaceAll('-','').toUpperCase(),eventId:'demo-spin',spinDate,sourceType,
    tierId,rewardType,rewardAmount,rewardName,downgraded:reason!=='NONE',downgradeReason:reason,source:'server',sourceEnvironment:'PRODUCTION'};
}

function scene(state,now) {
  if(state.h4Events)return state.h4Events;
  const mode=state.eventState;
  // These presets provide prior participation, timed referrals or a completed
  // spin. They never grant onboarding eligibility or set a projected status.
  const candidates=['joined','claimable','claimed'].includes(mode)
    ? joinedPresetEvents : mode==='mixed'?['invite']:[];
  const spins=mode==='ended'&&state.wheelState==='open'?[{owner:presetOwner(state),result:wheelAward(now-2*day,'DAILY',[],true),at:now-2*day,historyOnly:true}]:[];
  const record=state.h4Events={at:now,joinedByOwner:{},spins,remindersByOwner:{},claimsByOwner:{}};
  const joined=candidates.filter(code=>eventWindow(code,state,now).state!=='upcoming');
  if(joined.length)record.joinedByOwner[presetOwner(state)]=joined;
  return record;
}

const claimsForOwner=(record,owner)=>owner ? record?.claimsByOwner?.[owner] : undefined;
// Joins and reminders belong to the signed-in account, as claims and receipts do. Presets and older saved scenes,
// which kept one list for everyone, belong to the account the preview has selected.
const presetOwner=state=>previewSelectedAccountId(state)??demoAccountId;
export const demoH4Spins=(state,owner)=>owner ? (state.h4Events?.spins??[]).filter(spin=>spin.owner===owner) : [];
const joinedFor=(record,owner)=>owner ? record?.joinedByOwner?.[owner]??[] : [];
const remindersFor=(record,owner)=>owner ? record?.remindersByOwner?.[owner]??[] : [];
const addFor=(byOwner,owner,code)=>{const list=byOwner[owner]??=[];if(!list.includes(code))list.push(code);};

export function setDemoH4Scene(state,now) {
  delete state.h4Events;
  scene(state,now);
}

export function initializeDemoH4State(state,now=Date.now()) {
  // An imported scene uses saved evidence. The panel can still explicitly
  // supply sample spins, referrals and receipts by selecting a new scene.
  const restoreJoinedPreset=!state.h4Events&&state.eventState==='joined';
  const record=state.h4Events??={at:now,joinedByOwner:
    state.eventState==='mixed'&&!state.eventStatuses?.['demo-invite']?{[presetOwner(state)]:['invite']}:{},
    spins:[],remindersByOwner:{},claimsByOwner:{},sampleInvites:false};
  if(!record.joinedByOwner||!record.remindersByOwner){
    record.joinedByOwner=record.joined?.length?{[presetOwner(state)]:record.joined}:{};
    record.remindersByOwner=record.reminders?.length?{[presetOwner(state)]:record.reminders}:{};
    delete record.joined;
    delete record.reminders;
  }
  if(!record.claimsByOwner){
    // Preserve the old canned gift for the default account. Old keyed claims used a shared award and lack reliable ownership.
    const preset=record.claims?.invite;
    record.claimsByOwner=preset&&preset.key===undefined?{[demoAccountId]:{invite:preset}}:{};
    delete record.claims;
    for(const [key,receipt] of Object.entries(record.commandReceipts??{})){
      if(receipt?.status==='SUCCEEDED'&&receipt.result?.rewardType)delete record.commandReceipts[key];
    }
  }
  if(record.legacyClaims?.includes('invite')&&!claimsForOwner(record,demoAccountId)?.invite)record.sampleInvites=false;
  delete record.legacyClaims;
  for(const [code] of events){
    const status=state.eventStatuses?.['demo-'+code];
    const joined=status==='JOINED'||restoreJoinedPreset&&joinedPresetEvents.includes(code);
    if(joined&&eventWindow(code,state,now).state!=='upcoming')addFor(record.joinedByOwner,presetOwner(state),code);
    if(state.reminders?.includes('demo-'+code))addFor(record.remindersByOwner,presetOwner(state),code);
  }
  // An open legacy scene saved no start time. Its dated spins still anchor
  // that window, but a scheduled wheel has a start and cannot award earlier.
  const scheduledWheelStart=state.eventState==='upcoming'?eventWindow('spin',state,now).startsAt:null;
  const owner=presetOwner(state);
  for(const spin of record.spins)spin.owner??=owner;
  for(const row of state.walletMovements??[])if(row.bizType==='WHEEL_REWARD')row.wheelOwner??=owner;
  for(const claim of state.milestoneClaimReceipts??[])if(claim.result?.rewardType==='SPIN')claim.wheelOwner??=owner;
  for(const {awardedAt,...result} of state.spinHistory??[]){
    // A bare "spun" flag has no day. Only a dated record for this wheel
    // establishes participation or consumes a daily opportunity.
    const spinDay=typeof result.spinDate==='string'&&Date.parse(result.spinDate+'T00:00:00Z');
    if(!Number.isFinite(spinDay)||spinDay>now||result.eventId!=='demo-spin'||!result.spinId
        ||!['DAILY','BONUS'].includes(result.sourceType)||!['UVT','USDT','COUPON'].includes(result.rewardType)
        ||!Number.isFinite(result.rewardAmount)||result.rewardAmount<0
        ||record.spins.some(spin=>spin.result.spinId===result.spinId))continue;
    const awardedAtMs=Date.parse(awardedAt),at=Number.isFinite(awardedAtMs)?awardedAtMs:spinDay;
    if(scheduledWheelStart!==null&&at<scheduledWheelStart)continue;
    record.spins.push({owner,result,at,historyOnly:true});
  }
  record.spins.sort((left,right)=>right.at-left.at);
  for(const key of ['eventStatuses','reminders','spun','spinHistory'])delete state[key];
}

const hasInviteSample=state=>['claimable','claimed'].includes(state.eventState)&&state.h4Events?.sampleInvites!==false;

export function demoH4TeamMembers(state,now) {
  if(state.dataState==='empty')return [];
  const {createdAt}=demoH4Account(state);
  const sampleAt=state.previewFactsAt??now;
  const month=demoTeamBusinessDate(now).slice(0,7);
  const members=[];
  const names=['Maya','Linh','Sam','Rin','Jo','Noah','Mina','Leo'];
  if(state.highestRank)names.push('Ari','Binh','Chau','Dan','Eli');
  // Older handoffs may carry their original catalog purchase date and point allocation.
  const catalogPaidAt=state.catalogAvailableAt??state.catalogPresetAt;
  const hasCatalogPurchase=!state.walletLegacySeed||state.catalogPresetAt!=null;
  const splitCatalogPoints=hasCatalogPurchase&&state.catalogAvailableAt!=null&&state.catalogPresetAt==null;
  for(const [i,name] of names.entries()){
    const parent=members[[null,null,null,1,0,1,4,5][i]];
    const joinedAt=createdAt+(i+2)*day;
    const points=[160,240,320,360,440,480,560,640][i]??160;
    // The six active opening orders share 400 points; the selectable S1 holds the other 6400.
    const openingPoints=splitCatalogPoints&&i<6?points/5:points;
    const paidOrders=[
      {orderNo:`DEMO-TEAM-${name.toUpperCase()}-1`,paidAt:joinedAt,points:3*points,
        amountUsdt:i===0&&!state.walletLegacySeed?100:1299},
      {orderNo:`DEMO-TEAM-${name.toUpperCase()}-2`,paidAt:sampleAt,points:openingPoints,amountUsdt:points},
    ];
    if(hasCatalogPurchase&&i===0)paidOrders.push({orderNo:'DEMO-TEAM-CATALOG-S1',
      paidAt:catalogPaidAt??sampleAt,points:catalogPaidAt==null?4800:6400,amountUsdt:1299});
    if(state.highestRank&&!parent)paidOrders.push({orderNo:`DEMO-TEAM-${name.toUpperCase()}-V8`,
      paidAt:joinedAt+day,points:400000,amountUsdt:40000});
    members.push({id:String(i<8?100+i:120+i-8),name,avatarUrl:null,vRank:state.highestRank&&!parent?7:i%4,layer:parent?parent.layer+1:1,
      sponsorUserId:parent?.id??'900001',leg:parent?.leg??(i%2?'A':'B'),joinedAt:date(joinedAt),paidOrders,
      monthComputePoints:paidOrders.filter(order=>order.paidAt<=now&&demoTeamBusinessDate(order.paidAt).slice(0,7)===month)
        .reduce((sum,order)=>sum+order.points,0),
      lifetimeComputePoints:paidOrders.filter(order=>order.paidAt<=now).reduce((sum,order)=>sum+order.points,0),
      status:i===6||i===7?'FROZEN':'ACTIVE',region:['SG','VN','JP'][i%3]});
  }
  if(hasInviteSample(state)){
    const {at}=scene(state,now);
    members.push(...['An','Bao','Chi','Dara','Emi'].map((name,i)=>({
      id:String(108+i),name,avatarUrl:null,vRank:0,layer:1,sponsorUserId:'900001',leg:i%2?'A':'B',
      joinedAt:date(at-day+i*3600000),paidOrders:[],monthComputePoints:0,lifetimeComputePoints:0,status:'ACTIVE',region:['SG','VN','JP'][i%3],
    })));
  }
  return members;
}

export function demoTeamNetworkMembers(state,now) {
  const members=[];
  const eligibleSponsors=new Set(['900001']);
  for(const {sponsorUserId,paidOrders,...member} of demoH4TeamMembers(state,now)){
    if(member.status!=='ACTIVE'||!eligibleSponsors.has(sponsorUserId))continue;
    members.push(member);
    eligibleSponsors.add(member.id);
  }
  return members;
}

// F3 whole-leg counts walk valid parent edges from the assigned direct roots.
export function demoBinaryLegMembers(members, rootAccountId = demoAccountId) {
  const children=new Map();
  for(const member of members){
    if(!children.has(member.sponsorUserId))children.set(member.sponsorUserId,[]);
    children.get(member.sponsorUserId).push(member);
  }
  const direct=children.get(rootAccountId)??[];
  const legs={A:[],B:[]};
  for(const leg of ['A','B']){
    const queue=direct.filter(member=>member.leg===leg),seen=new Set([rootAccountId]);
    for(const member of queue){
      if(seen.has(member.id))continue;
      seen.add(member.id);
      legs[leg].push(member);
      queue.push(...(children.get(member.id)??[]));
    }
  }
  return legs;
}

function phase(startsAt,endsAt,now) {
  return now<startsAt?'upcoming':now>=endsAt?'ended':'ongoing';
}

export function demoH4PromotionWindow(state,now) {
  const {at}=scene(state,now);
  let startsAt=at-2*day,endsAt=at+28*day-3600000;
  if(state.eventState==='upcoming')startsAt=at+day;
  if(state.eventState==='ended')endsAt=at-day;
  const boundary=(state.promotionTimingAt??at)+60000;
  if(state.promotionTiming==='starting'){
    startsAt=boundary;
    endsAt=Math.max(endsAt,startsAt+day);
  }else if(state.promotionTiming==='ending'){
    endsAt=boundary;
    startsAt=Math.min(startsAt,endsAt-day);
  }
  return {startsAt,endsAt,state:phase(startsAt,endsAt,now)};
}

export function setDemoH4PromotionTiming(state,now) {
  state.promotionTimingAt=now;
  const record=state.h4Events;
  if(record&&demoH4PromotionWindow(state,now).state==='upcoming'){
    for(const [owner,joined] of Object.entries(record.joinedByOwner??{}))record.joinedByOwner[owner]=joined.filter(code=>code!=='upgrade');
  }
}

function eventWindow(code,state,now) {
  if(code==='upgrade')return demoH4PromotionWindow(state,now);
  const {at,spins}=scene(state,now);
  let startsAt=state.eventState==='upcoming'||state.eventState==='mixed'&&code==='season'?at+day:at-3*day;
  let endsAt=state.eventState==='ended'?at-day:at+7*day;
  if(code==='spin'&&state.eventState!=='upcoming'){
    for(const spin of spins){
      startsAt=Math.min(startsAt,spin.at);
      endsAt=Math.max(endsAt,spin.at+1);
    }
  }
  return {startsAt,endsAt,state:phase(startsAt,endsAt,now)};
}

export function demoH4CheckInBonus(state,now,amount) {
  if(['empty','error'].includes(state.eventState)||eventWindow('weekend',state,now).state!=='ongoing')return 0;
  const {multiplier,timeZone,weekdays,budgetNex}=rulesByCode.weekend;
  const date=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
  if(!weekdays.includes(new Date(date).getUTCDay()||7))return 0;
  const spent=(state.walletMovements??[]).filter(row=>row.bizType==='DAILY_CHECK_IN')
    .reduce((sum,row)=>sum+(row.detail.eventBonusNex??0),0);
  const extra=amount*(multiplier-1);
  return spent+extra<=budgetNex?extra:0;
}

function inviteCount(state,window,now) {
  const until=Math.min(now,window.endsAt);
  const dates=demoH4TeamMembers(state,now)
    .filter(member=>member.layer===1&&member.status==='ACTIVE')
    .map(member=>Date.parse(member.joinedAt))
    .filter(at=>at>=window.startsAt&&at<until);
  return Math.max(0,...dates.map(start=>dates.filter(at=>at>=start&&at<start+rulesByCode.invite.windowDays*day).length));
}

function rewards(rules) {
  const result=[];
  if(rules.rewardNex>0)result.push({type:'UVT',amount:rules.rewardNex});
  if(rules.streakSavers>0)result.push({type:'STREAK_SAVER',amount:0,quantity:rules.streakSavers});
  if('giftProductNo' in rules)result.push({type:'DEVICE',amount:0,productNo:rules.giftProductNo,quantity:rules.giftQuantity});
  if(rules.poolUsdt>0)result.push({type:'USDT',amount:rules.poolUsdt,pool:true});
  if(rules.ticketsPerThreshold>0)result.push({type:'GENESIS_TICKET',amount:0,quantity:rules.ticketsPerThreshold});
  if(rules.extraGenesisTickets>0)result.push({type:'GENESIS_TICKET',amount:0,quantity:rules.extraGenesisTickets});
  return result;
}

function rewardSummary(rules,locale) {
  const parts=[];
  if('voucherId' in rules||'promotionActivityId' in rules)parts.push(localized(locale,'促销优惠','Promotional offer','Ưu đãi khuyến mãi'));
  if(rules.multiplier>0)parts.push(localized(locale,'签到奖励','Check-in reward','Thưởng điểm danh')+' × '+rules.multiplier);
  const labels={
    UVT:'UVT',USDT:'USDT '+localized(locale,'总奖池','total pool','tổng quỹ thưởng'),
    DEVICE:localized(locale,'设备','device','thiết bị'),
    STREAK_SAVER:localized(locale,'补签卡','streak saver','thẻ bù điểm danh'),
    GENESIS_TICKET:localized(locale,'创世抽奖券','Genesis raffle tickets','vé quay Genesis'),
  };
  for(const {type,quantity,amount} of rewards(rules))parts.push((quantity??amount)+' '+labels[type]);
  return parts.length?parts.join(' + '):localized(locale,'查看活动规则','View event rules','Xem thể lệ');
}

function project(entry,locale,state,now,owner) {
  const [code,kind,zh,en,vi,href]=entry,record=scene(state,now),rules=rulesByCode[code];
  const window=eventWindow(code,state,now),wheel=kind==='wheel',trackable=['referral','onboarding','regional'].includes(kind);
  const ongoing=window.state==='ongoing',started=window.state!=='upcoming',spun=wheel&&demoH4Spins(state,owner).length>0;
  const {createdAt,rank}=demoH4Account(state);
  const inWindow=now-createdAt<rules.windowDays*day;
  let progressValue=spun?1:0,targetValue=1,qualified=false;
  if(started&&kind==='referral'){
    progressValue=inviteCount(state,window,now);
    targetValue=rules.targetInvites;
    qualified=progressValue>=targetValue;
  }else if(started&&kind==='onboarding'){
    progressValue=rank;
    targetValue=rules.minRank;
    qualified=ongoing&&inWindow&&rank>=targetValue;
  }
  const claimed=!!claimsForOwner(record,owner)?.[code];
  const userStatus=claimed?'CLAIMED':qualified?'CLAIMABLE'
    :spun||started&&joinedFor(record,owner).includes(code)?'JOINED':'AVAILABLE';
  const eligible=userStatus==='CLAIMABLE'||ongoing&&!rules.voucherId&&(kind!=='onboarding'||inWindow);
  return {code,rules,eligible,event:{
    eventCode:'demo-'+code,kind,state:window.state,title:localized(locale,zh,en,vi),
    subtitle:localized(locale,'完成活动条件，查看进度并领取奖励。','Complete the activity goals and claim your reward.','Hoàn thành mục tiêu và nhận thưởng.'),
    rewardName:wheel?'UVT':rewardSummary(rules,locale),rewardType:wheel?'UVT':'COMPOSITE',rewardAmount:wheel?50:0,
    featured:code==='upgrade'&&ongoing,trackable,targetValue,progressValue,userStatus,geo:'GLOBAL',href,
    startsAt:date(window.startsAt),endsAt:date(window.endsAt),
  }};
}

function award(state,code,now,owner,key) {
  const rules=rulesByCode[code],record=scene(state,now),deviceIds=[];
  let receipt;
  if(code==='invite'){
    for(let i=0;i<rules.giftQuantity;i++)deviceIds.push(state.deviceSequence=(state.deviceSequence??1000)+1);
    receipt={rewardType:'DEVICE',quantity:rules.giftQuantity,productNo:rules.giftProductNo,
      receiptId:'DEMO-INVITE-GIFT-'+deviceIds[0],instances:deviceIds.map(id=>'DEMO-INVITE-DEVICE-'+id)};
  }else{
    receipt={rewardType:'UVT',rewardAmount:rules.rewardNex,streakSavers:rules.streakSavers};
  }
  const result={eventId:'demo-'+code,rewardType:receipt.rewardType,rewardAmount:receipt.rewardAmount??receipt.quantity,receipt,badgeCode:null};
  const claims=record.claimsByOwner[owner]??={};
  claims[code]={key,at:now,deviceIds,result};
  return result;
}

export function demoH4Gift(state,owner=previewSelectedAccountId(state)) {
  return state.dataState==='empty'||state.eventState==='empty'?undefined:claimsForOwner(state.h4Events,owner)?.invite;
}

export function demoH4GiftQuantity(state,productNo) {
  if(state.dataState==='empty'||state.eventState==='empty')return 0;
  return Object.values(state.h4Events?.claimsByOwner??{}).reduce((total,claims)=>{
    const receipt=claims.invite?.result.receipt;
    return receipt?.productNo===productNo?total+receipt.quantity:total;
  },0);
}

const hasGiftStock=(product,rules)=>product?.inventoryMode==='FINITE'&&product.stock>=rules.giftQuantity;

export function seedDemoH4Gift(state,now,freeSlots,products) {
  const rules=rulesByCode.invite,owner=previewSelectedAccountId(state);
  if(owner&&!demoH4Gift(state,owner)&&freeSlots>=rules.giftQuantity
      &&hasGiftStock(products.find(product=>product.id===rules.giftProductNo),rules)
      &&inviteCount(state,eventWindow('invite',state,now),now)>=rules.targetInvites){
    award(state,'invite',now,owner);
  }
}

export function demoH4Credits(state,now,owner=previewSelectedAccountId(state)) {
  if(state.dataState==='empty'||state.eventState==='empty')return [];
  const record=scene(state,now);
  const welcome=claimsForOwner(record,previewSelectedAccountId(state))?.welcome;
  return [
    ...(welcome?[{id:'DEMO-WELCOME',type:'EVENT_REWARD',status:'SUCCESS',amount:welcome.result.rewardAmount,at:welcome.at}]:[]),
    ...demoH4Spins(state,owner).filter(({historyOnly,result})=>!historyOnly&&result.rewardType!=='COUPON').map(({result,at,includedInBalance})=>({
      id:result.spinId,type:'WHEEL_REWARD',wheelOwner:owner,status:'POSTED',asset:result.rewardType,amount:result.rewardAmount,at,includedInBalance,
    })),
  ].sort((a,b)=>a.at-b.at);
}

export function demoH4Savers(state) {
  return claimsForOwner(state.h4Events,previewSelectedAccountId(state))?.welcome?.result.receipt.streakSavers??0;
}

export function demoH4EventResponse(url,locale,state,request,now,{fleet,promotion,products,spinTickets}) {
  const route=url.pathname.match(/^\/api\/events\/([^/]+)\/(detail|join|claim|reminder|spin(?:\/state)?)$/);
  const list=url.pathname==='/api/events';
  if(!list&&!route)return undefined;
  const empty=state.dataState==='empty'||state.eventState==='empty';
  const entry=route&&events.find(([code])=>'demo-'+code===route[1]);
  const action=route?.[2],wheel=entry?.[1]==='wheel';
  const wheelClosed=state.wheelState!=='open';
  const spinRequest=action==='spin'||action==='spin/state';
  if(spinRequest&&(!wheel||empty))reject('WHEEL_EVENT_NOT_OPEN');
  if(!list&&(!entry||empty||wheel&&wheelClosed&&!spinRequest))reject('EVENT_NOT_FOUND',404);
  if(empty)return {events:[],serverTimeUtc:date(now),source:'nx_event + nx_user_event'};
  const read=action==='detail'||action==='spin/state';
  if(!list&&request.method()!==(read?'GET':'POST'))reject('METHOD_NOT_ALLOWED',405);
  const headers=request.headers?.()??{};
  const owner=request.delayedEvent?.owner??previewAccountId(state,headers);
  if((commandOperations.includes(action)||spinRequest)&&!owner)reject('AUTH_REQUIRED',401);
  const commandKey=readCommandKey(headers);
  if(action==='claim'||action==='spin'){
    if(!commandKey)reject('IDEMPOTENCY_KEY_REQUIRED',422);
    if(commandKey.length>128)reject('IDEMPOTENCY_KEY_INVALID',422);
  }
  if(list)return {events:events.filter(([,kind])=>kind!=='wheel'||!wheelClosed).map(entry=>project(entry,locale,state,now,owner).event),serverTimeUtc:date(now),source:'nx_event + nx_user_event'};

  const {code,rules,event,eligible}=project(entry,locale,state,now,owner);
  const record=scene(state,now),id=event.eventCode,ongoing=event.state==='ongoing';
  if(action==='detail'){
    const promo=ongoing&&rules.promotionActivityId?promotion(rules.promotionActivityId):null;
    const ready=promo?.state==='ACTIVE'&&promo.eligibility==='ESTIMATE_ELIGIBLE';
    let eligibilityReason='IN_PROGRESS';
    if(event.userStatus==='CLAIMABLE')eligibilityReason='READY';
    else if(event.userStatus==='CLAIMED')eligibilityReason='CLAIMED';
    else if(!ongoing)eligibilityReason=event.state==='upcoming'?'NOT_STARTED':'ENDED';
    else if(rules.voucherId)eligibilityReason='VOUCHER_UNAVAILABLE';
    else if(!eligible)eligibilityReason='NOT_ELIGIBLE';
    else if(ready)eligibilityReason='READY';
    const voucher=ongoing&&rules.voucherId?{voucherId:rules.voucherId,percent:null,applicableSkus:[],grantStatus:'UNCLAIMED',
      claimable:false,usable:false,singleSkuOnly:true,singleUse:true,claimSurface:'store'}:null;
    const claimKeys=event.state!=='upcoming'&&(promo||voucher||code==='invite'&&event.progressValue<rules.targetInvites)?[]:['ONCE'];
    const terms=wheel
      ? localized(locale,'每天可免费抽奖一次。','One free spin per day.','Mỗi ngày được quay miễn phí một lần.')
      : localized(locale,'完成对应活动条件即可领取；每个账号限领一次。','Complete the activity goals. One reward per account.','Hoàn thành mục tiêu. Mỗi tài khoản nhận một lần.');
    return {event,rules:code==='weekend'?rules:{...rules,description:event.subtitle,terms},enabled:true,eligible,eligibilityReason,
      progressValue:event.progressValue,targetValue:event.targetValue,rewards:rewards(rules),results:[],myRewardAmount:null,
      userStatus:event.userStatus,claimKeys,voucher,reminderSubscribed:remindersFor(record,owner).includes(code)};
  }
  if(commandOperations.includes(action))return recordEventCommand(record,eventCommandReceiptKey(owner,id,action,commandKey),action,request.delayedEvent?.receipt,()=>{
    if(action==='join'){
      if(!ongoing)reject('EVENT_NOT_OPEN');
      addFor(record.joinedByOwner,owner,code);
      return {eventId:id,status:'JOINED'};
    }
    if(action==='reminder'){
      if(event.state!=='upcoming')reject('EVENT_REMINDER_NOT_AVAILABLE');
      addFor(record.remindersByOwner,owner,code);
      return {eventId:id,status:'SUBSCRIBED'};
    }
    const previous=claimsForOwner(record,owner)?.[code];
    if(commandKey&&previous?.key===commandKey)return previous.result;
    if(event.state==='upcoming')reject('EVENT_NOT_OPEN');
    if(previous)reject('EVENT_ALREADY_CLAIMED');
    if(event.userStatus!=='CLAIMABLE')reject('EVENT_NOT_CLAIMABLE');
    if(code==='invite'){
      const {slotsUsed,slotCap}=fleet(owner);
      if(slotsUsed+rules.giftQuantity>slotCap)reject('H4_EVENT_DEVICE_CAPACITY_UNAVAILABLE');
      if(!hasGiftStock(products.find(product=>product.id===rules.giftProductNo),rules))reject('H4_EVENT_GIFT_STOCK_UNAVAILABLE');
    }
    return award(state,code,now,owner,commandKey);
  });
  const serverDate=date(now).slice(0,10),nextResetAtUtc=date(Date.parse(serverDate)+day);
  const spins=demoH4Spins(state,owner);
  const previous=action==='spin'&&spins.find(spin=>spin.key===commandKey);
  if(previous){
    if(previous.result.spinDate!==serverDate)reject('IDEMPOTENCY_KEY_CONFLICT');
    return previous.result;
  }
  if(wheelClosed)reject('WHEEL_EVENT_NOT_OPEN');
  const freeAvailable=ongoing&&!spins.some(({result})=>result.spinDate===serverDate&&result.sourceType==='DAILY');
  const bonusTickets=ongoing?Math.max(0,spinTickets-spins.filter(({result})=>result.sourceType==='BONUS').length):0;
  if(action==='spin/state'){
    if(event.state==='upcoming')reject('WHEEL_EVENT_NOT_OPEN');
    return {eventCode:id,eventId:id,ended:!ongoing,serverDate,nextResetAtUtc,freeAvailable,bonusTickets,
      availableSpins:Number(freeAvailable)+bonusTickets,segments:ongoing?wheelSegments:[],
      history:spins.slice(0,20).map(({result,at})=>({...result,awardedAt:date(at)})),
      source:'nx_growth_wheel_tier + nx_growth_spin_ticket + nx_growth_wheel_spin',sourceEnvironment:'PRODUCTION'};
  }
  if(!ongoing)reject('WHEEL_EVENT_NOT_OPEN');
  if(!freeAvailable&&!bonusTickets)reject('WHEEL_DAILY_LIMIT_REACHED');
  // Prize inventory and the daily outflow cap are shared across all accounts.
  const result=wheelAward(now,freeAvailable?'DAILY':'BONUS',record.spins);
  record.spins.unshift({owner,key:commandKey,result,at:now});
  return result;
}
