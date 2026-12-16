// First-install preview only. Rejected swaps have receipts but never touch the wallet.
import { randomUUID } from 'node:crypto';
import { demoPurchasingAccountId } from './prototype-demo-identity.mjs';
import { demoWalletNex, demoWalletUsdt } from './prototype-demo-wallet.mjs';

const origin = { sourceEnvironment: 'PRODUCTION', runId: '' };
const limits = {
  ...origin, serverCanonical: true, source: 'G2/G3 server configuration',
  asset: 'UVT', currency: 'USDT', currentPrice: 0.125,
  userDailyCapUsdt: 500, platformDailyCapUsdt: 20000, queueMode: 'REJECT', queueEstimate: null,
  feePct: 0, feeMinUsdt: 0.5, minUsdt: 1, minNex: 10,
};

function refuse(status, message) {
  throw Object.assign(new Error(message), { status });
}

export function launchExchange(url, state, request, accountId) {
  // The first-install migration leaves J1 closed until the reserve and price are ready.
  const caps = { ...limits, swapEnabled: state.launchExchangeEnabled === true };
  const read = request.method() === 'GET';
  if (read && url.pathname === '/api/config/exchange/caps') return caps;
  if (!accountId) refuse(401, 'AUTH_REQUIRED');
  let receipts = state.launchExchangeReceipts?.[accountId] ?? [];
  const todayPlatformUsedUsdt = state.launchPlatformUsedUsdt ?? 0;
  const now = Date.now();

  function snapshot(params) {
    const page = Number(params?.get('pageNum') ?? 1), size = params ? Number(params.get('pageSize') ?? 20) : 50;
    if (!Number.isInteger(page) || !Number.isInteger(size)) refuse(400, 'EXCHANGE_PAGE_INVALID');
    const pageNum = Math.max(1, page), pageSize = Math.max(1, Math.min(100, size));
    const snapshotId = params?.get('snapshotId') ?? String(receipts.length);
    const total = Number(snapshotId);
    if (!/^(0|[1-9]\d*)$/.test(snapshotId) || total > receipts.length) refuse(422, 'HISTORY_SNAPSHOT_INVALID');
    const end = Math.max(0, total - (pageNum - 1) * pageSize);
    return {
      ...origin, serverCanonical: true, caps,
      wallet: accountId === demoPurchasingAccountId(state)
        ? { usdtAvailable: demoWalletUsdt(state, accountId), nexAvailable: demoWalletNex(state, now, accountId) }
        : { usdtAvailable: 0, nexAvailable: 0 },
      todayUserUsedUsdt: 0, todayPlatformUsedUsdt, lifetimeExchangedUsdt: 0,
      ordersPage: { total, pageNum, pageSize, snapshotId },
      orders: receipts.slice(Math.max(0, end - pageSize), end).reverse().map(row => row.order),
    };
  }

  if (read && url.pathname === '/api/exchange') return snapshot(url.searchParams);
  const recovery = read && url.pathname === '/api/exchange/recovery';
  if (!recovery && !(request.method() === 'POST' && url.pathname === '/api/exchange')) refuse(405, 'METHOD_NOT_ALLOWED');
  const input = recovery ? Object.fromEntries(url.searchParams) : request.postDataJSON();
  const direction = String(input?.direction ?? '').trim().toUpperCase().replaceAll('-', '_');
  const amount = String(input?.fromAmount ?? '').trim();
  if (!direction || !/^\d+(?:\.\d+)?$/.test(amount) || !(Number(amount) > 0)) refuse(422, 'EXCHANGE_REQUEST_INVALID');
  const usdt = direction === 'USDT_TO_UVT' || direction === 'USDT2UVT';
  if (!usdt && direction !== 'UVT_TO_USDT' && direction !== 'UVT2USDT') refuse(422, 'EXCHANGE_DIRECTION_INVALID');

  // AppExchangeService truncates the input to six decimals, then rounds the USDT value HALF_UP.
  const [whole, fraction = ''] = amount.split('.');
  const micros = Number(whole) * 1e6 + Number(fraction.padEnd(6, '0').slice(0, 6));
  if (!Number.isSafeInteger(micros)) refuse(422, 'EXCHANGE_REQUEST_INVALID');
  const fromAmount = micros / 1e6;
  const key = (request.headers()['idempotency-key'] ?? '').trim();
  if (!key) refuse(422, 'IDEMPOTENCY_KEY_REQUIRED');
  if (key.length > 128) refuse(422, 'IDEMPOTENCY_KEY_INVALID');
  const queue = String(input.queueIfCapped ?? false).toLowerCase();
  if (queue !== 'true' && queue !== 'false') refuse(400, 'EXCHANGE_REQUEST_INVALID');
  const fingerprint = [usdt, micros, queue].join(':');
  const previous = receipts.find(row => row.key === key);
  if (recovery) {
    if (!previous) return { ...origin, status: 'NOT_FOUND' };
    if (previous.fingerprint !== fingerprint) return { ...origin, status: 'MISMATCH' };
    return { ...origin, status: 'SUCCEEDED', order: previous.order };
  }
  if (previous) {
    if (previous.fingerprint !== fingerprint) refuse(409, 'IDEMPOTENCY_KEY_PAYLOAD_MISMATCH');
    return previous.response;
  }

  if (!caps.swapEnabled) refuse(409, 'EXCHANGE_SWAP_PAUSED');
  if (fromAmount < (usdt ? caps.minUsdt : caps.minNex)) refuse(422, 'EXCHANGE_AMOUNT_BELOW_MINIMUM');
  const gross = usdt ? micros : Math.round(micros * caps.currentPrice);
  const gate = gross > caps.userDailyCapUsdt * 1e6 ? 'USER_CAP'
    : Math.round(todayPlatformUsedUsdt * 1e6) + gross > caps.platformDailyCapUsdt * 1e6 ? 'PLATFORM_CAP' : null;
  if (!gate) refuse(409, 'PREVIEW_EXCHANGE_SETTLEMENT_NOT_CONFIGURED');

  const order = {
    exchangeNo: 'EX-' + randomUUID().replaceAll('-', '').toUpperCase(),
    fromAsset: usdt ? 'USDT' : 'UVT', toAsset: usdt ? 'UVT' : 'USDT', fromAmount,
    toAmount: (usdt ? Math.floor(gross / caps.currentPrice) : gross) / 1e6,
    rate: caps.currentPrice, status: gate, queueEstimate: null,
  };
  const entry = { key, fingerprint, order: { ...order, createdAt: new Date(now).toISOString() } };
  receipts = [...receipts, entry];
  entry.response = { ...snapshot(), order, gate, receiptId: randomUUID().replaceAll('-', '') };
  (state.launchExchangeReceipts ??= {})[accountId] = receipts;
  return entry.response;
}
