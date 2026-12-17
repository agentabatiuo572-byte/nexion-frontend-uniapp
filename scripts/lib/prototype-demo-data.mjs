import { strongReminderScenes } from './strong-reminder-preview-fixture.mjs';
import { createHash } from 'node:crypto';
import { demoAccountId, demoPurchasingAccountId, demoReferralBuyer, previewAccountId, previewSelectedAccountId } from './prototype-demo-identity.mjs';
import { trialReceiptOptions } from './trial-lifecycle-preview-fixture.mjs';
import { derivedRegisteredUsers } from '../../src/lib/platform-stats.ts';
import { quoteBundleAmountUsdt } from '../../src/api/bundle-quote.ts';
import { computeDemo, demoComputeFacts } from "./prototype-demo-compute.mjs";
import { demoPaymentScenario } from './prototype-demo-payment-mode.mjs';
// Local presentation data. This module is never imported into src or an App build.
// Monetary amounts, hardware specifications and identities below are illustrative.
import { fixture as reviewFixture, previewCapacity, previewDefaultTrialName, previewDefaultTrialSku, previewDeviceProduct, previewDoTheMath, previewInterfaceLanguages, previewActiveJobsBase, previewHomeDisplay, previewHomeDisplaySample } from './design-review-fixture.mjs';
import { claimDemoDayOne, demoDayOneSnapshot } from './prototype-demo-day-one.mjs';
import { secondaryDemo } from './prototype-demo-secondary.mjs';
import { withDemoShareChannels } from './prototype-demo-share.mjs';
import { demoLongLearningBill, learningDemo } from './prototype-demo-learning.mjs';
import { financeDemo } from './prototype-demo-finance.mjs';
import { withdrawRecoveryOptions } from './prototype-demo-withdraw-recovery.mjs';
import { demoV1SelfComputePoints, rankPolicyDemo } from './prototype-demo-rank-policy.mjs';
import { rankCoolingOptions, rankDeviceLevel2Options, rankPresetDefaults, rankPresetOptions, rankPresetResponse, rankPresetSelfOrderPoints, rankPresetTeamMembers, rankPriorOptions, rankReviewOptions, rankSalaryClaimOptions, rankSalaryOptions, usesRankPreset } from './prototype-demo-rank-presets.mjs';
import { teamGuidesDemo } from './prototype-demo-team-guides.mjs';
import { auxiliaryDemo, demoCurrentTaskSample, recordDemoTaskCancellation } from './prototype-demo-auxiliary.mjs';
import { ambassadorDemo } from './prototype-demo-ambassador.mjs';
import { supportDemo } from './prototype-demo-support.mjs';
import { importantNoticeRows, importantNoticeScenes } from './important-notice-preview-fixture.mjs';
import { stakingDemo } from './prototype-demo-staking.mjs';
import { demoEarningBillRefs, demoEarningCredits, demoNotificationPage, demoNotifications, demoReceiptTodayByDevice, demoWithEarningReceiptTasks } from './prototype-demo-notifications.mjs';
import { accountDemo, accountDeletionWallet, demoCatalogLanguage } from './prototype-demo-account.mjs';
import { demoRegistrationSponsor } from './prototype-demo-auth.mjs';
import { bankDemo } from './prototype-demo-bank.mjs';
import { contentOptions, demoHasLongBillRefs } from './prototype-demo-long-content.mjs';
import { riskDemo } from './prototype-demo-risk.mjs';
import { trialDemo, trialPurchaseOptionSku } from './prototype-demo-trial.mjs';
import { demoBinaryLegMembers, demoH4Account, demoH4CheckInBonus, demoH4EventResponse, demoH4Gift, demoH4GiftQuantity, demoH4PromotionWindow, demoH4Savers, demoH4Spins, demoH4TeamMembers, demoTeamBusinessDate, demoTeamNetworkMembers, wheelVoucherId } from './prototype-demo-events.mjs';
import { demoBadgeScenes, demoCommissionGroups, demoStreakMilestones, demoReferralLedger, demoHasOpeningMilestone, demoSettledTasks, demoStreakFacts, demoTaskPeriods, demoWalletBills, demoWalletBillList, demoWalletBillSummary, demoWalletNex, demoWalletUsdt, initializeDemoWalletCheckpoint, postDemoActivityRewards, postDemoWalletEntries, demoCreditedDeposit, releaseDemoWalletGift } from './prototype-demo-wallet.mjs';
import { authDemoDefaults, authDemoOptions } from './prototype-demo-auth.mjs';

const authority = {sourceEnvironment:'PRODUCTION',runId:'',serverCanonical:true};
const day = 86400000;
const demoStartedAt = Date.now();
const promotionEndsAt = new Date(demoStartedAt + 6 * day - 19 * 60000).toISOString();
const endedPromotionEndsAt = new Date(demoStartedAt - day).toISOString();
const localized = (locale,zh,en,vi) => locale === 'zh' ? zh : locale === 'vi' ? vi : en;
const refuse=message=>{const error=new Error(message);error.status=409;throw error;};
const retiredVoucherSku='stellarbox-retired';
function demoVoucherGrant(state,voucherId,now,owner){
  if(state.dataState==='empty')return null;
  if(voucherId==='V-DESIGN'){
    if(state.voucherScopeState==='claimed-expired'){
      const at=state.previewFactsAt??now;
      return {grantId:'DEMO-GRANT',grantStatus:'EXPIRED',startAt:at-3*day,claimedAt:at-2*day,endAt:at-day};
    }
    if(state.voucherUsed||!(state.voucherClaimed||['claimed','grace'].includes(state.benefitState)))return null;
    return {grantId:'DEMO-GRANT',claimedAt:now-day,grantStatus:'AVAILABLE',amountUsd:50,minPurchaseUsd:0,maxDiscountUsd:50};
  }
  if(voucherId!==wheelVoucherId)return null;
  const wins=demoH4Spins(state,owner).filter(({result})=>result.rewardType==='COUPON');
  const grants=wins.map(({result,at})=>{
    const usedOrder=state.createdOrders?.find(order=>order.voucherRedemption?.grantId===result.spinId);
    return {grantId:result.spinId,claimedAt:at,grantStatus:usedOrder?'USED':'AVAILABLE',usedOrderNo:usedOrder?.orderNo??null,
      amountUsd:result.rewardAmount,minPurchaseUsd:50,maxDiscountUsd:50};
  });
  return grants.find(grant=>grant.grantStatus==='AVAILABLE')??grants[0]??null;
}

function demoVoucherRedemption(state,voucherId,lines,subtotal,now,owner){
  if(!voucherId)return null;
  if(lines.length!==1)refuse('BUNDLE_VOUCHER_UNSUPPORTED');
  if(voucherId==='V-DESIGN'&&state.voucherScopeState==='single-unnamed'&&lines[0].productNo!==retiredVoucherSku)
    refuse('VOUCHER_NOT_AVAILABLE_OR_NOT_APPLICABLE');
  const grant=demoVoucherGrant(state,voucherId,now,owner);
  if(grant?.grantStatus!=='AVAILABLE'||subtotal<grant.minPurchaseUsd)refuse('VOUCHER_NOT_AVAILABLE_OR_NOT_APPLICABLE');
  return {voucherId,grantId:grant.grantId,status:'REDEEMED',discountUsdt:Math.min(subtotal,grant.amountUsd,grant.maxDiscountUsd)};
}
const bundleDiscountTiers=[{minItems:2,rate:.04},{minItems:3,rate:.07},{minItems:4,rate:.11}];
const bundleRate=count=>bundleDiscountTiers.findLast(tier=>count>=tier.minItems)?.rate??0;
const quoteMoney = value => Number(value).toFixed(6);
const quoteMicros = value => BigInt(Math.round(Number(value) * 1e6));
const moneyFromMicros = value => quoteMoney(Number(value) / 1e6);

export function demoBundlePricing(lineSubtotals) {
  const price = quoteBundleAmountUsdt(lineSubtotals, bundleRate(lineSubtotals.length));
  if (!price) throw new Error('Invalid demo bundle price');
  return price;
}

export function applyDemoQuotePricing(quote, bundleDiscountUsdt, voucherDiscountUsdt = 0) {
  const subtotalMicros = quoteMicros(quote.subtotalUsdt);
  const discountMicros = quoteMicros(bundleDiscountUsdt) + quoteMicros(voucherDiscountUsdt);
  let allocated = 0n;
  quote.discountUsdt = moneyFromMicros(discountMicros);
  quote.amountUsdt = moneyFromMicros(subtotalMicros - discountMicros);
  for (const [index, line] of quote.items.entries()) {
    const lineSubtotal = quoteMicros(line.subtotalUsdt);
    // As in the quote service, the last line receives the residual micros.
    const part = index === quote.items.length - 1 ? discountMicros - allocated : discountMicros * lineSubtotal / subtotalMicros;
    line.discountUsdt = moneyFromMicros(part);
    line.payableUsdt = moneyFromMicros(lineSubtotal - part);
    allocated += part;
  }
}

export function applyDemoPromotionDiscounts(quote) {
  // Keep a campaign discount already applied to the quote and add line discounts from its rewards.
  quote.promotionDiscountUsdt ??= quoteMoney(0);
  for (const entry of quote.expectedRewards.filter(row => row.reward.type === 'DISCOUNT_USDT')) {
    const line = quote.items.find(row => row.lineId === entry.lineId);
    const discount = quoteMicros(entry.reward.amount) * BigInt(entry.groups);
    if (discount > quoteMicros(line.payableUsdt)) refuse('PROMOTION_DISCOUNT_EXCEEDS_LINE_AMOUNT');
    Object.assign(line, {
      promotionDiscountUsdt: moneyFromMicros(quoteMicros(line.promotionDiscountUsdt ?? 0) + discount),
      discountUsdt: moneyFromMicros(quoteMicros(line.discountUsdt) + discount),
      payableUsdt: moneyFromMicros(quoteMicros(line.payableUsdt) - discount),
    });
    Object.assign(quote, {
      promotionDiscountUsdt: moneyFromMicros(quoteMicros(quote.promotionDiscountUsdt) + discount),
      discountUsdt: moneyFromMicros(quoteMicros(quote.discountUsdt) + discount),
      amountUsdt: moneyFromMicros(quoteMicros(quote.amountUsdt) - discount),
    });
  }
  if (Number(quote.promotionDiscountUsdt) > 0 && Number(quote.amountUsdt) <= 0) refuse('PROMOTION_DISCOUNT_REQUIRES_PAYMENT');
}

const demoMilestoneClaimed=(state,id)=>{
  const owner=previewSelectedAccountId(state);
  if(state.milestoneClaimReceipts?.some(({result,wheelOwner})=>result?.milestoneId===id&&(!wheelOwner||wheelOwner===owner)))return true;
  if(demoStreakMilestones[id-1]?.[1]==='SPIN'&&owner!==demoPurchasingAccountId(state))return false;
  return id===1&&demoHasOpeningMilestone(state)||state.milestoneClaims?.includes(id)
    ||state.walletMovements?.some(row=>row.bizType==='DAILY_MILESTONE'&&row.bizNo===`DAILY-MS:900001:${id}`);
};
// Reconciliation can leave an unissued reward in manual review after a refund hold has been released.
export const demoDefaults = {contentState:'normal',depositFeeState:'zero',withdrawReviewState:'default',withdrawQuoteState:'normal',payoutAddressReadState:'normal',interfaceLanguagesState:'all',accountDeletionState:'follow',trialQuoteState:'default',computeState:'app',checkoutState:'ordinary',powerUpState:'default',withdrawLimitState:'open',topupChannels:'all',scopeState:'normal',promoState:'normal',promoEdgeState:'normal',downloadState:'unavailable',stakingOpenState:'readonly',...authDemoDefaults,paymentState:'delivered',topupState:'form',bankTopupReadbackState:'confirming',orderTopupState:'off',withdrawNetworksState:'bep20-erc20',withdrawRecoveryState:'off',trialState:'follow',trialNameState:'default',trialReadState:'normal',realtimeState:'online',messageSendState:'normal',messageState:'normal',notificationPageState:'normal',messageReadState:'normal',supportReadbackState:'missing',machineImageState:'normal',catalogState:'available',quotaState:'unconfigured',taskState:'account',weekEndState:'normal',dayOneTargetState:'open',eventState:'mixed',wheelState:'closed',raffleState:'normal',pairingState:'pending',benefitState:'available',voucherScopeState:'all',dataState:'normal',trustSectionsState:'all',stakingState:'delisted',bankState:'pending',bankLimitsState:'normal',bankAvailabilityState:'normal',billRefsState:'normal',riskState:'accepted',streakState:'normal',ambassadorState:'none',ambassadorIoState:'normal',ambassadorRank:'follow',promotionEligibility:'eligible',promotionBuyer:'returning',repurchaseState:'follow',promotionTiming:'live',promotionRewardType:'reward',promotionRewardState:'CANCELLED',sessionState:'signed-in',jobsBaseState:'published',homeDisplayState:'growth',globeShareState:'nodes',deviceTaskSampleState:'default',slotReplacementState:'none',highestRank:false,checkedIn:false,offers:true,messages:true,promotions:true,completed:[],read:false,...rankPresetDefaults};
Object.assign(demoDefaults,{
  messageCenterState:'normal',
  genesisShowcaseState:'hidden',
  genesisHolderAccount:null,
  strongReminderState:'none',
  importantNoticeState:'none',
  inviteCodeRequiredState:'legacy',
  welcomeGiftState:'not-found',
  referralRewardConfigState:'legacy',
  walletGiftHoldState:null,
  trialPurchaseListState:'only-trial',trialPurchaseOptionTarget:'rack-p1',trialPurchaseOptionState:'normal',
  trialPurchaseReadState:'normal',trialPurchasePriceState:'normal',trialOriginalPurchaseState:'none',trialPurchaseWindow:'follow',
  trialDefaultDiscountState:'initial',trialDeviceDiscountState:'initial',
  trialStartReceiptState:'normal',trialCancelReceiptState:'normal',purchaseCreateReceiptState:'normal',
  purchaseTopupState:'off',
});
export const demoOptions = {
  genesisShowcaseState:[['hidden','隐藏'],['teaser','预告（市场未开放）'],['open','开放']],
  strongReminderState: strongReminderScenes,
  importantNoticeState: importantNoticeScenes,
  inviteCodeRequiredState: [['legacy','字段未交付'], ['off','邀请码选填'], ['on','邀请码必填'], ['stale','配置选填 · 建号要求邀请码']],
  accountDeletionState:[['follow','跟随原场景'],['usdt','注销·USDT 余额'],['nex','注销·UVT 余额'],['locked','注销·锁定金额'],['withdrawal','注销·提现处理中'],['clear','注销·零余额无历史'],['history','注销·有历史（CONFIRMED 提现／CREDITED 充值，完成注销目前被 BUG-409 拦下）'],['blocked-funds','注销受阻·资金或订单未结清'],['blocked-unavailable','注销受阻·当时无法核实财务状态'],['blocked-unknown','注销受阻·未知原因'],['blocked-operator','注销受阻·运营拒绝'],['read-error','注销·余额读取失败'],['withdrawal-error','注销·提现读取失败']],
  scopeState:[['normal','常规网页业务'],['mixed','隐藏手机占槽 / 手机商品任务 / 质押增益 / 置换来源含手机'],['review','范围复核：Mobile 硬件 / SHARE / iPhone15 / 手机号任务']],
  promoState:[['normal','常规促销（无类型）'],['hardware','Mobile GPU Server（DEVICE）'],['server','Mobile GPU Server（后端原始 SERVER）'],['share','Mobile Cloud Share（SHARE）'],['phone','iphone15（DEVICE 手机 SKU · 首页横幅与购机活动）'],['phone-gift','手机赠品：买 S1 送 iphone15 / 邀请礼送 iphone15 / 组合礼 S1 规则送 iphone15']],
  promoEdgeState:[['normal','常规'],['referral-progress-error','推荐活动进度读取失败（配合手机赠品）'],['exclusive-voucher','自动选中的手机赠品活动立减 100 · 不与代金券叠加（配合手机赠品）']],
  downloadState:[['unavailable','下载入口未发布'],['published','iOS / Android / 官网入口（示例链接）']],
  ...authDemoOptions,
  checkoutState:[['ordinary','普通结算'],['replace','容量已满·需选择替换'],['capacity-error','容量读取失败']],
  // B157: trial conversion, trade-in and keep-old-device purchases send USDT through a wallet top-up (policy purchaseUsdtRoutes).
  purchaseTopupState:[['off','路由关闭（照旧建外部付款单）'],['on','试用转购／以旧换新／保留旧机 USDT 走充值'],['stale','路由打开 · 报价先返回一次 PURCHASE_USDT_USE_TOPUP'],['create-409','报价照常 · 建单返回一次 PURCHASE_USDT_USE_TOPUP']],
  powerUpState:[['default','默认连签增益'],['staking','含质押活动入口（/wallet/staking）'],['ready','连签徽章 · 18 天，第二枚可激活'],['first','连签徽章 · 0 天，都未解锁'],['near','连签徽章 · 6 天，第一枚差 1 天'],['two-ready','连签徽章 · 15 天，两枚可激活'],['all','连签徽章 · 32 天，全部激活'],['rebuilt','连签徽章 · 断签后重签 2 天'],['pending','连签徽章 · 18 天，一档状态待核实'],['single','连签徽章 · 只开一档'],['failed','连签徽章 · 18 天，激活会失败']],
  withdrawLimitState:[['open','今日仍可提现'],['used','今日提现次数已用完（1 / 1）']],
  topupChannels:[['all','充值通道均启用'],['bank-off','充值银行未配置'],['erc20-off','充值 ERC20 未配置'],['usdt-off','充值 USDT 未配置']],
  computeState:[['app','App 默认（v1 任务）'],['cycles','服务端周期 v3'],['running','v2 运行中'],['queued','v2 排队'],['verifying','v2 核验'],['recovering','v2 恢复'],['pending','v2 待结算'],['blocked','v2 结算受阻'],['failed','v2 失败'],['cancelled','v2 已取消']],
  trialQuoteState:[['default','默认报价'],['historical-cap','旧领取单 · 上限 50（配合试用中/宽限期）'],['excess-offset','价款封顶抵扣·无需支付（配合到期·抵扣有效）'],['precision','六位小数报价'],['half-cent','半分报价 · 确认金额保留两位'],['sub-half-cent','试用设备 · 抵后应付 0.004000（配合试用中）'],['sub-cent','试用设备 · 抵后应付 0.008000（配合试用中）'],['sub-cent-crossing','试用设备 · 累计抵扣跨过一分'],['cloud-share-half-cent','Cloud Share · 抵后应付 0.575000'],['precision-repriced','六位报价变更 · 确认金额仍 342.12'],['capped','领取层依据行 · 抵扣上限 20']],
  trialState:[['follow','跟随福利场景'],['unconfigured','试用商品未配置'],['available','试用未领取'],['active','试用中'],['final-day','试用最后12小时'],['grace','试用到期·抵扣有效'],['grace-ending','抵扣期剩余 45 秒'],['ended','试用及抵扣已结束'],['eligible-again','冷却结束·可重新领取'],['converted','已转购'],['refunded','已转购·已退款'],['claim-error','首次激活失败·可重试'],['capacity-full','队列已满']],
  trialNameState:[['default','默认名称'],['long','超长设备名']],
  trialReadState:[['normal','正常读取'],['slow','试用状态 · 延迟返回原快照'],['error','试用读取失败'],['user-not-found','试用读取 · 用户不存在']],
  trialStartReceiptState:[...trialReceiptOptions,['rejected-unknown','通用拒绝（未知原因）＋资格重读']],
  trialCancelReceiptState:trialReceiptOptions,
  purchaseCreateReceiptState:[['normal','正常建单'],['processing','原建单请求处理中（稍后出单）']],
  trialPurchaseListState:[['only-trial','仅试用设备'],['two','2 款 · 含 Rack P1'],['five','5 款 · 含 Cloud Share'],['device-discounts','5 款 · 按设备优惠（S1、Cloud Share 售价 200）']],
  trialDefaultDiscountState:[['initial','15% · 上限 50 · 立减 10'],['repriced','17.5% · 上限 50 · 立减 5']],
  trialDeviceDiscountState:[['initial','折扣 20% · 上限 400 · 立减 30'],['repriced','折扣改为 5% · 上限 400 · 立减 30'],['discount-follows','折扣跟随默认 · 立减 30'],['early-follows','折扣 20% · 上限 400 · 立减跟随默认']],
  trialPurchaseOptionTarget:[['rack-p1','UVELRack P1'],['trial-device','本人试用设备']],
  trialPurchaseOptionState:[['normal','正常'],['sold-out','缺货'],['quota-exhausted','名额用完'],['quota-requirements','硬件名额条件不足'],['ineligible','商品购买条件不满足'],['quote-error','单款报价失败'],['unlisted','下架'],['image-missing','清单未返回图片']],
  trialPurchaseReadState:[['normal','正常读取'],['loading','清单慢速读取'],['error','清单读取失败'],['unsupported','后端未支持（404）']],
  trialPurchasePriceState:[['normal','正常价格'],['trial-up','试用设备商城价上涨'],['trial-down','试用设备商城价下调'],['extra-up','Rack P1 涨价']],
  trialOriginalPurchaseState:[['none','无原购买'],['external','试用设备 · 外部待支付'],['external-expired','试用设备 · 过期仍确认中（先从页面发起外部付款再切）'],['external-unpaid-terminal','试用设备 · 未付款终结（先从页面发起外部付款再切）'],['external-late','试用设备 · 迟付允许重选（先从页面发起外部付款再切）'],['external-late-unmarked','试用设备 · 迟付仍进行中（先从页面发起外部付款再切）'],['balance-processing','Rack P1 · 余额结果确认中'],['balance-ready','Rack P1 · 余额已受理可继续'],['balance-resumable','下一次余额提交不送达'],['balance-hold-next','下一次余额提交已受理 · 丢响应'],['legacy-balance-refused','旧版余额提交 · 名额拒绝，仅按原提交号查回'],['balance-settled','原余额付款出结果'],['external-quote-conflict','下次试用外部报价遇到 Rack P1 原提交']],
  trialPurchaseWindow:[['follow','按领取单时间'],['grace','可抵扣期']],
  realtimeState:[['online','客服在线'],['offline','客服离线'],['reconnecting','正在恢复连接']],
  messageSendState:[['normal','正常确认'],['delayed','发送延迟（约 2 秒）'],['failed','确认失败（未发送）'],['unknown','结果待确认（自动按原键核对）'],['timeout','确认超时（15 秒转待确认）']],
  messageState:[['normal','普通会话 · 1条未读'],['receipts','双向回执样例'],['history','三页历史与图文消息'],['timeline','时间分组 · 24小时间隔'],['incoming','追加客服消息（原页刷新）'],['long-count','长未读计数 · 1298'],['author-photo','客服带本人头像'],['recommendations','商品与链接推荐'],['agent-switch','客服已切换提示（有名字/无名字）'],['welcome-unassigned','刚注册 · 未分配客服 · 欢迎语未读'],['welcome-unassigned-cleared','未分配客服 · 欢迎会话已清空'],['welcome-assigned','刚注册 · 已有专属客服 · 欢迎语未读'],['unassigned-link','未分配客服会话（待分配）＋ 无正文链接（打开链接）'],['read','会话全部已读'],['transferred','已转接 · 只读旧会话待核对'],['transferred-restart','已转接 · 无当前会话 · 重新发起']],
  notificationPageState:[['normal','普通列表'],['paginated','正常分页'],['error','下一页失败'],['head-error','通知首页读取失败']],
  messageReadState:[['normal','正常'],['failed','客服会话已读失败']],
  messageCenterState:[
    ['normal','正常'],['support-head-error','客服单侧首读失败'],['notification-denied','通知读取拒绝'],
    ['support-denied','客服读取拒绝'],['cold-cooldown','整页读取冷却 · 429'],
    ['advisor-unavailable','专属客服入口未开放 · 无会话'],['protected-unread','不可删的未读通知'],
    ['support-unread-unknown','已加载客服行 · 未读数未知'],['clear-failed','清除未读 · 两侧均失败'],
  ],
  supportReadbackState:[['missing','查无原命令（404）'],['sent','原命令已发出'],['cleared','原命令已发出 · 历史已清空'],['rejected','明确没发出（REJECTED）']],
  machineImageState:[['normal','原活动机型'],['banner','后台自定义活动海报'],['missing-main','主购缺图（赠品保持原位）'],['missing','目录未发布图片'],['broken','图片加载失败']],
  quotaState:[['unconfigured','无启用档'],['pending','待审'],['approved','已批准'],['catalog-error','档位商品不可用']],
  catalogState:[['phased','完整目录（含即将上线）'],['sku-series','S1 系列多件商品（含一件规格不全）'],['available','全部 SKU 可购'],['soldout','S1 E1 名额售罄'],['outofstock','S1 实物缺货'],['restricted','购买条件未满足'],['trial-h2-switched','试用机型已从 S1 切换到 Pro'],['trial-h2-yield-updated','S1 日收益已更新']],
  taskState:[['account','按演示账号注册时间'],['pending','任务进行中'],['complete','全部完成·待领取'],['claimed','奖励已领取'],['expired','任务已过期'],['expired-long','首日任务长名称 · 已过期不可领'],['route-unparseable','路由无法解析'],['actionable-long','可前往的长名称'],['empty','暂无任务'],['legacy','任务信息待补全'],['lite-filtered','冻结组：网页已完成 / 手机未完成'],['web-complete','纯网页冻结组：全部完成']],
  weekEndState:[['normal','本周照常'],['ending','本周 1 分钟后结束（到点后两档未领任务一起移除）']],
  dayOneTargetState:[['open','开放'],['closed','「查看另一件设备」目标不在目录（需商城商品选 S1 系列）']],
  wheelState:[['closed','未开放'],['open','开放八档奖池']],
  eventState:[['mixed','全部活动状态'],['available','可参与'],['joined','已参与'],['claimable','奖励待领取'],['claimed','奖励已领取'],['upcoming','即将开始'],['ended','已结束'],['empty','暂无活动']],
  raffleState:[['normal','正常开奖'],['small-usdt','微额 USDT 奖励'],['upcoming','1 分钟后开始'],['ending','1 分钟后截止'],['ended','已截止待开奖']],
  pairingState:[['pending','等待连接'],['connected','配对完成'],['expired','配对已过期']],
  benefitState:[['available','福利待领取'],['claimed','券已领取·试用中'],['grace','试用待抵扣'],['finished','福利已使用']],
  voucherScopeState:[['all','全场设备可用'],['single-unnamed','单品券 · 商品已不在目录（无名称）'],['multiple','多件限定券'],['claimed-expired','已领未使用 · 已过期']],
  dataState:[['normal','正常数据'],['empty','空数据'],['loading','慢速加载（5 秒）'],['error','加载失败']],
  trustSectionsState:[['all','信任资料 · 六个版块'],['missing-narrative','信任资料 · 缺 UVT 说明'],['missing-audits','信任资料 · 缺审计'],['leadership','信任资料 · 仅管理团队'],['none','信任资料 · 无版块']],
  stakingState:[['delisted','功能下架'],['error','质押读取失败（其他正常）']],
  stakingOpenState:[['readonly','只读预览'],['disclosure','开仓拒绝风险确认（HTTP 200 / code 409）'],['unknown','开仓结果未知 / 状态 NOT_FOUND']],
  topupState:[['form','银行卡充值 · 填写金额'],['paying','银行卡充值 · 付款中'],['rejected','银行卡充值 · 付款单未生成'],['create-rejected','银行卡充值 · 生成付款单被明确拒绝'],['create-unknown','银行卡充值 · 生成结果未知'],['credited','银行卡充值 · 已到账'],['expired','银行卡充值 · 付款单已过期（2 秒后到期）']],
  bankTopupReadbackState:[['confirming','继续确认'],['created','已生成付款单（同键）'],['credited','已到账（同键）'],['rejected','未生成付款单（同键）'],['expired','付款单已过期（同键）'],['legacy','旧列表（不返回原键）']],
  // Order top-up page scenarios (scripts/lib/prototype-demo-order-topup.mjs).
  orderTopupState:[['off','跟随其他场景'],['disabled','订单 USDT 开关关闭'],['policy-loading','充值策略读取中'],['policy-error','充值策略读取失败'],['erc20-only','只开放 ERC20'],['waiting','为订单充值 · 等待到账'],['partial','为订单充值 · 已到账一部分'],['min-floor','为订单充值 · 还差很少（按最低额建议）'],['covered','为订单充值 · 余额已够'],['zero-voucher','为订单充值 · 零元券'],['debt','为订单充值 · 余额为负（含欠款）'],['below-min','为订单充值 · 有一笔低于最低额'],['preparing','为订单充值 · 地址准备中'],['paused','为订单充值 · 充值暂停'],['address-error','为订单充值 · 地址读不到'],['order-error','为订单充值 · 订单读不到（503）'],['open-intent','为订单充值 · 有在途银行卡付款'],['open-intent-usdt','为订单充值 · 有在途 USDT（ERC20）付款'],['open-intent-readonly','为订单充值 · 只读原付款单'],['snapshot-error','为订单充值 · 付款单读不到'],['review','为订单充值 · 银行会话需要核对'],['finance-review','为订单充值 · 财务需要核对'],['expired','为订单充值 · 已超时取消'],['closed','为订单充值 · 已关闭（非超时）'],['deadline','为订单充值 · 已到截止、待读回结果'],['missing','为订单充值 · 订单不存在（404）'],['paid','为订单充值 · 已付款'],['paid-unverified','为订单充值 · 已付款无实付凭证'],['provisioning-failed','为订单充值 · 开通失败'],['chargeback','为订单充值 · 付款争议'],['refunded','为订单充值 · 已退款']],
  withdrawRecoveryState:withdrawRecoveryOptions,
  depositFeeState:[['zero','充值手续费 · 0（上线配置）'],['tiny','充值手续费 · 0.005（不足 0.01）'],['half','充值手续费 · 0.5'],['default','充值手续费 · 0.123456（多位小数）']],
  withdrawReviewState:[['default','USDT 提现审核 · 上线默认（每笔都审核）'],['all','USDT 提现审核 · 小额免审线 0（每笔都审核）'],['hold','USDT 提现审核 · 每笔审核 + 合规等待 7 天'],['legacy-fast-pass','USDT 提现审核 · 旧配置（100 USDT 及以下免审）'],['payout-dates','USDT 提现记录 · 周五和周二提交（处理中）']],
  withdrawQuoteState:[['normal','报价不变'],['change-once','UVT 抵扣开启后，首笔提交报价变化（409）'],['net-zero','BEP20 网络确认费等于最低提现额']],
  payoutAddressReadState:[['normal','地址读取正常'],['refresh-error','USDT 提现 · 已读地址后地址读取失败'],['rebind-readback-error','提现地址管理 · 换址确认后回读失败']],
  withdrawNetworksState:[['bep20-erc20','提现网络 · BEP20 和 ERC20'],['bep20','提现网络 · 仅 BEP20'],['erc20','提现网络 · 仅 ERC20'],['closed','提现网络 · 全部关闭']],
  billRefsState:[['normal','账单 · 默认'],['long-refs','账单 · 真实长单号（订单、退款、学习奖励）'],['b84-deposit','账单 · 双网 USDT 精确入账及详情缺失']],
  contentState:contentOptions,
  bankLimitsState:[['normal','银行卡提现额度 · 正常'],['missing','银行卡提现额度 · 读取失败']],
  bankAvailabilityState:[['normal','正常'],['routing-unverified','路由未核实'],['account-unavailable','账户不能提现'],['channel-closed','通道关闭'],['j1-closed','J1 关闭'],
    ['user-selected-unbound','选银行 · 首次绑卡'],['user-selected-required','选银行 · 老绑定待补选'],
    ['user-selected-old-quote','选银行 · 老绑定有未提交报价'],['user-selected-old-order','选银行 · 老绑定有未派发原单'],
    ['user-selected-bound','选银行 · 已绑 Vietcombank']],
  bankState:[['pending','银行提现 · 处理中'],['review','银行提现 · 等待处理'],['held','银行提现 · 核对中'],['settled','银行提现 · 已到账'],['rejected','银行提现 · 已退回']],
  riskState:[['accepted','风险说明 · 已确认'],['unread','风险说明 · 首次阅读']],
  streakState:[['normal','连续签到'],['first','首次签到·连续 0 天'],['broken','断签·可使用复活卡']],
  ambassadorState:[['none','尚未申请'],['draft','进行中 · 待提交材料（M0）'],['review','核验中 · 业务通过、费用待核（M3）'],['partial','核验中 · 已交但缺两项（M1）'],['more-finance','需补材料 · 费用退回、可下调（M6）'],['more-business','需补材料 · 业务退回（M5）'],['passed','两项通过 · 待批准（M7）'],['passed-short','两项通过 · 认可金额不足（M8）'],['passed-precise','两项通过 · 认可金额 2999.999999'],['future','两项通过 · 活动未到（M9）'],['bucket','历史待审缺类别（M10）'],['approved','最近一份已通过（M13）'],['rejected','最近一份未通过（M13）']],
  ambassadorIoState:[['normal','材料读写正常'],['upload-slow','上传慢（每次 4 秒）'],['upload-fail-once','下一次上传失败一次'],['save-reject-once','下一次提交被拒绝一次（422）'],['save-unknown-once','下一次提交结果未知一次（503）'],['save-lands-unknown-once','下一次提交已生效但回复丢失（503）'],['close-on-submit-once','下一次提交时申请已终结（409）'],['late-read-once','下一次材料读取迟到 4 秒（返回旧数据）'],['rereview-finance-once','下一次读取：同版本费用重新通过'],['history-fail-once','下一次申请记录读取失败一次']],
  ambassadorRank:[['follow','跟随“最高等级 V8”开关'],['v5','V5（刚满足资格）']],
  rankPreset:rankPresetOptions,
  rankSalaryState:rankSalaryOptions,
  rankSalaryClaimState:rankSalaryClaimOptions,
  rankReviewState:rankReviewOptions,
  rankPriorState:rankPriorOptions,
  rankCoolingState:rankCoolingOptions,
  rankDeviceLevel2State:rankDeviceLevel2Options,
  repurchaseState:['follow','inside','boundary','outside'].map(value=>[value,value]),
  promotionBuyer:[['returning','购机活动 · 已购账号'],['sponsored-new','购机活动 · 受邀首购买家']],
  promotionEligibility:[['eligible','符合条件'],['sign-in','登录后确认资格'],['ineligible','不符合条件'],['unknown','资格待确认']],
  sessionState:[['signed-in','已登录'],['signed-out','未登录（刷新会话被拒）']],
  promotionTiming:[['live','跟随活动场景'],['starting','切换后 1 分钟开始'],['ending','切换后 1 分钟结束']],
  promotionRewardType:[['reward','首购 / 复购发 UVT'],['discount','首购 / 复购为订单立减'],['gift-discount','购机赠礼为订单立减']],
  promotionRewardState:[['PENDING','待处理'],['READY','待发放'],['ISSUED','已发放'],
    ['RETRYABLE_FAILED','可重试失败'],['CANCELLED','已取消'],['MANUAL_REVIEW','人工审核中']],
  jobsBaseState:[['unpublished','全球作业基数 · 未发布'],['published','全球作业基数 · 已发布 560']],
  homeDisplayState:[['paused','暂停'],['growth','增长']],
  globeShareState:[['nodes','旧格式 · 按节点数分配'],['share','新格式 · 只下发 sharePct'],['invalid','新格式 · 占比合计 90（无效）'],['missing','未下发全球网络展示配置']],
  fleetState:[['normal','默认设备'],['tradein-variant','升级置换 · 持有 S1 Plus'],['phone-history','含 PHONE / MOBILE 账号收益'],['none','暂无设备'],['inventory','含仓库未激活设备'],['decayed','S1 产能递减 · 含未激活 S1 / Share'],['full','槽位已满 6/6'],['reserved','含机位分配中槽位'],['earning-credit','收益到账通知 · 三台设备']],
  paymentState:[['delivered','正常到账（15 秒到账，25 秒开通）'],['funds-confirmed','已收到付款 · 等待开通'],['waiting','一直等待到账'],['read-error','原付款读取失败（503，保留原单）'],['intent-missing','确证没有原付款单（404，结束查询）'],['remote-in-progress','别处发起的进行中付款（本机无记录）'],['urgent','剩余不足 5 分钟'],['expired','超时未到账·订单取消'],['late','宽限结束后到账·订单已取消（示例 001 剩 1 分钟）'],['bank-failed','银行卡付款失败'],['mismatch','金额不符·人工核对'],['delivery-failed','已到账·开通失败'],['bank-off','银行卡未配置'],['erc20-off','后台关闭 ERC20'],['usdt-off','后台关闭 USDT 两个网络'],['low-balance','钱包余额不足（820.64 USDT）'],['reward-clawback-debt','奖励扣回·USDT 欠款（−12.123456）']],
  deviceTaskSampleState:[['default','默认作业样例'],['long','长作业名 · 最近完成 10 条（模拟作业）']],
  // Implies fleetState=full: device 41 (running sample job) waits to be replaced by inventory UVELBox Pro 47.
  slotReplacementState:[['none','无替换'],['pending','替换等待中 · 槽位已满']],
  interfaceLanguagesState:[['all','9 种全开'],['default','后端默认八种（不含中文）'],['en-only','只开英文']],
};
const skuDefinitions = [
  // Per-unit monthly USDT estimates; daily values are projections of these amounts.
  [previewDefaultTrialSku,previewDefaultTrialName,'Entry',1299,186,3,'4 × RTX 4090','96 GB',1200],
  ['stellarbox-pro','UVELBox Pro','Pro',4999,672,12,'8 × RTX 4090','192 GB',2400],
  ['stellarbox-pro-v2','UVELBox Pro v2','Pro',5999,858,18,'8 × RTX 5090','256 GB',2200],
  ['stellarrack-p1','UVELRack P1','Flagship',12999,1350,30,'8 × A100','640 GB',3200],
  ['stellarrack-p2','UVELRack P2','Flagship',19999,2250,50,'8 × H100','1,024 GB',4000],
  ['cloud-share','Cloud Share','Share',19.9,18,3,'Distributed','—',0],
];
const demoSeriesCodes = ['S1','PRO','PRO_V2','RACK_P1','RACK_P2','CLOUD_SHARE'];
const demoS1VariantNo = 'e-s1-002';
const demoTradeinSourceNo = 'e-s1-003';
const demoSpecsIncompleteNo = 'e-s1-004';
const demoTradeinTargetNo = 'p-pro-002';
const demoCatalogBadges = [
  {badge:'Recommended',badgeKind:'recommended'},
  {badge:'Best seller',badgeKind:'bestSeller'},
  {badge:'Trending',badgeKind:'trending'},
  {badge:'Upgrade pick',badgeKind:'upgradePick'},
  {badge:'Flagship',badgeKind:'flagship'},
  {badge:'Low barrier',badgeKind:'lowBarrier'},
];
// LC2 catalog seed in skuDefinitions order. Java projects hashrate as plain decimal text.
const demoHashRates = ['22.1','82.6','104.8','330.4','838.4','0'];
const demoPromotionGift={orderNo:'DEMO-ORDER-004',activityId:'demo-promo-0',obligationId:'demo-reward-3',productNo:'stellarbox-s1',quantity:1};
const catalogTaglineTranslations = {
  'stellarbox-pro': { zh:'全托管设备', vi:'Thiết bị vận hành trọn gói' },
};
const catalogTaglineFallbacks = {
  'Fully managed device': {zh:'全托管设备',ru:'Устройство с полным обслуживанием'},
};
// The paid order keeps the gift terms of its published version even after the live offer changes.
function promotionDeviceReward(giftName) {
  return {rewardRuleId:'review-gift',beneficiaryRole:'BUYER',type:'DEVICE',giftProductNo:demoPromotionGift.productNo,
    quantity:demoPromotionGift.quantity,disclosure:{
      title:{zh:'设备赠礼',en:'Device gift',vi:'Quà thiết bị'},deviceName:giftName,
      benefitDescription:{zh:'送 '+giftName+' 1 份',en:'Get 1 '+giftName,vi:'Tặng 1 '+giftName},
      terms:{zh:'订单付款完成后，赠品发放到你的设备仓库。',en:'Once the order is paid, the gift is added to your device inventory.',vi:'Sau khi đơn hàng được thanh toán, quà tặng sẽ vào kho thiết bị của bạn.'},
      refundTerms:{zh:'整单退款时，赠品随订单一并撤销。',en:'If the whole order is refunded, the gift is withdrawn with it.',vi:'Khi hoàn tiền toàn bộ đơn hàng, quà tặng sẽ bị thu hồi cùng đơn.'},
      deviceRights:{activationMode:'AUTO',effectiveOn:'ISSUED',durationDays:null,taskEnabled:true,countsAsDeviceHolding:true,
        countsForRank:false,transferable:false,exchangeable:false,revocationMode:'MANUAL_IF_USED'}}};
}
const demoBandPct = 10;
// Monthly USDT is configured in cents and this fixture uses whole percentages.
function demoDailyUsdt(monthlyTarget, percent = 100) {
  const cents = Math.round(monthlyTarget * 100);
  return Math.round(cents * percent * 100 / 30) / 1e6;
}

export function demoProducts(state,origin='http://127.0.0.1:5190') {
  const trialSku=state.trialRow?.claimConfig?.trialProductId??(state.catalogState==='trial-h2-switched'?'stellarbox-pro':previewDefaultTrialSku);
  const optionTarget=trialPurchaseOptionSku(state);
  const inventory=(id,index,share)=>{
    const bought=(state.createdOrders??[]).filter(order=>(order.inventoryUsedAt??order.quotaUsedAt)!=null&&demoPaidPurchase(order))
      .flatMap(order=>order.lineItems).filter(line=>line.sku===id).reduce((sum,line)=>sum+line.quantity,0);
    const outOfStock=(id===optionTarget&&state.trialPurchaseOptionState==='sold-out')||state.outOfStockProductNo===id||(state.catalogState==='outofstock'&&id==='stellarbox-s1');
    const stock=share?null:outOfStock?0:
      Math.max(0,60-index*7-demoH4GiftQuantity(state,id)-bought);
    return {stock,sold:42+index*13+bought,purchaseBlocked:stock===0,purchaseBlockedReason:stock===0?'PRODUCT_OUT_OF_STOCK':null};
  };
  const definitions = [...skuDefinitions];
  if (state.catalogState === 'sku-series') definitions.push(
    [demoS1VariantNo,'UVELBox S1 96 GB','Entry',999,150,2,'4 × RTX 4090','96 GB',1200],
    [demoSpecsIncompleteNo,'UVELBox S1 Compact','Entry',1199,165,2,null,'64 GB',1000],
  );
  if (state.fleetState === 'tradein-variant') definitions.push(
    [demoTradeinSourceNo,'UVELBox S1 Plus','Entry',1599,210,4,'4 × RTX 4090','96 GB',1200],
    [demoTradeinTargetNo,'UVELBox Pro Plus','Pro',5499,720,14,'8 × RTX 4090','192 GB',2400],
  );
  const products=definitions.map(([id,name,tier,listPrice,monthlyTarget,dailyEarnNEX,gpu,vram,watts],index)=>{
    const monthlyEstimateUsdt=id===previewDefaultTrialSku&&state.catalogState==='trial-h2-yield-updated'?225:monthlyTarget;
    const discountSamplePrice=state.trialPurchaseListState==='device-discounts'&&['stellarbox-s1','cloud-share'].includes(id);
    const basePrice=discountSamplePrice?200:index!==0?listPrice:({ 'half-cent':402.135, 'sub-half-cent':11.769411, 'sub-cent':11.774117, 'sub-cent-crossing':19.072962, precision:402.123456,
      'precision-repriced':402.123456, 'excess-offset':15, capped:1000, repriced:1000 })[state.trialQuoteState]??listPrice;
    const priceChange=state.trialPurchasePriceState==='extra-up'&&id==='stellarrack-p1'?100:
      id===trialSku?({ 'trial-up':100,'trial-down':-100 })[state.trialPurchasePriceState]??0:0;
    const price=priceChange?Math.max(0.01,Number((basePrice+priceChange).toFixed(6))):basePrice;
    const optionState=id===optionTarget?state.trialPurchaseOptionState:'normal';
    const share=tier==='Share', upcoming=state.catalogState==='phased'&&[2,4].includes(index);
    const specsIncomplete = id === demoSpecsIncompleteNo;
    const variantBase = id === demoTradeinTargetNo ? 1 : index >= skuDefinitions.length ? 0 : index;
    const machineImage = id === demoS1VariantNo ? '/static/img/products/uvel-v3/stellarbox-s1.png'
      : '/static/img/products/uvel-pedestal/' + skuDefinitions[variantBase][0] + '.webp';
    const dailyEarn=demoDailyUsdt(monthlyEstimateUsdt),b=demoBandPct/100;
    // AppProductCatalogService projects release and stock gates independently.
    // The phased preset models a valid E1 phase id that has not been reached.
    return {id,name:state.catalogState==='trial-h2-switched'&&id===previewDefaultTrialSku?'UVELBox S1 Classic':name,tier,price,dailyEarn,dailyEarnNEX,monthlyEstimateUsdt,computePoints:Math.round(price*10),gpu,
      seriesCode:demoSeriesCodes[variantBase],seriesRepresentative:false,
      vram:share?'not_applicable':vram.replace(/[ ,]/g,''),power:watts?watts+' W':'not_applicable',hashRate:demoHashRates[variantBase],
      tagline:share?'Cloud-hosted share':tier==='Flagship'?'Fully managed rack':'Fully managed device',...demoCatalogBadges[variantBase],imageUrl:new URL(machineImage,origin).href,
      videoUrl:null,specDocumentTitle:null,specDocumentUrl:null,phoneDailyEarn:'unavailable',phoneDailyEarnNEX:'unavailable',
      productType:share?'SHARE':'DEVICE',inventoryMode:share?'UNLIMITED':'FINITE',...inventory(id,variantBase,share),
      ...(specsIncomplete && {purchaseBlocked:true,purchaseBlockedReason:'PRODUCT_SPECS_UNAVAILABLE'}),
      features:[],taskLevels:[],ai:null,datacenter:'',uptime:'99.9%',warranty:share?'unavailable':'36 months',status:optionState==='unlisted'?'legacy':'active',
      available:!upcoming&&optionState!=='unlisted'&&!specsIncomplete,
      releaseState:upcoming?'E1_PHASE_NOT_REACHED':optionState==='unlisted'?'PRODUCT_NOT_RELEASED':'AVAILABLE',releasePhaseId:upcoming?'2':null,unlocksAtPhase:null,
      purchaseGate:optionState==='ineligible'||(state.catalogState==='restricted'&&id==='stellarbox-s1')?{mode:'all',enforce:true,rankMin:8}:null,
      // B75 USDT follows the backend's six-decimal HALF_UP projection. UVT remains simulated (B75-BE-02).
      dailyEstimateLowUsdt:demoDailyUsdt(monthlyEstimateUsdt,100-demoBandPct),dailyEstimateHighUsdt:demoDailyUsdt(monthlyEstimateUsdt,100+demoBandPct),
      dailyEstimateLowNex:Math.round(dailyEarnNEX*(100-demoBandPct)*10_000)/1e6,
      dailyEstimateHighNex:Math.round(dailyEarnNEX*(100+demoBandPct)*10_000)/1e6,
      shareYieldMin:share?Number((monthlyEstimateUsdt*(1-b)*365/30/price*100).toFixed(4)):null,shareYieldMax:share?Number((monthlyEstimateUsdt*(1+b)*365/30/price*100).toFixed(4)):null,
    };
  }).map(product=>({...product,imageUrl:state.machineImageState==='missing'||(state.machineImageState==='missing-main'&&product.id==='stellarbox-s1')?null:state.machineImageState==='broken'?new URL('/static/demo-missing-'+product.id+'.webp',origin).href:product.imageUrl}));
  // Lite scope scenarios change the catalog itself, so purchase validation, orders and fleet devices all read the
  // same list: mixed adds a phone SKU, review renames the Pro and adds Mobile Cloud Share and iPhone15.
  const phone=(id,name)=>({...products[0],...inventory(id,0,false),purchaseGate:null,seriesCode:null,id,name,price:99,hashRate:'0',
    monthlyEstimateUsdt:null,dailyEstimateLowUsdt:null,dailyEstimateHighUsdt:null,dailyEstimateLowNex:null,dailyEstimateHighNex:null});
  if(state.scopeState==='mixed') products.push(phone('phone-basic','Phone compute device'));
  if(state.scopeState==='review') {
    products.find(p=>p.id==='stellarbox-pro').name='Mobile GPU Server';
    products.push(
      {...products.find(p=>p.productType==='SHARE'),id:'mobile-cloud-share',name:'Mobile Cloud Share'},
      phone('iphone15','iPhone15'));
  }
  const representatives = new Map();
  for (const product of products) {
    if (!product.seriesCode || !product.available || (product.inventoryMode === 'FINITE' && product.stock === 0)) continue;
    const current = representatives.get(product.seriesCode);
    if (!current || product.price < current.price) representatives.set(product.seriesCode, product);
  }
  for (const product of representatives.values()) product.seriesRepresentative = true;
  return products;
}

function demoPaidPurchase(order) {
  return ['PAID','CONFIRMED','SUCCESS'].includes(order.paymentStatus)
    &&!['REFUNDED','CHARGEBACK'].includes(order.orderStatus);
}

const approvedQuotaSku=state=>state.quotaProductNo??'stellarbox-s1';
const demoPaymentQuotaHolds=new WeakMap();

function demoHardwareQuota(product,state,points,now){
  const monthlyStock=state.quotaMonthlyStock??60,month=demoTeamBusinessDate(now).slice(0,7);
  const sameMonth=at=>at<=now&&demoTeamBusinessDate(at).slice(0,7)===month;
  const sampleAt=state.previewFactsAt??demoStartedAt;
  const seeded=sameMonth(sampleAt)?(state.quotaSalesSample==='sold-out'?60:7):0;
  const sold=(state.createdOrders??[]).filter(order=>demoPaidPurchase(order)
    &&order.hardwareQuotaUsedAt!=null&&sameMonth(order.hardwareQuotaUsedAt))
    .flatMap(order=>order.lineItems).filter(line=>line.sku===product.id).reduce((sum,line)=>sum+line.quantity,0);
  const soldThisMonth=seeded+sold;
  const pendingThisMonth=[...(demoPaymentQuotaHolds.get(state)??[])].filter(hold=>hold.productNo===product.id&&sameMonth(hold.at))
    .reduce((sum,hold)=>sum+hold.quantity,0);
  const usedThisMonth=soldThisMonth+pendingThisMonth;
  const remaining=Math.max(0,monthlyStock-usedThisMonth);
  return {productId:product.id,quotaCode:product.id.toUpperCase(),name:product.name,price:product.price,
    monthlyStock,soldThisMonth,pendingThisMonth,usedThisMonth,remaining,unlockKind:'ALL',
    // The legacy open preset keeps its original orders and uses a quota without a points requirement.
    conditions:state.walletLegacySeed&&state.catalogState==='available'?[]:
      [{kind:'teamComputePoints',required:state.catalogState==='restricted'?20000:6400,current:points}],
    perks:[],available:product.available&&remaining>0};
}

function demoPurchaseBlock(product) {
  if(product.purchaseBlockedReason==='PRODUCT_SPECS_UNAVAILABLE')return product.purchaseBlockedReason;
  return product.releaseState!=='AVAILABLE'?'PRODUCT_NOT_RELEASED':null;
}

function demoE1PurchaseRule(state,product,now,checkLiveQuota=true,skipPurchaseGate=false) {
  const required=!skipPurchaseGate&&product.purchaseGate?.enforce?product.purchaseGate.rankMin:0;
  const current=required?demoH4Account(state,now).rank:0;
  const gap=Math.max(0,required-current);
  const soldOut=!skipPurchaseGate&&checkLiveQuota&&state.catalogState==='soldout'&&product.id==='stellarbox-s1';
  const decisionCode=demoPurchaseBlock(product)??(soldOut?'PURCHASE_GATE_SOLD_OUT':
    gap>0?'PURCHASE_GATE_NOT_MET':'ELIGIBLE');
  const conditions=required?[{kind:'rank',required,current,gap,met:gap===0}]:[];
  if(soldOut)conditions.push({kind:'lifetimeQuota',required:product.sold,current:product.sold,gap:0,met:false});
  return {policy:'E1',eligible:decisionCode==='ELIGIBLE',decisionCode,mode:'ALL',conditions};
}

function demoSkuPurchaseRules(state,product,points,now,quantity=1,checkLiveQuota=true,skipPurchaseGate=false) {
  const e1=demoE1PurchaseRule(state,product,now,checkLiveQuota,skipPurchaseGate);
  const f4b={policy:'F4B',eligible:true,decisionCode:'F4B_NOT_CONFIGURED',mode:'ALL',conditions:[]};
  if(checkLiveQuota&&state.quotaState==='approved'&&product.id===approvedQuotaSku(state)){
    const quota=demoHardwareQuota(product,state,points,now);
    const [condition]=quota.conditions;
    const gap=condition?Math.max(0,condition.required-condition.current):0;
    const {remaining}=quota;
    f4b.conditions=[...(condition?[{...condition,gap,met:gap===0}]:[]),
      {kind:'monthlyQuota',required:quota.monthlyStock,current:quota.usedThisMonth,gap:remaining,met:remaining>=quantity}];
    f4b.eligible=gap===0&&remaining>=quantity;
    f4b.decisionCode=remaining<quantity?'F4B_MONTHLY_QUOTA_EXHAUSTED':gap>0?'F4B_REQUIREMENTS_NOT_MET':'ELIGIBLE';
  }
  if(checkLiveQuota&&state.trialPurchaseOptionState==='quota-exhausted'&&product.id===trialPurchaseOptionSku(state)){
    Object.assign(f4b,{eligible:false,decisionCode:'F4B_MONTHLY_QUOTA_EXHAUSTED',
      conditions:[{kind:'monthlyQuota',required:1,current:1,gap:0,met:false}]});
  }
  if(checkLiveQuota&&state.trialPurchaseOptionState==='quota-requirements'&&product.id===trialPurchaseOptionSku(state)
      && product.productType!=='SHARE'){
    Object.assign(f4b,{eligible:false,decisionCode:'F4B_REQUIREMENTS_NOT_MET',
      conditions:[{kind:'teamComputePoints',required:points+1,current:points,gap:1,met:false}]});
  }
  const stocked=product.stock==null||product.stock>=quantity;
  return {eligible:e1.eligible&&f4b.eligible&&stocked,
    decisionCode:!e1.eligible?e1.decisionCode:!f4b.eligible?f4b.decisionCode:!stocked?'PRODUCT_OUT_OF_STOCK':'ELIGIBLE',
    policies:[e1,f4b]};
}

function requireDemoMonthlyQuota(state,policy) {
  if(policy.decisionCode==='F4B_NOT_CONFIGURED')return;
  if(state.quotaPaused)refuse('ORDER_MONTHLY_QUOTA_PAUSED');
  if(policy.conditions.some(row=>row.kind==='teamComputePoints'&&!row.met))refuse('ORDER_MONTHLY_QUOTA_REQUIREMENTS_NOT_MET');
  if(policy.decisionCode==='F4B_MONTHLY_QUOTA_EXHAUSTED')refuse('ORDER_MONTHLY_QUOTA_EXHAUSTED');
}

export function requireDemoExternalPaymentQuota(state,products,items,now) {
  const product=products.find(row=>row.id===approvedQuotaSku(state));
  const quantity=state.quotaState==='approved'&&product
    ? items.filter(item=>item.productNo===product.id).reduce((sum,item)=>sum+item.quantity,0) : 0;
  if(quantity>0){
    const points=demoTeamNetworkMembers(state,now).reduce((sum,member)=>sum+member.monthComputePoints,0);
    requireDemoMonthlyQuota(state,demoSkuPurchaseRules(state,product,points,now,quantity).policies[1]);
  }
  return quantity;
}

export function requireDemoExternalOrderGate(state,products,items,now) {
  for(const {productNo} of items){
    const product=products.find(row=>row.id===productNo);
    if(!product)throw Object.assign(new Error('PRODUCT_NOT_AVAILABLE'),{status:404});
    const e1=demoE1PurchaseRule(state,product,now);
    if(!e1.eligible)refuse(e1.decisionCode);
  }
}

export function reserveDemoPaymentQuotaHold(state,now,quantity) {
  if(state.quotaHoldMode==='legacy-live-quota')return null;
  // Even a purchase without a configured tier captures the decision made at intent creation.
  const hold={at:now,quantity,productNo:approvedQuotaSku(state)};
  addDemoPaymentQuotaHold(state,hold);
  return hold;
}

export function addDemoPaymentQuotaHold(state,hold) {
  if(!hold)return;
  if(!demoPaymentQuotaHolds.has(state))demoPaymentQuotaHolds.set(state,new Set());
  demoPaymentQuotaHolds.get(state).add(hold);
}

export function removeDemoPaymentQuotaHold(state,hold) {
  demoPaymentQuotaHolds.get(state)?.delete(hold);
}

export function requireDemoQuoteStock(products) {
  if(!products.some(product=>product?.inventoryMode==='FINITE'&&product.stock===0))return;
  if(products.length===1)throw Object.assign(new Error('PRODUCT_NOT_AVAILABLE'),{status:404});
  refuse('BUNDLE_PRODUCT_NOT_AVAILABLE');
}

function requireDemoOrderQuantity(quantity) {
  if(!Number.isInteger(quantity)||quantity<1){
    throw Object.assign(new Error('ORDER_QUANTITY_INVALID'),{status:422});
  }
}

export function validateDemoOrderItems(items, bundle = false) {
  const invalidItems = bundle ? 'BUNDLE_PRODUCTS_INVALID' : 'PROMOTION_ITEMS_INVALID';
  const invalidQuantity = bundle ? 'BUNDLE_QUANTITY_INVALID' : 'PROMOTION_ORDER_QUANTITY_LIMIT';
  function reject(message) { throw Object.assign(new Error(message), { status: 422 }); }
  if (!Array.isArray(items) || items.length < (bundle ? 2 : 1) || items.length > 8) reject(invalidItems);
  const products = new Set();
  let quantity = 0;
  for (const item of items) {
    const id = typeof item?.productNo === 'string' ? item.productNo.trim() : '';
    if (!id || products.has(id)) reject(invalidItems);
    if (!Number.isInteger(item.quantity) || item.quantity < 1) reject(bundle ? invalidQuantity : invalidItems);
    products.add(id);
    quantity += item.quantity;
  }
  if (quantity > 100) reject(invalidQuantity);
  return quantity;
}

export function requireDemoPurchase(state,products,items,now,settlement=false,quotaHold=null,skipPurchaseGate=false) {
  const points=quotaHold ? 0 : demoTeamNetworkMembers(state,now).reduce((sum,member)=>sum+member.monthComputePoints,0);
  const quantities=new Map();
  for(const item of items){
    requireDemoOrderQuantity(item.quantity);
    quantities.set(item.productNo,(quantities.get(item.productNo)??0)+item.quantity);
  }
  let hardwareQuotaUsedAt=quotaHold?.quantity ? quotaHold.at : null;
  for(const [sku,quantity] of quantities){
    const product=products.find(item=>item.id===sku);
    if(!product||state.dataState==='empty')throw Object.assign(new Error('PRODUCT_NOT_AVAILABLE'),{status:404});
    const {eligible,decisionCode,policies}=demoSkuPurchaseRules(state,product,points,now,quantity,!quotaHold,skipPurchaseGate);
    if(settlement&&policies[0].eligible)requireDemoMonthlyQuota(state,policies[1]);
    if(!eligible)refuse(decisionCode);
    if(settlement&&policies[1].decisionCode==='ELIGIBLE')hardwareQuotaUsedAt=now;
  }
  return hardwareQuotaUsedAt;
}

// The disclosure PromotionPublicService projects for an order discount: it comes off the order at checkout, so nothing
// is issued later and a refund follows the amount paid.
// Each amount fits its campaign's product: promo 1 is the S1, promo 4 the 19.90 Cloud Share.
const orderDiscounts={1:10,4:5};
const orderDiscountDisclosure=amount=>({deviceName:null,deviceRights:null,title:{zh:'订单立减',en:'Order discount',vi:'Giảm giá đơn hàng'},
  benefitDescription:{zh:'下单立减，不另发钱包奖励；退款按实际支付金额。',en:'Deducted at checkout, with no wallet reward. Refunds use the amount paid.',vi:'Giảm trực tiếp khi đặt hàng, không thưởng thêm vào ví. Hoàn tiền theo số tiền thực trả.'},
  terms:{zh:'下单时直接减 '+amount+' USDT。',en:amount+' USDT comes off when you order.',vi:'Giảm trực tiếp '+amount+' USDT khi đặt hàng.'},
  refundTerms:{zh:'退款按实际支付金额处理。',en:'Refunds use the amount paid.',vi:'Hoàn tiền theo số tiền thực trả.'}});
const orderStates={placed:['PENDING','PENDING_PAYMENT','WAITING_PAYMENT'],paid:['PAID','PAID','WAITING_PROVISIONING'],provisioning:['PAID','PROCESSING','PROVISIONING'],activated:['PAID','COMPLETED','ACTIVATED'],payment_failed:['FAILED','PAYMENT_FAILED','WAITING_PAYMENT'],expired:['EXPIRED','EXPIRED','WAITING_PAYMENT'],provisioning_failed:['PAID','PROVISIONING_FAILED','PROVISIONING_FAILED'],refunded:['REFUNDED','REFUNDED','REFUNDED'],chargeback:['CHARGEBACK','CHARGEBACK','DEACTIVATED'],cancelled:['CANCELLED','CANCELLED','WAITING_PAYMENT']};
// Sample times are facts of the scenario: fixed when it is seeded, not regenerated per read. Like the backend's
// pending-order TTL, an unpaid order (a sample or one placed in this session) may be paid for 30 minutes after it is
// placed. The placed sample (001) is placed as the scenario starts, or earlier for paymentState=urgent and late, so it
// and its payment share one deadline 4 min 50 s or 1 min away. A paid sample was paid 3 minutes after it was placed, and
// its later events follow in order.
export const paymentWindow=30*60000;
export const demoQuoteDeadline=(now,activityEndsAt=Infinity)=>Math.min(now+300000,activityEndsAt);
export const demoPaymentDeadline=(now,activityEndsAt=Infinity)=>Math.min(now+paymentWindow,activityEndsAt);
const samplePlacedAgo={urgent:paymentWindow-(4*60000+50000),late:paymentWindow-60000},samplePaidAfter=3*60000;
// Like AppOrderExpiryScheduler, a task running every 60 s closes an unpaid order past its deadline, and never one with a
// payment intent: that order stays open until its payment concludes. Until the task runs, paying is refused as expired.
const deadlineTaskDelay=60000;
export const demoTimedOutOrder={canonicalStatus:'expired',paymentStatus:'EXPIRED',orderStatus:'EXPIRED',activationStatus:'WAITING_PAYMENT',closeReasonCode:'PAYMENT_TIMEOUT'};
export const demoOrderPaymentDeadline=order=>order.payBy?Math.min(order.expiresAt,Date.parse(order.payBy)):order.expiresAt;
export const demoOrderTimedOut=(order,state,now)=>order.canonicalStatus==='placed'
  &&demoOrderPaymentDeadline(order)+deadlineTaskDelay<=now&&!state.intentOrders?.[order.orderNo]&&!order.retiredBankPaymentSession;
const repurchaseSampleDays={inside:12,boundary:30,outside:12};
const longBillOrderNo='ORD-7F3A9C2E5B8D41F6A0C3E9B27D5F1A84';
function demoOrders(products,state,now,device41) {
  if (state.accountDeletionState === 'clear') return [];
  const at=state.sampleOrdersAt??now;
  return Object.entries(orderStates).map(([original],i)=>{
    const longRef=demoHasLongBillRefs(state)&&original==='refunded';
    const orderNo=longRef?longBillOrderNo:'DEMO-ORDER-'+String(i+1).padStart(3,'0');
    const canonicalStatus=state.orderStatuses?.[orderNo]||original;
    const [paymentStatus,orderStatus,activationStatus]=orderStates[canonicalStatus];
    const device=original==='activated'?device41:null;
    const product=device?products.find(item=>item.id===device.productCode.toLowerCase()):products[i%products.length];
    const unitPrice=device?device.actualPaidUsdt:product.price;
    // The ordinary V2 account bought its two paid S1 samples at 640 points each.
    // Rank counts both orders, including the paid order whose delivery failed.
    let computePoints=product.computePoints;
    if(!state.walletLegacySeed&&!state.highestRank&&product.id==='stellarbox-s1'
      &&(original==='activated'||original==='provisioning_failed'))computePoints=640;
    if(device&&state.highestRank)computePoints=64000;
    else if(device&&state.walletLegacySeed)computePoints=1280;
    // The two existing paid S1 orders carry their historical point snapshots.
    if(usesRankPreset(state)&&(original==='activated'||original==='provisioning_failed'))
      computePoints=rankPresetSelfOrderPoints(state,original);
    const repurchaseDays=repurchaseSampleDays[state.repurchaseState];
    const placedAt=original==='provisioning_failed'&&repurchaseDays!==undefined
      ? at-repurchaseDays*day-samplePaidAfter
      : device?device.activatedAt-samplePaidAfter:original==='placed'?at-(samplePlacedAgo[demoPaymentScenario(state)]??0):at-(i+1)*day;
    const settled=paymentStatus==='PAID'||paymentStatus==='REFUNDED';
    return {orderNo,productId:products.indexOf(product)+1,productNo:product.id,productName:product.name,quantity:1,computePoints,subtotalUsdt:unitPrice,unitPriceUsdt:unitPrice,discountUsdt:0,amountUsdt:unitPrice,paidTotalUsdt:settled?unitPrice.toFixed(2):null,paymentMethod:settled||paymentStatus==='CHARGEBACK'?'UVEL_WALLET':'PENDING',paymentStatus,orderStatus,activationStatus,canonicalStatus,orderType:'SINGLE',placedAt,expiresAt:['placed','expired'].includes(canonicalStatus)?placedAt+paymentWindow:null,paidAt:['paid','provisioning','activated','provisioning_failed','refunded','chargeback'].includes(canonicalStatus)?placedAt+samplePaidAfter:null,activatedAt:canonicalStatus==='activated'?(device?.activatedAt??at-3600000):null,refundedAt:canonicalStatus==='refunded'?at-3600000:null,refundAmountUsdt:canonicalStatus==='refunded'?product.price:null,refundChannel:canonicalStatus==='refunded'?'WALLET':null,refundBillNo:canonicalStatus==='refunded'?(longRef?'E4-REFUND-'+orderNo:'DEMO-REFUND-1'):null,refundReasonCode:canonicalStatus==='refunded'?'DELIVERY_UNAVAILABLE':null,closeReasonCode:{cancelled:'USER_CANCELLED',expired:'PAYMENT_TIMEOUT',payment_failed:'PAYMENT_NOT_RECEIVED',provisioning_failed:'DELIVERY_UNAVAILABLE',chargeback:'PAYMENT_DISPUTED'}[canonicalStatus]??null,dataCenter:'Singapore',tradeinNo:null,sourceDeviceId:null,targetDeviceId:null,targetDeviceInstanceNo:device?.instanceNo??null,itemCount:1,
      lineItems:[{sku:product.id,name:product.name,quantity:1,unitPriceUsdt:unitPrice,lineAmountUsdt:unitPrice}]};
  }).filter(order=>!accountDeletionWallet(state)||(['COMPLETED','CANCELLED','CLOSED','FAILED','REFUNDED'].includes(order.orderStatus)&&['PAID','FAILED','CANCELLED','REFUNDED','EXPIRED'].includes(order.paymentStatus)));
}

function genesisPublic(state) {
  const open = state.genesisShowcaseState === 'open';
  const transactions = (state.genesisPurchases??[]).map(purchase=>purchase.order).reverse();
  const sold = transactions.reduce((total, order)=>total+order.quantity, state.genesisHolderAccount?1:0);
  return {...authority,halted:false,revision:'demo-genesis-1',source:'nx_genesis_series + nx_config_item',
    series:{seriesCode:'genesis-main',name:'Genesis',totalSupply:1000,soldSupply:sold,remainingSupply:1000-sold,priceUsdt:9999,royaltyPct:2.5,dailyEmissionRatePct:0},
    sale:{serverCanonical:true,available:open,eligibilityEnabled:true,maxPerUser:2,minAccountAgeDays:0,presaleEnabled:false,showCountdown:false,unitPriceUsdt:9999,open,startAt:null,endAt:null},
    market:{enabled:open},emission:{open:false},listings:[],transactions,tiers:[{id:'t1',from:0,to:1000,priceUSDT:9999}],tiersVersion:1,marketOpenState:open?'open':'closed',marketOpenStateVersion:1,showcaseEnabled:state.genesisShowcaseState==='teaser'||open,closedNoticeKey:'default',catalogAvailable:true,tradeAvailable:open,tradeBlockedReason:open?'':'SALE_POLICY_UNAVAILABLE',secondaryCommandProtocol:2,
    marketStats:{floorUsdt:null,volume24hUsdt:null,owners:null,floorDeltaPct:null,lastSaleUsdt:null}};
}

function genesisEligibility(state, owned, now) {
  const open = state.genesisShowcaseState === 'open';
  const asOf = new Date(now).toISOString();
  const reasons = !open?['SALE_NOT_OPEN']:owned>=2?['GENESIS_USER_CAP_REACHED']:[];
  return {...authority,eligible:reasons.length===0,reasons,ownedCount:owned,maxPerUser:2,
    remainingCap:2-owned,minAccountAgeDays:0,accountAgeDays:Math.floor((now-demoH4Account(state).createdAt)/day),
    status:owned?'READY':'NOT_ELIGIBLE',reservedAllocation:owned?owned*80_000:null,reservedAllocationUnit:'UVT',
    priorityRank:null,priorityTier:owned?'STANDARD':'NONE',qualificationReasonCodes:owned?[]:['NO_ACTIVE_HOLDINGS'],
    policyVersion:null,effectiveAt:null,asOf,serverTime:asOf,
    provenance:{source:'nx_genesis_holding+nx_config_item',environment:'PRODUCTION',runId:''},halted:false};
}

function genesisAccount(state, accountId, now) {
  const {series,sale,market} = genesisPublic(state);
  const purchases = (state.genesisPurchases??[]).filter(purchase=>purchase.accountId===accountId);
  const holdings = purchases.flatMap(purchase=>purchase.holdings);
  if(accountId && accountId===state.genesisHolderAccount){
    holdings.unshift({holdingNo:'DEMO-GENESIS-0001',seriesCode:series.seriesCode,status:'ACTIVE',
      acquiredPriceUsdt:series.priceUsdt,acquiredAt:new Date((state.previewFactsAt??now)-day).toISOString(),listedAt:null});
  }
  const hasSeries = state.launchPreview!==true && (market.enabled || holdings.length>0);
  return {...authority,series:hasSeries?series:null,sale:hasSeries?sale:null,
    eligibility:hasSeries?genesisEligibility(state,holdings.length,now):null,
    marketEnabled:hasSeries&&market.enabled,emissionOpen:false,holdings,emissions:[],
    ...(state.launchPreview===true?{emissionTotals:{paidUsdt:0,pendingUsdt:0}}:{}),
    orders:purchases.map(purchase=>purchase.order).reverse(),walletBalanceUsdt:demoWalletUsdt(state)};
}

function genesisPurchase(state, accountId, key, {quantity,expectedPriceUsdt}, now) {
  if(!accountId)throw Object.assign(new Error('AUTH_REQUIRED'),{status:401});
  const launch=state.launchPreview===true;
  if(!key||(launch&&key.length>200))
    throw Object.assign(new Error(launch?'GENESIS_IDEMPOTENCY_KEY_REQUIRED':'IDEMPOTENCY_KEY_REQUIRED'),{status:422});
  if(!Number.isSafeInteger(quantity)||quantity<1)throw Object.assign(new Error('GENESIS_QUANTITY_INVALID'),{status:422});
  if(launch){
    // AppGenesisService validates the confirmed price before checking market availability.
    const price=Number(expectedPriceUsdt);
    if(price<=0||price>1e12||price!==Number(quoteMoney(price)))
      throw Object.assign(new Error('GENESIS_EXPECTED_PRICE_INVALID'),{status:422});
    refuse('GENESIS_MARKET_PAUSED');
  }
  const purchases = state.genesisPurchases??=[];
  const prior = purchases.find(purchase=>purchase.accountId===accountId&&purchase.key===key);
  if(prior){
    if(prior.order.quantity!==quantity)refuse('IDEMPOTENCY_KEY_CONFLICT');
    return {...genesisAccount(state,accountId,now),billNo:prior.order.orderNo};
  }
  if(state.genesisShowcaseState!=='open')refuse('GENESIS_MARKET_PAUSED');
  const {series,sale,holdings,walletBalanceUsdt} = genesisAccount(state,accountId,now);
  if(quantity>sale.maxPerUser-holdings.length)refuse('GENESIS_USER_CAP_REACHED');
  if(quantity>series.remainingSupply)refuse('GENESIS_SOLD_OUT');
  const unitPriceUsdt = series.priceUsdt;
  const amountUsdt = unitPriceUsdt*quantity;
  if(amountUsdt>walletBalanceUsdt)refuse('GENESIS_WALLET_INSUFFICIENT');
  const orderNo = 'DEMO-GENESIS-ORDER-'+(purchases.length+1);
  const completedAt = new Date(now).toISOString();
  const order = {orderNo,orderType:'PRIMARY',quantity,unitPriceUsdt,amountUsdt,royaltyUsdt:0,completedAt};
  const bought = Array.from({length:quantity},(_,index)=>({
    holdingNo:orderNo+'-'+String(index+1).padStart(2,'0'),seriesCode:series.seriesCode,status:'ACTIVE',
    acquiredPriceUsdt:unitPriceUsdt,acquiredAt:completedAt,listedAt:null,
  }));
  postDemoWalletEntries(state,{bizNo:orderNo,bizType:'GENESIS_PURCHASE',asset:'USDT',direction:'OUT',
    amount:amountUsdt,at:now,category:'purchase'});
  purchases.push({accountId,key,order,holdings:bought});
  return {...genesisAccount(state,accountId,now),billNo:orderNo};
}

// One slot rule for every fixture read and command (PRD §5.6 / §9.11; backend fleet read and trade-in capacity
// quote): occupied = activated formal devices + order and promotion reservations + one effective trial
// (ACTIVE/GRACE) <= cap. demoFleetFacts computes it from the retained state; reads and commands all use it.
const demoTrialSlots=(url,locale,state)=>['ACTIVE','GRACE','EXTENDED'].includes(trialDemo(new URL('/api/trial/state',url.origin),locale,state,{method:()=>'GET'},false,state.dataState==='empty'?[]:demoProducts(state,url.origin)).state)?1:0;
export const demoTrialConversionRequired = 'ORDER_TRIAL_DEVICE_REQUIRES_CONVERSION';
function demoTrialRequiresConversion(url, locale, state, products, productNo) {
  const trial = trialDemo(new URL('/api/trial/state', url.origin), locale, state, {method: () => 'GET'}, false, products);
  const sku = value => value?.trim().toLowerCase();
  return !!trial.claimNo && ['ACTIVE', 'GRACE', 'EXTENDED'].includes(trial.state)
    && trial.serverNowEpochMs < trial.graceEndsAtEpochMs && !!sku(productNo) && sku(productNo) === sku(trial.config.trialProductId);
}
export function demoOrderRequiresTrialConversion(url, locale, state, order, products = demoProducts(state, url.origin)) {
  if (!order || order.paymentStatus !== 'PENDING' || order.orderStatus !== 'PENDING_PAYMENT'
      || order.activationStatus !== 'WAITING_PAYMENT' || order.orderType !== 'SINGLE' || order.quantity !== 1
      || order.voucherId || order.voucherRedemption || Number(order.discountUsdt) > 0) return false;
  const quote = state.quotes?.[order.promotionQuoteId];
  if (quote?.activityId || order.rewards?.length) return false;
  return demoTrialRequiresConversion(url, locale, state, products, order.lineItems?.[0]?.sku ?? order.productNo);
}
// Session orders plus the state-sample rows that belong to the scenario. The paid (002) and provisioning (003)
// samples hold slots, so they appear only in fleetState=reserved, where they are its reservations. The activated
// sample (004) is the order of seeded device 41 and is listed only while the seed holds that device, on that device's
// timeline: paid and activated when the device was, placed 3 minutes before. A sample paid
// in this session is adopted into createdOrders by the checkout or payment fixture and listed once. The empty
// account (dataState=empty) has no sample rows, only what this session creates. An unpaid sample the deadline task has
// closed reads as expired, as that task (modelled for session orders by the checkout fixture) leaves it.
function demoScenarioOrders(products,state,now,device41) {
  const own=state.createdOrders||[];
  const ids=new Set(own.map(order=>order.orderNo));
  const seeded=state.promotionBuyer==='sponsored-new'?[]:demoOrders(products,state,now,device41).filter(order=>state.dataState!=='empty'&&!ids.has(order.orderNo)
    &&(state.fleetState==='reserved'||!['DEMO-ORDER-002','DEMO-ORDER-003'].includes(order.orderNo))
    &&(device41||order.orderNo!=='DEMO-ORDER-004'));
  return [...own,...seeded].map(order=>demoOrderTimedOut(order,state,now)?{...order,...demoTimedOutOrder}:order);
}
const demoOrderDeviceInstance=(orderNo,line=0,unit=0)=>`${orderNo}-${line}-${unit}`;
function demoOrderDeviceId(state, instanceNo) {
  return (state.deviceIds ??= {})[instanceNo] ??= (state.deviceSequence = (state.deviceSequence || 1000) + 1);
}
const accountOrderRows=(url,state,now)=>demoScenarioOrders(demoProducts(state,url.origin),state,now,
  state.fleetSeed?.find(device=>device.id===41));
export const demoHasAccountOrder=(url,state,orderNo)=>accountOrderRows(url,state,Date.now()).some(order=>order.orderNo===orderNo);
// The account's one order list, used by the order list, wallet pay, external payments and notifications.
export function demoAccountOrders(url,locale,state,now=Date.now()) {
  if(!state.fleetSeed)demoFleetFacts(url,locale,state);
  return accountOrderRows(url,state,now)
    .map(({replacementDevice,...order})=>['activated','inventory'].includes(order.canonicalStatus)?{...order,
      targetDeviceId:['TRADE_IN','CAPACITY_KEEP'].includes(order.orderType)?order.targetDeviceId:null,
      targetDeviceInstanceNo:order.orderNo==='DEMO-ORDER-004'?order.targetDeviceInstanceNo:demoOrderDeviceInstance(order.orderNo),
    }:order.canonicalStatus==='placed'?{...order,expiresAt:demoOrderPaymentDeadline(order)}:order);
}
// Like AppOrderCommandService, only paid orders awaiting their device hold slots; an unpaid ("placed") order owns none.
const demoOrderSlots=orders=>orders
  .filter(order=>['paid','provisioning'].includes(order.canonicalStatus))
  .reduce((total,order)=>total+order.lineItems.reduce((count,line)=>count+line.quantity,0),0);
// Preview design rule. SCENARIO knobs (fleetState, checkoutState, trialState and
// benefitState presets, entering or leaving dataState=empty or paymentState=low-balance / urgent / late, Lite's scopeState,
// whose mixed scope owns a hidden phone, and Lite's computeState, whose compute modes own a Cloud Share) start a fresh,
// coherent scenario: the preview server clears every record the old scenario owns (session orders, purchases,
// trade-ins, stopped devices, compute history, trial, command receipts and payment intents on the server, the App's
// order/payment recovery rows in the browser), and the scene seeds the devices here. A write is applied only in the
// scenario it started in, and only from a page of that scenario. dataState=empty is the empty account the empty pages
// are reviewed with: no devices (hidden phones included), no sample orders, no top-ups and an empty wallet (balance 0,
// so wallet payments are refused for funds), the trial as its own knobs say. paymentState=low-balance is an account
// whose wallet holds 820.64 USDT; paymentState=urgent and late seed the unpaid sample close to its deadline. PRESENTATION knobs
// (machineImageState: artwork only; dataState loading/error; the other external payment results) only change what a
// read shows or how a payment proceeds; they never change a fact. Other Lite knobs (promoState,
// promoEdgeState, ...) own no devices or orders and keep the scenario.
// After seeding, only lifecycle events change the fleet: purchases and deliveries, conversions, trade-ins and the
// trial's own lifecycle, so a freed slot stays free. full, the capacity-full trial preset and replace seed exactly
// full: formal devices fill what the trial, paid orders and session devices leave; retired devices never count.
// Nothing ever exceeds the cap and the cap is never raised.
function decayedS1PurchasedAt() {
  const purchased=new Date(demoStartedAt);
  purchased.setHours(0,0,0,0);
  purchased.setDate(1);
  purchased.setMonth(purchased.getMonth()-3);
  return purchased.getTime();
}
export function initializeDemoPreviewAccount(state,now=Date.now()) {
  state.previewFactsAt??=now;
  initializeDemoWalletCheckpoint(state);
  // The activated sample order is placed three minutes before the seed device.
  const device41=state.fleetSeed?.find(device=>device.id===41);
  const earliestDeviceOrderAt=Math.min(decayedS1PurchasedAt(),device41?.activatedAt??Infinity)-samplePaidAfter;
  const orderDates=state.sampleOrdersAt==null?[]:demoOrders(demoProducts(state),{...state},now).map(order=>order.placedAt);
  demoH4Account(state,now,[earliestDeviceOrderAt,...orderDates]);
}

function demoSeedFleet(state,baseDevice,products,capacitySchedule,cap,occupied,retired) {
  const minimumPurchaseAt=demoH4Account(state).createdAt+samplePaidAfter+1;
  const purchasedAt=Math.max(baseDevice.purchasedAt,minimumPurchaseAt);
  const template={...baseDevice,purchasedAt,activatedAt:Math.max(baseDevice.activatedAt,purchasedAt)};
  const clone=(id,code,name,daily,paid,extra)=>{
    const product=previewDeviceProduct(products,code);
    return {...template,id,instanceNo:'DEMO-'+id,name,productCode:code,dailyUsdt:daily,
      ...(product?{dailyNex:product.dailyEarnNEX*previewCapacity({...template,productCode:code,...extra},capacitySchedule,Date.now()).capacityPct/100,todayEarningsNex:0}:{}),
      actualPaidUsdt:paid,todayEarningsUsdt:0,cumulativeOutputUsdt:0,...extra};
  };
  const live=device=>!retired.includes(device.id);
  if(state.dataState==='empty'||state.promotionBuyer==='sponsored-new')return [];
  // Lite's hidden phones are owned devices of the scenario: seeded here and holding slots like any activated device.
  // They follow device 41, so a two-slot seed keeps one while a visible device stays first (the trade-in quote's
  // source). Ids are unique under any knob combination: phones 43 / 52, fillers 44–50, idle Rack / Share 51, idle S1 53.
  const phones=state.fleetState==='phone-history'?[clone(43,'PHONE','Demo PHONE',1,0,{deviceType:'PHONE'}),clone(52,'MOBILE','Demo MOBILE',1,0,{deviceType:'MOBILE'})]
    :state.scopeState==='mixed'?[{...template,id:43,instanceNo:'DEMO-PHONE',name:'Phone',deviceType:'PHONE',productCode:'PHONE',dailyUsdt:0.1,dailyNex:0,todayEarningsUsdt:0,todayEarningsNex:0,actualPaidUsdt:0}]:[];
  // Device 42 is the account's second device. Lite's compute modes (computeState other than app) review a Cloud Share
  // reward cycle, so in those scenarios the account owns a Cloud Share there from the start.
  // The earnings-credit signing fixture uses the same UVELBox Pro purchase in both modes.
  const second=(state.computeState??'app')==='app'||state.fleetState==='earning-credit'?{...template,id:42,instanceNo:'DEMO-PRO',name:'UVELBox Pro',productCode:'STELLARBOX-PRO',dailyUsdt:22.4,dailyNex:12,todayEarningsUsdt:13.9,todayEarningsNex:2,actualPaidUsdt:4999}
    :clone(42,'CLOUD-SHARE','Cloud Share',0.6,19.9,{instanceNo:'DEMO-CLOUD',deviceType:'SHARE',todayEarningsUsdt:.2,todayEarningsNex:0});
  let devices=state.fleetState==='none'?[]:[template,...phones,second];
  if (state.fleetState === 'tradein-variant') {
    const source = previewDeviceProduct(products, demoTradeinSourceNo);
    devices.push(clone(55,source.id,source.name,source.dailyEarn,source.price,{status:'INACTIVE',activatedAt:null,runtimeStatus:'OFFLINE'}));
  }
  if(state.fleetState==='earning-credit'){
    devices.push(clone(54,'STELLARRACK-P1','UVELRack Pacific Research Compute Cluster International West 0043',45,12999,{}));
    devices=devices.map(device=>{
      const product=previewDeviceProduct(products,device.productCode);
      if(product?.productType!=='DEVICE')return device;
      return {...device,earningPurchase:{dailyUvt:product.dailyEarnNEX,
        monthlyUsdt:device.productCode==='STELLARBOX-PRO'?0:product.monthlyEstimateUsdt,capacitySchedule}};
    });
  }
  if(state.fleetState==='inventory')devices.push(clone(51,'STELLARRACK-P1','UVELRack P1',45,12999,{status:'INACTIVE',activatedAt:null,runtimeStatus:'OFFLINE'}));
  if(state.fleetState==='decayed'){
    const decayedPurchaseAt=Math.max(decayedS1PurchasedAt(),minimumPurchaseAt);
    const older={purchasedAt:decayedPurchaseAt,activatedAt:decayedPurchaseAt};
    devices=[clone(41,'STELLARBOX-S1','UVELBox S1',6.2,1299,older),...phones,
      clone(53,'STELLARBOX-S1','UVELBox S1',6.2,1299,{...older,status:'INACTIVE',activatedAt:null,runtimeStatus:'OFFLINE'}),
      clone(51,'CLOUD-SHARE','Cloud Share',.6,19.9,{deviceType:'SHARE',capacityConfigKey:'capacityApplyToCloudShare',status:'INACTIVE',activatedAt:null,runtimeStatus:'OFFLINE',purchasedAt:Date.now()})];
  }
  devices=devices.filter(live);
  if(state.fleetState==='full'||state.trialState==='capacity-full'||state.checkoutState==='replace'){
    const fillers=[clone(44,'STELLARBOX-PRO-V2','UVELBox Pro v2',28.6,5999,{todayEarningsUsdt:8.1}),clone(45,'STELLARRACK-P1','UVELRack P1',45,12999,{todayEarningsUsdt:20.4}),
      clone(46,'CLOUD-SHARE','Cloud Share',0.6,19.9,{todayEarningsUsdt:.2}),clone(48,'STELLARBOX-S1','UVELBox S1',6.2,1299,{todayEarningsUsdt:2.3}),
      clone(49,'STELLARBOX-PRO','UVELBox Pro',22.4,4999,{todayEarningsUsdt:7.6}),clone(50,'STELLARBOX-S1','UVELBox S1',6.2,1299,{todayEarningsUsdt:2.1})].filter(live);
    const active=[...devices.filter(device=>device.activatedAt!==null),...fillers].slice(0,Math.max(0,cap-occupied));
    devices=[...active,...devices.filter(device=>device.activatedAt===null)];
    if(state.fleetState==='full')devices.push(clone(47,'STELLARBOX-PRO','UVELBox Pro',22.4,4999,{status:'INACTIVE',activatedAt:null,runtimeStatus:'OFFLINE'}));
  }
  return devices;
}
export function demoPurchasedOrderDevices(state, orders, products, template, retired = state.retiredDeviceIds ?? []) {
  const devices = [];
  for(const order of orders)if(['activated','inventory'].includes(order.canonicalStatus))for(const [i,line]of order.lineItems.entries())for(let unit=0;unit<line.quantity;unit++){
    // Keep the device from a paid line even when its SKU has left the catalog.
    const product=products.find(p=>p.id===line.sku)??{id:line.sku,name:line.name??line.sku,dailyEarn:0,dailyEarnNEX:0};
    const instanceNo=demoOrderDeviceInstance(order.orderNo,i,unit);
    const id = demoOrderDeviceId(state, instanceNo);
    if (retired.includes(id)) continue;
    const inInventory = order.inventoryDeviceIds?.includes(id) ?? order.canonicalStatus === 'inventory';
    // A session device starts its own purchase history at its paid order.
    // Saved conversions made before the separate snapshot stored the claim name on the order.
    const name=order.trialPurchasedDevice?.name??(order.trialSettlement?(order.trialClaimedDeviceName??order.productName):product.name);
    devices.push({...template,id,instanceNo,name,productCode:product.id,dailyUsdt:product.dailyEarn,dailyNex:product.dailyEarnNEX,
      activatedAt:inInventory ? null : (order.activatedAt ?? order.inventoryUsedAt),purchasedAt:order.paidAt,todayEarningsUsdt:0,todayEarningsNex:0,cumulativeOutputUsdt:0,
      ...(order.trialPurchasedDevice&&{imageUrl:order.trialPurchasedDevice.imageUrl,deviceType:product.productType,
        gpuModel:product.gpu,vramTotalGb:Number.parseInt(product.vram,10)||0,basePowerW:Number.parseInt(product.power,10)||0,
        location:product.datacenter||template.location,sourceOrderNo:order.orderNo}),
      ...(inInventory&&{status:'INACTIVE',runtimeStatus:'OFFLINE'}),...order.replacementDevice,actualPaidUsdt:Number(order.amountUsdt)/order.quantity});
  }
  return devices;
}

// The authoritative fleet from the retained state, independent of presentation knobs.
export function demoFleetFacts(url,locale,state,eventOwner,postedTasks) {
  // Initialize sample orders and the trial before projecting the fleet.
  const trialSlotCount=demoTrialSlots(url,locale,state);
  const now=Date.now(),products=demoProducts(state,url.origin);
  state.sampleOrdersAt??=now;
  const scenarioOrders=demoScenarioOrders(products,state,now,false);
  // Another account sees neither the replacement nor the retirement caused by this buyer's wallet payment.
  const hiddenTrades=eventOwner!==undefined&&eventOwner!==demoPurchasingAccountId(state)
    ?scenarioOrders.filter(order=>order.orderType==='TRADE_IN'&&order.paymentMethod==='WALLET'):[];
  const orders=hiddenTrades.length?scenarioOrders.filter(order=>!hiddenTrades.includes(order)):scenarioOrders;
  const seed=reviewFixture(new URL('/api/devices/earnings',url.origin),locale,state,{method:()=>'GET'});
  const template={...seed.devices[0],runtimeStatus:'ONLINE'};
  const slotCap=6,retired=(state.retiredDeviceIds??[]).filter(id=>!hiddenTrades.some(order=>order.sourceDeviceId===id));
  // DEMO-ORDER-004 is seeded device 41's own order, also once checkout has adopted it: it never adds a device.
  const session=demoPurchasedOrderDevices(state,orders.filter(order=>order.orderNo!=='DEMO-ORDER-004'),products,template,retired);
  let reservedSlotCount=demoOrderSlots(orders);
  const seeding=!state.fleetSeed;
  state.fleetSeed??=demoSeedFleet(state,template,products,seed.capacitySchedule,slotCap,trialSlotCount+reservedSlotCount+session.filter(device=>device.activatedAt!==null).length,retired);
  // slotReplacementState=pending: the state a PENDING replacement leaves (markDevicePendingDeactivate does not bump row_version).
  if(seeding&&state.slotReplacementState==='pending'&&(state.computeState??'app')==='app'
      &&state.fleetSeed.some(device=>device.id===47)){
    const oldDevice=state.fleetSeed.find(device=>device.id===41);
    const task=oldDevice&&retainDemoSlotReplacementTask(state,oldDevice,now);
    if(task){
      (state.deviceActivations??={})[41]={...state.deviceActivations[41],pendingDeactivate:true};
      state.slotReplacements={41:{newDeviceId:47,taskNo:task.taskNo,taskEndsAt:Date.parse(task.completableAt)}};
    }
  }
  // Payment committed the DEVICE reservation. Its receipt or cancellation releases that reservation.
  if(!state.promotionGift&&state.promotionRewardState!=='CANCELLED'&&demoAccountOrders(url,locale,state,now)
      .some(order=>order.orderNo===demoPromotionGift.orderNo&&order.paymentStatus==='PAID'))reservedSlotCount+=demoPromotionGift.quantity;
  const roster=[...structuredClone(state.fleetSeed),...session].filter(device=>!retired.includes(device.id));
  const eventGift=demoH4Gift(state,eventOwner);
  const gifts=[eventGift&&{...eventGift.result.receipt,at:eventGift.at,deviceIds:eventGift.deviceIds},state.promotionGift];
  for(const gift of gifts){
    if(!gift)continue;
    const {productNo,instances}=gift;
    const product=products.find(item=>item.id===productNo);
    for(const [index,id] of gift.deviceIds.entries()){
      if(retired.includes(id))continue;
      roster.push({...template,id,instanceNo:instances[index],name:product.name,productCode:productNo.toUpperCase(),
        gpuModel:product.gpu,vramTotalGb:Number.parseInt(product.vram,10),basePowerW:Number.parseInt(product.power,10),location:product.datacenter,
        dailyUsdt:product.dailyEarn,dailyNex:product.dailyEarnNEX,actualPaidUsdt:0,activatedAt:gift.at,purchasedAt:gift.at,
        todayEarningsUsdt:0,todayEarningsNex:0,cumulativeOutputUsdt:0,
        ...(gift===state.promotionGift&&{sourceChannel:'PROMOTION_GIFT',sourceOrderNo:demoPromotionGift.orderNo})});
    }
  }
  // Restore the fixed task schedule from older preview handoffs that saved only the pair.
  for(const [oldId,pair] of Object.entries(state.slotReplacements??{})){
    if(pair.taskNo)continue;
    const oldDevice=roster.find(device=>device.id===Number(oldId));
    if(oldDevice)pair.taskNo=retainDemoSlotReplacementTask(state,oldDevice,pair.taskEndsAt-300000)?.taskNo;
  }
  for(const task of Object.values(state.slotReplacementTasks??{})){
    if(task.completedAt!=null)continue;
    const pair=state.slotReplacements?.[task.deviceId];
    const endsAt=pair?.taskNo===task.taskNo?pair.taskEndsAt:Date.parse(task.completableAt);
    if(endsAt<=now)completeDemoSlotReplacementTask(state,task,endsAt);
  }
  // The old device's job has ended: its deactivation and the successor's activation are one step
  // (DeviceSlotReplacementCompletion.afterDeactivation). A successor that left the account only unbinds.
  for(const [oldId,pair] of Object.entries(state.slotReplacements??{})){
    if(pair.taskEndsAt>now||pair.computeCycle&&!state.walletMovements?.some(row=>row.bizNo===pair.taskNo))continue;
    const current=id=>{const row=roster.find(device=>device.id===id);return row&&{...row,...state.deviceActivations?.[id]};};
    const oldDevice=current(Number(oldId)),newDevice=current(pair.newDeviceId);
    if(oldDevice&&newDevice)completeDemoSlotReplacement(state,oldDevice,newDevice,pair.taskEndsAt);
    else delete state.slotReplacements[oldId];
  }
  const todayByDevice=state.fleetState==='earning-credit'
    ?demoReceiptTodayByDevice(demoWithEarningReceiptTasks(state,postedTasks??demoSettledTasks(state,state.previewFactsAt)),now)
    :null;
  const devices=roster
    .map(device=>({...device,...state.deviceActivations?.[device.id]}))
    // Lite's stop action (compute scenarios) is a lifecycle event: a stopped device frees its slot.
    .map(device=>state.stoppedDevices?.includes(device.id)?{...device,status:'INACTIVE',activatedAt:null,runtimeStatus:'OFFLINE'}:device)
    .map(device=>{
      const product=previewDeviceProduct(products,device.productCode);
      const share=product?.productType==='SHARE'
        ? {deviceType:'SHARE',gpuModel:product.gpu,vramTotalGb:0,basePowerW:0} : {};
      const capacity=previewCapacity(device,seed.capacitySchedule,now);
      const today=todayByDevice?.get(device.id);
      const realized=todayByDevice?{todayEarningsUsdt:Number((today?.todayEarningsUsdt??0).toFixed(6)),
        todayEarningsNex:Number((today?.todayEarningsNex??0).toFixed(6))}:{};
      const projected={...device,...share,...capacity,...realized,imageUrl:device.imageUrl??product?.imageUrl??null,monthlyTargetActive:product?.monthlyEstimateUsdt!=null};
      // Hidden phones keep their own earnings and never receive a monthly target projection.
      if(!projected.monthlyTargetActive)return projected;
      return {...projected,dailyUsdt:Number((product.dailyEarn*capacity.capacityPct/100).toFixed(6))};
    });
  // Both devices of a waiting replacement carry the pair (DeviceSlotReplacementMapper.pending: old device pending_deactivate=1).
  for(const [oldId,{newDeviceId}] of Object.entries(state.slotReplacements??{})){
    const oldDevice=devices.find(device=>device.id===Number(oldId)),newDevice=devices.find(device=>device.id===newDeviceId);
    if(!oldDevice?.pendingDeactivate||!newDevice)continue;
    oldDevice.replacement=newDevice.replacement={oldDeviceId:oldDevice.id,newDeviceId,oldDeviceName:oldDevice.name,newDeviceName:newDevice.name};
  }
  // serverNow is this read's time: the shared review fixture's clock stops at server start.
  return {devices,slotCap,reservedSlotCount,trialSlotCount,serverNow:now,slotsUsed:devices.filter(device=>device.activatedAt!==null).length+reservedSlotCount+trialSlotCount};
}

function retainDemoSlotReplacementTask(state,device,now,currentTask){
  const [settlement]=demoSettledTasks(state,state.previewFactsAt??now);
  const sample=demoCurrentTaskSample(state,device,settlement,now);
  if(!sample)return null;
  const tasks=state.slotReplacementTasks??={};
  return tasks[sample.taskNo]??={...sample,...(currentTask&&{
    startedAt:currentTask.startedAt,completableAt:currentTask.completableAt,
  }),receiptId:11+Object.keys(tasks).length};
}

function completeDemoSlotReplacementTask(state,task,at){
  postDemoWalletEntries(state,{bizNo:task.taskNo,bizType:'COMPUTE_TASK_REWARD',asset:'USDT',direction:'IN',
    amount:task.amount,at,category:'bonus'});
  Object.assign(task,{completedAt:at,postedAt:at,batchNo:null,
    receiptNo:task.taskNo.replace('DEMO-TASK-','DEMO-RECEIPT-')});
}

// Old device first (deactivateOwnedDeviceCas), then the successor (activateOwnedDeviceCas): the active count never passes the cap.
function completeDemoSlotReplacement(state,oldDevice,newDevice,at){
  const activations=state.deviceActivations??={};
  activations[oldDevice.id]={...activations[oldDevice.id],status:'DEACTIVATED',runtimeStatus:'OFFLINE',activatedAt:null,
    deactivatedAt:at,pendingDeactivate:false,rowVersion:oldDevice.rowVersion+1};
  activations[newDevice.id]={...activations[newDevice.id],status:'ACTIVE',activatedAt:at,deactivatedAt:null,
    rowVersion:newDevice.rowVersion+1,runtimeStatus:'ONLINE'};
  if(state.computeCycleStarts){
    delete state.computeCycleStarts[oldDevice.id];
    state.computeCycleStarts[newDevice.id]=at;
  }
  if(state.stoppedDevices)state.stoppedDevices=state.stoppedDevices.filter(id=>id!==newDevice.id);
  delete state.slotReplacements[oldDevice.id];
}

export function demoCapacityReplacementSource(fleet, products) {
  if (fleet.slotsUsed < fleet.slotCap) return undefined;
  const shareSkus = new Set(products.filter(product => product.productType === 'SHARE').map(product => product.id));
  return fleet.devices.filter(device => device.activatedAt != null && device.deactivatedAt == null
    && ['ACTIVE', 'ONLINE'].includes(device.status) && (device.ownershipStatus ?? 'OWNED') === 'OWNED'
    && !device.pendingDeactivate && device.sourceChannel !== 'PROMOTION_GIFT'
    && !['SHARE', 'CLOUD', 'PHONE', 'MOBILE'].includes(device.deviceType) && !shareSkus.has(device.productCode?.toLowerCase()))
    .sort((a, b) => (a.dailyUsdt ?? 0) - (b.dailyUsdt ?? 0) || a.id - b.id)[0];
}

// Apply a selected preview preset once. Reads and saved-state imports never issue a gift.
export function setDemoPromotionReward(url,locale,state,now,selection) {
  const {orderNo,obligationId,productNo}=demoPromotionGift;
  const needsReservation=selection!=='CANCELLED'&&!(selection==='ISSUED'&&state.promotionGift);
  if(needsReservation&&demoAccountOrders(url,locale,state,now).some(row=>row.orderNo===orderNo&&row.paymentStatus==='PAID')){
    // Size the selected paid history before changing the retained order, timestamp or receipt.
    const reserved={...state,promotionRewardState:selection,promotionGift:null};
    const {slotsUsed,slotCap,devices}=demoFleetFacts(url,locale,reserved);
    if(slotsUsed>slotCap){
      // Only a full preset's synthetic filler can give way to the reservation.
      const filler=devices.findLast(device=>[44,45,46,48,49,50].includes(device.id)&&device.activatedAt!==null);
      if(!filler)return false;
      state.fleetSeed=state.fleetSeed.filter(device=>device.id!==filler.id);
    }
    if(selection==='ISSUED'){
      const id=state.deviceSequence=(state.deviceSequence??1000)+1;
      const instanceNo='PG-'+createHash('sha256').update(obligationId+':0').digest('hex').slice(0,48);
      state.promotionGift={productNo,at:now,deviceIds:[id],instances:[instanceNo]};
    }
  }
  if(selection!=='ISSUED')delete state.promotionGift;
  state.promotionRewardState=selection;
  state.promotionRewardAt=now;
  return true;
}

export function demoAssignablePurchaseSlots(url,locale,state) {
  const fleet=demoFleetFacts(url,locale,state);
  return Math.max(0, fleet.slotCap - fleet.slotsUsed);
}

export function demoPurchasePlacement(quantity, assignableSlots) {
  return { assignableSlots, inventoryQuantity: Math.max(0, quantity - assignableSlots) };
}

// Price estimates do not reserve slots. Both payment rails place the paid order against the fleet at delivery.
export function demoOrderDelivery(state, order, now, assignableSlots) {
  const ids = order.lineItems.flatMap((line, i) => Array.from({ length:line.quantity },
    (_, unit) => demoOrderDeviceId(state, demoOrderDeviceInstance(order.orderNo, i, unit))));
  const { inventoryQuantity } = demoPurchasePlacement(ids.length, assignableSlots);
  const activatedQuantity = ids.length - inventoryQuantity;
  return {
    canonicalStatus: inventoryQuantity > 0 ? 'inventory' : 'activated',
    activationStatus: inventoryQuantity > 0 ? 'INVENTORY' : 'ACTIVATED',
    activatedAt: inventoryQuantity > 0 ? null : now,
    activatedQuantity, inventoryQuantity,
    activatedDeviceIds: ids.slice(0, activatedQuantity),
    inventoryDeviceIds: ids.slice(activatedQuantity),
  };
}

export function demoPaidOrderDelivery(order) {
  const { canonicalStatus, activationStatus, activatedDeviceIds, inventoryDeviceIds, activatedQuantity, inventoryQuantity } = order;
  return { canonicalStatus, activationStatus, ...(activatedDeviceIds && { activatedDeviceIds, inventoryDeviceIds, activatedQuantity, inventoryQuantity }) };
}

// Detail-page live activity (PRD §7.2.2; the backend follows the same rule, uvel-docs B24). Derived from
// product + clock, so every poll and tab agrees. Sales come from a sparse per-minute purchase stream of
// about 1.2 × √cumulative a day, so the 24h / 30m counts change only when a sale enters or leaves its
// window. Viewers never drop below 200: each product's floor is 200 plus a sales-scaled and a per-product
// part, and the count drifts smoothly up to 25% above that floor, a few people per 4-second poll.
const demoNoise=(...parts)=>{let h=0x811c9dc5;for(const c of parts.join(':')){h^=c.charCodeAt(0);h=Math.imul(h,0x01000193);}
  h^=h>>>16;h=Math.imul(h,0x85ebca6b);h^=h>>>13;h=Math.imul(h,0xc2b2ae35);h^=h>>>16;return (h>>>0)/4294967296;};
function demoLiveActivity(product,now) {
  const daily=1.2*Math.sqrt(product.sold), minute=Math.floor(now/60000);
  let sales24h=0,sales30m=0;
  for(let m=minute-1439;m<=minute;m++) if(demoNoise(product.id,'sale',m)<daily/1440){sales24h++;if(m>minute-30)sales30m++;}
  sales24h=Math.min(sales24h,product.sold);
  const curve=(period,low,high)=>{const x=now/period,k=Math.floor(x),f=x-k,ease=f*f*(3-2*f),at=i=>low+demoNoise(product.id,period,i)*(high-low);return at(k)+(at(k+1)-at(k))*ease;};
  const floor=200+Math.round(daily*.8)+Math.round(demoNoise(product.id,'viewers')*20);
  return {viewers:Math.max(200,Math.round(floor+curve(150_000,0,floor*.25)+curve(15_000,-1.5,1.5))),sales24h,sales30m:Math.min(sales24h,Math.max(1,sales30m))};
}

function demoReplacementAssignmentsPath(state) {
  return ['app','cycles'].includes(state.computeState??'app')?'/api/tasks/assignments':'/api/tasks/v2/assignments';
}

function demoActiveSlotReplacementTask(assignment) {
  const task=assignment?.currentTask;
  return ['CLAIMED','RUNNING'].includes(task?.status)?task:null;
}

function demoSlotReplacementTiming(assignment) {
  if(!assignment||assignment.recoveryPending||assignment.simulationState==='WAITING_CONFIG')return 'UNKNOWN';
  if(demoActiveSlotReplacementTask(assignment))return 'PENDING';
  const task=assignment.currentTask;
  if(!task||['COMPLETED','FAILED','CANCELLED'].includes(task.status))return 'IMMEDIATE';
  return 'UNKNOWN';
}

// Read the effective task projection used by the preview before changing the source or payment.
export function demoReplacementSourceCheck(source, state, external, read) {
  if(source?.activatedAt==null)return {assignment:null,refusal:null};
  const path=demoReplacementAssignmentsPath(state);
  const projection=read(path);
  const assignment=projection.devices.find(row=>row.deviceId===source.id);
  const task=assignment?.currentTask;
  if(path==='/api/tasks/v2/assignments'){
    if(assignment?.recoveryPending)return {assignment,refusal:'COMPUTE_V2_LEGACY_REQUEST_UNRESOLVED'};
    const drained=!task||(task.startedAt==null?task.status==='FAILED':['COMPLETED','FAILED','CANCELLED'].includes(task.status));
    return {assignment,refusal:drained?null:'COMPUTE_V2_DEVICE_BUSY'};
  }
  const busy=external&&[source.status,source.runtimeStatus,task?.status].some(status=>['RUNNING','BUSY'].includes(status));
  return {assignment,refusal:busy?'SIMULATED_DEVICE_BUSY':null};
}

/** Mutable state belongs only to the loopback demonstration server. */
export function demoFixture(url,locale,state,request,now=Date.now()) {
  const pathname=url.pathname;
  if((pathname==='/api/app/download-clicks'||pathname==='/api/app/presence/heartbeat')&&request.method()==='POST')
    return null;
  state.previewFactsAt??=demoStartedAt;
  state.walletLegacySeed??=false;
  if(Object.values(state.slotReplacements??{}).some(pair=>pair.taskEndsAt<=now)
    ||Object.values(state.slotReplacementTasks??{}).some(task=>task.completedAt==null&&Date.parse(task.completableAt)<=now))
    demoFleetFacts(url,locale,state);
  const iso=new Date(now).toISOString();
  const empty=state.dataState==='empty';
  const products=demoProducts(state,url.origin);
  if (pathname === '/api/config/phone-tiers') return { tiers: [1,2,3,4,5].map(tier => ({
    tier, name:`Tier ${tier}`, baseRateUsdt:[.02,.04,.06,.09,.12][tier-1], baseRateNex:tier*.1, effectiveAt:iso,
  })), sources:['Local prototype demo'] };
  if (pathname === '/api/config/home-display') return previewHomeDisplay(state, now);
  const socialProduct = pathname.match(/^\/api\/storefront\/products\/([^/]+)\/social-proof$/);
  if (socialProduct) {
    const product = products.find(item => item.id === decodeURIComponent(socialProduct[1]));
    if (!product) return undefined;
    const sold = empty ? 0 : product.sold;
    return { ...authority, source:'nx_product/nx_order/nx_order_item', productName:product.name,
      cumulativeSales:sold, windowDays:Number(url.searchParams.get('windowDays') || 30),
      windowSales:Math.floor(sold / 3), liveActivity:demoLiveActivity({id:product.id,sold},now) };
  }
  const base=(pathnameOverride=pathname)=>reviewFixture(new URL(pathnameOverride,url.origin),locale,state,request);
  const referralConfig=()=>{
    const config=base('/api/config/referral-rewards');
    const scenario=state.referralRewardConfigState??'legacy';
    const welcomeGift={...config.welcomeGift,usdtAmount:5,nexAmount:20};
    if(scenario==='legacy')return {...config,welcomeGift};
    const enabled=scenario!=='disabled';
    const delayHours=scenario==='delayed'?2:0;
    return {...config,enabled,autoSettle:scenario!=='manual',
      welcomeGift:{...welcomeGift,usdtAmount:enabled?5:0,nexAmount:enabled?20:0,delayHours,
        freezeUntilFirstOrder:scenario!=='unfrozen'},
      inviterReward:{...config.inviterReward,nexAmount:enabled?config.inviterReward.nexAmount:0,delayHours}};
  };
  if(pathname==='/api/app/network/device-rank' && state.deviceRankState==='configured') {
    return reviewFixture(url,locale,state,request,previewHomeDisplaySample(state,now).online);
  }
  const fleetDevices=()=>demoFleetFacts(url,locale,state,previewAccountId(state,request.headers?.()??{})).devices;
  if(state.fleetState==='earning-credit'&&pathname.startsWith('/api/tasks/receipts')&&!state.fleetSeed)fleetDevices();
  // Reconcile due cycles before any fixture response can read or change the wallet.
  const computeFacts=(state.computeState??'app')==='app'?null:demoComputeFacts(state,now,fleetDevices);
  if(computeFacts){
    const compute=computeDemo(url,state,request,now,computeFacts);
    if(compute!==undefined)return compute;
  }
  if (pathname === '/api/growth/day-one/page-observations/s1-roi' && request.method() === 'POST') {
    const accountId = previewAccountId(state, request.headers?.() ?? {});
    const { productNo } = request.postDataJSON();
    const product = products.find(item => item.id === productNo);
    const roi = demoDayOneSnapshot(state, accountId, now, locale).quests.find(row => row.questCode === 'view_product_roi');
    const recorded = !!accountId && roi?.eligible === true && roi.status === 'PENDING'
      && product?.seriesCode === 'S1' && product.releaseState === 'AVAILABLE'
      && product.purchaseBlockedReason !== 'PRODUCT_SPECS_UNAVAILABLE' && product.dailyEarn > 0;
    if (recorded) {
      const observations = (state.dayOneObservedRoi ??= {})[accountId] ??= {};
      observations[roi.instanceKey] ??= productNo;
    }
    return {accepted:true,recorded};
  }
  if(pathname.startsWith('/api/growth/day-one/page-observations/'))return {accepted:true,recorded:true};
  if(pathname.startsWith('/api/trial/')) {
    const fleet=demoFleetFacts(url,locale,state);
    return trialDemo(url,locale,state,request,fleet.slotsUsed>=fleet.slotCap,empty?[]:products,
      (productNo,isTrialProduct)=>requireDemoPurchase(state,products,[{productNo,quantity:1}],now,true,request.verifiedPayment?.quotaHold,isTrialProduct));
  }
  // Mirrors AppCanonicalBoundaryService.replaceDevice (cancel = the same method with cancel=true).
  const slotReplacement=pathname.match(/^\/api\/devices\/slot-replacement(\/cancel)?$/);
  if(slotReplacement&&request.method()==='POST'){
    const cancel=Boolean(slotReplacement[1]);
    const {oldDeviceId,newDeviceId,oldExpectedVersion:oldVersion,newExpectedVersion:newVersion}=request.postDataJSON()??{};
    const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
    if(![oldDeviceId,newDeviceId].every(id=>Number.isInteger(id)&&id>0)||oldDeviceId===newDeviceId)fail(422,'DEVICE_ID_REQUIRED');
    if(![oldVersion,newVersion].every(version=>Number.isInteger(version)&&version>=0))fail(422,'DEVICE_VERSION_REQUIRED');
    const key=request.headers?.()['idempotency-key']?.trim();
    if(!key)fail(422,'IDEMPOTENCY_KEY_REQUIRED');
    if(key.length>128)fail(422,'IDEMPOTENCY_KEY_INVALID');
    if(previewAccountId(state,request.headers())!==demoAccountId)fail(403,'DEVICE_FORBIDDEN');
    // Replace and cancel are separate idempotency scopes; a replay returns the first result.
    const command=(cancel?'slot-replacement-cancel:':'slot-replacement:')+key;
    const identity=JSON.stringify([oldDeviceId,newDeviceId,oldVersion,newVersion]);
    const prior=state.deviceActivationReceipts?.[command];
    if(prior){
      if(prior.identity!==identity)refuse('IDEMPOTENCY_KEY_CONFLICT');
      return prior.receipt;
    }
    const fleet=demoFleetFacts(url,locale,state);
    const oldDevice=fleet.devices.find(row=>row.id===oldDeviceId),newDevice=fleet.devices.find(row=>row.id===newDeviceId);
    if(!oldDevice||!newDevice||[oldDevice,newDevice].some(device=>(device.ownershipStatus??'OWNED')!=='OWNED'))fail(403,'DEVICE_FORBIDDEN');
    if(oldDevice.rowVersion!==oldVersion||newDevice.rowVersion!==newVersion)refuse('DEVICE_VERSION_CONFLICT');
    if([oldDevice,newDevice].some(device=>['PHONE','MOBILE'].includes(device.deviceType)))refuse('DEVICE_REPLACEMENT_STATE_CHANGED');
    const replacements=state.slotReplacements??={},activations=state.deviceActivations??={};
    const successor=replacements[oldDeviceId]?.newDeviceId;
    let status;
    if(cancel){
      if(successor!==newDeviceId||!oldDevice.pendingDeactivate)refuse('DEVICE_REPLACEMENT_STATE_CHANGED');
      // cancelDeactivation bumps the old device's row_version; the new device stays in inventory untouched.
      activations[oldDeviceId]={...activations[oldDeviceId],pendingDeactivate:false,rowVersion:oldVersion+1};
      delete replacements[oldDeviceId];
      status='CANCELLED';
    }else{
      if(!['ACTIVE','ONLINE','BUSY','RUNNING','OFFLINE'].includes(oldDevice.status)||oldDevice.activatedAt==null
          ||oldDevice.deactivatedAt!=null||oldDevice.pendingDeactivate||newDevice.activatedAt!=null
          ||!['INACTIVE','INVENTORY','DEACTIVATED'].includes(newDevice.status)
          ||successor!=null||Object.values(replacements).some(pair=>pair.newDeviceId===newDeviceId)
          ||fleet.slotsUsed>fleet.slotCap)refuse('DEVICE_REPLACEMENT_STATE_CHANGED');
      const {assignment,refusal}=demoReplacementSourceCheck(oldDevice,state,false,
        path=>demoFixture(new URL(path,url.origin),locale,state,{...request,method:()=>'GET'},now));
      if(refusal==='COMPUTE_V2_LEGACY_REQUEST_UNRESOLVED')refuse(refusal);
      const task=demoActiveSlotReplacementTask(assignment);
      if(task){
        const taskEndsAt=typeof task.completableAt==='number'?task.completableAt:Date.parse(task.completableAt);
        if(!computeFacts)retainDemoSlotReplacementTask(state,oldDevice,now,task);
        // deactivateAfterTask with an active task: the old device keeps its slot and only gets pending_deactivate.
        activations[oldDeviceId]={...activations[oldDeviceId],pendingDeactivate:true};
        replacements[oldDeviceId]={newDeviceId,taskNo:task.taskNo,taskEndsAt,...(computeFacts&&{computeCycle:true})};
        status='PENDING';
      }else{
        completeDemoSlotReplacement(state,oldDevice,newDevice,now);
        status='COMPLETED';
      }
    }
    const receipt={status,oldDeviceId,newDeviceId};
    (state.deviceActivationReceipts??={})[command]={identity,receipt};
    return receipt;
  }
  const deactivation=pathname.match(/^\/api\/device\/(\d+)\/deactivate$/);
  if((deactivation||pathname==='/api/devices/activate')&&request.method()==='POST'){
    const {deviceId:requestedDeviceId,expectedVersion,clientMaxDevices=null}=request.postDataJSON();
    const deviceId=deactivation?Number(deactivation[1]):requestedDeviceId;
    const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
    if(deactivation&&previewAccountId(state,request.headers())!==demoAccountId)fail(403,'DEVICE_FORBIDDEN');
    if(!Number.isInteger(deviceId)||deviceId<=0)fail(422,'DEVICE_ID_REQUIRED');
    if(!Number.isInteger(expectedVersion)||expectedVersion<0)fail(422,'DEVICE_VERSION_REQUIRED');
    const key=request.headers?.()['idempotency-key']?.trim();
    if(!key)fail(422,'IDEMPOTENCY_KEY_REQUIRED');
    if(key.length>128)fail(422,'IDEMPOTENCY_KEY_INVALID');
    const command=(deactivation?'deactivate:':'activate:')+key;
    const identity=JSON.stringify([deviceId,expectedVersion,clientMaxDevices]);
    const prior=state.deviceActivationReceipts?.[command];
    if(prior){
      if(prior.identity!==identity)refuse('IDEMPOTENCY_KEY_CONFLICT');
      return prior.receipt;
    }
    const fleet=demoFleetFacts(url,locale,state);
    const device=fleet.devices.find(row=>row.id===deviceId);
    if(!device)fail(404,'DEVICE_NOT_FOUND');
    if(deactivation){
      if((device.ownershipStatus??'OWNED')!=='OWNED')fail(403,'DEVICE_FORBIDDEN');
      if(state.slotReplacements?.[deviceId])refuse('DEVICE_REPLACEMENT_PENDING');
      const alreadyDeactivated=device.status==='DEACTIVATED';
      if(!alreadyDeactivated){
        if(device.activatedAt===null)refuse('DEVICE_STATE_CONFLICT');
        if(device.rowVersion!==expectedVersion)refuse('DEVICE_VERSION_CONFLICT');
        const {refusal}=demoReplacementSourceCheck(device,state,true,
          path=>demoFixture(new URL(path,url.origin),locale,state,{...request,method:()=> 'GET'},now));
        if(refusal)refuse(refusal);
        (state.deviceActivations??={})[deviceId]={status:'DEACTIVATED',runtimeStatus:'OFFLINE',activatedAt:null,
          deactivatedAt:now,pendingDeactivate:false,rowVersion:expectedVersion+1};
      }
      const receipt={deviceId,instanceNo:device.instanceNo,status:'DEACTIVATED',
        rowVersion:device.rowVersion+Number(!alreadyDeactivated),alreadyDeactivated};
      (state.deviceActivationReceipts??={})[command]={identity,receipt};
      return receipt;
    }
    if(device.rowVersion!==expectedVersion)refuse('DEVICE_VERSION_CONFLICT');
    if(Object.values(state.slotReplacements??{}).some(pair=>pair.newDeviceId===deviceId))refuse('DEVICE_REPLACEMENT_PENDING');
    if(['PHONE','MOBILE'].includes(device.deviceType))refuse('PHONE_CALIBRATION_ACTIVATION_REQUIRED');
    const alreadyActive=device.activatedAt!==null;
    if(!alreadyActive){
      if(clientMaxDevices>fleet.slotCap||fleet.slotsUsed>=fleet.slotCap)refuse('DEVICE_SLOT_CAP_EXCEEDED');
      (state.deviceActivations??={})[deviceId]={status:'ACTIVE',activatedAt:now,deactivatedAt:null,rowVersion:expectedVersion+1,runtimeStatus:'ONLINE'};
      if(computeFacts)(state.computeCycleStarts??={})[deviceId]=now;
      if(state.stoppedDevices)state.stoppedDevices=state.stoppedDevices.filter(id=>id!==deviceId);
    }
    const receipt={deviceId,instanceNo:device.instanceNo,status:alreadyActive?device.status:'ACTIVE',
      activeCount:fleet.slotsUsed-fleet.reservedSlotCount-fleet.trialSlotCount+Number(!alreadyActive),
      slotCap:fleet.slotCap,rowVersion:expectedVersion+Number(!alreadyActive),alreadyActive};
    (state.deviceActivationReceipts??={})[command]={identity,receipt};
    return receipt;
  }
  const bank=bankDemo(url,state,request);if(bank!==undefined)return bank;
  const milestoneClaim=pathname.match(/^\/api\/points\/milestones\/(\d+)\/claim$/);
  const commandKey=request.headers?.()['idempotency-key']||request.headers?.()['Idempotency-Key'];
  // History uses PENDING for orders without a payment record. Command receipts have no selected rail.
  const orderReceiptProjection=order=>order?.paymentMethod==='PENDING'?{...order,paymentMethod:null}:order;
  const remember=(operation,targetId,response,order)=>{
    if(commandKey){state.commands??={};state.commands[commandKey]={idempotencyKey:commandKey,operation,targetId,status:'SUCCEEDED',order:structuredClone(orderReceiptProjection(order)),response:structuredClone(response)};}
    return response;
  };
  if(pathname.startsWith('/api/promotion-commands/'))return state.commands?.[decodeURIComponent(pathname.split('/').pop())]||{idempotencyKey:decodeURIComponent(pathname.split('/').pop()),operation:url.searchParams.get('operation'),targetId:url.searchParams.get('targetId'),status:'NOT_FOUND',order:null};
  // Event commands authenticate and replay by account in demoH4EventResponse, even if an order used the same key.
  if(!request.verifiedPayment&&!request.tracksOrderCreate&&!milestoneClaim&&pathname!=='/api/points/sign-in'&&!pathname.startsWith('/api/app/trade-in/')
      &&request.method()==='POST'&&!/^\/api\/events\/[^/]+\/(join|claim|spin|reminder)$/.test(pathname)
      &&commandKey&&state.commands?.[commandKey])return structuredClone(state.commands[commandKey].response);
  if(pathname==='/api/config/platform'){
    const config=structuredClone(base());
    const languageState=state.launchPreview===true?'default':state.interfaceLanguagesState;
    config.interfaceLanguages=previewInterfaceLanguages(languageState);
    if(state.downloadState==='published') Object.assign(config.share.appDownload,{source:'official',officialUrl:'https://example.com/uvel',iosUrl:'https://example.com/uvel/ios',androidUrl:'https://example.com/uvel/android',version:'preview',releaseNotes:{zh:'本地预览示例链接',en:'Local preview example links'}});
    config.featureFlags.stakingVisible=false;
    config.featureFlags.homeWeeklyPromoEnabled=true;
    config.share.baseUrl='https://demo.uvel.example/ref/';
    const sample=previewHomeDisplaySample(state,now);
    Object.assign(config.publicStats,{
      registeredUsersBase:2000,registeredUsersAnchorAt:demoStartedAt,
      registeredUsersTickIntervalSec:2,registeredUsersTickStepMin:2,registeredUsersTickStepMax:4,
      virtualUserCount:0,activeJobsBase:previewActiveJobsBase(state),
    });
    config.publicStats.networkPulse={
      registeredUsers:derivedRegisteredUsers(config.publicStats,now),onlineDevices:sample.online,activeJobs:sample.activeJobs,
    };
    // Globe split and drift; the totals come from the shared home-display batch.
    const globeCenters=[['sg',236000,18,12.5],['jp',253000,22,13],['vn',163000,26,8.5],['uk',249000,16,12],['fr',208000,20,10],['de',217000,14,11],['us-ny',316000,24,17],['us-sj',284000,17,16]];
    // Old shape: nodes as weights plus the retired jitter/ratio fields. B22 shape: sharePct only.
    config.publicStats.globeDisplay=state.globeShareState==='nodes'
      ?{intervalMs:5400,nodeJitterPct:.4,activeJobsMinPct:8,activeJobsMaxPct:14,throughputMin:2.2,throughputMax:3.8,latencyJitterMs:6,centers:globeCenters.map(([id,nodes,latencyMs])=>({id,nodes,latencyMs}))}
      :{intervalMs:5400,throughputMin:2.2,throughputMax:3.8,latencyJitterMs:6,centers:globeCenters.map(([id,,latencyMs,sharePct],i)=>({id,latencyMs,sharePct:state.globeShareState==='invalid'&&i===0?sharePct-10:sharePct}))};
    if(state.globeShareState==='missing')delete config.publicStats.globeDisplay;
    // Verified aggregates feed the trust centre's platform figures; the empty fixture has none.
    const aggregate=(value,kind)=>({value,definition:'Preview figure',kind});
    config.publicStats.verified=empty?null:{activeAccounts:aggregate(8642,'COUNT'),registeredAccounts:aggregate(12480,'COUNT'),installedDevices:aggregate(3315,'COUNT'),onlineDevices:aggregate(2968,'COUNT'),completedPayoutUsdt:aggregate(1284650.5,'SUM'),capturedAt:new Date(demoStartedAt).toISOString()};
    const platform=withDemoShareChannels(config,state);
    if(state.inviteCodeRequiredState==='legacy')return platform;
    platform.inviteCodeRequired=state.inviteCodeRequiredState==='on';
    if(url.searchParams.get('snapshot')!=='true')return platform;
    const version=`preview-invite-${state.inviteCodeRequiredState}-${languageState}-${state.referralRewardConfigState??'legacy'}${state.launchPreview===true?'-launch':''}`;
    if(url.searchParams.get('knownVersion')===version)return {version,unchanged:true,platform:null,referralRewards:null};
    return {version,unchanged:false,platform,referralRewards:referralConfig()};
  }
  // Every new account gets the newcomer gift, so the register subtitle shows it even without a code.
  if(pathname==='/api/config/referral-rewards')return referralConfig();
  // Invite preview: one friend code (with a V rank) and one support-advisor code (no V rank); any other code is not found.
  const referralPreview=pathname.match(/^\/api\/public\/referrals\/([^/]+)\/preview$/);
  if(referralPreview){
    const code=decodeURIComponent(referralPreview[1]);
    const config=referralConfig();
    const {usdtAmount,nexAmount}=config.welcomeGift;
    const gift={status:config.enabled?'PENDING_REVIEW':'DISABLED',usdtAmount,nexAmount};
    const sponsor=demoRegistrationSponsor(code);
    if(sponsor)return {code,kind:sponsor.kind,sourceEnvironment:'PRODUCTION',
      sponsor:{displayName:sponsor.displayName,vRank:sponsor.vRank},gift};
    const error=new Error('REFERRAL_PREVIEW_NOT_FOUND');error.status=404;throw error;
  }
  const learning=learningDemo(url,state,request);if(learning!==undefined)return learning;
  const account=accountDemo(url,locale,state,request);if(account!==undefined)return account;
  const risk=riskDemo(url,locale,state,request);if(risk!==undefined)return risk;
  const settledTasks=()=>computeFacts?.postedTasks??demoSettledTasks(state,state.previewFactsAt);
  if(pathname==='/api/app/home/overview') {
    const overview=structuredClone(base());
    if(state.fleetState==='earning-credit'&&!state.fleetSeed)demoFleetFacts(url,locale,state);
    const tasks=demoWithEarningReceiptTasks(state,settledTasks());
    overview.earnings=demoTaskPeriods(tasks,now);
    overview.earningsLedger=tasks.slice().sort((a,b)=>b.completedAt-a.completedAt).slice(0,15)
      .map(task=>({id:task.taskNo,client:task.client,model:task.simulation?task.taskName:task.model,rewardUsdt:task.amount,
        completedAt:new Date(task.completedAt).toISOString(),synthetic:false}));
    overview.marketBoard={
      workloads:[
        {code:'IG',name:'SDXL Turbo',unit:null,price:.003,deltaPct:4.2,sparkline:[.4,.5,.42,.55,.6,.7,.72],flagshipDeltaPct:null},
        {code:'LL',name:'Llama 70B',unit:null,price:.0024,deltaPct:18.7,sparkline:[.3,.35,.4,.42,.6,.78,.88],flagshipDeltaPct:null},
        {code:'VG',name:'Video generation',unit:null,price:.1,deltaPct:-1.2,sparkline:[.8,.75,.78,.72,.7,.72,.69],flagshipDeltaPct:null},
        {code:'FT',name:'LoRA fine-tune',unit:null,price:.06,deltaPct:0,sparkline:[.5,.52,.49,.51,.5,.5,.5],flagshipDeltaPct:null},
        {code:'EM',name:'BGE-M3',unit:null,price:.0008,deltaPct:2.1,sparkline:[.4,.45,.4,.5,.52,.55,.57],flagshipDeltaPct:null},
        {code:'SP',name:'Whisper v3',unit:null,price:.0003,deltaPct:-.6,sparkline:[.56,.55,.57,.53,.52,.53,.5],flagshipDeltaPct:null},
      ],
      deviceRankings:[
        ...(state.catalogState==='sku-series'?[previewDefaultTrialSku,demoS1VariantNo]:['stellarbox-pro','stellarbox-s1']).map((productNo,index)=>{
          const {name,dailyEarn,dailyEstimateLowUsdt,dailyEstimateHighUsdt,imageUrl}=previewDeviceProduct(products,productNo);
          const kind=productNo===demoS1VariantNo?'stellarbox-s1':productNo;
          return {rank:index+1,kind,productNo,name,dailyUsdt:dailyEarn,dailyEstimateLowUsdt,dailyEstimateHighUsdt,bestFor:null,imageUrl};
        }),
        {rank:3,kind:'phone',name:null,dailyUsdt:.06,dailyEstimateLowUsdt:null,dailyEstimateHighUsdt:null,bestFor:null},
      ],
    };
    if(!empty){
      const devices=demoFleetFacts(url,locale,state,previewAccountId(state,request.headers?.()??{})).devices;
      const points=demoTeamNetworkMembers(state,now).reduce((sum,member)=>sum+member.monthComputePoints,0);
      overview.doTheMath=previewDoTheMath(devices,products,product=>demoSkuPurchaseRules(state,product,points,now).eligible);
      overview.onGrid={clients:[{id:'demo-grid-1',name:'Demo Studio',model:'SDXL Turbo',city:'Tokyo',gpus:30},{id:'demo-grid-2',name:'Demo Lab',model:'Llama 70B',city:'Singapore',gpus:57}],activeDevices:3206,perSecUsdt:.028};
    }
    overview.onGrid.activeJobs=previewHomeDisplaySample(state,now).activeJobs;
    return overview;
  }
  if(pathname==='/api/store/bundle-discount')return {source:'server',serverCanonical:true,policyVersion:1,tiers:bundleDiscountTiers};
  const finance=financeDemo(url,state,request);
  if(finance!==undefined){
    if(pathname==='/api/exchange')finance.wallet.nexAvailable=demoWalletNex(state,now);
    return finance;
  }
  const rankGuideEdition = state.rankGuideEdition ?? (usesRankPreset(state) ? 'revised' : 'original');
  const rankPolicy=rankPolicyDemo(url,locale,rankGuideEdition,state.rankReviewState!=='off');if(rankPolicy!==undefined)return rankPolicy;
  const teamGuides=teamGuidesDemo(url,locale,request,path=>demoFixture(new URL(path,url.origin),locale,state,request),rankGuideEdition);if(teamGuides!==undefined)return teamGuides;
  const ambassador=ambassadorDemo(url,state,request,locale);if(ambassador!==undefined)return ambassador;
  const read=path=>demoFixture(new URL(path,url.origin),locale,state,{method:()=>'GET',headers:()=>request.headers?.()??{},postDataJSON:()=>({})});
  const networkMembers=()=>usesRankPreset(state)?rankPresetTeamMembers(state,now):demoTeamNetworkMembers(state,now);
  const walletBills=(giftHoldState=null)=>{
    const order=demoHasLongBillRefs(state)&&!empty&&state.accountDeletionState!=='clear'
      ?demoAccountOrders(url,locale,state,now).find(row=>row.orderNo===longBillOrderNo&&row.canonicalStatus==='refunded'):null;
    const longRefs=order?[
      [order.orderNo,'USDT','OUT',order.amountUsdt,'ORDER_PURCHASE','purchase',order.paidAt],
      [order.refundBillNo,'USDT','IN',order.refundAmountUsdt,'ORDER_REFUND','refund',order.refundedAt],
    ]:[];
    const learningBill=demoLongLearningBill(url,state);
    if(learningBill)longRefs.push(learningBill);
    if(state.fleetState==='earning-credit'&&!state.fleetSeed)demoFleetFacts(url,locale,state);
    return demoWalletBills(state,now,state.previewFactsAt,settledTasks(),[...longRefs,...demoEarningBillRefs(state)],giftHoldState,
      previewAccountId(state,request.headers?.()??{}));
  };
  const referralFacts=(limit=10)=>{
    const rewards=demoReferralLedger(walletBills(),limit);
    const invitedCount=demoH4TeamMembers(state,now).filter(member=>member.layer===1).length;
    const config=referralConfig();
    return {referralCode:'UVELDEMO',rewardEnabled:config.enabled,inviterRewardNex:config.inviterReward.nexAmount,
      invitedCount,pendingCount:state.accountDeletionState==='clear'?0:Math.max(0,invitedCount-rewards.settledCount),...rewards};
  };
  const auxiliary=auxiliaryDemo(url,locale,state,request,read,walletBills,fleetDevices,referralFacts,networkMembers);if(auxiliary!==undefined)return auxiliary;
  const staking=stakingDemo(url,state,request);if(staking!==undefined)return staking;
  const support=supportDemo(url,locale,state,request);if(support!==undefined)return support;
  const secondary=secondaryDemo(url,state,request,walletBills);
  if(secondary!==undefined)return secondary;
  if(pathname==='/api/config/v-ranks') {
    const data=structuredClone(base());
    const preset=rankPresetResponse(pathname,data,state,now);
    if(preset!==undefined)return preset;
    const own=[0,demoV1SelfComputePoints,640,2000,4000,8000,16000,32000,64000],team=[0,1280,6400,20000,64000,160000,480000,1280000,3200000];
    data.ranks=data.ranks.map((rank,index)=>({...rank,cultivationBonus:rank.rewards.filter(reward=>reward.type==='UVT').reduce((sum,reward)=>sum+reward.amount,0),selfComputePoints:own[index],teamComputePoints:team[index]}));
    return data;
  }
  if(pathname==='/api/team/rank') {
    const data=structuredClone(base());
    const productPoints=new Map(products.map(product=>[product.id,product.computePoints]));
    const selfComputePoints=demoAccountOrders(url,locale,state,now).filter(order=>demoPaidPurchase(order)&&order.paidAt<=now)
      .reduce((sum,order)=>sum+(order.computePoints??order.lineItems.reduce((total,line)=>total+(productPoints.get(line.sku)??0)*line.quantity,0)),0);
    const preset=rankPresetResponse(pathname,data,state,now,selfComputePoints);
    if(preset!==undefined)return preset;
    const {rank}=demoH4Account(state);
    const members=demoH4TeamMembers(state,now).filter(member=>member.layer<=7);
    const direct=members.filter(member=>member.layer===1);
    const directRefs=direct.filter(member=>member.lifetimeComputePoints>=demoV1SelfComputePoints).length;
    const vDownlineCounts={};
    for(const member of direct)vDownlineCounts[member.vRank]=(vDownlineCounts[member.vRank]??0)+1;
    const teamComputePoints=members.reduce((sum,member)=>sum+member.lifetimeComputePoints,0);
    return {...data,rankCode:'V'+rank,progress:{...data.progress,directRefs,vDownlineCounts,selfComputePoints,teamComputePoints}};
  }
  if(pathname==='/api/team/binary'){
    const preset=usesRankPreset(state);
    const members=preset?networkMembers():demoH4TeamMembers(state,now);
    const legs=demoBinaryLegMembers(members,preset?String(previewSelectedAccountId(state)):demoAccountId);
    const direct=members.filter(member=>member.layer===1);
    const trackAMembers=direct.filter(member=>member.leg==='A').length;
    const trackBMembers=direct.filter(member=>member.leg==='B').length;
    const asOfDate=demoTeamBusinessDate(now);
    const month=asOfDate.slice(0,7);
    const monthEnd=new Date(Date.UTC(Number(asOfDate.slice(0,4)),Number(asOfDate.slice(5,7)),0)).getUTCDate();
    const matches=demoCommissionGroups(state,state.previewFactsAt).filter(event=>event.kind==='binary');
    const consumed=matches.reduce((total,match)=>total+match.orderAmountUSD,0);
    const volume=leg=>Math.max(0,legs[leg].flatMap(member=>member.paidOrders)
      .filter(order=>order.paidAt<=now&&(!preset||demoTeamBusinessDate(order.paidAt).slice(0,7)===month))
      .reduce((sum,order)=>sum+order.amountUsdt,0)-consumed);
    const trackA=volume('A'),trackB=volume('B'),threshold=1000,matchRate=.1,dailyCap=5000;
    const periodCap=dailyCap*monthEnd;
    const assignmentIncomplete=trackAMembers+trackBMembers!==direct.length||(!preset&&(!trackAMembers||!trackBMembers));
    const weakerVolume=Math.min(trackA,trackB);
    const belowThreshold=weakerVolume<threshold;
    const settlementNotDue=Number(asOfDate.slice(8))!==monthEnd;
    let blockedReason='';
    if(assignmentIncomplete)blockedReason='BINARY_LEG_ASSIGNMENT_INCOMPLETE';
    else if(belowThreshold)blockedReason='BINARY_THRESHOLD_NOT_MET';
    else if(settlementNotDue)blockedReason='F3_SETTLEMENT_NOT_DUE';
    const estimateBlocked=assignmentIncomplete||belowThreshold||settlementNotDue;
    return {...authority,source:'server',runId:null,asOfDate,trackA,trackB,trackAMembers,trackBMembers,
      trackATotalMembers:legs.A.length,trackBTotalMembers:legs.B.length,autoPlacedMembers:0,
      matchRate,threshold,dailyCap,periodCap,estimatedAmountUsdt:estimateBlocked?0:Number(Math.min(periodCap,weakerVolume*matchRate).toFixed(6)),
      settlePeriod:'monthly',residualPolicy:preset?'monthlyClear':'carryForward',spilloverEnabled:false,gvReset:'monthly',paused:false,blockedReason,
      recentMatches:matches
        .map(event=>({id:event.id,amountUsdt:event.amountUSDT,status:event.status.toUpperCase(),
          createdAt:new Date(event.ts).toISOString(),unlockAt:new Date(event.unlockAt).toISOString()}))};
  }
  if(pathname==='/auth/users/oauth/provider/available')return ['GOOGLE','APPLE','TELEGRAM'];
  if(pathname==='/api/store/catalog') {
    // The slow-read preset can outlive the session checked at the HTTP boundary.
    const accountId=previewAccountId(state,request.headers?.()??{});
    if(!accountId)throw Object.assign(new Error('AUTH_REQUIRED'),{status:401});
    const language=demoCatalogLanguage(state,accountId,url.searchParams.get('locale'));
    const catalog=state.catalogState==='empty'?[]:products;
    const revision=catalog.length?new Date(state.previewFactsAt).toISOString().slice(0,19):null;
    return {...authority,source:'nx_product',revision,products:catalog.map(product=>({
      ...product,purchaseGate:null,
      tagline:catalogTaglineTranslations[product.id]?.[language]??catalogTaglineFallbacks[product.tagline]?.[language]??product.tagline,
    }))};
  }
  if(pathname==='/api/product/phase') return {phase:'P2',source:'H1_GROWTH_RHYTHM',devOverrideAllowed:false};
  if(pathname==='/api/store/purchase-eligibility'||pathname==='/api/app/team/quota'){
    const members=demoTeamNetworkMembers(state,now);
    const teamComputePoints=members.reduce((sum,member)=>sum+member.monthComputePoints,0);
    if(pathname==='/api/store/purchase-eligibility'){
      // Trade-in recovery already checked the account before this internal read.
      if(!request.accountId&&!previewAccountId(state,request.headers?.()??{}))
        throw Object.assign(new Error('AUTH_REQUIRED'),{status:401});
      const productNo=url.searchParams.get('productNo');
      const product=products.find(item=>item.id===productNo);
      if(state.catalogState==='empty'||!product)throw Object.assign(new Error('PRODUCT_NOT_AVAILABLE'),{status:404});
      if(product.inventoryMode==='FINITE'&&product.stock<1)refuse('PRODUCT_OUT_OF_STOCK');
      return {...authority,runId:null,productNo,...demoSkuPurchaseRules(state,product,teamComputePoints,now),
        evaluatedAt:now,source:'nx_product + nx_admin_device_sku + nx_user'};
    }
    if(!['approved','catalog-error'].includes(state.quotaState))
      throw Object.assign(new Error('TEAM_QUOTA_NOT_READY'),{status:503});
    const approvedProduct=!empty&&state.quotaState==='approved'&&products.find(product=>product.id===approvedQuotaSku(state));
    if(!approvedProduct)throw Object.assign(new Error('TEAM_QUOTA_CATALOG_NOT_READY'),{status:503});
    const direct=demoH4TeamMembers(state,now).filter(member=>member.layer===1);
    return {...authority,source:'server',generatedAt:iso,facts:{rank:demoH4Account(state).rank,
      directRefs:direct.filter(member=>member.lifetimeComputePoints>=demoV1SelfComputePoints).length,
      directInvites:direct.length,activeDirect:members.filter(member=>member.layer===1).length,teamComputePoints},
      tiers:[demoHardwareQuota(approvedProduct,state,teamComputePoints,now)]};
  }
  const tradeinCuts=[25,50,75,100],tradeinRates=[75,60,45,30,15];
  if(pathname==='/api/app/trade-in/config')return {enabled:!empty,eligibility:'ALL',outputRatioCutsPct:tradeinCuts,creditRatesPct:tradeinRates,requireHigherPrice:true,maxDevicesPerOrder:1,earlyAccessEnabled:false,earlyAccessLeadDays:30,source:'server'};
  // All rows in the preview account's fleet are its own unless ownership says otherwise.
  const isTradeinSource=device=>{
    const sku=previewDeviceProduct(products,device.productCode);
    if(sku?.productType!=='DEVICE'||['SHARE','CLOUD'].includes(device.deviceType)
      ||(device.ownershipStatus??'OWNED')!=='OWNED'||device.pendingDeactivate||device.sourceChannel==='PROMOTION_GIFT')return false;
    if(device.activatedAt!=null)
      return device.deactivatedAt==null&&['ACTIVE','ONLINE','BUSY','RUNNING','OFFLINE'].includes(device.status);
    return ['INACTIVE','INVENTORY','DEACTIVATED','PENDING_ACTIVATION'].includes(device.status);
  };
  const tradeinSourcePrice=device=>previewDeviceProduct(products,device.productCode)?.price??0;
  const tradeinSourceReason=(device,product)=>{
    if(!(device.actualPaidUsdt>0))return 'SOURCE_PAID_PRICE_UNAVAILABLE';
    if(device.productCode?.toLowerCase()===product.id)return 'TARGET_MUST_DIFFER';
    const sourcePrice=tradeinSourcePrice(device);
    if(sourcePrice<=0)return 'SOURCE_CURRENT_PRICE_UNAVAILABLE';
    return product.price>sourcePrice?'OK':'HIGHER_PRICE_REQUIRED';
  };
  const tradeinTargetReason=product=>{
    if(!product||product.productType!=='DEVICE')return 'TARGET_NOT_ACTIVE';
    if(product.stock<1)return 'TARGET_OUT_OF_STOCK';
    if(!product.available)return 'TARGET_NOT_RELEASED';
    return null;
  };
  const requireTradeinE1=product=>{
    if(request.verifiedPayment)return;
    const e1=demoE1PurchaseRule(state,product,now);
    if(!e1.eligible)throw Object.assign(new Error(e1.decisionCode),{status:403});
  };
  if(pathname==='/api/app/trade-in/eligibility'){
    const {targetProductNo}=request.postDataJSON();
    const refused=empty?'TRADEIN_DISABLED':null;
    const product=refused?null:products.find(p=>p.id===targetProductNo);
    let targetReason=refused??tradeinTargetReason(product);
    if(!targetReason){
      const e1=demoE1PurchaseRule(state,product,now);
      if(!e1.eligible)targetReason=e1.decisionCode;
    }
    const sources=targetReason?[]:demoFleetFacts(url,locale,state).devices.filter(isTradeinSource).map(device=>{
      const reasonCode=tradeinSourceReason(device,product);
      return {sourceDeviceId:device.id,sourceProductName:device.name,eligible:reasonCode==='OK',reasonCode};
    });
    const eligible=sources.some(source=>source.eligible);
    return {enabled:!empty,eligible,decisionCode:targetReason??(eligible?'ELIGIBLE':'NO_ELIGIBLE_SOURCE'),
      targetProductId:product?products.indexOf(product)+1:null,targetProductNo,targetProductName:product?.name??null,
      targetPriceUsdt:product?.price??null,requireHigherPrice:true,maxDevicesPerOrder:1,sources,decisionSource:'server'};
  }
  const tradeinQuote=(sourceDeviceId,targetProductNo)=>{
    if(empty)refuse('TRADEIN_DISABLED');
    const product=products.find(p=>p.id===targetProductNo);
    const targetReason=tradeinTargetReason(product);
    if(targetReason)refuse('TRADEIN_'+targetReason);
    const device=demoFleetFacts(url,locale,state).devices.find(d=>d.id===sourceDeviceId&&isTradeinSource(d));
    if(!device)refuse('TRADEIN_SOURCE_NOT_ACTIVE_OR_NOT_OWNED');
    const reason=tradeinSourceReason(device,product);
    if(reason!=='OK'&&reason!=='HIGHER_PRICE_REQUIRED')refuse('TRADEIN_'+reason);
    requireTradeinE1(product);
    if(reason==='HIGHER_PRICE_REQUIRED')refuse('TRADEIN_'+reason);
    const sourcePrice=tradeinSourcePrice(device);
    const ratio=Math.round(device.cumulativeOutputUsdt/sourcePrice*100*1e6)/1e6,band=tradeinCuts.filter(cut=>ratio>=cut).length;
    const discount=Math.min(product.price,Math.round(sourcePrice*tradeinRates[band]/100*1e6)/1e6),payable=Math.round((product.price-discount)*1e6)/1e6,wallet=state.walletBalance??52800.64;
    return {sourceDeviceId:device.id,sourceRowVersion:device.rowVersion,targetDeviceStatus:device.activatedAt?'ACTIVE':'INACTIVE',sourceProductName:device.name,targetProductId:products.indexOf(product)+1,targetProductNo:product.id,targetProductName:product.name,sourceActualPaidUsdt:device.actualPaidUsdt,sourceCurrentPriceUsdt:sourcePrice,cumulativeOutputUsdt:device.cumulativeOutputUsdt,outputRatioPct:ratio,creditRatePct:tradeinRates[band],discountUsdt:discount,targetPriceUsdt:product.price,payableUsdt:payable,walletBalanceUsdt:wallet,walletShortfallUsdt:Math.max(0,payable-wallet),sufficientFunds:wallet>=payable,discountToWallet:false,pricingSource:'server'};
  };
  const checkReplacementSource=(sourceDeviceId,external)=>{
    const source=demoFleetFacts(url,locale,state).devices.find(device=>device.id===sourceDeviceId);
    const {assignment,refusal}=demoReplacementSourceCheck(source,state,external,
      path=>demoFixture(new URL(path,url.origin),locale,state,{method:()=>'GET',headers:()=>({})},now));
    if(refusal)refuse(refusal);
    return {source,assignment};
  };
  if(pathname==='/api/app/trade-in/quote'){
    const input=request.postDataJSON();
    return tradeinQuote(input.sourceDeviceId,input.targetProductNo);
  }
  const paid=request.verifiedPayment;
  // Keep-old-device: paid from the wallet, or delivered after a verified external payment.
  const keepingCapacity=pathname==='/api/app/trade-in/capacity-keep'&&(!paid||paid.kind==='CAPACITY_KEEP');
  if(pathname==='/api/app/trade-in/submit'||pathname==='/api/app/trade-in/capacity-replace'||keepingCapacity){
    if(!paid&&!request.walletAuthorized)refuse('PAYMENT_PASSWORD_REQUIRED');
    const replacingCapacity=pathname.endsWith('/capacity-replace');
    const input=request.postDataJSON();
    let quote;
    if(paid){
      quote=request.replacementQuote;
    }else if(replacingCapacity||keepingCapacity){
      const capacity=capacityQuote();
      if(keepingCapacity&&capacity.decision!=='CAPACITY_AVAILABLE')refuse('DEVICE_SLOT_CAP_EXCEEDED');
      if(replacingCapacity&&(capacity.decision!=='REPLACE_REQUIRED'||input.sourceDeviceId!==capacity.sourceDeviceId))refuse('CAPACITY_REPLACEMENT_SOURCE_CHANGED');
      if(typeof input.expectedPayableUsdt!=='number'||Math.abs(input.expectedPayableUsdt-capacity.payableUsdt)>0.000001){
        refuse(keepingCapacity?'CAPACITY_KEEP_QUOTE_CHANGED':'CAPACITY_REPLACEMENT_QUOTE_CHANGED');
      }
      quote={...capacity,sourceDeviceId:keepingCapacity?null:capacity.sourceDeviceId,discountUsdt:0,targetDeviceStatus:'ACTIVE'};
    }else{
      quote=tradeinQuote(input.sourceDeviceId,paid?.targetProductNo??input.targetProductNo);
      if(input.expectedSourceVersion!==quote.sourceRowVersion)refuse('TRADEIN_SOURCE_VERSION_CONFLICT');
      if(!Number.isFinite(input.expectedPayableUsdt)||!Number.isFinite(input.expectedDiscountUsdt)
        ||Math.abs(input.expectedPayableUsdt-quote.payableUsdt)>0.000001||Math.abs(input.expectedDiscountUsdt-quote.discountUsdt)>0.000001)refuse('TRADEIN_QUOTE_CHANGED');
    }
    const replacement=keepingCapacity?null:checkReplacementSource(quote.sourceDeviceId,Boolean(paid));
    const currentTask=replacement?.assignment?.currentTask;
    const product=products.find(p=>p.id===quote.targetProductNo);
    const sourceSku=previewDeviceProduct(products,replacement?.source?.productCode);
    const computePoints=Math.max(0,product.computePoints-(sourceSku?.computePoints??0));
    if(paid&&Number(quote.payableUsdt).toFixed(6)!==paid.businessAmountUsdt)refuse('PURCHASE_PAYMENT_PRICING_CHANGED');
    const hardwareQuotaUsedAt=requireDemoPurchase(state,products,[{productNo:product.id,quantity:1}],now,true,paid?.quotaHold);
    if(!paid&&!quote.sufficientFunds)refuse('TRADEIN_INSUFFICIENT_FUNDS');
    if(replacingCapacity){
      const {source}=replacement;
      (state.deviceActivations??={})[source.id]={status:'INACTIVE',activatedAt:null,runtimeStatus:'OFFLINE',rowVersion:source.rowVersion+1,
        ...(paid&&{status:'INVENTORY',deactivatedAt:now,pendingDeactivate:false})};
    }else if(!keepingCapacity) (state.retiredDeviceIds||=[]).push(quote.sourceDeviceId);
    const active=quote.targetDeviceStatus==='ACTIVE',sequence=state.nextOrderNo=(state.nextOrderNo??now)+1,orderNo='DEMO-ORDER-'+sequence;
    if(!paid)postDemoWalletEntries(state,{bizNo:orderNo,bizType:'TRADE_IN_PURCHASE',asset:'USDT',direction:'OUT',
      amount:quote.payableUsdt,at:now,category:'purchase',remark:'E3 trade-in upgrade wallet payment'});
    const targetDeviceInstanceNo=demoOrderDeviceInstance(orderNo);
    const targetDeviceId=state.deviceSequence=(state.deviceSequence||1000)+1;
    (state.deviceIds??={})[targetDeviceInstanceNo]=targetDeviceId;
    const canonicalStatus=active?'activated':'inventory';
    const order={...demoOrders(products,state,now)[0],orderNo,productId:quote.targetProductId,productNo:product.id,productName:product.name,quantity:1,computePoints,subtotalUsdt:product.price,unitPriceUsdt:product.price,discountUsdt:quote.discountUsdt,amountUsdt:quote.payableUsdt,paymentMethod:paid?.paymentMethod??'WALLET',orderType:keepingCapacity?'CAPACITY_KEEP':'TRADE_IN',itemCount:1,
      lineItems:[{sku:product.id,name:product.name,quantity:1,unitPriceUsdt:product.price,lineAmountUsdt:product.price}],tradeinNo:keepingCapacity?null:'DEMO-TRADEIN-'+sequence,sourceDeviceId:quote.sourceDeviceId,targetDeviceId,targetDeviceInstanceNo,
      paymentStatus:'PAID',orderStatus:'COMPLETED',activationStatus:active?'ACTIVATED':'INVENTORY',canonicalStatus,placedAt:paid?.createdAt??now,expiresAt:null,paidAt:paid?.paidAt??now,inventoryUsedAt:now,hardwareQuotaUsedAt,activatedAt:active?now:null,
      ...(paid&&{paymentNo:paid.intentNo,paidTotalUsdt:paid.totalUsdt,
        replacementDevice:{deviceType:product.productType,gpuModel:product.gpu,
          vramTotalGb:Number.parseInt(product.vram,10),basePowerW:Number.parseInt(product.power,10),
          status:quote.targetDeviceStatus,runtimeStatus:active?'ONLINE':'OFFLINE',lastSeenAt:active?now:null,
          purchasedAt:now,sourceOrderNo:orderNo,
          sourceChannel:keepingCapacity?'ORDER':'TRADE_IN',pendingDeactivate:false}})};
    (state.createdOrders||=[]).unshift(order);
    if(currentTask?.status==='RUNNING'){
      if(state.computeCycleStarts)delete state.computeCycleStarts[quote.sourceDeviceId];
      recordDemoTaskCancellation(state,replacement.assignment,currentTask);
    }
    const paymentReceipt={orderNo,targetDeviceId,orderStatus:'COMPLETED',walletDebitUsdt:paid?0:quote.payableUsdt,walletBalanceAfterUsdt:demoWalletUsdt(state)};
    if(keepingCapacity)return {...paymentReceipt,operationNo:'DEMO-KEEP-'+sequence,deviceStatus:'ACTIVE'};
    const receipt={...paymentReceipt,tradeinNo:order.tradeinNo,sourceDeviceId:quote.sourceDeviceId,targetDeviceStatus:quote.targetDeviceStatus,applicationStatus:'COMPLETED',discountUsdt:quote.discountUsdt};
    return receipt;
  }
  function capacityQuote(){
    const {targetProductNo}=request.postDataJSON();
    const product=products.find(item=>item.id===targetProductNo);
    if(empty||!product||product.inventoryMode!=='FINITE'||!(product.price>0))refuse('TRADEIN_TARGET_NOT_ACTIVE');
    const reason=tradeinTargetReason(product);
    if(reason)refuse(reason==='TARGET_NOT_RELEASED'?'TRADEIN_TARGET_NOT_RELEASED':'TRADEIN_TARGET_NOT_ACTIVE');
    requireTradeinE1(product);
    const data=structuredClone(base('/api/app/trade-in/capacity-quote'));
    Object.assign(data,{targetProductId:products.indexOf(product)+1,targetProductNo:product.id,targetProductName:product.name,targetPriceUsdt:product.price});
    if(state.checkoutState==='capacity-error')throw Object.assign(new Error('CAPACITY_UNAVAILABLE'),{status:503});
    const fleet=demoFleetFacts(url,locale,state),active=fleet.devices.filter(device=>device.activatedAt!==null),full=fleet.slotsUsed>=fleet.slotCap;
    const source=demoCapacityReplacementSource(fleet,products);
    Object.assign(data,{decision:full?(source?'REPLACE_REQUIRED':'NO_ACTIVE_DEVICE'):'CAPACITY_AVAILABLE',activeDevices:active.length,maxActiveDevices:fleet.slotCap,
      sourceDeviceId:source?.id??null,sourceDeviceName:source?.name??null,
      payableUsdt:product.price,walletBalanceUsdt:state.walletBalance??52800.64,sufficientFunds:(state.walletBalance??52800.64)>=product.price});
    return data;
  }
  if(pathname==='/api/app/trade-in/capacity-quote')return capacityQuote();
  if(pathname==='/api/orders/quote') {
    const input=request.postDataJSON();
    const quantity=validateDemoOrderItems(input.items);
    const quoteProducts=input.items.map(item=>products.find(product=>product.id===item.productNo));
    if(empty||quoteProducts.some(product=>!product)){
      throw Object.assign(new Error('PROMOTION_RESOURCE_NOT_FOUND'),{status:404});
    }
    requireDemoQuoteStock(quoteProducts);
    const pricing = demoBundlePricing(input.items.map((item,index) => quoteProducts[index].price * item.quantity));
    const items=input.items.map((item,index)=>{
      const product=quoteProducts[index];
      const lineSubtotal = quoteMoney(product.price * item.quantity);
      return {...item,lineId:'demo-line-'+index,unitPriceUsdt:quoteMoney(product.price),subtotalUsdt:lineSubtotal,discountUsdt:quoteMoney(0),payableUsdt:lineSubtotal};
    });
    const subtotal=quoteMoney(pricing.subtotalUsdt);
    // phone-gift: without a chosen activity the server auto-selects the S1 phone-gift offer unless autoSelectPromotion=false.
    if(!input.activityId&&state.promoState==='phone-gift'&&input.autoSelectPromotion!==false&&items.some(item=>item.productNo==='stellarbox-s1'))input.activityId='demo-promo-0';
    const activity=input.activityId
      ? demoFixture(new URL('/api/promotions/'+input.activityId,url.origin),locale,state,request,now)
      : null;
    const matches=items.flatMap(line=>{
      const rule=activity?.rewardRules?.find(candidate=>candidate.productNo===line.productNo
        &&line.quantity>=candidate.minBuyQty);
      return rule?[{line,rule}]:[];
    });
    const activityEndsAt = activity ? Date.parse(activity.endsAt) : Infinity;
    if(input.activityId&&(!activity?.activityId||activity.state!=='ACTIVE'
        ||Date.parse(activity.startsAt)>now||!(activityEndsAt>now)
        ||activity.eligibility!=='ESTIMATE_ELIGIBLE'||!matches.length)){
      refuse('PROMOTION_NOT_ELIGIBLE_OR_UNAVAILABLE');
    }
    requireDemoPurchase(state,products,input.items,now);
    const quote={quoteId:'demo-quote-'+now+'-'+(state.quoteSequence=(state.quoteSequence||0)+1),voucherId:input.voucherId||null,quoteHash:'demo-quote-hash',serverTime:iso,expiresAt:new Date(demoQuoteDeadline(now,activityEndsAt)).toISOString(),itemCount:items.length,quantity,items,subtotalUsdt:subtotal,discountUsdt:quoteMoney(0),amountUsdt:subtotal,bundlePolicyVersion:1,activityId:input.activityId||null,activityVersion:activity?.version??null,eligibility:'ELIGIBLE',expectedRewards:[],warnings:[],reserved:false};
    for(const {line,rule} of matches){
      for(const spec of [rule.buyerReward,rule.inviterReward].filter(Boolean)){
        const {disclosure,...reward}=spec;
        quote.expectedRewards.push({lineId:line.lineId,activityId:activity.activityId,version:activity.version,
          ruleId:rule.ruleId,rewardRuleId:reward.rewardRuleId,beneficiaryRole:reward.beneficiaryRole,
          groups:1,reward,disclosure,eligibility:'ELIGIBLE',message:null});
      }
    }
    const buyerGifts = quote.expectedRewards.reduce((sum, entry) =>
      entry.beneficiaryRole === 'BUYER' && entry.reward.type === 'DEVICE' ? sum + entry.reward.quantity * entry.groups : sum, 0);
    Object.assign(quote, demoPurchasePlacement(quantity + buyerGifts, demoAssignablePurchaseSlots(url, locale, state)));
    // exclusive-voucher: the auto-selected phone-gift campaign (demo-promo-0) takes 100 off and the server drops the voucher instead of stacking it.
    // Only that campaign: a fixed 100 off a cheaper campaign line (Cloud Share 19.90) would quote a negative amount.
    // One discount source: when the campaign's reward is itself the order discount, the reward loop below applies it, once.
    const exclusivePromotion = state.promoEdgeState === 'exclusive-voucher' && input.activityId === 'demo-promo-0';
    const rewardDiscount = quote.expectedRewards.some(row => row.reward.type === 'DISCOUNT_USDT');
    const exclusiveDiscount = exclusivePromotion && !rewardDiscount ? 100 : 0;
    if (exclusivePromotion) quote.voucherId = null;
    if (exclusiveDiscount) quote.promotionDiscountUsdt = quoteMoney(exclusiveDiscount);
    const voucher = demoVoucherRedemption(state, quote.voucherId, items, pricing.subtotalUsdt, now, previewAccountId(state,request.headers?.()??{}));
    applyDemoQuotePricing(quote, pricing.discountUsdt, voucher?.discountUsdt ?? exclusiveDiscount);
    applyDemoPromotionDiscounts(quote);
    state.quotes||={};state.quotes[quote.quoteId]={...quote,voucherGrantId:voucher?.grantId};return quote;
  }
  if(pathname==='/api/genesis/state'){
    const market = genesisPublic(state);
    const history = url.searchParams.get('history');
    if(history==='listings')return {...authority,items:market.listings,nextCursor:null};
    if(history==='transactions')return {...authority,items:market.transactions,nextCursor:null};
    if(state.launchPreview===true)throw Object.assign(new Error('GENESIS_SERIES_UNAVAILABLE'),{status:503});
    return market;
  }
  if(pathname==='/api/genesis/purchase'&&request.method()==='POST')
    return genesisPurchase(state,previewAccountId(state,request.headers()),commandKey?.trim(),request.postDataJSON(),now);
  if(pathname==='/api/genesis/account'||pathname==='/api/genesis/eligibility'){
    const accountId = previewAccountId(state, request?.headers?.()??{});
    if(!accountId)throw Object.assign(new Error('AUTH_REQUIRED'),{status:401});
    if(state.launchPreview===true&&pathname==='/api/genesis/eligibility')
      throw Object.assign(new Error('GENESIS_SERIES_UNAVAILABLE'),{status:503});
    const account = genesisAccount(state,accountId,now);
    if(pathname==='/api/genesis/eligibility')return genesisEligibility(state,account.holdings.length,now);
    if(url.searchParams.has('history'))return {...authority,
      items:url.searchParams.get('history')==='orders'?account.orders:[],nextCursor:null};
    return account;
  }
  if(pathname==='/api/orders'&&(!request?.method||request.method()==='GET')) return {...authority,runId:null,source:'server',orders:demoAccountOrders(url,locale,state,now),nextCursor:null};
  if(['/api/orders','/api/orders/bundle'].includes(pathname)&&request.method()==='POST'){
    const input=request.postDataJSON(),quote=state.quotes?.[input.promotionQuoteId];
    const bundle=pathname==='/api/orders/bundle';
    let bundleItems;
    if (bundle) {
      if ((input.items == null) === (input.productNos == null) || (input.productNos != null && !Array.isArray(input.productNos))) {
        throw Object.assign(new Error('BUNDLE_PRODUCTS_INVALID'), { status: 422 });
      }
      bundleItems = input.items ?? input.productNos.map(productNo => ({ productNo, quantity: 1 }));
      validateDemoOrderItems(bundleItems, true);
    } else if (quote?.items.length > 1) {
      refuse('PROMOTION_QUOTE_INPUT_CHANGED');
    }
    // Recover the original receipt while the order is payable, even if its quote has since expired.
    const previous = quote && state.createdOrders?.find(order => order.promotionQuoteId === quote.quoteId);
    if (previous && previous.orderStatus === 'PENDING_PAYMENT' && previous.paymentStatus === 'PENDING'
        && previous.activationStatus === 'WAITING_PAYMENT' && demoOrderPaymentDeadline(previous) > now
        && previewAccountId(state, request.headers?.() ?? {}) === demoPurchasingAccountId(state)) {
      const operation = bundle ? 'createBundle' : 'createOrder';
      const sku = bundle ? null : input.productNo?.trim();
      const matches = bundle
        ? input.policyVersion === quote.bundlePolicyVersion && Number(input.expectedAmountUsdt) === Number(previous.amountUsdt)
          && bundleItems.length === previous.items.length && bundleItems.every(item => previous.items.some(line =>
            line.productNo === item.productNo.trim() && line.quantity === item.quantity))
        : !input.orderNo?.trim() && (sku || input.productId != null) && (!sku || sku === previous.productNo)
          && (input.productId == null || products[input.productId - 1]?.id === previous.productNo)
          && (input.quantity ?? 1) === previous.quantity && (input.voucherId?.trim() || null) === (previous.voucherId ?? null);
      const original = matches && Object.values(state.commands ?? {}).find(command => command.operation === operation
        && command.status === 'SUCCEEDED' && command.targetId === quote.quoteId && command.order?.orderNo === previous.orderNo);
      if (original) return remember(operation, quote.quoteId, original.response, original.order);
    }
    if (quote && Date.parse(quote.expiresAt) <= now) refuse('PROMOTION_QUOTE_EXPIRED');
    if (previous) refuse('PROMOTION_QUOTE_ALREADY_USED');
    let activityEndsAt = Infinity;
    if (quote?.activityId) {
      const activity = demoFixture(new URL('/api/promotions/'+quote.activityId,url.origin),locale,state,{...request,method:()=>'GET'},now);
      if (!activity || activity.activityId !== quote.activityId || activity.version !== quote.activityVersion) refuse('PROMOTION_QUOTE_VERSION_CHANGED');
      activityEndsAt = Date.parse(activity.endsAt);
      if (activity.state !== 'ACTIVE' || Date.parse(activity.startsAt) > now || activityEndsAt <= now) refuse('PROMOTION_ACTIVITY_CLOSED');
      if (activity.eligibility === 'INELIGIBLE') refuse('PROMOTION_ELIGIBILITY_CHANGED');
    }
    const quantityRequested=input.quantity??1;
    let productNo=input.productNo,voucherId=input.voucherId;
    if(!bundle){
      if(input.orderNo?.trim())refuse('CLIENT_MINTED_ID_REJECTED');
      productNo=productNo?.trim();
      voucherId=voucherId?.trim()||null;
      const productId=input.productId>0?input.productId:null;
      if((productId===null&&!productNo)||!Number.isInteger(quantityRequested)||quantityRequested<1||quantityRequested>100){
        throw Object.assign(new Error('ORDER_PRODUCT_OR_QUANTITY_INVALID'),{status:422});
      }
      const product=productId===null?products.find(p=>p.id===productNo):products[productId-1];
      if(empty||!product||product.price<=0||(productNo&&productNo!==product.id))refuse('PRODUCT_NOT_AVAILABLE');
      productNo=product.id;
      if(!input.promotionQuoteId){
        const original=request.recoverPendingSingle?.(product,quantityRequested,voucherId,now);
        if(original)return original;
      }
    }
    const lines=quote?.items??bundleItems??[{productNo,quantity:quantityRequested}];
    if (bundle && quote) validateDemoOrderItems(lines, true);
    const lineProducts=lines.map(line=>products.find(p=>p.id===line.productNo)),[product]=lineProducts;
    if(bundle&&(empty||lineProducts.some(p=>!p)))refuse('BUNDLE_PRODUCT_NOT_AVAILABLE');
    if(lineProducts.some(p=>!p)||lines.some(line=>!Number.isInteger(line.quantity)||line.quantity<1))throw new Error('Invalid demo order items');
    if(bundle){
      if(input.policyVersion!==1)refuse('BUNDLE_DISCOUNT_POLICY_STALE');
      if(lineProducts.some((p,i)=>p.inventoryMode==='FINITE'&&p.stock<lines[i].quantity))refuse('BUNDLE_PRODUCT_NOT_AVAILABLE');
    }else{
      const purchaseBlock=lineProducts.map(demoPurchaseBlock).find(Boolean);
      if(purchaseBlock)refuse(purchaseBlock);
      if(lineProducts.some((p,i)=>p.inventoryMode==='FINITE'&&p.stock<lines[i].quantity))refuse('PRODUCT_OUT_OF_STOCK');
      if(quote){
        if(lineProducts.some(p=>!demoE1PurchaseRule(state,p,now).eligible))refuse('PURCHASE_GATE_BLOCKED');
      }else requireDemoPurchase(state,products,lines,now);
    }
    const quantity=lines.reduce((s,l)=>s+l.quantity,0),discountRate=bundleRate(lines.length);
    if (!bundle && quantity === 1 && !(quote ? quote.voucherId : voucherId) && !quote?.activityId
        && demoTrialRequiresConversion(url, locale, state, products, product.id)) refuse(demoTrialConversionRequired);
    const pricing=demoBundlePricing(lines.map((line,index)=>lineProducts[index].price*line.quantity));
    const subtotal=pricing.subtotalUsdt;
    const voucher=demoVoucherRedemption(state,quote?quote.voucherId:voucherId,lines,subtotal,now,previewAccountId(state,request.headers?.()??{}));
    if(quote&&quote.voucherGrantId!==voucher?.grantId)refuse('VOUCHER_NOT_AVAILABLE_OR_NOT_APPLICABLE');
    const amount=Number(quote?.amountUsdt??quoteMoney(pricing.amountUsdt-(voucher?.discountUsdt??0)));
    if(bundle){
      if(!(Math.abs(input.expectedAmountUsdt-amount)<=0.000001))refuse('BUNDLE_QUOTE_STALE');
      if(lineProducts.some(p=>!p.available))refuse('BUNDLE_PRODUCT_NOT_RELEASED');
      if(lineProducts.some(p=>!demoE1PurchaseRule(state,p,now).eligible))refuse('PURCHASE_GATE_BLOCKED');
    }
    const order={...demoOrders(products,state,now)[0],orderNo:'DEMO-ORDER-'+(state.nextOrderNo=(state.nextOrderNo??now)+1),productNo:product.id,productName:product.name,quantity,subtotalUsdt:subtotal,unitPriceUsdt:product.price,discountUsdt:Number(quoteMoney(subtotal-amount)),amountUsdt:quote?quote.amountUsdt:amount,placedAt:now,
      computePoints:lines.reduce((total,line)=>total+products.find(p=>p.id===line.productNo).computePoints*line.quantity,0),orderType:lines.length>1?'BUNDLE':'SINGLE',itemCount:lines.length,lineItems:lines.map(l=>({sku:l.productNo,name:products.find(p=>p.id===l.productNo).name,quantity:l.quantity,unitPriceUsdt:products.find(p=>p.id===l.productNo).price,lineAmountUsdt:products.find(p=>p.id===l.productNo).price*l.quantity}))};
    const expiresAt = demoPaymentDeadline(now, activityEndsAt);
    if(quote)Object.assign(order,{promotionQuoteId:quote.quoteId,promotionDiscountUsdt:quote.promotionDiscountUsdt,payBy:new Date(expiresAt).toISOString(),items:quote.items.map(l=>({...l,productName:products.find(p=>p.id===l.productNo).name})),rewards:quote.expectedRewards});
    Object.assign(order,{paymentMethod:'PENDING',paidTotalUsdt:null,paymentStatus:'PENDING',orderStatus:'PENDING_PAYMENT',activationStatus:'WAITING_PAYMENT',canonicalStatus:'placed',expiresAt,paidAt:null,activatedAt:null,targetDeviceId:null,targetDeviceInstanceNo:null});
    if(voucher){
      if(voucher.voucherId==='V-DESIGN')state.voucherUsed=true;
      Object.assign(order,{voucherId:voucher.voucherId,voucherRedemption:voucher});
    }
    state.createdOrders||=[];state.createdOrders.unshift(order);
    const response=quote?orderReceiptProjection(order):bundle&&input.productNos?{orderNo:order.orderNo,orderType:'BUNDLE',itemCount:lines.length,productNos:input.productNos,subtotalUsdt:subtotal,discountRate,discountUsdt:Number((subtotal-amount).toFixed(6)),amountUsdt:amount,paidTotalUsdt:null,paymentStatus:'PENDING',orderStatus:'PENDING_PAYMENT',idSource:'server',policyVersion:1}:{orderNo:order.orderNo,subtotalUsdt:subtotal,discountUsdt:Number((subtotal-amount).toFixed(6)),amountUsdt:amount,voucherId:order.voucherId||null,voucherRedemption:order.voucherRedemption??null,paymentStatus:'PENDING',orderStatus:'PENDING_PAYMENT',idSource:'server'};
    // The checkout fixture owns ordinary create replay. Promotion readback still needs its receipt.
    if(request.tracksOrderCreate&&!quote)return response;
    return remember(lines.length>1?'createBundle':'createOrder',quote?.quoteId||order.orderNo,response,order);
  }
  const orderAction=pathname.match(/^\/api\/orders\/(DEMO-ORDER-\d+|DEMO-B84-[A-Z0-9-]+)\/(pay|cancel)$/);
  if(orderAction){
    const [,orderNo,action]=orderAction;
    let order=demoAccountOrders(url,locale,state,now).find(o=>o.orderNo===orderNo);
    if(!order) return {};
    const writable=state.createdOrders?.find(row=>row.orderNo===orderNo);
    const replay=order.paymentStatus==='PAID',amount=Number(order.amountUsdt);
    if(action==='cancel'){
      // Same rule as the backend: an already cancelled order replays its receipt; any other settled order cannot be cancelled.
      if(order.paymentStatus==='CANCELLED'&&order.orderStatus==='CANCELLED')return remember('cancelOrder',orderNo,{...(order.promotionQuoteId?orderReceiptProjection(order):{}),...authority,source:'server',
        orderNo,orderStatus:'CANCELLED',paymentStatus:'CANCELLED',idempotent:true},order);
      if(order.paymentStatus!=='PENDING')refuse('ORDER_NOT_CANCELLABLE');
      (state.orderStatuses??={})[orderNo]='cancelled';
      if(writable){
        order=Object.assign(writable,{canonicalStatus:'cancelled',paymentStatus:'CANCELLED',orderStatus:'CANCELLED',
          activationStatus:'WAITING_PAYMENT',paidAt:null,activatedAt:null});
      }
      return remember('cancelOrder',orderNo,{...(order.promotionQuoteId?orderReceiptProjection(order):{}),...authority,source:'server',
        orderNo,orderStatus:'CANCELLED',paymentStatus:'CANCELLED',idempotent:false},order);
    }
    const accountId=previewAccountId(state,request.headers?.()??{});
    const paymentNo='DEMO-PAY-'+orderNo,paymentMethod=amount===0?'VOUCHER':'UVEL_WALLET',paidTotalUsdt=amount.toFixed(2);
    if(replay){
      if(order.orderStatus!=='COMPLETED'||!['ACTIVATED','INVENTORY'].includes(order.activationStatus))refuse('ORDER_NOT_PAYABLE');
      if(order.paymentNo!==paymentNo)refuse('ORDER_PAYMENT_STATE_CONFLICT');
    }else{
      if(order.paymentStatus!=='PENDING')refuse('ORDER_NOT_PAYABLE');
      if(demoOrderRequiresTrialConversion(url,locale,state,order,products))refuse(demoTrialConversionRequired);
      const lines=order.lineItems.map(line=>({productNo:line.sku,quantity:line.quantity}));
      const hardwareQuotaUsedAt=requireDemoPurchase(state,products,lines,now,true);
      if(amount>0&&amount>demoWalletUsdt(state,accountId))refuse('ORDER_WALLET_INSUFFICIENT');
      if(amount>0){
        postDemoWalletEntries(state,{bizNo:orderNo,bizType:'ORDER_PURCHASE',asset:'USDT',direction:'OUT',
          amount,amountExact:String(order.amountUsdt),at:now,category:'purchase',remark:'UVEL wallet order settlement'});
      }
      const delivery=demoOrderDelivery(state,order,now,demoAssignablePurchaseSlots(url,locale,state));
      (state.orderStatuses??={})[orderNo]=delivery.canonicalStatus;
      if(!writable)(state.createdOrders??=[]).push(order);
      order=Object.assign(writable??order,delivery,{paymentStatus:'PAID',orderStatus:'COMPLETED',
        inventoryUsedAt:now,hardwareQuotaUsedAt,paidAt:now,paymentNo,paymentMethod,paidTotalUsdt});
    }
    const balanceAfter=demoWalletUsdt(state,accountId);
    const response={...(order.promotionQuoteId?order:{}),...authority,source:'server',orderNo,paymentNo,
      paymentStatus:'PAID',orderStatus:'COMPLETED',...demoPaidOrderDelivery(order),
      amountUsdt:order.promotionQuoteId?quoteMoney(amount):amount,paidTotalUsdt,paymentMethod,
      walletBalanceAfterUsdt:amount===0?null:balanceAfter,idempotent:replay};
    const receipt=remember('payOrder',orderNo,response,order);
    if(!replay)releaseDemoWalletGift(state,order,now);
    return receipt;
  }
  if(pathname==='/api/promotions'||/^\/api\/promotions\/demo-promo-\d+$/.test(pathname)) {
    const sample=base('/api/promotions').items[0];
    const giftName=products.find(product=>product.id===demoPromotionGift.productNo).name;
    const configs=[['SKU_GIFT','买 S1，送 '+giftName,'Buy S1, get '+giftName,'Mua S1, tặng '+giftName,'stellarbox-s1'],['FIRST_PURCHASE','首购成长礼','First purchase reward','Quà mua lần đầu','stellarbox-s1'],['DIRECT_REFERRAL','邀请好友购机礼','Referral purchase reward','Quà giới thiệu','stellarbox-pro'],['MULTI_PRODUCT','算力组合礼','Compute bundle offer','Ưu đãi kết hợp','stellarrack-p1'],['REPURCHASE','老用户加购礼','Returning member offer','Ưu đãi mua thêm','cloud-share'],['DIRECT_REFERRAL','首台设备邀请礼','First device referral gift','Quà giới thiệu thiết bị đầu tiên','stellarrack-p2']];
    const accountId=previewAccountId(state,request?.headers?.()??{});
    const authenticated=accountId!==null;
    const sponsorId=accountId===String(demoReferralBuyer.user.userId)?demoReferralBuyer.sponsorUserId:null;
    const exact=state.repurchaseState==='boundary'||state.repurchaseState==='outside';
    const repurchaseWindow=exact?{minDays:30,maxDays:30}:{minDays:state.repurchaseState==='inside'?7:0,maxDays:90};
    const readsPurchaseHistory=accountId===demoPurchasingAccountId(state)&&!empty&&state.eventState!=='empty';
    // The initial order snapshot cannot be newer than this projection's server time.
    if(readsPurchaseHistory)state.sampleOrdersAt??=now;
    const paidOrders=readsPurchaseHistory
      ? demoAccountOrders(url,locale,state,now).filter(order=>typeof order.paidAt==='number'&&order.paidAt<=now)
      : [];
    const latestPaid=paidOrders.reduce((latest,order)=>
      order.paymentStatus==='PAID'&&!['REFUNDED','CANCELLED'].includes(order.orderStatus)
        &&(latest===null||order.paidAt>latest)?order.paidAt:latest,null);
    const hasValidPurchase=paidOrders.some(demoPaidPurchase);
    const items=empty||state.eventState==='empty'?[]:configs.map(([template,zh,en,vi,productNo],i)=>{
      const item=structuredClone(sample);item.activityId='demo-promo-'+i;item.template=template;item.title={zh,en,vi};item.placement=[0,1,4].includes(i)?'home.purchase-promotion':null;
      item.rewardRules[0].productNo=productNo;item.rewardRules[0].ruleId='demo-rule-'+i;
      item.serverTime=iso;
      // Landing pages (P-58): eligibility follows the panel switch; first purchase and repurchase end in under six days.
      item.eligibility={eligible:'ESTIMATE_ELIGIBLE','sign-in':'SIGN_IN_REQUIRED',ineligible:'INELIGIBLE',unknown:'UNKNOWN'}[state.promotionEligibility]||'ESTIMATE_ELIGIBLE';
      if(i>0)item.endsAt=promotionEndsAt;
      if(i===0){
        const window=demoH4PromotionWindow(state,now);
        Object.assign(item,{state:window.state==='ongoing'?'ACTIVE':window.state==='upcoming'?'SCHEDULED':'ENDED',
          startsAt:new Date(window.startsAt).toISOString(),endsAt:new Date(window.endsAt).toISOString()});
        item.version=2;
        const reward=promotionDeviceReward(giftName);
        item.rewardRules[0].buyerReward=reward;
        if(state.promotionRewardType==='gift-discount'){
          // The campaign title states the same discount as its rule and disclosure.
          const amount=100;
          item.rewardRules[0].buyerReward={rewardRuleId:reward.rewardRuleId,beneficiaryRole:'BUYER',type:'DISCOUNT_USDT',calculation:'FIXED',amount:String(amount),disclosure:orderDiscountDisclosure(amount)};
          item.title={zh:'买 S1，立减 '+amount+' USDT',en:'Buy S1, save '+amount+' USDT',vi:'Mua S1, giảm '+amount+' USDT'};
        }
      }
      if(i>0){const d=item.rewardRules[0].buyerReward.disclosure;d.deviceName=null;d.title={zh:'购机奖励',en:'Purchase reward',vi:'Thưởng mua hàng'};d.benefitDescription={zh:'领取 '+(i*50)+' UVT',en:'Receive '+(i*50)+' UVT',vi:'Nhận '+(i*50)+' UVT'};item.rewardRules[0].buyerReward=state.promotionRewardType==='discount'&&orderDiscounts[i]?{rewardRuleId:'demo-reward-'+i,beneficiaryRole:'BUYER',type:'DISCOUNT_USDT',calculation:'FIXED',amount:String(orderDiscounts[i]),disclosure:orderDiscountDisclosure(orderDiscounts[i])}:{rewardRuleId:'demo-reward-'+i,beneficiaryRole:'BUYER',type:'UVT',calculation:'FIXED',amount:String(i*50),disclosure:d};}
      // The referral offer also publishes what the inviter gets for each friend's first purchase.
      if(template==='DIRECT_REFERRAL'){
        const byOrder=i===2;
        item.firstPurchaseCondition={mode:byOrder?'FIRST_ELIGIBLE_ORDER':'FIRST_ELIGIBLE_UNIT',restoreAfterRefund:byOrder};
        item.rewardRules[0].inviterReward={rewardRuleId:'demo-inviter-'+i,beneficiaryRole:'DIRECT_INVITER',type:'UVT',calculation:'FIXED',amount:'50',disclosure:{...structuredClone(item.rewardRules[0].buyerReward.disclosure),benefitDescription:{zh:'领取 50 UVT',en:'Receive 50 UVT',vi:'Nhận 50 UVT'}}};
      }
      if(i>0){
        if(state.eventState==='upcoming'){item.state='SCHEDULED';item.startsAt=new Date(now+day).toISOString();}else if(state.eventState==='ended'){item.state='ENDED';item.endsAt=endedPromotionEndsAt;}
        // Boundary scenarios flip on the clock, one minute after the switch.
        const edge=(state.promotionTimingAt??demoStartedAt)+60000;
        if(state.promotionTiming==='starting'){item.startsAt=new Date(edge).toISOString();item.state=now<edge?'SCHEDULED':'ACTIVE';}
        else if(state.promotionTiming==='ending'){item.endsAt=new Date(edge).toISOString();item.state=now<edge?'ACTIVE':'ENDED';}
      }
      if(!authenticated&&item.eligibility!=='INELIGIBLE')item.eligibility='SIGN_IN_REQUIRED';
      if(authenticated&&item.eligibility==='ESTIMATE_ELIGIBLE'&&['FIRST_PURCHASE','DIRECT_REFERRAL'].includes(template)){
        const alreadyPurchased=item.firstPurchaseCondition?.restoreAfterRefund ? hasValidPurchase : paidOrders.length>0;
        if(alreadyPurchased||(template==='DIRECT_REFERRAL'&&(!sponsorId||sponsorId===accountId)))item.eligibility='INELIGIBLE';
      }
      if(template==='REPURCHASE'){
        item.repurchaseWindow=repurchaseWindow;
        item.lastValidPurchaseAt=latestPaid===null?null:new Date(latestPaid).toISOString();
        const days=latestPaid===null?null:Math.floor((now-latestPaid)/day);
        if(authenticated)item.eligibility=days!==null&&days>=repurchaseWindow.minDays&&days<=repurchaseWindow.maxDays&&state.promotionEligibility!=='ineligible'
          ?'ESTIMATE_ELIGIBLE':'INELIGIBLE';
      }
      // Like PromotionPublicService, an offer that is not running is never eligible.
      if(item.state!=='ACTIVE')item.eligibility='INELIGIBLE';
      if(item.rewardRules[0].buyerReward.type==='DISCOUNT_USDT')item.terms=item.rewardRules[0].buyerReward.disclosure.benefitDescription;
      if(template==='MULTI_PRODUCT'){
        const primary=item.rewardRules[0];
        for(const sku of ['stellarbox-pro','stellarbox-s1']){
          const rule=structuredClone(primary);
          rule.productNo=sku;
          rule.ruleId+='-'+sku;
          rule.buyerReward.rewardRuleId+='-'+sku;
          item.rewardRules.push(rule);
        }
      }
      if(state.machineImageState==='banner'&&item.state==='ACTIVE')item.bannerImageUrl=`/api/promotions/${item.activityId}/banner/${item.version}`;
      // Lite phone campaigns: offer 0 sells only iphone15 (hidden on the web), offer 4 leads with an iphone15 rule.
      // Lite phone gift: offer 0 gives an iphone15 with S1 (the whole campaign is hidden on the web).
      if(state.promoState==='phone-gift'&&i===0&&item.rewardRules[0].buyerReward.type==='DEVICE'){
        const reward=item.rewardRules[0].buyerReward;reward.giftProductNo='iphone15';reward.disclosure.deviceName='iPhone 15';
        reward.disclosure.benefitDescription={zh:'送 iPhone 15 1 台',en:'Get 1 iPhone 15',vi:'Tặng 1 iPhone 15'};item.title={zh:'买 S1，送 iPhone 15',en:'Buy S1, get iPhone 15',vi:'Mua S1, tặng iPhone 15'};
      }
      if(state.promoState==='phone'&&(i===0||i===4)){
        const phoneRule={...structuredClone(item.rewardRules[0]),ruleId:'demo-rule-phone-'+i,productNo:'iphone15'};
        phoneRule.buyerReward.rewardRuleId+='-iphone15';
        item.rewardRules=i===0?[phoneRule]:[phoneRule,...item.rewardRules];
      }
      item.productNos=[...new Set(item.rewardRules.map(rule=>rule.productNo))];
      return item;
    });
    if(state.promoState==='phone-gift'&&items.length){
      // Referral offer 2 and the S1 rule in combo offer 3 give the buyer an iPhone 15.
      const phoneGift=items[0].rewardRules[0].buyerReward,inviter={rewardRuleId:'demo-reward-2-inviter',beneficiaryRole:'DIRECT_INVITER',type:'UVT',calculation:'FIXED',amount:'100',disclosure:{...structuredClone(items[2].rewardRules[0].buyerReward.disclosure),title:{zh:'邀请奖励',en:'Referral reward',vi:'Thưởng giới thiệu'},benefitDescription:{zh:'领取 100 UVT',en:'Receive 100 UVT',vi:'Nhận 100 UVT'}}};
      Object.assign(items[2].rewardRules[0],{buyerReward:{...structuredClone(phoneGift),rewardRuleId:'demo-reward-2'},inviterReward:inviter});
      const s1Rule=items[3].rewardRules.find(rule=>rule.productNo==='stellarbox-s1');
      s1Rule.buyerReward={...structuredClone(phoneGift),rewardRuleId:s1Rule.buyerReward.rewardRuleId};
    }
    if(pathname!=='/api/promotions') return items.find(item=>item.activityId===pathname.split('/').pop())||{};
    const activityId=url.searchParams.get('activityId'),placement=url.searchParams.get('placement');
    return {items:items.filter(item=>(!activityId||item.activityId===activityId)&&(!placement||item.placement===placement)),hasMore:false,nextCursor:null};
  }
  if(pathname==='/api/content/trust/documents') {
    // Mirrors the backend defaults (resources/trust-documents); the preview server reads the PDFs and pre-rendered pages/<slot>/<n>.jpg from DEMO_TRUST_DOCUMENTS_DIR.
    const doc=(slot,fileName,sizeBytes,pageCount,sha256,extra)=>({slot,source:'DEFAULT',version:null,language:'English',referenceNo:null,verifyUrl:null,fileName,sizeBytes,pageCount,sha256,fileUrl:slot==='whitepaper'?null:`/api/content/trust/documents/${slot}/file?v=${sha256.slice(0,12)}`,updatedBy:null,updatedAt:null,...extra});
    return {profile:{legalName:'UVEL AI LTD.',jurisdiction:'New York, USA',registeredAddress:'New York, NY 10065',nyDosId:'8040896',nyFilingNumber:'261008000079',authorizedCapitalUsd:'50000000'},documents:[
      doc('whitepaper','uvel-whitepaper-v1.3-en.pdf',524389,21,'4640565490b7f057fc8a6b0ff3ed77e72b4e9f0289a4eada0b85d461d9905d20',{version:'v1.3'}),
      doc('incorporation','uvel-ai-ltd-certificate-of-incorporation.pdf',436231,3,'e10c9338ccf13c56a19ace427b2fcec4aa4033bafc20d312b48d772d3cb83932',{referenceNo:'8040896',verifyUrl:'https://apps.dos.ny.gov/publicInquiry/'}),
      doc('msb','uvel-ai-ltd-fincen-msb-registration.pdf',29958,1,'ab505be01d126b6bd526e32f78f2defba53a3996300da91c5f5d0c8fd7f29482',{referenceNo:'31000342955895',verifyUrl:'https://www.fincen.gov/msb-state-selector'}),
      doc('ein','uvel-ai-ltd-irs-ein-notice.pdf',10316,1,'8a629967dcf8333faefa21f3935bdbdd388acc4923bdd826435fa4d1d978f5b7',{referenceNo:'43-2288822'}),
    ]};
  }
  if(pathname==='/api/content/trust/sections/current') {
    const exampleFor=code=>localized(code,'原型演示资料，非真实资质或认证。','Prototype sample, not a real credential or certification.','Dữ liệu mẫu, không phải chứng nhận thực tế.');
    // Leadership and service notes follow the company records and the white paper; registrations come from /api/content/trust/documents.
    const mapsFor=(locale)=>({financials:{overview:exampleFor(locale)},
      leadership:{leader1Name:'Jordan Nicholas Parkhurst',leader1Role:localized(locale,'总裁兼首席执行官 · President & CEO','President & Chief Executive Officer','Chủ tịch kiêm Tổng giám đốc điều hành'),leader1Url:'https://apps.dos.ny.gov/publicInquiry/'},
      nexNarrative:{hero:'UVT',subhero:exampleFor(locale),
        hostingContent:localized(locale,'Uvel Node 与 Uvel Rack 部署在专业数据中心，运行环境、网络配置和现场维护统一管理，无需寄送实体设备。购买后在 App 中激活和管理设备，订单与设备记录随时可查。','Uvel Node and Uvel Rack run in professional data centres, where the operating environment, network and on-site maintenance are managed for you; nothing is shipped. Activate and manage devices in the App, with order and device records always available.','Uvel Node và Uvel Rack được đặt tại trung tâm dữ liệu chuyên nghiệp; môi trường vận hành, mạng và bảo trì tại chỗ đều được quản lý tập trung, không cần giao thiết bị vật lý. Bạn kích hoạt và quản lý thiết bị trong App, hồ sơ đơn hàng và thiết bị luôn sẵn sàng tra cứu.'),
        warrantyContent:localized(locale,'设备故障、更换或重新配置、退款均按下单时的服务条款处理。遇到问题时，在 App 内联系专属客服并提供订单号，处理进度全程可查。','Faults, replacements or reconfiguration and refunds follow the service terms agreed when you ordered. Contact your dedicated advisor in the App with the order number and follow progress at every step.','Sự cố thiết bị, thay thế hoặc cấu hình lại và hoàn tiền được xử lý theo điều khoản dịch vụ khi đặt hàng. Khi cần hỗ trợ, hãy liên hệ chuyên viên riêng trong App kèm mã đơn hàng và theo dõi tiến độ xử lý.'),
        securityContent:localized(locale,'参与算力任务无需提供钱包私钥或助记词。登录、修改收款地址、提现等重要操作都需要身份确认并留有操作记录；处理中、锁定与可用资金分开显示。','Taking part in compute tasks never requires your wallet private key or recovery phrase. Sign-in, receiving-address changes and withdrawals all require identity confirmation and are recorded; funds in progress, locked and available are shown separately.','Tham gia tác vụ điện toán không bao giờ yêu cầu khóa riêng tư hay cụm từ khôi phục ví. Đăng nhập, thay đổi địa chỉ nhận và rút tiền đều cần xác minh danh tính và được ghi nhật ký; số tiền đang xử lý, bị khóa và khả dụng được hiển thị riêng.')},
      complianceBadges:{badge1Label:localized(locale,'合规资料示例','Compliance sample','Mẫu tuân thủ'),badge1Body:exampleFor(locale)},
      auditsReserves:{homepageProof:localized(locale,'原型审计资料','Prototype audit sample','Tài liệu kiểm toán mẫu')},
      listings:{overview:exampleFor(locale)}});
    const languages=['zh','vi','en'];
    const maps=languages.map(code=>mapsFor(code));
    const keys=empty||state.trustSectionsState==='none'?[]:Object.keys(maps[0]).filter(key=>
      state.trustSectionsState==='missing-narrative'?key!=='nexNarrative':
      state.trustSectionsState==='missing-audits'?key!=='auditsReserves':
      state.trustSectionsState==='leadership'?key==='leadership':true);
    return {...authority,source:'nx_trust_section_version:published',sections:keys.map(sectionKey=>({
      sectionKey,version:'v1',description:exampleFor(locale),structure:'Published resources',
      fields:Object.keys(maps[0][sectionKey]).flatMap(key=>key.endsWith('Url')?
        [{key,label:key,value:maps[0][sectionKey][key]}]:
        languages.map((code,index)=>({key:`${key}.${code}`,label:key,
          // Production withholds these section claims and audit fields without a safe document1Url.
          value:['financials','complianceBadges','listings','auditsReserves'].includes(sectionKey)?'':maps[index][sectionKey][key]})))
    }))};
  }
  if(pathname==='/api/promotion-rewards'||/^\/api\/promotion-rewards\/demo-reward-\d+$/.test(pathname)){
    // This sample order keeps the original gift even when the live offer is set to an order discount.
    const {orderNo,activityId,obligationId}=demoPromotionGift;
    const order=demoAccountOrders(url,locale,state,now).find(row=>row.orderNo===orderNo);
    const items=[];
    if(!empty&&order){
      const offer=state.promotionGiftVersion??={activityId,version:1,startsAt:new Date(order.placedAt-day).toISOString(),
        endsAt:new Date(order.paidAt+day).toISOString(),ruleId:'demo-rule-0',
        buyerReward:promotionDeviceReward(products.find(product=>product.id===demoPromotionGift.productNo).name)};
      const {ruleId,buyerReward:{disclosure,...reward}}=offer;
      const gift=state.promotionGift;
      const selectedState=state.promotionRewardState??demoDefaults.promotionRewardState;
      const status=gift?'ISSUED':selectedState==='ISSUED'?demoDefaults.promotionRewardState:selectedState;
      const updatedAt=new Date(state.promotionRewardAt??Math.min(order.paidAt+day,now)).toISOString();
      items.push({obligationId,orderNo,activityId,version:offer.version,orderLineId:'demo-line-0',ruleId,rewardRuleId:reward.rewardRuleId,
        unitSeq:0,updatedAt,reward,disclosure,refundHold:false,beneficiaryRole:'BUYER',state:status,refundRequestIds:[],
        assetReceipt:gift?{deviceIds:gift.deviceIds,instanceNos:gift.instances,source:'PROMOTION_GIFT',
          issuedAt:new Date(gift.at).toISOString(),ledgerBizNo:null,earningsEntryNo:null}:null});
      if(state.promoState==='phone-gift'){
        const referral=demoFixture(new URL('/api/promotions/demo-promo-2',url.origin),locale,{...state,eventState:'mixed',wheelState:'closed',dataState:'normal'},request).rewardRules[0].inviterReward;
        const {disclosure:inviterDisclosure,...inviterReward}=referral;
        items.push({obligationId:'demo-reward-10',activityId:'demo-promo-2',orderNo:'DEMO-ORDER-005',orderLineId:'demo-line-0',updatedAt:new Date(order.activatedAt).toISOString(),
          reward:inviterReward,disclosure:inviterDisclosure,beneficiaryRole:'DIRECT_INVITER',state:'ISSUED',refundHold:false,refundRequestIds:[],assetReceipt:null});
      }
    }
    if(pathname!=='/api/promotion-rewards')return items.find(r=>r.obligationId===pathname.split('/').pop())||{};
    return {items:items.filter(r=>['state','activityId','orderNo'].every(key=>!url.searchParams.get(key)||r[key]===url.searchParams.get(key))),nextCursor:null,hasMore:false};
  }
  if(/^\/api\/promotions\/demo-promo-\d+\/referral-progress$/.test(pathname)&&state.promoEdgeState==='referral-progress-error')throw Object.assign(new Error('PROMOTION_UNAVAILABLE'),{status:503});
  if(/^\/api\/promotions\/demo-promo-\d+\/referral-progress$/.test(pathname))return {activityId:pathname.split('/')[3],qualifyingOrders:2,ownRewards:state.promoState==='phone-gift'&&pathname.split('/')[3]==='demo-promo-2'?[demoFixture(new URL('/api/promotion-rewards/demo-reward-10',url.origin),locale,state,request)]:[],serverTime:iso};
  if(pathname==='/api/app/security/phone-number')return {windowDays:30,maxChanges:2,usedChanges:0,remainingChanges:2,nextAvailableAt:iso};
  const contentLocale=url.searchParams.get('locale')?.trim().toLowerCase().split('-')[0] || 'en';
  const skuQuestTargets = state.dayOnePreviewSkuTarget ? {
    roi: demoS1VariantNo,
    other: state.dayOnePreviewSkuTarget === 'closed' ? 'e-s1-999' : demoSpecsIncompleteNo,
  } : null;
  if(pathname==='/api/quests/state') {
    const accountId = previewAccountId(state, request?.headers?.() ?? {}) ?? previewSelectedAccountId(state);
    const data = demoDayOneSnapshot(state, accountId, now, contentLocale, skuQuestTargets);
    if (empty) return data;
    if (!['empty', 'lite-filtered', 'web-complete'].includes(state.taskState)) {
      const endingAt = state.taskState !== 'expired' && state.weekEndState === 'ending'
        ? (state.weekEndingAt ??= now + 60_000) : null;
      const from = new Date((endingAt === null ? now : endingAt - 60_000) - day).toISOString();
      const until = state.taskState === 'expired' ? now - 1000 : endingAt ?? now + 5 * day;
      const eligibleUntil = new Date(until).toISOString();
      const expired = until <= now;
      const weekNames = localized(contentLocale,
        ['了解设备收益','完成一门课程','邀请一位好友','查看账户安全'],
        ['Explore device earnings','Complete one course','Invite a friend','Review account security'],
        ['Tìm hiểu thu nhập','Hoàn thành một bài học','Mời một người bạn','Kiểm tra bảo mật']);
      const weekRoutes = ['/pages/earn/earn','/pages/learn/courses','/pages/team/team','/pages/me/profile'];
      if (state.catalogState === 'sku-series' && ['account', 'pending'].includes(state.taskState)) {
        weekRoutes[0] = '/pages/store/detail?id=' + demoS1VariantNo;
        weekRoutes[3] = '/pages/store/detail?id=e-s1-999';
      }
      const weekRows = weekNames.map((name, i) => {
        const claimed = state.weekClaims?.includes(i) || state.taskState === 'claimed';
        return {
          questCode:'demo-week-'+i, name, layer:i===0?'WEEKLY_T1':'WEEKLY_T2', rewardNex:100+i*25,
          status:claimed?'CLAIMED':expired?'EXPIRED':state.taskState==='complete'||i===1?'CLAIMABLE':'PENDING',
          category:i===2?'social':'explore', actionRoute:weekRoutes[i], instanceKey:'WEEK:demo',
          eligibleFrom:from, eligibleUntil, eligible:!claimed&&!expired,
        };
      });
      if (state.scopeState === 'mixed') weekRows.push(
        {...weekRows[0],questCode:'weekly_buy_phone',name:localized(contentLocale,'购买手机','Buy a phone','Mua điện thoại'),actionRoute:'/pages/store/store'},
        {...weekRows[2],questCode:'weekly_staking',name:localized(contentLocale,'每周质押','Weekly staking','Staking hàng tuần'),actionRoute:'/pages/staking/staking'},
      );
      if (state.scopeState === 'review') weekRows.push(...[
        ['bind_mobile','/pages/me/profile','绑定手机号','Bind mobile number','Liên kết số điện thoại'],
        ['verify_phone','/pages/me/security','验证手机号','Verify phone number','Xác minh số điện thoại'],
      ].map(([questCode, actionRoute, zh, en, vi]) => ({
        ...weekRows[2], questCode, actionRoute, name:localized(contentLocale, zh, en, vi),
        status:expired?'EXPIRED':'PENDING', eligible:!expired, category:'identity',
      })));
      data.quests.push(...weekRows);
      // B149: claimed weekly rows carry the credited amount; the multiplier here is 1, as in the claim receipt.
      for (const row of weekRows) if (row.status === 'CLAIMED') row.creditedRewardNex = row.rewardNex.toFixed(6);
    }
    data.promoBanner={bannerCode:'demo-weekly',baseReward:300,multiplier:1,countdownDays:5,countdownHours:0,targetDevice:'UVELBox Pro',targetDaily:22.4,status:'active'};
    if(state.promoState==='hardware') Object.assign(data.promoBanner,{targetDevice:'Mobile GPU Server',productType:'DEVICE'});
    if(state.promoState==='server') Object.assign(data.promoBanner,{targetDevice:'Mobile GPU Server',productType:'SERVER'});
    if(state.promoState==='share') Object.assign(data.promoBanner,{targetDevice:'Mobile Cloud Share',productType:'SHARE',targetDaily:null});
    if(state.promoState==='phone') Object.assign(data.promoBanner,{targetDevice:'iphone15',productType:'DEVICE'});
    return data;
  }
  const questClaim=pathname.match(/^\/api\/quests\/([^/]+)\/claim$/);
  if (questClaim && request?.method() === 'POST') {
    const code = decodeURIComponent(questClaim[1]);
    if (!code.startsWith('demo-week-')) {
      const headers = request.headers();
      const accountId = previewAccountId(state, headers);
      const snapshot = demoDayOneSnapshot(state, accountId, now, contentLocale, skuQuestTargets);
      return claimDemoDayOne(state, accountId, now, code, request.postDataJSON()?.instanceKey, headers['idempotency-key'], snapshot);
    }
    if (state.taskState === 'expired' || (state.weekEndState === 'ending' && now >= state.weekEndingAt))
      refuse('QUEST_EXPIRED');
    const index = Number(code.split('-').pop());
    (state.weekClaims ??= []).push(index);
    return {...authority,questId:code,rewardNex:100+index*25,status:'CLAIMED',instanceKey:'WEEK:demo'};
  }
  if(pathname==='/api/events'||pathname.startsWith('/api/events/')){
    const spinTickets=demoStreakMilestones.reduce((count,[,type,amount],index)=>
      count+(type==='SPIN'&&demoMilestoneClaimed(state,index+1)?amount:0),0);
    const cardGrantBefore=state.streakSaverBalance==null?0:demoH4Savers(state);
    const eventResponse=demoH4EventResponse(url,contentLocale,state,request,now,{
      fleet:owner=>demoFleetFacts(url,locale,state,owner),
      promotion:id=>demoFixture(new URL('/api/promotions/'+id,url.origin),locale,state,request),
      products,spinTickets,
    });
    if(eventResponse!==undefined){
      if(state.streakSaverBalance!=null)state.streakSaverBalance+=demoH4Savers(state)-cardGrantBefore;
      if(request.method()==='POST'&&/\/(claim|spin)$/.test(pathname))postDemoActivityRewards(state,now);
      return eventResponse;
    }
  }
  if(pathname==='/api/points/state') {
    const data=base();
    data.serverDate=demoTeamBusinessDate(now);
    data.nextResetAtUtc=new Date(Date.parse(data.serverDate)+day-7*3600000).toISOString();
    const {badgeUnlockedAt,...streak}=demoStreakFacts(state,now);
    data.streak=streak;
    const unlocked=state.taskState==='claimed'||state.taskState==='complete';
    // Mirrors the backend seeds (nx_growth_checkin_rule / nx_streak_milestone / nx_streak_power_up); day 3 is already claimed in the 12-day scenario.
    data.rules=[['baseline','1'],['bonus7','5'],['luckyMultiplierMax','2'],['p15','15'],['p2','5'],['broken','48'],['revive','1']].map(([key,value])=>({key,value}));
    data.dailyMilestones=demoStreakMilestones.map(([milestoneDay,rewardType,rewardAmount,badgeCode],i)=>({milestoneId:i+1,milestoneDay,rewardType,rewardAmount,badgeCode,status:demoMilestoneClaimed(state,i+1)?'CLAIMED':data.streak.currentStreak>=milestoneDay?'CLAIMABLE':'LOCKED'}));
    // Growth milestones count posted earning events. Wallet-only credits can still appear on proof.
    const lifetimeEarningsUsdt=Number(settledTasks().filter(task=>task.postedAt<=now)
      .reduce((sum,task)=>sum+task.amount,0).toFixed(6));
    data.earningMilestones=[10,100,1000].map((thresholdUsdt,i)=>{
      const milestoneId='demo-earning-'+i,bizNo='EARNING-MS:900001:'+milestoneId;
      const achieved=state.walletMovements?.find(row=>row.bizNo===bizNo);
      const historical=state.walletLegacySeed&&!empty&&(i===0||i===1&&state.earningClaimed);
      return {milestoneId,thresholdUsdt,rewardNex:thresholdUsdt,lifetimeEarningsUsdt,
        status:achieved||historical?'FIRED':lifetimeEarningsUsdt>=thresholdUsdt?'CLAIMABLE':'LOCKED',
        achievedAt:achieved?new Date(achieved.at).toISOString():historical?new Date(state.previewFactsAt).toISOString():null};
    });
    if(empty)return data;
    const badgeLocale=(url.searchParams.get('locale')||request.headers?.()['x-preview-locale']||locale).trim().toLowerCase().split('-')[0];
    const names=localized(badgeLocale,['首次签到','连续签到一周','第一台设备','学习达人','邀请伙伴','算力新星'],['First check-in','One-week streak','First device','Dedicated learner','Invite a partner','Compute rising star'],['Điểm danh đầu tiên','Chuỗi một tuần','Thiết bị đầu tiên','Người học giỏi','Mời bạn bè','Ngôi sao tính toán']);
    data.badgeAchievements=names.map((name,i)=>{
      const unlockedAt=i<2?badgeUnlockedAt[i]:unlocked?now:null;
      return {achievementCode:'demo-achievement-'+i,name,description:name,category:['STREAK','STREAK','EARNING','LEARNING','SOCIAL','EARNING'][i],
        iconKey:['flame','calendar','cpu','book','users','zap'][i],accentColor:['#9EDC1D','#B47FFF','#FFCB4D'][i%3],
        rewardPoints:50*(i+1),status:unlockedAt===null?'LOCKED':'UNLOCKED',
        unlockedAt:unlockedAt===null?null:new Date(unlockedAt).toISOString()};
    });
    // The two streak badges enter the achievement list when they are activated.
    data.badgeAchievements.push(...[[1,'STREAK_7',localized(badgeLocale,'团队成长徽章','Team growth badge','Huy hiệu phát triển đội nhóm')],[2,'STREAK_14',localized(badgeLocale,'连续签到徽章','Check-in streak badge','Huy hiệu điểm danh liên tiếp')]].map(([powerUpId,achievementCode,name])=>{
      const owned=state.powerUps?.includes(powerUpId);
      return {achievementCode,name,description:name,category:'STREAK',iconKey:'flame',accentColor:'#FFCB4D',rewardPoints:0,
        status:owned?'UNLOCKED':'LOCKED',unlockedAt:owned?new Date(now).toISOString():null};
    }));
    // Route badges keep the seeded Chinese name (the App localizes them); the check-in boost is the B17 multiplier.
    data.powerUps=[[1,'ROYALTY_BOOST','团队成长徽章','/team',7,'ROUTE_BADGE','连续签到 7 天可查看团队成长权益',null],[2,'STREAK_BADGE','连续签到徽章','/me/rewards',14,'ROUTE_BADGE','连续签到 14 天解锁专属徽章',null],[3,'CHECKIN_BOOST',localized(badgeLocale,'签到加成','Check-in boost','Thưởng điểm danh'),'/daily',30,'CHECKIN_MULTIPLIER','1.5',null],[4,'GENESIS_ALLOWLIST','Genesis 资格入口','/market/genesis',60,'ROUTE_BADGE','连续签到 60 天解锁 Genesis 资格入口',state.genesisShowcaseState==='open'],
      ...(state.powerUpState==='staking'?[[5,'STAKING_APY','质押活动入口','/wallet/staking',21,'ROUTE_BADGE','连续签到 21 天解锁质押活动入口',true]]
        :state.powerUpState==='pending'?[[5,'STAKING_APY','质押活动入口','/wallet/staking',30,'ROUTE_BADGE','连续签到 30 天解锁质押活动入口',null]]:[])]
      // The badge scenes show the tiers production has on: no Genesis entry, or a single tier.
      .filter(([powerUpId])=>!demoBadgeScenes[state.powerUpState]||(state.powerUpState==='single'?powerUpId===2:state.powerUpState==='pending'?[1,2,5].includes(powerUpId):powerUpId!==4))
      .map(([powerUpId,powerUpCode,name,targetPath,unlockStreakDays,effectType,effectValue,businessAvailable])=>({powerUpId,powerUpCode,name,unlockStreakDays,targetPath,effectType,effectValue,status:state.powerUps?.includes(powerUpId)?'ACTIVATED':data.streak.currentStreak>=unlockStreakDays?'AVAILABLE':'LOCKED',businessAvailable}));
    if(state.scopeState==='mixed') data.powerUps.push(
      {powerUpId:5,powerUpCode:'STAKING_APY',name:'质押活动入口',unlockStreakDays:30,targetPath:'/wallet/staking',effectType:'ROUTE_BADGE',effectValue:'0',status:'LOCKED',businessAvailable:true},
      {powerUpId:6,powerUpCode:'demo-unknown',name:localized(locale,'成长徽章','Growth badge','Huy hiệu phát triển'),unlockStreakDays:60,targetPath:'/team',effectType:'UNKNOWN_RAW_EFFECT',effectValue:'10',status:'AVAILABLE',businessAvailable:true});
    data.topStreakers=[{name:'Daniel_K',countryCode:'US',streak:412},{name:'Mei_C',countryCode:'SG',streak:387},{name:'Lukas_F',countryCode:'DE',streak:341},{name:'Carlos_M',countryCode:'BR',streak:298},{name:'Priya_S',countryCode:'IN',streak:256}];
    return data;
  }
  if(milestoneClaim&&request.method()==='POST'){
    const id=Number(milestoneClaim[1]);
    if(id<=0)throw Object.assign(new Error('MILESTONE_ID_REQUIRED'),{status:422});
    const key=commandKey?.trim();
    if(!key)throw Object.assign(new Error('IDEMPOTENCY_KEY_REQUIRED'),{status:422});
    if(key.length>128)throw Object.assign(new Error('IDEMPOTENCY_KEY_INVALID'),{status:422});
    const wheelOwner=demoStreakMilestones[id-1]?.[1]==='SPIN'?previewAccountId(state,request.headers?.()??{}):undefined;
    if(wheelOwner===null)throw Object.assign(new Error('AUTH_REQUIRED'),{status:401});
    const previous=state.milestoneClaimReceipts?.find(receipt=>receipt.key===key
      &&(!receipt.wheelOwner||receipt.wheelOwner===previewSelectedAccountId(state)));
    if(previous){
      if((previous.result?.milestoneId??previous.milestoneId)!==id)refuse('IDEMPOTENCY_KEY_CONFLICT');
      if(previous.error)refuse(previous.error);
      return previous.result;
    }
    const milestone=read('/api/points/state').dailyMilestones?.find(row=>row.milestoneId===id);
    if(milestone?.status!=='CLAIMABLE'){
      const error='DAILY_MILESTONE_NOT_CLAIMABLE';
      (state.milestoneClaimReceipts??=[]).push({key,milestoneId:id,error,wheelOwner});
      refuse(error);
    }
    const {milestoneDay,rewardType,rewardAmount,badgeCode}=milestone;
    const result={...authority,milestoneId:id,milestoneDay,rewardType,rewardAmount,badgeCode,spinTickets:rewardType==='SPIN'?rewardAmount:0};
    if(['USDT','UVT'].includes(rewardType)){
      postDemoWalletEntries(state,{bizNo:`DAILY-MS:900001:${id}`,bizType:'DAILY_MILESTONE',
        asset:rewardType,direction:'IN',amount:rewardAmount,at:now,category:'achievement',remark:'H5 daily milestone claim'});
    }
    (state.milestoneClaimReceipts??=[]).push({key,at:now,result,wheelOwner});
    return result;
  }
  const powerUpActivate=pathname.match(/^\/api\/points\/power-ups\/([1-4])\/activate$/);
  if(powerUpActivate){
    const id=Number(powerUpActivate[1]),powerUp=read('/api/points/state').powerUps?.find(row=>row.powerUpId===id);
    if(!powerUp||powerUp.status==='LOCKED')refuse('DAILY_POWER_UP_NOT_UNLOCKED');
    if(powerUp.businessAvailable===false)refuse('DAILY_POWER_UP_BUSINESS_UNAVAILABLE');
    if(state.powerUpState==='failed')refuse('DAILY_POWER_UP_BADGE_GRANT_CONFLICT');
    if(powerUp.status==='AVAILABLE')(state.powerUps??=[]).push(id);
    return {...authority,powerUpId:id,powerUpCode:['ROYALTY_BOOST','STREAK_BADGE','CHECKIN_BOOST','GENESIS_ALLOWLIST'][id-1],badgeCode:null,status:'ACTIVATED'};}
  if(pathname==='/api/points/sign-in'){
    const checkInDate=demoTeamBusinessDate(now),key=commandKey?.trim(),bizNo='DAILY:900001:'+checkInDate;
    if(!key)throw Object.assign(new Error('IDEMPOTENCY_KEY_REQUIRED'),{status:422});
    const previous=state.walletMovements?.find(row=>row.bizType==='DAILY_CHECK_IN'&&row.commandKey===key);
    if(previous){
      if(previous.bizNo!==bizNo)refuse('IDEMPOTENCY_KEY_CONFLICT');
      const {longestStreak,eventBonusNex,...receipt}=previous.detail;
      return receipt;
    }
    const streak=demoStreakFacts(state,now);
    if(streak.checkedInToday||state.walletMovements?.some(row=>row.bizNo===bizNo))refuse('DAILY_ALREADY_CLAIMED');
    const streakDays=streak.currentStreak+1,streakBonusNex=streakDays%7===0?5:0;
    if(streakDays===1&&streak.lastCheckInDate&&state.powerUps)state.powerUps=state.powerUps.filter(id=>id!==3);
    const powerUpMultiplier=state.powerUps?.includes(3)?1.5:1;
    const baseReward=Math.floor((1+streakBonusNex)*powerUpMultiplier);
    const eventBonusNex=demoH4CheckInBonus(state,now,baseReward);
    const result={...authority,checkInDate,baseNex:1,rewardNex:baseReward+eventBonusNex,streakBonusNex,multiplier:1,streakDays};
    postDemoWalletEntries(state,{bizType:'DAILY_CHECK_IN',bizNo,asset:'UVT',direction:'IN',amount:result.rewardNex,
      at:now,category:'bonus',commandKey:key,detail:{...result,eventBonusNex,longestStreak:Math.max(streakDays,streak.longestStreak)}});
    return result;
  }
  if(pathname==='/api/points/streak-saver/use'){
    const streak=demoStreakFacts(state,now);
    if(!streak.streakSavers)refuse('DAILY_STREAK_SAVER_EMPTY');
    if(!streak.lastCheckInDate||streak.currentStreak>0||streak.checkedInToday)refuse('DAILY_STREAK_NOT_BROKEN');
    state.saverUsed=true;state.saverUsedAt=now;
    const result={...authority,restoredStreak:Math.max(1,Math.min(30,streak.longestStreak)),
      streakSavers:streak.streakSavers-1,effectiveLastCheckInDate:demoTeamBusinessDate(now-day)};
    state.saverRestoredStreak=result.restoredStreak;
    if(state.streakSaverBalance!=null)state.streakSaverBalance=result.streakSavers;
    return remember('streakSaver',result.effectiveLastCheckInDate,result,null);
  }
  if(pathname==='/api/earnings/milestones/evaluate'){
    const {milestoneId}=request.postDataJSON();
    const milestone=read('/api/points/state').earningMilestones.find(row=>
      row.status==='CLAIMABLE'&&(!milestoneId||row.milestoneId===milestoneId));
    if(milestoneId&&!milestone)refuse('EARNING_MILESTONE_NOT_CLAIMABLE');
    if(!milestone)return {...authority,fired:[],count:0};
    const {milestoneId:id,rewardNex,thresholdUsdt:thresholdUsd,lifetimeEarningsUsdt:lifetimeEarningsUsd}=milestone;
    postDemoWalletEntries(state,{bizNo:'EARNING-MS:900001:'+id,bizType:'EARNING_MILESTONE',asset:'UVT',
      direction:'IN',amount:rewardNex,at:now,category:'achievement'});
    return remember('earningMilestone',id,{...authority,fired:[{milestoneId:id,thresholdUsd,rewardNex,lifetimeEarningsUsd}],count:1},null);
  }
  if(pathname==='/api/app/referral-rewards/welcome-gift'){
    if(!previewAccountId(state,request?.headers?.()??{}))
      throw Object.assign(new Error('USER_SUBJECT_REQUIRED'),{status:403});
    if(state.failNextWelcomeGiftRead){
      delete state.failNextWelcomeGiftRead;
      throw Object.assign(new Error('WELCOME_GIFT_READ_UNAVAILABLE'),{status:503});
    }
    const scenario=state.welcomeGiftState??'not-found';
    if(scenario==='not-found')throw Object.assign(new Error('NOT_FOUND'),{status:404});
    const config=referralConfig();
    const freezeUntilFirstOrder=scenario==='held'||(scenario!=='credited'&&config.welcomeGift.freezeUntilFirstOrder!==false);
    const amounts={usdtAmount:5,nexAmount:20};
    if(scenario==='none'||!config.enabled)return {status:'NONE',usdtAmount:null,nexAmount:null,freezeUntilFirstOrder,expectedAt:null,settledAt:null};
    if(scenario==='held'||scenario==='credited')return {status:scenario==='held'?'HELD':'CREDITED',...amounts,
      freezeUntilFirstOrder,expectedAt:null,settledAt:iso};
    return {status:'WAITING',...amounts,freezeUntilFirstOrder,settledAt:null,
      expectedAt:scenario==='waiting-future'?new Date(now+2*3600000).toISOString():null};
  }
  if(pathname==='/api/app/referral-rewards'){
    if(state.accountDeletionState==='read-error')throw Object.assign(new Error('DEMO_BALANCE_READ_UNAVAILABLE'),{status:503});
    const limit=Math.max(1,Math.min(20,Math.trunc(Number(url.searchParams.get('limit')??10))||10));
    return {...referralFacts(limit),walletNexAvailable:demoWalletNex(state,now),limit,
      source:'ledger',sourceEnvironment:'PRODUCTION',runId:null,
      factSources:['nx_referral_reward_settlement','nx_wallet_ledger','nx_earnings_release_entry','nx_user_wallet'],refreshedAt:iso};
  }
  if(pathname==='/api/app/team/network') {
    const preset=usesRankPreset(state);
    const afterId=Number(url.searchParams.get('afterId')??0);
    const roster=networkMembers();
    const available=preset?roster.filter(member=>Number(member.id)>afterId):roster;
    // Small preview pages exercise the same cursor contract without a larger synthetic network.
    const pageSize=100;
    const members=preset?available.slice(0,pageSize).map(({paidOrders,sponsorUserId,...member})=>member):available;
    const nextCursor=available.length>members.length?members.at(-1).id:null;
    return {...authority,source:'server',generatedAt:iso,totalMembers:members.length,directMembers:members.filter(member=>member.layer===1).length,activeMembers:members.filter(member=>member.status==='ACTIVE').length,monthComputePoints:members.reduce((sum,m)=>sum+m.monthComputePoints,0),lifetimeComputePoints:members.reduce((sum,m)=>sum+m.lifetimeComputePoints,0),members,nextCursor};
  }
  if(pathname==='/api/devices/earnings') {
    const accountId=previewAccountId(state,request.headers?.()??{});
    const ownsWallet=accountId===demoPurchasingAccountId(state);
    const facts=demoFleetFacts(url,locale,state,accountId,computeFacts?.postedTasks);
    const active=facts.devices.filter(device=>device.activatedAt!==null);
    if(state.accountDeletionState==='read-error')throw Object.assign(new Error('DEMO_BALANCE_READ_UNAVAILABLE'),{status:503});
    const data=base();data.walletUsdt=ownsWallet?demoWalletUsdt(state,accountId):0;data.walletNex=ownsWallet?demoWalletNex(state,now):0;data.userJoinedAt=demoH4Account(state).createdAt;
    data.dailyUsdt=active.reduce((sum,device)=>sum+device.dailyUsdt,0);data.dailyNex=active.reduce((sum,device)=>sum+device.dailyNex,0);
    if(state.fleetState==='earning-credit')data.timezone='Asia/Shanghai';
    data.realizedTodayUsdt=Number(facts.devices.reduce((sum,device)=>sum+(device.todayEarningsUsdt??0),0).toFixed(6));
    data.realizedTodayNex=Number(facts.devices.reduce((sum,device)=>sum+(device.todayEarningsNex??0),0).toFixed(6));
    Object.assign(data,facts);
    if(active.length){
      let assignments=[];
      try{
        assignments=read(demoReplacementAssignmentsPath(state)).devices;
      }catch(error){
        if(error.status!==404||error.message!=='COMPUTE_V2_NOT_AVAILABLE')throw error;
      }
      const byDevice=new Map(assignments.map(row=>[row.deviceId,row]));
      data.devices=facts.devices.map(device=>device.activatedAt===null?device:{
        ...device,slotReplacementTiming:demoSlotReplacementTiming(byDevice.get(device.id)),
      });
    }
    return data;
  }
  if(pathname==='/api/app/wallet/bills'||pathname==='/api/app/wallet/bills/summary') {
    const accountId=previewAccountId(state,request.headers?.()??{});
    if(!accountId)throw Object.assign(new Error('AUTH_REQUIRED'),{status:401});
    const bills=accountId===demoPurchasingAccountId(state)?walletBills(state.walletGiftHoldState).filter(row=>row.holdState!=='RELEASED'):[];
    return pathname.endsWith('/summary')?demoWalletBillSummary(bills,now):demoWalletBillList(bills,url.searchParams);
  }
  if(pathname==='/api/vouchers') {
    const offers=!empty&&(state.voucherScopeState==='claimed-expired'||!state.voucherUsed&&state.benefitState!=='finished');
    const data=structuredClone(reviewFixture(url,locale,{...state,offers},request));
    data.vouchers=data.vouchers.map(v=>({...v,voucherName:localized(locale,'设备代金券','Device voucher','Phiếu giảm giá thiết bị')}));
    // A single-product voucher whose product left the catalog: the App has no name for it and must not show the number.
    if(state.voucherScopeState==='single-unnamed')data.vouchers=data.vouchers.map(v=>({...v,applicableSkus:[retiredVoucherSku]}));
    if(state.voucherScopeState==='multiple')data.vouchers=data.vouchers.map(v=>({...v,applicableSkus:JSON.stringify([previewDefaultTrialSku,'stellarbox-pro'])}));
    const designGrant=demoVoucherGrant(state,'V-DESIGN',now);
    if(designGrant)data.vouchers=data.vouchers.map(v=>({...v,...designGrant,claimable:false}));
    const wheelGrant=demoVoucherGrant(state,wheelVoucherId,now,previewAccountId(state,request.headers?.()??{}));
    if(wheelGrant){
      const template=reviewFixture(url,locale,{offers:true},request).vouchers[0];
      data.vouchers.push({...template,...wheelGrant,voucherId:wheelVoucherId,voucherName:'Lucky Spin $50 Device Coupon',
        claimSurfaces:'[]',claimable:false});
    }
    return data;
  }
  if(pathname==='/api/vouchers/V-DESIGN/claim'){
    if(state.voucherScopeState==='claimed-expired')refuse('VOUCHER_NOT_CLAIMABLE_FROM_SURFACE');
    state.voucherClaimed=true;
    return {...authority,voucherId:'V-DESIGN',grantId:'DEMO-GRANT',status:'AVAILABLE',replay:false,source:'nx_growth_voucher_grant'};
  }
  if(pathname==='/api/notifications'||pathname.startsWith('/api/notifications/')) {
    const method=request.method();
    const notificationRows=()=>{
      if(empty)return [];
      const device=demoFixture(new URL('/api/devices/earnings',url.origin),locale,state,request).devices[0];
      const buyer=previewAccountId(state,request.headers?.()??{})===demoPurchasingAccountId(state);
      const orders=demoAccountOrders(url,locale,state,now).filter(item=>buyer||item.orderType!=='TRADE_IN');
      const order=orders.find(item=>item.orderNo==='DEMO-ORDER-002')??orders.find(item=>item.paymentStatus==='PAID');
      const notices=importantNoticeRows(state,previewAccountId(state,request.headers?.()??{}));
      return demoNotifications(locale,state,now,device,order,demoCreditedDeposit(state),notices);
    };
    if(pathname==='/api/notifications')return demoNotificationPage(notificationRows(),url.searchParams,{
      includeActionableUnread:state.fleetState!=='earning-credit',
    });
    if(/^\/api\/notifications\/\d+\/read$/.test(pathname)){state.readIds||=[];state.readIds.push(Number(pathname.split('/')[3]));return null;}
    if(method==='POST'&&pathname==='/api/notifications/read-all'){
      const count=notificationRows().filter(item=>item.readAt===null).length;
      state.read=true;
      return count;
    }
    const deletion=method==='DELETE'&&/^\/api\/notifications\/([^/]+)$/.exec(pathname);
    if(deletion){
      const id=Number(deletion[1]);
      if(!/^\d+$/.test(deletion[1])||!Number.isSafeInteger(id)||id<=0)
        throw Object.assign(new Error('NOTIFICATION_ID_INVALID'),{status:400});
      if(state.clearedNotificationIds?.includes(id))return null;
      const item=notificationRows().find(row=>row.id===id);
      if(!item)throw Object.assign(new Error('NOTIFICATION_NOT_FOUND'),{status:404});
      if(!item.deletable)throw Object.assign(new Error('NOTIFICATION_PROTECTED'),{status:409});
      (state.clearedNotificationIds??=[]).push(id);
      return null;
    }
    if(/^\/api\/notifications\/\d+\/actions$/.test(pathname)){
      const id=Number(pathname.split('/')[3]);
      const item=notificationRows().find(row=>row.id===id);
      if(demoEarningCredits(state).some(sample=>sample.id===id&&sample.actionMissing)){
        state.clearedNotificationIds??=[];
        if(item)state.clearedNotificationIds.push(id);
        throw Object.assign(new Error('NOTIFICATION_NOT_FOUND'),{status:404});
      }
      if(!item?.ctaHref)throw new Error('DEMO_NOTIFICATION_ACTION_UNAVAILABLE');
      return {notificationId:id,action:request.postDataJSON()?.action||'cta',route:item.ctaHref,recorded:true};
    }
  }
  return base(pathname+url.search);
}
