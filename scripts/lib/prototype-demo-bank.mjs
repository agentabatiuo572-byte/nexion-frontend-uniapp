import { demoWalletUsdt, postDemoWalletEntries } from './prototype-demo-wallet.mjs';
// Loopback-only demo state. No SMS, bank transfer or outbound request is made.
// Shapes are checked by the same parsers used by the App. Demo OTP: 123456.
import { randomBytes } from 'node:crypto';
import { demoBankWithdrawalIntent, demoWithdrawalFacts, demoWithdrawals, demoWithdrawalUser, secondaryDemo, updateDemoBankWithdrawals } from './prototype-demo-secondary.mjs';
import { demoPayoutAddressCooldownDays, demoPayoutAddressDelayHours, demoUsdtWithdrawalNetworks, demoPayoutAddresses, demoWithdrawalNetworks } from './prototype-demo-finance.mjs';
import { demoHasLongContent, demoLongBankStrongReview, longBankOrderNo } from './prototype-demo-long-content.mjs';

const DAY = 86400000;
const proof = { source: 'server', sourceEnvironment: 'PRODUCTION', runId: '', serverCanonical: true };
const fail = (message, status = 409) => { throw Object.assign(new Error(message), { status }); };
const snapshot = value => structuredClone(value);
const bankConfigUrl = new URL('http://127.0.0.1/api/withdrawals/bank/config');

function bankAccount(state, user = demoWithdrawalUser(state)) {
  const accounts = state.bankDemoByUser ??= {};
  return accounts[user] ??= { quotes: {}, orders: {}, commands: {} };
}

function hasUnsettledWithdrawal(state, now, user) {
  // AppPayoutAddressMapper: REFUNDED is settled; REVIEW_REJECTED alone still blocks changes.
  const terminal = ['COMPLETED', 'CONFIRMED', 'SUCCESS', 'REFUNDED', 'REJECTED', 'CANCELLED', 'FAILED'];
  return demoWithdrawals(state, now, user).some(row => !terminal.includes(row.status.toUpperCase()));
}

function bankConfig(state, now, user = demoWithdrawalUser(state)) {
  const base = secondaryDemo(bankConfigUrl, state);
  let beneficiary = bankAccount(state, user).beneficiary ?? base.beneficiary;
  if (beneficiary && state.bankAvailabilityState === 'routing-unverified') {
    beneficiary = { ...beneficiary, bankRoutingVerified: false };
  } else if (beneficiary && state.bankAvailabilityState === 'account-unavailable') {
    beneficiary = { ...beneficiary, canWithdraw: false };
  }
  const unresolvedIntent = demoBankWithdrawalIntent(state, now, user);
  const bindingBlockedReason = hasUnsettledWithdrawal(state, now, user) ? 'BANK_WITHDRAWAL_IN_FLIGHT'
    : unresolvedIntent ? 'BANK_WITHDRAWAL_UNRESOLVED_INTENT' : null;
  return { ...base, beneficiary, bindingOtpRequired: !!beneficiary,
    unresolvedIntent, bindingAllowed: bindingBlockedReason === null, bindingBlockedReason };
}

function canQuote({ enabled, beneficiary, policy, capacity }, amountUsdt) {
  return enabled && beneficiary?.canWithdraw && beneficiary.bankRoutingVerified && capacity?.withdrawalEnabled
    && Number.isFinite(amountUsdt)
    && amountUsdt >= policy.minAmountUsd && amountUsdt <= policy.maxAmountUsd
    && amountUsdt <= capacity.maxWithdrawableUsdt;
}

function saveQuote(demo, { beneficiary: bank, policy }, amountUsdt, now, quoteNo = 'BQ-' + randomBytes(16).toString('hex')) {
  // BankWithdrawalPricing clamps the configured fee before rounding up to micro-USDT.
  const amountMicros = Math.round(amountUsdt * 1e6);
  const feeMicros = Math.ceil(Math.min(policy.feeMaxUsd * 1e6,
    Math.max(policy.feeMinUsd * 1e6, amountMicros * policy.feeRatePct / 100)));
  const netMicros = amountMicros - feeMicros;
  const rateVnd = 25000;
  const quote = { quoteNo, amountUsdt, feeUsdt: feeMicros / 1e6, netUsdt: netMicros / 1e6,
    rateVnd, amountVnd: Math.floor(netMicros * rateVnd / 1e6), bankCode: bank.bankCode, bankName: bank.bankName,
    bankRoutingVerified: true, maskedAccount: bank.maskedAccount, expiresAt: new Date(now + 300000).toISOString() };
  return demo.quotes[quote.quoteNo] = { quote };
}

export function seedBankSelectionScene(state, now) {
  const config = bankConfig(state, now);
  if (config.bankSelection !== 'USER_SELECTED' || !config.beneficiary) return;
  const demo = bankAccount(state);
  demo.holder = 'Nguyễn Văn Đức';
  if (state.bankAvailabilityState === 'user-selected-old-quote') {
    saveQuote(demo, config, 10, now);
  } else if (state.bankAvailabilityState === 'user-selected-old-order') {
    const row = saveQuote(demo, config, 10, now);
    const withdrawalNo = 'WD-' + randomBytes(16).toString('hex').toUpperCase();
    reserveBankOrder(state, demo, row, config.beneficiary.beneficiaryNo, withdrawalNo, now);
  }
}

function reserveBankOrder(state, demo, row, beneficiaryNo, withdrawalNo, now) {
  const reserve = { asset: 'USDT', direction: 'OUT', at: now, category: 'withdraw' };
  postDemoWalletEntries(state,
    { ...reserve, bizNo: withdrawalNo + ':USDT:PRINCIPAL', bizType: 'WITHDRAW_NET_PRINCIPAL', amount: row.quote.netUsdt },
    { ...reserve, bizNo: withdrawalNo + ':USDT:BANK_FEE', bizType: 'WITHDRAW_BANK_FEE', amount: row.quote.feeUsdt });
  row.order = { state: 'COMMITTED', withdrawalNo, createdAt: now, beneficiaryNo,
    withdrawal: { withdrawalNo, chain: 'BANK-VND', status: 'REVIEW_PASSED' },
    providerState: 'READY', bank: snapshot(row.quote) };
  if (demoLongBankStrongReview(row.order)) {
    row.order.withdrawal.status = 'REVIEW_PENDING';
    row.order.withdrawal.reviewStatus = 'REVIEW_PENDING';
  }
  demo.orders[withdrawalNo] = row.order;
  updateDemoBankWithdrawals(state, now);
  return row.order;
}

export function seedLongBankOrder(state, now, quoteNo) {
  // The fixed sample has one reservation across preview rebuilds, even after switching accounts.
  if (!demoHasLongContent(state) || Object.values(state.bankDemoByUser ?? {}).some(demo => demo.orders[longBankOrderNo])) return;
  const config = bankConfig(state, now), amountUsdt = 5000;
  if (config.unresolvedIntent || !config.capacity?.dailyRemainingCount || !canQuote(config, amountUsdt)) return;
  const demo = bankAccount(state);
  const row = saveQuote(demo, config, amountUsdt, now, quoteNo);
  reserveBankOrder(state, demo, row, config.beneficiary.beneficiaryNo, longBankOrderNo, now);
}

// The local layout-audit snapshot could post a refund without ever reserving the funds.
// Remove only this sample's old postings and let the current scenario reserve it again.
export function removeUnreservedLongBankOrder(state) {
  // Only the fixed layout sample is identifiable in old single-account snapshots.
  // Preserve unattributed orders and commands in the legacy field without exposing them on login.
  const legacy = state.bankDemo?.orders?.[longBankOrderNo];
  if (legacy && !state.bankDemoByUser) {
    const sample = bankAccount(state), order = snapshot(legacy);
    sample.orders[longBankOrderNo] = order;
    if (order.bank?.quoteNo) sample.quotes[order.bank.quoteNo] = { quote: snapshot(order.bank), order };
  }
  const demo = state.bankDemoByUser?.[demoWithdrawalUser(state)], order = demo?.orders?.[longBankOrderNo];
  if (!order) return;
  const principal = longBankOrderNo + ':USDT:PRINCIPAL', fee = longBankOrderNo + ':USDT:BANK_FEE';
  const movements = state.walletMovements ?? [];
  const reserved = (bizNo, bizType, amount) => movements.some(row => row.bizNo === bizNo && row.bizType === bizType
    && row.asset === 'USDT' && row.direction === 'OUT' && row.status === 'SUCCESS' && row.amount === amount);
  if (reserved(principal, 'WITHDRAW_NET_PRINCIPAL', order.bank?.netUsdt)
    && reserved(fee, 'WITHDRAW_BANK_FEE', order.bank?.feeUsdt)) return;
  const refs = new Set([principal, fee, longBankOrderNo + ':PAYOUT:USDT:REFUND', 'D2-REFUND-' + longBankOrderNo]);
  const money = value => Number(value.toFixed(6));
  let removed = 0;
  if (state.walletMovements) {
    state.walletMovements = movements.filter(row => {
      if (row.asset !== 'USDT') return true;
      if (refs.has(row.bizNo)) {
        removed += row.direction === 'IN' ? row.amount : -row.amount;
        return false;
      }
      if (removed && Number.isFinite(row.balanceAfter)) {
        row.balanceAfter = money(row.balanceAfter - removed);
        if (row.balanceAfterExact != null) row.balanceAfterExact = row.balanceAfter.toFixed(6);
      }
      return true;
    });
  }
  if (removed) state.walletBalance = money(demoWalletUsdt(state) - removed);
  const quoteNo = order.bank?.quoteNo;
  delete demo.orders[longBankOrderNo];
  if (quoteNo) delete demo.quotes?.[quoteNo];
  return quoteNo;
}

export function bankDemo(url, state, request) {
  const path = url.pathname, method = request.method(), now = Date.now();
  if (!path.startsWith('/api/withdrawals/bank/') && !path.startsWith('/api/payout-addresses')) return undefined;
  const input = () => request.postDataJSON() || {};
  const headers = request.headers?.() ?? {};
  const user = demoWithdrawalUser(state, headers);
  if (user === null) fail('USER_AUTH_REQUIRED', 401);
  const key = headers['idempotency-key'] || headers['Idempotency-Key'];
  const demo = bankAccount(state, user);
  const command = (name, action) => {
    if (!key) fail('IDEMPOTENCY_KEY_REQUIRED', 400);
    const id = name + ':' + key, body = JSON.stringify(input());
    if (demo.commands[id]) {
      if (demo.commands[id].body !== body) fail('IDEMPOTENCY_KEY_PAYLOAD_MISMATCH');
      return snapshot(demo.commands[id].result);
    }
    const result = action();
    demo.commands[id] = { body, result: snapshot(result) };
    return result;
  };
  const challenge = type => {
    if(state.authUser&&!state.authUser.phone)fail(type==='address'?'PAYOUT_ADDRESS_PHONE_INVALID':'USER_PHONE_REQUIRED',422);
    const challengeNo = type === 'bank' ? 'PAYOUT-BANK-' + randomBytes(16).toString('hex') : 'PAYOUT-' + randomBytes(16).toString('hex').toUpperCase();
    demo[type + 'Otp'] = { challengeNo, expiresAt: now + 300000 };
    return { ...proof, challengeNo, expiresInSeconds: 300, retryAfterSeconds: 60 };
  };
  const validateOtp = type => {
    const challenge = demo[type + 'Otp'];
    if (!challenge || challenge.expiresAt <= now || input().challengeNo !== challenge.challengeNo || input().code !== '123456') {
      if (type === 'address') fail('PAYOUT_ADDRESS_OTP_INVALID', 422);
      if (config().bankSelection === 'USER_SELECTED') fail('BANK_CHANGE_OTP_INVALID', 422);
      fail('OTP_INVALID', 400);
    }
  };
  const config = () => bankConfig(state, now, user);
  const validateBinding = current => {
    if (current.bindingBlockedReason) fail(current.bindingBlockedReason);
    if (current.beneficiary) validateOtp('bank');
  };
  const selectedBank = current => {
    const bank = current.banks.find(bank => bank.code === input().bankCode);
    if (!bank) fail('BANK_CODE_INVALID', 422);
    return bank;
  };
  const orderView = row => snapshot({ ...row, settlementEvidence: row.settlementEvidence ?? {
    status: row.providerState === 'MANUAL_REVIEW' ? 'review_required' : 'unconfirmed',
    evidenceRef: null, providerOrderId: null, providerStatus: null, checkedAt: null, amountUsdt: null,
  } });
  if (path === '/api/withdrawals/bank/config' && method === 'GET') return config();
  if (path === '/api/withdrawals/bank/beneficiary/otp' && method === 'POST') {
    const current = config();
    if (!current.beneficiary) fail('BANK_CHANGE_OTP_NOT_REQUIRED');
    if (current.bindingBlockedReason) fail(current.bindingBlockedReason);
    return challenge('bank');
  }
  if (path === '/api/withdrawals/bank/beneficiary' && method === 'POST') return command('bind', () => {
    const body = input(), current = config();
    if (current.bankSelection === 'USER_SELECTED') {
      const bank = selectedBank(current);
      const holder = String(body.holder ?? '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'D')
        .toUpperCase().replace(/\s+/g, ' ').trim();
      if (!/^\d{6,32}$/.test(body.account) || !/^[A-Z]+(?: [A-Z]+)*$/.test(holder) || holder.length < 2 || holder.length > 100) {
        fail('BANK_DETAILS_INVALID', 400);
      }
      validateBinding(current);
      demo.holder = holder;
      demo.beneficiary = { bankCode: bank.code, bankName: bank.name, bankRequired: false, bankRoutingVerified: true,
        maskedAccount: '••••' + body.account.slice(-4), effectiveAt: new Date(now).toISOString(),
        nextChangeAt: new Date(now).toISOString(), beneficiaryNo: 'DEMO-BANK-' + randomBytes(8).toString('hex'), canWithdraw: true };
      delete demo.bankOtp;
      return { beneficiary: snapshot(demo.beneficiary) };
    }
    if (!/^\d{6,32}$/.test(body.account) || !String(body.holder || '').trim() || body.bankCode !== '' || body.accountRoutingConfirmed !== true) fail('BANK_DETAILS_INVALID', 400);
    validateBinding(current);
    demo.beneficiary = { bankCode: '', bankName: 'ACCOUNT_ROUTED', bankRoutingVerified: true, maskedAccount: '••••' + body.account.slice(-4), effectiveAt: new Date(now).toISOString(), nextChangeAt: new Date(now).toISOString(), beneficiaryNo: 'DEMO-BANK-2', canWithdraw: true };
    delete demo.bankOtp;
    return { beneficiary: snapshot(demo.beneficiary) };
  });
  if (path === '/api/withdrawals/bank/beneficiary/bank' && method === 'POST') return command('complete-bank', () => {
    const current = config();
    if (current.bankSelection !== 'USER_SELECTED') fail('METHOD_NOT_ALLOWED', 405);
    if (!current.beneficiary) fail('BANK_BENEFICIARY_REQUIRED');
    if (current.beneficiary.bankCode) fail('BANK_CODE_ALREADY_SET');
    const bank = selectedBank(current);
    demo.beneficiary = { ...current.beneficiary, bankCode: bank.code, bankName: bank.name, bankRequired: false, canWithdraw: true };
    for (const row of Object.values(demo.quotes)) {
      if (!row.order && !row.quote.bankCode && Date.parse(row.quote.expiresAt) > now) row.abandoned = true;
    }
    return { beneficiary: snapshot(demo.beneficiary) };
  });
  if (path === '/api/withdrawals/bank/quotes' && method === 'POST') {
    if (state.bankAvailabilityState === 'channel-closed') fail('BANK_WITHDRAWAL_CHANNEL_UNAVAILABLE');
    if (state.bankAvailabilityState === 'j1-closed') fail('WITHDRAWAL_KILL_SWITCH_DISABLED');
    const current = config(), amountUsdt = Number(input().amountUsdt);
    if (current.bankSelection === 'USER_SELECTED' && current.beneficiary?.bankRequired) fail('BANK_CODE_REQUIRED');
    if (current.unresolvedIntent) fail('BANK_WITHDRAWAL_UNRESOLVED_INTENT');
    if (!canQuote(current, amountUsdt)) fail('BANK_QUOTE_NOT_AVAILABLE', 400);
    return snapshot(saveQuote(demo, current, amountUsdt, now).quote);
  }
  const quoteMatch = path.match(/^\/api\/withdrawals\/bank\/quotes\/(BQ-[a-f0-9]{32})(\/abandon)?$/);
  if (quoteMatch) {
    const row = demo.quotes[quoteMatch[1]];
    if (!row) fail('BANK_QUOTE_NOT_FOUND', 404);
    if (row.order) return orderView(demo.orders[row.order.withdrawalNo]);
    if (!row.abandoned && Date.parse(row.quote.expiresAt) <= now) return { state: 'EXPIRED' };
    if (quoteMatch[2] && method === 'POST') row.abandoned = true;
    if (row.abandoned) return { state: 'ABANDONED' };
    return { state: 'NOT_SUBMITTED', quote: snapshot(row.quote) };
  }
  if (path === '/api/withdrawals/bank/orders' && method === 'POST') {
    const quoteNo = input().quoteNo;
    if (typeof quoteNo !== 'string' || !/^BQ-[a-f0-9]{32}$/.test(quoteNo)) fail('BANK_QUOTE_INVALID', 422);
    const receipt = command('withdraw', () => {
      const row = demo.quotes[quoteNo];
      if (!row) fail('BANK_QUOTE_NOT_FOUND', 404);
      if (row.order) return orderView(demo.orders[row.order.withdrawalNo]);
      if (row.abandoned) fail('BANK_QUOTE_ABANDONED');
      if (Date.parse(row.quote.expiresAt) <= now) fail('BANK_QUOTE_EXPIRED');
      const current = config();
      if (current.bankSelection === 'USER_SELECTED' && !row.quote.bankCode) fail('BANK_CODE_REQUIRED');
      const intent = demoBankWithdrawalIntent(state, now, user);
      if (intent?.state !== 'NOT_SUBMITTED' || intent.quoteNo !== quoteNo) fail('BANK_WITHDRAWAL_UNRESOLVED_INTENT');
      if (state.bankAvailabilityState === 'channel-closed') fail('BANK_WITHDRAWAL_CHANNEL_UNAVAILABLE');
      if (state.bankAvailabilityState === 'j1-closed') fail('WITHDRAWAL_KILL_SWITCH_DISABLED');
      // AppWithdrawalService.reserveBank: one daily count with USDT withdrawals, and the funds leave the wallet here.
      const facts = demoWithdrawalFacts(state, now, user);
      if (facts.dailyRemainingCount === 0) fail('WITHDRAWAL_DAILY_LIMIT_EXCEEDED');
      if (row.quote.amountUsdt > facts.maxWithdrawableUsdt) fail('WITHDRAWAL_BALANCE_LIMIT_EXCEEDED');
      // Real form: WD- plus 32 upper-case hex (35 characters), so result layouts see the true length.
      const withdrawalNo = 'WD-' + randomBytes(16).toString('hex').toUpperCase();
      return orderView(reserveBankOrder(state, demo, row, current.beneficiary.beneficiaryNo, withdrawalNo, now));
    });
    return orderView(demo.orders[receipt.withdrawalNo]);
  }
  if (path.startsWith('/api/withdrawals/bank/orders/') && method === 'GET') {
    const row = demo.orders[path.split('/').pop()];
    if (!row) fail('BANK_WITHDRAWAL_NOT_FOUND', 404);
    return orderView(row);
  }
  if (path === '/api/payout-addresses/otp/send' && method === 'POST') return challenge('address');
  if (path === '/api/payout-addresses' && method === 'PUT') return command('address', () => {
    const body = input();
    const network = String(body.network ?? '').trim().toUpperCase(), address = String(body.address ?? '').trim();
    if (!demoUsdtWithdrawalNetworks.includes(network)) fail('PAYOUT_ADDRESS_NETWORK_INVALID', 422);
    if (!/^0x[0-9a-fA-F]{40}$/.test(address)) fail('PAYOUT_ADDRESS_FORMAT_INVALID', 422);
    if (!demoWithdrawalNetworks(state).includes(network)) fail('WITHDRAWAL_NETWORK_DISABLED');
    validateOtp('address');
    // verifyAndConsume commits in REQUIRES_NEW: later in-flight/cooldown refusals still burn this code.
    delete demo.addressOtp;
    if (hasUnsettledWithdrawal(state, now, user)) fail('PAYOUT_ADDRESS_CHANGE_BLOCKED_BY_WITHDRAWAL');
    const current = demoPayoutAddresses(state, now, user).find(row => row.network === network);
    if (current && Date.parse(current.nextChangeAllowedAt) > now) fail('PAYOUT_ADDRESS_CHANGE_COOLDOWN');
    if (current && address.toLowerCase() === current.address.toLowerCase()) return snapshot(current);
    demo.addresses ??= {};
    demo.addresses[network] = {
      ...proof, network, address, status: 'ACTIVE',
      createdAt: current?.createdAt ?? new Date(now).toISOString(),
      effectiveAt: new Date(now + demoPayoutAddressDelayHours * 3600000).toISOString(),
      nextChangeAllowedAt: new Date(now + demoPayoutAddressCooldownDays * DAY).toISOString(),
      changePending: true,
    };
    if (current && state.payoutAddressReadState === 'rebind-readback-error') state.payoutAddressReadFailures = 1;
    return snapshot(demo.addresses[network]);
  });
}
