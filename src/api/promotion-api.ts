import type { ApiClient } from './api-client';
import { ApiError, isApiRefusal } from './errors';
import { paymentCommandRetryNotBefore, readPaymentCommand } from './payment-command-api';
import { productMediaUrl } from './product-catalog-contract';
import { parseServerTimestamp } from './server-time';
import { createOrderApi, type OrderApi } from './order-api';
import { shallowReactive } from 'vue';
import { remoteAccountScope } from '@/lib/remote-account-epoch';
import { isHttpReadRateLimit, isReadAuthorizationDenial, isTransientReadFailure, paymentAccessForReadFailure, paymentAccessReady, type PaymentAccess } from '@/lib/remote-read-failure';
import type { PublicPromotion, PublicPromotionPage, Quote as ContractQuote, QuoteInput, Reward, RewardPage, ReferralProgress, OrderReceipt as ContractOrderReceipt, CommandReceipt } from './promotion-contracts';
export type { PublicPromotion, Reward, ExpectedReward, PublicRewardSpec, RewardSpec, RewardState } from './promotion-contracts';
// The shared order projection also carries paymentMethod, which the promotion OpenAPI omits.
const PAYMENT_METHODS=['WALLET','UVEL_WALLET','VOUCHER','HDPAY_BANK','CREGIS_USDT_BSC','CREGIS_USDT_ERC20','CREGIS_USDT_TRC20'] as const;
export type Quote=ContractQuote&{assignableSlots?:number;inventoryQuantity?:number};
export type OrderReceipt=ContractOrderReceipt&{paymentMethod?:typeof PAYMENT_METHODS[number]|null};
export type PromotionOrder = Omit<OrderReceipt, 'orderStatus'> & {
  orderStatus: OrderReceipt['orderStatus'] | 'PAID' | 'PROCESSING' | 'PROVISIONING' | 'PROVISIONING_FAILED';
};
export const PROMOTION_CAPABILITIES: QuoteInput['clientCapabilities']=['PROMOTION_QUOTE_V1','ORDER_ITEM_QUANTITIES_V1','PROMOTION_REWARDS_V1'];
export type PromotionItem = { productNo:string; quantity:number };
export type PromotionQuoteInput = {
  items: PromotionItem[];
  activityId: string | null;
  voucherId?: string | null;
  autoSelectPromotion?: boolean;
  locale: string;
};
type PromotionQuoteRead = {
  access: PaymentAccess;
  quote: Quote | null;
  cause?: unknown;
  retryNotBefore: number;
};
const emptyQuoteRead: PromotionQuoteRead = { access: { status: "pending" }, quote: null, retryNotBefore: 0 };
function promotionQuoteBody(input: PromotionQuoteInput) {
  const { items, activityId, voucherId = null, autoSelectPromotion = true } = input;
  return { items, activityId, voucherId, ...(!autoSelectPromotion ? { autoSelectPromotion: false } : {}),
    clientCapabilities: PROMOTION_CAPABILITIES };
}

export type CheckoutQuoteBlock = 'outOfStock' | 'soldOut' | 'monthlyQuota' | 'purchaseConditions' | 'productMissing' | 'capacity' | 'unavailable';
export function checkoutQuoteBlock(cause: unknown, source: 'quote' | 'eligibility' = 'quote'): CheckoutQuoteBlock | null {
  // Eligibility can report a denial in a successfully read snapshot or in an API error.
  const decision = typeof cause === 'string' ? cause : null;
  if (isApiRefusal(cause, 404, 'PRODUCT_NOT_AVAILABLE')) return source === 'eligibility' ? 'productMissing' : 'outOfStock';
  if (decision === 'PRODUCT_NOT_AVAILABLE' || decision === 'PRODUCT_NOT_RELEASED') return 'productMissing';
  if (decision === 'PRODUCT_OUT_OF_STOCK' || isApiRefusal(cause, 409, 'PRODUCT_OUT_OF_STOCK')
      || isApiRefusal(cause, 409, 'BUNDLE_PRODUCT_NOT_AVAILABLE')) return 'outOfStock';
  if (decision === 'F4B_MONTHLY_QUOTA_EXHAUSTED' || isApiRefusal(cause, 409, 'F4B_MONTHLY_QUOTA_EXHAUSTED')) return 'monthlyQuota';
  if (decision === 'PURCHASE_GATE_SOLD_OUT' || isApiRefusal(cause, 409, 'PURCHASE_GATE_SOLD_OUT')) return 'soldOut';
  if (decision === 'F4B_REQUIREMENTS_NOT_MET' || decision === 'PURCHASE_GATE_NOT_MET'
      || isApiRefusal(cause, 409, 'F4B_REQUIREMENTS_NOT_MET', 'PURCHASE_GATE_NOT_MET')
      || isApiRefusal(cause, 403, 'PURCHASE_GATE_NOT_MET')) return 'purchaseConditions';
  if (isApiRefusal(cause, 409, 'CAPACITY_REPLACEMENT_REQUIRED')) return 'capacity';
  if (isApiRefusal(cause, 404, 'PROMOTION_RESOURCE_NOT_FOUND')) return 'productMissing';
  if (cause instanceof ApiError) {
    const status = cause.kind === 'http' ? cause.status : cause.kind === 'business' ? cause.code : undefined;
    if ((cause.kind === 'network' && cause.retryable) || status === 408 || (status ?? 0) >= 500
        || (source === 'eligibility' && cause.kind === 'http' && status === 429)) return 'unavailable';
  }
  return null;
}
export type CheckoutCreateBlock = Exclude<CheckoutQuoteBlock, 'unavailable'> | 'promotionUnavailable' | 'promotionIneligible';

/** Only explicit purchase refusals settle a create. Transport and idempotency errors still need readback. */
export function checkoutCreateBlock(cause: unknown): CheckoutCreateBlock | null {
  if (!(cause instanceof ApiError)) return null;
  if (isApiRefusal(cause, 409, 'PURCHASE_GATE_BLOCKED')) return 'purchaseConditions';
  if (isApiRefusal(cause, 409, 'PRODUCT_NOT_AVAILABLE', 'PRODUCT_NOT_RELEASED', 'BUNDLE_PRODUCT_NOT_RELEASED')) return 'productMissing';
  if (isApiRefusal(cause, 409, 'PROMOTION_ELIGIBILITY_CHANGED')) return 'promotionIneligible';
  if (isApiRefusal(cause, 409, 'PROMOTION_CAPACITY_UNAVAILABLE')) return 'promotionUnavailable';
  if (isApiRefusal(cause, 409, 'PROMOTION_DEVICE_CAPACITY_UNAVAILABLE')) return 'capacity';
  const block = checkoutQuoteBlock(cause);
  return block === 'unavailable' ? null : block;
}
export type PromotionOperation='createOrder'|'createBundle'|'payOrder'|'cancelOrder';
let quoteSequence=0;
// IDEMPOTENCY-FRESH-OK: Each explicit quote read is a new estimate without reservation; transport retries retain this request's key.
function quoteRequestKey():string{return 'promotion-quote-'+(globalThis.crypto?.randomUUID?.()??`${Date.now().toString(36)}-${++quoteSequence}-${Math.random().toString(36).slice(2)}`);}
function invalid():never {throw new ApiError({kind:'protocol',message:'PROMOTION_RESPONSE_INVALID'});}
function object(value:unknown):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value))return invalid();return value as Record<string,unknown>;}
function string(value:unknown):string{if(typeof value!=='string'||!value.trim())return invalid();return value;}
function time(value:unknown):string{const v=string(value);if(!Number.isFinite(Date.parse(v)))return invalid();return v;}
function array(value:unknown):unknown[]{if(!Array.isArray(value))return invalid();return value;}
function amount(value:unknown):string{if(typeof value!=='string'||!/^(0|[1-9]\d{0,11})(\.\d{1,6})?$/.test(value))return invalid();return value;}
function quantity(value:unknown):number{if(typeof value!=='number'||!Number.isSafeInteger(value)||value<1||value>100)return invalid();return value;}
function localizedText(value:unknown):void{const text=object(value);['zh','en','vi'].forEach(language=>string(text[language]));}
function positiveInteger(value:unknown):number{if(typeof value!=='number'||!Number.isSafeInteger(value)||value<1)return invalid();return value;}
function disclosure(value:unknown,device:boolean):void {const d=object(value);if(device)string(d.deviceName);else if(d.deviceName!==null)return invalid();for(const key of ['title','terms','refundTerms','benefitDescription']){const l=object(d[key]);['zh','en','vi'].forEach(language=>string(l[language]));}if(d.deviceRights!==null){const rights=object(d.deviceRights);for(const key of ['taskEnabled','countsAsDeviceHolding','countsForRank','transferable','exchangeable'])if(typeof rights[key]!=='boolean')return invalid();if(!['AUTO','MANUAL'].includes(string(rights.activationMode))||!['ISSUED','ACTIVATED'].includes(string(rights.effectiveOn))||!['REVOKE_IF_UNUSED','MANUAL_IF_USED'].includes(string(rights.revocationMode)))return invalid();if(rights.durationDays!==null&&(typeof rights.durationDays!=='number'||!Number.isSafeInteger(rights.durationDays)||rights.durationDays<1))return invalid();}}
function expected(value:unknown):void{const r=object(value);string(r.lineId);quantity(r.groups);rewardSpec(r.reward);if(object(r.reward).type==='DISCOUNT_USDT'&&r.beneficiaryRole!=='BUYER')return invalid();disclosure(r.disclosure,object(r.reward).type==='DEVICE');if(!['ELIGIBLE','INELIGIBLE','UNKNOWN'].includes(string(r.eligibility)))return invalid();}
export function validatePromotionItems(items:readonly PromotionItem[]):void{if(items.length<1||items.length>8||new Set(items.map(i=>i.productNo)).size!==items.length||items.reduce((sum,item)=>sum+quantity(item.quantity),0)>100)return invalid();items.forEach(i=>string(i.productNo));}
function rewardSpec(value:unknown):void{
  const r=object(value);string(r.rewardRuleId);
  if(!['BUYER','DIRECT_INVITER'].includes(string(r.beneficiaryRole)))return invalid();
  if(r.type==='DEVICE'){string(r.giftProductNo);quantity(r.quantity);}
  else{
    if(!['USDT','UVT','DISCOUNT_USDT'].includes(string(r.type)))return invalid();
    amount(r.amount);
    if(r.type==='DISCOUNT_USDT'&&(r.beneficiaryRole!=='BUYER'||r.calculation!=='FIXED'||r.assetPolicy!==undefined||!/[1-9]/.test(String(r.amount))))return invalid();
  }
}
function bannerImage(p:Record<string,unknown>):void {
  if(p.bannerImageUrl===null||p.bannerImageUrl===undefined)return;
  if(typeof p.bannerImageUrl!=='string'||!/^\/api\/promotions\/[A-Za-z0-9][A-Za-z0-9._-]{0,127}\/banner\/[1-9][0-9]*$/.test(p.bannerImageUrl)
    ||p.bannerImageUrl!==`/api/promotions/${p.activityId}/banner/${p.version}`||p.state!=='ACTIVE')return invalid();
}
function repurchaseFields(p: Record<string, unknown>): void {
  if (p.repurchaseWindow != null) {
    const window = object(p.repurchaseWindow);
    for (const bound of [window.minDays, window.maxDays]) {
      if (bound !== null && (typeof bound !== 'number' || !Number.isSafeInteger(bound) || bound < 0)) invalid();
    }
  }
  if (p.lastValidPurchaseAt != null) {
    const purchaseAt = string(p.lastValidPurchaseAt);
    if (!/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(purchaseAt) || parseServerTimestamp(purchaseAt) === null) invalid();
  }
}
function readProductImages(activity: Record<string, unknown>): void {
  const images = activity.productImages;
  if (images == null) return;
  const valid: Record<string, string> = Object.create(null);
  for (const [sku, value] of Object.entries(object(images))) {
    const url = typeof value === 'string' ? productMediaUrl(value) : undefined;
    if (url) valid[sku] = url;
  }
  activity.productImages = valid;
}
function readItemImage(item: Record<string, unknown>): void {
  if (item.imageUrl != null) item.imageUrl = typeof item.imageUrl === 'string' ? productMediaUrl(item.imageUrl) ?? null : null;
}
function firstPurchaseCondition(value: unknown): void {
  if (value === null || value === undefined) return;
  const condition = object(value);
  if ((condition.mode !== 'FIRST_ELIGIBLE_ORDER' && condition.mode !== 'FIRST_ELIGIBLE_UNIT')
    || typeof condition.restoreAfterRefund !== 'boolean' || Object.keys(condition).length !== 2) invalid();
}

function promotion(value:unknown):PublicPromotion{const p=object(value);bannerImage(p);repurchaseFields(p);firstPurchaseCondition(p.firstPurchaseCondition);readProductImages(p);string(p.activityId);if(typeof p.version!=='number'||!Number.isSafeInteger(p.version)||p.version<1)return invalid();if(!['SKU_GIFT','FIRST_PURCHASE','DIRECT_REFERRAL','MULTI_PRODUCT','REPURCHASE'].includes(string(p.template))||!['DRAFT','SCHEDULED','ACTIVE','PAUSED','ENDED','ARCHIVED'].includes(string(p.state))||!['SIGN_IN_REQUIRED','ESTIMATE_ELIGIBLE','INELIGIBLE','UNKNOWN'].includes(string(p.eligibility)))return invalid();array(p.minimumClientCapabilities).forEach(c=>{if(!PROMOTION_CAPABILITIES.includes(c as typeof PROMOTION_CAPABILITIES[number]))return invalid();});time(p.serverTime);time(p.startsAt);time(p.endsAt);for(const key of ['title','terms']){const l=object(p[key]);['zh','en','vi'].forEach(lang=>string(l[lang]));}array(p.productNos).forEach(string);array(p.rewardRules).forEach(v=>{const r=object(v);string(r.ruleId);string(r.productNo);quantity(r.minBuyQty);if(!['PER_GROUP','ONCE_PER_ORDER'].includes(string(r.repeatMode)))return invalid();for(const key of ['maxGroups','maxGroupsPerPerson']){const limit=object(r[key]);if(limit.mode!=='UNLIMITED'&&(limit.mode!=='LIMITED'||typeof limit.value!=='number'||!Number.isSafeInteger(limit.value)||limit.value<1))return invalid();}rewardSpec(r.buyerReward);disclosure(object(r.buyerReward).disclosure,object(r.buyerReward).type==='DEVICE');if(r.inviterReward){rewardSpec(r.inviterReward);if(object(r.inviterReward).type==='DISCOUNT_USDT')return invalid();disclosure(object(r.inviterReward).disclosure,object(r.inviterReward).type==='DEVICE');}});return p as PublicPromotion;}
function quote(value:unknown):Quote{
  const p=object(value);string(p.quoteId);string(p.quoteHash);time(p.serverTime);time(p.expiresAt);
  for(const field of ['assignableSlots','inventoryQuantity']){
    const count=p[field];
    if(count!==undefined&&(typeof count!=='number'||!Number.isSafeInteger(count)||count<0))return invalid();
  }
  ['subtotalUsdt','discountUsdt','amountUsdt'].forEach(k=>amount(p[k]));
  if(p.promotionDiscountUsdt!==undefined)amount(p.promotionDiscountUsdt);
  if(p.reserved!==false||!['ELIGIBLE','INELIGIBLE','UNKNOWN'].includes(string(p.eligibility)))return invalid();
  const lines=array(p.items).map(v=>{const r=object(v);readItemImage(r);string(r.lineId);['unitPriceUsdt','subtotalUsdt','discountUsdt','payableUsdt'].forEach(k=>amount(r[k]));if(r.promotionDiscountUsdt!==undefined)amount(r.promotionDiscountUsdt);return {lineId:string(r.lineId),productNo:string(r.productNo),quantity:quantity(r.quantity)};});
  validatePromotionItems(lines);
  if(p.itemCount!==lines.length||p.quantity!==lines.reduce((sum,line)=>sum+line.quantity,0)||new Set(lines.map(line=>line.lineId)).size!==lines.length)return invalid();
  positiveInteger(p.bundlePolicyVersion);if(p.activityId!==null)string(p.activityId);if(p.activityVersion!==null)positiveInteger(p.activityVersion);
  array(p.warnings).forEach(localizedText);array(p.expectedRewards).forEach(v=>{expected(v);if(!lines.some(line=>line.lineId===object(v).lineId))return invalid();});return p as Quote;
}
function reward(value:unknown):Reward{
  const r=object(value);string(r.obligationId);string(r.orderNo);string(r.activityId);string(r.orderLineId);time(r.updatedAt);rewardSpec(r.reward);disclosure(r.disclosure,object(r.reward).type==='DEVICE');
  if(object(r.reward).type==='DISCOUNT_USDT')return invalid();
  if(typeof r.refundHold!=='boolean'||!['BUYER','DIRECT_INVITER'].includes(string(r.beneficiaryRole))||!['PENDING','READY','PROCESSING','ISSUED','RETRYABLE_FAILED','OUTCOME_UNKNOWN','CANCELLED','REVERSAL_PENDING','REVERSED','MANUAL_REVIEW'].includes(string(r.state)))return invalid();
  array(r.refundRequestIds).forEach(string);
  if(r.assetReceipt!==null){const receipt=object(r.assetReceipt);array(receipt.deviceIds).forEach(positiveInteger);array(receipt.instanceNos).forEach(string);if(!['PROMOTION_GIFT','PROMOTION_REWARD'].includes(string(receipt.source)))return invalid();if(receipt.issuedAt!==null)time(receipt.issuedAt);for(const key of ['ledgerBizNo','earningsEntryNo'])if(receipt[key]!==null)string(receipt[key]);}
  return r as Reward;
}
function parsePromotionOrder(value: unknown, history: boolean): PromotionOrder {
  const r=object(value);string(r.orderNo);
  if(r.recoveredQuoteId!==undefined && (!r.promotionQuoteId || string(r.recoveredQuoteId)===r.promotionQuoteId))return invalid();
  // Legacy non-promotion receipts retain their existing transport shape.
  if(r.promotionQuoteId){
    string(r.promotionQuoteId);time(r.payBy);quantity(r.quantity);amount(r.amountUsdt);
    const items=array(r.items).map(value=>{const item=object(value);readItemImage(item);return {lineId:string(item.lineId),productNo:string(item.productNo),productName:string(item.productName),quantity:quantity(item.quantity)};});
    validatePromotionItems(items);if(new Set(items.map(item=>item.lineId)).size!==items.length||r.quantity!==items.reduce((sum,item)=>sum+item.quantity,0))return invalid();
    array(r.rewards).forEach(value=>{expected(value);if(!items.some(item=>item.lineId===object(value).lineId))return invalid();});
    const orderStatus = string(r.orderStatus);
    const historyFulfillment = history && r.paymentStatus === 'PAID' && (
      (orderStatus === 'PAID' && r.activationStatus === 'WAITING_PROVISIONING' && r.canonicalStatus === 'paid'
        && typeof r.paidAt === 'number' && Number.isSafeInteger(r.paidAt) && r.paidAt >= 0 && r.activatedAt == null)
      || ((orderStatus === 'PROVISIONING' || orderStatus === 'PROCESSING') && r.activationStatus === 'PROVISIONING' && r.canonicalStatus === 'provisioning')
      || (orderStatus === 'PROVISIONING_FAILED' && r.activationStatus === 'PROVISIONING_FAILED' && r.canonicalStatus === 'provisioning_failed')
    );
    if (!['PENDING','PAID','CANCELLED','EXPIRED','REFUNDED'].includes(string(r.paymentStatus))
      || (!['PENDING_PAYMENT','COMPLETED','CANCELLED','EXPIRED','REFUNDED'].includes(orderStatus) && !historyFulfillment)) return invalid();
  }
  else {string(r.paymentStatus);string(r.orderStatus);}
  if(r.paymentMethod!==undefined&&r.paymentMethod!==null&&!PAYMENT_METHODS.includes(r.paymentMethod as typeof PAYMENT_METHODS[number]))return invalid();
  if(r.paidTotalUsdt!==undefined&&r.paidTotalUsdt!==null&&(typeof r.paidTotalUsdt!=='string'||!/^(0|[1-9]\d{0,11})(\.\d{1,2})?$/.test(r.paidTotalUsdt)))return invalid();
  return r as PromotionOrder;
}
export function parsePromotedOrder(value: unknown): OrderReceipt {
  return parsePromotionOrder(value, false) as OrderReceipt;
}
function page<T>(value:unknown,parse:(value:unknown)=>T):{items:T[];nextCursor:string|null;hasMore:boolean}{const p=object(value);if(typeof p.hasMore!=='boolean'||(p.nextCursor!==null&&typeof p.nextCursor!=='string'))return invalid();return {items:array(p.items).map(parse),nextCursor:p.nextCursor as string|null,hasMore:p.hasMore};}
function query(fields:Record<string,unknown>):string{return Object.entries(fields).filter(([,v])=>v!==null&&v!==undefined&&v!=='').map(([k,v])=>encodeURIComponent(k)+'='+encodeURIComponent(String(v))).join('&');}
function promotionCommandPath(key: string, operation: PromotionOperation, targetId: string): string {
  return '/api/promotion-commands/' + encodeURIComponent(key) + '?' + query({ operation, targetId });
}
export class PromotionOrderReadLimited extends ApiError {
  constructor(readonly orderNo: string, readonly dispatched: boolean, cause?: ApiError) {
    super({ kind: "http", status: 429, message: cause?.message ?? "ORDER_LIST_COOLDOWN", code: cause?.code });
  }
}

type RewardFilters = {cursor?:string|null;limit?:number;activityId?:string;state?:string;orderNo?:string};
const rewardListPath = (filters: RewardFilters) => '/api/promotion-rewards?'+query(filters);

export function createPromotionApi(client:ApiClient, orders: Pick<OrderApi, "readList" | "captureListRead" | "listDenial" | "listRetryNotBefore"> = createOrderApi(client), quoteEnvironmentCurrent = () => true){
  const failedPages = new Map<string, { cursor: string | null; current: () => boolean }>();
  function orderLookupRetryNotBefore(orderNo: string): number {
    const failed = failedPages.get(orderNo);
    if (failed && !failed.current()) failedPages.delete(orderNo);
    return Math.max(orders.listRetryNotBefore(null, 100),
      failed?.current() ? orders.listRetryNotBefore(failed.cursor, 100) : 0);
  }
  const quoteReads = shallowReactive(new Map<string, PromotionQuoteRead>());
  const quoteFlights = new Map<string, Promise<Quote>>();
  let quoteEpoch = -1;
  const quoteKey = (input: PromotionQuoteInput) => JSON.stringify([remoteAccountScope.snapshot().epoch, input.locale, promotionQuoteBody(input)]);
  function quoteRead(input: PromotionQuoteInput): PromotionQuoteRead {
    return quoteEnvironmentCurrent() ? quoteReads.get(quoteKey(input)) ?? emptyQuoteRead : emptyQuoteRead;
  }
  function readQuote(input: PromotionQuoteInput, recoverDenied = false): Promise<Quote> {
    validatePromotionItems(input.items);
    const account = remoteAccountScope.snapshot();
    if (!quoteEnvironmentCurrent()) return Promise.reject(new Error("QUOTE_CONTEXT_CHANGED"));
    if (quoteEpoch !== account.epoch) {
      quoteEpoch = account.epoch;
      quoteReads.clear();
      quoteFlights.clear();
    }
    const key = quoteKey(input);
    const previous = quoteRead(input);
    if (Date.now() < previous.retryNotBefore || previous.access.status === "denied" && !recoverDenied)
      return Promise.reject(previous.cause);
    const active = quoteFlights.get(key);
    if (active) return active;
    const current = () => remoteAccountScope.isCurrent(account) && quoteEnvironmentCurrent();
    const read = client.request({ method: 'POST', path: '/api/orders/quote', idempotencyKey: quoteRequestKey(), body: promotionQuoteBody(input) })
      .then(raw => {
        const result = quote(raw);
        if (!current()) throw new Error("QUOTE_CONTEXT_CHANGED");
        quoteReads.set(key, { access: paymentAccessReady, quote: result, retryNotBefore: 0 });
        return result;
      }).catch(cause => {
        if (current()) {
          const block = checkoutQuoteBlock(cause);
          const temporary = block === "unavailable" || isTransientReadFailure(cause);
          const status = cause instanceof ApiError ? cause.status ?? cause.code : undefined;
          const business = block && !temporary || typeof status === "number" && status >= 400 && status < 500
            && !temporary && !isReadAuthorizationDenial(cause);
          const failure = business ? { status: "changed" } as const : paymentAccessForReadFailure(cause);
          const retryNotBefore = failure.status === "limited" ? failure.retryNotBefore : 0;
          const frozen = previous.access.status === "denied" && (failure.status === "limited" || failure.status === "transient");
          quoteReads.set(key, { access: frozen ? previous.access : failure, cause, retryNotBefore,
            quote: temporary ? previous.quote : null });
        }
        throw cause;
      }).finally(() => { if (quoteFlights.get(key) === read) quoteFlights.delete(key); });
    quoteFlights.set(key, read);
    return read;
  }
  return {
  async list(filters:{cursor?:string|null;limit?:number;activityId?:string;placement?:'home.purchase-promotion'}={},authenticated=false):Promise<PublicPromotionPage>{return page(await client.request({path:'/api/promotions?'+query(filters),authenticated}),promotion);},
  async get(activityId:string,authenticated=false):Promise<PublicPromotion>{return promotion(await client.request({path:'/api/promotions/'+encodeURIComponent(activityId),authenticated}));},
  quote: readQuote, quoteRead,
  async create(quote:Quote,key:string,voucherId:string|null=null):Promise<OrderReceipt>{const items=quote.items.map(({productNo,quantity})=>({productNo,quantity}));validatePromotionItems(items);const bundle=items.length>1;return parsePromotedOrder(await client.request({method:'POST',path:bundle?'/api/orders/bundle':'/api/orders',idempotencyKey:key,body:bundle?{items,policyVersion:quote.bundlePolicyVersion,expectedAmountUsdt:quote.amountUsdt,promotionQuoteId:quote.quoteId}:{...items[0],voucherId,promotionQuoteId:quote.quoteId}}));},
  async pay(orderNo:string,key:string,authorization?:import('./payment-password-api').PaymentPasswordAuthorization):Promise<OrderReceipt>{const denial=orders.listDenial();if(denial)throw denial;return parsePromotedOrder(await client.request({method:'POST',path:'/api/orders/'+encodeURIComponent(orderNo)+'/pay',idempotencyKey:key,body:authorization,retryAfterAuth:false}));},
  async paymentCommand(key:string){const result=await readPaymentCommand(client,'order-pay',key);return {...result,...(result.status==='SUCCEEDED'?{order:parsePromotedOrder(result.receipt)}:{})};},
  paymentCommandRetryNotBefore: (key: string) => paymentCommandRetryNotBefore(client, 'order-pay', key),
  async cancel(orderNo:string,key:string):Promise<OrderReceipt>{const denial=orders.listDenial();if(denial)throw denial;return parsePromotedOrder(await client.request({method:'POST',path:'/api/orders/'+encodeURIComponent(orderNo)+'/cancel',idempotencyKey:key,retryAfterAuth:false}));},
  orderLookupRetryNotBefore,
  async findOrder(orderNo:string):Promise<PromotionOrder|null>{
    const denial = orders.listDenial();
    if (denial) throw denial;
    if (Date.now() < orderLookupRetryNotBefore(orderNo)) throw new PromotionOrderReadLimited(orderNo, false);
    let cursor:string|null=null;
    const seen=new Set<string>();
    const current=orders.captureListRead();
    do{
      if (Date.now() < orders.listRetryNotBefore(cursor, 100)) {
        failedPages.set(orderNo, { cursor, current });
        throw new PromotionOrderReadLimited(orderNo, false);
      }
      let p: Record<string, unknown>;
      try {
        p = await orders.readList(cursor, 100, object);
      } catch (cause) {
        if (!current() || !isHttpReadRateLimit(cause)) throw cause;
        failedPages.set(orderNo, { cursor, current });
        throw new PromotionOrderReadLimited(orderNo, true, cause);
      }
      if(!current())throw new ApiError({kind:"auth",message:"ORDER_LIST_READ_SUPERSEDED"});
      const found=array(p.orders).find(v=>object(v).orderNo===orderNo);
      if(found){
        const order=object(found);
        // Order history marks the absence of a selected payment method as PENDING.
        const result = parsePromotionOrder(order.paymentMethod==='PENDING'?{...order,paymentMethod:null}:order, true);
        failedPages.delete(orderNo);
        return result;
      }
      cursor=typeof p.nextCursor==='string'?p.nextCursor:null;
      if(cursor&&seen.has(cursor))return invalid();
      if(cursor)seen.add(cursor);
    }while(cursor);
    failedPages.delete(orderNo);
    return null;
  },
  commandRetryNotBefore: (key: string, operation: PromotionOperation, targetId: string) =>
    client.readCooldownUntil?.(promotionCommandPath(key, operation, targetId)) ?? 0,
  async command(key:string,operation:PromotionOperation,targetId:string):Promise<CommandReceipt>{const r=object(await client.request({path:promotionCommandPath(key,operation,targetId)}));if(r.operation!==operation||r.targetId!==targetId||r.idempotencyKey!==key||!['PROCESSING','SUCCEEDED','FAILED','OUTCOME_UNKNOWN','NOT_FOUND'].includes(string(r.status)))return invalid();if(r.order!==null)parsePromotedOrder(r.order);return r as CommandReceipt;},
  rewardsRetryNotBefore: (filters: RewardFilters) => client.readCooldownUntil?.(rewardListPath(filters)) ?? 0,
  async rewards(filters:RewardFilters={}):Promise<RewardPage>{return page(await client.request({path:rewardListPath(filters)}),reward);},
  async reward(id:string):Promise<Reward>{return reward(await client.request({path:'/api/promotion-rewards/'+encodeURIComponent(id)}));},
  async referral(activityId:string):Promise<ReferralProgress>{const p=object(await client.request({path:'/api/promotions/'+encodeURIComponent(activityId)+'/referral-progress'}));if(p.activityId!==activityId||typeof p.qualifyingOrders!=='number'||!Number.isSafeInteger(p.qualifyingOrders)||p.qualifyingOrders<0)return invalid();time(p.serverTime);array(p.ownRewards).forEach(reward);return p as ReferralProgress;},
};}
export type PromotionApi=ReturnType<typeof createPromotionApi>;
