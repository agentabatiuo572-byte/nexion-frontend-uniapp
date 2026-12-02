import type { PromotionItem, Quote } from '../api/promotion-api';
import type { OrderReceipt, PromotionApi, PromotionOperation, PromotionOrder } from '../api/promotion-api';
import { checkoutCreateBlock, parsePromotedOrder, type CheckoutCreateBlock } from '../api/promotion-api';
import { ApiError } from '../api/errors';
import { orderTrialConversionRequired } from './order-payment-rejection';

export function plainPromotionOrderProduct(order: PromotionOrder | null): string | undefined {
  if (order?.paymentStatus !== 'PENDING' || order.quantity !== 1 || (order.orderType && order.orderType !== 'SINGLE')
      || order.items?.length !== 1 || order.items[0].quantity !== 1 || order.rewards?.length !== 0
      || Number(order.discountUsdt) !== 0 || Number(order.promotionDiscountUsdt) > 0) return;
  return order.items[0].productNo;
}

function plainQuoteProduct(quote: Quote | null, voucherId?: string | null): string | undefined {
  if (quote?.activityId !== null || voucherId || quote.items.length !== 1 || quote.items[0].quantity !== 1) return;
  return quote.items[0].productNo;
}

export interface PromotionPendingCommand { key: string; operation: PromotionOperation; targetId: string; paymentMethod?: 'WALLET' | 'EXTERNAL' }
export interface PromotionCheckoutRecord { quote: Quote | null; order: PromotionOrder | null; pending: PromotionPendingCommand | null; previousPayment?: PromotionPendingCommand; voucherId?:string|null; voucherMode?:'auto'|'manual'; leavePromptShown?:boolean; paymentIntentRevision?:number }
export const PROMOTION_CHECKOUT_TABLE='nexgrid-promotion-checkout-v1';
/** A record without the payment the server no longer holds: the next payment takes a new key, and only the user starts it. */
export function withoutPromotionPayment(record:PromotionCheckoutRecord,key:string):PromotionCheckoutRecord{
  return record.pending?.operation==='payOrder'&&record.pending.key===key?{...record,pending:null,paymentIntentRevision:(record.paymentIntentRevision??0)+1}:record;
}
function checkoutItemsKey(items: readonly PromotionItem[]): string {
  return JSON.stringify(items.map(({ productNo, quantity }) => JSON.stringify([productNo, quantity])).sort());
}

function matchesActivityBundle(intent: string, activityId: string, itemsKey: string, voucherContext: string[]): boolean {
  try {
    const stored: unknown = JSON.parse(intent);
    if (!Array.isArray(stored)) return false;
    const [storedActivityId, storedItems, ...storedVoucherContext] = stored;
    return storedActivityId === activityId && Array.isArray(storedItems)
      && JSON.stringify(storedVoucherContext) === JSON.stringify(voucherContext)
      && checkoutItemsKey(storedItems) === itemsKey;
  } catch {
    return false;
  }
}

export function selectPromotionCheckoutRecord(records:Record<string,PromotionCheckoutRecord>,input:{activityId:string;items:PromotionItem[];orderNo?:string;voucherId?:string;upgradeActivityId?:string}){
  const voucherContext = input.voucherId ? [input.voucherId, input.upgradeActivityId ?? ''] : [];
  const requested=input.orderNo?JSON.stringify(['order',input.orderNo]):JSON.stringify([input.activityId,input.items,...voucherContext]);
  const entries=Object.entries(records),pending=entries.find(([,record])=>!!record.pending);
  let original=input.orderNo?entries.find(([intent,record])=>intent===requested&&record.order?.orderNo===input.orderNo)??entries.find(([,record])=>record.order?.orderNo===input.orderNo):undefined;
  if (!pending && !input.orderNo && input.activityId && input.items.length > 1
    && records[requested]?.order?.paymentStatus !== 'PENDING') {
    const itemsKey = checkoutItemsKey(input.items);
    // Keep the stored intent so recovery and subsequent writes address the same record.
    original = entries.find(([intent, record]) => record.order?.paymentStatus === 'PENDING'
      && matchesActivityBundle(intent, input.activityId, itemsKey, voucherContext));
  }
  const intent=pending?.[0]??original?.[0]??requested;
  let record=pending?.[1]??original?.[1]??records[intent];
  const orderNo=record?.order?.orderNo;
  if(record&&!record.leavePromptShown&&orderNo&&entries.some(([,other])=>other.order?.orderNo===orderNo&&other.leavePromptShown))record={...record,leavePromptShown:true};
  return {intent,record,openedOriginal:!!pending&&intent!==requested};
}
export interface PromotionSessionPorts {
  api: Pick<PromotionApi, 'create' | 'pay' | 'cancel' | 'command' | 'paymentCommand' | 'findOrder'>;
  read(): PromotionCheckoutRecord | null;
  save(record: PromotionCheckoutRecord): void;
  key(intent: string): string;
  releaseKey(intent: string, key: string): boolean;
  current(): boolean;
  isExternalPaymentRefused(key: string): boolean;
  onTrialConversionRequired?(productNo: string): void;
}
/** One durable original command. Querying never issues or retries a mutation. */
export class PromotionCheckoutSession {
  record: PromotionCheckoutRecord;
  busy = false;
  private commandUnknown = false;
  get externalPaymentRefused(): boolean {
    const pending = this.record.pending;
    return pending?.operation === 'payOrder' && pending.paymentMethod === 'EXTERNAL'
      && this.ports.isExternalPaymentRefused(pending.key);
  }
  get unknown(): boolean { return this.commandUnknown && !this.externalPaymentRefused; }
  confirmed = false;
  paidReceipt: OrderReceipt | null = null;
  paidReceiptKey: string | null = null;
  retryOriginal = false;
  private unseenPaymentKey: string | null = null;
  constructor(private ports: PromotionSessionPorts, record?: PromotionCheckoutRecord | null) {
    this.record = record ?? { quote: null, order: null, pending: null };
    this.commandUnknown = !!this.record.pending;
  }
  /** Adopt only recovery for this session's intent, leaving a live review quote alone. */
  restoreForegroundRecovery(): boolean {
    const stored = this.ports.read();
    if (this.busy || (!stored?.pending && !stored?.order)) return false;
    if (JSON.stringify([stored.pending, stored.order]) === JSON.stringify([this.record.pending, this.record.order])) return false;
    this.record = stored;
    this.commandUnknown = !!stored.pending;
    this.confirmed = false;
    this.retryOriginal = false;
    this.unseenPaymentKey = null;
    return true;
  }
  setQuote(quote: Quote,voucherId:string|null=null): void {
    if (this.busy || this.record.pending || this.record.order) throw new Error('ORIGINAL_ORDER_UNRESOLVED');
    this.persist({ ...this.record, quote, order: null, pending: null,voucherId,voucherMode:this.record.voucherMode??(this.record.voucherId!==undefined?'manual':'auto') });
    this.confirmed = false;
  }
  invalidateQuote():void {if(this.busy||this.record.pending||this.record.order)throw new Error('ORIGINAL_ORDER_UNRESOLVED');this.persist({...this.record,quote:null,order:null,pending:null});this.confirmed=false;}
  selectVoucher(voucherId:string|null):void {
    if(this.busy||this.record.pending||this.record.order)throw new Error('ORIGINAL_ORDER_UNRESOLVED');
    this.persist({...this.record,quote:null,voucherId,voucherMode:'manual'});this.confirmed=false;
  }
  /** The live copy of withoutPromotionPayment: the stored row may already be released. */
  releaseExternalPayment(key:string):boolean {
    if(this.record.pending?.key!==key)return false;
    if (!this.persist(withoutPromotionPayment(this.record,key))) return true;
    this.commandUnknown=false;this.confirmed=!!this.record.order;this.retryOriginal=false;
    return true;
  }
  rememberLeavePrompt():void {this.persist({...this.record,leavePromptShown:true});}
  /** Another page can release this key while the session still holds its old pending row. */
  private adoptReleasedPayment(): boolean {
    const pending = this.record.pending;
    if (pending?.operation !== 'payOrder') return false;
    const stored = this.ports.read();
    if (stored?.pending?.key === pending.key) return false;
    if (!stored || (stored.paymentIntentRevision ?? 0) <= (this.record.paymentIntentRevision ?? 0)) {
      this.ports.save(this.record);
      this.commandUnknown = true; this.confirmed = false; this.retryOriginal = false;
      return false;
    }
    this.record = stored;
    this.commandUnknown = !!this.record.pending;
    this.confirmed = !!this.record.order && !this.unknown;
    this.retryOriginal = false;
    this.unseenPaymentKey = null;
    return true;
  }
  private persist(record: PromotionCheckoutRecord): boolean {
    if (!this.ports.current()) throw new Error('ACCOUNT_SCOPE_CHANGED');
    if (record.pending?.operation === 'payOrder' && record.pending.key === this.record.pending?.key && this.adoptReleasedPayment()) return false;
    const stored = this.ports.read();
    if (!record.pending) {
      if (stored?.pending && stored.pending.key !== this.record.pending?.key) {
        this.record = stored;
        this.commandUnknown = true; this.confirmed = false; this.retryOriginal = false;
        this.unseenPaymentKey = null;
        return false;
      }
    }
    record = { ...record, paymentIntentRevision: Math.max(stored?.paymentIntentRevision ?? 0, record.paymentIntentRevision ?? 0) };
    this.ports.save(record);
    this.record = record;
    return true;
  }
  canExecute(operation:PromotionOperation):boolean {
    const pending=this.record.pending;
    return !this.busy&&!this.unknown&&(!pending||(operation==='payOrder'||operation==='cancelOrder')&&this.externalPaymentRefused||(this.retryOriginal&&(pending.operation===operation
      ||operation==='cancelOrder'&&pending.operation==='payOrder'&&pending.key===this.unseenPaymentKey)));
  }
  private finishTrialRefusal(pending: PromotionPendingCommand, productNo: string | undefined): boolean {
    if (!productNo || this.record.pending?.key !== pending.key) return false;
    const payment = pending.operation === 'payOrder';
    const next = payment ? withoutPromotionPayment(this.record, pending.key) : { ...this.record, quote: null, pending: null };
    if (!this.persist(next)) return false;
    if (!payment) this.ports.releaseKey(`${pending.operation}:${pending.targetId}`, pending.key);
    this.commandUnknown = false;
    this.confirmed = payment && !!this.record.order;
    this.retryOriginal = false;
    this.unseenPaymentKey = null;
    this.ports.onTrialConversionRequired?.(productNo);
    return true;
  }
  async create(): Promise<CheckoutCreateBlock | null> {
    const q = this.record.quote;
    if (!q || q.eligibility !== 'ELIGIBLE' || this.record.order) throw new Error('QUOTE_NOT_CONFIRMABLE');
    try {
      await this.mutate(q.items.length > 1 ? 'createBundle' : 'createOrder', q.quoteId, key => this.ports.api.create(q, key,this.record.voucherId??null));
      return null;
    } catch (cause) {
      const pending = this.record.pending;
      if (pending && this.ports.current() && orderTrialConversionRequired(cause)
          && this.finishTrialRefusal(pending, plainQuoteProduct(q, this.record.voucherId))) return null;
      const refusal = checkoutCreateBlock(cause);
      if (!refusal || !this.ports.current()) throw cause;
      if (!this.persist({ ...this.record, quote: null, pending: null })) throw cause;
      if (pending) this.ports.releaseKey(`${pending.operation}:${pending.targetId}`, pending.key);
      this.commandUnknown = false;
      this.retryOriginal = false;
      return refusal;
    }
  }
  externalPaymentKey(): string {
    const order = this.record.order;
    if (!order || !this.confirmed || order.paymentStatus !== 'PENDING' || this.busy || this.unknown) throw new Error('ORDER_NOT_CONFIRMED');
    const pending=this.record.pending;
    if(pending&&(pending.operation!=='payOrder'||pending.targetId!==order.orderNo))throw new Error('ORIGINAL_COMMAND_UNRESOLVED');
    const revision = this.record.paymentIntentRevision ?? 0;
    const key = pending?.key??this.ports.key(`payOrder:${order.orderNo}${revision ? `:payment-intent:${revision}` : ''}`);
    if (!this.persist({ ...this.record, pending: { operation: 'payOrder', targetId: order.orderNo, key, paymentMethod: 'EXTERNAL' } })) throw new Error('ORIGINAL_COMMAND_UNRESOLVED');
    this.commandUnknown = true;
    this.unseenPaymentKey=null;
    return key;
  }
  async acceptExternalPayment(raw: unknown): Promise<void> {
    const order = parsePromotedOrder(raw);
    this.acceptPayment(order, this.record.order?.orderNo ?? this.record.pending?.targetId);
  }
  async pay(authorization?: import('@/api/payment-password-api').PaymentPasswordAuthorization): Promise<void> {
    const order = this.record.order;
    if (!order || !this.confirmed || order.paymentStatus !== 'PENDING') throw new Error('ORDER_NOT_CONFIRMED');
    try {
      await this.mutate('payOrder', order.orderNo, key => this.ports.api.pay(order.orderNo, key, authorization));
    } catch (cause) {
      const pending = this.record.pending;
      if (pending?.operation === 'payOrder' && this.ports.current() && orderTrialConversionRequired(cause)
          && this.finishTrialRefusal(pending, order.items?.[0]?.productNo)) return;
      throw cause;
    }
  }
  async cancel(): Promise<void> {
    const order = this.record.order;
    if (!order || !this.confirmed || order.paymentStatus !== 'PENDING') throw new Error('ORDER_NOT_CONFIRMED');
    await this.mutate('cancelOrder', order.orderNo, key => this.ports.api.cancel(order.orderNo, key));
  }
  /** The server definitively refused this cancellation because the order is being paid. */
  async readAfterExternalPaymentRefusal(orderNo: string): Promise<void> {
    const pending = this.record.pending;
    if (pending?.operation !== 'cancelOrder' || pending.targetId !== orderNo) return;
    const order = await this.ports.api.findOrder(orderNo);
    if (order && this.ports.current() && this.record.pending?.key === pending.key) this.acceptOrder(order);
  }
  private async mutate(operation: PromotionOperation, targetId: string, command: (key: string) => Promise<OrderReceipt>): Promise<void> {
    const previous = this.record.pending;
    // A refused external payment created nothing, so the order can still be cancelled; its key stays on record.
    const cancelRefused=operation==='cancelOrder'&&previous?.targetId===targetId&&this.externalPaymentRefused;
    if (this.busy || (previous && !this.retryOriginal && !cancelRefused)) throw new Error('ORIGINAL_COMMAND_UNRESOLVED');
    if(operation==='payOrder'&&previous?.paymentMethod==='EXTERNAL')throw new Error('ORIGINAL_COMMAND_UNRESOLVED');
    const cancelUnseen=cancelRefused||operation==='cancelOrder'&&previous?.operation==='payOrder'&&previous.key===this.unseenPaymentKey&&previous.targetId===targetId;
    if (previous && !cancelUnseen && (previous.operation !== operation || previous.targetId !== targetId)) throw new Error('ORIGINAL_COMMAND_UNRESOLVED');
    const revision=operation==='payOrder'?(this.record.paymentIntentRevision??0):0;
    const identity = (cancelUnseen?null:previous) ?? { operation, targetId, key: this.ports.key(`${operation}:${targetId}${revision?`:payment-intent:${revision}`:''}`) };
    const pending:PromotionPendingCommand=operation==='payOrder'?{...identity,paymentMethod:'WALLET'}:identity;
    if (!this.persist({ ...this.record, pending, ...(cancelUnseen?{previousPayment:previous!}:{}) })) return; // Must succeed before the network write.
    this.unseenPaymentKey=null;
    this.busy = true;
    this.retryOriginal = false;
    try {
      const order = await command(pending.key);
      if (!this.ports.current()) return;
      if(operation==='cancelOrder'&&!['CANCELLED','EXPIRED'].includes(order.paymentStatus))throw new Error('ORDER_CANCELLATION_UNCONFIRMED');
      if (operation === 'payOrder') this.acceptPayment(order, targetId);
      else {
        const creation = operation === 'createOrder' || operation === 'createBundle';
        this.acceptOrder(order, false, creation);
        if (creation && order.paymentStatus === 'PAID' && this.record.order?.orderNo === order.orderNo) {
          this.paidReceipt = order;
          this.paidReceiptKey = pending.key;
        }
      }
    } catch (error) {
      if (operation === 'payOrder' && error instanceof Error && /^PAYMENT_PASSWORD_/.test(error.message)) {
        if (this.ports.current()) {
          this.commandUnknown = false;
          this.confirmed = true;
          this.retryOriginal = true;
        }
        throw error;
      }
      if (this.ports.current()) { this.commandUnknown = true; this.confirmed = false; }
      throw error;
    } finally { this.busy = false; }
  }
  private validateOrder(order: PromotionOrder, q = this.record.quote): void {
    const previous = this.record.order;
    if (previous && previous.orderNo !== order.orderNo) throw new Error('ORIGINAL_ORDER_MISMATCH');
    const decimal = (value: unknown) => String(value).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
    if (q && (order.promotionQuoteId !== q.quoteId || order.quantity !== q.quantity || decimal(order.amountUsdt) !== decimal(q.amountUsdt))) throw new Error('ORDER_QUOTE_MISMATCH');
    if (!order.promotionQuoteId || !order.payBy || !Array.isArray(order.rewards)||!Array.isArray(order.items)||!order.items.length) throw new Error('ORDER_RECEIPT_INCOMPLETE');
    const stable = (value: unknown): string => JSON.stringify(value, function(_key, entry) { return entry && typeof entry==='object' && !Array.isArray(entry) ? Object.fromEntries(Object.keys(entry).sort().map(key=>[key,entry[key]])) : entry; });
    // Quote line IDs identify the requested SKU; a created order replaces them
    // with its canonical order-line IDs. All approved reward content must match.
    type PurchaseLine={lineId:string;productNo:string;quantity:number};
    const rewards=(rows:NonNullable<OrderReceipt['rewards']>,items:PurchaseLine[],originalQuote?:Quote)=>rows.map(({lineId,...reward})=>{
      const item=items.find(item=>item.lineId===lineId);if(!item)throw new Error('ORDER_REWARD_LINE_MISSING');
      const original=originalQuote?.expectedRewards.find(candidate=>originalQuote.items.find(line=>line.lineId===candidate.lineId)?.productNo===item.productNo&&candidate.rewardRuleId===reward.rewardRuleId&&candidate.ruleId===reward.ruleId&&candidate.beneficiaryRole===reward.beneficiaryRole);
      // A legacy quote may predate frozen display names. Only that absent name
      // can be enriched; SKU, policy, amount, quantity and all terms still match.
      if(original?.disclosure&&!Object.prototype.hasOwnProperty.call(original.disclosure,'deviceName')&&reward.disclosure){
        const {deviceName:_name,...priorDisclosure}=reward.disclosure;
        return stable({...reward,disclosure:priorDisclosure,purchaseProductNo:item.productNo});
      }
      return stable({...reward,purchaseProductNo:item.productNo});
    }).sort();
    if(q){
      const items=(rows:PurchaseLine[])=>rows.map(({productNo,quantity})=>stable({productNo,quantity})).sort();
      if(stable(items(order.items))!==stable(items(q.items)))throw new Error('ORDER_ITEMS_MISMATCH');
      if(stable(rewards(order.rewards,order.items,q))!==stable(rewards(q.expectedRewards,q.items)))throw new Error('ORDER_REWARDS_MISMATCH');
    }
  }
  private acceptPayment(order: OrderReceipt, orderNo: string | undefined): void {
    if (order.paymentStatus !== 'PAID' || order.orderNo !== orderNo) throw new Error('ORDER_PAYMENT_RECEIPT_MISMATCH');
    this.validateOrder(order);
    this.paidReceipt = order;
    this.paidReceiptKey = this.record.pending?.key ?? null;
    this.acceptOrder(order);
  }
  private acceptOrder(order: PromotionOrder, retireRejectedPayment=false, createReceipt=false): void {
    let quote = this.record.quote;
    if (order.recoveredQuoteId !== undefined) {
      const pending = this.record.pending;
      if (!createReceipt || !quote || !order.promotionQuoteId || order.recoveredQuoteId !== quote.quoteId
        || pending?.targetId !== quote.quoteId || pending.operation !== (quote.items.length > 1 ? 'createBundle' : 'createOrder')) {
        throw new Error('ORDER_QUOTE_MISMATCH');
      }
      quote = { ...quote, quoteId: order.promotionQuoteId };
    }
    this.validateOrder(order, quote);
    if (!this.persist({ ...this.record, quote, order, pending: null,
      ...(retireRejectedPayment?{paymentIntentRevision:(this.record.paymentIntentRevision??0)+1}:{}) })) return;
    if (order.paymentStatus !== 'PAID') {
      this.paidReceipt = null;
      this.paidReceiptKey = null;
    }
    this.commandUnknown = false;
    this.confirmed = true;
    this.unseenPaymentKey=null;
  }
  resume(order:PromotionOrder):void {
    if(this.record.pending||this.record.order||this.busy)throw new Error('ORIGINAL_COMMAND_UNRESOLVED');
    this.acceptOrder(order);
  }
  confirmPaidReadback(orderNo: string): void {
    const order = this.record.order;
    if (order?.orderNo !== orderNo || order.paymentStatus !== 'PAID' || this.record.pending) throw new Error('ORIGINAL_ORDER_MISMATCH');
    this.confirmed = true;
  }
  applyRefundReadback(orderNo: string): void {
    const order = this.record.order;
    if (order?.orderNo !== orderNo || order.paymentStatus !== 'PAID' || this.record.pending) throw new Error('ORIGINAL_ORDER_MISMATCH');
    this.acceptOrder({ ...order, paymentStatus: 'REFUNDED', orderStatus: 'REFUNDED' });
  }
  startNewPurchase():void {
    if(this.busy||this.unknown||!this.confirmed||this.record.pending||!this.record.order||!['PAID','CANCELLED','EXPIRED','REFUNDED'].includes(this.record.order.paymentStatus))throw new Error('ORIGINAL_ORDER_UNRESOLVED');
    if (this.persist({quote:null,order:null,pending:null})) {
      this.paidReceipt = null;
      this.paidReceiptKey = null;
    }
    this.confirmed=false;this.retryOriginal=false;
  }
  async recover(): Promise<void> {
    if (this.busy || !this.ports.current()) return;
    this.adoptReleasedPayment();
    this.unseenPaymentKey=null;
    this.busy = true;
    try {
      const pending = this.record.pending;
      if (pending) {
        if (pending.operation === 'payOrder') {
          if (this.externalPaymentRefused) {
            const order = await this.ports.api.findOrder(pending.targetId);
            if (!this.ports.current()) return;
            if (!order) throw new Error('ORIGINAL_ORDER_NOT_FOUND');
            // A finished order closes any intent under the refused key, so the key stops holding the checkout.
            if (order.paymentStatus !== 'PENDING') { this.acceptOrder(order, true); return; }
            this.validateOrder(order);
            if (this.persist({ ...this.record, order })) this.confirmed = true;
            return;
          }
          const payment = await this.ports.api.paymentCommand(pending.key);
          if (!this.ports.current()) return;
          this.retryOriginal = false;
          if (payment.status === 'SUCCEEDED' && payment.order) this.acceptPayment(payment.order, pending.targetId);
          else if (payment.status === 'REJECTED') {
            const failure = new ApiError({ kind: 'http', status: payment.code, code: payment.code, message: payment.message ?? '' });
            if (orderTrialConversionRequired(failure) && this.finishTrialRefusal(pending, this.record.order?.items?.[0]?.productNo)) return;
            const order = await this.ports.api.findOrder(pending.targetId);
            if (!this.ports.current()) return;
            if (order) this.acceptOrder(order,true);
            else { this.commandUnknown = true; this.confirmed = false; }
          } else if (payment.status === 'NOT_SEEN' && payment.canResumeSameKey) {
            const order = await this.ports.api.findOrder(pending.targetId);
            if (!this.ports.current()) return;
            if (order) {
              if (order.paymentStatus!=='PENDING') {this.acceptOrder(order);return;}
              this.validateOrder(order);
              if (!this.persist({...this.record,order})) return;
              const external=pending.paymentMethod==='EXTERNAL';
              this.commandUnknown = external; this.confirmed = !external; this.retryOriginal = !external;
              if(pending.paymentMethod==='WALLET')this.unseenPaymentKey=pending.key;
            } else { this.commandUnknown = true; this.confirmed = false; }
          } else { this.commandUnknown = true; this.confirmed = false; }
          return;
        }
        const result = await this.ports.api.command(pending.key, pending.operation, pending.targetId);
        if (!this.ports.current()) return;
        if (result.status === 'SUCCEEDED' && result.order) {
          const creation = pending.operation === 'createOrder' || pending.operation === 'createBundle';
          const order: PromotionOrder = result.order;
          if (creation && order.paymentStatus === 'PENDING') {
            // Keep the receipt's order identity even when the subsequent list read fails.
            this.acceptOrder(order, false, true);
            if (this.record.order?.orderNo !== order.orderNo || this.record.pending) return;
            this.confirmed = false;
            const liveOrder = await this.ports.api.findOrder(order.orderNo);
            if (!this.ports.current()) return;
            if (!liveOrder) { this.commandUnknown = true; this.confirmed = false; return; }
            this.acceptOrder(liveOrder);
            return;
          }
          this.acceptOrder(order, false, creation);
          if (creation && result.order.paymentStatus === 'PAID' && this.record.order?.orderNo === result.order.orderNo) {
            this.paidReceipt = result.order;
            this.paidReceiptKey = pending.key;
          }
        } else if(result.status==='FAILED'&&!result.order){
          const failure = result.error && new ApiError({ kind: 'http', status: result.error.code, code: result.error.code, message: result.error.message });
          if (pending.operation === 'createOrder' && orderTrialConversionRequired(failure)
              && this.finishTrialRefusal(pending, plainQuoteProduct(this.record.quote, this.record.voucherId))) return;
          if(this.record.order){
            const order=await this.ports.api.findOrder(this.record.order.orderNo);
            if(!this.ports.current())return;
            if(!order){this.commandUnknown=true;this.confirmed=false;return;}
            this.acceptOrder(order);
          }else{if(!this.persist({quote:null,order:null,pending:null,...(this.record.leavePromptShown?{leavePromptShown:true}:{})}))return;this.commandUnknown=false;this.confirmed=false;}
          this.retryOriginal=false;
        } else if (result.status === 'NOT_FOUND') {
          this.commandUnknown = false;
          this.retryOriginal = true; // Explicit retry keeps both the original target and key.
          if (this.record.order) {
            const order = await this.ports.api.findOrder(this.record.order.orderNo);
            if (!this.ports.current())return;
            if(order){
              if(order.paymentStatus!=='PENDING'){this.acceptOrder(order);return;}
              this.validateOrder(order);this.persist({...this.record,order});this.confirmed=true;
            }
            else {this.commandUnknown=true;this.confirmed=false;this.retryOriginal=false;}
          }
        } else { this.commandUnknown = true; this.confirmed = false; }
      } else if (this.record.order) {
        const order = await this.ports.api.findOrder(this.record.order.orderNo);
        if (this.ports.current() && order) this.acceptOrder(order);
        else if (this.ports.current()) { this.commandUnknown = true; this.confirmed = false; }
      }
    } finally { this.busy = false; }
  }
}
