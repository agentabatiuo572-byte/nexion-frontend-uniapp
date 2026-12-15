// Loopback demonstration only; never imported into the production application.
import { createHash, randomUUID } from 'node:crypto';
import { isPasswordOk } from '../../src/auth/password-rules.ts';
import { previewInterfaceLanguages } from './design-review-fixture.mjs';
import { demoH4Account, demoTeamBusinessDate } from './prototype-demo-events.mjs';
import { demoAccountId, demoPurchasingAccountId, previewAccountId, previewSelectedAccountId } from './prototype-demo-identity.mjs';

const pendingWithdrawalAmount = 100;

const passwordDigest = password => createHash('sha256').update(password).digest('hex');
const initialPasswordDigest = passwordDigest('Local404Pass!');
// The public scenario snapshot contains the change date and session facts only.
const securityCredentials = new WeakMap();

export function demoAccountPasswordMatches(state, password, accountId = demoAccountId) {
  return typeof password === 'string'
    && passwordDigest(password) === (securityCredentials.get(demoSecurityAccount(state, accountId))?.digest ?? initialPasswordDigest);
}

export const demoTwoFactorAccountId = 900004;

export function demoSecurityAccount(state, accountId) {
  const accounts = state.securityDemoByAccount ??= {};
  return accounts[accountId] ??= {
    twoFactorEnabled: Number(accountId) === demoTwoFactorAccountId,
    passwordChangedAt: String(accountId) === demoAccountId ? new Date(state.previewFactsAt).toISOString() : null,
  };
}

const browserNames = ['Safari · iOS', 'Safari · macOS', 'Chrome · Windows'];
const currentSessionId = accountId => accountId === demoAccountId ? 'demo-session' : 'demo-session-' + accountId;

function activeOtherSecuritySessions(state, accountId, security) {
  if (accountId !== demoAccountId || state.securitySessionState !== 'paginated' || security.otherSessionsRevoked) return [];
  // Each row is a distinct installation's representative. The first two share a model.
  return Array.from({ length: 23 }, (_, index) => {
    const rowId = 3023 - index;
    return {
      rowId,
      session: {
        id: (index === 2 ? 'demo-app-session-' : 'demo-h5-session-') + rowId,
        deviceName: index < 2 ? 'Chrome · Android' : index === 2 ? 'Samsung SM-A5760 · Android 16' : browserNames[index % browserNames.length],
        ipMasked: index < 2 ? '198.51.100.*' : '203.0.113.*',
        lastActiveAt: new Date(state.previewFactsAt - (index + 1) * 60000).toISOString(),
        current: false,
      },
    };
  }).filter(({ session }) => !security.revokedSessionIds?.includes(session.id));
}

// Both password commands update the credential that the preview sign-in flow reads.
export function changeDemoPassword(state, accountId, newPassword, commandKey) {
  const security = demoSecurityAccount(state, accountId);
  const revokedSessionCount = commandKey ? activeOtherSecuritySessions(state, accountId, security).length : 0;
  security.passwordChangedAt = new Date().toISOString();
  if (commandKey) security.otherSessionsRevoked = true;
  const credentials = securityCredentials.get(security) ?? { receipts: new Map() };
  credentials.digest = passwordDigest(newPassword);
  securityCredentials.set(security, credentials);
  const receipt = { passwordChangedAt: security.passwordChangedAt, revokedSessionCount };
  if (commandKey) credentials.receipts.set(commandKey, receipt);
  return receipt;
}

// Java StringUtils.hasText and String.trim use different whitespace sets.
const javaHasText = value => typeof value === 'string'
  && /[^\u0009-\u000d\u001c-\u0020\u1680\u2000-\u2006\u2008-\u200a\u2028\u2029\u205f\u3000]/.test(value);
const javaTrim = value => value.replace(/^[\u0000-\u0020]+|[\u0000-\u0020]+$/g, '');

// A legacy profile can contain the panel locale. Only use a saved account choice.
export function demoCatalogLanguage(state, accountId, requested) {
  const raw = javaHasText(requested) ? requested : state.profileLanguages?.[accountId] ?? 'en';
  const tag = javaTrim(raw).toLowerCase();
  if (!/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/.test(tag)) return 'en';
  const code = tag.split('-')[0];
  return previewInterfaceLanguages(state.interfaceLanguagesState).includes(code) ? code : 'en';
}

// One wallet fact for every read used by the account-deletion journey.
export function accountDeletionWallet(state) {
  if (!state.accountDeletionState || state.accountDeletionState === 'follow') return null;
  state.walletBalance ??= state.accountDeletionState === 'usdt' ? 12.34 : 0;
  state.walletNexBalance ??= state.accountDeletionState === 'nex' ? 0.000001 : 0;
  return { usdtAvailable: state.walletBalance, nexAvailable: state.walletNexBalance,
    pendingWithdraw: state.accountDeletionState === 'withdrawal' ? pendingWithdrawalAmount : 0 };
}
// A retained bank order can already use the day selected by the panel.
export function demoWithdrawalLimitSampleAt(state, otherSampleAt) {
  const at=state.withdrawLimitCreatedAt;
  if(at==null)return null;
  const date=demoTeamBusinessDate(at);
  const user=previewSelectedAccountId(state)??demoPurchasingAccountId(state);
  const used=otherSampleAt!=null&&demoTeamBusinessDate(otherSampleAt)===date
    ||Object.values(state.bankDemoByUser?.[user]?.orders??{}).some(order=>demoTeamBusinessDate(order.createdAt)===date);
  return used?null:at;
}

// Retained accounts share the spent funds that explain their small closing balances.
export function demoDeletionHistory(state) {
  if (!state.accountDeletionState || state.accountDeletionState === 'follow') return null;
  const hasHistory = state.dataState !== 'empty' && state.accountDeletionState !== 'clear';
  const at = state.previewFactsAt;
  const swap = hasHistory ? { exchangeNo: 'EX-DEMO-HISTORY', fromAsset: 'UVT', toAsset: 'USDT',
    fromAmount: 128, toAmount: 15.9, rate: .125, status: 'COMPLETED', at } : null;
  const withdrawals = [];
  const pending = state.accountDeletionState === 'withdrawal';
  if (pending) withdrawals.push({
    withdrawalNo: 'WD-DEMO-1', amount: pendingWithdrawalAmount, netReceive: pendingWithdrawalAmount - 1,
    fee: 1, status: 'PROCESSING', at,
  });
  if (hasHistory) withdrawals.push({
    withdrawalNo: pending ? 'WD-DEMO-2' : 'WD-DEMO-1', amount: 250, netReceive: 249, fee: 1, status: 'CONFIRMED',
    at:demoWithdrawalLimitSampleAt(state,pending?at:null)??(pending?at-86400000:at),
  });
  return { swap, withdrawals };
}
export function accountDemo(url, locale, state, request) {
  const path = url.pathname;
  const method = request.method();
  const body = () => request.postDataJSON() || {};
  const reject = (message, status = 409) => { throw Object.assign(new Error(message), { status }); };
  const interval = 7 * 86400000;
  const nextChange = (changedAt) => changedAt && changedAt + interval > Date.now() ? changedAt + interval : null;
  if (method === 'GET' && path === '/api/app/security') {
    const cursor = url.searchParams.get('cursor');
    if (cursor !== null && (!/^[1-9][0-9]{0,18}$/.test(cursor) || BigInt(cursor) > 9223372036854775807n)) {
      reject('SECURITY_CURSOR_INVALID', 422);
    }
    if (state.securityReadFailure === (cursor === null ? 'overview' : 'next-page')) reject('DEMO_SECURITY_READ_UNAVAILABLE', 503);
    const accountId = previewAccountId(state, request.headers());
    if (!accountId) reject('AUTH_REQUIRED', 401);
    const security = demoSecurityAccount(state, accountId);
    const rows = activeOtherSecuritySessions(state, accountId, security).filter(row => cursor === null || row.rowId < Number(cursor));
    if (cursor === null) rows.unshift({ rowId: 3024, session: {
      id: currentSessionId(accountId), deviceName: security.deviceName ?? 'Safari · iOS', ipMasked: '192.0.2.*',
      lastActiveAt: new Date().toISOString(), current: true,
    } });
    return { twoFactorEnabled: security.twoFactorEnabled, passwordChangedAt: security.passwordChangedAt,
      sessions: rows.slice(0, 20).map(row => row.session), nextCursor: rows.length > 20 ? String(rows[19].rowId) : null };
  }
  const sessionRevoke = method === 'POST' && path.match(/^\/api\/app\/security\/sessions\/([^/]+)\/revoke$/);
  if (sessionRevoke || (method === 'POST' && path === '/api/app/security/sessions/revoke-others')) {
    const accountId = previewAccountId(state, request.headers());
    if (!accountId) reject('AUTH_REQUIRED', 401);
    const security = demoSecurityAccount(state, accountId);
    const others = activeOtherSecuritySessions(state, accountId, security);
    if (!sessionRevoke) {
      security.otherSessionsRevoked = true;
      return { revokedSessionCount: others.length };
    }
    const id = sessionRevoke[1];
    if (id === currentSessionId(accountId)) reject('CURRENT_SESSION_REVOKE_FORBIDDEN');
    if (!others.some(({ session }) => session.id === id)) reject('SESSION_NOT_ACTIVE_OR_NOT_OWNED', 404);
    (security.revokedSessionIds ??= []).push(id);
    return { revokedSessionCount: 1 };
  }
  const passwordReceipt = method === 'GET' && path.match(/^\/api\/app\/security\/password\/commands\/([^/]+)$/);
  if (passwordReceipt || (method === 'POST' && path === '/api/app/security/password')) {
    let key;
    try {
      key = passwordReceipt ? decodeURIComponent(passwordReceipt[1]) : request.headers()['idempotency-key'];
    } catch {
      reject('PASSWORD_COMMAND_KEY_INVALID', 422);
    }
    if (typeof key !== 'string' || !/^[A-Za-z0-9:_-]{8,128}$/.test(key)) reject('PASSWORD_COMMAND_KEY_INVALID', 422);
    const accountId = previewAccountId(state, request.headers());
    if (!accountId) reject('AUTH_REQUIRED', 401);
    const security = demoSecurityAccount(state, accountId);
    const previous = securityCredentials.get(security)?.receipts.get(key);
    if (passwordReceipt) return previous ?? null;
    const { currentPassword, newPassword } = body();
    if (previous) {
      if (!demoAccountPasswordMatches(state, newPassword, accountId)) reject('PASSWORD_COMMAND_INPUT_CHANGED');
      return previous;
    }
    if (typeof newPassword !== 'string' || !isPasswordOk(newPassword)) reject('USER_NEW_PASSWORD_POLICY_REJECTED', 422);
    if (!demoAccountPasswordMatches(state, currentPassword, accountId)) reject('CURRENT_PASSWORD_INVALID', 401);
    if (demoAccountPasswordMatches(state, newPassword, accountId)) reject('USER_NEW_PASSWORD_MUST_DIFFER', 422);
    return changeDemoPassword(state, accountId, newPassword, key);
  }
  if (path === '/auth/users/login' && method === 'POST') {
    const input = body();
    if (input.countryCode !== '+86' || input.phone !== '13800000000' || input.password !== 'Local404Pass!') reject('USER_CREDENTIAL_INVALID', 401);
    return { accessToken: 'formal-probe-access-token', refreshToken: null, tokenType: 'Bearer',
      user: { userId: 900001, countryCode: '+86', phone: '13800000000', nickname: 'Formal Probe', onboardingComplete: true } };
  }
  if (path === '/auth/users/logout' && method === 'POST') return null;
  if (path === '/api/app/security/account-deletion' || path === '/api/app/security/account-deletion/cancel') {
    const history = state.accountDeletionDemo ??= { requests: [], commands: {} };
    const blockedReason = { 'blocked-funds': 'UNSETTLED_FUNDS_OR_ORDERS',
      'blocked-unavailable': 'UNSETTLED_STATE_UNAVAILABLE', 'blocked-unknown': 'DEMO_UNKNOWN_BLOCK_REASON',
      'blocked-operator': 'HD-C2D-04 工单资料尚未核齐，由运营拒绝申请' }[state.accountDeletionState];
    if (blockedReason && history.blockedScene !== state.accountDeletionState) {
      history.requests.push({ requestNo: 'ADR-' + randomUUID().replaceAll('-', ''), status: 'BLOCKED', version: 2,
        requestedAt: new Date(Date.now() - 60000).toISOString(), reviewedAt: new Date().toISOString(),
        completedAt: null, cancelledAt: null, reason: blockedReason, blockReason: blockedReason, originalReason: null });
    }
    history.blockedScene = state.accountDeletionState;
    const current = history.requests.at(-1);
    if (method === 'GET' && path.endsWith('/account-deletion')) return current ?? { status: 'NONE' };
    if (method !== 'POST') reject('METHOD_NOT_ALLOWED', 405);
    const rawKey = request.headers()['idempotency-key'];
    if (!javaHasText(rawKey) || javaTrim(rawKey).length > 160) reject('IDEMPOTENCY_KEY_INVALID', 422);
    const key = javaTrim(rawKey);
    const input = body();
    if (path.endsWith('/cancel')) {
      if (!current) reject('ACCOUNT_DELETION_REQUEST_NOT_FOUND', 404);
      if (current.status === 'CANCELLED') return { ...current, userId: 900001, reviewedBy: null };
      if (input.expectedVersion !== current.version) reject('ACCOUNT_DELETION_VERSION_CONFLICT');
      if (!['REQUESTED', 'IN_REVIEW', 'BLOCKED'].includes(current.status)) reject('ACCOUNT_DELETION_TRANSITION_INVALID');
      Object.assign(current, { status: 'CANCELLED', version: current.version + 1,
        cancelledAt: new Date().toISOString(), reason: input.reason || 'USER_REQUESTED_CANCEL' });
      // The backend cancel endpoint returns the full row, including management fields.
      const response = { ...current, userId: 900001, reviewedBy: null };
      return response;
    }
    if (input.confirmation !== 'DELETE') reject('ACCOUNT_DELETION_CONFIRMATION_REQUIRED', 422);
    const originalReason = javaHasText(input.reason) ? javaTrim(input.reason) : null;
    if (originalReason !== null && originalReason.length > 255) reject('ACCOUNT_DELETION_REASON_INVALID', 422);
    if (!demoAccountPasswordMatches(state, input.currentPassword, previewAccountId(state, request.headers()) ?? demoAccountId)) reject('CURRENT_PASSWORD_INVALID', 401);
    const retained = history.requests.find(row => row.requestNo === history.commands[key]);
    if (retained) return retained;
    if (current && ['REQUESTED', 'IN_REVIEW', 'BLOCKED', 'COMPLETED'].includes(current.status)) return current;
    const row = { requestNo: 'ADR-' + randomUUID().replaceAll('-', ''), status: 'REQUESTED', version: 0,
      requestedAt: new Date().toISOString(), reviewedAt: null, completedAt: null, cancelledAt: null,
      reason: null, blockReason: null, originalReason };
    history.requests.push(row);
    history.commands[key] = row.requestNo;
    return row;
  }
  if (path === '/api/app/profile') {
    state.profile ??= { nickname: 'Alex', avatarUrl: new URL('/static/img/demo/profile-woman.jpg', url).href, avatarRevision: 'demo-profile-woman', language: locale, nicknameChangedAt: null };
    if (method === 'PUT') {
      const update = body();
      if (!/^[A-Za-z]+ [A-Za-z]+ (?=[A-Z2-9]*[A-Z])(?=[A-Z2-9]*[2-9])[A-HJ-NP-Z2-9]{2,3}$/.test(update.nickname || '')) reject('PROFILE_NICKNAME_INVALID', 400);
      if (state.profile.nickname === update.nickname) return { status: 'UNCHANGED', nickname: update.nickname };
      if (state.profile.nickname !== update.expectedNickname) reject('PROFILE_NICKNAME_CONFLICT');
      if (nextChange(state.profile.nicknameChangedAt)) reject('USER_NICKNAME_CHANGE_TOO_SOON');
      state.profile.nickname = update.nickname;
      state.profile.nicknameChangedAt = Date.now();
      return { status: 'UPDATED', nickname: update.nickname };
    }
    const { nicknameChangedAt, ...profile } = state.profile;
    return { ...profile, createdAt: new Date(demoH4Account(state).createdAt).toISOString(), profileChangeIntervalDays: 7,
      nicknameChangeAvailableAt: nextChange(nicknameChangedAt), avatarChangeAvailableAt: null };
  }
  if (path === '/api/app/profile/language' && method === 'PUT') {
    const accountId = previewAccountId(state, request.headers?.() ?? {});
    if (!accountId) reject('AUTH_REQUIRED', 401);
    const requested = body().language;
    if (!previewInterfaceLanguages().includes(requested)) reject('PROFILE_LANGUAGE_INVALID', 422);
    const language = previewInterfaceLanguages(state.interfaceLanguagesState).includes(requested) ? requested : 'en';
    state.profile ??= { nickname: 'Alex', avatarUrl: new URL('/static/img/demo/profile-woman.jpg', url).href, avatarRevision: 'demo-profile-woman', language: locale, nicknameChangedAt: null };
    state.profile.language = language;
    (state.profileLanguages ??= {})[accountId] = language;
    return { status: 'UPDATED', language };
  }
}
